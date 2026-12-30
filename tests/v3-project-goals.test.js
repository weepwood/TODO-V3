import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProjectGoalExport,validateProjectGoalExport,validateProjectGoalHistory} from '../src/core/v3/project-goals.ts';
import {classifyBackupRecord,validateBackupRecord} from '../src/core/v3/backup-registry.ts';

const id=n=>'31000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2026-12-09T10:30:00.000Z';
const month={id:id(1),period:'2026-12',title:'月度目标',listIds:[id(2)],taskIds:[id(3)],completed:4,focusMinutes:120};
const year={...month,id:id(4),period:'2026',title:'年度目标'};
const created={at,action:'create',goal:month};
const changed={...month,title:'新名称',completed:7};
const versions=[created,{at,action:'update',goal:changed},{at,action:'delete',goal:changed}];

test('项目目标 JSON 按全周期导出，保留已删除目标和同一时刻的多个版本',()=>{
 const goals=structuredClone([year]),history=structuredClone(versions);
 const file=buildProjectGoalExport(goals,history,at);
 goals[0].taskIds.length=0;history[0].goal.title='下一稿';
 const parsed=JSON.parse(JSON.stringify(file));
 validateProjectGoalExport(parsed);
 assert.deepEqual(parsed,{format:'todo-v3-project-goals',version:1,exportedAt:at,goals:[year],history:versions});
 assert.deepEqual(buildProjectGoalExport([month,year],[],at).goals,[month,year]);
 assert.deepEqual(buildProjectGoalExport([],[],at).history,[]);
});

test('项目目标导出拒绝错误标识、时间、额外字段、重复目标及损坏历史',()=>{
 const file=buildProjectGoalExport([month,year],versions,at);
 for(const invalid of [null,[],{...file,format:'todo-goals'},{...file,version:'1'},{...file,version:2},
  {...file,exportedAt:'2026-02-30T00:00:00.000Z'},{...file,other:[]},{...file,goals:[month,month]},
  {...file,goals:[{...month,period:'2026-13'}]},{...file,history:null},{...file,history:[month]}]){
  assert.throws(()=>validateProjectGoalExport(invalid));
 }
 assert.throws(()=>buildProjectGoalExport([month,month],[],at),/重复目标/);
 assert.throws(()=>buildProjectGoalExport([],[],at.slice(0,10)),/导出格式/);
 assert.throws(()=>buildProjectGoalExport([],[{...created,action:'restore'}],at),/历史/);
});

test('项目目标历史严格校验每个快照，仅放行两个登记的备份键',()=>{
 const key='project-goals:history',source={workspaceId:id(5),deviceId:id(6),generation:'1'};
 const verify=(key,payload)=>validateBackupRecord('goals',{kind:'goals',key,payload},source);
 assert.equal(classifyBackupRecord(key),'goals');
 assert.throws(()=>classifyBackupRecord(key+':extra'),/unregistered/);
 verify('project-goals',[month,year]);verify(key,versions);verify(key,Array(100).fill(created));
 assert.throws(()=>verify('project-goals',versions));
 for(const bad of [null,{},[month],[null],Array(101).fill(created),[{...created,other:1}],
  [{...created,action:['create']}],[{...created,at:'yesterday'}],[{at,action:'delete'}],
  [created,{...created,goal:{...month,taskIds:[id(2)]}}],[{...created,goal:{...month,focusMinutes:-1}}]]){
  assert.throws(()=>validateProjectGoalHistory(bad));
  assert.throws(()=>verify(key,bad));
 }
});
