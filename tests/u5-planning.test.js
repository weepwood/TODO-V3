import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BoardWorkspace} from '../src/features/tasks/v3/BoardWorkspace.tsx';
import TimeBlocks from '../src/time-blocks.jsx';
import {blockProjection} from '../src/core/v3/plan-blocks.ts';
import {planningCheckProps} from '../src/features/tasks/v3/usePlanningCheck.ts';
import {TodayOverview} from '../src/features/tasks/v3/TaskEditorialHeader.tsx';
import {sidebarCounts} from '../src/features/tasks/v3/sidebar-counts.ts';
import {planningDay} from '../src/features/tasks/v3/planning-day.ts';
import {localDay} from '../src/features/tasks/v3/workspace-metadata.ts';
import {shiftDay} from '../src/core/v3/planning.ts';
import {sidebarColor} from '../src/core/list-appearance.ts';
import {BOARD_PREFS_KEY} from '../src/core/board-settings.js';
import {MATRIX_PREFS_KEY} from '../src/core/matrix-preferences.js';
import {openV3Application} from '../src/services/v3/application.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={workspaceId:id(100),deviceId:id(101),generation:'1'};
const now='2026-12-16T10:00:00.000Z',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const today=localDay(),date=day=>({kind:'date',date:day});
const list={kind:'list',id:id(1),workspaceId:scope.workspaceId,revision:'1',name:'合成清单',folderId:null};
const task={kind:'task',id:id(2),workspaceId:scope.workspaceId,listId:list.id,revision:'1',sectionId:null,parentId:null,
 tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:date(shiftDay(today,-1)),deadline:date(today),
 durationMinutes:35,points:2,occurrence:null,title:'整理卡片',notes:'',priority:3,status:'pending',
 completedAt:null,deletedAt:null,createdAt:now,updatedAt:now};
const query={kind:'browse',view:'today',day:'2026-12-16',timeZone:'Asia/Tokyo',listId:null,priority:null,tagId:null,text:''};
function strip(rows,q=query,partial=false){
 return render(TodayOverview,{count:sidebarCounts(rows,q,partial,query.day),label:'每日规划概览'});
}
const values=html=>[...html.matchAll(/<dd>([^< ]+)/g)].map(m=>m[1]);

test('daily overview counts pending tasks through the chosen day once, not markers, events or scheduled minutes',()=>{
 const floating=dateTime=>({kind:'floating',dateTime});
 const rows=[
  {...task,start:date('2026-12-12'),deadline:null},
  {...task,id:id(3),start:floating('2026-12-16T09:00'),deadline:date(query.day),durationMinutes:60,
   plan:{minutes:15,segments:[{id:id(8),dateTime:'2026-12-16T15:00',minutes:20}],locked:false}},
  {...task,id:id(4),start:null,deadline:date(query.day)},
  {...task,id:id(5),start:date(query.day),status:'completed'},
  {...task,id:id(6),start:date('2026-12-17'),listId:id(9)},
  {...task,id:id(7),start:{kind:'instant',timestamp:'2026-12-15T15:00:00.000Z'},durationMinutes:25}
 ];
 const day=planningDay(rows,[{start:date(query.day),end:date('2026-12-17')}],query.day,query.timeZone);
 assert.equal(day.markers.filter(m=>m.row.id===id(3)).length,2);
 assert.equal(day.events.length,1);
 const html=strip(rows);
 assert.match(html,/aria-label="每日规划概览".*待办.*预计时长.*分钟.*逾期/);
 assert.doesNotMatch(html,/完成率|%|<progress|NaN/);
 assert.deepEqual(values(html),['3','120','1']);
 assert.deepEqual(values(strip(rows,{...query,day:'2026-12-17'})),['4','155','1']);
 assert.deepEqual(values(strip(rows,{...query,day:'2026-12-17',listId:id(9)})),['1','35','0']);
 assert.deepEqual(values(strip(rows,{...query,day:'2026-12-15'})),['1','35','1']);
});

test('daily overview distinguishes an empty page, a lower bound and invalid estimates',()=>{
 const pending={...task,start:date(query.day)};
 assert.deepEqual(values(strip([])),['0','0','0']);
 assert.equal(strip([],query,true),'');
 assert.deepEqual(values(strip([pending],query,true)),['≥1','≥35']);
 assert.deepEqual(values(strip([{...pending,start:date('2026-12-15')}],query,true)),['≥1','≥35','≥1']);
 assert.doesNotMatch(strip([{...pending,durationMinutes:0}]),/预计时长|NaN/);
});

