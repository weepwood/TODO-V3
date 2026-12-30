import {revealMore} from './fixtures/sidebar.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 default automatic detail save and continuous capture in real IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'detail-ui-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(10000);
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   await page.locator('.task-content > .heading h1').waitFor();
   // The shell heading mounts before the first workspace read resolves.
   // Wait for that page's data before asserting the exact sidebar contents.
   await page.locator('.task-body').filter({hasText:'整理今天的任务'}).first().waitFor();
   assert.equal(await page.locator('.toolbar .breadcrumb').count(),0);assert.ok((await page.locator('.task-content > .heading h1').boundingBox()).width>20);
   assert.equal(await page.locator('.sidebar .list-form').count(),0);
   assert.equal(await page.getByRole('textbox',{name:'搜索任务',exact:true}).count(),0);
   assert.equal(await page.getByRole('button',{name:'清单排序',exact:true}).count(),0);
   assert.equal(await page.locator('.sidebar').getByRole('button',{name:'收集箱',exact:true}).count(),1);
   const shell=page.locator('.sidebar');
   assert.equal(await shell.getByRole('button',{name:'更多',exact:true}).getAttribute('aria-expanded'),'false');
   assert.equal(await shell.getByRole('button',{name:'视图',exact:true}).getAttribute('aria-expanded'),'true');
   await revealMore(shell);
   for(const name of ['更多筛选','智能清单','标签','历史记录','规划视图','业务模块','工作台工具'])assert.equal(await page.locator('.sidebar').getByRole('button',{name,exact:true}).getAttribute('aria-expanded'),'false',name);
   await page.getByRole('button',{name:'筛选任务',exact:true}).click();
   await page.getByRole('textbox',{name:'搜索任务',exact:true}).waitFor();
   await page.getByRole('button',{name:'筛选任务',exact:true}).click();
   await page.getByRole('textbox',{name:'搜索任务',exact:true}).waitFor({state:'detached'});
   await page.getByRole('button',{name:'清单管理',exact:true}).click();
   await page.getByRole('menuitem',{name:'编辑清单状态',exact:true}).click();
   const status=page.getByRole('dialog',{name:'收集箱 · 自定义状态',exact:true});await status.waitFor();await status.getByRole('button',{name:'取消',exact:true}).click();await status.waitFor({state:'hidden'});
   await page.locator('.sidebar').getByRole('button',{name:'历史记录',exact:true}).click();
   await page.locator('.sidebar').getByRole('button',{name:'操作历史',exact:true}).click();
   const history=page.getByRole('dialog',{name:'操作历史',exact:true});await history.waitFor();await page.keyboard.press('Escape');await history.waitFor({state:'hidden'});
   // Hold completed database responses to emulate slow storage without
   // changing authoritative rows. Track DOM continuity and last-request wins.
   await page.evaluate(()=>{
    const app=window.fixture.app,original=app.taskWorkspace,holds=[];
    window.fixture.navigationProbe={holds,original,sidebar:document.querySelector('.sidebar'),inbox:document.querySelector('.sidebar [data-view-key="收集箱"]')??[...document.querySelectorAll('.sidebar button.nav-row')].find(n=>n.textContent.includes('收集箱')),row:document.querySelector('.task-body')};
    app.taskWorkspace=async(...args)=>{const data=await original(...args);return new Promise((resolve,reject)=>holds.push({query:args[0],resolve:()=>resolve(data),reject:()=>reject(Error('injected view read failure'))}))};
   });
   const nav=name=>page.locator('.sidebar').getByRole('button',{name,exact:true});
   const heading=page.locator('.task-content > .heading h1');
   await nav('今天').click();
   await page.waitForFunction(()=>window.fixture.navigationProbe.holds.length===1);
   assert.equal(await heading.textContent(),'收集箱');
   assert.equal(await page.locator('.task-content').getAttribute('data-view-changing'),'true');
   const visibleBody=page.locator('.task-body').first();
   assert.equal(await visibleBody.isDisabled(),true);
   await visibleBody.evaluate(el=>el.click());
   assert.equal(await page.locator('.details').count(),0);
   assert.equal(await page.getByRole('textbox',{name:'新任务名称',exact:true}).isDisabled(),true);
   assert.equal(await page.evaluate(()=>{const p=window.fixture.navigationProbe;return p.sidebar===document.querySelector('.sidebar')&&p.inbox.isConnected&&p.row.isConnected}),true);
   await nav('更多筛选').click();await nav('最近七天').click();
   await page.waitForFunction(()=>window.fixture.navigationProbe.holds.length===2);
   await page.evaluate(()=>window.fixture.navigationProbe.holds[1].resolve());
   await page.locator('.task-content > .heading h1').filter({hasText:'最近七天'}).waitFor();
   await page.evaluate(()=>window.fixture.navigationProbe.holds[0].resolve());
   await page.waitForTimeout(100);
   assert.equal(await heading.textContent(),'最近七天');
   await nav('收集箱').click();
   await page.waitForFunction(()=>window.fixture.navigationProbe.holds.length===3);
   await page.evaluate(()=>window.fixture.navigationProbe.holds[2].reject());
   await page.getByRole('alert').filter({hasText:'injected view read failure'}).waitFor();
   assert.equal(await heading.textContent(),'最近七天');
   assert.equal(await page.getByRole('textbox',{name:'新任务名称',exact:true}).isDisabled(),true);
   assert.equal(await visibleBody.isDisabled(),true);
   await page.evaluate(()=>{window.fixture.app.taskWorkspace=window.fixture.navigationProbe.original});
   await page.getByRole('button',{name:'重新读取',exact:true}).click();
   await page.locator('.task-content > .heading h1').filter({hasText:'收集箱'}).waitFor();
   await page.waitForFunction(()=>!document.querySelector('.task-content')?.dataset.viewChanging);
   assert.equal(await visibleBody.isEnabled(),true);
   assert.equal(await page.evaluate(()=>{const p=window.fixture.navigationProbe;return p.sidebar===document.querySelector('.sidebar')&&p.inbox.isConnected}),true);
   // Re-selecting the current first page must not start another read.
   await page.evaluate(()=>{const p=window.fixture.navigationProbe;p.count=0;window.fixture.app.taskWorkspace=(...args)=>{p.count++;return p.original(...args)}});
   await nav('收集箱').click();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.fixture.navigationProbe.count),0);
   await page.evaluate(()=>{window.fixture.app.taskWorkspace=window.fixture.navigationProbe.original});
   console.log('V3_STABLE_NAVIGATION_STALE_READ_RETRY_OK '+engine.name());
   console.log('V3_QUIET_WORKSPACE_LAYOUT_OK '+engine.name());
   await page.evaluate(()=>{const app=window.fixture.app;window.fixture.detailReads={children:0,activity:0};for(const [method,key] of [['taskChildrenPage','children'],['taskActivityPage','activity']]){const original=app[method];app[method]=(...args)=>{window.fixture.detailReads[key]++;return original(...args)}}});
   await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
   const detail=page.locator('.details'),title=detail.getByRole('textbox',{name:'任务标题',exact:true});
   await title.waitFor();
   await checkInspector(detail);
   assert.equal(await detail.locator('.v3-touch-properties').count(),0);
   const quick=detail.getByRole('group',{name:'任务快捷属性'});
   assert.equal(await quick.getByRole('button',{name:'计划日期',exact:true}).count(),1);
   assert.equal(await quick.getByRole('combobox',{name:'优先级',exact:true}).count(),1);
   assert.equal(await quick.getByRole('combobox',{name:'移动任务',exact:true}).count(),0);
   assert.equal(await detail.getByRole('button',{name:'计划日期',exact:true}).count(),1);
   assert.deepEqual(await detail.locator('[data-detail-section]').evaluateAll(nodes=>nodes.map(n=>n.dataset.detailSection)),['properties','notes','checklist','children','focus']);
   const steps=detail.locator('[data-detail-section=checklist]');
   assert.equal(await steps.getByRole('button',{name:'子任务',exact:true}).count(),0);
   assert.equal(await quick.getByRole('button',{name:'截止日期',exact:true}).count(),1);
   assert.equal(await quick.getByRole('button',{name:'提醒',exact:true}).count(),1);
   const tagScope=detail.locator('[data-detail-section=properties]');
   assert.equal(await detail.getByRole('button',{name:'更多详情',exact:true}).count(),0);
   const manage=detail.getByRole('button',{name:/^任务设置：/});
   const back=detail.getByRole('button',{name:'返回任务',exact:true});
   const setSave=async label=>{await manage.click();await detail.getByRole('button',{name:label,exact:true}).click();await back.click()};
   await manage.press('Enter');
   await detail.getByRole('heading',{name:'任务设置',exact:true}).waitFor();
   const related=detail.getByRole('button',{name:'关联任务',exact:true});
   assert.equal(await related.getAttribute('aria-expanded'),'false');
   await related.press('Enter');
   await detail.getByRole('region',{name:'组织关系',exact:true}).waitFor();
   assert.equal(await detail.getByRole('textbox',{name:'新标签名称',exact:true}).count(),0);
   await related.press('Enter');
   await page.keyboard.press('Escape');
   await manage.waitFor();
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')?.startsWith('任务设置：'));
   const tagEdit=tagScope.getByRole('button',{name:'编辑标签',exact:true});
   await tagEdit.click();
   await page.getByRole('dialog',{name:'编辑标签设置',exact:true}).getByRole('button',{name:'新建标签',exact:true}).click();
   await page.getByRole('textbox',{name:'新标签名称',exact:true}).fill('现场联络');
   await page.getByRole('button',{name:'创建标签',exact:true}).click();
   const choice=page.getByRole('button',{name:'#现场联络',exact:true});await choice.click();
   await page.getByRole('button',{name:'完成',exact:true}).click();
   await tagScope.getByRole('button',{name:'查看标签 现场联络 的待办',exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.fixture.detailReads),{children:0,activity:0});
   await quick.getByRole('button',{name:'计划日期',exact:true}).click();await page.getByRole('dialog',{name:'计划日期选择器',exact:true}).waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog',{name:'计划日期选择器',exact:true}).waitFor({state:'hidden'});
   // The task investment scan is opt-in and preserves source detail through
   // a delayed version refresh and failure, using the real IndexedDB model.
   await page.evaluate(()=>{const a=window.fixture.app,original=a.taskFocusModel;window.fixture.focusProbe={calls:0,original};a.taskFocusModel=(...args)=>{window.fixture.focusProbe.calls++;return original(...args)}});
   await detail.getByRole('button',{name:'时间设置',exact:true}).click();
   const focusDisclosure=detail.locator('.v3-task-focus-details');
   await focusDisclosure.locator(':scope > summary').waitFor();
   assert.equal(await page.evaluate(()=>window.fixture.focusProbe.calls),0);
   await focusDisclosure.locator(':scope > summary').click();
   const investment=focusDisclosure.getByLabel('任务专注投入',{exact:true});
   await investment.getByText('实际投入 · 1 项',{exact:true}).waitFor();
   assert.equal(await investment.locator('.record-row').filter({hasText:'实际投入'}).locator('strong').innerText(),'25 分钟');
   assert.equal(await investment.locator('.record-row').filter({hasText:'剩余预算'}).locator('strong').innerText(),'5 分钟');
   const source=investment.locator('details');await source.locator('summary').click();
   await page.evaluate(()=>{const a=window.fixture.app,original=window.fixture.focusProbe.original;let release;const gate=new Promise(r=>release=r);window.fixture.focusProbe.release=release;window.fixture.focusProbe.entered=false;a.taskFocusModel=async(...args)=>{window.fixture.focusProbe.entered=true;await gate;return original(...args)};});
   await page.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Investment refresh fixture'}));
   await page.waitForFunction(()=>window.fixture.focusProbe.entered);
   await investment.getByText('正在更新专注投入…',{exact:true}).waitFor();assert.equal(await source.getAttribute('open'),'');assert.equal(await investment.getByText('实际投入 · 1 项',{exact:true}).isVisible(),true);
   await page.evaluate(()=>{window.fixture.app.taskFocusModel=window.fixture.focusProbe.original;window.fixture.focusProbe.release()});
   await investment.getByText('正在更新专注投入…',{exact:true}).waitFor({state:'hidden'});
   await page.evaluate(()=>{const a=window.fixture.app,original=window.fixture.focusProbe.original;let fail=true;a.taskFocusModel=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture investment read failure'))}return original(...args)};});
   await page.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Investment retry fixture'}));
   await investment.getByRole('alert').filter({hasText:'fixture investment read failure'}).waitFor();assert.equal(await source.getAttribute('open'),'');
   await investment.getByRole('button',{name:'重新读取专注投入',exact:true}).click();
   await investment.getByRole('alert').waitFor({state:'hidden'});await investment.getByText('正在更新专注投入…',{exact:true}).waitFor({state:'hidden'});
   assert.equal(await source.getAttribute('open'),'');
   await focusDisclosure.locator(':scope > summary').click();await back.click();
   console.log('V3_TASK_FOCUS_DETAIL_OK '+engine.name());
   const childrenTab=detail.locator('[data-detail-section=children]').getByRole('button',{name:'子任务',exact:true});
   await childrenTab.click();
   const child=detail.getByRole('textbox',{name:'新建子任务',exact:true});await child.fill('Child draft');
   assert.ok((await page.evaluate(()=>window.fixture.detailReads)).children>=1);
   await childrenTab.click();await child.waitFor({state:'hidden'});
   await childrenTab.click();assert.equal(await child.inputValue(),'Child draft');await child.fill('');
   await childrenTab.click();
   await manage.click();
   const historyToggle=detail.getByRole('button',{name:'活动与系列历史',exact:true});
   await historyToggle.click();
   await detail.getByRole('group',{name:'任务已知时间',exact:true}).waitFor();
   await page.waitForFunction(()=>window.fixture.detailReads.activity>=1);
   await historyToggle.click();
   await back.click();
   const reads=await page.evaluate(()=>({...window.fixture.detailReads}));
   const id=await page.evaluate(()=>document.querySelector('[data-detail-task-id]').dataset.detailTaskId);
   const row=()=>page.evaluate(id=>window.fixture.app.find(id),id);
   const saved=()=>detail.getByText('已保存到本机',{exact:true}).waitFor();
   await title.fill('Automatic title');await detail.getByRole('textbox',{name:'备注',exact:true}).fill('Automatic notes');await saved();
   assert.equal((await row()).title,'Automatic title');assert.equal((await row()).notes,'Automatic notes');assert.equal((await row()).revision,'3');
   assert.deepEqual(await page.evaluate(()=>window.fixture.detailReads),reads);
   await title.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'中文'})));
   await title.fill('中文输入中');await page.waitForTimeout(1100);assert.equal((await row()).title,'Automatic title');
   await title.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'中文'})));
   await saved();assert.equal((await row()).title,'中文输入中');
   await page.evaluate(()=>{const app=window.fixture.app;window.fixture.originalExecute=app.executeFromView;app.executeFromView=async()=>{throw Error('injected local write failure')}});
   await title.fill('Retry retained draft');await detail.getByText('保存失败，草稿已保留',{exact:true}).waitFor();assert.equal(await title.inputValue(),'Retry retained draft');assert.equal((await row()).title,'中文输入中');
   await page.evaluate(()=>{window.fixture.app.executeFromView=window.fixture.originalExecute});
   await page.waitForTimeout(1100);assert.equal((await row()).title,'中文输入中');
   await detail.getByRole('button',{name:'重试保存',exact:true}).click();await saved();assert.equal((await row()).title,'Retry retained draft');
   await setSave('自动保存：开');await title.fill('Manual draft');await page.waitForTimeout(1100);assert.equal((await row()).title,'Retry retained draft');
   await detail.locator('.detail-content').evaluate(el=>{el.scrollTop=el.scrollHeight});
   const save=detail.locator('.detail-header').getByRole('button',{name:'保存任务',exact:true});
   assert.ok(await save.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}));
   await save.click();await saved();assert.equal((await row()).title,'Manual draft');
   await setSave('自动保存：关');
   // Do not automatically rebase a dirty draft onto a changed view.
   await title.fill('Unsaved stale draft');
   await page.evaluate(async id=>{const app=window.fixture.app,r=await app.find(id),v=await app.catalogVersion();await app.executeFromView({type:'task.edit',id,baseRevision:r.revision,patch:{title:'Competing local view'}},v)},id);
   await detail.getByText('版本已变化',{exact:true}).waitFor();await page.waitForTimeout(1100);assert.equal((await row()).title,'Competing local view');assert.equal(await title.inputValue(),'Unsaved stale draft');
   page.once('dialog',d=>d.accept());await detail.getByRole('button',{name:'载入新版本',exact:true}).click();await saved();
   assert.equal(await detail.locator('.detail-section-drag').count(),0);
   await title.fill('Save before switching');
   await page.locator('.task-body').filter({hasText:'制定本周计划'}).click();
   await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
   await page.waitForFunction(()=>document.querySelector('.details input[aria-label="任务标题"]')?.value==='制定本周计划'||document.querySelector('.details textarea[aria-label="任务标题"]')?.value==='制定本周计划');
   assert.equal((await row()).title,'Save before switching');
   await page.locator('.task-body').filter({hasText:'Save before switching'}).click();
   await page.waitForFunction(()=>document.querySelector('[data-detail-task-id]')?.dataset.detailTaskId!==undefined&&document.querySelector('.details [aria-label="任务标题"]')?.value==='Save before switching');
   await page.evaluate(()=>{const app=window.fixture.app;window.fixture.originalExecute=app.executeFromView;app.executeFromView=async()=>{throw Error('switch write failure')}});
   await title.fill('Switch failure draft');
   await page.locator('.task-body').filter({hasText:'制定本周计划'}).click();
   await detail.getByText('保存失败，草稿已保留',{exact:true}).waitFor();
   assert.equal(await title.inputValue(),'Switch failure draft');assert.equal((await row()).title,'Save before switching');
   await page.evaluate(()=>{window.fixture.app.executeFromView=window.fixture.originalExecute});
   await detail.getByRole('button',{name:'重试保存',exact:true}).click();await saved();
   await title.fill('Save on close');await page.getByRole('button',{name:'切换详情面板',exact:true}).click();await detail.waitFor({state:'detached'});assert.equal((await row()).title,'Save on close');
   await page.locator('.task-body').filter({hasText:'Save on close'}).click();
   await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
   assert.equal(await detail.locator('[data-detail-section]').first().getAttribute('data-detail-section'),'properties');
   // Shared original property rows: list identity and status/progress geometry.
   await manage.click();
   const organization=detail.locator('[data-detail-section=organization]');
   assert.equal(await organization.locator('.v3-quick-list .property-list-value svg').count(),1);
   await organization.locator('.property-grid .editable-property').first().waitFor();
   assert.equal(await organization.locator('.property-grid .editable-property').count(),4);
   await organization.getByRole('button',{name:'任务进度',exact:true}).waitFor();
   await back.click();
   // The tag editor stays directly accessible in the property card.
   await tagScope.getByText('#重要',{exact:true}).waitFor();
   await tagScope.getByRole('button',{name:'编辑标签',exact:true}).click();
   const tags=page.getByRole('dialog',{name:'编辑标签设置',exact:true});
   const development=tags.getByRole('button',{name:'#开发',exact:true});
   await development.waitFor();await development.click();
   await tagScope.getByText('#开发',{exact:true}).waitFor();
   await waitForState(page,async id=>{const app=window.fixture.app;const d=await app.taskDetail(id);return d.assignedTags.some(t=>t.name==='开发')&&d.assignedTags.some(t=>t.name==='重要')},id);
   await development.click();
   await tagScope.getByText('#开发',{exact:true}).waitFor({state:'detached'});
   await tags.getByRole('button',{name:'完成',exact:true}).click();
   await tags.waitFor({state:'hidden'});
   await detail.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'detached'});
   const capture=page.getByRole('textbox',{name:'新任务名称',exact:true});
   await capture.fill('Continuous capture one');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Continuous capture one'}).waitFor();await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='新任务名称');assert.equal(await detail.count(),0);
   await capture.fill('Continuous capture two');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Continuous capture two'}).waitFor();assert.equal(await detail.count(),0);
   await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
   await capture.fill('Today capture');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Today capture'}).waitFor();
   assert.equal(await page.evaluate(async()=>{const app=window.fixture.app,l=(await app.listCatalog('list')).find(r=>r.name==='收集箱'),r=(await app.listActiveTasks(l.id)).find(r=>r.title==='Today capture');const n=new Date();return r.start?.kind==='date'&&r.start.date===[n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')}),true);
   await page.locator('.sidebar').getByRole('button',{name:'收集箱',exact:true}).click();
   const preview=page.locator('#v3-capture-preview');
   const localTomorrow=await page.evaluate(()=>{const n=new Date();n.setDate(n.getDate()+1);return [n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')});
   await capture.fill('明天下午3点整理项目文档 !3 积分2');
   await preview.getByText('整理项目文档',{exact:true}).waitFor();
   await preview.getByText(localTomorrow+' 15:00',{exact:true}).waitFor();await preview.getByText('高优先级',{exact:true}).waitFor();await preview.getByText('2 积分',{exact:true}).waitFor();
   await capture.press('Enter');await page.locator('.task-body').filter({hasText:'整理项目文档'}).waitFor();await preview.waitFor({state:'detached'});
   const getTask=title=>page.evaluate(async title=>{const app=window.fixture.app,l=(await app.listCatalog('list')).find(r=>r.name==='收集箱');return (await app.listActiveTasks(l.id)).find(r=>r.title===title)},title);
   const parsed=await getTask('整理项目文档');assert.deepEqual(parsed.start,{kind:'floating',dateTime:localTomorrow+'T15:00'});assert.equal(parsed.priority,3);assert.equal(parsed.points,2);
   await capture.fill('保留 明天 !3');await preview.getByRole('button',{name:'保留原文',exact:true}).click();await preview.getByText('将按原文创建，不提取日期或属性',{exact:true}).waitFor();
   assert.equal(await capture.inputValue(),'保留 明天 !3');await preview.getByRole('button',{name:'恢复识别',exact:true}).click();await preview.getByText('保留',{exact:true}).waitFor();
   await capture.press('Escape');await preview.getByText('将按原文创建，不提取日期或属性',{exact:true}).waitFor();
   await capture.press('Enter');await page.locator('.task-body').filter({hasText:'保留 明天 !3'}).waitFor();
   assert.equal((await getTask('保留 明天 !3')).start,null);assert.equal((await getTask('保留 明天 !3')).priority,0);
   await capture.fill('明天 !3');await preview.getByText(/识别后标题为空/).waitFor();assert.equal(await page.getByRole('button',{name:'创建任务',exact:true}).isDisabled(),true);
   await capture.press('Enter');assert.equal(await capture.inputValue(),'明天 !3');await preview.getByRole('button',{name:'保留原文',exact:true}).click();await capture.press('Enter');await page.locator('.task-body').filter({hasText:'明天 !3'}).first().waitFor();
   await capture.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'明天'})));await capture.fill('中文组字 明天');
   assert.equal(await preview.count(),0);await capture.press('Enter');assert.equal(await capture.inputValue(),'中文组字 明天');
   await capture.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'明天'})));await preview.getByText('中文组字',{exact:true}).waitFor();await capture.press('Enter');await page.locator('.task-body').filter({hasText:'中文组字'}).waitFor();
   await page.getByRole('button',{name:'新建分类',exact:true}).click();
   await page.getByRole('menuitem',{name:'新建清单',exact:true}).click();
   const create=page.getByRole('dialog',{name:'新建清单',exact:true});
   await create.waitFor();await create.getByRole('textbox',{name:'清单首个任务（可选）',exact:true}).fill('Unsaved first task');
   page.once('dialog',d=>d.dismiss());await create.getByRole('button',{name:'关闭',exact:true}).click();
   assert.equal(await create.getByRole('textbox',{name:'清单首个任务（可选）',exact:true}).inputValue(),'Unsaved first task');
   await page.evaluate(()=>{const el=document.querySelector('.entity-dialog[data-state=open]');window.catalogExit={el,states:[]};new MutationObserver(()=>window.catalogExit.states.push({state:el.dataset.state,inert:el.inert,content:!!el.querySelector('form')})).observe(el,{attributes:true,attributeFilter:['data-state','inert']})});
   page.once('dialog',d=>d.accept());await create.getByRole('button',{name:'关闭',exact:true}).click();await page.waitForFunction(()=>!window.catalogExit.el.isConnected);
   await page.getByRole('button',{name:'新建分类',exact:true}).click();await page.getByRole('menuitem',{name:'新建清单',exact:true}).click();await create.waitFor();
   assert.equal(await create.getByRole('textbox',{name:'清单首个任务（可选）',exact:true}).inputValue(),'');

   await create.getByRole('textbox',{name:'新清单名称',exact:true}).fill('Quiet list');
   await create.getByRole('textbox',{name:'清单首个任务（可选）',exact:true}).fill('First quiet task');
   assert.equal(await create.getByRole('button',{name:'颜色',exact:true}).count(),0);
   await create.getByRole('button',{name:'创建清单',exact:true}).click();
   await page.locator('.task-body').filter({hasText:'First quiet task'}).waitFor();
   await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
   assert.equal(await detail.getByRole('textbox',{name:'任务标题',exact:true}).inputValue(),'First quiet task');
   assert.equal(await page.evaluate(async()=>{const a=window.fixture.app,l=(await a.listCatalog('list')).find(r=>r.name==='Quiet list');return (await a.listActiveTasks(l.id)).length}),1);
   console.log('V3_QUIET_CREATE_LIST_ATOMIC_OK '+engine.name());
   console.log('V3_SMART_CAPTURE_PREVIEW_LITERAL_IME_OK '+engine.name());
   assert.deepEqual(errors,[]);await page.close();console.log('V3_DETAIL_CONTENT_FIRST_DISCLOSURE_AUTOSAVE_CAPTURE_OK '+engine.name());
   const plan=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});plan.setDefaultTimeout(10000);
   try{
    await plan.goto('http://127.0.0.1:'+server.address().port+'/');await plan.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await plan.evaluate(()=>window.fixtureError),undefined);
    await plan.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
    const month=plan.getByRole('region',{name:'月历',exact:true});
    await month.getByLabel('规划日期').fill('2026-12-06');
    await month.locator('.calendar-main [data-date="2026-12-06"]').first().waitFor();
    const surface=month.locator('.v3-calendar-surface'),gridStyle=await surface.evaluate(e=>{const table=e.querySelector('[role=table]');return {width:e.clientWidth,gridWidth:table.getBoundingClientRect().width,radius:getComputedStyle(table).borderRadius,overflow:getComputedStyle(table).overflow,header:!!e.querySelector('.v3-calendar-header'),day:!!e.querySelector('.v3-calendar-day')}});
    const frame=await surface.evaluate(e=>{const f=getComputedStyle(e,'::after'),t=e.querySelector('[role=table]');return {pointer:f.pointerEvents,radius:f.borderRadius,border:f.borderTopWidth,style:f.borderTopStyle,content:f.content,tableBorder:getComputedStyle(t).borderTopColor,height:e.getBoundingClientRect().height,gridHeight:t.getBoundingClientRect().height}});
    assert.equal(frame.pointer,'none');assert.equal(frame.border,'1px');assert.equal(frame.style,'solid');assert.notEqual(frame.content,'none');assert.equal(frame.radius,gridStyle.radius);assert.equal(frame.tableBorder,'rgba(0, 0, 0, 0)');assert.ok(Math.abs(frame.height-frame.gridHeight)<=2,'frame must follow the entire grid');
    const originalViewport=plan.viewportSize();
    await plan.setViewportSize({width:1440,height:800});
    const scrollport=plan.locator('.task-content');
    await scrollport.evaluate(e=>e.scrollTop=0);
    await plan.waitForFunction(()=>{const c=document.querySelector('.task-content'),h=document.querySelector('.v3-calendar-header');return h&&c.scrollHeight-c.clientHeight>h.getBoundingClientRect().top-c.getBoundingClientRect().top+10});
    await scrollport.evaluate(e=>{const h=e.querySelector('.v3-calendar-header');e.scrollTop=h.getBoundingClientRect().top-e.getBoundingClientRect().top+20});
    await plan.waitForFunction(()=>Math.abs(document.querySelector('.v3-calendar-header').getBoundingClientRect().top-document.querySelector('.task-content').getBoundingClientRect().top)<=1);
    await scrollport.evaluate(e=>e.scrollTop=0);
    await plan.setViewportSize(originalViewport);
    assert.ok(Math.abs(gridStyle.width-gridStyle.gridWidth)<=2,'calendar must fill its surface');assert.ok(parseFloat(gridStyle.radius)>=8,'calendar inherits shared radius');assert.equal(gridStyle.overflow,'visible');assert.ok(gridStyle.header&&gridStyle.day);

    await month.getByRole('button',{name:'新建事件',exact:true}).waitFor();
    await plan.waitForFunction(()=>!document.querySelector('.v3-planning-heading button')?.disabled);
    assert.equal(await month.getByLabel('规划事件标题').count(),0);
    assert.equal(await month.locator('.fc-toolbar-title').count(),0);
    // Keep the visual exit measurable while verifying it cannot submit.
    await plan.addStyleTag({content:'.v3-calendar-event-dialog[data-state=closed]{animation-duration:450ms!important}'});
    const beforeCancel=await plan.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount);
    await month.getByRole('button',{name:'新建事件',exact:true}).click();
    const create=plan.getByRole('dialog',{name:'新建全天事件',exact:true});
    await create.getByLabel('规划事件标题').fill('Discarded calendar draft');
    plan.once('dialog',d=>d.dismiss());
    await create.getByRole('button',{name:'取消',exact:true}).click();
    assert.equal(await create.getByLabel('规划事件标题').inputValue(),'Discarded calendar draft');
    plan.once('dialog',d=>d.accept());
    await create.getByRole('button',{name:'取消',exact:true}).click();
    const closing=plan.locator('.v3-calendar-event-dialog[data-state=closed]');
    await closing.waitFor({state:'attached'});
    assert.equal(await closing.getAttribute('aria-hidden'),'true');
    assert.equal(await closing.evaluate(el=>el.inert),true);
    assert.equal(await closing.locator('input[aria-label="规划事件标题"]').inputValue(),'Discarded calendar draft');
    await closing.waitFor({state:'detached'});
    assert.equal(await plan.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),beforeCancel);
    await month.getByRole('button',{name:'新建事件',exact:true}).click();
    assert.equal(await create.getByLabel('规划事件标题').inputValue(),'');await create.getByLabel('规划事件标题').fill('Calendar modal fixture');
    await create.getByRole('button',{name:'创建规划事件',exact:true}).click();await create.waitFor({state:'hidden'});
    const event=month.locator('[data-planning-event^="event:"]').filter({hasText:'Calendar modal fixture'}).first();await event.waitFor();
    await event.click();const edit=plan.getByRole('dialog',{name:'编辑日历事件',exact:true});
    await edit.getByLabel('编辑事件标题').fill('Discarded edit draft');
    await edit.getByRole('button',{name:'取消',exact:true}).click();
    await closing.waitFor({state:'attached'});
    assert.equal(await closing.locator('input[aria-label="编辑事件标题"]').inputValue(),'Discarded edit draft');
    assert.equal(await closing.evaluate(el=>el.inert),true);
    await closing.waitFor({state:'detached'});
    await event.click();assert.equal(await edit.getByLabel('编辑事件标题').inputValue(),'Calendar modal fixture');
    await edit.getByLabel('编辑事件标题').fill('Calendar edited fixture');
    await edit.getByRole('button',{name:'保存事件标题',exact:true}).click();await edit.waitFor({state:'hidden'});
    await month.locator('[data-planning-event^="event:"]').filter({hasText:'Calendar edited fixture'}).first().waitFor();
    await plan.waitForFunction(()=>!document.querySelector('.v3-planning-heading button')?.disabled);
    await plan.evaluate(()=>{const app=window.fixture.app,original=app.boardWindow;window.fixture.planProbe={original,holds:[],grid:document.querySelector('.calendar-main'),day:document.querySelector('.calendar-main [data-date="2026-12-06"]')};app.boardWindow=async(...args)=>{const result=await original(...args);return new Promise((resolve,reject)=>window.fixture.planProbe.holds.push({resolve:()=>resolve(result),reject:()=>reject(Error('injected planning read failure'))}))}});
    await month.getByRole('button',{name:'下一时间范围',exact:true}).click();
    await plan.waitForFunction(()=>window.fixture.planProbe.holds.length===1);
    assert.equal(await month.locator('.v3-planning-heading small').textContent(),'2026 年 12 月');
    assert.equal(await month.getByRole('button',{name:'新建事件',exact:true}).isDisabled(),true);
    assert.equal(await plan.evaluate(()=>window.fixture.planProbe.grid===document.querySelector('.calendar-main')&&window.fixture.planProbe.day.isConnected),true);
    await month.getByRole('button',{name:'下一时间范围',exact:true}).click();
    await plan.waitForFunction(()=>window.fixture.planProbe.holds.length===2);
    await plan.evaluate(()=>window.fixture.planProbe.holds[1].resolve());
    await month.locator('.v3-planning-heading small').filter({hasText:'2027 年 02 月'}).waitFor();
    await plan.evaluate(()=>window.fixture.planProbe.holds[0].resolve());await plan.waitForTimeout(100);
    assert.equal(await month.locator('.v3-planning-heading small').textContent(),'2027 年 02 月');
    assert.equal(await plan.evaluate(()=>window.fixture.planProbe.grid===document.querySelector('.calendar-main')),true);
    await month.getByRole('button',{name:'上一时间范围',exact:true}).click();
    await plan.waitForFunction(()=>window.fixture.planProbe.holds.length===3);
    await plan.evaluate(()=>window.fixture.planProbe.holds[2].reject());
    await month.getByRole('alert').filter({hasText:'injected planning read failure'}).waitFor();
    assert.equal(await month.locator('.v3-planning-heading small').textContent(),'2027 年 02 月');
    assert.equal(await month.getByRole('button',{name:'新建事件',exact:true}).isDisabled(),true);
    await plan.evaluate(()=>window.fixture.app.boardWindow=window.fixture.planProbe.original);
    await month.getByRole('button',{name:'重新读取',exact:true}).click();await month.locator('.v3-planning-heading small').filter({hasText:'2027 年 01 月'}).waitFor();
    assert.equal(await plan.locator('.sidebar').getByRole('button',{name:'视图',exact:true}).getAttribute('aria-expanded'),'true');
    await plan.locator('.sidebar').getByRole('button',{name:'看板',exact:true}).click();
    const board=plan.getByRole('region',{name:'看板',exact:true});await board.locator('.board-grid').waitFor();
    assert.equal(await board.getByLabel('规划日期').count(),0);
    assert.equal(await board.getByLabel('进行中列 WIP 上限',{exact:true}).count(),0);
    await board.getByRole('button',{name:'看板设置',exact:true}).click();await board.getByLabel('进行中列 WIP 上限',{exact:true}).waitFor();
    await board.getByRole('button',{name:'看板设置',exact:true}).click();
    await plan.evaluate(()=>{const app=window.fixture.app,original=app.boardWindow;window.fixture.boardProbe={original,holds:[],grid:document.querySelector('.board-grid'),cards:[...document.querySelectorAll('[data-board-task]')].map(n=>n.dataset.boardTask)};app.boardWindow=async(...args)=>{const result=await original(...args);return new Promise(resolve=>window.fixture.boardProbe.holds.push({resolve:()=>resolve(result)}))}});
    await board.getByRole('combobox',{name:'规划清单'}).click();await plan.getByRole('option',{name:'工作项目',exact:true}).click();
    await plan.waitForFunction(()=>window.fixture.boardProbe.holds.length===1);
    assert.equal(await plan.evaluate(()=>{const p=window.fixture.boardProbe;return p.grid===document.querySelector('.board-grid')&&JSON.stringify(p.cards)===JSON.stringify([...document.querySelectorAll('[data-board-task]')].map(n=>n.dataset.boardTask))}),true);
    assert.equal(await board.locator('[data-board-task][draggable=true]').count(),0);
    await plan.evaluate(()=>window.fixture.boardProbe.holds[0].resolve());
    await plan.waitForFunction(()=>document.querySelector('.v3-planning-state')?.textContent==='');
    assert.equal(await plan.evaluate(()=>window.fixture.boardProbe.grid===document.querySelector('.board-grid')),true);
    await plan.evaluate(()=>window.fixture.app.boardWindow=window.fixture.boardProbe.original);
    console.log('V3_BOARD_STABLE_SCOPE_DISCLOSURE_OK '+engine.name());
    console.log('V3_PLANNING_STABLE_MONTH_EVENT_MODAL_OK '+engine.name());
   }finally{await plan.close()}
   const life=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});life.setDefaultTimeout(10000);
   try{
    await life.goto('http://127.0.0.1:'+server.address().port+'/');await life.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await life.evaluate(()=>window.fixtureError),undefined);
    await life.locator('.sidebar').getByRole('button',{name:'习惯',exact:true}).click();
    const panel=life.getByRole('region',{name:'习惯',exact:true});await panel.getByRole('button',{name:'新建习惯',exact:true}).waitFor();
    assert.equal(await panel.getByLabel('业务名称',{exact:true}).count(),0);
    const existing=panel.locator('.habit-row').filter({hasText:'每日阅读'});await existing.waitFor();
    assert.equal(await existing.locator('.habit-days button').count(),7);
    const summary=existing.locator('summary').filter({hasText:'更正当日总量'});
    assert.equal(await existing.getByLabel('数量 每日阅读',{exact:true}).isVisible(),false);
    await summary.click();await existing.getByLabel('数量 每日阅读',{exact:true}).waitFor();
    await summary.click();await existing.getByLabel('数量 每日阅读',{exact:true}).waitFor({state:'hidden'});
    await panel.getByRole('button',{name:'新建习惯',exact:true}).click();const create=life.getByRole('dialog',{name:'新建习惯',exact:true});
    await create.getByLabel('业务名称',{exact:true}).fill('Daily walk');
    await create.getByRole('button',{name:'创建习惯',exact:true}).click();await create.waitFor({state:'hidden'});
    const added=panel.locator('.habit-row').filter({hasText:'Daily walk'});await added.waitFor();
    await added.getByRole('button',{name:'打卡 Daily walk',exact:true}).click();
    await added.getByRole('button',{name:'取消打卡 Daily walk',exact:true}).waitFor();
    assert.equal(await life.evaluate(async()=>{const a=window.fixture.app,r=(await a.listCatalog('habit')).find(r=>r.name==='Daily walk');return !!r&&r.mode==='binary'}),true);
    await life.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const focus=life.getByRole('region',{name:'专注',exact:true});await focus.getByRole('button',{name:'开始专注',exact:true}).waitFor();
    assert.equal(await focus.locator('.v3-focus-help').evaluate(e=>e.open),false);
    assert.equal(await focus.locator('.v3-focus-metrics').evaluate(e=>getComputedStyle(e).display),'grid');
    await focus.locator('.v3-focus-help summary').click();assert.equal(await focus.locator('.v3-focus-help').evaluate(e=>e.open),true);
    console.log('V3_LIFE_LAYOUT_HABIT_CREATE_CHECKIN_FOCUS_OK '+engine.name());
   }finally{await life.close()}
   const paged=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});paged.setDefaultTimeout(10000);
   try{
    await paged.goto('http://127.0.0.1:'+server.address().port+'/?multipage=1');
    await paged.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await paged.evaluate(()=>window.fixtureError),undefined);
    await paged.locator('.sidebar').getByRole('button',{name:'分页测试清单',exact:true}).click();
    const rowAt=n=>paged.locator('.task-body').filter({hasText:'分页任务 '+String(n).padStart(3,'0')});
    const bar=paged.locator('.v3-bulk-bar'),next=paged.getByRole('button',{name:'下一页',exact:false}),prev=paged.getByRole('button',{name:'上一页',exact:false});
    await rowAt(1).waitFor();
    await rowAt(1).click({modifiers:['Meta']});
    await bar.getByText('已选 1 项',{exact:true}).waitFor();
    await next.click();await rowAt(51).waitFor();
    await bar.getByText('已选 1 项（其他页或折叠分组 1 项）',{exact:true}).waitFor();
    await rowAt(51).click({modifiers:['Meta']});await bar.getByText('已选 2 项（其他页或折叠分组 1 项）',{exact:true}).waitFor();
    await prev.click();await rowAt(1).waitFor();assert.equal(await rowAt(1).locator('..').evaluate(e=>e.classList.contains('checked')),true);
    await bar.getByRole('combobox',{name:'批量优先级'}).click();await paged.getByRole('option',{name:'高优先级',exact:true}).click();
    await bar.getByRole('button',{name:'应用批量优先级',exact:true}).click();
    await paged.getByText('批量优先级已保存到本机',{exact:true}).waitFor();
    assert.deepEqual(await paged.evaluate(async()=>{const a=window.fixture.app;const rows=await a.listActiveTasks('40000000-0000-4000-8000-000000000900');return rows.filter(r=>r.priority===3).map(r=>r.title).sort()}),['分页任务 001','分页任务 051']);
    await bar.waitFor({state:'detached'});
    await paged.getByRole('button',{name:'清单管理',exact:true}).click();
    await paged.getByRole('menuitem',{name:'选择任务',exact:true}).click();
    await paged.getByRole('button',{name:'选择本页待办',exact:true}).click();await bar.getByText('已选 50 项',{exact:true}).waitFor();
    await next.click();await rowAt(51).waitFor();await paged.getByRole('button',{name:'选择本页待办',exact:true}).click();
    await bar.getByText('已选 100 项（其他页或折叠分组 50 项）',{exact:true}).waitFor();
    assert.equal(await bar.getByRole('button',{name:'批量属性编辑'}).isDisabled(),true);
    await next.click();await rowAt(101).waitFor();await paged.getByRole('button',{name:'选择本页待办',exact:true}).click();
    await paged.getByText('最多选择 100 项任务；批量属性编辑最多 50 项',{exact:true}).waitFor();
    await bar.getByText('已选 100 项（其他页或折叠分组 100 项）',{exact:true}).waitFor();
    await prev.click();await rowAt(51).waitFor();await bar.getByRole('button',{name:'取消选择本页',exact:true}).click();
    await bar.getByText('已选 50 项（其他页或折叠分组 50 项）',{exact:true}).waitFor();
    // Version changes invalidate selections rather than silently rebasing.
    await paged.evaluate(async()=>{const a=window.fixture.app,id='40000000-0000-4000-8000-000000001120',r=await a.find(id);await a.executeFromView({type:'task.edit',id,baseRevision:r.revision,patch:{title:'External edit'}},await a.catalogVersion())});
    await bar.getByRole('button',{name:'退出选择'}).waitFor({state:'detached'});
    console.log('V3_CROSS_PAGE_SELECTION_ATOMIC_PRIORITY_LIMIT_OK '+engine.name());
   }finally{await paged.close()}
   const phone=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});phone.setDefaultTimeout(10000);
   await phone.goto('http://127.0.0.1:'+server.address().port+'/');await phone.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await phone.evaluate(()=>window.fixtureError),undefined);
   await phone.locator('.task-body').filter({hasText:'整理今天的任务'}).click();const mobileDetail=phone.locator('.details');
   await mobileDetail.getByRole('group',{name:'任务快捷属性'}).waitFor();
   await checkInspector(mobileDetail);
   assert.equal(await mobileDetail.getByRole('navigation',{name:'任务详情分区'}).count(),0);
   const attrs=mobileDetail.getByRole('group',{name:'任务快捷属性'});
   const mobileManage=mobileDetail.getByRole('button',{name:/^任务设置：/});
   const mobileBack=mobileDetail.getByRole('button',{name:'返回任务',exact:true});
   for(const target of [mobileManage,attrs.getByRole('button',{name:'计划日期'}),attrs.getByRole('combobox',{name:'优先级'})]){
    assert.ok((await target.boundingBox()).height>=44);
   }
   await mobileManage.click();
   await mobileDetail.getByRole('combobox',{name:'移动任务'}).waitFor();
   await mobileDetail.getByRole('button',{name:'自动保存：开'}).click();
   await mobileBack.click();await mobileManage.click();
   await mobileDetail.getByRole('button',{name:'自动保存：关'}).click();
   await mobileBack.click();
   await mobileDetail.getByRole('button',{name:'安排',exact:true}).click();
   await mobileDetail.getByRole('heading',{name:'安排任务',exact:true}).waitFor();
   await mobileBack.click();
   await phone.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='时间设置');
   assert.ok(await phone.evaluate(()=>document.querySelector('.detail-content').scrollWidth<=document.querySelector('.detail-content').clientWidth+1));
   await mobileDetail.getByRole('textbox',{name:'任务标题',exact:true}).fill('Mobile autosave');
   await mobileDetail.getByText('已保存到本机',{exact:true}).waitFor();
   await mobileDetail.getByRole('button',{name:'关闭详情',exact:true}).click();await mobileDetail.waitFor({state:'detached'});
   await phone.locator('.task-body').filter({hasText:'Mobile autosave'}).waitFor();
   const mobileCapture=phone.getByRole('textbox',{name:'新任务名称',exact:true});
   await mobileCapture.fill('明天下午3点半整理一份较长的项目文档 !3 积分2');
   await phone.locator('#v3-capture-preview').getByText('整理一份较长的项目文档',{exact:true}).waitFor();
   assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await phone.locator('#v3-capture-preview').getByRole('button',{name:'保留原文',exact:true}).click();
   await mobileCapture.press('Enter');await phone.locator('.task-body').filter({hasText:'明天下午3点半整理一份较长的项目文档 !3 积分2'}).waitFor();

   await phone.close();console.log('V3_DETAIL_AUTOSAVE_MOBILE_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

async function checkInspector(detail){
 const header=detail.locator('.detail-header');
 assert.equal(await header.getByRole('status').count(),1);
 assert.equal(await detail.locator('.v3-edit-status').count(),1);
 assert.ok(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 assert.equal(await detail.getByRole('button',{name:/自动保存：/}).count(),0);
}

test('tag choices keep their place during refresh and reject mismatched replies',()=>localWorkspace(async(page,engine)=>{
 await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
 const properties=page.locator('.details [data-detail-section=properties]');
 await properties.getByRole('button',{name:'编辑标签',exact:true}).click();
 const popover=page.getByRole('dialog',{name:'编辑标签设置',exact:true});
 const choice=popover.getByRole('button',{name:'#开发',exact:true});
 await choice.waitFor();
 const size=()=>popover.evaluate(el=>[el.offsetWidth,el.offsetHeight]);
 const initial=await size();
 await choice.evaluate(node=>{
  const app=window.fixture.app,read=app.taskOrganization,write=app.executeFromView;
  const probe=window.fixture.tagsProbe={node,writes:0,held:[]};
  app.executeFromView=(...args)=>{probe.writes++;return write(...args)};
  app.taskOrganization=async(...args)=>{
   const data=await read(...args);
   return new Promise(resolve=>probe.held.push(stale=>resolve(stale?{...data,viewVersion:'0'}:data)));
  };
 });
 await choice.click();
 await page.waitForFunction(()=>window.fixture.tagsProbe.held.length===1);
 await properties.getByText('#开发',{exact:true}).waitFor();
 assert.deepEqual(await size(),initial,engine);
 assert.equal(await choice.evaluate(node=>node===window.fixture.tagsProbe.node&&node.disabled),true);
 await choice.evaluate(el=>el.click());
 await page.evaluate(()=>window.fixture.tagsProbe.held[0](true));
 await popover.getByRole('alert').filter({hasText:'标签版本已变化'}).waitFor();
 assert.equal(await choice.isDisabled(),true);
 assert.equal(await page.evaluate(()=>window.fixture.tagsProbe.writes),1);
 await popover.getByRole('button',{name:'重新读取',exact:true}).click();
 await page.waitForFunction(()=>window.fixture.tagsProbe.held.length===2);
 await page.evaluate(()=>window.fixture.tagsProbe.held[1](false));
 await popover.locator('.tag-chip:not(:disabled)').first().waitFor();
 assert.equal(await choice.evaluate(node=>node===window.fixture.tagsProbe.node&&!node.disabled),true);
 assert.equal(await choice.getAttribute('aria-pressed'),'true');
 assert.deepEqual(await size(),initial);
 await popover.getByRole('button',{name:'完成',exact:true}).click();
 await popover.waitFor({state:'hidden'});
},{reducedMotion:'no-preference'}));

for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
test('任务日期草稿跨刷新保留，外部改期后拒绝旧选择 · '+viewport.width,async()=>{
 await localWorkspace(async page=>{
  await page.locator('.task-body').filter({hasText:'整理今天的任务'}).first().click();
  const trigger=page.locator('.details').getByRole('button',{name:'计划日期',exact:true});
  const dialog=page.getByRole('dialog',{name:'计划日期选择器',exact:true});
  const button=name=>dialog.getByRole('button',{name,exact:true});
  await trigger.click();
  await button('明天').click();
  assert.equal(await button('明天').getAttribute('aria-pressed'),'true');

  // Hold the workspace read after committing an edit to an unrelated task.
  const {id,today}=await page.evaluate(async()=>{
   const app=window.fixture.app,id=document.querySelector('[data-detail-task-id]').dataset.detailTaskId;
   const other=[...document.querySelectorAll('.task-body[data-task-id]')].map(el=>el.dataset.taskId).find(key=>key&&key!==id);
   if(!other)throw Error('missing second fixture task');
   const original=app.taskWorkspace,today=(await app.find(id)).start.date,task=await app.find(other);
   let release;
   const gate=new Promise(resolve=>release=resolve);
   window.dateRefresh={ready:false,release:()=>{app.taskWorkspace=original;release()}};
   app.taskWorkspace=async(...args)=>{
    const value=await original(...args);window.dateRefresh.ready=true;await gate;return value;
   };
   await app.executeFromView({type:'task.edit',id:other,baseRevision:task.revision,patch:{title:'另一条任务'}},await app.catalogVersion());
   return {id,today};
  });
  const readDate=()=>page.evaluate(async key=>(await window.fixture.app.find(key)).start.date,id);
  try{
   await page.waitForFunction(()=>window.dateRefresh.ready);
   assert.equal(await dialog.isVisible(),true);
   assert.equal(await trigger.isDisabled(),true);
   assert.equal(await button('确定').isDisabled(),true);
   assert.equal(await button('清除').isDisabled(),true);
   assert.equal(await readDate(),today);
  }finally{await page.evaluate(()=>window.dateRefresh.release())}
  await page.locator('.task-body').filter({hasText:'另一条任务'}).first().waitFor();
  assert.equal(await button('明天').getAttribute('aria-pressed'),'true');
  await button('确定').click();
  const next=new Date(today+'T00:00:00Z');
  next.setUTCDate(next.getUTCDate()+1);
  const tomorrow=next.toISOString().slice(0,10);
  await page.locator('.details').getByText('已保存到本机',{exact:true}).waitFor();
  assert.equal(await readDate(),tomorrow);

  // A concurrent change to this task must remain authoritative.
  await trigger.filter({hasText:tomorrow}).click();
  await button('下周').click();
  await page.evaluate(async({id,today})=>{
   const app=window.fixture.app,{revision,deadline,durationMinutes}=await app.find(id);
   // Even a one-frame conflict notice moves the anchor beneath the open
   // calendar. Observe added nodes, including those removed before polling.
   const alerts=[];
   const changes=new MutationObserver(records=>{
    for(const r of records)for(const node of r.addedNodes){
     if(node instanceof Element&&(node.matches('[role=alert]')||node.querySelector('[role=alert]')))alerts.push(node.textContent);
    }
   });
   changes.observe(document.querySelector('.details'),{childList:true,subtree:true});
   window.finishDateProbe=()=>{changes.disconnect();return alerts};
   await app.executeFromView({type:'task.schedule',id,baseRevision:revision,start:{kind:'date',date:today},deadline,durationMinutes},await app.catalogVersion());
  },{id,today});
  await trigger.filter({hasText:today}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.finishDateProbe()),[]);
  await button('确定').click();
  await dialog.getByRole('alert').filter({hasText:'日期已变化，请重新打开选择器。'}).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await readDate(),today);
  assert.equal(await trigger.isVisible(),true);
 },{viewport});
});
}

