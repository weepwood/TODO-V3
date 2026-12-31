import {openSidebarGroup} from './fixtures/sidebar.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fileURLToPath} from 'node:url';
import {localWorkspace} from './fixtures/local-workspace.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));

const calendarButton=(root,name)=>root.getByRole('button',{name,exact:true});
async function openCalendarOptions(page,calendar,key=false){
 const trigger=calendarButton(calendar,'日历选项');
 assert.equal(await trigger.getAttribute('aria-haspopup'),'dialog');
 assert.equal(await trigger.getAttribute('aria-expanded'),'false');
 if(key)await trigger.press('Enter');else await trigger.click();
 const panel=page.getByRole('dialog',{name:'日历选项',exact:true});
 await panel.waitFor();
 assert.equal(await trigger.getAttribute('aria-expanded'),'true');
 assert.equal(await trigger.getAttribute('aria-controls'),await panel.getAttribute('id'));
 return panel;
}
async function dismissCalendarOptions(page,calendar){
 await page.keyboard.press('Escape');
 await page.getByRole('dialog',{name:'日历选项',exact:true}).waitFor({state:'hidden'});
 const trigger=calendarButton(calendar,'日历选项');
 await calendar.locator('.v3-calendar-actions [aria-haspopup=dialog]:focus').waitFor();
 assert.equal(await trigger.getAttribute('aria-expanded'),'false');
 assert.ok(await trigger.evaluate(el=>el===document.activeElement));
}

