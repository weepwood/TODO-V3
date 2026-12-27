import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../src/core/v3/contracts.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const scope=canonical([workspaceId,deviceId,'1']);
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12',at=day+'T09:00:00.000Z',time=ms=>Date.parse(at)+ms,stamp=ms=>new Date(time(ms)).toISOString();
const list={...base,id:id(1),kind:'list',name:'工作',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'资料 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const cycle={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'focus',round:1};
const focus={...base,kind:'focus',id:id(5),taskId:null,ownerDeviceId:deviceId,startedAt:at,endedAt:null,status:'running',targetMinutes:1,cycle};
const habit=n=>({...base,id:id(n),kind:'habit',name:'阅读 '+n,mode:'quantity',target:20,unit:'分钟',archived:false});
const checkin=(n,h)=>({...base,id:id(n),kind:'checkin',habitId:h.id,day,amount:2});

function queue(n){
 const deps=Array.from({length:n},(_,i)=>({...task(i+100),status:'completed',completedAt:at}));
 const tasks=[2,3].map(i=>({...task(i),dependsOn:deps.map(d=>d.id)}));
 const queuePlan={sessionId:focus.id,members:tasks.map(row=>({taskId:row.id,revision:'1'}))};
 const root={...focus,queuePlan,revision:'2',taskId:tasks[0].id,status:'finished',endedAt:stamp(60000)};
 const rest={...root,id:id(6),revision:'1',startedAt:root.endedAt,endedAt:null,status:'running',cycle:{...cycle,phase:'break'}};
 return [list,...tasks,...deps,root,rest];
}

async function setup(t,rows){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity);
 await repo.bootstrap({workspaceId,cursor:'0',rows});
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},identity);
 const snapshot=()=>store.transact(scope,'readonly',tx=>tx.scan(''));
 return {store,repo,via,snapshot};
}

test('恢复时间已过阶段截止时，计时状态、候选和命令执行统一拒绝自动推进',async t=>{
 const late={...focus,clock:{pausedAt:null,pausedMs:10000,changedAt:stamp(80000)}};
 const {repo,snapshot}=await setup(t,[late]),before=await snapshot();
 assert.equal(await repo.focusClockState(),null);
 for(const ms of [60000,70000,80000,100000]){
  assert.equal(await repo.focusCycleCandidate(time(ms),id(9)),null);
  const command={type:'focus.advance',id:late.id,baseRevision:late.revision,at:stamp(ms),nextId:id(9)};
  await assert.rejects(repo.execute(id(99),command,stamp(ms)),/focus-transition-window/);
 }
 assert.deepEqual(await snapshot(),before);
});

test('暂停累计计入截止时间，目标时刻到一分钟宽限期均可提交，窗口外不读确认正文',async t=>{
 const resumed={...focus,clock:{pausedAt:null,pausedMs:10000,changedAt:stamp(70000)}};
 for(const ms of [69999,70000,70001,129999,130000,130001]){
  const {repo,via}=await setup(t,[resumed]);
  assert.deepEqual(await repo.focusClockState(),{id:focus.id,revision:'1',due:time(70000)});
  let confirmed=0;
  const reader=via(tx=>({...tx,get(k){if(k.startsWith('confirmed:'))confirmed++;return tx.get(k)}}));
  const c=await reader.focusCycleCandidate(time(ms),id(9));
  if(ms<70000||ms>130000){
   assert.equal(c,null);assert.equal(confirmed,0);
   continue;
  }
  assert.equal(c.command.at,stamp(ms));assert.equal(c.command.nextId,id(9));
  await repo.execute(id(99),c.command,stamp(ms),'application',c.viewVersion);
  // The elapsed stage ends at its deadline. The new one starts when the command runs.
  assert.equal((await repo.find(id(9))).startedAt,stamp(ms));
  assert.equal((await repo.find(focus.id)).endedAt,stamp(70000));
 }
});

