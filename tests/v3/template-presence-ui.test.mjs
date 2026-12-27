import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 template creation, filtering and dialog presence',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'template-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const b=await engine.launch({headless:true});
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await b.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'no-preference'});p.setDefaultTimeout(10000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?settings');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});await settings.waitFor();
 // Observe state changes synchronously: a closing dialog must retain its
 // actual content, become inert, and eventually disappear.
 const track=async(cls)=>p.evaluate(selector=>{const el=document.querySelector(selector);window.exitProbe={el,states:[]};const record=()=>window.exitProbe.states.push({state:el.dataset.state,content:!!el.querySelector('.settings-layout,.v3-form'),inert:el.inert});new MutationObserver(record).observe(el,{attributes:true,attributeFilter:['data-state','inert']});},cls);
 await track('.v3-settings-dialog[data-state=open]');
 await settings.getByRole('button',{name:'关闭',exact:true}).click();
 await p.waitForFunction(()=>!window.exitProbe.el.isConnected);
 assert.ok(await p.evaluate(()=>window.exitProbe.states.some(x=>x.state==='closed'&&x.content&&x.inert)));
 if(viewport.width===1440){
  const row=p.locator('.task-row').filter({hasText:'整理今天的任务'});await row.waitFor();
  const closePayload=async name=>{
   const dialog=p.getByRole('dialog',{name,exact:true});await dialog.waitFor();
   await p.evaluate(()=>{const el=document.querySelector('.dialog[data-state=open]');window.payloadExit={el,states:[]};new MutationObserver(()=>window.payloadExit.states.push({state:el.dataset.state,inert:el.inert,body:el.textContent.length>5})).observe(el,{attributes:true,attributeFilter:['data-state','inert']})});
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!window.payloadExit.el.isConnected);
   assert.ok(await p.evaluate(()=>window.payloadExit.states.some(s=>s.state==='closed'&&s.inert&&s.body)),name);
   console.log('V3_PAYLOAD_EXIT_OK',engine.name(),name);
  };
  await row.click({button:'right'});await p.getByRole('menuitem',{name:'选择日期',exact:true}).click();await closePayload('选择日期');
  await row.click({button:'right'});await p.getByRole('menuitem',{name:'移动到清单',exact:true}).click();await closePayload('移动任务');
  await p.locator('.sidebar').getByRole('button',{name:'工作项目',exact:true}).click();
  await p.getByRole('button',{name:'分组、排序与顺序',exact:true}).click();await p.getByRole('menuitem',{name:'批量创建',exact:true}).click();await closePayload('批量创建任务');
  await p.getByRole('button',{name:'清单管理',exact:true}).click();
  await p.getByRole('menuitem',{name:'选择任务',exact:true}).click();
  await p.getByRole('button',{name:'选择本页待办',exact:true}).click();await p.getByRole('button',{name:'批量属性编辑',exact:true}).click();await closePayload('批量属性编辑');
  await p.getByRole('button',{name:'退出选择',exact:true}).click();
  await p.getByRole('button',{name:'新建分类',exact:true}).click();await p.getByRole('menuitem',{name:'新建清单',exact:true}).click();await closePayload('新建清单');
 }
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 await p.locator('.sidebar').getByRole('button',{name:'任务模板',exact:true}).click();
 const panel=p.getByRole('region',{name:'模板',exact:true});
 await panel.getByRole('button',{name:'新建模板',exact:true}).click();const modal=p.getByRole('dialog',{name:'新建任务模板',exact:true});await modal.waitFor();
 await modal.getByLabel('业务名称',{exact:true}).fill('Fixture template');
 const geometry=()=>modal.evaluate(el=>{const body=el.querySelector('.dialog-body'),head=el.querySelector('.dialog-head'),footer=el.querySelector('.dialog-actions'),control=body.querySelector('input[aria-label="业务名称"]'),select=body.querySelector('.smart-select-trigger'),r=el.getBoundingClientRect(),h=head.getBoundingClientRect(),b=body.getBoundingClientRect(),f=footer.getBoundingClientRect(),c=control.getBoundingClientRect(),sel=select.getBoundingClientRect();return {dialog:r.height,body:b.height,scroll:body.scrollHeight,client:body.clientHeight,headY:h.y,footerY:f.y,footerBottom:f.bottom,dialogBottom:r.bottom,headerGap:b.top-h.bottom,footerGap:f.top-b.bottom,control:c.height,select:sel.height,controlWidth:c.width,selectWidth:sel.width,form:footer.querySelector('button[type=submit]').form===el.querySelector('form'),dialogScroll:el.scrollHeight-el.clientHeight}});
 const firstGeometry=await geometry();assert.ok(firstGeometry.form&&firstGeometry.headerGap>=11&&firstGeometry.footerGap>=11&&firstGeometry.footerBottom<=firstGeometry.dialogBottom&&firstGeometry.dialogScroll<=1,JSON.stringify(firstGeometry));assert.ok(Math.abs(firstGeometry.control-firstGeometry.select)<=1&&Math.abs(firstGeometry.controlWidth-firstGeometry.selectWidth)<=1,JSON.stringify(firstGeometry));
 await modal.locator('.dialog-body').evaluate(el=>el.scrollTop=el.scrollHeight);
 const bottomGeometry=await geometry();assert.ok(Math.abs(firstGeometry.headY-bottomGeometry.headY)<1&&Math.abs(firstGeometry.footerY-bottomGeometry.footerY)<1,JSON.stringify(bottomGeometry));if(viewport.width<860)assert.ok(bottomGeometry.scroll>bottomGeometry.client&&bottomGeometry.control>=44,JSON.stringify(bottomGeometry));
 await modal.locator('.dialog-body').evaluate(el=>el.scrollTop=0);

 p.once('dialog',d=>d.dismiss());await modal.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await modal.getByLabel('业务名称',{exact:true}).inputValue(),'Fixture template');
 await modal.getByRole('combobox',{name:'业务目标清单',exact:true}).click();
 const popup=p.locator('.smart-select-content[data-state=open]');await popup.waitFor();const bounds=await popup.boundingBox();assert.ok(bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1,JSON.stringify(bounds));
 await p.getByRole('option',{name:'工作项目',exact:true}).click();await popup.waitFor({state:'hidden'});
 await modal.getByLabel('模板任务标题',{exact:true}).fill('Fixture task');
 await modal.getByLabel('模板检查项',{exact:true}).fill('One\nTwo');
 await modal.getByRole('button',{name:'创建模板',exact:true}).click();await modal.waitFor({state:'hidden'});
 const card=panel.getByRole('article').filter({hasText:'Fixture template'});await card.waitFor();
 const header=await card.locator('.v3-card-header').evaluate(el=>{const title=el.querySelector('.v3-card-title').getBoundingClientRect(),action=el.querySelector('.v3-template-archive').getBoundingClientRect();return {gap:action.x-title.right,center:Math.abs(title.y+title.height/2-action.y-action.height/2),height:action.height}});assert.ok(header.gap>=7.5&&header.center<1,JSON.stringify(header));if(viewport.width<860)assert.ok(header.height>=44);

 await panel.getByLabel('搜索本页模板',{exact:true}).fill('no match');assert.equal(await card.count(),0);
 await panel.getByLabel('搜索本页模板',{exact:true}).fill('Fixture');await card.waitFor();
 await card.getByRole('button',{name:'从模板创建 Fixture template',exact:true}).click();
 await waitForState(p,async()=>{const app=window.fixture.app;const list=(await app.listCatalog('list')).find(l=>l.name==='工作项目');const result=await app.listTasks(list.id);return JSON.stringify(result).includes('Fixture task')});
 await panel.getByRole('button',{name:'新建模板',exact:true}).click();await modal.waitFor();assert.equal(await modal.getByLabel('业务名称',{exact:true}).inputValue(),'');
 await track('.v3-template-create-dialog[data-state=open]');
 await modal.getByRole('button',{name:'关闭',exact:true}).click();await p.waitForFunction(()=>!window.exitProbe.el.isConnected);
 assert.ok(await p.evaluate(()=>window.exitProbe.states.some(x=>x.state==='closed'&&x.content&&x.inert)));
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 const side=p.locator('.sidebar'),historyGroup=side.getByRole('button',{name:'历史记录',exact:true});
 if(await historyGroup.getAttribute('aria-expanded')==='false')await historyGroup.click();
 await side.getByRole('button',{name:'操作历史',exact:true}).click();
 const history=p.getByRole('dialog',{name:'操作历史',exact:true});await history.waitFor();
 await track('.dialog[data-state=open]');
 await p.keyboard.press('Escape');await p.waitForFunction(()=>!window.exitProbe.el.isConnected);
 assert.ok(await p.evaluate(()=>window.exitProbe.states.some(x=>x.state==='closed'&&x.content&&x.inert)));
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 await side.getByRole('button',{name:'冲突记录',exact:true}).click();const conflicts=p.getByRole('dialog',{name:'冲突记录',exact:true});await conflicts.waitFor();await conflicts.getByRole('button',{name:'关闭',exact:true}).click();await conflicts.waitFor({state:'hidden'});await p.locator('.dialog').waitFor({state:'detached'});await p.locator('.overlay').waitFor({state:'detached'});
 await card.getByRole('button',{name:'归档 Fixture template',exact:true}).click();await card.getByRole('button',{name:'恢复 Fixture template',exact:true}).waitFor();
 const filter=panel.getByRole('combobox',{name:'模板状态筛选',exact:true});await filter.click();await p.getByRole('option',{name:'可用模板',exact:true}).click();assert.equal(await card.count(),0);
 await filter.click();await p.getByRole('option',{name:'已归档',exact:true}).click();await card.getByRole('button',{name:'恢复 Fixture template',exact:true}).click();await card.waitFor({state:'detached'});
 await filter.click();await p.getByRole('option',{name:'全部模板',exact:true}).click();await card.waitFor();
 const g=await p.evaluate(()=>({w:innerWidth,doc:document.documentElement.scrollWidth,c:document.querySelector('.task-content').clientWidth,s:document.querySelector('.task-content').scrollWidth}));assert.ok(g.doc<=g.w+1&&g.s<=g.c+1,JSON.stringify(g));
 await p.screenshot({path:'/tmp/todo-v3-template-'+engine.name()+'-'+viewport.width+'.png'});
 console.log('V3_TEMPLATE_PRESENCE_OK',engine.name(),viewport.width);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await b.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