const fixture=`
import {createRoot} from 'react-dom/client';
import {openV3WebSession} from './src/services/v3/web-session.ts';
import {accountUiPreferences} from './src/platform/v3/ui-preferences.ts';
import {V3TaskWorkspace} from './src/features/tasks/v3/TaskWorkspace.tsx';
import './tests/v3/ui-entry.tsx';
import {activityPeriodExample} from './src/core/activitywatch-summary.js';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',owner='30000000-0000-4000-8000-000000000001';
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Planning fixture',folderId:null};
const task={kind:'task',id:id(2),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date:'2026-12-06'},deadline:{kind:'date',date:'2026-12-09'},durationMinutes:30,points:0,occurrence:null,title:'Calendar drag fixture',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const locked={...task,id:id(3),title:'Locked fixture',dependsOn:[task.id],plan:{minutes:30,segments:[],locked:true}};
const future={...task,id:id(4),title:'Future fixture',start:{kind:'date',date:'2027-03-12'},manualProgress:25};
const checklist=Array.from({length:125},(_,i)=>({kind:'checklist',id:id(1000+i),workspaceId:w,revision:'1',taskId:future.id,text:'Window check '+String(i).padStart(3,'0'),done:i%2===0,sortKey:(1000n+BigInt(i)*10n).toString(16).padStart(16,'0')}));
const moveList={...list,id:id(900),name:'Move destination'},moveSection={kind:'section',id:id(901),workspaceId:w,revision:'1',listId:moveList.id,name:'Destination group'};
const groupFixture=new URLSearchParams(location.search).has('groups');
const orgFixture=new URLSearchParams(location.search).has('organization');
const orgRows=Array.from({length:55},(_,i)=>({...task,id:id(3000+i),title:'Organization page '+String(i).padStart(2,'0')}));

const groupA={kind:'section',id:id(910),workspaceId:w,revision:'1',listId:list.id,name:'Group A'},groupB={...groupA,id:id(911),name:'Empty group'};
const cycleFixture=new URLSearchParams(location.search).has('cycle');
const boundCycleFixture=new URLSearchParams(location.search).has('boundCycle');
const bindFixture=new URLSearchParams(location.search).has('bindCycle');
const queueBindFixture=new URLSearchParams(location.search).has('bindQueue');
const cycleHabit={kind:'habit',id:id(2001),workspaceId:w,revision:'1',name:'Cycle minutes fixture',mode:'quantity',target:20,unit:'分钟',archived:false};
const today=()=>{const date=new Date();return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')};

const cycleStart=new Date(Date.now()-59000).toISOString();
const cycle={kind:'focus',id:id(2000),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:cycleStart,endedAt:null,status:'running',targetMinutes:1,cycle:{focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'focus',round:1}};
const queueFixture=new URLSearchParams(location.search).has('queue');
const recoveryFixture=new URLSearchParams(location.search).has('recovery');
const recoveredRoot={...cycle,id:id(2200),revision:'2',startedAt:'2026-12-05T00:00:00.000Z',endedAt:'2026-12-05T00:02:00.000Z',status:'finished',targetMinutes:10,cycle:{...cycle.cycle,focusMinutes:10},queuePlan:{sessionId:id(2200),members:[{taskId:task.id,revision:'1',minutes:10},{taskId:future.id,revision:'1',minutes:10}]}};

const queueTimer={kind:'focus',id:id(2100),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:new Date(Date.now()-120000).toISOString(),endedAt:null,status:'running',targetMinutes:25};
const offline=async()=>{throw Error('fixture has no network transport')};
(async()=>{
 const session=await openV3WebSession(owner,scope,{bootstrap:async()=>({workspaceId:w,cursor:'0',rows:[list,queueBindFixture?{...task,durationMinutes:5}:task,groupFixture?{...locked,sectionId:groupA.id}:locked,future,moveList,moveSection,...(groupFixture?[groupA,groupB]:[]),...(orgFixture?orgRows:[]),...checklist,...(cycleFixture?[cycle]:[]),...(boundCycleFixture?[cycleHabit,{...cycle,habitBinding:{habitId:cycleHabit.id,day:today()}}]:bindFixture||queueBindFixture?[cycleHabit]:[]),...(queueFixture?[queueTimer]:[]),...(recoveryFixture?[recoveredRoot]:[])]}),push:offline,pull:offline,ack:offline});
 const activityCalls=[];
 const activityPort=new URLSearchParams(location.search).has('activity')?{connect:async()=>{activityCalls.push({kind:'status'});return {version:'synthetic',app:true,afk:true}},load:async args=>{
  activityCalls.push({kind:'report',args});
  const r=activityPeriodExample({bounds:args.bounds,start:args.start,end:args.end});
  return {...r,website_ms:0,website_available:false,websites:[],website_timeline:[],days:r.days.map(d=>({...d,website_ms:0,website_available:false,websites:[]}))};
 }}:undefined;
 window.fixture={app:session.app,taskId:task.id,lockedId:locked.id,futureId:future.id,cycleId:cycle.id,queueTimerId:queueTimer.id,activityCalls};
 if(new URLSearchParams(location.search).has('holdNavigation')){
  const app=session.app,read=app.taskWorkspace;
  const pending=new Promise(resolve=>window.releaseNavigation=resolve);
  app.taskWorkspace=async(...args)=>{
   const result=await read(...args);window.navigationWaiting=true;
   await pending;return result;
  };
 }
 const preferences=accountUiPreferences(owner,window.localStorage);preferences.setItem('todo-v3-detail-save-mode','manual');
 createRoot(document.getElementById('root')).render(<V3TaskWorkspace app={session.app} preferences={preferences} activityScope={owner} activityPort={activityPort}/>);
})().catch(e=>window.fixtureError=String(e));
`;
const studioSmoke=process.env.TODO_STUDIO_PLANNING_SMOKE==='1';
test(studioSmoke?'Studio calendar drag and matrix persisted placement':'V3 original calendar, matrix and timeline use the real IndexedDB application',async()=>{
 const bundle=await build({stdin:{contents:fixture,loader:'tsx',resolveDir:root},bundle:true,write:false,outdir:'planning-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(10000);
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   if(studioSmoke)await page.evaluate(()=>{document.documentElement.dataset.visualProfile='studio';document.documentElement.dataset.material='classic'});
   const taskId=await page.evaluate(()=>window.fixture.taskId);
   await expandSidebarSection(page,'工作台工具');await page.locator('.sidebar').getByRole('button',{name:'活动分析',exact:true}).click();
   const activity=page.getByRole('region',{name:'活动分析',exact:true});
   assert.equal(await activity.getByRole('button',{name:'检测本地连接',exact:true}).isDisabled(),true);
   await activity.getByRole('button',{name:'上一周期',exact:true}).click();
   await activity.getByRole('button',{name:'查看合成示例',exact:true}).click();
   await activity.getByRole('heading',{name:'软件排行',exact:true}).waitFor();
   await activity.getByRole('heading',{name:'分类堆叠趋势',exact:true}).waitFor();
   assert.equal(await activity.getByRole('heading',{name:'网站排行',exact:true}).count(),0);
   assert.equal(await activity.getByLabel('活动类型',{exact:true}).count(),0);
   await activity.getByText('当前 V3 暂未接入精确任务活动对照',{exact:false}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.fixture.activityCalls),[]);
   assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('todo-activity-rules-v1:'))),false);
   // Explicitly injected synthetic desktop port; no real ActivityWatch traffic.
   const activityPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});
   try{
    await activityPage.goto('http://127.0.0.1:'+server.address().port+'/?activity=1');
    await activityPage.waitForFunction(()=>window.fixture||window.fixtureError);
    await expandSidebarSection(activityPage,'工作台工具');await activityPage.locator('.sidebar').getByRole('button',{name:'活动分析',exact:true}).click();
    const a=activityPage.getByRole('region',{name:'活动分析',exact:true});
    assert.deepEqual(await activityPage.evaluate(()=>window.fixture.activityCalls),[]);
    await a.getByRole('button',{name:'上一周期',exact:true}).click();
    await a.getByRole('button',{name:'检测本地连接',exact:true}).click();
    await a.getByRole('button',{name:'断开并清除结果',exact:true}).waitFor();
    assert.deepEqual(await activityPage.evaluate(()=>window.fixture.activityCalls),[{kind:'status'}]);
    await a.getByRole('button',{name:'授权读取所选日期',exact:true}).click();
    await a.getByRole('heading',{name:'分类堆叠趋势',exact:true}).waitFor();
    const calls=await activityPage.evaluate(()=>window.fixture.activityCalls);
    assert.equal(calls.length,2);assert.equal(calls[1].args.includeWeb,false);assert.equal(calls[1].args.consent,true);
    await a.getByText('软件分类规则',{exact:false}).first().click();
    await a.getByLabel('新分类名称',{exact:true}).fill('Synthetic category');
    await a.getByRole('button',{name:'添加分类',exact:true}).click();
    await a.getByRole('button',{name:'保存本机规则',exact:true}).click();
    const rules=await activityPage.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('todo-activity-rules-v1:')));
    assert.equal(rules.length,1);assert.ok(decodeURIComponent(rules[0][0]).includes('v3:30000000-0000-4000-8000-000000000001'));
    const saved=JSON.parse(rules[0][1]);assert.deepEqual(Object.keys(saved).sort(),['categories','mappings']);assert.ok(saved.categories.some(c=>c.name==='Synthetic category'));
    assert.equal((await activityPage.evaluate(()=>window.fixture.app.syncState())).pendingCount,0);
    await a.getByRole('button',{name:'断开并清除结果',exact:true}).click();
    assert.equal(await a.getByRole('heading',{name:'软件排行',exact:true}).count(),0);
    console.log('V3_ACTIVITYWATCH_PRIVACY_UI_OK '+engine.name());
   }finally{await activityPage.close()}

   await page.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();const month=page.getByRole('region',{name:'月历',exact:true});
   await month.getByLabel('规划日期').fill('2026-12-06');
   // Agenda shares the original calendar frame; placement persists via the fenced port.
   const agendaId=await page.evaluate(async()=>{const app=window.fixture.app,listId=crypto.randomUUID(),id=crypto.randomUUID();await app.execute({type:'list.create',id:listId,name:'Agenda test list'});await app.execute({type:'task.create',id,listId,title:'Agenda placement fixture',notes:'',priority:0});return id});
   await calendarButton(await openCalendarOptions(page,month),'显示任务栏').click();
   const agenda=month.getByRole('complementary',{name:'日历任务栏',exact:true});
   await agenda.locator('.shared-segment').getByText('待安排',{exact:true}).click();
   const agendaSearch=agenda.getByRole('textbox',{name:'日历任务搜索',exact:true});
   await agendaSearch.fill('No-such-agenda-task-87415');
   const resetAgenda=agenda.getByRole('button',{name:'清空搜索',exact:true});
   await resetAgenda.waitFor({timeout:4000});
   await resetAgenda.press('Enter');
   assert.equal(await agendaSearch.inputValue(),'');
   assert.equal(await agendaSearch.evaluate(el=>el===document.activeElement),true);
   await agenda.getByRole('button',{name:'安排 Agenda placement fixture',exact:true}).waitFor();
   await agenda.getByText('仅安排日期，保留截止时间。',{exact:true}).waitFor();
   // A rejected initial read must surface a retry, not spin through requests.
   await page.evaluate(()=>{const app=window.fixture.app,original=app.planningAgenda;window.fixture.agendaReadProbe={original,calls:0};app.planningAgenda=(query,...args)=>{if(query.text==='Agenda placement fixture'){window.fixture.agendaReadProbe.calls++;return Promise.resolve({status:'restart',viewVersion:'999'})}return original(query,...args)}});
   await agenda.getByRole('textbox',{name:'日历任务搜索',exact:true}).fill('Agenda placement fixture');
   await agenda.getByRole('alert').filter({hasText:'任务已更新，请重新读取'}).waitFor();
   assert.equal(await page.evaluate(()=>window.fixture.agendaReadProbe.calls),1);
   assert.equal(await agenda.locator('.agenda-task button:not(:disabled)').count(),0);
   await page.evaluate(()=>window.fixture.app.planningAgenda=window.fixture.agendaReadProbe.original);
   await agenda.getByRole('button',{name:'重新读取',exact:true}).click();
   await agenda.getByRole('button',{name:'安排 Agenda placement fixture',exact:true}).click();
   await waitForState(page,async id=>(await window.fixture.app.find(id)).start?.date==='2026-12-06',agendaId);
   const dragId=await page.evaluate(async id=>{const app=window.fixture.app,row=await app.find(id),next=crypto.randomUUID();await app.execute({type:'task.create',id:next,listId:row.listId,title:'Agenda drag fixture',notes:'',priority:0});return next},agendaId);
   await agenda.getByRole('textbox',{name:'日历任务搜索',exact:true}).fill('Agenda drag fixture');
   const sourceHandle=agenda.getByRole('button',{name:'拖动安排 Agenda drag fixture',exact:true});
   const targetDay=month.locator('[data-date="2026-12-08"]').first();
   await sourceHandle.scrollIntoViewIfNeeded();await targetDay.scrollIntoViewIfNeeded();
   const sourceBox=await sourceHandle.boundingBox(),targetBox=await targetDay.boundingBox();assert.ok(sourceBox&&targetBox);
   await page.mouse.move(sourceBox.x+sourceBox.width/2,sourceBox.y+sourceBox.height/2);await page.mouse.down();await page.mouse.move(sourceBox.x+sourceBox.width/2-8,sourceBox.y+sourceBox.height/2,{steps:4});await page.mouse.move(targetBox.x+targetBox.width/2,targetBox.y+Math.min(36,targetBox.height/2),{steps:20});await page.mouse.up();
   await waitForState(page,async id=>(await window.fixture.app.find(id)).start?.date==='2026-12-08',dragId);
   await calendarButton(await openCalendarOptions(page,month),'隐藏任务栏').click();await agenda.waitFor({state:'detached'});
   const pendingBeforeMoves=(await page.evaluate(()=>window.fixture.app.syncState())).pendingCount;
   const event=month.locator('[data-planning-event="task:'+taskId+'"]').first();await event.waitFor();
   const target=month.locator('[data-date="2026-12-07"]').first();await target.waitFor();
   await event.scrollIntoViewIfNeeded();await target.scrollIntoViewIfNeeded();
   const from=await event.boundingBox(),to=await target.boundingBox();assert.ok(from&&to);
   await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(from.x+from.width/2+7,from.y+from.height/2,{steps:4});await page.mouse.move(to.x+to.width/2,to.y+Math.min(36,to.height/2),{steps:18});await page.mouse.up();
   try{await waitForState(page,async id=>(await window.fixture.app.find(id)).start?.date==='2026-12-07',taskId)}catch(e){console.error('DRAG_DIAGNOSTIC',engine.name(),await page.evaluate(async id=>({row:await window.fixture.app.find(id),alerts:[...document.querySelectorAll('[role=alert]')].map(n=>n.textContent),events:[...document.querySelectorAll('[data-planning-event]')].map(e=>[e.dataset.planningEvent,e.className]),target:[...document.querySelectorAll('[data-date="2026-12-07"]')].map(e=>[e.tagName,e.className,e.getBoundingClientRect().toJSON()])}),taskId));throw e}
   await expandSidebarSection(page,'视图');await page.locator('.sidebar').getByRole('button',{name:'四象限',exact:true}).click();const matrix=page.getByRole('region',{name:'四象限',exact:true});await matrix.getByLabel('规划日期').fill('2026-12-07');
   const card=matrix.locator('[data-board-task="'+taskId+'"]');await card.waitFor();await card.getByRole('combobox',{name:'象限 Calendar drag fixture',exact:true}).click();await page.getByRole('option',{name:'重要不紧急',exact:true}).click();
   await waitForState(page,async id=>{const row=await window.fixture.app.find(id);return row.priority===2&&row.start?.date==='2026-12-08'},taskId);
   const actual=await page.evaluate(id=>window.fixture.app.find(id),taskId);assert.deepEqual(actual.deadline,{kind:'date',date:'2026-12-09'});
   assert.equal(await matrix.getByRole('combobox',{name:'象限 Locked fixture',exact:true}).isDisabled(),true);
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,pendingBeforeMoves+2);
   console.log('V3_PLANNING_POINTER_MATRIX_OK '+engine.name());
   if(studioSmoke)continue;
   await expandSidebarSection(page,'规划视图');await page.locator('.sidebar').getByRole('button',{name:'项目时间线',exact:true}).click();
   const timeline=page.getByRole('region',{name:'项目时间线',exact:true});
   await timeline.getByRole('textbox',{name:'时间线开始日期'}).fill('2026-12-06');
   const bar=timeline.locator('[data-timeline-bar="'+taskId+'"]');await bar.waitFor();
   assert.equal(await bar.evaluate(el=>el.style.gridColumnEnd),'span 1');
   await timeline.getByRole('group',{name:'时间线尺度'}).getByRole('button',{name:'月',exact:true}).click();
   await timeline.getByRole('button',{name:'查看任务 Future fixture',exact:true}).waitFor();
   await timeline.locator('.timeline-display-settings summary').click();
   await timeline.getByRole('checkbox',{name:'显示依赖',exact:true}).check();
   const lockedId=await page.evaluate(()=>window.fixture.lockedId);
   const line=timeline.locator('[data-dependency-from="'+taskId+'"][data-dependency-to="'+lockedId+'"]');
   await line.waitFor();
   await timeline.getByRole('checkbox',{name:'按阶段分组',exact:true}).check();
   await timeline.getByRole('checkbox',{name:'项目进度',exact:true}).check();
   await timeline.getByRole('checkbox',{name:'风险分析',exact:true}).check();
   await timeline.getByRole('region',{name:'项目风险分析',exact:true}).waitFor();
   await timeline.getByRole('checkbox',{name:'关键路径',exact:true}).check();
   await timeline.getByRole('combobox',{name:'时间线清单',exact:true}).click();await page.getByRole('option',{name:'Planning fixture',exact:true}).click();
   const cpm=timeline.getByRole('region',{name:'关键路径分析',exact:true});
   await cpm.getByText('数据不足，未计算关键路径',{exact:true}).waitFor();
   await cpm.getByRole('checkbox',{name:'允许无明确周期的单日计划按 1 天估算'}).check();
   await cpm.locator('[data-cpm-duration]').waitFor();assert.equal(await cpm.locator('[data-cpm-duration]').textContent(),'2 天');
   const simulation=cpm.locator('details').filter({has:page.locator('summary').filter({hasText:'延期影响模拟'})});
   await simulation.locator('summary').click();
   await simulation.locator('[data-delay-duration]').waitFor();
   assert.equal(await simulation.locator('[data-delay-duration]').textContent(),'5 天');
   assert.equal(await simulation.locator('[data-delay-project]').textContent(),'3 天');
   await simulation.getByRole('combobox',{name:'增加模型工期',exact:true}).click();
   await page.getByRole('option',{name:'7 天',exact:true}).click();
   assert.equal(await simulation.locator('[data-delay-project]').textContent(),'7 天');
   await simulation.locator('summary').click();
   await line.waitFor();
   await timeline.getByRole('checkbox',{name:'显示里程碑',exact:true}).check();
   await timeline.getByRole('button',{name:'设置里程碑 Calendar drag fixture',exact:true}).click();
   const milestone=page.getByRole('dialog',{name:'编辑里程碑',exact:true});
   await milestone.getByRole('textbox',{name:'里程碑日期',exact:true}).fill('2026-12-10');await milestone.getByRole('button',{name:'保存里程碑',exact:true}).click();
   await timeline.locator('[data-milestone-task="'+taskId+'"]').waitFor();
   const milestoneOverview=timeline.locator('details').filter({has:page.locator('summary').filter({hasText:'里程碑交付概览'})});
   await milestoneOverview.locator('summary').filter({hasText:'1 项'}).waitFor();await milestoneOverview.locator('summary').click();
   await milestoneOverview.getByRole('button',{name:'Calendar drag fixture',exact:true}).waitFor();
   await milestoneOverview.locator('summary').click();
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,pendingBeforeMoves+2);
   assert.deepEqual(await page.evaluate(id=>window.fixture.app.find(id),taskId),actual);
   console.log('V3_ORIGINAL_TIMELINE_OK '+engine.name());
   await timeline.getByRole('group',{name:'时间线尺度'}).getByRole('button',{name:'日',exact:true}).click();
   await timeline.getByRole('textbox',{name:'时间线开始日期'}).fill('2026-12-06');
   await timeline.getByRole('button',{name:'编辑周期',exact:true}).click();
   assert.equal(await timeline.getByRole('button',{name:'编辑周期 Locked fixture',exact:true}).count(),0);
   const editor=timeline.getByRole('button',{name:'编辑周期 Calendar drag fixture',exact:true});
   await editor.click();
   const dialog=page.getByRole('dialog',{name:'调整任务周期',exact:true}),start=dialog.getByRole('textbox',{name:'时间线周期开始'}),end=dialog.getByRole('textbox',{name:'时间线周期结束'});
   await start.fill('2026-12-08');await end.fill('2026-12-12');
   await dialog.getByRole('button',{name:'保存周期',exact:true}).click();
   await waitForState(page,async id=>(await window.fixture.app.find(id)).taskPeriod?.end==='2026-12-12',taskId);
   await dialog.waitFor({state:'hidden'});
   const before=await page.evaluate(id=>window.fixture.app.find(id),taskId);
   const editMode=async()=>{const toggle=timeline.getByRole('button',{name:'编辑周期',exact:true});if(await toggle.count())await toggle.click();await editor.waitFor()};
   await editMode();
   const width=Number(await timeline.locator('.timeline-scroll').getAttribute('data-day-width'));
   const drag=async(target,delta,cancel=false)=>{
    await target.scrollIntoViewIfNeeded();const rect=await target.boundingBox();assert.ok(rect);
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+width*delta,y,{steps:8});
    await timeline.locator('.timeline-drag-status').waitFor();
    assert.deepEqual(await page.evaluate(id=>window.fixture.app.find(id),taskId),before);
    if(cancel)await page.keyboard.press('Escape');await page.mouse.up();
   };
   await drag(bar,1,true);assert.equal(await dialog.count(),0);
   await drag(bar,1);await dialog.waitFor();assert.equal(await start.inputValue(),'2026-12-09');assert.equal(await end.inputValue(),'2026-12-13');
   await dialog.getByRole('button',{name:'取消',exact:true}).click();await dialog.waitFor({state:'hidden'});
   await drag(timeline.getByRole('button',{name:'调整开始日期 Calendar drag fixture',exact:true}),1);
   assert.equal(await start.inputValue(),'2026-12-09');assert.equal(await end.inputValue(),'2026-12-12');
   await dialog.getByRole('button',{name:'取消',exact:true}).click();await dialog.waitFor({state:'hidden'});
   await drag(timeline.getByRole('button',{name:'调整结束日期 Calendar drag fixture',exact:true}),2);
   assert.equal(await start.inputValue(),'2026-12-08');assert.equal(await end.inputValue(),'2026-12-14');
   await dialog.getByRole('button',{name:'保存周期',exact:true}).click();
   await waitForState(page,async id=>(await window.fixture.app.find(id)).taskPeriod?.end==='2026-12-14',taskId);
   const saved=await page.evaluate(id=>window.fixture.app.find(id),taskId);
   assert.deepEqual(saved.start,before.start);assert.deepEqual(saved.deadline,before.deadline);assert.equal(saved.durationMinutes,before.durationMinutes);
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,pendingBeforeMoves+4);
   await page.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
   const monthAgain=page.getByRole('region',{name:'月历',exact:true});await monthAgain.getByLabel('规划日期').fill('2026-12-06');
   const periodEvent=monthAgain.locator('[data-planning-event="period:'+taskId+'"]').first();await periodEvent.waitFor();
   const options=await openCalendarOptions(page,monthAgain);
   const periodLayer=options.getByRole('checkbox',{name:'任务周期',exact:true});
   await periodLayer.click();await periodEvent.waitFor({state:'detached'});
   await dismissCalendarOptions(page,monthAgain);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-v3-ui:30000000-0000-4000-8000-000000000001:todo-calendar-layers-v1')).period),false);
   await page.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
   await page.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
   await monthAgain.getByLabel('规划日期').fill('2026-12-06');
   await openCalendarOptions(page,monthAgain);
   assert.equal(await periodLayer.isChecked(),false);
   await periodLayer.click();await periodEvent.waitFor();
   const beforeYear=(await page.evaluate(()=>window.fixture.app.syncState())).pendingCount;
   await calendarButton(options,'年度日历').click();
   const yearView=monthAgain.getByRole('region',{name:'年度日历',exact:true});await yearView.getByRole('heading',{name:'2026 年',exact:true}).waitFor();
   await yearView.locator('button[aria-label^="2026-12-08 · "]:not([data-density=unknown])').waitFor();
   assert.equal(await yearView.locator('.calendar-year-month').count(),12);
   await yearView.getByRole('button',{name:'下一年',exact:true}).click();
   await yearView.getByRole('heading',{name:'2027 年',exact:true}).waitFor();
   await yearView.getByRole('button',{name:'上一年',exact:true}).click();
   await yearView.locator('button[aria-label^="2026-12-08 · "]').click();
   await yearView.waitFor({state:'detached'});
   await monthAgain.locator('[data-planning-event="period:'+taskId+'"]').first().waitFor();
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,beforeYear);
   console.log('V3_TIMELINE_PERIOD_POINTER_AND_CALENDAR_OK '+engine.name());
   await page.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
   await page.locator('.task-body').filter({hasText:'Future fixture'}).click();
   const inspector=page.locator('aside.details [data-inspector=true]');
   await inspector.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
   assert.equal(await inspector.locator('[data-detail-shared=check]').count(),1);
   assert.equal(await inspector.locator('.detail-title [data-detail-shared=title]').inputValue(),'Future fixture');
   assert.equal(await inspector.locator('.detail-mode-summary').textContent(),'任务概览');
   assert.deepEqual(await inspector.locator('[data-detail-section]').evaluateAll(nodes=>nodes.map(n=>n.dataset.detailSection)),['notes','checklist','plan','organization','children','relations','resources','activity']);
   await inspector.getByRole('combobox',{name:'优先级',exact:true}).waitFor();
   assert.equal(await inspector.getByRole('combobox',{name:'优先级',exact:true}).evaluate(el=>el.tagName),'BUTTON');
   assert.equal(await page.locator('aside.details').getByRole('button',{name:'详情操作',exact:true}).count(),1);
   console.log('V3_ORIGINAL_DETAIL_LAYOUT_OK '+engine.name());
   const checks=page.locator('[data-detail-section=checklist]');
   const expand=checks.getByRole('button',{name:'展开检查清单',exact:true});
   if(await expand.count())await expand.click();
   await checks.getByRole('textbox',{name:'编辑检查项 Window check 099',exact:true}).waitFor();
   await checks.getByRole('button',{name:'下一页检查项',exact:true}).click();
   await checks.getByRole('textbox',{name:'编辑检查项 Window check 100',exact:true}).waitFor();
   await checks.getByRole('button',{name:'上移检查项 Window check 100',exact:true}).click();
   await waitForState(page,async()=>{const rows=await window.fixture.app.listChildren(window.fixture.futureId,'checklist',500);return rows[99].text==='Window check 100'&&rows[100].text==='Window check 099'});
   await checks.getByRole('textbox',{name:'编辑检查项 Window check 100',exact:true}).waitFor();
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,pendingBeforeMoves+5);
   const ordered=await page.evaluate(()=>window.fixture.app.listChildren(window.fixture.futureId,'checklist',500));
   assert.equal(ordered.length,125);assert.equal(ordered[98].revision,'1');assert.equal(ordered[101].revision,'1');assert.equal(ordered[99].done,true);assert.equal(ordered[100].done,false);
   console.log('V3_CHECKLIST_CROSS_PAGE_UI_OK '+engine.name());
   await page.getByRole('button',{name:'详情操作',exact:true}).click();await page.getByRole('menuitem',{name:'保存模板',exact:true}).click();
   await page.getByText('模板最多支持40个检查项，不能保存不完整的检查清单',{exact:true}).waitFor();
   assert.equal((await page.evaluate(()=>window.fixture.app.listCatalog('template'))).length,0);
   await page.locator('.task-body').filter({hasText:'Calendar drag fixture'}).click();
   await page.getByRole('button',{name:'详情操作',exact:true}).click();await page.getByRole('menuitem',{name:'保存模板',exact:true}).click();
   await waitForState(page,async()=>{const rows=await window.fixture.app.listCatalog('template');return rows.length===1&&rows[0].title==='Calendar drag fixture'});
   await page.getByRole('button',{name:'任务操作 Locked fixture',exact:true}).click();
   await page.getByText('保存为模板',{exact:true}).click();
   await waitForState(page,async()=>{const rows=await window.fixture.app.listCatalog('template');return rows.length===2&&rows.some(r=>r.title==='Locked fixture')});
   console.log('V3_TASK_TEMPLATE_UI_OK '+engine.name());
   await page.getByRole('button',{name:'任务操作 Calendar drag fixture',exact:true}).click();
   await page.getByRole('menuitem',{name:'选择日期',exact:true}).click();
   const dateDialog=page.getByRole('dialog',{name:'选择日期'});
   await dateDialog.getByRole('button',{name:'明天',exact:true}).click();
   await dateDialog.getByLabel('计划时间',{exact:true}).fill('14:30');
   await dateDialog.getByRole('button',{name:'确定',exact:true}).click();
   await waitForState(page,async()=>{const r=await window.fixture.app.find(window.fixture.taskId);return r.start?.kind==='floating'&&r.start.dateTime.endsWith('T14:30')});
   const scheduled=await page.evaluate(()=>window.fixture.app.find(window.fixture.taskId));assert.deepEqual(scheduled.deadline,{kind:'date',date:'2026-12-09'});
   await page.getByRole('button',{name:'选择本页待办',exact:true}).click();
   await page.getByRole('combobox',{name:'批量优先级',exact:true}).click();
   await page.getByRole('option',{name:'高优先级',exact:true}).click();
   await page.getByRole('button',{name:'应用批量优先级',exact:true}).click();
   await page.getByText('批量操作要求输入任务已同步确认，请先同步后重试',{exact:true}).waitFor();
   assert.equal(await page.evaluate(async()=>{const a=window.fixture.app;return (await a.find(window.fixture.lockedId)).priority}),0);
   console.log('V3_TASK_DATE_AND_BATCH_REJECTION_UI_OK '+engine.name());
   await page.getByRole('button',{name:'任务操作 Calendar drag fixture',exact:true}).click();
   await page.getByText('移动到清单',{exact:true}).click();
   const moveDialog=page.getByRole('dialog',{name:'移动任务'});
   await moveDialog.getByRole('combobox',{name:'目标清单',exact:true}).click();
   await page.getByRole('option',{name:'Move destination',exact:true}).click();
   await moveDialog.getByRole('combobox',{name:'目标分组',exact:true}).click();
   await page.getByRole('option',{name:'Destination group',exact:true}).click();
   await moveDialog.getByRole('button',{name:'移动',exact:true}).click();
   await waitForState(page,async()=>{const r=await window.fixture.app.find(window.fixture.taskId);return r.listId.endsWith('000000000900')&&r.sectionId?.endsWith('000000000901')});
   const moved=await page.evaluate(()=>window.fixture.app.find(window.fixture.taskId));assert.deepEqual(moved.start,scheduled.start);assert.deepEqual(moved.deadline,scheduled.deadline);
   console.log('V3_TASK_MOVE_UI_OK '+engine.name());
   // New isolated account storage: every task is still confirmed.
   const bulkPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});bulkPage.setDefaultTimeout(10000);
   try{
    await bulkPage.goto('http://127.0.0.1:'+server.address().port);
    await bulkPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await bulkPage.evaluate(()=>window.fixtureError),undefined);
    await bulkPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await bulkPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await bulkPage.getByRole('button',{name:'选择本页待办',exact:true}).click();
    await bulkPage.getByRole('combobox',{name:'批量优先级',exact:true}).click();
    await bulkPage.getByRole('option',{name:'高优先级',exact:true}).click();
    await bulkPage.getByRole('button',{name:'应用批量优先级',exact:true}).click();
    await waitForState(bulkPage,async()=>{const a=window.fixture.app;return (await a.find(window.fixture.taskId)).priority===3&&(await a.find(window.fixture.futureId)).priority===3&&(await a.find(window.fixture.lockedId)).priority===3});
    assert.equal((await bulkPage.evaluate(()=>window.fixture.app.syncState())).pendingCount,1);
    console.log('V3_TASK_BULK_ATOMIC_UI_OK '+engine.name());
    await bulkPage.locator('.sidebar').getByRole('button',{name:'所有任务',exact:true}).click();
    await bulkPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await bulkPage.getByRole('button',{name:'筛选任务',exact:true}).click();await bulkPage.getByLabel('搜索任务',{exact:true}).fill('Locked');
    await bulkPage.getByRole('combobox',{name:'优先级筛选',exact:true}).click();
    await bulkPage.getByRole('option',{name:'高优先级',exact:true}).click();
    await bulkPage.getByRole('button',{name:'搜索',exact:true}).click();
    await bulkPage.getByRole('button',{name:'保存当前筛选为智能清单',exact:true}).click();
    const saveDialog=bulkPage.getByRole('dialog',{name:'保存智能清单'});
    await saveDialog.getByLabel('保存筛选名称').fill('Locked high priority');
    await saveDialog.getByRole('button',{name:'保存智能清单',exact:true}).click();
    await waitForState(bulkPage,async()=>{const rows=await window.fixture.app.listCatalog('smart-list');return rows.some(r=>r.name==='Locked high priority'&&r.filter.text==='Locked'&&r.filter.priority===3)});
    await expandSidebarSection(bulkPage,'智能清单');await bulkPage.locator('.sidebar').getByRole('button',{name:'Locked high priority',exact:true}).click();
    await bulkPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    assert.equal(await bulkPage.locator('.task-body').count(),1);
    console.log('V3_SAVE_FILTER_UI_OK '+engine.name());
    await bulkPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await bulkPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await bulkPage.getByRole('button',{name:'任务操作 Locked fixture',exact:true}).click();
    await bulkPage.getByText('复制任务',{exact:true}).click();
    await waitForState(bulkPage,async()=>{const a=window.fixture.app,rows=await a.taskPage({kind:'browse',view:'all',day:'2026-12-07',timeZone:'Asia/Tokyo',text:'Locked fixture（副本）',priority:null,listId:null,tagId:null},50);return rows.rows.length===1&&rows.rows[0].dependsOn.length===0&&rows.rows[0].plan===undefined});
    // A committed copy is visible in IndexedDB before its task/list projection
    // is ready. Wait for the actual selected copy before opening a second editor.
    await bulkPage.locator('.task-body').filter({hasText:'Locked fixture（副本）'}).waitFor();
    await bulkPage.waitForFunction(()=>document.querySelector('.details [aria-label="任务标题"]')?.value==='Locked fixture（副本）');
    await bulkPage.getByRole('button',{name:'分组、排序与顺序',exact:true}).click();
    await bulkPage.getByText('批量创建',{exact:true}).click();
    const batch=bulkPage.getByRole('dialog',{name:'批量创建任务'});
    await batch.getByLabel('批量任务文本').fill('Batch alpha 明天 09:30 !2 积分3\nBatch beta 后天');
    await batch.getByRole('button',{name:'创建 2 项任务',exact:true}).click();
    await waitForState(bulkPage,async()=>{const a=window.fixture.app,rows=await a.taskPage({kind:'browse',view:'all',day:'2026-12-07',timeZone:'Asia/Tokyo',text:'Batch ',priority:null,listId:null,tagId:null},50),r=rows.rows.find(r=>r.title==='Batch alpha');return rows.rows.length===2&&r?.start?.kind==='floating'&&r.start.dateTime.endsWith('T09:30')&&r.priority===2&&r.points===3});
    console.log('V3_DUPLICATE_BATCH_CAPTURE_UI_OK '+engine.name());

   }finally{await bulkPage.close()}




   // Separate confirmed snapshots for each transaction: a pending atomic batch
   // deliberately locks its participants until the server confirms it.
   for(const kind of ['duration','deadline','organization']){
    const propPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});propPage.setDefaultTimeout(10000);
    try{
     await propPage.goto('http://127.0.0.1:'+server.address().port);
     await propPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await propPage.evaluate(()=>window.fixtureError),undefined);
     await propPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
     await propPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
     await propPage.getByRole('button',{name:'选择本页待办',exact:true}).click();
     await propPage.getByRole('button',{name:'批量属性编辑',exact:true}).click();
     const modal=propPage.getByRole('dialog',{name:'批量属性编辑'});
     if(kind==='duration'){
      await modal.getByLabel('批量预计时长',{exact:true}).fill('90');
      await modal.getByLabel('批量预计时长',{exact:true}).press('Enter');
     }else{
      await modal.getByRole('combobox',{name:'批量属性',exact:true}).click();
      await propPage.getByRole('option',{name:kind==='deadline'?'截止日期':'清单与分组',exact:true}).click();
      if(kind==='deadline'){
       await modal.getByRole('button',{name:'批量截止日期',exact:true}).click();
       await propPage.getByLabel('批量截止日期直接输入',{exact:true}).fill('2027-01-15');
       await propPage.getByLabel('批量截止日期直接输入',{exact:true}).press('Enter');
      }else{
       await modal.getByRole('combobox',{name:'批量组织清单',exact:true}).click();
       await propPage.getByRole('option',{name:'Move destination',exact:true}).click();
       await modal.getByRole('combobox',{name:'批量组织分组',exact:true}).click();
       await propPage.getByRole('option',{name:'Destination group',exact:true}).click();
      }
     }
     await modal.getByRole('button',{name:'预览修改',exact:true}).click();
     assert.equal(await modal.getByLabel('批量修改预览').locator('.record-row').count(),3);
     if(kind==='duration')await modal.getByText(/保留锁定的时间块/).waitFor();
     await modal.getByRole('button',{name:'确认修改',exact:true}).click();
     await waitForState(propPage,async kind=>{const a=window.fixture.app,rows=await Promise.all([window.fixture.taskId,window.fixture.lockedId,window.fixture.futureId].map(id=>a.find(id)));return rows.every(r=>kind==='duration'?r.durationMinutes===90:kind==='deadline'?r.deadline?.kind==='date'&&r.deadline.date==='2027-01-15':r.listId.endsWith('000000000900')&&r.sectionId?.endsWith('000000000901'))},kind);
     const state=await propPage.evaluate(async()=>({locked:await window.fixture.app.find(window.fixture.lockedId),pending:(await window.fixture.app.syncState()).pendingCount}));
     assert.equal(state.pending,1);assert.deepEqual(state.locked.plan,{minutes:30,segments:[],locked:true});assert.deepEqual(state.locked.start,{kind:'date',date:'2026-12-06'});
     console.log('V3_BULK_PROPERTY_UI_OK '+kind+' '+engine.name());
    }finally{await propPage.close()}
   }
   const presetPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});presetPage.setDefaultTimeout(10000);
   try{
    const menu=()=>presetPage.getByRole('button',{name:'分组、排序与顺序',exact:true}).click();
    await presetPage.goto('http://127.0.0.1:'+server.address().port);
    await presetPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await presetPage.evaluate(()=>window.fixtureError),undefined);
    await presetPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await presetPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await menu();await presetPage.getByRole('menuitem',{name:'布局预设',exact:true}).click();
    await presetPage.getByRole('menuitem',{name:'保存当前布局',exact:true}).click();
    await presetPage.getByLabel('预设名称',{exact:true}).fill('My saved layout');
    await presetPage.getByRole('button',{name:'保存预设',exact:true}).click();
    await presetPage.reload();
    await presetPage.waitForFunction(()=>window.fixture||window.fixtureError);
    await presetPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await presetPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await menu();await presetPage.getByRole('menuitem',{name:'布局预设',exact:true}).click();
    await presetPage.getByRole('menuitem',{name:'My saved layout',exact:true}).click();
    await menu();await presetPage.getByRole('menuitem',{name:'布局预设',exact:true}).click();
    await presetPage.getByRole('menuitem',{name:'删除预设',exact:true}).click();
    await presetPage.getByRole('button',{name:'My saved layout',exact:true}).click();
    await presetPage.getByRole('button',{name:'确认删除',exact:true}).click();
    await menu();await presetPage.getByRole('menuitem',{name:'布局预设',exact:true}).click();
    assert.equal(await presetPage.getByRole('menuitem',{name:'My saved layout',exact:true}).count(),0);
    assert.equal((await presetPage.evaluate(()=>window.fixture.app.syncState())).pendingCount,0);
    console.log('V3_LAYOUT_PRESETS_UI_OK '+engine.name());
   }finally{await presetPage.close()}
   for(const target of ['empty','row']){
    const groupPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});groupPage.setDefaultTimeout(10000);
    try{
     await groupPage.goto('http://127.0.0.1:'+server.address().port+'/?groups');
     await groupPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await groupPage.evaluate(()=>window.fixtureError),undefined);
     await groupPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
     const empty=groupPage.getByRole('button',{name:'折叠分组 Empty group',exact:true});await empty.waitFor();
     const source=groupPage.getByRole('button',{name:'拖动 Calendar drag fixture',exact:true});await source.waitFor();
     const dest=target==='empty'?empty:groupPage.locator('.task-body').filter({hasText:'Locked fixture'});
     await source.scrollIntoViewIfNeeded();await dest.scrollIntoViewIfNeeded();
     const settings=groupPage.getByRole('button',{name:'分组、排序与顺序',exact:true});
     // The drag can already be committed while the displayed snapshot is
     // still from before the drop. Hold the new read at that boundary.
     await groupPage.evaluate(()=>{
      const app=window.fixture.app,read=app.taskWorkspace;
      const gate=window.fixture.dropGate={hits:0};
      gate.pause=()=>{gate.hits=0;gate.pending=new Promise(resolve=>gate.release=resolve)};
      gate.pause();
      app.taskWorkspace=async(...args)=>{
       const data=await read(...args);
       if(data.page?.rows?.some(t=>t.id===window.fixture.taskId&&t.sectionId)){
        gate.hits++;await gate.pending;
       }
       return data;
      };
     });
     const from=await source.boundingBox(),to=await dest.boundingBox();assert.ok(from&&to);
     await groupPage.mouse.move(from.x+from.width/2,from.y+from.height/2);await groupPage.mouse.down();await groupPage.mouse.move(from.x+from.width/2+7,from.y+from.height/2,{steps:4});await groupPage.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:18});await groupPage.mouse.up();
     await waitForState(groupPage,async target=>{const a=window.fixture.app,r=await a.find(window.fixture.taskId);return r.sectionId?.endsWith(target==='empty'?'000000000911':'000000000910')},target);
     const data=await groupPage.evaluate(async()=>({task:await window.fixture.app.find(window.fixture.taskId),locked:await window.fixture.app.find(window.fixture.lockedId),pending:(await window.fixture.app.syncState()).pendingCount}));
     assert.equal(data.pending,1);assert.deepEqual(data.task.deadline,{kind:'date',date:'2026-12-09'});assert.deepEqual(data.locked.plan,{minutes:30,segments:[],locked:true});
     if(target==='row')assert.ok(data.task.sortKey<data.locked.sortKey);
     await groupPage.waitForFunction(()=>window.fixture.dropGate.hits>0);
     assert.equal(await settings.isDisabled(),true);
     assert.equal(await groupPage.getByRole('button',{name:'分组操作 Empty group',exact:true}).isDisabled(),true);
     await groupPage.evaluate(()=>window.fixture.dropGate.release());
     await settings.click();await groupPage.getByRole('menuitem',{name:'新建分组',exact:true}).click();
     const create=groupPage.getByRole('dialog',{name:'新建分组'});await create.getByLabel('新分组名称').fill('New group');await create.getByRole('button',{name:'创建分组'}).click();
     await groupPage.getByRole('button',{name:'分组操作 New group',exact:true}).click();await groupPage.getByRole('menuitem',{name:'编辑分组',exact:true}).click();
     const rename=groupPage.getByRole('dialog',{name:'重命名分组'});await rename.getByLabel('分类名称').fill('Renamed group');await rename.getByRole('button',{name:'保存分类'}).click();
     await groupPage.getByRole('button',{name:'折叠分组 Renamed group',exact:true}).waitFor();
     await waitForState(groupPage,async()=>{const r=await window.fixture.app.listCatalog('section');return r.some(s=>s.name==='Renamed group')&&!r.some(s=>s.name==='New group')});
     const sectionId=await groupPage.evaluate(async()=>{const r=await window.fixture.app.listCatalog('section');return r.find(s=>s.name==='Renamed group').id});
     const remove=async name=>{await groupPage.getByRole('button',{name:'分组操作 '+name,exact:true}).click();groupPage.once('dialog',d=>d.accept());await groupPage.getByRole('menuitem',{name:'删除空分组',exact:true}).click()};
     await remove('Group A');
     await groupPage.getByText('分组仍有任务引用（包括已完成和回收站），请先迁移任务',{exact:true}).waitFor();
     await remove('Renamed group');
     await waitForState(groupPage,async id=>(await window.fixture.app.find(id))?.kind==='section-tombstone',sectionId);
     await groupPage.getByRole('button',{name:'折叠分组 Renamed group',exact:true}).waitFor({state:'detached'});
     if(target==='empty'){
      const item=groupPage.getByRole('menuitem',{name:'新建分组',exact:true});
      await settings.click();await item.waitFor();
      await groupPage.evaluate(()=>{window.fixture.dropGate.pause();window.fixture.app.refreshFromPeer()});
      await groupPage.waitForFunction(()=>window.fixture.dropGate.hits>0);
      await item.waitFor({state:'hidden'});
      assert.ok(await settings.isDisabled());
      await groupPage.evaluate(()=>window.fixture.dropGate.release());
      await groupPage.waitForFunction(()=>document.querySelector('.task-view-trigger:enabled'));
      assert.equal(await item.isVisible(),false);
     }else{
      await groupPage.locator('.task-body').filter({hasText:'Locked fixture'}).click();
      const title=groupPage.locator('.details').getByRole('textbox',{name:'任务标题',exact:true});
      await title.fill('Unsaved section draft');
      await settings.click();
      for(const name of ['批量创建','新建分组'])assert.ok(await groupPage.getByRole('menuitem',{name,exact:true}).isDisabled());
      await groupPage.keyboard.press('Escape');
      assert.equal(await title.inputValue(),'Unsaved section draft');
      await title.fill('Locked fixture');
      await settings.click();
      for(const name of ['批量创建','新建分组'])assert.ok(await groupPage.getByRole('menuitem',{name,exact:true}).isEnabled());
     }
     console.log('V3_SECTION_DELETE_UI_OK '+target+' '+engine.name());
     console.log('V3_SECTION_DRAG_CATALOG_UI_OK '+target+' '+engine.name());
    }finally{await groupPage.close()}
   }
   const migrationPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});migrationPage.setDefaultTimeout(10000);
   try{
    await migrationPage.goto('http://127.0.0.1:'+server.address().port+'/?groups');
    await migrationPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await migrationPage.evaluate(()=>window.fixtureError),undefined);
    await migrationPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await migrationPage.getByRole('button',{name:'分组操作 Group A',exact:true}).click();
    const remove=migrationPage.getByRole('menuitem',{name:'迁移任务并删除分组',exact:true});
    const danger=await remove.evaluate(el=>{
     const menu=getComputedStyle(el.closest('.dropdown')),item=getComputedStyle(el);
     return [menu.borderRadius,item.borderRadius,item.color,menu.boxShadow!=='none'];
    });
    assert.deepEqual(danger,['16px','10px','rgb(150, 20, 50)',true]);
    await remove.click();
    const dialog=migrationPage.getByRole('dialog',{name:'迁移任务并删除分组'});
    await dialog.getByText('待办 1 项 · 已完成 0 项 · 回收站 0 项',{exact:true}).waitFor();
    const confirmRemove=dialog.getByRole('button',{name:'确认迁移并删除',exact:true});
    assert.deepEqual(await confirmRemove.evaluate(el=>{
     const s=getComputedStyle(el);
     return [s.backgroundColor,s.color,s.borderRadius];
    }),[danger[2],'rgb(255, 255, 255)','10px']);
    await confirmRemove.click();
    await waitForState(migrationPage,async()=>{const app=window.fixture.app,r=await app.find(window.fixture.lockedId);return r.sectionId===null&&r.revision==='2'&&(await app.syncState()).pendingCount===1});
    await migrationPage.getByRole('button',{name:'折叠分组 Group A',exact:true}).waitFor({state:'detached'});
    const r=await migrationPage.evaluate(()=>window.fixture.app.find(window.fixture.lockedId));assert.deepEqual(r.plan,{minutes:30,segments:[],locked:true});assert.equal(r.status,'pending');
    console.log('V3_SECTION_MIGRATION_UI_OK '+engine.name());
   }finally{await migrationPage.close()}
   const orgPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});orgPage.setDefaultTimeout(10000);
   try{
    await orgPage.goto('http://127.0.0.1:'+server.address().port+'/?organization');
    await orgPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await orgPage.evaluate(()=>window.fixtureError),undefined);
    await orgPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await orgPage.locator('.task-body').filter({hasText:'Locked fixture'}).waitFor();
    await expandSidebarSection(orgPage,'工作台工具');
    // Hold the directory read on the isolated fixture to inspect the actual
    // loading -> ready transition without relying on a timing race.
    await orgPage.evaluate(()=>{const app=window.fixture.app,original=app.listCatalog;let release;const gate=new Promise(resolve=>release=resolve);app.listCatalog=async(...args)=>{await gate;return original(...args)};window.fixture.releaseOrganizationCatalog=()=>{app.listCatalog=original;release()}});
    await orgPage.getByRole('button',{name:'跨清单组织任务',exact:true}).click();
    const dialog=orgPage.getByRole('dialog',{name:'跨清单组织任务'});
    await dialog.getByText('正在读取清单及分组目录…',{exact:true}).waitFor();
    const before=await dialog.evaluate(el=>{window.fixture.organizationDialogNode=el;const r=el.getBoundingClientRect();return {width:r.width,height:r.height}});
    await orgPage.evaluate(()=>window.fixture.releaseOrganizationCatalog());
    await dialog.getByLabel('搜索组织任务').waitFor();
    const after=await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return {same:window.fixture.organizationDialogNode===el,width:r.width,height:r.height}});
    assert.equal(after.same,true);assert.ok(Math.abs(after.width-before.width)<1&&Math.abs(after.height-before.height)<1);
    assert.equal(await dialog.locator(':scope>.dialog-body').count(),1);assert.equal(await dialog.locator(':scope>.dialog-actions').count(),1);
    await dialog.getByLabel('搜索组织任务').fill('Organization page');
    await dialog.getByRole('checkbox',{name:'选择组织 Organization page 00',exact:true}).check();
    await dialog.getByRole('button',{name:'下一页',exact:true}).click();
    await dialog.getByRole('checkbox',{name:'选择组织 Organization page 54',exact:true}).check();
    await dialog.getByLabel('搜索组织任务').fill('Locked fixture');
    await dialog.getByRole('checkbox',{name:'选择组织 Locked fixture',exact:true}).check();
    await dialog.getByRole('combobox',{name:'组织来源清单',exact:true}).click();
    await orgPage.getByRole('option',{name:'Move destination',exact:true}).click();
    await dialog.getByText('没有更多匹配任务。',{exact:true}).waitFor();
    await dialog.getByText('已选任务（3）',{exact:true}).click();
    assert.equal(await dialog.getByRole('checkbox',{name:/取消组织/}).count(),3);
    await dialog.getByRole('checkbox',{name:'取消组织 Organization page 00',exact:true}).click();
    await dialog.getByRole('checkbox',{name:'取消组织 Organization page 00',exact:true}).waitFor({state:'detached'});
    assert.equal(await dialog.getByRole('checkbox',{name:/取消组织/}).count(),2);
    await dialog.getByRole('combobox',{name:'组织目标清单',exact:true}).click();
    await orgPage.getByRole('option',{name:'Move destination',exact:true}).click();
    await dialog.getByRole('combobox',{name:'组织目标分组',exact:true}).click();
    await orgPage.getByRole('option',{name:'Destination group',exact:true}).click();
    await dialog.getByRole('button',{name:'预览组织',exact:true}).click();
    assert.equal(await dialog.getByLabel('跨清单组织预览').locator('.record-row').count(),2);
    await orgPage.emulateMedia({reducedMotion:'no-preference'});
    await orgPage.addStyleTag({content:'.organization-workbench-dialog[data-state=closed]{animation-duration:450ms!important}'});
    await dialog.getByRole('button',{name:'确认组织',exact:true}).click();
    const exitingOrg=orgPage.locator('.organization-workbench-dialog[data-state=closed]');
    await exitingOrg.waitFor({state:'attached'});
    assert.equal(await exitingOrg.evaluate(el=>el.inert&&window.fixture.organizationDialogNode===el),true);
    assert.equal(await exitingOrg.getByRole('button',{name:'确认组织',exact:true,includeHidden:true}).isDisabled(),true);
    await exitingOrg.waitFor({state:'detached'});
    await waitForState(orgPage,async()=>{const a=window.fixture.app,r=await a.find(window.fixture.lockedId);return r.listId.endsWith('000000000900')&&r.sectionId?.endsWith('000000000901')&&(await a.syncState()).pendingCount===1});
    const result=await orgPage.evaluate(async()=>{const a=window.fixture.app;const pages=await a.listTasks('40000000-0000-4000-8000-000000000900');return {rows:pages,locked:await a.find(window.fixture.lockedId)}});
    assert.deepEqual(result.rows.map(r=>r.title).sort(),['Locked fixture','Organization page 54']);assert.deepEqual(result.locked.plan,{minutes:30,segments:[],locked:true});
    console.log('V3_ORGANIZATION_CROSS_PAGE_UI_OK '+engine.name());
   }finally{await orgPage.close()}
   const stylePage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});stylePage.setDefaultTimeout(10000);
   try{
    await stylePage.goto('http://127.0.0.1:'+server.address().port);
    await stylePage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await stylePage.evaluate(()=>window.fixtureError),undefined);
    const openStyle=async()=>{await stylePage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).hover();await stylePage.getByRole('button',{name:'清单操作 Planning fixture',exact:true}).click();await stylePage.getByRole('menuitem',{name:'清单外观',exact:true}).click();return stylePage.getByRole('dialog',{name:'清单外观'})};
    const dialog=await openStyle();
    await dialog.getByRole('button',{name:'阅读',exact:true}).click();
    await dialog.getByRole('button',{name:'颜色',exact:true}).click();
    await stylePage.getByRole('button',{name:'#4d9a79',exact:true}).click();
    await dialog.getByRole('button',{name:'保存分类',exact:true}).click();
    await waitForState(stylePage,async()=>{const r=(await window.fixture.app.listCatalog('list')).find(r=>r.name==='Planning fixture');return r.color==='#4d9a79'&&r.icon==='icon:book'});
    await stylePage.reload();await stylePage.waitForFunction(()=>window.fixture||window.fixtureError);
    const again=await openStyle();assert.equal(await again.getByRole('button',{name:'阅读',exact:true}).getAttribute('aria-pressed'),'true');
    await again.getByRole('button',{name:'恢复默认外观',exact:true}).click();await again.getByRole('button',{name:'保存分类',exact:true}).click();
    await waitForState(stylePage,async()=>{const r=(await window.fixture.app.listCatalog('list')).find(r=>r.name==='Planning fixture');return !Object.hasOwn(r,'color')&&!Object.hasOwn(r,'icon')&&r.revision==='3'});
    console.log('V3_LIST_APPEARANCE_UI_OK '+engine.name());
    for(const [kind,label,color] of [['folder','文件夹','#4d9a79'],['tag','标签','#6784da']]){
     const name='Styled '+kind;
     await stylePage.getByRole('button',{name:'新建分类',exact:true}).click();
     await stylePage.getByRole('menuitem',{name:'新建'+label,exact:true}).click();
     const create=stylePage.getByRole('dialog',{name:'新建'+label});
     await create.getByLabel('分类名称').fill(name);await create.getByRole('button',{name:'图标与颜色',exact:true}).click();
     await create.getByRole('button',{name:'颜色',exact:true}).click();
     await stylePage.getByRole('button',{name:color,exact:true}).click();
     await create.getByRole('button',{name:'保存分类'}).click();
     await waitForState(stylePage,async ({kind,name,color})=>(await window.fixture.app.listCatalog(kind)).some(r=>r.name===name&&r.color===color),{kind,name,color});
     if(kind==='tag')await expandSidebarSection(stylePage,'标签');const action=stylePage.getByRole('button',{name:label+'操作 '+name,exact:true});await action.focus();await action.click();
     await stylePage.getByRole('menuitem',{name:label+'外观',exact:true}).click();
     const edit=stylePage.getByRole('dialog',{name:label+'外观'});
     await edit.getByRole('button',{name:'恢复默认外观',exact:true}).click();
     await edit.getByRole('button',{name:'保存分类'}).click();
     await waitForState(stylePage,async ({kind,name})=>(await window.fixture.app.listCatalog(kind)).some(r=>r.name===name&&!Object.hasOwn(r,'color')&&r.revision==='2'),{kind,name});
    }
    console.log('V3_CATALOG_COLOR_UI_OK '+engine.name());

   }finally{await stylePage.close()}
   // Separate origin storage context with a confirmed cycle due shortly after
   // mount. The host timer must advance even before the focus panel is opened.
   const cyclePage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});cyclePage.setDefaultTimeout(10000);
   try{
    await cyclePage.goto('http://127.0.0.1:'+server.address().port+'/?cycle=1');
    await cyclePage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await cyclePage.evaluate(()=>window.fixtureError),undefined);
    await waitForState(cyclePage,async()=>{const a=window.fixture.app,old=await a.find(window.fixture.cycleId),page=await a.modulePage('focus','2026-12-05');return old.status==='finished'&&page.running?.cycle?.phase==='break'});
    await cyclePage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const focusPanel=cyclePage.getByRole('region',{name:'专注',exact:true});await focusPanel.getByText('休息中',{exact:true}).waitFor();
    const state=await cyclePage.evaluate(async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return {pending:(await a.syncState()).pendingCount,running:p.running,old:await a.find(window.fixture.cycleId)}});
    assert.equal(state.pending,1);assert.equal(state.running.cycle.round,1);assert.equal(state.running.targetMinutes,1);assert.equal(Date.parse(state.old.endedAt)-Date.parse(state.old.startedAt),60000);
    assert.equal(await cyclePage.evaluate(async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return a.advanceDueFocus(Date.parse(p.running.startedAt)+60000)}),false);
    console.log('V3_FOCUS_CYCLE_HOST_UI_OK '+engine.name());
   }finally{await cyclePage.close()}
   const boundPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});boundPage.setDefaultTimeout(10000);
   try{
    await boundPage.goto('http://127.0.0.1:'+server.address().port+'/?boundCycle=1');
    await boundPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await boundPage.evaluate(()=>window.fixtureError),undefined);
    await waitForState(boundPage,async()=>{const a=window.fixture.app,old=await a.find(window.fixture.cycleId);return old?.status==='finished'&&old.habitCredit?.minutes===1});
    const saved=await boundPage.evaluate(async()=>{const a=window.fixture.app,old=await a.find(window.fixture.cycleId),checkin=await a.find(old.habitCredit.checkinId),p=await a.modulePage('focus',old.habitCredit.day);return {old,checkin,running:p.running,pending:(await a.syncState()).pendingCount}});
    assert.equal(saved.checkin.amount,1);assert.equal(saved.checkin.journal.entries[0].source,saved.old.id);assert.equal(saved.running.cycle.phase,'break');assert.deepEqual(saved.running.habitBinding,saved.old.habitBinding);assert.equal(saved.pending,1);
    await boundPage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    await boundPage.getByRole('region',{name:'专注',exact:true}).getByText('休息中',{exact:true}).waitFor();
    console.log('V3_FOCUS_CYCLE_HABIT_HOST_UI_OK '+engine.name());
   }finally{await boundPage.close()}
   const bindPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});bindPage.setDefaultTimeout(10000);
   try{
    await bindPage.goto('http://127.0.0.1:'+server.address().port+'/?bindCycle=1');await bindPage.waitForFunction(()=>window.fixture||window.fixtureError);
    await bindPage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const panel=bindPage.getByRole('region',{name:'专注',exact:true});
    await panel.locator('.focus-card .shared-segment').getByText('连续番茄周期',{exact:true}).click();
    await panel.getByRole('button',{name:'绑定习惯后开始',exact:true}).click();
    const dialog=bindPage.getByRole('dialog',{name:'绑定习惯并开始专注',exact:true});
    // Cancellation must keep the actual dialog until exit, not remove or
    // clone the surface. Retained controls must never submit.
    await dialog.waitFor();
    await bindPage.emulateMedia({reducedMotion:'no-preference'});
    await bindPage.addStyleTag({content:'.dialog[data-dialog-layout=structured][data-state=closed]{animation-duration:450ms!important}'});
    await dialog.getByRole('textbox',{name:'搜索绑定习惯',exact:true}).fill('Retained search');
    const beforeCancel=(await bindPage.evaluate(()=>window.fixture.app.syncState())).pendingCount;
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    const exiting=bindPage.locator('.dialog[data-dialog-layout=structured][data-state=closed]');
    await exiting.waitFor({state:'attached'});
    assert.equal(await exiting.evaluate(e=>e.inert),true);
    assert.equal(await exiting.locator('input[aria-label="搜索绑定习惯"]').inputValue(),'Retained search');
    assert.equal(await exiting.locator('.dialog-actions .primary').isDisabled(),true);
    await exiting.waitFor({state:'detached'});
    assert.equal((await bindPage.evaluate(()=>window.fixture.app.syncState())).pendingCount,beforeCancel);
    await panel.getByRole('button',{name:'绑定习惯后开始',exact:true}).click();
    assert.equal(await dialog.getByRole('textbox',{name:'搜索绑定习惯',exact:true}).inputValue(),'');
    assert.equal(await dialog.locator('.dialog-body').count(),1);
    assert.equal(await dialog.locator(':scope>.dialog-actions').count(),1);

    await dialog.getByRole('combobox',{name:'选择绑定习惯',exact:true}).click();await bindPage.getByRole('option',{name:'Cycle minutes fixture',exact:true}).click();
    await dialog.getByRole('button',{name:'确认绑定并开始',exact:true}).click();
    const startedExit=bindPage.locator('.dialog[data-dialog-layout=structured][data-state=closed]');
    await startedExit.waitFor({state:'attached'});
    assert.equal(await startedExit.evaluate(e=>e.inert),true);
    await startedExit.waitFor({state:'detached'});
    await waitForState(bindPage,async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return !!p.running?.cycle&&!!p.running.habitBinding});
    await panel.getByText('完整专注阶段自动贡献',{exact:false}).waitFor();
    await panel.getByRole('button',{name:'取消专注',exact:true}).click();
    await waitForState(bindPage,async()=>!(await window.fixture.app.modulePage('focus','2026-12-05')).running);
    console.log('V3_FOCUS_CYCLE_HABIT_START_UI_OK '+engine.name());
   }finally{await bindPage.close()}

   const queuePage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});queuePage.setDefaultTimeout(10000);
   try{
    await queuePage.goto('http://127.0.0.1:'+server.address().port+'/?queue=1');
    await queuePage.waitForFunction(()=>window.fixture||window.fixtureError);
    await queuePage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const queue=queuePage.getByRole('region',{name:'今日专注队列',exact:true});await queue.locator('summary').click();
    for(const title of ['Future fixture','Locked fixture']){
     await queue.getByRole('combobox',{name:'选择队列任务',exact:true}).click();await queuePage.getByRole('option',{name:title,exact:true}).click();
     await queue.getByRole('button',{name:'加入队列',exact:true}).click();await queue.getByText(title,{exact:true}).waitFor();
    }
    await queue.getByRole('button',{name:'上移 Locked fixture',exact:true}).click();
    await queue.getByText('依赖未完成',{exact:false}).waitFor();
    assert.equal(await queue.getByRole('button',{name:'结束并切换到 Locked fixture',exact:true}).isDisabled(),true);
    await queue.getByRole('button',{name:'结束并切换下一任务',exact:true}).click();
    await waitForState(queuePage,async()=>{const {app,queueTimerId,futureId}=window.fixture;return (await app.find(queueTimerId)).status==='finished'&&(await app.modulePage('focus','2026-12-05')).running?.taskId===futureId});
    assert.equal((await queuePage.evaluate(()=>window.fixture.app.syncState())).pendingCount,1);
    await queuePage.reload();await queuePage.waitForFunction(()=>window.fixture||window.fixtureError);
    await queuePage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const recovered=queuePage.getByRole('region',{name:'今日专注队列',exact:true});await recovered.locator('summary').click();
    await recovered.getByText('Future fixture',{exact:true}).waitFor();await recovered.getByText('Locked fixture',{exact:true}).waitFor();
    await recovered.getByText('当前计时尚未同步确认，暂不可原子切换任务。',{exact:true}).waitFor();
    assert.deepEqual(await queuePage.evaluate(()=>JSON.parse(Object.entries(localStorage).find(([k])=>k.endsWith('todo-v3-focus-queue-v1'))[1]).items.map(i=>i.id)),await queuePage.evaluate(()=>[window.fixture.lockedId,window.fixture.futureId]));
    console.log('V3_FOCUS_QUEUE_UI_OK '+engine.name());
   }finally{await queuePage.close()}
   const autoQueuePage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});autoQueuePage.setDefaultTimeout(10000);
   try{
    await autoQueuePage.goto('http://127.0.0.1:'+server.address().port+'/?autoQueue=1');
    await autoQueuePage.waitForFunction(()=>window.fixture||window.fixtureError);
    assert.equal(await autoQueuePage.evaluate(()=>window.fixtureError),undefined);
    await autoQueuePage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const queue=autoQueuePage.getByRole('region',{name:'今日专注队列',exact:true});await queue.locator('summary').click();
    for(const title of ['Calendar drag fixture','Future fixture']){
     await queue.getByRole('combobox',{name:'选择队列任务',exact:true}).click();await autoQueuePage.getByRole('option',{name:title,exact:true}).click();
     await queue.getByRole('button',{name:'加入队列',exact:true}).click();await queue.getByText(title,{exact:true}).waitFor();
    }
    autoQueuePage.once('dialog',d=>d.accept());
    await queue.getByRole('button',{name:'启动连续会话',exact:true}).click();
    await waitForState(autoQueuePage,async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return p.running?.queuePlan?.members.length===2});
    const state=await autoQueuePage.evaluate(async()=>{const {app,taskId,futureId}=window.fixture,p=await app.modulePage('focus','2026-12-05');return {running:p.running,ids:[taskId,futureId],pending:(await app.syncState()).pendingCount}});
    assert.deepEqual(state.running.queuePlan.members.map(m=>m.taskId),state.ids);assert.equal(state.running.cycle.rounds,2);assert.equal(state.running.taskId,state.ids[0]);assert.equal(state.pending,1);
    await queue.getByText('连续队列 · 第 1/2 项 · 专注',{exact:true}).waitFor();
    assert.equal(await queue.getByRole('button',{name:'启动连续会话',exact:true}).isDisabled(),true);
    const history=autoQueuePage.locator('.queue-history');
    await history.locator('summary').first().click();
    await history.getByText('连续会话历史 · 1 次',{exact:true}).waitFor();
    await history.getByText('0/2 项达到阶段目标',{exact:false}).waitFor();
    await history.locator('details.focus-history-day > summary').click();
    await history.getByText('1. Calendar drag fixture',{exact:true}).waitFor();
    await history.getByText('2. Future fixture',{exact:true}).waitFor();
    assert.equal(await history.getByRole('button',{name:'下一页会话',exact:true}).isDisabled(),true);
    console.log('V3_FOCUS_SESSION_HISTORY_UI_OK '+engine.name());
    console.log('V3_FOCUS_QUEUE_AUTO_UI_OK '+engine.name());
   }finally{await autoQueuePage.close()}
   const boundQueuePage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});boundQueuePage.setDefaultTimeout(10000);
   try{
    await boundQueuePage.goto('http://127.0.0.1:'+server.address().port+'/?bindQueue=1&holdNavigation=1');
    await boundQueuePage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await boundQueuePage.evaluate(()=>window.fixtureError),undefined);
    await boundQueuePage.waitForFunction(()=>window.navigationWaiting);
    const sidebar=boundQueuePage.locator('.sidebar');
    assert.ok(await sidebar.getByText('正在读取导航…',{exact:true}).isVisible());
    assert.equal(await sidebar.getByRole('button',{name:'专注',exact:true}).count(),0);
    await boundQueuePage.evaluate(()=>window.releaseNavigation());
    await boundQueuePage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const queue=boundQueuePage.getByRole('region',{name:'今日专注队列',exact:true});await queue.locator('summary').click();
    for(const title of ['Calendar drag fixture','Future fixture']){
     await queue.getByRole('combobox',{name:'选择队列任务',exact:true}).click();await boundQueuePage.getByRole('option',{name:title,exact:true}).click();
     await queue.getByRole('button',{name:'加入队列',exact:true}).click();await queue.getByText(title,{exact:true}).waitFor();
    }
    await queue.getByRole('checkbox',{name:'按剩余预算拆分多轮',exact:true}).check();
    await queue.getByRole('button',{name:'绑定习惯并启动连续会话',exact:true}).click();
    const dialog=boundQueuePage.getByRole('dialog',{name:'绑定习惯并启动连续会话',exact:true});
    await dialog.getByRole('combobox',{name:'选择绑定习惯',exact:true}).click();await boundQueuePage.getByRole('option',{name:'Cycle minutes fixture',exact:true}).click();
    await dialog.getByRole('button',{name:'确认绑定并开始',exact:true}).click();
    await waitForState(boundQueuePage,async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return !!p.running?.queuePlan&&!!p.running.habitBinding});
    const timer=await boundQueuePage.evaluate(async()=> (await window.fixture.app.modulePage('focus','2026-12-05')).running);
    assert.equal(timer.queuePlan.split,true);assert.equal(timer.queuePlan.members[0].minutes,5);assert.ok(timer.queuePlan.members[1].minutes>5);assert.ok(timer.queuePlan.members.length>2);assert.equal(timer.targetMinutes,5);assert.equal(timer.habitCredit,undefined);
    console.log('V3_FOCUS_QUEUE_VARIABLE_HABIT_UI_OK '+engine.name());
   }finally{await boundQueuePage.close()}
   const detailPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});detailPage.setDefaultTimeout(10000);
   try{
    await detailPage.goto('http://127.0.0.1:'+server.address().port+'/');await detailPage.waitForFunction(()=>window.fixture||window.fixtureError);
    await detailPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    await detailPage.locator('.task-body').filter({hasText:'Calendar drag fixture'}).click();
    const inspector=detailPage.locator('aside.details [data-inspector=true]');
    await inspector.getByRole('textbox',{name:'任务标题',exact:true}).fill('Original detail edit');
    await inspector.getByRole('combobox',{name:'优先级',exact:true}).click();
    await detailPage.getByRole('option',{name:'中优先级',exact:true}).click();
    await inspector.getByRole('button',{name:'计划日期',exact:true}).click();
    const picker=detailPage.getByRole('dialog',{name:'计划日期选择器',exact:true});await picker.getByText('手动输入日期',{exact:true}).click();
    await picker.getByLabel('计划日期直接输入').fill('2026-12-08');await picker.getByRole('button',{name:'应用',exact:true}).click();await picker.getByRole('button',{name:'确定',exact:true}).click();
    await inspector.getByRole('button',{name:'展开时间、提醒与计划',exact:true}).click();await inspector.getByRole('textbox',{name:'计划时间',exact:true}).fill('10:30');await inspector.getByRole('textbox',{name:'计划时间',exact:true}).press('Enter');
    await inspector.getByRole('button',{name:'截止日期',exact:true}).click();
    const deadline=detailPage.getByRole('dialog',{name:'截止日期设置',exact:true});
    await deadline.getByText('手动输入日期',{exact:true}).click();await deadline.getByLabel('截止日期直接输入').fill('2026-12-10');await deadline.getByRole('button',{name:'应用',exact:true}).click();
    await deadline.getByRole('button',{name:'保存截止',exact:true}).click();
    await inspector.getByRole('spinbutton',{name:'预计分钟',exact:true}).fill('45');await inspector.getByRole('spinbutton',{name:'预计分钟',exact:true}).press('Enter');
    await inspector.locator('.detail-advanced-plan > summary').click();
    await inspector.getByRole('spinbutton',{name:'任务积分',exact:true}).fill('12');await inspector.getByRole('spinbutton',{name:'任务积分',exact:true}).press('Enter');
    await inspector.getByRole('button',{name:'保存任务',exact:true}).click();
    await waitForState(detailPage,async()=>{const {app,taskId}=window.fixture,t=await app.find(taskId);return t.title==='Original detail edit'&&t.priority===2&&t.revision==='2'&&t.start?.dateTime==='2026-12-08T10:30'&&t.deadline?.date==='2026-12-10'&&t.durationMinutes===45&&t.points===12});
    await inspector.getByRole('button',{name:'完成任务',exact:true}).click();
    await waitForState(detailPage,async()=>{const {app,taskId}=window.fixture;return (await app.find(taskId)).status==='completed'});
    await inspector.getByRole('button',{name:'取消完成任务',exact:true}).click();
    await waitForState(detailPage,async()=>{const {app,taskId}=window.fixture;return (await app.find(taskId)).status==='pending'});
    // Closing is a real exit lifecycle, not an immediate unmount. Reopening
    // via the toolbar during the exit must cancel the old timer.
    const toggle=detailPage.getByRole('button',{name:'切换详情面板',exact:true});
    const closeState=await detailPage.evaluate(()=>{document.querySelector('.details [aria-label="关闭详情"]').click();return !!document.querySelector('.details')});
    assert.equal(closeState,true);
    await detailPage.locator('.details.detail-exit').waitFor({state:'attached'});
    await toggle.evaluate(el=>el.click());
    await detailPage.locator('.details.detail-enter').waitFor({state:'attached'});
    await detailPage.waitForTimeout(350);assert.equal(await inspector.count(),1);
    await inspector.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
    await detailPage.getByRole('button',{name:'关闭详情',exact:true}).click();
    await detailPage.locator('.details').waitFor({state:'detached'});
    assert.equal(await detailPage.locator('.detail-shared-layer').count(),0);
    await detailPage.waitForFunction(()=>document.activeElement?.classList.contains('task-body'));
    console.log('V3_DETAIL_EXIT_INTERRUPT_OK '+engine.name());
    console.log('V3_ORIGINAL_DETAIL_WRITE_OK '+engine.name());
   }finally{await detailPage.close()}
   const recoveryPage=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});recoveryPage.setDefaultTimeout(10000);
   try{
    await recoveryPage.goto('http://127.0.0.1:'+server.address().port+'/?recovery=1');await recoveryPage.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await recoveryPage.evaluate(()=>window.fixtureError),undefined);
    await recoveryPage.locator('.sidebar').getByRole('button',{name:'专注',exact:true}).click();
    const history=recoveryPage.locator('.queue-history');await history.locator('summary').first().click();
    await history.getByText('连续会话历史 · 1 次',{exact:true}).waitFor();await history.locator('details.focus-history-day > summary').click();
    await history.getByRole('button',{name:'重新规划未完成专注',exact:true}).click();
    const dialog=recoveryPage.getByRole('dialog',{name:'重新规划未完成专注',exact:true});
    await dialog.getByText('可重新规划 8 分钟',{exact:true}).waitFor();await dialog.getByText('可重新规划 10 分钟',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).click();
    await waitForState(recoveryPage,async()=>!!(await window.fixture.app.modulePage('focus','2026-12-05')).running?.queuePlan);
    const result=await recoveryPage.evaluate(async()=>{const a=window.fixture.app,p=await a.modulePage('focus','2026-12-05');return {running:p.running,prior:await a.find('40000000-0000-4000-8000-000000002200')}});
    assert.deepEqual(result.running.queuePlan.members.map(m=>m.minutes),[8,10]);assert.equal(result.prior.status,'finished');assert.equal(result.prior.endedAt,'2026-12-05T00:02:00.000Z');assert.notEqual(result.running.id,result.prior.id);
    console.log('V3_FOCUS_SESSION_REPLAN_UI_OK '+engine.name());
   }finally{await recoveryPage.close()}








  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});


