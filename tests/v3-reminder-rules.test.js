import test from 'node:test';
import assert from 'node:assert/strict';
import {reminderMinutes,ruleDescription,suggestedRule,reminderLabel} from '../src/features/tasks/v3/reminder-rules.ts';
import {reminderDraft,draftReminder,reminderPreview,writeReminder} from '../src/features/mobile/v3/phone-reminders.ts';

const now=new Date('2028-02-29T10:00:00Z');
const start={kind:'instant',timestamp:'2028-02-29T10:15:00.000Z'};
const deadline={...start,timestamp:'2028-02-29T12:00:00.000Z'};
const rule={kind:'relative',anchor:'deadline',beforeMinutes:15};
test('手机和桌面共用提醒提前量、说明与建议，临近开始时选择准时',()=>{
 for(const s of ['',' ','-1','15.5','15e0','10081','10 080','+15','Infinity'])assert.equal(reminderMinutes(s),null);
 for(const n of [0,37,10080])assert.equal(reminderMinutes(String(n)),n);
 const immediate=suggestedRule({start,deadline},now.getTime());
 assert.deepEqual(immediate,{kind:'relative',anchor:'start',beforeMinutes:0});
 assert.equal(ruleDescription(immediate),'开始时提醒');
 assert.equal(reminderLabel(rule),'截止时间前 15 分钟');
 assert.deepEqual(suggestedRule({start,deadline},Date.parse(start.timestamp)),rule);
 assert.equal(suggestedRule({start:{kind:'date',date:'2028-02-29'},deadline:null},now.getTime()),null);
 assert.equal(reminderDraft({start,deadline},undefined,now).minutes,'0');
});

test('固定提醒会检查日期和时刻，相对规则允许等待任务补充时刻',()=>{
 const date={kind:'date',date:'2028-02-29'},task={start:date,deadline:date};
 const draft=reminderDraft(task,undefined,new Date(2028,1,28,10));
 assert.deepEqual(draftReminder(draft,task).when,{kind:'floating',dateTime:'2028-02-29T09:00'});
 assert.equal(draftReminder({...draft,date:'2027-02-29'},task).when,null);
 assert.equal(draftReminder({...draft,time:'24:00'},task).when,null);
 assert.deepEqual(draftReminder({...draft,mode:'deadline'},task).when,rule);
 assert.equal(draftReminder({...draft,mode:'deadline',minutes:'10081'},task).when,null);
 assert.match(reminderPreview(rule,task),/设置截止时刻/);
 assert.match(reminderPreview(rule,{deadline},now.getTime()),/^预计/);
 assert.match(reminderPreview(rule,{deadline},Date.parse(deadline.timestamp)),/^时间已过/);
});

test('回执缺失必须核对提醒标识、所属任务、状态和完整规则',async()=>{
 const row={kind:'reminder',id:'r1',taskId:'t1',when:rule,enabled:true};
 const change={type:'reminder.create',id:'r1',taskId:'t1',when:rule};
 let latest=row;
 const app={executeFromView:async()=>{throw Error('lost')},find:async()=>latest};
 assert.equal(await writeReminder(app,'t1',change,'1'),true);
 for(const patch of [{kind:'task'},{taskId:'other'},{id:'r2'},{enabled:false},{when:{...rule,beforeMinutes:0}}]){
  latest={...row,...patch};
  await assert.rejects(writeReminder(app,'t1',change,'1'),/unconfirmed/);
 }
 app.executeFromView=async()=>{throw Error('view-changed')};
 assert.equal(await writeReminder(app,'t1',change,'1'),false);
});