test('相邻队列成员的共用依赖与编辑锁只查一次，依赖变更后重新检查',async t=>{
 const {repo,via}=await setup(t,queue(100)),counts=new Map();
 const reader=via(tx=>({...tx,get(k){counts.set(k,(counts.get(k)??0)+1);return tx.get(k)}}));
 const before=await reader.focusCycleCandidate(time(120000),id(7));
 assert.equal(before.command.nextId,id(7));
 for(let n=100;n<200;n++)for(const prefix of ['tail:','batch-lock:','view:']){
  assert.equal(counts.get(prefix+id(n)),1,prefix+n);
 }
 await repo.receiveCommit({workspaceId,from:'0',to:'1',changes:[{...task(143),revision:'2',updatedAt:stamp(60000)}]});
 assert.equal((await reader.focusCycleCandidate(time(120000),id(7))).command.nextId,null);
 await assert.rejects(repo.execute(id(99),before.command,stamp(120000),'application',before.viewVersion),/view-changed/);
});

test('错位的计时器、确认记录、队列成员或共用依赖不能用于自动切换',async t=>{
 const records=queue(2),{via,snapshot}=await setup(t,records);
 const before=await snapshot();
 for(const [prefix,n] of [['view:',6],['confirmed:',6],['view:',2],['view:',3],['view:',100]]){
  const broken=via(tx=>({...tx,async get(k){
   const raw=await tx.get(k);
   return k===prefix+id(n)?canonical({...JSON.parse(raw),id:id(303)}):raw;
  }}));
  if(n===6&&prefix==='view:')await assert.rejects(broken.focusClockState(),/identity/);
  await assert.rejects(broken.focusCycleCandidate(time(120000),id(7)),/identity/);
  assert.deepEqual(await snapshot(),before);
 }
});

test('绑定分钟习惯时核查习惯与当日打卡的实际身份，存在离线锁就等待',async t=>{
 const h=habit(11),entry=checkin(12,h);
 const timer={...focus,habitBinding:{habitId:h.id,day}};
 const {repo,via,snapshot}=await setup(t,[h,entry,timer]);
 const before=await snapshot();
 for(const row of [h,entry]){
  const broken=via(tx=>({...tx,get(k){return k==='view:'+row.id?Promise.resolve(canonical({...row,id:id(44)})):tx.get(k)}}));
  await assert.rejects(broken.focusCycleCandidate(time(60000),id(7)),/identity/);
  for(const prefix of ['tail:','batch-lock:']){
   const busy=via(tx=>({...tx,get(k){return k===prefix+row.id?Promise.resolve('true'):tx.get(k)}}));
   assert.equal(await busy.focusCycleCandidate(time(60000),id(7)),null);
  }
 }
 const c=await repo.focusCycleCandidate(time(60000),id(7));
 assert.equal(c.command.credit.checkinId,entry.id);
 assert.equal(c.command.credit.checkinRevision,'1');
 assert.deepEqual(await snapshot(),before);
});

test('已暂停或属于其他设备的周期不自动切换，待确认修改与编辑锁也会阻止执行',async t=>{
 for(const timer of [
  {...focus,clock:{pausedAt:stamp(30000),pausedMs:0,changedAt:stamp(30000)}},
  {...focus,ownerDeviceId:id(700)},
 ]){
  const {repo}=await setup(t,[timer]);
  assert.equal(await repo.focusClockState(),null);
  assert.equal(await repo.focusCycleCandidate(time(60000),id(9)),null);
 }
 const {via}=await setup(t,queue(2));
 for(const [k,value] of [
  ['confirmed:'+id(6),undefined],
  ['confirmed:'+id(6),canonical({...queue(2).at(-1),revision:'2'})],
  ...[6,2,3,100,101].flatMap(n=>['tail:','batch-lock:'].map(prefix=>[prefix+id(n),'true'])),
 ]){
  const blocked=via(tx=>({...tx,get(key){return key===k?Promise.resolve(value):tx.get(key)}}));
  assert.equal(await blocked.focusCycleCandidate(time(120000),id(7)),null,k);
 }
});