async function expandSidebarSection(page,name){
 await openSidebarGroup(page.locator('.sidebar'),name);
}

test('a daily page switch cancels the obsolete read and ignores late failures',()=>localWorkspace(async(page,engine)=>{
 await expandSidebarSection(page,'视图');
 await page.locator('.sidebar').getByRole('button',{name:'每日规划',exact:true}).click();
 const next=page.getByRole('button',{name:'下一时间范围',exact:true});
 await next.waitFor();
 await page.waitForFunction(()=>document.querySelector('.v3-day'));
 await page.evaluate(()=>{
  const app=window.fixture.app,read=app.planningPage;
  const held=window.fixture.dailyReads=[];
  app.planningPage=async(query,token,signal)=>{
   const result=await read(query,token,signal);
   return new Promise((resolve,reject)=>held.push({date:query.day,signal,finish:()=>resolve(result),fail:()=>reject(Error('late daily failure'))}));
  };
 });
 await next.click();
 await page.waitForFunction(()=>window.fixture.dailyReads.length===1);
 await next.click();
 await page.waitForFunction(()=>window.fixture.dailyReads.length===2);
 assert.equal(await page.locator('dl[aria-label="每日规划概览"]').count(),0);
 const state=await page.evaluate(()=>{
  const [old,current]=window.fixture.dailyReads;
  current.finish();
  return {previous:old.signal?.aborted,current:current.signal?.aborted,date:current.date};
 });
 assert.equal(state.previous,true);
 assert.equal(state.current,false);
 await page.locator('.v3-day[aria-label="'+state.date+'"]').waitFor();
 await page.evaluate(async()=>{
  window.fixture.dailyReads[0].fail();
  await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
 });
 assert.equal(await page.locator('.v3-planning-read-error').count(),0);
 assert.equal(await page.locator('.v3-day').getAttribute('aria-label'),state.date);
 const strip=page.locator('dl[aria-label="每日规划概览"]');
 await strip.waitFor();
 assert.deepEqual(await strip.locator('dd').allTextContents(),['9','340 分钟','1']);
 console.log('V3_DAY_READ_CANCEL_OK',engine);
}));

