import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {TaskEditor} from '../src/features/tasks/v3/TaskEditor.tsx';
import {TaskSaveStatus} from '../src/features/tasks/v3/TaskDetailProperties.tsx';
import {TaskChecklistSummary} from '../src/features/tasks/TaskRowParts.jsx';

const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const list={id:'L',name:'工作项目',revision:'1'};
const task={id:'T',listId:list.id,title:'索引验证',notes:'合成备注',priority:2,status:'pending',
 tagIds:['A'],points:5,durationMinutes:60,revision:'1',dependsOn:[],manualProgress:74,
 createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-16T00:00:00Z',
 start:{kind:'date',date:'2026-12-16'},deadline:{kind:'floating',dateTime:'2026-12-17T14:00'}};
const detail={task,list,viewVersion:'1',assignedTags:[{id:'A',name:'开发'}],blockers:[],
 checklist:[{id:'S',text:'验证索引',revision:'1',done:true}],checklistSummary:{done:1,total:3},checklistOrderReady:true};
const editor=(data={},props={})=>render(TaskEditor,{
 app:{},studio:true,detail:{...detail,...data},lists:[list],preferences:{getItem:()=>null},
 syncSummary:'工作区待同步 2 项',onOpenFocus:()=>{},onFilterTag:()=>{},...props,
});
const sections=html=>[...html.matchAll(/data-detail-section="(.*?)"/g)].map(m=>m[1]);
const once=(html,part)=>assert.equal(html.split(part).length,2,part);
const plain=html=>html.replace(/<[^>]*>/g,'');
const home=['properties','notes','checklist','children','focus'];

test('Studio panel and drawer keep one labelled editor per value in keyboard order',()=>{
 for(const compact of [false,true]){
  const html=editor({blockers:['B']},{compact});
  assert.deepEqual(sections(html),home);
  const header=html.slice(0,html.indexOf('class="detail-content"'));
  once(header,'role="status"');
  assert.match(plain(header),/已保存到本机工作区待同步 2 项/);
  assert.doesNotMatch(html,/已同步|同步完成/);
  let previous=-1;
  for(const name of ['详情操作','关闭详情','任务设置：工作项目','完成任务','任务标题','任务快捷属性',
   '计划日期','优先级','时间设置','截止日期','提醒','编辑标签','备注','检查项 验证索引','新检查项','新建子任务','任务专注']){
   const part='aria-label="'+name+'"';
   once(html,part);
   const index=html.indexOf(part);
   assert.ok(index>previous,name);
   previous=index;
  }
  const properties=html.slice(html.indexOf('data-detail-section="properties"'),html.indexOf('data-detail-section="notes"'));
  assert.deepEqual([...properties.matchAll(/class="property-label"[^>]*>([^<]+)/g)].map(m=>m[1]),
   ['计划日期','优先级','安排','截止期限','提醒','标签']);
  assert.equal(properties.match(/class="property-value" aria-labelledby=/g)?.length,6);
  assert.match(plain(properties),/2026-12-17 14:00/);
  assert.match(properties,/查看标签 开发 的待办/);
  assert.match(html,/1 项前置任务未完成/);
  assert.match(html,/aria-label="粗体"/);
  assert.match(html,/aria-label="展开编辑"/);
  assert.match(html,/class="v3-inspector-card v3-document-footer".*?>附件<small aria-hidden="true">自定义属性<\/small>/);
  assert.equal(html.includes('aria-label="详情快捷操作"'),compact);
 }
});

test('checklist uses the exact detail aggregate even on a one-item page with manual progress',()=>{
 for(const summary of [{done:1,total:3},{done:0,total:125},{done:125,total:125},{done:5000,total:10000}]){
  const html=editor({checklistSummary:summary,previousChecklist:'earlier',nextChecklist:'more'});
  const card=html.slice(html.indexOf('data-detail-section="checklist"'),html.indexOf('data-detail-section="children"'));
  const label=plain(render(TaskChecklistSummary,{summary}));
  assert.ok(plain(card).includes(label));
  once(card,'aria-label="检查项进度"');
  assert.ok(card.includes('aria-valuetext="'+label+'" value="'+summary.done+'" max="'+summary.total+'"'));
  assert.match(card,/下一页检查项/);
  assert.match(card,/回到首项/);
  assert.doesNotMatch(card,/74%|子任务|专注预算/);
 }
});

test('empty, over-budget and completed checklists never infer a count or force 100%',()=>{
 for(const studio of [true,false]){
  const empty=editor({checklist:[],checklistSummary:{total:0,done:0}},{studio});
  assert.doesNotMatch(empty,/0\/0|检查项待读取|检查项进度/);
  assert.match(empty,/aria-label="新检查项"/);
  const unknown=editor({checklistSummary:null,checklistOrderReady:false},{studio});
  assert.match(unknown,/检查项待读取/);
  assert.doesNotMatch(unknown,/1\/1 检查项|检查项进度/);
  const completed=editor({task:{...task,status:'completed',completedAt:'2026-12-17T02:00:00Z'}},{studio});
  assert.match(completed,/aria-label="取消完成任务"/);
  assert.match(completed,/aria-valuetext="1\/3 检查项" value="1" max="3"/);
  assert.match(completed,/只读详情/);
  assert.doesNotMatch(completed,/已保存到本机|前往专注|aria-label="编辑标签"/);
 }
});

