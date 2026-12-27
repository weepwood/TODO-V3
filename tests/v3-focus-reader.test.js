import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../src/core/v3/contracts.ts';
import {openV3Application} from '../src/services/v3/application.ts';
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

function ordinary(h){
 const {cycle,targetMinutes,...timer}=focus;
 return h?{...timer,habitBinding:{habitId:h.id,day}}:timer;
}

test('已绑定计时器直接读取对应习惯、当日记录和状态，不遍历其他习惯',async t=>{
 const choices=Array.from({length:400},(_,i)=>habit(i+100));
 const h=choices.at(-1),timer=ordinary(h),entry=checkin(701,h);
 const {store,repo}=await setup(t,[...choices,timer,entry]);
 const version=await repo.catalogVersion();
 let calls=0,scans=0,reads=0;
 const reader=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>{
  calls++;
  return fn({...tx,scan(...args){scans++;return tx.scan(...args)},get(k){
   if(k.startsWith('view:'))reads++;
   return tx.get(k);
  }});
 })},identity);
 const result=await reader.focusHabitOptions(timer.id,day,version,' 阅读 ');
 assert.deepEqual(result,{viewVersion:version,day,fence:true,rows:[{habit:h,checkin:entry,ready:true}],matched:1});
 assert.equal(calls,1);
 assert.equal(scans,0);
 assert.equal(reads,3);
 const hidden=await reader.focusHabitOptions(timer.id,day,version,'未命中');
 assert.equal(hidden.matched,0);assert.deepEqual(hidden.rows,[]);
 assert.equal((await reader.focusHabitOptions(null,day,version,'')).fence,false);
 await assert.rejects(reader.focusHabitOptions(timer.id,'2027-01-13',version,''),/invalid focus habit day/);
});

test('未绑定时统计全部匹配并最多补齐前一百项，按批读取当日记录与编辑锁',async t=>{
 const choices=Array.from({length:241},(_,i)=>({...habit(i+100),name:'Café '+i}));
 const records=choices.map((h,i)=>checkin(1000+i,h));
 const filtered=[{...habit(5),archived:true},{...habit(6),mode:'binary',target:1,unit:''},{...habit(7),unit:'杯'}];
 const {store,repo}=await setup(t,[...choices,...records,...filtered]);
 const version=await repo.catalogVersion();
 let calls=0,checkins=0;
 const reader=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>{
  calls++;
  return fn({...tx,get(k){
   if(k.startsWith('view-business:checkin:'))checkins++;
   if(k==='tail:'+choices[31].id||k==='batch-lock:'+records[32].id)return Promise.resolve('true');
   return tx.get(k);
  }});
 })},identity);
 const result=await reader.focusHabitOptions(null,day,version,' CAFE\u0301 ');
 assert.equal(result.matched,choices.length);
 assert.equal(result.fence,true);
 assert.deepEqual(result.rows,choices.slice(0,100).map((habit,i)=>({habit,checkin:records[i],ready:i!==31&&i!==32})));
 assert.ok(calls<=8,'事务数 '+calls);
 assert.equal(checkins,100);
 assert.equal((await repo.focusHabitOptions(null,day,version,'')).matched,choices.length);
});

test('选择习惯时支持打开前、扫描期间和补齐打卡时取消，取消后无后续存储读取',async t=>{
 const h=habit(11),records=[h,habit(12),checkin(61,h)];
 const {repo,store}=await setup(t,records),version=await repo.catalogVersion();
 for(const k of ['start','view:'+h.id,'view-business:checkin:'+h.id+':'+day,'view:'+id(61)]){
  const controller=new AbortController();
  const after=[];
  if(k==='start')controller.abort();
  const reader=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,
   async get(key){
    if(controller.signal.aborted)after.push(key);
    const value=await tx.get(key);
    if(key===k)controller.abort();
    return value;
   },
   scan(prefix,...args){if(controller.signal.aborted)after.push(prefix);return tx.scan(prefix,...args)},
  }))},identity);
  await assert.rejects(reader.focusHabitOptions(null,day,version,'',controller.signal),e=>e.name==='AbortError');
  assert.deepEqual(after,[]);
 }
});