function board({prefs,matrix,...props}={}){
 const previous=globalThis.window;
 globalThis.window={matchMedia:()=>({matches:false})};
 try{
  const preferences={getItem:key=>JSON.stringify(({[BOARD_PREFS_KEY]:prefs,[MATRIX_PREFS_KEY]:matrix})[key]??null)};
  return render(BoardWorkspace,{app:{},lists:[{...list,name:'旧清单'}],owners:[list],tags:[],rows:[task],mode:'board',
   today,zone,version:'1',busy:false,partial:false,listId:null,preferences,...props});
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous}
}
const card=(html,row=task)=>html.split('data-board-task="'+row.id+'"')[1]?.split('</section>')[0];
const fields=['date','list','deadline','duration','points','progress'];

test('board lanes use current owner identities and separate completion, detail and move controls',()=>{
 const done={...task,id:id(4),title:'合成记录',status:'completed',completedAt:now};
 const html=board({rows:[task,done],prefs:{fields}});
 assert.match(html,/待处理<\/span><span>1<\/span>/);
 assert.match(html,/进行中<\/span><span>0<\/span>/);
 assert.match(html,/已完成<\/span><span>1<\/span>/);
 const item=card(html);
 assert.match(item,/draggable="true".*task-check p3.*高优先级.*aria-label="完成 整理卡片" aria-pressed="false"><\/button><button class="view-task board-card-content">/);
 assert.ok(item.includes('--list-color:'+sidebarColor(list)));
 assert.doesNotMatch(item,/旧清单|priority-dot/);
 for(const value of ['昨天','合成清单','+2 分','逾期','截止 今天','预计 35 分钟','aria-label="状态 整理卡片"'])assert.ok(item.includes(value),value);
 assert.match(card(html,done),/draggable="false".*aria-label="取消完成 合成记录" aria-pressed="true">✓<\/button>/);
 assert.doesNotMatch(card(html,done),/逾期|aria-label="状态 合成记录"/);
 assert.doesNotMatch(card(board({prefs:{fields:[]}})),/task-list-identity|task-warning|截止|分钟|昨天|\+2 分/);
});

