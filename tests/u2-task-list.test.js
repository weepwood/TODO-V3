import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TaskRow} from '../src/features/tasks/TaskRow.jsx';
import {TaskCompletionButton,TaskChecklistSummary} from '../src/features/tasks/TaskRowParts.jsx';
import {TaskCaptureBar} from '../src/task-list.jsx';
import {TodayOverview} from '../src/features/tasks/v3/TaskEditorialHeader.tsx';
import {sidebarCounts} from '../src/features/tasks/v3/sidebar-counts.ts';
import {sidebarColor} from '../src/core/list-appearance.ts';

const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const sheet=path=>postcss.parse(readFileSync(new URL('../src/'+path,import.meta.url),'utf8'));
const shell=sheet('features/tasks/v3/styles/task-shell.css');
function declarations(root,suffix,condition){
 const values={};
 root.walkRules(rule=>{
  if(rule.selector.endsWith(suffix)&&(condition?rule.parent.params===condition:rule.parent.type==='root')){
   for(const node of rule.nodes)if(node.type==='decl')values[node.prop]=node.value;
  }
 });
 assert.ok(Object.keys(values).length,suffix);
 return values;
}

test('completion retains a square hit area, circular priority ring and separate pressed state',()=>{
 const base='.task-row[data-row-id]>.task-check';
 const target=declarations(shell,base),disc=declarations(shell,base+'::before');
 for(const dimension of ['width','height','min-width','min-height'])assert.equal(target[dimension],'var(--task-hit)');
 assert.equal(disc['border-radius'],'50%');
 assert.equal(disc['pointer-events'],'none');
 assert.equal(disc.border,'2px solid var(--task-check-ring)');
 for(const [priority,color] of ['muted','priority-low','priority-medium','priority-high'].entries()){
  const props={priority,taskTitle:'整理资料',onLongPress:()=>{}};
  const html=render(TaskCompletionButton,{...props,status:'pending'});
  assert.ok(html.includes('class="task-check p'+priority+'"'));
  assert.match(html,/aria-label="完成 整理资料" aria-pressed="false"><\/button>/);
  assert.ok(html.includes('aria-description="'+['','低优先级，','中优先级，','高优先级，'][priority]+'长按选择任务"'));
  assert.equal(declarations(shell,priority?base+'.p'+priority:base)['--task-check-ring'],'var(--'+color+')');
  assert.match(render(TaskCompletionButton,{...props,status:'completed'}),/aria-label="取消完成 整理资料" aria-pressed="true">✓<\/button>/);
 }
 const pressed=base+'[aria-pressed=true]';
 assert.equal(declarations(shell,pressed)['--task-check-ring'],'var(--accent)');
 assert.equal(declarations(shell,pressed).color,'var(--accent-contrast)');
 assert.equal(declarations(shell,pressed+'::before').background,'var(--accent)');
 assert.equal(declarations(shell,pressed,'(forced-colors:active)').color,'HighlightText');
 assert.equal(declarations(shell,pressed+'::before','(forced-colors:active)').background,'Highlight');
 assert.match(render(TaskCompletionButton,{priority:1,status:'skipped',taskTitle:'跳过',disabled:true}),/disabled="" .*aria-pressed="false">–/);
 const phone=declarations(sheet('features/mobile/v3/phone.css'),'.phone-task[data-done=true] .phone-check span');
 assert.equal(phone.background,'var(--accent)');
 assert.equal(phone.color,'var(--accent-contrast)');
});

test('completion feedback uses 120–200 ms tokens and honors reduced motion and coarse pointers',()=>{
 const tokens=sheet('design-system/tokens.css');
 const base=declarations(tokens,':root'),reduced=declarations(tokens,':root','(prefers-reduced-motion:reduce)');
 const transition=declarations(shell,'.task-row[data-row-id]>.task-check::before').transition;
 for(const token of ['--motion-fast','--motion-selection']){
  assert.ok(transition.includes('var('+token+')'));
  assert.match(base[token],/^\d+ms$/);
  const ms=Number.parseFloat(base[token]);
  assert.ok(ms>=120&&ms<=200);
  assert.equal(reduced[token],'0ms');
 }
 assert.equal(declarations(shell,'.task-content[data-workspace-module=tasks]','(max-width:860px),(any-pointer:coarse)')['--task-hit'],'var(--control-touch-height)');
 assert.equal(declarations(tokens,':root')['--control-touch-height'],'44px');
});

const list={id:'L',name:'工作项目',icon:'emoji:📚'};
const task={id:'T',listId:list.id,title:'索引验证',priority:2,status:'pending',tags:['tag'],points:5,duration:60};
const source={startLabel:'昨天',startExact:'2026-12-15',startLate:true,deadlineLabel:'今天 15:00',deadlineExact:'2026-12-16 15:00',deadlineOverdue:true,
 checklist:{done:1,total:3},openDate:()=>{},recurring:true,executionHoldLabel:'等待回复'};
const row=props=>render(TaskRow,{task,source,lists:[list],tags:[{id:'tag',name:'开发'}],studioSelection:true,manual:true,today:'2026-12-16',
 fields:['list','date','deadline','points','tags','progress','duration'],...props});

