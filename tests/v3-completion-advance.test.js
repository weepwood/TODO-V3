import test from 'node:test';
import assert from 'node:assert/strict';
import {completionPreview,completionDayFor,advanceCommand} from '../src/features/tasks/v3/completion-advance.ts';
import {defaultRecurrenceOptions} from '../src/core/v3/recurrence.ts';

const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const series={id:id(1),revision:'3',frequency:'completion',interval:3,startsOn:'2028-02-24',endsOn:'2028-03-04',
 options:{...defaultRecurrenceOptions('Asia/Shanghai'),reset:'04:00'},archived:false};
const task={id:id(2),revision:'5',status:'pending',occurrence:{mode:'completion',seriesId:series.id}};
const current={task,series};

test('手机和桌面按重复规则的时区与日界线核对完成日期',()=>{
 assert.equal(completionDayFor(series,new Date('2028-02-29T19:59:59Z')),'2028-02-29');
 assert.equal(completionDayFor(series,new Date('2028-02-29T20:00:00Z')),'2028-03-01');
 assert.equal(completionPreview(series,'2028-02-26'),'2028-02-29');
 assert.equal(completionPreview(series,'2028-03-01'),'2028-03-04');
 assert.equal(completionPreview(series,'2028-03-02'),null);
 assert.equal(completionPreview({...series,archived:true},'2028-02-26'),null);
});

test('完成后重复只在有下次任务时分配标识，保留任务与规则的版本',()=>{
 let created=0;
 const nextId=()=>{created++;return id(3)};
 assert.deepEqual(advanceCommand(current,'2028-03-01',nextId),{type:'series.advance',id:id(2),baseRevision:'5',
  seriesRevision:'3',completedOn:'2028-03-01',nextId:id(3)});
 assert.equal(advanceCommand(current,'2028-03-02',nextId).nextId,null);
 const archived={...series,archived:true};
 assert.equal(advanceCommand({task,series:archived},'2028-03-01',nextId).nextId,null);
 assert.throws(()=>advanceCommand({task,series:archived},'2028-02-30',nextId),/invalid completion rule/);
 for(const patch of [{series:null},{series:{...series,id:id(6)}},{series:{...series,frequency:'daily'}},
  {task:{...task,status:'completed'}},{task:{...task,occurrence:null}}]){
  assert.throws(()=>advanceCommand({...current,...patch},'2028-03-01',nextId),/completion-occurrence-required/);
 }
 assert.equal(created,1);
});