// Index readiness can refresh the workspace between a write and a click.
// Keep the simulated failure in place until the actual Retry gesture.
async function failCatalogUntilRetry(page,externalWrite){
 await page.evaluate(async externalWrite=>{
  const app=window.fixture.app,read=app.taskWorkspace;
  app.taskWorkspace=async()=>{throw Error('fixture catalog read failed')};
  document.addEventListener('click',()=>{app.taskWorkspace=read},{capture:true,once:true});
  if(externalWrite)await app.execute({type:'list.create',id:crypto.randomUUID(),name:'外部清单'});
  else app.refreshFromPeer();
 },externalWrite);
}

test('分类菜单随读取状态禁用，标签草稿可在读取失败后重试',async()=>{
 await localWorkspace(async page=>{
  const add=page.getByRole('button',{name:'新建分类',exact:true});
  const newTag=page.getByRole('menuitem',{name:'新建标签',exact:true});
  await add.click();
  await newTag.waitFor();
  await page.evaluate(async()=>{
   const app=window.fixture.app,original=app.taskWorkspace;
   let release;
   const gate=new Promise(resolve=>release=resolve);
   window.catalogRead={entered:false,release:()=>{app.taskWorkspace=original;release()}};
   app.taskWorkspace=async(...args)=>{
    const value=await original(...args);window.catalogRead.entered=true;await gate;return value;
   };
   await app.execute({type:'list.create',id:crypto.randomUUID(),name:'另一处创建的清单'});
  });
  try{
   await page.waitForFunction(()=>window.catalogRead.entered);
   assert.equal(await newTag.isDisabled(),true);
   for(const label of ['新建文件夹','新建清单']){
    assert.equal(await page.getByRole('menuitem',{name:label,exact:true}).isDisabled(),true);
   }
   assert.equal(await page.locator('.sidebar button[aria-label="新建分类"]').isDisabled(),true);
   assert.equal(await page.locator('.sidebar button[aria-label="新建标签"]').isDisabled(),true);
  }finally{await page.evaluate(()=>window.catalogRead.release())}

  await newTag.click();
  const dialog=page.getByRole('dialog',{name:'新建标签',exact:true});
  const name=dialog.getByLabel('分类名称'),save=dialog.getByRole('button',{name:'保存分类'});
  await name.fill('季度整理');
  await failCatalogUntilRetry(page,false);
  const retry=dialog.getByRole('button',{name:'重新读取',exact:true});
  await retry.waitFor();
  assert.equal(await name.inputValue(),'季度整理');
  assert.equal(await save.isDisabled(),true);
  await retry.click();
  await save.click();
  await dialog.waitFor({state:'hidden'});
  const names=await page.evaluate(async()=>(await window.fixture.app.listCatalog('tag')).map(t=>t.name));
  assert.equal(names.filter(s=>s==='季度整理').length,1);
 });
});

