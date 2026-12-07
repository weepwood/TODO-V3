import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,existsSync,statSync,readdirSync,rmSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium,webkit} from 'playwright';

const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
function response(dir,path){
 const file=resolve(dir,path||'index.html');
 if(!file.startsWith(dir+sep)||!existsSync(file)||!statSync(file).isFile())return {status:404,body:''};
 return {status:200,contentType:mime[extname(file)]??'application/octet-stream',body:readFileSync(file)};
}
test('optimized isolated demo retains lazy modules and hosted boundary',async()=>{
 const build=flags=>execFileSync(process.execPath,['scripts/build-v3-local-demo.mjs',...flags],{encoding:'utf8',timeout:120000}).trim();
 const local=build([]),hosted=build(['--pages']);let server;
 try{
  for(const dir of [local,hosted]){
   assert.ok(readFileSync(resolve(dir,'index.html'),'utf8').includes('type="module"'));
   assert.ok(!existsSync(resolve(dir,'sw.js')));
   const files=readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.js'));
   const bytes=files.reduce((n,f)=>n+statSync(resolve(dir,f)).size,0);
   assert.ok(files.length>1&&bytes<=3600000,JSON.stringify({files:files.length,bytes}));
  }
  server=createServer((req,res)=>{const path=new URL(req.url,'http://127.0.0.1').pathname.slice(1),r=response(local,path);res.writeHead(r.status,{'content-type':r.contentType??'text/plain'});res.end(r.body)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,hostOrigin='https://weepwood.github.io',hostBase='/TODO-V3/';
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try{
    for(const [dir,url,isHosted] of [[local,origin+'/?settings',false],[hosted,hostOrigin+hostBase+'?settings',true]]){
     const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:1000},reducedMotion:'reduce'});
     await context.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(isHosted&&u.origin===hostOrigin&&u.pathname.startsWith(hostBase))return r.fulfill(response(hosted,u.pathname.slice(hostBase.length)));
      if(!isHosted&&u.origin===origin)return r.continue();
      return r.abort();
     });
     const p=await context.newPage();p.setDefaultTimeout(15000);const requested=new Set(),errors=[];
     p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const u=new URL(r.url());if(u.pathname.endsWith('.js'))requested.add(isHosted?u.pathname.slice(hostBase.length):u.pathname.slice(1))});
     await p.goto(url);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
     if(!isHosted){await settings.waitFor();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
     else{assert.equal(await settings.count(),0);await p.getByText('在线演示 · 本机数据',{exact:true}).waitFor()}
     await p.locator('.task-body').filter({hasText:'整理今天的任务'}).waitFor();
     const initial=[...requested],raw=initial.reduce((n,f)=>n+statSync(resolve(dir,f)).size,0),gzip=initial.reduce((n,f)=>n+gzipSync(readFileSync(resolve(dir,f))).length,0);
     assert.ok(raw<=1800000&&gzip<=570000,JSON.stringify({raw,gzip,initial}));
     assert.ok(!initial.some(f=>/ActivityWorkspace-|note-workbench-|PlanningWorkspace-|TimelineWorkspace-|BusinessWorkspace-|StatisticsWorkspace-|SmartLists-|WorkflowWorkspace-/.test(f)));
     if(isHosted)assert.ok(!initial.some(f=>f.includes('WorkspaceSettings-')));
     const side=p.locator('.sidebar');const tools=side.getByRole('button',{name:'工作台工具',exact:true});if(await tools.getAttribute('aria-expanded')==='false')await tools.click();
     await side.getByRole('button',{name:'活动分析',exact:true}).click();const activity=p.getByRole('region',{name:'活动分析',exact:true});
     await activity.getByRole('button',{name:'查看合成示例',exact:true}).click();await activity.getByRole('heading',{name:'软件排行',exact:true}).waitFor();
     assert.ok([...requested].some(f=>f.includes('ActivityWorkspace-')));
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.getByRole('navigation',{name:'设置分类'}).waitFor();
     assert.ok([...requested].some(f=>f.includes('WorkspaceSettings-')));
     await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
     assert.deepEqual(errors,[]);
     console.log('V3_DEMO_BUILD_OK',engine.name(),isHosted?'hosted':'local',JSON.stringify({initialRaw:raw,initialGzip:gzip,initialFiles:initial.length}));
     await context.close();
    }
   }finally{await browser.close()}
  }
 }finally{if(server)await new Promise(r=>server.close(r));for(const dir of [local,hosted])rmSync(dir,{recursive:true,force:true})}
});
