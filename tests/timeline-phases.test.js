import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {timelineWindow,timelineProjection,normalizeTimelinePreferences} from '../src/core/project-timeline.js';
import {projectPhases,groupTimelineRows,milestoneProjection,milestoneSummary,normalizeMilestones,setMilestone,removeMilestone,MAX_MILESTONES} from '../src/core/timeline-phases.js';
const today='2028-02-25',task=(id,date,p={})=>({...newTask(id,'work',date,id),...p});
test('阶段按清单与分组ID聚合，完成率不等于进度均值，统计窗口外及未安排',()=>{
 const s=initialState();s.lists.find(l=>l.id==='work').sections=[{id:'design',name:'设计'},{id:'dev',name:'开发'}];
 s.tasks=[task('a',today,{sectionId:'dev',manualProgress:50}),task('b','2028-03-15',{sectionId:'dev',status:'completed'}),task('c','',{sectionId:'dev'}),task('d','2028-02-26',{sectionId:'design'}),task('e',today,{sectionId:'dev',status:'skipped'}),task('f',today,{sectionId:'dev',deletedAt:'2028-02-25T00:00:00Z'}),task('g',today,{listId:'personal',sectionId:'dev'})];
 const phases=projectPhases(s.tasks,s.lists,{scope:'work',periods:true});
 assert.deepEqual(phases.map(p=>p.label),['工作 · 设计','工作 · 开发']);
 const p=phases[1];assert.deepEqual([p.total,p.completed,p.completion,p.known,p.recordedProgress,p.unscheduled,p.start,p.end],[3,1,33,2,75,1,today,'2028-03-15']);
 const rows=timelineProjection(s.tasks,timelineWindow(today,7),{listId:'work'}).rows;
 assert.deepEqual(groupTimelineRows(rows,phases,s.lists).map(r=>r.task.id),['d','a']);
 assert.equal(projectPhases(s.tasks,s.lists,{scope:'work',progress:false})[1].recordedProgress,null);
});
test('里程碑日期独立于计划周期，未安排及范围外任务仍可出现，状态与过滤准确',()=>{
 const tasks=[task('a','2028-04-01'),task('b',''),task('c',today,{status:'completed'}),task('d',today,{deletedAt:'2028-02-25T00:00:00Z'}),task('e',today,{status:'skipped'}),task('f',today,{listId:'personal'})];
 const marks=tasks.map(t=>({taskId:t.id,date:'2028-02-26'}));
 const w=timelineWindow(today,7),p=milestoneProjection(marks,tasks,w,{scope:'work',today:'2028-02-27'});
 assert.deepEqual(p.map(m=>[m.taskId,m.offset,m.state]),[['a',1,'overdue'],['b',1,'overdue']]);
 assert.equal(milestoneProjection(marks,tasks,w,{scope:'work',today:'2028-02-26',completed:true})[2].state,'completed');
 assert.equal(tasks[0].date,'2028-04-01');assert.equal(tasks[1].date,'');
});
test('本机标记校验去重、容量、修改和移除不写任务',()=>{
 const rows=normalizeMilestones([{taskId:'a',date:today},{taskId:'a',date:'2028-02-26'},{taskId:'bad',date:'2027-02-29'}]);
 assert.deepEqual(rows,[{taskId:'a',date:today}]);assert.equal(setMilestone(rows,'a',today),rows);
 assert.deepEqual(setMilestone(rows,'a','2028-02-29'),[{taskId:'a',date:'2028-02-29'}]);
 assert.deepEqual(removeMilestone(rows,'a'),[]);
 const full=Array.from({length:MAX_MILESTONES},(_,i)=>({taskId:String(i),date:today}));assert.equal(setMilestone(full,'new',today),full);
 assert.deepEqual(normalizeTimelinePreferences({milestones:rows,showMilestones:false}).milestones,rows);
});

test('里程碑汇总不受甘特日期范围影响，当前标记与完成日分开，缺失不猜测',()=>{
 const tasks=[task('a','',{status:'completed',completedDay:'2028-02-25'}),task('b','',{status:'completed',completedDay:'2028-02-27'}),task('c','',{status:'completed'}),task('d',''),task('e',''),task('f','',{listId:'personal'}),task('g','')];
 const marks=tasks.map(t=>({taskId:t.id,date:t.id==='e'?'2028-02-27':t.id==='g'?'2028-03-01':'2028-02-26'})).concat({taskId:'missing',date:today});
 const r=milestoneSummary(marks,tasks,{scope:'work',today:'2028-02-27'});
 assert.deepEqual(r.counts,{onTime:1,late:1,completedUnknown:1,overdue:1,today:1,upcoming:1});assert.equal(r.total,6);assert.equal(r.unavailable,1);
});
