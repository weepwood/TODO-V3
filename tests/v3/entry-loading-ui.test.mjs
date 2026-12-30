import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import {verifyNoteWorkbench} from './fixtures/markdown-journey.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,existsSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {performance} from 'node:perf_hooks';
import {chromium,webkit} from 'playwright';

const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const user={id:'30000000-0000-4000-8000-000000090001',aud:'authenticated',role:'authenticated',email:'entry-fixture@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const workspaceId='10000000-0000-4000-8000-000000090001',listId='40000000-0000-4000-8000-000000090001';
const fixtureTask={kind:'task',id:'40000000-0000-4000-8000-000000090002',workspaceId,listId,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'1000000000000000',start:null,deadline:null,durationMinutes:25,points:0,occurrence:null,title:'Entry fixture task',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'};
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'fixture'].join('.');
function measure(dir,manifest,roots){
 const seen=new Set(),files=new Set();
 const visit=key=>{if(seen.has(key))return;seen.add(key);const node=manifest[key];assert.ok(node,key);files.add(node.file);for(const dep of node.imports??[])visit(dep)};
 roots.forEach(visit);
 const js=[...files].filter(f=>f.endsWith('.js')).map(f=>readFileSync(resolve(dir,f)));
 return {bytes:js.reduce((n,b)=>n+b.length,0),gzip:js.reduce((n,b)=>n+gzipSync(b).length,0),files:[...files]};
}
test('standalone V3 keeps the authenticated workspace outside the login critical path',async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'todo-v3-entry-test-'));
 let server;
 const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value))};
 let calls=[];
 try{
 server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://127.0.0.1').pathname;
   if(path==='/auth/v1/settings')return json(res,{external:{github:false,google:false,email:true}});
   if(path==='/auth/v1/user')return json(res,user);
   if(path==='/auth/v1/token'&&req.method==='POST'){
    const chunks=[];for await(const b of req)chunks.push(b);const body=JSON.parse(Buffer.concat(chunks));
    if(body.email!==user.email||body.password!=='isolated-entry-password')return json(res,{error:'invalid_grant'},400);
    return json(res,{access_token:token,refresh_token:'fixture-refresh-token',token_type:'bearer',expires_in:3600,user});
   }
   if(path.startsWith('/functions/v1/todo-v3-sync/')){
    if(req.headers.authorization!=='Bearer '+token)return json(res,{error:'fixture token required'},401);
    const chunks=[];for await(const b of req)chunks.push(b);const body=JSON.parse(Buffer.concat(chunks));const action=path.split('/').at(-1);calls.push(action);
    if(action==='epoch2-connect-account')return json(res,{protocolVersion:1,workspaceId,deviceId:body.deviceId,generation:'1',owner:user.id});
    if(action==='epoch2-bootstrap-page')return json(res,{status:'ok',workspaceId,cursor:'0',rows:[{kind:'list',id:listId,workspaceId,revision:'1',name:'Entry fixture inbox',folderId:null},fixtureTask],next:null});
    if(action==='epoch2-pull')return json(res,{status:'ok',head:'0',commits:[]});
    if(action==='epoch2-ack')return json(res,{});
    return json(res,{error:'unsupported isolated fixture route'},400);
   }
   const file=resolve(dir,path.slice(1)||'index.html');if(!file.startsWith(dir+sep)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end();return}
   res.writeHead(200,{'content-type':mime[extname(file)]??'application/octet-stream','cache-control':'no-store'});res.end(readFileSync(file));
  }catch{res.writeHead(500);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',dir,'--manifest','--emptyOutDir'],{stdio:'pipe',timeout:120000,env:{...process.env,VITE_TODO_V3_HOST:'1',VITE_TODO_V3_PREVIEW:'0',VITE_TODO_UI_RECOVERY:'0',VITE_SUPABASE_URL:origin,VITE_SUPABASE_PUBLISHABLE_KEY:'synthetic-entry-key'}});
 const m=JSON.parse(readFileSync(resolve(dir,'.vite/manifest.json')));
 const root='index.html',account=Object.keys(m).find(k=>m[k].name==='AccountRoot'&&m[k].file.endsWith('.js')),host=Object.keys(m).find(k=>m[k].name==='AuthenticatedHost'&&m[k].file.endsWith('.js'));
 assert.ok(m[root]?.isEntry&&account&&host);
 const entryFor=name=>Object.keys(m).find(k=>m[k].name===name&&m[k].file.endsWith('.js'));
 const desktop=entryFor('TaskWorkspace'),mobile=entryFor('MobileWorkspace');
 assert.ok(m[mobile]?.isDynamicEntry&&m[desktop]?.isDynamicEntry);
 const entry=measure(dir,m,[root]),gate=measure(dir,m,[root,account]),workspace=measure(dir,m,[root,account,host,desktop]);
 const phone=measure(dir,m,[root,account,host,mobile]);
 assert.ok(!phone.files.includes(m[desktop].file)&&!workspace.files.includes(m[mobile].file));
 assert.ok(phone.bytes<=1750000&&phone.gzip<=540000,JSON.stringify(phone));
 console.log('V3_PHONE_BUDGET_OK',JSON.stringify({bytes:phone.bytes,gzip:phone.gzip}));
 const optional=Object.fromEntries(['TaskEditor','PlanningWorkspace','TimelineWorkspace','BusinessWorkspace','StatisticsWorkspace','SmartLists','WorkflowWorkspace','WorkspaceSettings','GoalsWorkspace','ReviewWorkspace','TaskReview','markdown-preview'].map(name=>[name,Object.values(m).find(n=>n.name===name&&n.file.endsWith('.js'))?.file]));
 for(const [name,file] of Object.entries(optional)){assert.ok(file,name);assert.ok(!workspace.files.includes(file),name+' loaded eagerly')}
 const planningKey=Object.keys(m).find(k=>m[k].file===optional.PlanningWorkspace);
 const planning=measure(dir,m,[root,account,host,desktop,planningKey]);
 assert.ok(!planning.files.includes(optional.BusinessWorkspace),'planned habits should not import the entire business workspace');
 console.log('V3_PLANNING_CHUNK_OK',JSON.stringify({bytes:planning.bytes-workspace.bytes,gzip:planning.gzip-workspace.gzip}));
 assert.ok(workspace.bytes<=1750000&&workspace.gzip<=540000,JSON.stringify(workspace));
 console.log('V3_AUTHENTICATED_BUDGET_OK',JSON.stringify({bytes:workspace.bytes,gzip:workspace.gzip}));
 assert.ok(!gate.files.includes(m[host].file),'authenticated host is a static dependency of login');
 assert.ok(entry.bytes<=350000&&entry.gzip<=110000,JSON.stringify(entry));
 assert.ok(gate.bytes<=750000&&gate.gzip<=220000,JSON.stringify(gate));
 console.log('V3_ENTRY_BUDGET_OK',JSON.stringify({entry:entry.bytes,entryGzip:entry.gzip,gate:gate.bytes,gateGzip:gate.gzip}));
 for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  // Offline precaching deliberately remains separate from page module loading.
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await context.newPage();p.setDefaultTimeout(15000);const requests=new Set();p.on('request',r=>requests.add(new URL(r.url()).pathname.slice(1)));
  calls=[];
  const timings={};let start=performance.now();
  await p.goto(origin);await p.getByRole('heading',{name:'V3 数据工作空间',exact:true}).waitFor();await p.getByLabel('邮箱',{exact:true}).waitFor();
  timings.loginFormMs=+(performance.now()-start).toFixed(2);
  assert.equal(requests.has(m[host].file),false);assert.equal(calls.length,0);
  await p.getByLabel('邮箱',{exact:true}).fill(user.email);await p.getByLabel('密码',{exact:true}).fill('isolated-entry-password');start=performance.now();await p.getByRole('button',{name:'登录',exact:true}).click();
  await p.getByRole('button',{name:'账号与同步',exact:true}).waitFor();
  await p.getByRole('button',{name:'Entry fixture inbox',exact:true}).waitFor();
  timings.loginToWorkspaceMs=+(performance.now()-start).toFixed(2);
  assert.ok(requests.has(m[host].file));assert.ok(calls.includes('epoch2-connect-account')&&calls.includes('epoch2-bootstrap-page'));
  assert.equal(await p.locator('.app.v2').count(),0);
  for(const file of Object.values(optional))assert.equal(requests.has(file),false,file);
  const side=p.locator('.sidebar');
  const navNode=await side.elementHandle();
  // Delayed and failed production chunk: keep the shell and list usable.
  const row=p.locator('.task-body').filter({hasText:fixtureTask.title});
  await row.waitFor();
  let releaseDetail,detailRequested;
  const detailHeld=new Promise(r=>releaseDetail=r),detailStarted=new Promise(r=>detailRequested=r);
  await p.route('**/'+optional.TaskEditor,async route=>{detailRequested();await detailHeld;await route.abort()});
  await row.click();await detailStarted;
  const detail=p.getByRole('complementary',{name:'任务详情',exact:true});
  await detail.getByText('加载任务详情…',{exact:true}).waitFor();
  assert.ok(await row.isVisible());assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  releaseDetail();await detail.getByRole('alert').filter({hasText:'任务详情暂不可用'}).waitFor();
  await detail.getByRole('button',{name:'关闭详情',exact:true}).click();
  await detail.waitFor({state:'detached'});await row.waitFor();
  assert.ok(await p.getByRole('textbox',{name:'新任务名称',exact:true}).isEnabled());
  await side.getByRole('button',{name:'今天',exact:true}).click();
  await p.getByRole('heading',{name:'今天',exact:true}).waitFor();
  await side.getByRole('button',{name:'Entry fixture inbox',exact:true}).click();await row.waitFor();
  assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  console.log('V3_DETAIL_CHUNK_FAILURE_RECOVERY_OK',engine.name());
  let release,requested;
  const held=new Promise(r=>release=r),started=new Promise(r=>requested=r);
  await p.route('**/'+optional.PlanningWorkspace,async route=>{requested();await held;await route.continue()});
  await side.getByRole('button',{name:'日历',exact:true}).click();await started;
  await p.getByText('正在加载月历',{exact:true}).waitFor();
  await p.getByRole('heading',{name:'Entry fixture inbox',exact:true}).waitFor();
  assert.equal(await side.getByRole('button',{name:'任务',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  await side.getByRole('button',{name:'任务',exact:true}).click();release();
  await p.getByRole('button',{name:'Entry fixture inbox',exact:true}).click();
  await p.getByRole('heading',{name:'Entry fixture inbox',exact:true}).waitFor();
  await side.getByRole('button',{name:'日历',exact:true}).click();await p.getByRole('region',{name:'月历',exact:true}).waitFor();
  assert.ok(requests.has(optional.PlanningWorkspace));assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  assert.ok(!requests.has(optional.BusinessWorkspace),'opening the calendar loaded the business workspace');
  // Abort an actual module request; the error boundary must not replace the shell.
  await p.route('**/'+optional.TimelineWorkspace,r=>r.abort());
  await revealMore(side);
  const section=side.getByRole('button',{name:'规划视图',exact:true});if(await section.getAttribute('aria-expanded')==='false')await section.click();
  await side.getByRole('button',{name:'项目时间线',exact:true}).click();
  await p.getByText('项目时间线暂不可用',{exact:true}).waitFor();
  await p.getByRole('button',{name:'返回任务列表',exact:true}).click();await p.getByRole('button',{name:'Entry fixture inbox',exact:true}).click();await p.getByRole('heading',{name:'Entry fixture inbox',exact:true}).waitFor();assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  // Statistics and goal management must not pull in the report renderer.
  const business=side.getByRole('button',{name:'业务模块',exact:true});if(await business.getAttribute('aria-expanded')==='false')await business.click();
  start=performance.now();await side.getByRole('button',{name:'统计',exact:true}).click();
  const stats=p.getByRole('region',{name:'统计',exact:true});await stats.getByRole('group',{name:'统计视图',exact:true}).waitFor();
  timings.statisticsMs=+(performance.now()-start).toFixed(2);
  assert.ok(requests.has(optional.StatisticsWorkspace));assert.equal(requests.has(optional.TaskReview),false);assert.equal(requests.has(optional['markdown-preview']),false);
  start=performance.now();await stats.getByRole('button',{name:'目标管理',exact:true}).click();
  await p.getByRole('region',{name:'目标管理',exact:true}).locator('.goal-panel-standalone').waitFor();
  assert.equal(await p.getByRole('region',{name:'目标管理',exact:true}).locator('.goal-panel-standalone').count(),1);
  timings.goalsMs=+(performance.now()-start).toFixed(2);
  assert.ok(requests.has(optional.GoalsWorkspace));assert.equal(requests.has(optional.TaskReview),false);assert.equal(requests.has(optional['markdown-preview']),false);
  const tools=side.getByRole('button',{name:'工作台工具',exact:true});if(await tools.getAttribute('aria-expanded')==='false')await tools.click();
  start=performance.now();await side.getByRole('button',{name:'任务回顾',exact:true}).click();
  await p.getByRole('region',{name:'任务回顾',exact:true}).locator('.review-metrics').waitFor();
  timings.reviewMs=+(performance.now()-start).toFixed(2);
  assert.ok(requests.has(optional.ReviewWorkspace));assert.ok(requests.has(optional.TaskReview));assert.ok(requests.has(optional['markdown-preview']));
  assert.equal(await navNode.evaluate(el=>el.isConnected),true);
  console.log('V3_ENTRY_TIMINGS '+JSON.stringify({engine:engine.name(),...timings}));
  console.log('V3_ANALYSIS_CHUNK_BOUNDARY_OK',engine.name());
  await side.getByRole('button',{name:'习惯',exact:true}).click();await p.getByRole('region',{name:'习惯',exact:true}).waitFor();assert.ok(requests.has(optional.BusinessWorkspace));
  let releaseSettings,settingsRequested;
  const settingsHeld=new Promise(r=>releaseSettings=r),settingsStarted=new Promise(r=>settingsRequested=r);
  await p.route('**/'+optional.WorkspaceSettings,async route=>{settingsRequested();await settingsHeld;await route.continue()});
  await p.getByRole('button',{name:'设置',exact:true}).click();await settingsStarted;
  const dialog=p.getByRole('dialog',{name:'设置与数据管理',exact:true});await dialog.waitFor();
  const shell=await dialog.elementHandle();await dialog.getByText('正在加载设置…',{exact:true}).waitFor();releaseSettings();
  await dialog.getByRole('navigation',{name:'设置分类'}).waitFor();
  assert.equal(await shell.evaluate(el=>el.isConnected&&el===document.querySelector('.v3-settings-dialog[data-state=open]')),true);
  assert.ok(requests.has(optional.WorkspaceSettings));
  await p.getByRole('dialog',{name:'设置与数据管理',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();
  await p.getByRole('dialog',{name:'设置与数据管理',exact:true}).waitFor({state:'hidden'});
  for(const width of [390,320]){
   await p.setViewportSize({width,height:844});await p.locator('.compact-mobile').waitFor();
   const g=await p.locator('.toolbar').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth,w:innerWidth,doc:document.documentElement.scrollWidth}));
   assert.ok(g.scroll<=g.client+1&&g.doc<=g.w+1,JSON.stringify(g));
   await p.locator('.v3-settings-dialog').waitFor({state:'detached'});
   const mobileSettings=p.locator('.mobile-nav').getByRole('button',{name:'设置',exact:true});await mobileSettings.waitFor();
   assert.equal(await p.locator('.toolbar').getByRole('button',{name:'设置',exact:true}).count(),0);
   const bounds=await mobileSettings.boundingBox();assert.ok(bounds.x>width/2&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=845&&bounds.width>=44&&bounds.height>=44,JSON.stringify(bounds));
   await mobileSettings.click();
   await p.getByRole('dialog',{name:'设置与数据管理',exact:true}).getByRole('navigation',{name:'设置分类'}).waitFor();

   await p.getByRole('dialog',{name:'设置与数据管理',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();
   await p.getByRole('dialog',{name:'设置与数据管理',exact:true}).waitFor({state:'hidden'});
  }
  console.log('V3_OPTIONAL_MODULE_BOUNDARY_OK',engine.name());
  assert.equal(requests.has(m[mobile].file),false);
  await p.close();
  const mobilePage=await context.newPage();mobilePage.setDefaultTimeout(15000);
  const mobileFiles=new Set();
  mobilePage.on('request',r=>mobileFiles.add(new URL(r.url()).pathname.slice(1)));
  await mobilePage.goto(origin+'/?ui=mobile');
  await mobilePage.getByRole('navigation',{name:'手机导航'}).waitFor();
  await mobilePage.getByRole('button',{name:'清单',exact:true}).click();
  await mobilePage.getByRole('button',{name:'Entry fixture inbox',exact:true}).click();
  await mobilePage.getByRole('button',{name:'查看「'+fixtureTask.title+'」',exact:true}).click();
  await mobilePage.getByRole('dialog',{name:'任务详情'}).getByLabel('任务标题',{exact:true}).waitFor();
  assert.ok(mobileFiles.has(m[mobile].file));
  assert.ok(!mobileFiles.has(m[desktop].file)&&!mobileFiles.has(optional.TaskEditor));
  await mobilePage.getByRole('dialog',{name:'任务详情'}).getByRole('button',{name:'返回',exact:true}).click();
  await mobilePage.locator('dialog[open]').waitFor({state:'hidden'});
  await mobilePage.getByRole('button',{name:'返回',exact:true}).click();
  await mobilePage.getByRole('button',{name:'更多',exact:true}).click();
  await mobilePage.getByRole('button',{name:'账号与同步',exact:true}).waitFor();
  await context.close();console.log('V3_ENTRY_AUTH_BOUNDARY_OK',engine.name());
  // In a separate installed PWA context, even optional modules that have
  // not been rendered yet must remain available in the offline cache.
  const installed=await browser.newContext({serviceWorkers:'allow',viewport:{width:1440,height:900}});
  const offlinePage=await installed.newPage();offlinePage.setDefaultTimeout(15000);
  await offlinePage.goto(origin);
  await offlinePage.getByLabel('邮箱',{exact:true}).fill(user.email);await offlinePage.getByLabel('密码',{exact:true}).fill('isolated-entry-password');await offlinePage.getByRole('button',{name:'登录',exact:true}).click();
  await offlinePage.getByRole('button',{name:'Entry fixture inbox',exact:true}).waitFor();
  await offlinePage.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const cached=await offlinePage.evaluate(async files=>(await Promise.all(files.map(f=>caches.match(new URL(f,location.href).href)))).every(Boolean),[...Object.values(optional),m[mobile].file]);
  assert.equal(cached,true);
  await installed.setOffline(true);
  await offlinePage.locator('.task-body').filter({hasText:fixtureTask.title}).click();
  const offlineDetail=offlinePage.getByRole('complementary',{name:'任务详情',exact:true});
  await offlineDetail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
  await verifyNoteWorkbench(offlinePage);
  await offlineDetail.getByRole('button',{name:'关闭详情',exact:true}).click();
  await offlineDetail.waitFor({state:'detached'});
  console.log('V3_OFFLINE_DETAIL_CHUNK_OK',engine.name());
  await offlinePage.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
  await offlinePage.getByRole('region',{name:'月历',exact:true}).waitFor();
  await offlinePage.locator('.sidebar').getByRole('button',{name:'习惯',exact:true}).click();await offlinePage.getByRole('region',{name:'习惯',exact:true}).waitFor();
  await offlinePage.getByRole('button',{name:'账号与同步',exact:true}).click();await offlinePage.getByRole('menuitem',{name:'外观',exact:true}).click();await offlinePage.getByRole('dialog',{name:'设置与数据管理',exact:true}).waitFor();
  await installed.close();console.log('V3_OFFLINE_OPTIONAL_MODULE_OK',engine.name());
 }finally{await browser.close()}
 }
 }finally{if(server)await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})}
});
