import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkflowRules} from '../src/components/WorkflowRules.jsx';
import {previewRules} from '../src/core/workflow-rules.ts';
import {emptyWorkflow,validateWorkflowState,validateWorkflowChange,workflowAccumulator,workflowCommand,workflowCanUndo,workflowLogChanges} from '../src/core/v3/workflow.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),day='2026-12-05';
const list={id:id(1),revision:'7'};
const task={id:id(2),title:'合成任务',listId:list.id,tagIds:[],dependsOn:[],revision:'2',priority:0,start:null,deadline:null,durationMinutes:30,status:'pending',occurrence:null};
const rule=(n,condition,action,extra={})=>({id:id(n),name:'规则'+n,list:'all',condition,action,enabled:true,trigger:'manual',...extra});
const preview=(rules,tasks=[task],catalog=list)=>{
 const a=workflowAccumulator(rules,day,'UTC');
 a.list(catalog);
 for(const t of tasks)a.task(t);
 return a.result('5');
};
const change={kind:'stage',id:task.id,title:task.title,baseRevision:'2',listRevision:'7',before:'todo',after:'doing'};

test('V3 workflow stage and priority previews agree with the original rules across 640 single-rule combinations',()=>{
 let cases=0;
 for(const stage of ['todo','doing'])for(const bound of [false,true]){
  const row={...task,priority:3,...(stage==='doing'?{stage}:{}),...(bound?{customStage:{listId:list.id,id:'custom:'+id(10)}}:{})};
  // V3 stores todo by omitting stage. The original engine expects an explicit value.
  const data={lists:[list],tasks:[{...row,stage,tags:[],repeat:'none',date:''}],calendarEvents:[]};
  for(const condition of ['any','todo','doing','high','unscheduled'])for(const extra of [null,'todo','doing','high']){
   for(const match of ['all','any'])for(const action of ['todo','doing','high','low']){
    const rules=[rule(4,condition,action,{match,...(extra?{extra}:{})})],issues=[];
    const expected=previewRules(data,rules,day,null,issues),actual=preview(rules,[row]);
    const context=JSON.stringify({stage,bound,condition,extra,match,action});
    assert.equal(actual.blocked,null,context);
    assert.deepEqual(actual.rows,expected,context);
    assert.deepEqual(actual.issues.map(i=>i.taskId),issues.map(i=>i.taskId),context);
    cases++;
   }
  }
 }
 assert.equal(cases,640);
});

test('V3 workflow matches the original stage, including extra conditions and first claim even on a no-op',()=>{
 const running={...task,id:id(3),stage:'doing',priority:3};
 const rules=[rule(4,'todo','doing',{extra:'unscheduled'}),rule(5,'today','todo',{extra:'doing',match:'any'})];
 const result=preview(rules,[task,running,{...task,id:id(7),status:'completed'},{...task,id:id(8),occurrence:{}}]);
 assert.equal(result.blocked,null);
 assert.deepEqual(result.rows.map(r=>[r.id,r.patch,r.rules]),[[task.id,{stage:'doing'},['规则4']],[running.id,{stage:'todo'},['规则5']]]);
 assert.deepEqual(result.changes,[change,{...change,id:running.id,before:'doing',after:'todo'}]);
 assert.deepEqual(result.issues,[]);
 const first=preview([rule(4,'any','todo'),rule(5,'any','doing')]);
 assert.equal(first.matched,0);
 assert.match(first.issues[0].reason,/规则4.*冲突/);
 assert.equal(preview([rule(4,'any','doing'),rule(5,'any','doing')]).changes.length,1);
 assert.equal(preview([rule(4,'any','doing',{enabled:false})]).matched,0);
});

test('V3 workflow keeps custom bindings and skips lists whose default replaces the built-in todo option',()=>{
 const customStage={listId:list.id,id:'custom:'+id(10)};
 const rules=[rule(4,'doing','todo'),rule(5,'doing','high')];
 const custom=preview(rules,[{...task,stage:'doing',customStage}]);
 assert.deepEqual(custom.rows[0].patch,{priority:3});
 assert.match(custom.issues[0].reason,/自定义状态/);
 for(const stage of ['todo','doing']){
  const t=stage==='doing'?{...task,stage}:task;
  const result=preview([rule(4,stage,stage==='todo'?'doing':'todo')],[t],{...list,statusConfig:{defaultId:customStage.id}});
  assert.equal(result.matched,0);
  assert.match(result.issues[0].reason,/自定义默认状态/);
 }
 assert.deepEqual(preview([rule(4,'todo','doing')],[{...task,plan:{locked:true}}]).changes,[change]);
});