test('重试分类读取时遇到外部写入，保留输入并禁止旧版本保存',async()=>{
 await localWorkspace(async page=>{
  await page.getByRole('button',{name:'新建分类',exact:true}).click();
  await page.getByRole('menuitem',{name:'新建文件夹',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'新建文件夹',exact:true});
  const name=dialog.getByLabel('分类名称');
  await name.fill('旧草稿');
  await failCatalogUntilRetry(page,true);
  const retry=dialog.getByRole('button',{name:'重新读取',exact:true});
  await retry.waitFor();
  await page.evaluate(()=>window.fixture.app.refreshFromIndexes());
  assert.equal(await name.inputValue(),'旧草稿');
  assert.equal(await dialog.getByRole('button',{name:'保存分类'}).isDisabled(),true);
  await retry.click();
  await dialog.getByRole('alert').filter({hasText:'工作空间已变化'}).waitFor();
  assert.equal(await name.inputValue(),'旧草稿');
  assert.equal(await dialog.getByRole('button',{name:'保存分类'}).isDisabled(),true);
  page.once('dialog',d=>d.accept());
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  const folders=await page.evaluate(()=>window.fixture.app.listCatalog('folder'));
  assert.equal(folders.some(r=>r.name==='旧草稿'),false);
 });
});

test('详情专注入口保留任务绑定，草稿期间禁止切换，计时须显式开始',()=>localWorkspace(async(page,engine,{viewport})=>{
 const title='整理今天的任务';
 await page.locator('.task-body').filter({hasText:title}).click();
 const detail=page.locator('.v3-inspector');
 const focus=detail.getByRole('region',{name:'任务专注',exact:true});
 const enter=focus.getByRole('button',{name:'前往专注',exact:true});
 const input=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await enter.waitFor();
 const before=await page.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount);
 await input.fill('暂未保存的标题');
 assert.equal(await enter.isDisabled(),true);
 await input.fill(title);
 await detail.getByText('已保存到本机',{exact:true}).waitFor();
 await focus.locator('summary').click();
 await focus.getByText('实际投入 · 1 项',{exact:true}).waitFor();
 await enter.press('Enter');
 const panel=page.getByRole('region',{name:'专注',exact:true});
 await panel.locator('.focus-card .shared-segment').getByText('番茄倒计时',{exact:true}).waitFor();
 if(viewport.width<=860)await detail.waitFor({state:'detached'});
 else assert.equal(await input.inputValue(),title);
 const binding=panel.getByRole('combobox',{name:'绑定任务',exact:true});
 await binding.filter({hasText:title}).waitFor();
 await panel.getByRole('button',{name:'开始任务专注',exact:true}).waitFor();
 assert.equal(await panel.getByRole('button',{name:'暂停专注',exact:true}).count(),0);
 assert.equal(await page.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),before);
 console.log('V3_DETAIL_FOCUS_OK',engine,viewport.width);
},{search:'?ui=desktop',scenarios:[{viewport:{width:1440,height:900}},{viewport:{width:390,height:844}}]}));

