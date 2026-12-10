import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7 archive download/upload/copy and conflict recovery actual UI',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/recovery-r7.tsx'},bundle:true,write:false,outdir:'r7-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");const ext=req.url==='/fixture.js'?'.js':req.url==='/fixture.css'?'.css':null;if(ext){res.setHeader('Content-Type',ext==='.js'?'text/javascript':'text/css');res.end(bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{
   const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
   const init=async mode=>{const p=await context.newPage();p.setDefaultTimeout(12000);await p.goto('http://127.0.0.1:'+server.address().port+'/?mode='+mode);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);await p.getByRole('button',{name:'导出 V3 内容归档'}).waitFor();return p};
   const a=await init('source');
   const [download]=await Promise.all([a.waitForEvent('download'),a.getByRole('button',{name:'导出 V3 内容归档'}).click()]);
   const bytes=readFileSync(await download.path()),archive=JSON.parse(bytes);assert.equal(archive.image.rows.length,2);
   const b=await init('dest'),input=b.getByLabel('V3 内容归档文件');
   const upload=buffer=>input.setInputFiles({name:'archive.json',mimeType:'application/json',buffer});
   await upload(bytes.subarray(0,bytes.length-10));await b.locator('.archive-panel [role=alert]').waitFor();
   assert.equal((await b.evaluate(()=>window.fixture.app.contentImage())).rows.length,1);
   await upload(bytes);await b.getByText('归档内容与 SHA-256 校验通过',{exact:true}).waitFor();
   await b.getByRole('combobox',{name:'导入目标清单'}).click();await b.getByRole('option',{name:/Destination/}).click();
   await b.getByRole('checkbox',{name:'导入任务 R7 source task'}).check();await b.getByRole('checkbox',{name:'确认创建所选新任务'}).check();
   await b.getByRole('button',{name:'导入所选任务'}).click();await b.getByText(/所选 1 个任务已作为新记录保存到本机/).waitFor();
   const image=await b.evaluate(()=>window.fixture.app.contentImage());assert.equal(image.rows.length,2);assert.equal(image.rows.find(r=>r.kind==='task').notes,'R7 archived notes');assert.equal(image.pendingCount,1);
   await a.getByRole('button',{name:'关闭',exact:true}).click();
   await a.evaluate(async()=>{const app=window.fixture.app;await app.execute({type:'task.edit',id:'40000000-0000-4000-8000-000000000011',baseRevision:'1',patch:{title:'R7 losing local intent'}});await app.sync()});
   await a.getByRole('button',{name:'保留冲突并恢复权威数据'}).waitFor();a.once('dialog',d=>d.accept());await a.getByRole('button',{name:'保留冲突并恢复权威数据'}).click();
   const conflicts=a.getByRole('dialog',{name:'冲突记录',exact:true});await conflicts.waitFor();await conflicts.locator('summary').first().click();await conflicts.getByText(/R7 losing local intent/).first().waitFor();
   assert.equal((await a.evaluate(()=>window.fixture.app.conflicts())).length,1);
   assert.equal((await a.evaluate(()=>window.fixture.app.contentImage())).rows.find(r=>r.kind==='task').title,'R7 authority title');
   await a.evaluate(()=>window.fixture.close());await b.evaluate(()=>window.fixture.close());
   console.log('R7_UI_OK',engine.name(),JSON.stringify({download:2,invalidRejected:true,copied:1,conflictPreserved:1}));
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
