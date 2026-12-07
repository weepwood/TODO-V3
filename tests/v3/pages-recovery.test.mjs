import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync,existsSync,statSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';

test('published recovery keeps original UI and explicit V3 preview in separate offline scopes',async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'todo-pages-recovery-'));
 const site=resolve(dir,'site'),base='/TODO/';
 const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
 let server;
 try{
  execFileSync(process.execPath,['scripts/build-pages.mjs',site],{stdio:'pipe',timeout:120000,env:{...process.env,VITE_SUPABASE_URL:'https://example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'synthetic-pages-regression-key'}});
  server=createServer((req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   if(!url.pathname.startsWith(base)){res.writeHead(404);res.end();return}
   let file=resolve(site,url.pathname.slice(base.length)||'index.html');
   if(!file.startsWith(site+sep)){res.writeHead(403);res.end();return}
   if(existsSync(file)&&statSync(file).isDirectory())file=resolve(file,'index.html');
   if(!existsSync(file)){res.writeHead(404);res.end();return}
   res.writeHead(200,{'content-type':mime[extname(file)]??'application/octet-stream','cache-control':'no-store'});res.end(readFileSync(file))
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try{
    const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'allow'});
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await context.newPage();page.setDefaultTimeout(15000);
    const protocol=async path=>{
     await page.waitForFunction(path=>navigator.serviceWorker.controller?.scriptURL.endsWith(path+'sw.js'),path);
     return page.evaluate(()=>new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=e=>resolve(e.data);navigator.serviceWorker.controller.postMessage({type:'TODO_STORAGE_PROTOCOL'},[c.port2])}))
    };
    await page.goto(origin+base);
    await page.getByRole('button',{name:'打开原版界面（V2）',exact:true}).waitFor();
    assert.equal(await page.locator('.app.v2').count(),0);
    assert.equal(await page.locator('.v3-workspace').count(),0);
    const rootProtocol=await protocol(base);assert.equal(rootProtocol.mode,'legacy');assert.equal(rootProtocol.version,1);
    await page.getByRole('button',{name:'打开原版界面（V2）',exact:true}).click();
    await page.locator('.app.v2').waitFor();await page.getByRole('navigation',{name:'桌面主导航'}).waitFor();
    assert.equal(await page.locator('.v3-workspace').count(),0);
    // The parent worker must not substitute its V2 shell for an offline
    // request to the V3 child before the child has been cached.
    await context.setOffline(true);
    const wrong=await page.evaluate(async path=>{try{const r=await fetch(path);return r.ok}catch{return false}},origin+base+'v3/');
    assert.equal(wrong,false);
    await context.setOffline(false);
    await page.getByRole('link',{name:'V2 · V3 预览',exact:true}).click();
    await page.getByRole('heading',{name:'V3 独立预览',exact:true}).waitFor();
    await page.getByLabel('邮箱',{exact:true}).waitFor();
    assert.equal(await page.locator('.app.v2').count(),0);
    const child=await protocol(base+'v3/');assert.equal(child.mode,'v3');assert.equal(child.version,3);
    assert.equal(await page.getByRole('button',{name:'使用 GitHub 登录'}).count(),0);
    await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'V3 独立预览',exact:true}).waitFor();
    assert.equal((await protocol(base+'v3/')).mode,'v3');
    await page.getByRole('link',{name:'返回原版界面（V2）',exact:true}).click();
    await page.locator('.app.v2').waitFor();assert.equal((await protocol(base)).mode,'legacy');
    await context.close();
    console.log('PAGES_RECOVERY_BROWSER_OK '+engine.name()+' explicit-mode-original-shell-and-offline-worker-isolation');
   }finally{await browser.close()}
  }
 }finally{if(server)await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})}
});