test('U5 daily list scope, board and matrix drag, keyboard check and reopen',()=>localWorkspace(async(page,engine)=>{
 const open=async name=>{
  await expandSidebarSection(page,'视图');
  await page.locator('.sidebar').getByRole('button',{name,exact:true}).click();
  return page.getByRole('region',{name,exact:true});
 };
 const daily=await open('每日规划');
 const strip=daily.locator('dl[aria-label="每日规划概览"]');
 await strip.waitFor();
 assert.deepEqual(await strip.locator('dd').allTextContents(),['6','230 分钟','1']);
 await daily.getByRole('combobox',{name:'规划清单',exact:true}).click();
 await page.getByRole('option',{name:'工作项目',exact:true}).click();
 await strip.locator('dd').filter({hasText:'105 分钟'}).waitFor();
 assert.deepEqual(await strip.locator('dd').allTextContents(),['2','105 分钟','0']);
 const board=await open('看板'),title='整理今天的任务';
 const card=board.locator('[data-lane-key=todo] [data-board-task]').filter({hasText:title});
 await card.waitFor();
 const id=await card.getAttribute('data-board-task'),selector='[data-board-task="'+id+'"]';
 const move=async(region,source,target)=>{
  const lane=region.locator('[data-lane-key="'+target+'"]');
  await source.dragTo(lane.locator('h3'),{sourcePosition:{x:5,y:5}});
  const moved=lane.locator(selector+'[draggable=true]');
  await moved.waitFor();
  return moved;
 };
 const doing=await move(board,card,'doing');
 assert.equal((await page.evaluate(id=>window.fixture.app.find(id),id)).stage,'doing');
 const check=doing.getByRole('button',{name:'完成 '+title,exact:true});
 await check.focus();await page.keyboard.press('Tab');
 assert.equal(await doing.locator('.board-card-content:focus').count(),1);
 await page.keyboard.press('Shift+Tab');await page.keyboard.press('Space');
 const done=board.locator('[data-lane-key=done] '+selector);
 const reopen=done.getByRole('button',{name:'取消完成 '+title,exact:true});
 await done.locator('.task-check:enabled:focus').waitFor();
 assert.equal(await reopen.getAttribute('aria-pressed'),'true');
 assert.equal(await reopen.evaluate(el=>{
  const probe=document.createElement('span');probe.style.background='var(--accent)';el.append(probe);
  const fill=getComputedStyle(probe).backgroundColor;probe.remove();
  return getComputedStyle(el,'::before').backgroundColor===fill;
 }),true);
 await reopen.press('Enter');
 await board.locator(selector+' .task-check[aria-pressed=false]:enabled').waitFor();
 assert.equal((await page.evaluate(id=>window.fixture.app.find(id),id)).status,'pending');
 assert.equal(await page.locator('.details:visible').count(),0);
 const matrix=await open('四象限');
 const moved=await move(matrix,matrix.locator('[data-lane-key=urgent] '+selector),'later');
 const row=await page.evaluate(id=>window.fixture.app.find(id),id);
 assert.equal(row.priority,1);assert.deepEqual(row.start,{kind:'date',date:'2026-12-17'});
 assert.equal(await moved.locator('.task-check.p1').count(),1);
 await moved.locator('.board-card-content').press('Enter');
 await page.locator('.details').waitFor();
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();
 await page.locator('.details').waitFor({state:'hidden'});
 console.log('V3_U5_PLANNING_OK',engine);
},{fixedTime:'2026-12-16T10:00:00+09:00'}));

