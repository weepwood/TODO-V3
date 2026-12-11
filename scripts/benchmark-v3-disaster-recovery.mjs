// Synthetic offline disaster drill. No external service, real account, or
// production storage is reachable from the isolated browser profiles.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync,mkdirSync,copyFileSync,createReadStream,statSync,existsSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const engine=process.argv[2]==='webkit'?webkit:chromium;
const bundle=await build({entryPoints:['tests/v3/fixtures/backup-scale.ts'],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
const server=createServer((req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' blob:; worker-src 'self' blob:");
 if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}
 else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><script type="module" src="/fixture.js"></script>')}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const root=mkdtempSync(join(tmpdir(),'todo-r704-disaster-synthetic-')),primary=join(root,'primary'),secondary=join(root,'secondary'),media=join(root,'media');
mkdirSync(primary);mkdirSync(secondary);mkdirSync(media);
const local=join(primary,'synthetic.tv3enc'),copy=join(media,'synthetic.tv3enc');
const hashFile=async path=>{const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex')};
let context;const started=performance.now();
const launch=async profile=>{
 context=await engine.launchPersistentContext(profile,{headless:true,...(engine===chromium?{args:['--enable-precise-memory-info']}:{}),acceptDownloads:true});
 const page=context.pages()[0]??await context.newPage();
 page.on('console',m=>{if(m.text().startsWith('R706_SCALE '))console.log(m.text().slice(11))});
 page.on('pageerror',e=>console.error(e));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.scale);
 return page;
};
try{
 // Synthetic randomly generated phrase is kept in process memory only.
 const phrase=randomBytes(32).toString('hex');
 const page=await launch(primary);
 const [download,original]=await Promise.all([page.waitForEvent('download',{timeout:240000}),page.evaluate(p=>window.scale.runDense(p),phrase)]);
 assert.equal(original.ok,true);assert.equal(original.encrypted,true);
 await download.saveAs(local);assert.equal(await download.failure(),null);
 assert.equal(statSync(local).size,original.inventory.bytes);assert.equal(await hashFile(local),original.inventory.sha256);
 copyFileSync(local,copy);
 assert.equal(statSync(copy).size,original.inventory.bytes);assert.equal(await hashFile(copy),original.inventory.sha256);
 console.log(JSON.stringify({event:'independent-copy',bytes:statSync(copy).size,sha256:original.inventory.sha256,match:true}));
 await context.close();context=undefined;
 // Destroy only this run's temporary synthetic primary profile. The copy
 // remains on the separately scoped mock media directory.
 rmSync(primary,{recursive:true,force:true});assert.equal(existsSync(primary),false);assert.equal(await hashFile(copy),original.inventory.sha256);
 const restoredPage=await launch(secondary);
 await restoredPage.evaluate(i=>window.scale.prepareDisaster(i),original.inventory);
 await restoredPage.getByLabel('异地加密副本').setInputFiles(copy);
 await restoredPage.getByRole('button',{name:'口令已遗失',exact:true}).click();
 const feedback=restoredPage.getByRole('alert');
 await feedback.getByText('如果口令已遗失且没有可用的口令副本，此加密备份无法恢复。系统不保存恢复密钥，也不能重置口令解密旧备份。请保留原文件，查找独立保存的口令或其他可用备份。',{exact:true}).waitFor();
 const restored=await restoredPage.evaluate(({inventory,evidence,archive,phrase})=>window.scale.runDisaster(inventory,evidence,archive,phrase),{inventory:original.inventory,evidence:original.evidenceSha256,archive:original.sourceArchiveSha256,phrase});
 assert.equal(restored.ok,true);assert.equal(await hashFile(copy),original.inventory.sha256);
 console.log(JSON.stringify({event:'complete',engine:engine.name(),original,restored,primaryRemoved:true,independentProfile:true,mediaUnchanged:true,wallMs:performance.now()-started}));
}finally{
 await context?.close();await new Promise(r=>server.close(r));rmSync(root,{recursive:true,force:true});
}
