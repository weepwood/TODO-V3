import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {analyzeCPM,cpmEdgeKey,MAX_CPM_TASKS,simulateCPMDelay} from '../src/core/timeline-cpm.js';
const t=(id,days,dependsOn=[],patch={})=>({...newTask(id,'work','2028-02-25',id),dependsOn,...(days?{taskPeriod:{start:'2028-02-25',end:'2028-02-'+String(24+days)}}:{}),...patch});
test('分支汇合、正反向时间、总时差和代表路径',()=>{
 const tasks=[t('a',2),t('b',5,['a']),t('c',2,['a']),t('d',3,['b','c']),t('e',1,['d'])];
 const before=JSON.stringify(tasks),r=analyzeCPM(tasks,{scope:'work',periods:true});
 assert.equal(r.state,'ready');assert.equal(r.duration,11);
 assert.deepEqual(r.path,['a','b','d','e']);
 assert.deepEqual([...r.criticalIds],['a','b','d','e']);
 assert.deepEqual(r.nodes.map(n=>[n.task.id,n.es,n.ef,n.ls,n.lf,n.float]),[['a',0,2,0,2,0],['b',2,7,2,7,0],['c',2,4,5,7,3],['d',7,10,7,10,0],['e',10,11,10,11,0]]);
 assert.equal(r.criticalEdges.has(cpmEdgeKey('c','d')),false);assert.equal(JSON.stringify(tasks),before);
});
test('并列关键路径、独立任务和跨页分析不遗漏',()=>{
 const tasks=[t('a',2),t('b',2),t('c',1,['a','b']),t('independent',1)];
 const r=analyzeCPM(tasks,{scope:'work',periods:true});assert.equal(r.duration,3);
 assert.deepEqual([...r.criticalIds],['a','b','c']);assert.equal(r.criticalEdges.size,2);
 assert.equal(r.nodes.find(n=>n.task.id==='independent').float,2);
});
test('缺周期、外部前置、跳过、循环均不产生伪工期，完成及删除遵循原语义',()=>{
 const tasks=[t('a',0,['b','c','d','missing','deleted','done']),t('b',1,['a']),t('c',1,[],{listId:'personal'}),t('d',1,[],{status:'skipped'}),t('deleted',1,[],{deletedAt:'2028-02-25T00:00:00Z'}),t('done',1,[],{status:'completed'})];
 const r=analyzeCPM(tasks,{scope:'work',periods:true});assert.equal(r.state,'incomplete');assert.equal(r.duration,null);assert.equal(r.criticalIds.size,0);
 assert.deepEqual(r.issues.map(i=>i.type),['duration','external','skipped','cycle']);assert.equal(r.ignored,2);
 assert.equal(analyzeCPM([t('self',1,['self'])],{scope:'work',periods:true}).state,'incomplete');
});
test('单日必须显式假设，无安排仍拒绝，清单范围、空态和容量',()=>{
 const tasks=[t('a',3),t('b',0,['a']),t('other',1,[],{listId:'personal'})];
 assert.equal(analyzeCPM(tasks,{scope:'work',periods:false}).state,'incomplete');
 const r=analyzeCPM(tasks,{scope:'work',periods:false,assumeOneDay:true});assert.equal(r.duration,2);assert.equal(r.assumed,2);
 assert.equal(analyzeCPM(tasks,{scope:'work',periods:true,assumeOneDay:true}).duration,4);
 assert.equal(analyzeCPM([t('a',0,[],{date:''})],{scope:'work',assumeOneDay:true}).state,'incomplete');
 assert.equal(analyzeCPM(tasks).state,'scope');assert.equal(analyzeCPM(tasks,{scope:'empty'}).state,'empty');
 assert.equal(analyzeCPM(Array.from({length:MAX_CPM_TASKS+1},(_,i)=>t(String(i),1)),{scope:'work'}).state,'limit');
});

test('延期模拟按分支汇合计算，时差吸收延期，不改写原始图',()=>{
 const tasks=[t('a',2),t('b',5,['a']),t('c',2,['a']),t('d',3,['b','c']),t('e',1,['d']),t('other',1)];
 const r=analyzeCPM(tasks,{scope:'work',periods:true}),before=JSON.stringify(r.nodes);
 const within=simulateCPMDelay(r,'c',3);assert.equal(within.duration,11);assert.deepEqual(within.affected.map(x=>[x.id,x.endDelay]),[['c',3]]);
 const beyond=simulateCPMDelay(r,'c',5);assert.equal(beyond.duration,13);assert.equal(beyond.projectDelay,2);
 assert.deepEqual(beyond.affected.map(x=>[x.id,x.startDelay,x.endDelay]),[['c',0,5],['d',2,2],['e',2,2]]);
 assert.equal(simulateCPMDelay(r,'a',3).projectDelay,3);assert.equal(simulateCPMDelay(r,'missing',1),null);assert.equal(simulateCPMDelay(r,'a',0),null);
 assert.equal(simulateCPMDelay(analyzeCPM(tasks),'a',3),null);assert.equal(JSON.stringify(r.nodes),before);
});