test('选择器拒绝计时器、习惯目录和当日打卡错位，跨页或补齐阶段切换版本后不返回旧结果',async t=>{
 const choices=Array.from({length:205},(_,i)=>habit(i+100)),h=choices.at(-1),entry=checkin(601,h),timer=ordinary(h);
 const {repo,via}=await setup(t,[...choices,timer,entry]);
 const version=await repo.catalogVersion();
 for(const key of ['view:'+timer.id,'view:'+h.id,'view:'+entry.id,'view-kind:habit:'+h.id,'view-business:focus:running']){
  const reader=via(tx=>({...tx,async get(k){
   const raw=await tx.get(k);
   if(k!==key)return raw;
   return k.startsWith('view:')?canonical({...JSON.parse(raw),id:id(700)}):canonical(id(700));
  }}));
  await assert.rejects(reader.focusHabitOptions(timer.id,day,version,''),/invalid|identity|联动/);
 }
 for(const turn of [1,2,3]){
  let calls=0;
  const reader=via(tx=>({...tx,async get(k){
   const raw=await tx.get(k);
   if(k==='meta'&&++calls>turn)return canonical({...JSON.parse(raw),viewVersion:'41'});
   return raw;
  }}));
  await assert.rejects(reader.focusHabitOptions(null,day,version,''),/view-changed/);
 }
});

test('绑定习惯的候选只属于当前设备的运行计时，计时、习惯和打卡各自遵守离线锁',async t=>{
 const h=habit(58),entry=checkin(62,h),timer=ordinary(h);
 const {repo,via}=await setup(t,[h,entry,timer]),v=await repo.catalogVersion();
 const query=reader=>reader.focusHabitOptions(timer.id,day,v,'');
 for(const prefix of ['batch-lock:','tail:'])for(const owner of [h,entry,timer]){
  const reader=via(tx=>({...tx,get:k=>k===prefix+owner.id?Promise.resolve('pending'):tx.get(k)}));
  const result=await query(reader);
  assert.equal(result.fence,owner!==timer);
  assert.equal(result.rows[0].ready,owner===timer);
 }
 const missing=via(tx=>({...tx,get:k=>k==='view-business:focus:running'?Promise.resolve(undefined):tx.get(k)}));
 await assert.rejects(query(missing),/当前计时不可联动习惯/);
 const foreign=via(tx=>({...tx,async get(k){
  const raw=await tx.get(k);
  return k==='view:'+timer.id?canonical({...timer,ownerDeviceId:id(1001)}):raw;
 }}));
 await assert.rejects(query(foreign),/当前计时不可联动习惯/);
 const abort=new AbortController();
 let postRead=0;
 const interrupted=via(tx=>({...tx,async get(k){
  if(abort.signal.aborted)postRead++;
  const raw=await tx.get(k);
  if(k==='view:'+timer.id)abort.abort();
  return raw;
 }}));
 await assert.rejects(interrupted.focusHabitOptions(timer.id,day,v,'',abort.signal),e=>e.name==='AbortError');
 assert.equal(postRead,0);
});

const focusQueue=(reader,ids,v,signal)=>reader.focusQueueModel(ids,day,'UTC','',v,signal);

test('专注队列只保存一次提交的成员和顺序，调用后复用数组不影响成员、候选和时长',async t=>{
 const done={...focus,taskId:id(2),status:'finished',endedAt:stamp(60000)};
 const {repo,store}=await setup(t,[list,task(2),task(3),done]);
 const v=await repo.catalogVersion();
 const app=await openV3Application(store,identity,{bootstrap:async()=>{throw Error('unexpected bootstrap')}},()=>at);
 t.after(()=>app.dispose());
 const expected=await focusQueue(repo,[id(2)],v);
 assert.equal(expected.rows[0].actualMs,60000);
 assert.deepEqual(expected.choices.map(r=>r.id),[id(3)]);
 for(const reader of [repo,app]){
  const ids=[id(2)],result=focusQueue(reader,ids,v);
  ids[0]=id(3);
  assert.deepEqual(await result,expected);
 }
});