test('V3 workflow rejects same-task stage plus patch in either order, allowing unchanged fields',()=>{
 for(const other of ['high','today']){
  const rules=[rule(4,'todo','doing'),rule(5,'any',other)];
  for(const order of [rules,[...rules].reverse()]){
   const result=preview(order);
   assert.match(result.blocked,/同一任务.*状态/);
   assert.equal(result.issues[0].taskId,task.id);
   assert.equal(result.rows[0].patch.stage,'doing');
  }
 }
 assert.deepEqual(preview([rule(4,'todo','doing'),rule(5,'todo','high')],[{...task,priority:3}]).changes,[change]);
 assert.deepEqual(preview([rule(4,'any','todo'),rule(5,'todo','high')]).rows[0].patch,{priority:3});
});

test('V3 workflow stage commands and logs round-trip only the two reversible built-in stages',()=>{
 const command={type:'task.stage',id:task.id,baseRevision:'2',listRevision:'7',value:'doing'};
 assert.deepEqual(workflowCommand([change]),command);
 assert.deepEqual(workflowCommand([change],true),{...command,baseRevision:'3',value:'todo'});
 assert.deepEqual(workflowLogChanges([change]),[{id:task.id,title:task.title,before:{stage:'todo'},after:{stage:'doing'}}]);
 const after={...task,stage:'doing',revision:'3'};
 assert.equal(workflowCanUndo(change,after),true);
 for(const patch of [{revision:'4'},{stage:undefined},{customStage:{listId:list.id,id:'custom:'+id(10)}},{status:'completed'}]){
  assert.equal(workflowCanUndo(change,{...after,...patch}),false);
 }
 for(const patch of [{before:'done'},{before:'doing'},{after:'custom:'+id(10)},{listRevision:'0'},{listRevision:undefined},{extra:true}]){
  assert.throws(()=>validateWorkflowChange({...change,...patch}));
 }
 assert.throws(()=>workflowCommand([change,change]),/duplicate/);
});

test('V3 workflow reads the original config and rejects unsupported modes and corrupt stage settings',()=>{
 const old={rules:[{id:id(4),name:'旧规则',list:'all',condition:'any',action:'today',enabled:true}],auto:false,lastRun:'',snapshot:'none',snapshotAt:'21:00'};
 assert.doesNotThrow(()=>validateWorkflowState(old));
 const current={...old,rules:[rule(4,'todo','doing',{trigger:'time',at:'09:00'}),rule(5,'doing','todo',{trigger:'daily'})]};
 assert.doesNotThrow(()=>validateWorkflowState(current));
 for(const patch of [{auto:true},{lastRun:day},{receipts:{}},{snapshot:'day'},{rules:[rule(4,'done','doing')]},{rules:[rule(4,'todo','done')]},{rules:[rule(4,'todo','doing',{trigger:'changed'})]}]){
  assert.throws(()=>validateWorkflowState({...current,...patch}));
 }
});

test('V3 workflow renders stage names and describes manual execution without enabling automatic settings',()=>{
 const state={...emptyWorkflow(),rules:[rule(4,'todo','doing',{trigger:'time',at:'09:00'})]};
 const html=renderToStaticMarkup(createElement(WorkflowRules,{state,data:{lists:[],tags:[]},today:day,page:true,localOnly:false,
  v3:{version:'1',logs:[{id:'run',at:day+'T09:00:00Z',state:'confirmed',canUndo:true,changes:workflowLogChanges([change])}]}}));
 assert.match(html,/定时规则（手动）.*待处理.*进行中/);
 assert.match(html,/任务状态.*待处理.*进行中/);
 assert.match(html,/仅手动执行/);
 assert.match(html,/自定义状态.*跳过/);
 assert.match(html,/同一任务.*状态.*分开/);
 assert.doesNotMatch(html,/自动回顾周期|每天首次打开本地访客工作区时自动执行/);
});