test('matrix shares the same card, keeps four lanes and respects movement restrictions and the selected date',()=>{
 const html=board({mode:'matrix',today:shiftDay(today,-2)});
 assert.deepEqual([...html.matchAll(/data-lane-key="([^"]+)"/g)].map(m=>m[1]),['urgent','important','urgent-low','later']);
 assert.match(html,/data-lane-key="important"[^]*?重要不紧急<\/span><span>1<\/span>/);
 assert.match(card(html),/draggable="true".*task-check p3.*board-card-content.*昨天.*task-list-dot.*逾期.*截止 今天.*预计 35 分钟.*aria-label="象限 整理卡片"/);
 const locked=card(board({mode:'matrix',rows:[{...task,plan:{locked:true,segments:[],minutes:30}}]}));
 assert.match(locked,/draggable="false"/);
 assert.match(locked,/<button [^>]*role="combobox"[^>]*disabled/);
 assert.match(locked,/请在任务详情中调整计划/);
});

test('busy, tag-only and custom matrix scopes preserve read-only behavior, including series completion',()=>{
 for(const props of [{busy:true},{prefs:{group:'tag'}},{mode:'matrix',matrix:{priority:3}}]){
  const item=card(board(props));
  assert.match(item,/draggable="false".*task-check p3[^>]*disabled=""/);
  assert.equal(/board-card-content" disabled/.test(item),!!props.busy);
 }
 const repeat=card(board({rows:[{...task,occurrence:{mode:'completion'}}]}));
 assert.match(repeat,/disabled="".*重复任务/);
 const partial=board({partial:true,prefs:{wipLimit:1},rows:[{...task,stage:'doing'}]});
 assert.match(partial,/仅统计本页任务/);
 assert.doesNotMatch(partial,/已达到上限|超出上限/);
});

test('actual planning check callbacks complete and reopen through the offline app, rejecting stale views',async()=>{
 const store=sqliteFixture();
 try{
  const app=await openV3Application(store,scope,{bootstrap:async()=>({workspaceId:scope.workspaceId,cursor:'0',rows:[list,task]})},()=>now);
  const read=async()=>{
   const {viewVersion}=await app.taskPage({...query,view:'all'});
   return app.boardWindow({mode:'board',timeZone:zone,day:today,listId:null},viewVersion);
  };
  const press=(page,overrides={})=>{
   let result;
   const props=planningCheckProps({app,row:page.tasks[0],version:page.viewVersion,run:work=>result=work(),...overrides});
   props.onClick({detail:1});
   return result;
  };
  const pending=await read();
  assert.equal(press(pending,{disabled:true}),undefined);
  assert.equal(press(pending,{row:{...task,occurrence:{mode:'completion'}}}),undefined);
  await press(pending);
  const done=await read();
  assert.equal(done.tasks[0].status,'completed');
  assert.equal(done.tasks[0].revision,'2');
  await assert.rejects(press(pending),/view-changed/);
  await press(done);
  const reopened=await app.find(task.id);
  assert.equal(reopened.status,'pending');
  assert.equal(reopened.revision,'3');
  assert.deepEqual(reopened.start,task.start);
  assert.equal((await app.syncState()).pendingCount,2);
 }finally{store.destroy()}
});

test('time cards retain list color, overlap, move, resize and locked detail targets',()=>{
 const day='2026-12-16';
 const start={kind:'floating',dateTime:day+'T10:00'};
 const rows=[{...task,start},{...task,id:id(3),title:'锁定卡片',start,plan:{minutes:15,locked:true,segments:[]}}];
 const blocks=blockProjection(rows,day,zone);
 const html=render(TimeBlocks,{...blocks,start:9,end:12,date:day,hourHeight:80,lists:[list],preferListColor:true,capacityPreview:false});
 assert.ok(html.includes('--block-color:'+sidebarColor(list)));
 assert.match(html,/aria-label="整理卡片 10:00–10:35 · 时间重叠" draggable="true"/);
 assert.match(html,/aria-label="移动时间 整理卡片"/);
 assert.match(html,/aria-label="调整时长 整理卡片"/);
 assert.match(html,/aria-label="锁定卡片 10:00–10:15 · 时间重叠" draggable="false"/);
 assert.doesNotMatch(html,/移动时间 锁定卡片|调整时长 锁定卡片|workspace-event|calendar-layer/);
});

const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const read=file=>readFileSync(new URL('../src/features/tasks/v3/'+file,import.meta.url),'utf8');
const sheet=name=>postcss.parse(read('styles/'+name+'.css'));
function properties(css,selector){
 const result={};
 css.walkRules(rule=>{
  if(rule.selectors.includes(selector)&&rule.parent.type==='root')rule.walkDecls(d=>{result[d.prop]=d.value});
 });
 return result;
}

test('U5 shares the U2 ring, fill and hit area, and limits quadrant hues to lane dots',()=>{
 const shell=sheet('task-shell'),lanes=sheet('planning'),prefix='.v3-shell .v3-planning ';
 for(const suffix of ['','::before','.p1','.p2','.p3','[aria-pressed=true]','[aria-pressed=true]::before']){
  const props=properties(shell,prefix+'.v3-plan-row>.task-check'+suffix);
  assert.ok(Object.keys(props).length);
  assert.deepEqual(props,properties(shell,'.v3-shell .task-content[data-workspace-module=tasks] .task-row[data-row-id]>.task-check'+suffix));
 }
 assert.equal(properties(lanes,prefix+'.board-grid .board-task-card').background,'var(--card)');
 assert.equal(properties(lanes,prefix+'.board-column>h3>span:last-child')['border-radius'],'var(--radius-badge)');
 assert.equal(properties(lanes,prefix+'.board-card-meta>span')['border-radius'],'var(--radius-badge)');
 const colors=new Set();
 lanes.walkDecls(d=>{if(d.value.includes('--planning-quadrant-')){
  assert.match(d.parent.selector,/\.matrix \[data-lane-key=[\w-]+\] \.lane-dot$/);colors.add(d.value);
 }});
 assert.equal(colors.size,4);
});

test('daily time blocks preserve gesture geometry, day-only surfaces and calendar isolation',()=>{
 const css=sheet('planning-agenda');
 const block=properties(css,'.v3-shell .planner .time-block');
 assert.equal(block.background,'var(--card)');
 assert.match(block['border-inline-start'],/var\(--block-color\)/);
 assert.equal(properties(css,'.v3-shell .planner :is(.time-block,.time-move-preview)')['border-radius'],'var(--planning-block-radius)');
 css.walkRules(rule=>{
  if(!rule.selector.includes('.planner '))return;
  assert.doesNotMatch(rule.toString(),/--calendar-|\.fc-|\.workspace-event/);
  if(rule.selector.includes('.time-block'))rule.walkDecls(d=>assert.doesNotMatch(d.prop,/^(?:position|height|top|width|left|pointer-events)$/));
 });
 const source=read('PlanningWorkspace.tsx');
 assert.match(source,/owners=\{data.boardLists\} tags=\{data.boardTags\}/);
 assert.match(source,/snapshotFence=.*externalDrop=/);
 assert.doesNotMatch(source,/本批浮动|未投影|规划读取版本|本批时间块|本批计划时长|本批重叠|完成率|\brounded\b/);
 assert.doesNotMatch(read('PlanningAgenda.tsx'),/任务列表版本|尚有未检查/);
});
