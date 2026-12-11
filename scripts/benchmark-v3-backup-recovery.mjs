import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const engine=process.argv[2]==='webkit'?webkit:chromium,n=Number(process.argv[3]??10000),exportOnly=process.argv.includes('--export-only'),restoreOnly=process.argv.includes('--restore-only'),encrypted=process.argv.includes('--encrypted'),dense=process.argv.includes('--dense'),combined=process.argv.includes('--combined');
if(combined&&(engine!==chromium||n!==100000||!encrypted||!restoreOnly||dense||exportOnly))throw Error('--combined requires chromium 100000 --encrypted --restore-only');
if(encrypted&&!restoreOnly)throw Error('--encrypted requires --restore-only (isolated encrypted merge not supported)');
const bundle=await build({entryPoints:['tests/v3/fixtures/backup-scale.ts'],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' blob:; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset=utf-8><script type="module" src="/fixture.js"></script>')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=mkdtempSync(join(tmpdir(),'todo-r706-persistent-'));let context;
try{
 console.log(JSON.stringify({event:'profile',engine:engine.name(),profile,n,persistent:true}));
 context=await engine.launchPersistentContext(profile,{headless:true,...(engine===chromium?{args:['--enable-precise-memory-info']}:{}),acceptDownloads:true});
 const page=context.pages()[0]??await context.newPage();
 page.on('console',m=>{if(m.text().startsWith('R706_SCALE '))console.log(m.text().slice(11))});page.on('pageerror',e=>console.error(e));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.scale);
 const result=await page.evaluate(({n,exportOnly,restoreOnly,encrypted,dense,combined})=>combined?window.scale.runDense(crypto.randomUUID()+crypto.randomUUID(),n):dense?window.scale.runDense():window.scale.run(n,exportOnly,restoreOnly,encrypted),{n,exportOnly,restoreOnly,encrypted,dense,combined});
 console.log(JSON.stringify({event:'complete',...result}));
}finally{await context?.close();await new Promise(r=>server.close(r));rmSync(profile,{recursive:true,force:true})}
