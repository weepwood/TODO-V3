import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));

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
 const preferences=accountUiPreferences(owner,window.localStorage);preferences.setItem('todo-v3-detail-save-mode','manual');
 createRoot(document.getElementById('root')).render(<V3TaskWorkspace app={session.app} preferences={preferences} activityScope={owner} activityPort={activityPort}/>);
})().catch(e=>window.fixtureError=String(e));
`;
test('Studio grip: pointer target, keyboard cancel and fenced reorder',async()=>{
 const bundle=await build({stdin:{contents:fixture,loader:'tsx',resolveDir:root},bundle:true,write:false,outdir:'planning-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   for(const width of [1440,1024,861,390,320]){
    const groupPage=await browser.newPage({viewport:{width,height:1000},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});groupPage.setDefaultTimeout(3500);
    await groupPage.goto('http://127.0.0.1:'+server.address().port+'/?groups');
    await groupPage.waitForFunction(()=>window.fixture||window.fixtureError);
    await groupPage.evaluate(()=>{document.documentElement.dataset.visualProfile='studio';document.documentElement.dataset.material='classic'});
    if(width<861)await groupPage.getByRole('button',{name:'打开导航',exact:true}).click();
    await groupPage.locator('.sidebar').getByRole('button',{name:'Planning fixture',exact:true}).click();
    const handle=groupPage.getByRole('button',{name:'拖动 Calendar drag fixture',exact:true});await handle.waitFor();
    await groupPage.waitForTimeout(250);
    if(width>860){
     const rest=await handle.evaluate(el=>[getComputedStyle(el).opacity,getComputedStyle(el.closest('.task-row').querySelector('.task-more')).opacity]);
     assert.deepEqual(rest,['0','0']);
     await handle.hover();
     await groupPage.waitForFunction(el=>[el,el.closest('.task-row').querySelector('.task-more')].every(n=>getComputedStyle(n).opacity==='1'),await handle.elementHandle());
    }
    const geo=await handle.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.left,w:r.width,h:r.height,opacity:getComputedStyle(el).opacity,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),overflow:el.closest('.task-content').scrollWidth-el.closest('.task-content').clientWidth}});
    console.log(engine.name(),width,JSON.stringify(geo));
    assert.ok(geo.hit&&Number(geo.opacity)>.5&&geo.overflow<=1&&(width>860||geo.w>=44&&geo.h>=44),JSON.stringify({width,geo}));
    if(width>860){
     assert.equal(geo.w,21);
     await groupPage.mouse.move(0,0);await groupPage.keyboard.press('Tab');await handle.focus();
     await groupPage.waitForFunction(el=>document.activeElement===el&&el.matches(':focus-visible')&&getComputedStyle(el).opacity==='1'&&getComputedStyle(el).outlineStyle!=='none',await handle.elementHandle());
     await groupPage.keyboard.press('Space');await groupPage.waitForTimeout(80);
     assert.equal(await handle.getAttribute('aria-pressed'),'true');await groupPage.keyboard.press('ArrowDown');await groupPage.keyboard.press('Escape');
     await groupPage.waitForTimeout(120);assert.equal(await groupPage.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),0);
    }
    await groupPage.close()
   }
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
     const from=await source.boundingBox(),to=await dest.boundingBox();assert.ok(from&&to);
     await groupPage.mouse.move(from.x+from.width/2,from.y+from.height/2);await groupPage.mouse.down();await groupPage.mouse.move(from.x+from.width/2+7,from.y+from.height/2,{steps:4});await groupPage.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:18});await groupPage.mouse.up();
     await waitForState(groupPage,async target=>{const a=window.fixture.app,r=await a.find(window.fixture.taskId);return r.sectionId?.endsWith(target==='empty'?'000000000911':'000000000910')},target);
     const data=await groupPage.evaluate(async()=>({task:await window.fixture.app.find(window.fixture.taskId),locked:await window.fixture.app.find(window.fixture.lockedId),pending:(await window.fixture.app.syncState()).pendingCount}));
     assert.equal(data.pending,1);assert.deepEqual(data.task.deadline,{kind:'date',date:'2026-12-09'});assert.deepEqual(data.locked.plan,{minutes:30,segments:[],locked:true});
     if(target==='row')assert.ok(data.task.sortKey<data.locked.sortKey);
     console.log(engine.name(),target,'passed');
    }finally{await groupPage.close()}
   }
  }finally{await browser.close()}
 }}finally{server.close()}
});