test('日历选项键盘访问、保存失败与重开时的图层颜色及显示偏好',()=>localWorkspace(async(page,engine)=>{
 const side=page.locator('.sidebar'),calendar=page.getByRole('region',{name:'月历',exact:true});
 const go=()=>calendarButton(side,'日历').click();
 await go();
 // Radix hides the background from accessibility queries while settings is modal.
 const grid=page.locator('.v3-planning .calendar-main');
 const event=grid.locator('.workspace-event-task').first();
 await event.waitFor();
 await calendar.locator('.v3-planning-heading button:enabled').waitFor();
 const original=await event.evaluate(el=>getComputedStyle(el).getPropertyValue('--fc-event-color').trim());
 const panel=await openCalendarOptions(page,calendar,true);
 const year=calendarButton(panel,'年度日历'),agenda=calendarButton(panel,'显示任务栏'),layers=calendarButton(panel,'日历图层');
 await panel.locator('button:focus').waitFor();
 assert.ok(await year.evaluate(el=>document.activeElement===el));
 await page.keyboard.press('Tab');
 assert.ok(await agenda.evaluate(el=>document.activeElement===el));
 await page.keyboard.press('Tab');
 assert.ok(await layers.evaluate(el=>document.activeElement===el));
 assert.equal(await panel.getByRole('checkbox').count(),8);
 await page.keyboard.press('Space');
 assert.equal(await layers.getAttribute('aria-expanded'),'false');
 assert.equal(await panel.getByRole('checkbox').count(),0);
 await page.keyboard.press('Enter');
 await page.keyboard.press('Tab');
 const task=panel.getByRole('checkbox',{name:'任务安排',exact:true});
 assert.ok(await task.evaluate(el=>document.activeElement===el));
 await page.evaluate(()=>{
  const save=Storage.prototype.setItem;
  window.fixture.rejectCalendarSave=true;
  Storage.prototype.setItem=function(key,value){
   if(window.fixture.rejectCalendarSave&&/todo-calendar-(layers|display)-v1$/.test(key))throw new Error('synthetic write failure');
   return save.call(this,key,value);
  };
 });
 await page.keyboard.press('Space');
 await panel.getByRole('alert').filter({hasText:'图层设置保存失败，原配置未改变'}).waitFor();
 assert.ok(await task.isChecked());await event.waitFor();
 await dismissCalendarOptions(page,calendar);
 await calendar.getByRole('alert').filter({hasText:'图层设置保存失败，原配置未改变'}).waitFor();
 await openCalendarOptions(page,calendar);
 await page.evaluate(()=>window.fixture.rejectCalendarSave=false);
 await task.uncheck();await event.waitFor({state:'detached'});
 await panel.getByRole('alert').waitFor({state:'detached'});
 await task.check();await event.waitFor();

 const settings=calendarButton(panel,'显示配置'),dialog=page.getByRole('dialog',{name:'日历显示配置',exact:true});
 await settings.press('Enter');
 await dialog.waitFor();
 for(const label of ['任务安排','任务周期','截止日期','日历事件']){
  const row=dialog.locator('.calendar-color-row').filter({has:page.getByLabel(label+'颜色',{exact:true})});
  await row.getByText(label==='任务安排'?'跟随清单':'默认颜色',{exact:true}).waitFor();
 }
 await calendarButton(dialog,'宽松').click();
 await calendarButton(dialog,'最多两行').click();
 await dialog.getByRole('combobox',{name:'每日日程显示上限',exact:true}).click();
 await page.getByRole('option',{name:'6 项',exact:true}).click();
 await dialog.getByRole('checkbox',{name:'显示图层图例',exact:true}).check();
 await dialog.getByLabel('任务安排颜色',{exact:true}).fill('#be3490');
 await page.evaluate(()=>window.fixture.rejectCalendarSave=true);
 const save=calendarButton(dialog,'保存显示配置');
 await save.click();
 await dialog.getByRole('alert').filter({hasText:'保存失败，原配置未改变。'}).waitFor();
 assert.equal(await grid.getAttribute('data-calendar-density'),'standard');
 assert.equal(await event.evaluate(el=>getComputedStyle(el).getPropertyValue('--fc-event-color').trim()),original);
 await page.evaluate(()=>window.fixture.rejectCalendarSave=false);
 await save.click();await dialog.waitFor({state:'hidden'});
 await panel.locator('.calendar-display-trigger:focus').waitFor();
 await dismissCalendarOptions(page,calendar);
 const verify=async()=>{
  const legend=grid.locator('[data-legend-layer=task] i');
  await legend.waitFor();
  assert.equal(await legend.getAttribute('data-follows-list'),null);
  assert.equal(await legend.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(190, 52, 144)');
  assert.equal(await event.evaluate(el=>getComputedStyle(el).borderInlineStartColor),'rgb(190, 52, 144)');
  assert.deepEqual(await grid.evaluate(el=>[el.dataset.calendarDensity,el.dataset.calendarTitle,el.dataset.calendarMaxEvents]),['comfortable','wrap','6']);
 };
 await verify();
 await calendarButton(side,'工作项目').click();await calendar.waitFor({state:'detached'});
 await go();await verify();
 await openCalendarOptions(page,calendar);
 await settings.click();
 await calendarButton(dialog,'恢复任务安排默认颜色').click();
 await save.click();await dialog.waitFor({state:'hidden'});
 await panel.locator('.calendar-display-trigger:focus').waitFor();
 await dismissCalendarOptions(page,calendar);
 await grid.locator('[data-legend-layer=task] i[data-follows-list=true]').waitFor();
 assert.equal(await event.evaluate(el=>getComputedStyle(el).getPropertyValue('--fc-event-color').trim()),original);
 assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,0);
 console.log('V3_CALENDAR_OPTIONS_OK',engine);
},{fixedTime:'2026-12-16T10:00:00+09:00'}));