test('desktop subtitle and badges retain every field, exact date labels and tab order',()=>{
 const html=row({blockedTask:true,conflict:true,pinned:true,advancedColumns:[{id:'A',name:'来源',value:'合成'}]});
 const [title,rest]=html.split('<div class="task-row-meta" data-row-layout="desktop">');
 const [subtitle,tail]=rest.split('<div class="task-row-badges">');
 const [badges,action]=tail.split('<button class="icon-button task-more"');
 assert.match(title,/class="drag-handle".*class="task-check p2".*class="task-body".*已置顶.*索引验证/);
 assert.doesNotMatch(title,/检查项|改期|逾期/);
 for(const text of ['task-list-dot','--list-color:'+sidebarColor(list),'📚','工作项目','改期：2026-12-15','改期 索引验证','昨天','重复任务','1/3 检查项','来源：合成','检查清单进度 33%','+5 分','#开发'])assert.ok(subtitle.includes(text),text);
 for(const text of ['逾期','截止：2026-12-16 15:00','截止 今天 15:00','等待回复','等待','冲突','60 分钟'])assert.ok(badges.includes(text),text);
 assert.match(action,/任务操作 索引验证/);
 assert.doesNotMatch(html,/子任务/);
 assert.equal(html.match(/1\/3 检查项/g).length,1);
});

test('hidden fields stay hidden while checklist, manual progress and selection remain independent',()=>{
 const hidden=row({fields:[],picking:true,checked:true,manual:false});
 assert.match(hidden,/class="multi-toggle" aria-label="选择 索引验证" aria-pressed="true"/);
 assert.match(hidden,/1\/3 检查项/);
 assert.doesNotMatch(hidden,/task-check|task-list-identity|task-date|task-progress-value|截止|分钟|逾期|任务积分|#开发/);
 const manual=row({task:{...task,manualProgress:65}});
 assert.match(manual,/1\/3 检查项.*手动进度 65%/);
 const compact=row({compactLayout:true});
 assert.doesNotMatch(compact,/task-row-badges|task-list-dot|data-row-layout="desktop"/);
 assert.match(compact,/1\/3 检查项<\/small><\/button>/);
});

test('checklist progress distinguishes zero, unknown totals, and independent child tasks',()=>{
 assert.equal(render(TaskChecklistSummary,{summary:{done:0,total:0}}),'');
 assert.equal(render(TaskChecklistSummary,{summary:{done:0,total:1}}),'<small>0/1 检查项</small>');
 assert.equal(render(TaskChecklistSummary,{items:[{done:true},{done:false}]}),'<small>1/2 检查项</small>');
 const unknown=render(TaskChecklistSummary,{summary:null,items:[{done:true}]});
 assert.match(unknown,/检查项待读取/);
 assert.doesNotMatch(unknown,/子任务|\d+\/\d+/);
 assert.match(render(TaskChecklistSummary,{phone:true,summary:{done:1,total:3}}),/1\/3 检查项/);
});

const today={kind:'browse',view:'today',day:'2026-12-16',timeZone:'Asia/Tokyo',listId:null,priority:null,tagId:null,text:''};
const fact=(start,durationMinutes,status='pending')=>({listId:'L',status,start,durationMinutes,occurrence:null});
const date=date=>({kind:'date',date});
const facts=[
 fact(date('2026-12-15'),20),fact({kind:'floating',dateTime:'2026-12-16T23:59'},30),
 fact({kind:'instant',timestamp:'2026-12-15T15:00:00.000Z'},60),
 fact({kind:'instant',timestamp:'2026-12-15T14:59:00.000Z'},15),
 fact(date('2026-12-17'),120),{...fact(null,90),deadline:date('2026-12-14')},
 fact(date('2026-12-16'),120,'completed'),fact(date('2026-12-15'),90,'deleted')
];
const overview=(rows,partial=false)=>render(TodayOverview,{count:sidebarCounts(rows,today,partial)});

test('Today uses the sidebar population and local scheduled day, including overdue, excluding deadlines alone',()=>{
 const count=sidebarCounts(facts,today,false);
 assert.deepEqual(['all','L','today','todayMinutes','overdue'].map(count),['6','6','4','125','2']);
 const html=overview(facts);
 assert.match(html,/待办<\/dt><dd>4<\/dd>.*预计时长<\/dt><dd>125 <span>分钟<\/span>.*逾期<\/dt><dd>2<\/dd>/);
 assert.doesNotMatch(html,/完成|progress|%|svg/);
 assert.equal(overview([]).match(/<dd>0/g).length,3);
});

test('Today shows lower bounds for all positive aggregates and omits unconfirmed zeroes',()=>{
 assert.deepEqual(overview(facts,true).match(/≥\d+/g),['≥4','≥125','≥2']);
 const one=overview([facts[1]],true);
 assert.match(one,/≥1.*≥30/);
 assert.doesNotMatch(one,/逾期|≥0/);
 assert.equal(overview(facts.slice(4),true),'');
 assert.equal(overview([],true),'');
 for(const invalid of [undefined,null,0,-1,1.5]){
  const incomplete=overview([facts[1],fact(date(today.day),invalid)]);
  assert.doesNotMatch(incomplete,/预计时长|NaN/);
  assert.match(incomplete,/待办<\/dt><dd>2/);
 }
});

test('quick capture keeps the real input, keyboard hint, preview reference and retry button',()=>{
 const capture=props=>render(TaskCaptureBar,{draft:'',onDraft:()=>{},...props});
 assert.match(capture({hint:true,disabled:true}),/aria-label="新任务名称".*<kbd title="按 Enter 创建并继续添加">Enter<\/kbd>/);
 const retry=capture({draft:'明天 09:00 开会',inputDisabled:true,describedBy:'v3-capture-preview',submitLabel:'重试创建'});
 assert.match(retry,/disabled="".*aria-describedby="v3-capture-preview".*明天 09:00 开会.*>重试创建<\/button>/);
 assert.doesNotMatch(retry,/<kbd/);
});
