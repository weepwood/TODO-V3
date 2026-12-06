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
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',owner='30000000-0000-4000-8000-000000000001';
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Planning fixture',folderId:null};
const task={kind:'task',id:id(2),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date:'2026-12-06'},deadline:{kind:'date',date:'2026-12-09'},durationMinutes:30,points:0,occurrence:null,title:'Calendar drag fixture',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const locked={...task,id:id(3),title:'Locked fixture',dependsOn:[task.id],plan:{minutes:30,segments:[],locked:true}};
const future={...task,id:id(4),title:'Future fixture',start:{kind:'date',date:'2027-03-12'},manualProgress:25};
const offline=async()=>{throw Error('fixture has no network transport')};
(async()=>{
 const session=await openV3WebSession(owner,scope,{bootstrap:async()=>({workspaceId:w,cursor:'0',rows:[list,task,locked,future]}),push:offline,pull:offline,ack:offline});
 window.fixture={app:session.app,taskId:task.id,lockedId:locked.id};
 createRoot(document.getElementById('root')).render(<V3TaskWorkspace app={session.app} preferences={accountUiPreferences(owner,window.localStorage)}/>);
})().catch(e=>window.fixtureError=String(e));
`;
test('V3 original calendar, matrix and timeline use the real IndexedDB application',async()=>{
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
   const taskId=await page.evaluate(()=>window.fixture.taskId);
   await page.locator('.sidebar').getByRole('button',{name:'月历',exact:true}).click();const month=page.getByRole('region',{name:'月历',exact:true});
   await month.getByLabel('规划日期').fill('2026-12-06');
   const event=month.locator('[data-planning-event="task:'+taskId+'"]').first();await event.waitFor();
   const target=month.locator('[data-date="2026-12-07"]').first();await target.waitFor();
   await event.scrollIntoViewIfNeeded();await target.scrollIntoViewIfNeeded();
   const from=await event.boundingBox(),to=await target.boundingBox();assert.ok(from&&to);
   await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(from.x+from.width/2+7,from.y+from.height/2,{steps:4});await page.mouse.move(to.x+to.width/2,to.y+Math.min(36,to.height/2),{steps:18});await page.mouse.up();
   try{await page.waitForFunction(async id=>(await window.fixture.app.find(id)).start?.date==='2026-12-07',taskId)}catch(e){console.error('DRAG_DIAGNOSTIC',engine.name(),await page.evaluate(async id=>({row:await window.fixture.app.find(id),alerts:[...document.querySelectorAll('[role=alert]')].map(n=>n.textContent),events:[...document.querySelectorAll('[data-planning-event]')].map(e=>[e.dataset.planningEvent,e.className]),target:[...document.querySelectorAll('[data-date="2026-12-07"]')].map(e=>[e.tagName,e.className,e.getBoundingClientRect().toJSON()])}),taskId));throw e}
   await page.locator('.sidebar').getByRole('button',{name:'四象限',exact:true}).click();const matrix=page.getByRole('region',{name:'四象限',exact:true});await matrix.getByLabel('规划日期').fill('2026-12-07');
   const card=matrix.locator('[data-board-task="'+taskId+'"]');await card.waitFor();await card.getByRole('combobox',{name:'象限 Calendar drag fixture',exact:true}).click();await page.getByRole('option',{name:'重要不紧急',exact:true}).click();
   await page.waitForFunction(async id=>{const row=await window.fixture.app.find(id);return row.priority===2&&row.start?.date==='2026-12-08'},taskId);
   const actual=await page.evaluate(id=>window.fixture.app.find(id),taskId);assert.deepEqual(actual.deadline,{kind:'date',date:'2026-12-09'});
   assert.equal(await matrix.getByRole('combobox',{name:'象限 Locked fixture',exact:true}).isDisabled(),true);
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,2);
   console.log('V3_PLANNING_POINTER_MATRIX_OK '+engine.name());
   await page.locator('.sidebar').getByRole('button',{name:'项目时间线',exact:true}).click();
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
   await line.waitFor();
   await timeline.getByRole('checkbox',{name:'显示里程碑',exact:true}).check();
   await timeline.getByRole('button',{name:'设置里程碑 Calendar drag fixture',exact:true}).click();
   const milestone=page.getByRole('dialog',{name:'编辑里程碑',exact:true});
   await milestone.getByRole('textbox',{name:'里程碑日期',exact:true}).fill('2026-12-10');await milestone.getByRole('button',{name:'保存里程碑',exact:true}).click();
   await timeline.locator('[data-milestone-task="'+taskId+'"]').waitFor();
   assert.equal((await page.evaluate(()=>window.fixture.app.syncState())).pendingCount,2);
   assert.deepEqual(await page.evaluate(id=>window.fixture.app.find(id),taskId),actual);
   console.log('V3_ORIGINAL_TIMELINE_OK '+engine.name());

  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