test('日历拒绝错版图层，复用同一版本的完整统计并取消旧年度读取',()=>localWorkspace(async(page,engine)=>{
 await page.evaluate(()=>{
  const app=window.fixture.app,read=app.calendarSupplement,readYear=app.calendarYear;
  const state=window.fixture.calendarRead={months:0,years:0};
  app.calendarSupplement=async(...args)=>{
   const result=await read(...args);
   return ++state.months===1?{...result,viewVersion:'999999'}:result;
  };
  app.calendarYear=async(...args)=>{
   const n=++state.years;
   const result=await readYear(...args);
   if(n===1)return {...result,viewVersion:'999999'};
   if(n===3){
    state.signal=args[2];
    await new Promise(resolve=>state.release=resolve);
    throw Error('stale annual response');
   }
   return result;
  };
 });
 await page.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
 const calendar=page.getByRole('region',{name:'月历',exact:true});
 const options=await openCalendarOptions(page,calendar);
 await options.getByRole('checkbox',{name:'完成记录',exact:true}).check();
 await dismissCalendarOptions(page,calendar);
 const retry=calendar.getByRole('button',{name:'重新读取',exact:true});
 const stale=calendar.getByRole('alert').filter({hasText:'日历数据版本已变化'});
 await stale.waitFor();
 await retry.click();
 await page.waitForFunction(()=>window.fixture.calendarRead.months===2);
 await calendar.getByText('正在读取补充图层…',{exact:true}).waitFor({state:'hidden'});
 await stale.waitFor({state:'hidden'});
 const showYear=()=>openCalendarOptions(page,calendar).then(panel=>calendarButton(panel,'年度日历').click());
 await showYear();
 const annual=calendar.getByRole('region',{name:'年度日历',exact:true});
 const dates=annual.locator('button[data-density]:not([data-density=unknown])');
 await stale.waitFor();
 assert.equal(await dates.count(),0);
 await retry.click();
 await dates.first().waitFor();
 await calendarButton(await openCalendarOptions(page,calendar),'返回月历').click();
 await showYear();
 await dates.first().waitFor();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 assert.deepEqual(await page.evaluate(()=>{const {months,years}=window.fixture.calendarRead;return {months,years}}),{months:2,years:2});
 const start=await annual.getByRole('heading',{level:3}).textContent();
 await annual.getByRole('button',{name:'下一年',exact:true}).click();
 await page.waitForFunction(()=>!!window.fixture.calendarRead.release);
 await annual.getByRole('button',{name:'上一年',exact:true}).click();
 await annual.getByRole('heading',{name:start,exact:true}).waitFor();
 await dates.first().waitFor();
 await page.waitForFunction(()=>window.fixture.calendarRead.signal.aborted);
 await page.evaluate(()=>window.fixture.calendarRead.release());
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 assert.equal(await page.getByText(/stale annual response/).count(),0);
 assert.equal(await page.evaluate(()=>window.fixture.calendarRead.years),3);
 console.log('V3_CALENDAR_VERSION_OK',engine);
}));

