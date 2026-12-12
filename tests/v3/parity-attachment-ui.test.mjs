import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('parity: local attachment UI roundtrip, archive and corrupt recovery rejection',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/parity-attachment.tsx'},bundle:true,write:false,outdir:'parity-attachment-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");const ext=req.url==='/fixture.js'?'.js':req.url==='/fixture.css'?'.css':null;if(ext){res.setHeader('Content-Type',ext==='.js'?'text/javascript':'text/css');res.end(bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const b=await engine.launch();try{for(const width of [1440,390]){
   const p=await b.newPage({viewport:{width,height:844},acceptDownloads:true,timezoneId:'Asia/Tokyo'});p.setDefaultTimeout(12000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    if(width===1440)await p.evaluate(()=>document.documentElement.dataset.visualProfile='studio');
    await p.locator('.task-body').filter({hasText:'Parity attachment task'}).click();
    const detail=p.locator('aside.details [data-inspector=true]');
    const openResources=async()=>{
     await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
     if(width===1440){
      await detail.getByRole('button',{name:'附件',exact:true}).click();
     }else{
      const expand=detail.getByRole('button',{name:'展开链接与附件',exact:true});
      if(await expand.count())await expand.click();
      await detail.getByRole('button',{name:'高级任务属性',exact:true}).click();
     }
    };
    await openResources();
    const panel=detail.getByRole('region',{name:'附件管理',exact:true});await panel.waitFor();
    const bytes=Buffer.from('isolated parity attachment bytes'),sha=createHash('sha256').update(bytes).digest('hex'),name='fixture.txt';
    const input=panel.getByLabel('选择附件文件');
    await input.setInputFiles({name,mimeType:'text/plain',buffer:bytes});
    await panel.getByText('本机已校验',{exact:false}).waitFor();
    const row=await p.evaluate(async()=>{const image=await window.fixture.app.contentImage();return image.rows.find(r=>r.kind==='attachment')});
    assert.equal(row.sha256,sha);assert.equal(row.size,bytes.length);
    const download=async()=>{const [file]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'下载附件 '+name,exact:true}).click()]);assert.equal(file.suggestedFilename(),name);assert.deepEqual(readFileSync(await file.path()),bytes)};
    await download();await panel.getByRole('button',{name:'归档附件 '+name,exact:true}).click();await panel.getByRole('button',{name:'恢复附件 '+name,exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'下载附件 '+name,exact:true}).count(),0);
    await panel.getByRole('button',{name:'恢复附件 '+name,exact:true}).click();await panel.getByRole('button',{name:'下载附件 '+name,exact:true}).waitFor();
    await p.evaluate(id=>window.fixture.cache.evict(id),row.id);
    await p.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'hidden'});
    await p.locator('.task-body').filter({hasText:'Parity attachment task'}).click();
    await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
    await openResources();
    await panel.getByRole('button',{name:'重新选择原文件',exact:true}).click();
    await input.setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('invalid')});
    await panel.getByRole('alert').filter({hasText:'attachment integrity mismatch'}).waitFor();
    await panel.getByRole('button',{name:'重新选择原文件',exact:true}).click();
    await input.setInputFiles({name,mimeType:'text/plain',buffer:bytes});
    await panel.getByText('已校验并恢复本机文件',{exact:true}).waitFor();await download();
    assert.equal(await p.evaluate(()=>window.fixture.remoteCalls()),0);
    const final=await p.evaluate(id=>window.fixture.app.find(id),row.id);assert.equal(final.archived,false);assert.equal(final.sha256,sha);assert.equal(final.taskId,row.taskId);assert.equal(final.size,row.size);
    await p.evaluate(()=>window.fixture.close());console.log('PARITY_ATTACHMENT_OK',engine.name(),width,sha);
   }finally{await p.close()}
  }}finally{await b.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