test('属性卡拒绝错版提醒，重读后可打开原浮层，取消不写入',()=>localWorkspace(async page=>{
 const before=await page.evaluate(async()=>{
  const {app}=window.fixture,read=app.taskSchedule;
  app.taskSchedule=async(...args)=>{
   app.taskSchedule=read;
   const data=await read(...args);
   return {...data,viewVersion:String(BigInt(data.viewVersion)+1n)};
  };
  return (await app.syncState()).pendingCount;
 });
 await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
 const properties=page.getByRole('group',{name:'任务快捷属性',exact:true});
 const reminder=properties.getByRole('button',{name:'提醒',exact:true});
 const error=properties.getByRole('alert').filter({hasText:'提醒版本已变化'});
 await error.waitFor();
 assert.equal(await reminder.isDisabled(),true);
 await error.getByRole('button',{name:'重新读取提醒与重复',exact:true}).click();
 await reminder.click();
 const dialog=page.getByRole('dialog',{name:'提醒设置',exact:true});
 await dialog.getByRole('button',{name:'新提醒时间',exact:true}).waitFor();
 await dialog.getByRole('button',{name:'关闭',exact:true}).click();
 await dialog.waitFor({state:'detached'});
 await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='提醒');
 assert.equal(await page.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),before);
}));