test('窄屏月历更新密集历史图层时保持网格、焦点和更多日程入口',()=>localWorkspace(async(page,engine)=>{
 await page.evaluate(()=>{
  localStorage.setItem('todo-v3-ui:30000000-0000-4000-8000-000000063070:todo-calendar-display-v1',
   JSON.stringify({density:'comfortable',titleMode:'wrap',dayMaxEvents:4}));
  const app=window.fixture.app,read=app.calendarSupplement,state=window.fixture.dense={};
  app.calendarSupplement=async(...args)=>{
   const result=await read(...args);
   await new Promise(resolve=>state.release=resolve);
   const facts=Array.from({length:14},(_,n)=>({
    id:'history:completed:'+n,title:'完成 · 第 '+n+' 项 '+'长标题计划'.repeat(9),start:state.date,allDay:true,
    editable:false,startEditable:false,durationEditable:false,extendedProps:{task:false,historyKind:'completed'}
   }));
   return {...result,facts};
  };
 });
 await page.getByRole('button',{name:'打开导航',exact:true}).click();
 await page.locator('.sidebar').getByRole('button',{name:'日历',exact:true}).click();
 const calendar=page.getByRole('region',{name:'月历',exact:true});
 const options=await openCalendarOptions(page,calendar);
 assert.ok(await options.evaluate(el=>{
  const r=el.getBoundingClientRect();
  return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1&&
   [...el.querySelectorAll('button,label')].every(n=>n.getBoundingClientRect().height>=44);
 }));
 const surface=calendar.locator('.v3-calendar-surface');
 await surface.locator('.workspace-event').first().waitFor();
 const done=options.getByRole('checkbox',{name:'完成记录',exact:true});
 await done.check();
 await page.waitForFunction(()=>!!window.fixture.dense.release);
 await done.focus();
 const selected=await surface.evaluate(el=>{
  const state=window.fixture.dense,rows=Array.from(el.querySelectorAll('[role=row]'));
  const week=rows.find(r=>r.querySelector('.v3-calendar-day[data-date]')&&!r.querySelector('.workspace-event,.v3-calendar-more'));
  state.date=week.querySelectorAll('.v3-calendar-day[data-date]')[2].dataset.date;
  state.table=el.querySelector('[role=table]');
  state.scroll=document.querySelector('.task-content').scrollTop;
  return {height:week.getBoundingClientRect().height,date:state.date};
 });
 await page.evaluate(()=>window.fixture.dense.release());
 const cell=surface.locator('.v3-calendar-day[data-date="'+selected.date+'"]');
 const more=cell.locator('.v3-calendar-more');
 await more.waitFor();
 await page.waitForFunction(({height,date})=>{
  const day=document.querySelector('.v3-calendar-day[data-date="'+date+'"]');
  return day.getBoundingClientRect().height>height&&day.querySelector('.v3-calendar-more')?.getBoundingClientRect().bottom<=day.getBoundingClientRect().bottom+1;
 },selected);
 assert.ok(await done.evaluate(el=>document.activeElement===el));
 assert.ok(await surface.evaluate(el=>{
  const state=window.fixture.dense;
  return el.querySelector('[role=table]')===state.table&&Math.abs(document.querySelector('.task-content').scrollTop-state.scroll)<1&&document.documentElement.scrollWidth<=innerWidth+1;
 }));
 await dismissCalendarOptions(page,calendar);
 await more.click();
 const popup=page.locator('.v3-calendar-popover');
 await popup.getByText(/长标题计划/).first().waitFor();
 assert.ok(await popup.evaluate(el=>{
  const r=el.getBoundingClientRect(),style=getComputedStyle(el);
  return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&style.borderRadius==='16px'&&style.boxShadow!=='none';
 }));
 await page.keyboard.press('Escape');
 await popup.waitFor({state:'hidden'});
 await openCalendarOptions(page,calendar);
 await done.uncheck();
 await more.waitFor({state:'detached'});
 await page.waitForFunction(({date,height})=>Math.abs(document.querySelector('.v3-calendar-day[data-date="'+date+'"]').closest('[role=row]').getBoundingClientRect().height-height)<1,selected);
 console.log('V3_DENSE_CALENDAR_LAYER_OK',engine);
},{viewport:{width:390,height:844}}));