test('sortable profile retains the eight original keys, distinct manual progress, and saved fold state',()=>{
 const html=editor({},{studio:false,compact:true});
 assert.deepEqual(sections(html),['notes','checklist','plan','organization','children','relations','resources','activity']);
 assert.equal(html.match(/class="detail-group detail-section-card"/g)?.length,8);
 assert.equal(html.match(/aria-keyshortcuts="ArrowUp ArrowDown"/g)?.length,8);
 assert.match(html,/aria-label="展开时间、提醒与计划"/);
 assert.match(html,/aria-label="折叠检查清单"/);
 assert.match(html,/aria-label="拖动 备注与标签"/);
 assert.match(html,/aria-label="任务详情分区"/);
 assert.match(html,/手动进度/);
 assert.match(html,/aria-label="索引验证 任务进度" max="100" value="74"/);
 assert.match(html,/aria-label="检查项进度" aria-valuetext="1\/3 检查项"/);
 assert.ok(html.indexOf('已保存到本机')<html.indexOf('aria-label="关闭详情"'));
 assert.ok(html.indexOf('自动保存：开')>html.indexOf('aria-label="任务标题"'));
});

test('stored order and collapsed cards keep their original IDs, controls and drafts',()=>{
 const preferences={getItem:key=>({
  'todo-detail-order-v1':'["checklist","notes","plan"]',
  'todo-detail-density-v1':'{"version":2,"notes":"title","plan":"full"}',
  'todo-v3-detail-save-mode':'manual',
 })[key]??null};
 const html=editor({},{studio:false,preferences});
 assert.deepEqual(sections(html).slice(0,3),['checklist','notes','plan']);
 assert.match(html,/自动保存：关/);
 assert.match(html,/aria-label="折叠时间、提醒与计划"/);
 const notes=html.slice(html.indexOf('data-detail-section="notes"'),html.indexOf('data-detail-section="plan"'));
 assert.match(notes,/aria-label="展开备注与标签"/);
 assert.match(notes,/class="detail-section-body" hidden="" inert="" aria-hidden="true"/);
 assert.match(notes,/合成备注<\/textarea>/);
});

test('focus, children and attachments remain distinct and expensive content is opt-in',()=>{
 const html=editor();
 const children=html.slice(html.indexOf('data-detail-section="children"'),html.indexOf('data-detail-section="focus"'));
 assert.match(children,/aria-label="独立子任务"/);
 assert.match(children,/class="inspector-child-toggle" aria-expanded="false"/);
 assert.doesNotMatch(children,/检查项进度/);
 assert.match(html,/专注与番茄/);
 assert.match(html,/前往专注/);
 assert.match(html,/<details class="v3-task-focus-details"><summary>专注投入<\/summary>/);
 assert.doesNotMatch(html,/任务专注预算进度|aria-label="高级任务属性"/);
 const trash=editor({task:{...task,status:'deleted',deletedAt:'2026-12-17T02:00:00Z'}});
 assert.match(trash,/已移入回收站/);
 assert.match(trash,/恢复任务/);
 assert.doesNotMatch(trash,/前往专注|aria-label="详情操作"/);
});

test('save messages preserve precedence, local-only wording and a single status region',()=>{
 const base={dirty:true,validDraft:true,validNotes:true,autoSave:true};
 for(const [change,message,warning=false] of [
  [{},'等待自动保存…'],[{autoSave:false},'有未保存的修改'],
  [{dirty:false,busy:true},'已保存到本机'],[{dirty:false,waiting:true},'正在保存…'],
  [{failed:true,busy:true},'正在保存…'],[{failed:true},'保存失败，草稿已保留',true],
  [{validDraft:false},'请检查标题或积分',true],[{validDraft:false,validNotes:false},'请检查任务备注',true],
  [{stale:true,failed:true,busy:true},'版本已变化',true],
 ]){
  const html=render(TaskSaveStatus,{state:{...base,...change}});
  once(html,'role="status"');
  assert.equal(plain(html),message);
  assert.equal(html.includes('data-warning="true"'),warning);
 }
 const conflict=render(TaskSaveStatus,{state:{...base,dirty:false},sync:'工作区待同步 2 项 · 有冲突'});
 assert.equal(plain(conflict),'已保存到本机工作区待同步 2 项 · 有冲突');
});

test('the inspector owns card tokens, touch size, keyboard and forced color fallbacks',()=>{
 const require=createRequire(import.meta.url);
 const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
 const sheet=postcss.parse(readFileSync(new URL('../src/features/tasks/v3/styles/inspector.css',import.meta.url),'utf8'));
 const find=(selector,media)=>{const properties={};
  sheet.walkRules(rule=>{
   if(!rule.selector.includes(selector)||(media?rule.parent.params!==media:rule.parent.type!=='root'))return;
   rule.walkDecls(d=>{properties[d.prop]=d.value});
  });
  return properties;
 };
 const card=find('.v3-inspector-card,.detail-section-card');
 assert.equal(card.background,'var(--card)');
 assert.equal(card.border,'1px solid var(--line)');
 assert.equal(card['border-radius'],'var(--radius-surface)');
 assert.equal(card['box-shadow'],'none');
 assert.equal(find('.v3-detail-quick,.property-grid)>.editable-property')['grid-template-columns'],'4.5em minmax(0,1fr)');
 const touch=find('button,.v3-step-check,summary','(max-width:860px),(any-pointer:coarse)');
 for(const prop of ['min-width','min-height'])assert.equal(touch[prop],'var(--control-touch-height)');
 assert.equal(find('.v3-checklist-progress','(forced-colors:active)').appearance,'auto');
 assert.equal(find(':focus-visible','(forced-colors:active)').outline,'2px solid Highlight');
 assert.equal(find('.task-check','(prefers-reduced-motion:reduce)').transition,'none');
});