test('共享前置在一次队列查询中只核对一次，下一次重新读取确认和锁',async t=>{
 const deps=Array.from({length:15},(_,i)=>({...task(100+i),status:'completed',completedAt:at}));
 const rows=Array.from({length:23},(_,i)=>({...task(2+i),dependsOn:deps.map(r=>r.id)}));
 const {repo,via}=await setup(t,[list,...rows,...deps]);
 const counts=new Map(),v=await repo.catalogVersion(),ids=rows.map(r=>r.id);
 let locked=false;
 const reader=via(tx=>({...tx,get(k){
  counts.set(k,(counts.get(k)??0)+1);
  return locked&&k==='batch-lock:'+deps[0].id?'locked':tx.get(k);
 }}));
 const first=await focusQueue(reader,ids,v);
 assert.deepEqual(first.rows.map(r=>r.id),ids);
 assert.ok(first.rows.every(r=>r.confirmed&&!r.blocked));
 for(const dep of deps)for(const prefix of ['confirmed:','tail:','batch-lock:'])assert.equal(counts.get(prefix+dep.id),1);
 locked=true;
 const second=await focusQueue(reader,ids,v);
 assert.ok(second.rows.every(r=>!r.confirmed&&!r.blocked));
 assert.equal(counts.get('batch-lock:'+deps[0].id),2);
});

test('专注队列遇到错位的任务、前置、确认正文及计时索引时拒绝返回操作资格',async t=>{
 const dep={...task(3),status:'completed',completedAt:at},row={...task(2),dependsOn:[dep.id]};
 const {repo,via}=await setup(t,[list,row,dep,focus]);
 const v=await repo.catalogVersion();
 for(const [key,wrong] of [
  ['view:'+row.id,dep],['view:'+dep.id,{...dep,id:id(99)}],['confirmed:'+row.id,dep],
  ['view:'+focus.id,{...focus,id:id(99)}],['view-business:focus:running',row.id]
 ]){
  const reader=via(tx=>({...tx,get:k=>k===key?canonical(wrong):tx.get(k)}));
  await assert.rejects(focusQueue(reader,[row.id],v),/identity|focus index/,key);
 }
});

test('队列和任务专注查询在前置读取或历史扫描中取消，停止下一次存储访问',async t=>{
 const dep={...task(3),status:'completed',completedAt:at},row={...task(2),dependsOn:[dep.id]};
 const done={...focus,taskId:row.id,status:'finished',endedAt:stamp(60000)};
 const {repo,via}=await setup(t,[list,row,dep,done]);
 const v=await repo.catalogVersion();
 for(const mode of ['pre','dependency','history','detail']){
  const ctrl=new AbortController(),reason=Error('cancel '+mode);
  let late=0;
  const reader=via(tx=>({...tx,
   async get(k){
    if(ctrl.signal.aborted)late++;
    const value=await tx.get(k);
    if(mode==='dependency'&&k==='view:'+dep.id)ctrl.abort(reason);
    return value;
   },
   async scan(...args){
    if(ctrl.signal.aborted)late++;
    const entries=await tx.scan(...args);
    if(['history','detail'].includes(mode)&&args[0].startsWith('view-task-focus:'))ctrl.abort(reason);
    return entries;
   }
  }));
  if(mode==='pre')ctrl.abort(reason);
  const pending=mode==='detail'?reader.taskFocusModel(row.id,v,ctrl.signal):focusQueue(reader,[row.id],v,ctrl.signal);
  await assert.rejects(pending,e=>e===reason,mode);
  assert.equal(late,0,mode);
 }
});