test('检查项勾选后详情和原行同步刷新，独立子任务不计入分母',()=>localWorkspace(async page=>{
 const title='检查 V3 索引性能';
 await page.locator('.sidebar').getByRole('button',{name:'工作项目',exact:true}).click();
 const row=page.locator('.task-row').filter({hasText:title});
 await row.locator('.task-body').click();
 const steps=page.getByRole('region',{name:'检查项',exact:true});
 const bar=steps.getByRole('progressbar',{name:'检查项进度'});
 const expectCount=async done=>{
  const label=done+'/3 检查项';
  await steps.getByRole('heading',{name:label,exact:true}).waitFor();
  await row.getByText(label,{exact:true}).waitFor();
  assert.deepEqual(await bar.evaluate(n=>[n.value,n.max]),[done,3]);
 };
 await expectCount(1);
 const check=steps.getByRole('checkbox',{name:'检查项 验证索引一致性',exact:true});
 assert.equal(await check.isChecked(),false);
 await check.click();
 await expectCount(2);
 const children=page.getByRole('region',{name:'独立子任务'});
 await children.getByRole('button',{name:'子任务',exact:true}).click();
 const input=children.getByRole('textbox',{name:'新建子任务',exact:true});
 await input.fill('单独跟进验证结果');
 await input.press('Enter');
 await children.getByRole('button',{name:/单独跟进验证结果/}).waitFor();
 await expectCount(2);
}));
