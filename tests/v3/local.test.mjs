import test from 'node:test';
import assert from 'node:assert/strict';
import {counter,nextCounter,validateCommand,validateRow,canonical} from '../../src/core/v3/contracts.ts';
import {occursOn} from '../../src/core/v3/recurrence.ts';
import {validateTemporal} from '../../src/core/v3/temporal.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {writeView,removeView,wallet} from '../../src/services/v3/view-projection.ts';
import {imageTransaction} from '../../src/services/v3/image-generation.ts';
import {openV3Application} from '../../src/services/v3/application.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'};
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task={kind:'task',id:id(2),workspaceId:w,listId:id(1),revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const initial={workspaceId:w,cursor:'0',rows:[list,task]};
const ack=(request,cursor,entityRevision)=>({workspaceId:w,deviceId:d,generation:'1',operationId:request.operationId,status:'accepted',cursor,reason:null,entityRevision});
const use=async fn=>{const store=sqliteFixture();try{const repo=createV3Repository(store,scope);await repo.bootstrap(initial);await fn(repo,store)}finally{store.destroy()}};
test('form integer validation and command conversion share strict bounds and syntax',async()=>{
 const {integerFeedback,formInteger}=await import('../../src/core/v3/form-validation.ts');
 for(const [value,min,max] of [['1',1,99999],['99999',1,99999],['-99999',-99999,99999],['0',-99999,99999],['0001',1,3660]]){
  assert.equal(integerFeedback(value,min,max),'');assert.equal(formInteger(value,min,max),Number(value));
 }
 for(const value of ['', ' ', '1.0','1e3','+1','NaN','Infinity','9007199254740993','0','100000','-1']){
  const error=integerFeedback(value,1,99999);assert.ok(error,value);assert.throws(()=>formInteger(value,1,99999),e=>e.message===error);
 }
 assert.equal(integerFeedback('',1,3660,true),'');
 assert.ok(integerFeedback('3661',1,3660,true));
 assert.ok(integerFeedback(' ',1,3660,true));
});
test('shared projection maintains identical flat and candidate images and rolls back every index with its caller',async()=>{
 const store=sqliteFixture(),namespace=canonical([w,d,'1']),candidate=id(99);
 const readImage=async tx=>[...await tx.scan('view:'),...await tx.scan('view-'),...await tx.scan('wallet:')];
 const inspect=()=>store.transact(namespace,'readonly',async tx=>[await readImage(tx),await readImage(imageTransaction(tx,candidate))]);
 const writeBoth=fn=>store.transact(namespace,'readwrite',async tx=>{await fn(tx);await fn(imageTransaction(tx,candidate))});
 try{
  const planned={...task,points:7,start:{kind:'date',date:'2026-12-09'}};
  await writeBoth(async tx=>{await tx.put('wallet:balance','0');await writeView(tx,list);await writeView(tx,planned)});
  const [flat,staged]=await inspect();assert.deepEqual(staged,flat);
  assert.ok(flat.some(([k])=>k.startsWith('view-search:')));
  assert.ok(flat.some(([k])=>k.startsWith('view-browse:')));
  assert.ok(flat.some(([k])=>k.startsWith('view-plan:')));
  assert.ok(flat.some(([k])=>k.startsWith('view-stat:')));
  const completed={...planned,status:'completed',completedAt:at,revision:'2'};
  store.failNext();await assert.rejects(writeBoth(tx=>writeView(tx,completed)),/injected/);
  assert.deepEqual(await inspect(),[flat,flat]);
  await writeBoth(tx=>writeView(tx,completed));
  await store.transact(namespace,'readonly',async tx=>{
   assert.equal(await wallet(tx),7);assert.equal(await wallet(imageTransaction(tx,candidate)),7);
  });
  const [updated,updatedCandidate]=await inspect();assert.deepEqual(updatedCandidate,updated);
  await writeBoth(tx=>removeView(tx,task.id,w));
  const [removed,removedCandidate]=await inspect();assert.deepEqual(removedCandidate,removed);
  assert.deepEqual(removed.filter(([k])=>k!=='wallet:balance').map(([k])=>k),['view:'+list.id,'view-kind:list:'+list.id]);
  assert.deepEqual(removed.find(([k])=>k==='wallet:balance'),['wallet:balance','0']);
  const timer={kind:'focus',id:id(98),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:'2026-12-05T00:00:00.000Z',endedAt:null,status:'running'};
  const finished={...timer,revision:'2',endedAt:'2026-12-05T00:02:00.000Z',status:'finished'};
  const focusKey='view-task-focus:'+task.id+':'+timer.id;
  await writeBoth(tx=>writeView(tx,timer));
  const before=await inspect();assert.deepEqual(before[0],before[1]);assert.ok(!before[0].some(([k])=>k===focusKey));
  store.failNext();await assert.rejects(writeBoth(tx=>writeView(tx,finished)),/injected/);assert.deepEqual(await inspect(),before);
  await writeBoth(tx=>writeView(tx,finished));
  const after=await inspect();assert.deepEqual(after[0],after[1]);assert.deepEqual(after[0].find(([k])=>k===focusKey),[focusKey,JSON.stringify(timer.id)]);
  await writeBoth(tx=>removeView(tx,timer.id,w));assert.deepEqual(await inspect(),[removed,removed]);
  const session={...timer,cycle:{focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'focus',round:1},targetMinutes:1,queuePlan:{sessionId:timer.id,members:[{taskId:task.id,revision:'1'},{taskId:id(97),revision:'1'}]}};
  await writeBoth(tx=>writeView(tx,session));
  const pair=await inspect();assert.deepEqual(pair[0],pair[1]);assert.equal(pair[0].filter(([k])=>k.startsWith('view-session-')).length,2);
  store.failNext();await assert.rejects(writeBoth(tx=>removeView(tx,session.id,w)),/injected/);assert.deepEqual(await inspect(),pair);
  await writeBoth(tx=>removeView(tx,session.id,w));assert.deepEqual(await inspect(),[removed,removed]);


 }finally{store.destroy()}
});
test('wire validation exact fields, null safety, unicode and bigint boundary',()=>{
 assert.equal(nextCounter(counter('9007199254740992','cursor'),'cursor'),'9007199254740993');
 assert.throws(()=>nextCounter(counter('9223372036854775807','cursor'),'cursor'));
 assert.throws(()=>counter('01','revision'));assert.throws(()=>counter('0','revision'));
 assert.throws(()=>validateCommand({type:'task.edit',id:id(2),baseRevision:'1',patch:{status:'completed'}}));
 assert.throws(()=>validateCommand({type:'task.create',id:id(2),listId:id(1),title:'\ud800',notes:'',priority:0}));
 assert.throws(()=>validateCommand({type:'task.create',id:id(2),listId:id(1),title:'x\0',notes:'',priority:0}));
 assert.throws(()=>validateRow({...task,deletedAt:at},w));assert.throws(()=>canonical({x:undefined}));
});
test('local stage atomicity, persisted optimistic view and immutable causal sequence',()=>use(async(repo,store)=>{
 store.failNext();await assert.rejects(repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at),/injected/);
 assert.deepEqual(await repo.find(id(2)),task);assert.equal((await repo.status()).pending.length,0);
 const first=await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at);
 const second=await repo.execute(op(2),{type:'task.edit',id:id(2),baseRevision:'2',patch:{notes:'later'}},at);
 assert.deepEqual(second.predecessor,{operationId:op(1),entityRevision:'2'});
 store.close();store.reopen();assert.deepEqual(await repo.nextPush(),first);assert.equal((await repo.find(id(2))).notes,'later');
 await repo.receiveReceipt(ack(first,'1','2'));assert.equal(await repo.nextPush(),null);
 const frame={workspaceId:w,from:'0',to:'1',changes:[{...task,title:'changed',revision:'2'}]};
 store.failNext();await assert.rejects(repo.receiveCommit(frame),/injected/);assert.equal((await repo.status()).cursor,'0');
 await repo.receiveCommit(frame);assert.deepEqual(await repo.nextPush(),second);assert.equal((await repo.find(id(2))).notes,'later');
}));
test('accepted receipt without corresponding authority is rejected atomically',()=>use(async repo=>{
 const request=await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at);
 await assert.rejects(repo.receiveReceipt(ack(request,'0','2')),/not represented/);
 assert.deepEqual(await repo.nextPush(),request);
 const malformed={...ack(request,'1','2'),workspaceId:id(99)};
 await assert.rejects(repo.receiveReceipt(malformed),/invalid receipt/);
}));
test('bootstrap cannot silently erase or replace confirmed data at same cursor',()=>use(async repo=>{
 await assert.rejects(repo.bootstrap({...initial,rows:[list]}),/divergent bootstrap/);
 await assert.rejects(repo.bootstrap({...initial,rows:[list,{...task,title:'other',revision:'2'}]}),/divergent bootstrap/);
 assert.deepEqual(await repo.find(id(2)),task);
}));
test('paged list index and query isolate workspaces',()=>use(async(repo,store)=>{
 for(let i=3;i<8;i++)await repo.execute(op(i),{type:'task.create',id:id(i),listId:id(1),title:'item '+i,notes:'',priority:0},at);
 const a=await repo.listTasks(id(1),2),b=await repo.listTasks(id(1),2,a.at(-1).id);
 assert.deepEqual(a.map(r=>r.id),[id(2),id(3)]);assert.deepEqual(b.map(r=>r.id),[id(4),id(5)]);
 const other=createV3Repository(store,{...scope,workspaceId:id(90)});assert.equal(await other.isInitialized(),false);
}));
test('application opens existing workspace offline and notifies only committed changes',()=>use(async(repo,store)=>{
 const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,offline,()=>at);let count=0;app.subscribe(()=>count++);
 await app.execute({type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'offline'}},op(1));
 assert.equal(count,1);assert.equal((await app.find(id(2))).title,'offline');
 store.failNext();await assert.rejects(app.execute({type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'failed'}},op(2)),/injected/);assert.equal(count,1);
 await assert.rejects(app.sync(),/offline/);assert.equal((await app.status()).pending.length,1);
}));

test('missing header fails closed instead of initializing over orphaned operation records',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  await store.transact(canonical([w,d,'1']),'readwrite',tx=>tx.put('identity:'+op(1),'true'));
  await assert.rejects(repo.isInitialized(),/incomplete local workspace/);
  await assert.rejects(repo.bootstrap(initial),/incomplete local workspace/);
 }finally{store.destroy()}
});

test('civil/floating/zoned/instant preserve distinct semantics and reject DST gaps',()=>{
 const a={kind:'zoned',dateTime:'2026-11-01T01:30',timeZone:'America/New_York',timestamp:'2026-11-01T05:30:00.000Z'};
 const b={...a,timestamp:'2026-11-01T06:30:00.000Z'};
 validateTemporal(a);validateTemporal(b);
 assert.throws(()=>validateTemporal({...a,dateTime:'2026-03-08T02:30',timestamp:'2026-03-08T07:30:00.000Z'}),/match/);
 assert.throws(()=>validateTemporal({kind:'date',date:'2026-02-29'}));
 assert.throws(()=>validateTemporal({kind:'floating',dateTime:'2026-12-05T24:00'}));
 validateTemporal({kind:'date',date:'2024-02-29'});validateTemporal({kind:'floating',dateTime:'2026-12-05T09:00'});validateTemporal({kind:'instant',timestamp:'2026-12-05T00:00:00.000Z'});
});
test('organization uses scoped catalog, blocks combined parent/dependency cycles and preserves rank order',()=>use(async repo=>{
 const create=(n,command)=>repo.execute(op(n),command,at);
 await create(3,{type:'folder.create',id:id(3),name:'Folder'});
 await create(4,{type:'list.organize',id:id(1),baseRevision:'1',folderId:id(3)});
 await create(5,{type:'tag.create',id:id(5),name:'Tag'});
 await create(6,{type:'section.create',id:id(6),listId:id(1),name:'Section'});
 await create(7,{type:'task.create',id:id(7),listId:id(1),title:'Other',notes:'',priority:0});
 const organize=(target,revision,patch)=>({type:'task.organize',id:target,baseRevision:revision,listId:id(1),sectionId:id(6),parentId:null,tagIds:[id(5)],dependsOn:[],sortKey:'1000000000000000',...patch});
 await create(8,organize(id(7),'1',{parentId:id(2)}));
 await assert.rejects(create(9,organize(id(2),'1',{dependsOn:[id(7)]})),/relationship-cycle/);
 assert.deepEqual((await repo.listTasks(id(1),2)).map(r=>r.id),[id(7),id(2)]);
 assert.deepEqual((await repo.listCatalog('folder')).map(r=>r.id),[id(3)]);
 await create(10,{type:'checklist.create',id:id(10),taskId:id(7),text:'one',sortKey:'1000000000000000'});
 await create(11,{type:'reminder.create',id:id(11),taskId:id(7),when:{kind:'floating',dateTime:'2026-12-05T09:00'}});
 assert.equal((await repo.listChildren(id(7),'checklist'))[0].text,'one');
 assert.equal((await repo.listChildren(id(7),'reminder'))[0].enabled,true);
}));
test('atomic batch locks all participants, persists after reopen, and rejects partial confirmation',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),second={...task,id:id(3),title:'Second'};
  await repo.bootstrap({...initial,rows:[list,task,second]});
  const command={type:'task.completeBatch',id:id(2),baseRevision:'1',others:[{id:id(3),baseRevision:'1'}]};
  store.failNext();await assert.rejects(repo.execute(op(1),command,at),/injected/);
  assert.equal((await repo.find(id(2))).status,'pending');assert.equal((await repo.find(id(3))).status,'pending');
  const request=await repo.execute(op(1),command,at);store.close();store.reopen();
  assert.deepEqual(await repo.nextPush(),request);
  await assert.rejects(repo.execute(op(2),{type:'task.edit',id:id(3),baseRevision:'2',patch:{notes:'late'}},at),/batch participant locked/);
  await repo.receiveReceipt(ack(request,'1','2'));
  const completed=r=>({...r,status:'completed',completedAt:at,revision:'2'});
  await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[completed(task)]}),/incomplete batch confirmation/);
  assert.equal((await repo.status()).cursor,'0');
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[completed(task),completed(second)]});
  assert.equal((await repo.status()).pending.length,0);
  await repo.execute(op(2),{type:'task.reopen',id:id(3),baseRevision:'2'},at);
  assert.equal((await repo.find(id(3))).status,'pending');
 }finally{store.destroy()}
});

test('fixed monthly recurrence keeps original month-end anchor and leap-year behavior',()=>{
 const rule={frequency:'monthly',interval:1,startsOn:'2024-01-31',endsOn:'2024-04-30'};
 assert.ok(occursOn(rule,'2024-02-29'));assert.ok(occursOn(rule,'2024-03-31'));
 assert.ok(!occursOn(rule,'2024-03-29'));assert.ok(!occursOn(rule,'2024-05-31'));
 assert.ok(occursOn({frequency:'weekly',interval:2,startsOn:'2026-12-05',endsOn:null},'2026-12-19'));
 assert.ok(!occursOn({frequency:'weekly',interval:2,startsOn:'2026-12-05',endsOn:null},'2026-12-12'));
});
test('pull before receipt removes duplicate optimistic business identity without losing intent',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),habit={kind:'habit',id:id(7),workspaceId:w,revision:'1',name:'Read',mode:'binary',target:1,unit:'',archived:false};
  await repo.bootstrap({...initial,rows:[...initial.rows,habit]});
  const request=await repo.execute(op(1),{type:'habit.checkin',id:id(8),habitId:habit.id,day:'2026-12-05',amount:1},at);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{kind:'checkin',id:id(9),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-05',amount:1}]});
  assert.deepEqual((await repo.listCheckins(habit.id)).map(r=>r.id),[id(9)]);
  assert.deepEqual(await repo.nextPush(),request);
  await repo.receiveReceipt({workspaceId:w,deviceId:d,generation:'1',operationId:op(1),status:'conflict',cursor:'1',reason:'checkin-exists',entityRevision:null});
  await repo.discardRejected();assert.equal((await repo.conflicts())[0].operation.command.id,id(8));
 }finally{store.destroy()}
});
test('wallet projection commits and rolls back with task and redemption facts',()=>use(async(repo,store)=>{
 const complete={type:'task.complete',id:id(2),baseRevision:'2'};
 await repo.execute(op(1),{type:'task.points',id:id(2),baseRevision:'1',points:100},at);
 assert.equal(await repo.pointsBalance(),0);
 store.failNext();await assert.rejects(repo.execute(op(2),complete,at),/injected/);assert.equal(await repo.pointsBalance(),0);
 await repo.execute(op(2),complete,at);assert.equal(await repo.pointsBalance(),100);
 await repo.execute(op(3),{type:'reward.create',id:id(3),name:'Reward',cost:70},at);
 await repo.execute(op(4),{type:'reward.redeem',id:id(4),rewardId:id(3),rewardRevision:'1'},at);
 assert.equal(await repo.pointsBalance(),30);
 await assert.rejects(repo.execute(op(5),{type:'reward.redeem',id:id(5),rewardId:id(3),rewardRevision:'1'},at),/insufficient-points/);
 store.close();store.reopen();assert.equal(await repo.pointsBalance(),30);
 await repo.execute(op(6),{type:'reward.refund',id:id(4),baseRevision:'1'},at);assert.equal(await repo.pointsBalance(),100);
 await store.transact(canonical([w,d,'1']),'readwrite',tx=>tx.remove('wallet:balance'));
 await assert.rejects(repo.isInitialized(),/invalid wallet balance/);
}));

test('capture port rejects scope injection and disallowed actions, persists exact request retries and terminal evidence',async()=>{
 const {createV3CapturePort}=await import('../../src/services/v3/capture-port.ts');
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);await repo.bootstrap(initial);
  const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
  const app=await openV3Application(store,scope,offline,()=>at);
  let allowed=true;
  const port=createV3CapturePort(app,async()=>allowed);
  const command={type:'task.create',id:id(10),listId:id(1),title:'Captured',notes:'',priority:1};
  const input={requestId:op(10),command};
  await assert.rejects(port.submit({...input,workspaceId:w}),/invalid capture request/);
  await assert.rejects(port.submit({requestId:op(11),command:{type:'task.delete',id:id(2),baseRevision:'1'}}),/capture denied/);
  const first=await port.submit(input);assert.equal(first.phase,'queued');
  const retry=await port.submit(input);assert.deepEqual(retry,first);assert.equal((await repo.status()).pending.length,1);
  await assert.rejects(port.submit({...input,command:{...command,title:'Changed'}}),/operation identity already used/);
  allowed=false;await assert.rejects(port.submit(input),/capture denied/);await assert.rejects(port.status(input.requestId),/capture denied/);
  allowed=true;store.close();store.reopen();assert.deepEqual(await port.submit(input),first);
  const request=await repo.nextPush();const projected=await repo.find(id(10));
  await repo.receiveReceipt(ack(request,'1','1'));assert.equal((await port.status(input.requestId)).phase,'awaiting-confirmation');
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[projected]});
  assert.equal((await port.submit(input)).phase,'confirmed');
  await app.execute({type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'UI'}},op(20));
  assert.equal(await port.status(op(20)),null);
  await assert.rejects(port.submit({requestId:op(20),command:{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'UI'}}}),/operation identity already used/);
 }finally{store.destroy()}
});
test('calendar semantic ranges and typed field values reject malformed data',async()=>{
 const {validateCalendarRange}=await import('../../src/core/v3/temporal.ts');
 const {validateCommand,validFieldValue}=await import('../../src/core/v3/contracts.ts');
 const day=date=>({kind:'date',date});
 validateCalendarRange(day('2026-12-05'),day('2026-12-06'));
 assert.throws(()=>validateCalendarRange(day('2026-12-05'),day('2026-12-05')),/end/);
 assert.throws(()=>validateCalendarRange(day('2026-12-05'),{kind:'floating',dateTime:'2026-12-06T00:00'}),/kinds/);
 const field=(fieldType,options=[])=>({kind:'field',id:id(7),workspaceId:w,revision:'1',listId:id(1),name:'field',fieldType,options,archived:false});
 for(const [kind,valid,invalid,options] of [
  ['text','text','',[]],['number',1.25,Infinity,[]],['date','2024-02-29','2026-02-29',[]],['boolean',false,'false',[]],
  ['select','A','B',['A']],['multi',['A','B'],['A','A'],['A','B']],['url','https://example.org/a','javascript:alert(1)',[]]
 ]){
  assert.ok(validFieldValue(field(kind,options),valid));assert.ok(!validFieldValue(field(kind,options),invalid));assert.ok(validFieldValue(field(kind,options),null));
 }
 for(const name of ['../a','a/b','a'+String.fromCharCode(92)+'b','..','a'+String.fromCharCode(0)]){
  assert.throws(()=>validateCommand({type:'attachment.create',id:id(8),taskId:id(2),name,size:1,sha256:'a'.repeat(64)}),/invalid attachment/);
 }
});
test('field definitions and attachment identities are immutable across received frames',async()=>use(async(repo)=>{
 const field={kind:'field',id:id(7),workspaceId:w,revision:'1',listId:id(1),name:'Choice',fieldType:'select',options:['A','B'],archived:false};
 const attachment={kind:'attachment',id:id(8),workspaceId:w,revision:'1',taskId:id(2),name:'x.txt',sha256:'a'.repeat(64),size:1,archived:false};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[field,attachment]});
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...field,revision:'2',options:['A']}]}),/immutable field changed/);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...attachment,revision:'2',sha256:'b'.repeat(64)}]}),/immutable attachment changed/);
 assert.equal((await repo.status()).cursor,'1');
}));

test('active and trash indexes follow lifecycle, history only records terminal results',()=>use(async(repo,store)=>{
 const del=await repo.execute(op(1),{type:'task.delete',id:task.id,baseRevision:'1'},at);
 assert.deepEqual(await repo.listActiveTasks(list.id),[]);assert.equal((await repo.listTrash())[0].id,task.id);
 assert.deepEqual(await repo.history(),[]);
 await repo.receiveReceipt(ack(del,'1','2'));
 assert.deepEqual(await repo.history(),[]);
 const deleted={...task,status:'deleted',deletedAt:at,revision:'2'};
 store.failNext();await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[deleted]}),/injected/);
 assert.equal((await repo.history()).length,0);
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[deleted]});
 const restore=await repo.execute(op(2),{type:'task.restore',id:task.id,baseRevision:'2'},at);
 await repo.receiveReceipt(ack(restore,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...task,revision:'3'}]});
 assert.deepEqual(await repo.listTrash(),[]);assert.equal((await repo.listActiveTasks(list.id))[0].id,task.id);
 store.close();store.reopen();
 const page=await repo.history(1);assert.equal(page[0].operation.command.type,'task.delete');
 assert.equal((await repo.history(1,page[0].sequence))[0].operation.command.type,'task.restore');
 assert.equal(page[0].outcome,'confirmed');
 const edit=await repo.execute(op(3),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'conflicting'}},at);
 await repo.receiveReceipt({...ack(edit,'2','3'),status:'conflict',reason:'field-conflict',entityRevision:null});
 await repo.discardRejected();assert.equal((await repo.history()).at(-1).outcome,'conflict');
 assert.equal((await repo.find(task.id)).title,task.title);
}));

const archiveRows=store=>store.transact(canonical([w,d,'1']),'readonly',t=>t.scan(''));
const archiveExpectation=async repo=>{
 const {viewVersion,pendingCount,rejection}=await repo.workspaceContext('summary');
 return {viewVersion,pendingCount,operationId:rejection.operationId};
};
async function seedRejection(repo){
 const request=await repo.execute(op(1),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Local intent'}},at);
 await repo.receiveReceipt({...ack(request,'0',null),status:'conflict',reason:'field-conflict'});
 return archiveExpectation(repo);
}
const appendAfterRejection=repo=>repo.execute(op(2),{type:'task.create',id:id(3),listId:list.id,title:'Later intent',notes:'',priority:0},at);
async function assertStaleArchive(repo,store,expected){
 const before=await archiveRows(store);
 await assert.rejects(repo.discardRejected(expected),{message:'view-changed'});
 assert.deepEqual(await archiveRows(store),before);
}
test('discardRejected rejects a stale view even with the same count and rejected operation',()=>use(async(repo,store)=>{
 const seen=await seedRejection(repo);
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,revision:'2',title:'Remote edit'}]});
 const current=await archiveExpectation(repo);
 assert.notEqual(current.viewVersion,seen.viewVersion);
 assert.deepEqual(current,{...seen,viewVersion:current.viewVersion});
 await assertStaleArchive(repo,store,seen);
}));
test('discardRejected checks the pending count independently after another writer appends',()=>use(async(repo,store)=>{
 const seen=await seedRejection(repo);
 await appendAfterRejection(createV3Repository(store,scope));
 const current=await archiveExpectation(repo);
 assert.equal(current.pendingCount,seen.pendingCount+1);
 assert.equal(current.operationId,seen.operationId);
 await assertStaleArchive(repo,store,{...seen,viewVersion:current.viewVersion});
 assert.equal((await repo.find(id(3))).title,'Later intent');
}));
test('discardRejected requires the rejected head operation, not just a matching view and count',()=>use(async(repo,store)=>{
 await seedRejection(repo);await appendAfterRejection(repo);
 await assertStaleArchive(repo,store,{...await archiveExpectation(repo),operationId:op(2)});
}));
test('discardRejected treats an already archived rejection as stale and preserves the legacy no-argument check',()=>use(async(repo,store)=>{
 const seen=await seedRejection(repo);
 const peer=await openV3Application(store,scope,{},()=>at);
 await peer.discardRejected();await peer.dispose();
 await assertStaleArchive(repo,store,seen);
 await assert.rejects(repo.discardRejected(),/terminal rejection required/);
}));
test('discardRejected rejects malformed expectations without falling back to an unguarded archive',()=>use(async(repo,store)=>{
 const app=await openV3Application(store,scope,{},()=>at);
 const seen=await seedRejection(repo),before=await archiveRows(store);
 for(const invalid of [null,false,[],{},{...seen,extra:true},{...seen,viewVersion:'01'},{...seen,operationId:'bad'},{...seen,operationId:()=>{}},
  ...[0,-1,1.5,'1',Number.MAX_SAFE_INTEGER+1].map(pendingCount=>({...seen,pendingCount}))]){
  await assert.rejects(repo.discardRejected(invalid),{message:/^invalid /});
  await assert.rejects(app.discardRejected(invalid),{message:/^invalid /});
  assert.deepEqual(await archiveRows(store),before);
 }
 await app.dispose();
}));
test('discardRejected captures application input and rechecks it inside the write after a peer append',()=>use(async(repo,store)=>{
 await seedRejection(repo);
 let intercept=false,before,notifications=0;
 // Insert a real peer commit after any preflight reads, just before the archive transaction starts.
 const delayed={async transact(key,mode,work){
  if(intercept&&mode==='readwrite'){
   intercept=false;
   await appendAfterRejection(repo);
   before=await archiveRows(store);
  }
  return store.transact(key,mode,work);
 }};
 const app=await openV3Application(delayed,scope,{},()=>at);
 app.subscribe(()=>notifications++);
 const seen=await archiveExpectation(app);
 intercept=true;
 const pending=app.discardRejected(seen);
 seen.pendingCount++;seen.viewVersion=nextCounter(seen.viewVersion,'cursor');
 await assert.rejects(pending,{message:'view-changed'});
 assert.deepEqual(await archiveExpectation(repo),seen);
 assert.deepEqual(await archiveRows(store),before);
 assert.equal(notifications,0);
 await app.dispose();
}));
test('discardRejected with a fresh confirmation rolls back failed writes and preserves all archive evidence',()=>use(async(repo,store)=>{
 await seedRejection(repo);await appendAfterRejection(repo);
 const seen=await archiveExpectation(repo),{pending}=await repo.status(),before=await archiveRows(store);
 const predictions=before.filter(([k])=>k.startsWith('prediction:'));
 assert.equal(predictions.length,2);
 store.failNext();await assert.rejects(repo.discardRejected(seen),/injected local failure/);
 assert.deepEqual(await archiveRows(store),before);
 await repo.discardRejected(seen);
 const after=await archiveRows(store);
 assert.deepEqual(after.filter(([k])=>k.startsWith('prediction:')),predictions);
 assert.deepEqual(await repo.conflicts(),pending.map((p,i)=>({...p,predicted:[JSON.parse(predictions[i][1])]})));
 assert.deepEqual(await repo.history(),pending.map((p,i)=>({sequence:String(i+1),operation:p.operation,at:p.at,
  receipt:p.receipt,outcome:'conflict',reason:p.receipt?.reason??'queue-discarded',beforeEdit:p.beforeEdit})));
 assert.deepEqual(after.filter(([k])=>k.startsWith('finished:')).map(([k,v])=>[k,JSON.parse(v)]),[['finished:'+op(1),pending[0].receipt]]);
 assert.deepEqual(await repo.find(task.id),task);assert.equal(await repo.find(id(3)),undefined);
 assert.deepEqual((await repo.status()).pending,[]);
 assert.equal(await repo.catalogVersion(),nextCounter(seen.viewVersion,'cursor'));
}));

test('list reorder is complete membership CAS, preserves deleted rows, and releases all participant locks on no-op',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  const b={...task,id:id(3)},deleted={...task,id:id(4),status:'deleted',deletedAt:at};
  await repo.bootstrap({...initial,rows:[list,task,b,deleted]});
  const c={type:'list.reorder',id:list.id,baseRevision:'1',members:[{id:b.id,baseRevision:'1'},{id:task.id,baseRevision:'1'}]};
  await assert.rejects(repo.execute(op(1),{...c,members:c.members.slice(0,1)},at),/list-membership-conflict/);
  const r=await repo.execute(op(1),c,at);assert.deepEqual((await repo.listActiveTasks(list.id)).map(t=>t.id),[b.id,task.id]);
  assert.equal((await repo.listTrash())[0].sortKey,deleted.sortKey);
  await assert.rejects(repo.execute(op(2),{type:'catalog.rename',id:list.id,baseRevision:'1',name:'locked'},at),/batch participant locked/);
  const changes=await repo.listActiveTasks(list.id);
  await repo.receiveReceipt(ack(r,'1','1'));
  await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[changes[0]]}),/incomplete batch confirmation/);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes});
  const noop=await repo.execute(op(2),{...c,members:changes.map(t=>({id:t.id,baseRevision:t.revision}))},at);
  await repo.receiveReceipt(ack(noop,'1','1'));
  await repo.execute(op(3),{type:'catalog.rename',id:list.id,baseRevision:'1',name:'Unlocked'},at);
  assert.equal((await repo.history()).length,2);
 }finally{store.destroy()}
});
test('retry only transient transport errors, preserve immutable operation and avoid duplicate pump',()=>use(async(repo)=>{
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {SyncTransportError}=await import('../../src/services/v3/transport.ts');
 const request=await repo.execute(op(1),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'retry'}},at);
 let attempts=0;const delays=[],calls=[];
 const transport={async push(o){calls.push(o);if(++attempts<3)throw new SyncTransportError('lost',true,503);return ack(o,'1','2')},async pull(cursor){return {status:'ok',head:'1',commits:cursor==='0'?[{workspaceId:w,from:'0',to:'1',changes:[{...task,title:'retry',revision:'2'}]}]:[]}},async ack(){},async bootstrap(){throw Error('unexpected')}};
 const engine=createSyncEngine(repo,transport,{sleep:async ms=>{delays.push(ms)},random:()=>0});
 const a=engine.sync(),b=engine.sync();assert.equal(a,b);await a;assert.deepEqual(calls,[request,request,request]);assert.deepEqual(delays,[250,500]);
 assert.equal((await repo.history())[0].outcome,'confirmed');
 let denied=0;const bad=createSyncEngine(repo,{...transport,async pull(){denied++;throw new SyncTransportError('403',false,403)}},{sleep:async()=>{throw Error('unexpected retry')}});
 await assert.rejects(bad.sync(),/403/);assert.equal(denied,1);
}));

test('undo records only changed edit fields and stages a new exact revision command',()=>use(async(repo)=>{
 const req=await repo.execute(op(1),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'edited',priority:0}},at);
 await repo.receiveReceipt(ack(req,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'edited',revision:'2'}]});
 const h=(await repo.history())[0];assert.deepEqual(h.beforeEdit,{title:'Task'});
 const undo=await repo.prepareUndoEdit(h.sequence);assert.deepEqual(undo,{type:'task.undoEdit',id:task.id,baseRevision:'2',originalOperationId:op(1),patch:{title:'Task'}});
 const req2=await repo.execute(op(2),undo,at);assert.equal((await repo.find(task.id)).title,'Task');
 await assert.rejects(repo.prepareUndoEdit(h.sequence),/unchanged confirmed/);
 await repo.receiveReceipt(ack(req2,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...task,revision:'3'}]});
 await assert.rejects(repo.prepareUndoEdit(h.sequence),/unchanged confirmed/);
 assert.equal((await repo.history()).at(-1).beforeEdit,null);
}));
test('native adapter splits large write sets and never publishes an incomplete batch',async()=>{
 const {createV3NativeStore}=await import('../../src/services/v3/native-sqlite.ts');
 const live=new Map(),calls=[];let version='0',stage=null,fail=false;
 const invoke=async(cmd,args)=>{
  if(cmd==='native_v3_read'){
   if(args.expected!==null&&args.expected!==version)throw Error('CAS');
   return {version,rows:args.exact!==null?(live.has(args.exact)?[[args.exact,live.get(args.exact)]]:[]):args.prefix===null?[]:[...live].filter(([k])=>k.startsWith(args.prefix)&&(!args.after||k>args.after)).slice(0,args.limit??Infinity)};
  }
  calls.push(args.batch?.action??'commit');
  if(args.batch?.action==='abort'){stage=null;return 'aborted'}
  if(args.expected!==version)throw Error('CAS');
  if(args.batch?.action==='append'){
   if(args.batch.offset===0)stage={id:args.batch.id,total:args.batch.total,writes:[]};
   if(fail&&args.batch.offset>0)throw Error('injected chunk failure');
   assert.equal(stage.id,args.batch.id);assert.equal(stage.writes.length,args.batch.offset);stage.writes.push(...args.writes);
   assert.equal(live.size,0);return 'staged';
  }
  const writes=args.batch?.action==='finish'?stage.writes:args.writes;
  if(stage)assert.equal(writes.length,stage.total);
  for(const {key,body} of writes){if(body===null)live.delete(key);else live.set(key,body)}
  stage=null;version=String(Number(version)+1);return version;
 };
 const store=createV3NativeStore('guest',invoke,'fixture-lease');
 const work=()=>store.transact(canonical([w,d,'1']),'readwrite',async tx=>{for(let i=0;i<2200;i++)await tx.put('view:'+i,'1')});
 fail=true;await assert.rejects(work(),/chunk failure/);assert.equal(live.size,0);assert.equal(stage,null);assert.deepEqual(calls,['append','append','abort']);
 fail=false;await work();assert.equal(live.size,2200);assert.deepEqual(calls.slice(-4),['append','append','append','finish']);
});
test('older development local format is not silently opened or overwritten',async()=>{
 const store=sqliteFixture();try{
  await store.transact(canonical([w,d,'1']),'readwrite',tx=>tx.put('meta',JSON.stringify({cursor:'0',sequence:'0'})));
  const repo=createV3Repository(store,scope);
  await assert.rejects(repo.isInitialized(),/unsupported V3 local format/);
  await assert.rejects(repo.bootstrap(initial),/unsupported V3 local format/);
 }finally{store.destroy()}
});
test('stable task pages restart on local optimistic changes even when server cursor is unchanged',()=>use(async(repo)=>{
 for(let n=3;n<=5;n++)await repo.execute(op(n),{type:'task.create',id:id(n),listId:list.id,title:'task '+n,notes:'',priority:0},at);
 const query={kind:'list',listId:list.id};
 const first=await repo.taskPage(query,2);assert.equal(first.status,'ok');assert.equal(first.rows.length,2);assert.ok(first.next);
 const second=await repo.taskPage(query,2,first.next);assert.equal(second.status,'ok');assert.deepEqual(second.rows.map(t=>t.id),[id(4),id(5)]);assert.equal(second.next,null);
 await repo.execute(op(6),{type:'task.delete',id:id(3),baseRevision:'1'},at);
 const old=await repo.taskPage(query,2,first.next);assert.equal(old.status,'restart');assert.equal((await repo.status()).cursor,'0');
 const fresh=await repo.taskPage(query,2);assert.deepEqual(fresh.rows.map(t=>t.id),[id(2),id(4)]);
 const trash=await repo.taskPage({kind:'trash'},2);assert.deepEqual(trash.rows.map(t=>t.id),[id(3)]);
}));
test('large multi-entity outbox records contain bounded references and retain full conflict evidence',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),tasks=Array.from({length:25},(_,i)=>({...task,id:id(i+2),notes:'large text '.repeat(9000)}));
  await repo.bootstrap({...initial,rows:[list,...tasks]});
  const command={type:'task.completeBatch',id:tasks[0].id,baseRevision:'1',others:tasks.slice(1).map(t=>({id:t.id,baseRevision:'1'}))};
  const r=await repo.execute(op(1),command,at);
  const records=await store.transact(canonical([w,d,'1']),'readonly',async tx=>({outbox:await tx.scan('outbox:'),predictions:await tx.scan('prediction:')}));
  assert.ok(records.outbox[0][1].length<16000);assert.equal(records.predictions.length,25);
  assert.ok(records.predictions.reduce((n,[,body])=>n+body.length,0)>2000000);
  await repo.receiveReceipt({...ack(r,'0','2'),status:'conflict',entityRevision:null,reason:'revision-conflict'});
  await repo.discardRejected();
  const conflicts=await repo.conflicts();assert.equal(conflicts[0].predicted.length,25);
  assert.equal(conflicts[0].predicted[0].notes,tasks[0].notes);
  assert.equal((await repo.find(tasks[0].id)).status,'pending');
 }finally{store.destroy()}
});

test('task workspace and detail query one revision, pagination is bound to query and lifecycle',()=>use(async(repo)=>{
 const page=await repo.taskWorkspace(null,1);
 assert.equal(page.selectedList.id,list.id);assert.equal(page.page.rows[0].id,task.id);assert.equal(page.pendingCount,0);
 const detail=await repo.taskDetail(task.id);
 assert.equal(detail.viewVersion,page.viewVersion);assert.equal(detail.list.id,list.id);
 await repo.execute(op(3),{type:'task.create',id:id(3),listId:list.id,title:'second',notes:'',priority:0},at);
 const p=await repo.taskWorkspace(null,1);
 await assert.rejects(repo.taskPage({kind:'trash'},1,p.page.next),/invalid page token/);
 await repo.execute(op(4),{type:'task.delete',id:task.id,baseRevision:'1'},at);
 const trash=await repo.taskWorkspace({kind:'trash'},1);
 assert.equal(trash.page.rows[0].id,task.id);assert.equal(trash.pendingCount,2);
 assert.equal((await repo.taskDetail(task.id)).task.status,'deleted');
}));
test('task detail includes only assigned tags from the same view and follows tag changes',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  const chosen={kind:'tag',id:id(70),workspaceId:w,revision:'1',name:'Chosen'};
  const other={...chosen,id:id(71),name:'Other'};
  await repo.bootstrap({...initial,rows:[list,{...task,tagIds:[chosen.id]},chosen,other]});
  const first=await repo.taskDetail(task.id);
  assert.deepEqual(first.assignedTags,[chosen]);
  assert.equal(first.viewVersion,(await repo.taskOrganization(task.id)).viewVersion);
  await repo.execute(op(1),{type:'task.organize',id:task.id,baseRevision:'1',listId:task.listId,sectionId:null,parentId:null,tagIds:[other.id],dependsOn:[],sortKey:task.sortKey},at);
  const next=await repo.taskDetail(task.id);
  assert.notEqual(next.viewVersion,first.viewVersion);
  assert.deepEqual(next.assignedTags,[other]);
  assert.deepEqual(next.task.tagIds,[other.id]);
 }finally{store.destroy()}
});
test('application disposal fences stale callbacks and waits for in-flight durable actions',()=>use(async(repo,store)=>{
 const transport={bootstrap(){throw Error('unexpected')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,transport,()=>at);
 let called=0;app.subscribe(()=>called++);
 const pending=app.execute({type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'last edit'}},op(1));
 const closed=app.dispose();await assert.rejects(app.execute({type:'task.delete',id:task.id,baseRevision:'2'},op(2)),/closed/);
 await Promise.all([pending,closed]);assert.equal(called,0);assert.equal((await repo.find(task.id)).title,'last edit');assert.equal((await repo.status()).pending.length,1);
 await assert.rejects(app.taskDetail(task.id),/closed/);
}));
test('V3 UI intents preserve unrelated relationships and time semantics',async()=>{
 const {editTask,moveTask,scheduleTask,taskTiming,taskFields}=await import('../../src/features/tasks/v3/task-intents.ts');
 const row={...task,tagIds:[id(3)],dependsOn:[id(4)],parentId:id(5),sectionId:id(6),start:{kind:'zoned',dateTime:'2026-12-05T09:00',timeZone:'Asia/Tokyo',timestamp:'2026-12-05T00:00:00.000Z'}};
 assert.equal(editTask(row,taskFields(row)),null);
 assert.deepEqual(editTask(row,{...taskFields(row),notes:'changed'}).patch,{notes:'changed'});
 const move=moveTask(row,id(7));assert.deepEqual(move.tagIds,row.tagIds);assert.deepEqual(move.dependsOn,row.dependsOn);assert.equal(move.parentId,row.parentId);assert.equal(move.sectionId,null);
 assert.deepEqual(scheduleTask(row,{...taskTiming(row),durationMinutes:45}).start,row.start);
});
test('workspace summary reads only the queue head and preserves count atomically across failure and recovery',async()=>{
 const store=sqliteFixture();const scans=[];
 try{
  const instrument={transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,scan:(prefix,limit,after)=>{scans.push([prefix,limit]);return tx.scan(prefix,limit,after)}}))};
  const repo=createV3Repository(instrument,scope);await repo.bootstrap(initial);
  for(let n=10;n<40;n++)await repo.execute(op(n),{type:'task.create',id:id(n),listId:list.id,title:'queued '+n,notes:'',priority:0},at);
  scans.length=0;
  assert.equal((await repo.taskWorkspace(null,2)).pendingCount,30);
  assert.deepEqual(scans.filter(([p])=>p==='outbox:'),[['outbox:',1]]);
  scans.length=0;assert.equal((await repo.syncState()).pendingCount,30);assert.deepEqual(scans,[['outbox:',1]]);
  const first=await repo.nextPush(),row=await repo.find(id(10));await repo.receiveReceipt(ack(first,'1','1'));
  store.failNext();await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[row]}),/injected/);
  assert.equal((await repo.taskWorkspace(null,2)).pendingCount,30);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[row]});
  assert.equal((await repo.taskWorkspace(null,2)).pendingCount,29);
  store.close();store.reopen();assert.equal((await repo.status()).pending.length,29);
  const second=await repo.nextPush();await repo.receiveReceipt({...ack(second,'1','1'),status:'conflict',entityRevision:null,reason:'revision-conflict'});
  await repo.discardRejected();assert.equal((await repo.taskWorkspace(null,2)).pendingCount,0);
  // Corruption is detected, not repaired by dropping pending work.
  await store.transact(canonical([w,d,'1']),'readwrite',async tx=>{const m=JSON.parse(await tx.get('meta'));await tx.put('meta',JSON.stringify({...m,pendingCount:1}))});
  await assert.rejects(repo.taskWorkspace(null,2),/outbox count mismatch/);
  await assert.rejects(repo.isInitialized(),/outbox count mismatch/);
 }finally{store.destroy()}
});

test('workspace context uses one fenced list window or only queue state, never reading tasks or their children',async()=>{
 const store=sqliteFixture(),scans=[],gets=[];
 try{
  const instrument={transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,
   get:k=>{gets.push(k);return tx.get(k)},
   scan:(prefix,limit,after)=>{scans.push([prefix,limit]);return tx.scan(prefix,limit,after)}
  }))};
  const repo=createV3Repository(instrument,scope);
  const lists=Array.from({length:101},(_,i)=>({...list,id:id(100+i),name:'清单 '+i}));
  const checklist={kind:'checklist',id:id(210),workspaceId:w,revision:'1',taskId:task.id,text:'不应读取',done:false,sortKey:'1000000000000000'};
  await repo.bootstrap({...initial,rows:[...initial.rows,...lists,checklist]});
  const full=await repo.taskWorkspace(null,50);
  const {viewVersion,cursor,pendingCount,rejection}=full;
  const status={viewVersion,cursor,pendingCount,rejection};
  const reset=()=>{scans.length=0;gets.length=0};
  reset();
  assert.deepEqual(await repo.workspaceContext('summary'),{...status,lists:[],nextList:null});
  assert.deepEqual(scans,[['outbox:',1]]);assert.equal(gets.filter(k=>k.startsWith('view:')).length,0);
  reset();
  assert.deepEqual(await repo.workspaceContext('catalog'),{...status,lists:full.lists,nextList:full.nextList});
  assert.deepEqual(scans,[['view-kind:list:',101],['outbox:',1]]);
  assert.equal(gets.filter(k=>k.startsWith('view:')).length,101);
  assert.ok(!gets.includes('view:'+task.id)&&!gets.includes('view:'+checklist.id));
  const tail=await repo.workspaceContext('catalog',full.nextList);
  assert.deepEqual(tail.lists,lists.slice(-2));assert.equal(tail.nextList,null);
  await assert.rejects(repo.workspaceContext('catalog',task.id),/anchor/);
  await assert.rejects(repo.workspaceContext('summary',full.nextList),/invalid workspace context/);
  await assert.rejects(repo.workspaceContext('lists'),/invalid workspace context/);
  await repo.execute(op(10),{type:'task.create',id:id(310),listId:list.id,title:'冲突',notes:'',priority:0},at);
  const request=await repo.nextPush();
  await repo.receiveReceipt({...ack(request,'0','1'),status:'conflict',entityRevision:null,reason:'revision-conflict'});
  const current=await repo.workspaceContext('summary');
  assert.notEqual(current.viewVersion,viewVersion);assert.equal(current.pendingCount,1);
  assert.deepEqual(current.rejection,{operationId:op(10),reason:'revision-conflict'});
  assert.deepEqual(current.rejection,(await repo.taskWorkspace(null)).rejection);
 }finally{store.destroy()}
});

test('workspace context cancellation stops before body or queue lookup even when the list index already returned',async()=>{
 const store=sqliteFixture(),controller=new AbortController(),reason=Error('closed workspace');
 let bodies=0,queue=0;
 try{
  const repo=createV3Repository(store,scope);await repo.bootstrap(initial);
  const observed=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,
   async get(k){if(k.startsWith('view:'))bodies++;return tx.get(k)},
   async scan(prefix,...args){
    const rows=await tx.scan(prefix,...args);
    if(prefix==='view-kind:list:')controller.abort(reason);
    if(prefix==='outbox:')queue++;
    return rows;
   }
  }))},scope);
  await assert.rejects(observed.workspaceContext('catalog',undefined,controller.signal),e=>e===reason);
  await assert.rejects(observed.workspaceContext('summary',undefined,controller.signal),e=>e===reason);
  assert.equal(bodies,0);assert.equal(queue,0);
  assert.equal((await observed.workspaceContext('catalog')).lists[0].id,list.id);
 }finally{store.destroy()}
});

test('browse views distinguish local dates, zoned instants and completion state',async()=>{
 const {browseMatcher,validateTaskQuery}=await import('../../src/core/v3/task-query.ts');
 const q={kind:'browse',view:'today',day:'2026-12-06',timeZone:'Asia/Tokyo',text:'',priority:null,listId:null,tagId:null};
 const dated=(date)=>({...task,start:{kind:'date',date}});
 assert.ok(browseMatcher(q)(dated('2026-12-05')));assert.ok(browseMatcher(q)(dated('2026-12-06')));assert.ok(!browseMatcher(q)(dated('2026-12-07')));
 assert.ok(browseMatcher({...q,view:'upcoming'})(dated('2026-12-13')));assert.ok(!browseMatcher({...q,view:'upcoming'})(dated('2026-12-14')));
 const late={...task,start:{kind:'instant',timestamp:'2026-12-05T16:00:00.000Z'}};
 assert.ok(!browseMatcher({...q,view:'overdue'})(late));assert.ok(browseMatcher({...q,view:'overdue',timeZone:'UTC'})(late));
 assert.ok(browseMatcher({...q,view:'someday'})(task));
 assert.ok(browseMatcher({...q,view:'completed'})({...task,status:'completed'}));assert.ok(!browseMatcher({...q,view:'all'})({...task,status:'completed'}));
 assert.ok(!browseMatcher({...q,view:'all'})({...task,status:'deleted'}));
 assert.ok(browseMatcher({...q,view:'all',text:'CAFÉ',priority:2,tagId:id(3)})({...task,title:'Cafe\u0301',priority:2,tagIds:[id(3)]}));
 assert.throws(()=>validateTaskQuery({...q,timeZone:'Invalid/Zone'}),/time zone/);
 assert.throws(()=>validateTaskQuery({...q,day:'2026-02-30'}),/invalid task query/);
});
test('sparse browse is bounded, empty intermediate pages continue, and changed view invalidates token',async()=>{
 const store=sqliteFixture(),scans=[];
 try{
  const instrument={transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,scan:(prefix,limit,after)=>{scans.push([prefix,limit]);return tx.scan(prefix,limit,after)}}))};
  const repo=createV3Repository(instrument,scope);
  const rows=Array.from({length:450},(_,i)=>({...task,id:id(i+2),title:i===205||i===449?'Needle':'ordinary'}));
  await repo.bootstrap({...initial,rows:[list,...rows]});scans.length=0;
  const q={kind:'browse',view:'all',day:'2026-12-06',timeZone:'UTC',text:'needle',priority:null,listId:null,tagId:null};
  const a=await repo.taskPage(q,1);assert.equal(a.rows.length,0);assert.equal(a.examined,200);assert.ok(a.next);
  const b=await repo.taskPage(q,1,a.next);assert.deepEqual(b.rows.map(r=>r.id),[id(207)]);assert.ok(b.next);
  let token=b.next,found=[];
  while(token){const p=await repo.taskPage(q,1,token);assert.ok(p.examined<=200);found.push(...p.rows);token=p.next}
  assert.deepEqual(found.map(r=>r.id),[id(451)]);
  assert.ok(scans.filter(([p])=>p==='view-active:').every(([,limit])=>limit===201));
  await assert.rejects(repo.taskPage({...q,text:'different'},1,a.next),/invalid page token/);
  await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'Needle'}},at);
  assert.equal((await repo.taskPage(q,1,a.next)).status,'restart');
 }finally{store.destroy()}
});
test('view-fenced writes cannot act on stale selection even with unchanged task revision',()=>use(async(repo,store)=>{
 const p=await repo.taskWorkspace(null,10);
 const unrelated={type:'tag.create',id:id(5),name:'Tag'};
 await repo.execute(op(1),unrelated,at);
 const c={type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'stale'}};
 await assert.rejects(repo.execute(op(2),c,at,'application',p.viewVersion),/view-changed/);
 assert.equal((await repo.find(task.id)).title,task.title);
 const next=await repo.taskWorkspace(null,10);
 await repo.execute(op(2),c,at,'application',next.viewVersion);
 assert.equal((await repo.find(task.id)).title,'stale');
}));
test('organization query retains linked rows beyond directory cap and atomic batch intents retain revisions',async()=>{
 const {organizeTask,completeSelected,reorderList}=await import('../../src/features/tasks/v3/task-intents.ts');
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  const tags=Array.from({length:101},(_,i)=>({kind:'tag',id:id(100+i),workspaceId:w,revision:'1',name:'tag '+i}));
  const second={...task,id:id(3),title:'Second'};
  const first={...task,tagIds:[tags.at(-1).id],dependsOn:[second.id]};
  await repo.bootstrap({...initial,rows:[list,first,second,...tags]});
  const org=await repo.taskOrganization(task.id);assert.equal(org.tags.length,100);assert.ok(org.tagsTruncated);assert.ok(org.related.some(r=>r.id===tags.at(-1).id));
  assert.equal((await repo.taskOrganization(task.id,org.nextTag)).tags[0].id,tags.at(-1).id);
  const patch=organizeTask(first,{parentId:second.id});assert.deepEqual(patch.dependsOn,[second.id]);assert.deepEqual(patch.tagIds,first.tagIds);
  const context=await repo.reorderContext(list.id);assert.ok(context.complete);
  assert.deepEqual(reorderList(list,[second,first]).members.map(m=>m.id),[second.id,first.id]);
  const batch=completeSelected([first,second]);assert.equal(batch.type,'task.completeBatch');
  store.failNext();await assert.rejects(repo.execute(op(1),batch,at,'application',context.viewVersion),/injected/);
  assert.equal((await repo.find(first.id)).status,'pending');assert.equal((await repo.find(second.id)).status,'pending');
  await repo.execute(op(1),batch,at,'application',context.viewVersion);
  assert.equal((await repo.find(first.id)).status,'completed');assert.equal((await repo.find(second.id)).status,'completed');
 }finally{store.destroy()}
});

test('module reads resolve exact-day habit and active focus outside first catalog page',async()=>{
 const store=sqliteFixture(),scans=[];
 try{
  const instrument={transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,scan:(prefix,limit,after)=>{scans.push([prefix,limit]);return tx.scan(prefix,limit,after)}}))};
  const repo=createV3Repository(instrument,scope);
  const habits=Array.from({length:51},(_,i)=>({kind:'habit',id:id(100+i),workspaceId:w,revision:'1',name:'Habit '+i,mode:'binary',unit:'',target:1,archived:false}));
  const checkin={kind:'checkin',id:id(200),workspaceId:w,revision:'1',habitId:habits[0].id,day:'2026-12-05',amount:1};
  const sessions=Array.from({length:51},(_,i)=>({kind:'focus',id:id(300+i),workspaceId:w,revision:'1',ownerDeviceId:d,taskId:null,startedAt:at,endedAt:i===50?null:'2026-12-05T00:01:00.000Z',status:i===50?'running':'finished'}));
  await repo.bootstrap({...initial,rows:[list,task,...habits,checkin,...sessions]});
  scans.length=0;
  const first=await repo.modulePage('habit','2026-12-05');
  assert.equal(first.rows.length,50);assert.deepEqual(first.checkins,[checkin]);assert.deepEqual(first.habitWeek,[checkin]);assert.ok(first.next);
  const nextDay=await repo.modulePage('habit','2026-12-06');assert.equal(nextDay.checkins.length,0);assert.deepEqual(nextDay.habitWeek,[checkin]);
  assert.equal((await repo.modulePage('habit','2026-12-05',first.next)).rows[0].id,habits[50].id);
  const focus=await repo.modulePage('focus','2026-12-05');
  assert.equal(focus.running.id,sessions[50].id);assert.ok(!focus.rows.some(r=>r.id===focus.running.id));
  assert.ok(scans.every(([prefix,limit])=>(prefix.startsWith('view-kind:')&&limit<=101)||(prefix==='view-focus:'&&limit<=51)));
  const month=await repo.habitMonth(habits[0].id,'2026-12',first.viewVersion);assert.equal(month.status,'ok');assert.equal(month.month,'2026-12');assert.deepEqual(month.records,[checkin]);
  assert.deepEqual((await repo.habitMonth(habits[0].id,'2026-11',first.viewVersion)).records,[]);
  assert.equal((await repo.habitMonth(habits[0].id,'2026-12','999')).status,'restart');
  await assert.rejects(repo.habitMonth(habits[0].id,'2026-13',first.viewVersion),/invalid habit month/);
  await assert.rejects(repo.modulePage('habit','2026-02-30'),/invalid module query/);
  await assert.rejects(repo.modulePage('habit','2026-12-05',sessions[0].id),/invalid page anchor/);
  await repo.execute(op(1),{type:'habit.correct',id:checkin.id,baseRevision:'1',amount:0},at,'application',first.viewVersion);
  await assert.rejects(repo.execute(op(2),{type:'focus.cancel',id:focus.running.id,baseRevision:'1',endedAt:at},at,'application',focus.viewVersion),/view-changed/);
  assert.equal((await repo.modulePage('habit','2026-12-05')).checkins[0].amount,0);
 }finally{store.destroy()}
});
test('planner display preferences and work-hour templates share injected storage without changing task data',async()=>{
 const {readPlannerPreferences,writePlannerPreferences,plannerVisibleHours,readWorkHours,saveWorkHours,deleteWorkHours,PLANNER_PREFS_KEY,WORK_HOURS_KEY}=await import('../../src/core/planner-preferences.js');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const storage=memoryPreferences(),separate=memoryPreferences(),initial=readPlannerPreferences(storage);
 const next=writePlannerPreferences(storage,{...initial,workStart:'08:30',workEnd:'21:30',hourHeight:80,visual:false});
 assert.deepEqual(readPlannerPreferences(storage),next);assert.deepEqual(readPlannerPreferences(separate),initial);
 assert.deepEqual(plannerVisibleHours(next,[]),{start:8,end:22});
 assert.deepEqual(plannerVisibleHours(next,[{time:'06:15',endTime:'23:15'}]),{start:6,end:24});
 assert.deepEqual(plannerVisibleHours({...next,allHours:true},[]),{start:0,end:24});
 const raw=storage.getItem(PLANNER_PREFS_KEY);
 assert.throws(()=>writePlannerPreferences(storage,{...next,workStart:'22:00'}),/结束时间/);assert.equal(storage.getItem(PLANNER_PREFS_KEY),raw);
 const failure={...storage,setItem(){throw Error('storage failure')}};assert.throws(()=>writePlannerPreferences(failure,{...next,visual:true}),/storage failure/);assert.equal(storage.getItem(PLANNER_PREFS_KEY),raw);
 assert.deepEqual(saveWorkHours(storage,'  Late  ','11:00','20:00'),[{name:'Late',start:'11:00',end:'20:00'}]);
 assert.throws(()=>saveWorkHours(storage,'Late','09:00','18:00'),/已存在/);assert.deepEqual(readWorkHours(separate),[]);
 assert.deepEqual(deleteWorkHours(storage,'Late'),[]);
 storage.setItem(WORK_HOURS_KEY,'not-json');assert.throws(()=>saveWorkHours(storage,'New','09:00','18:00'));assert.equal(storage.getItem(WORK_HOURS_KEY),'not-json');
});
test('planning agenda preserves bounded continuation and explicit placement semantics',async()=>{
 const {agendaScheduleCommand}=await import('../../src/core/v3/plan-blocks.ts');
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),day='2026-12-09',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dated={...task,id:id(710),title:'Date only',start:{kind:'date',date:day}};
  const timed={...task,id:id(711),title:'Timed',start:{kind:'floating',dateTime:day+'T10:00'}};
  const absent={...task,id:id(712),title:'Unscheduled',deadline:{kind:'date',date:'2026-12-11'}};
  const others=Array.from({length:101},(_,i)=>({...task,id:id(1000+i),title:'Other date '+i,start:{kind:'date',date:'2026-12-10'},sortKey:(BigInt(i+1)*1000000n).toString(16).padStart(16,'0')}));
  await repo.bootstrap({...initial,rows:[list,...others,dated,timed,absent]});
  const query={kind:'browse',view:'all',day,timeZone:zone,text:'',priority:null,listId:null,tagId:null};
  const first=await repo.planningAgenda(query,'all');
  assert.equal(first.status,'ok');assert.equal(first.rows.length,0);assert.ok(first.next);
  const second=await repo.planningAgenda(query,'all',first.next);
  assert.deepEqual(new Set(second.rows.map(r=>r.id)),new Set([dated.id,absent.id]));assert.equal(second.viewVersion,first.viewVersion);
  const unscheduled=await repo.planningAgenda({...query,view:'someday'},'undated');assert.deepEqual(unscheduled.rows.map(r=>r.id),[absent.id]);
  assert.throws(()=>agendaScheduleCommand(timed,day,'09:00',zone),/不可安排/);
  assert.throws(()=>agendaScheduleCommand({...absent,plan:{minutes:30,segments:[],locked:true}},day,'09:00',zone),/已锁定/);
  assert.throws(()=>agendaScheduleCommand(absent,'2026-02-30','',zone),/无效安排日期/);
  assert.throws(()=>agendaScheduleCommand(absent,day,'25:00',zone),/不能唯一解析/);
  assert.equal(agendaScheduleCommand(dated,day,'',zone),null);
  const command=agendaScheduleCommand(absent,day,'09:00',zone);
  await repo.execute(op(1),command,at,'application',second.viewVersion);
  const placed=await repo.find(absent.id);assert.deepEqual(placed.start,{kind:'floating',dateTime:day+'T09:00'});assert.deepEqual(placed.deadline,absent.deadline);assert.equal(placed.durationMinutes,absent.durationMinutes);
  assert.equal((await repo.planningAgenda(query,'all',first.next)).status,'restart');
 }finally{store.destroy()}
});
test('focus task picker fences pending candidates, pagination and selected-task lookup',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  const pending=Array.from({length:52},(_,i)=>({...task,id:id(800+i),title:'Pending '+i,sortKey:(BigInt(i+1)*1000000n).toString(16).padStart(16,'0')}));
  const chosen=pending[51],complete={...task,id:id(899),title:'Completed',status:'completed',completedAt:at};
  await repo.bootstrap({...initial,rows:[list,...pending,complete]});
  const query={kind:'browse',view:'all',day:'2026-12-09',timeZone:'Asia/Tokyo',text:'',priority:null,listId:null,tagId:null};
  const first=await repo.focusTaskPicker(query,chosen.id);
  assert.equal(first.status,'ok');assert.equal(first.rows.length,50);assert.ok(first.next);assert.equal(first.selected.id,chosen.id);
  assert.ok(first.rows.every(r=>r.status==='pending'));
  const second=await repo.focusTaskPicker(query,chosen.id,first.next);assert.equal(second.rows.length,2);assert.equal(second.next,null);
  const searched=await repo.focusTaskPicker({...query,text:'Pending 51'},null);assert.deepEqual(searched.rows.map(r=>r.id),[chosen.id]);
  assert.equal((await repo.focusTaskPicker(query,complete.id)).selected,null);
  await repo.execute(op(1),{type:'task.complete',id:chosen.id,baseRevision:'1'},at,'application',first.viewVersion);
  assert.equal((await repo.focusTaskPicker(query,chosen.id,first.next)).status,'restart');
  assert.equal((await repo.focusTaskPicker(query,chosen.id)).selected,null);
 }finally{store.destroy()}
});
test('task group page keeps selected section across bounded mixed-list catalog pages',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),other={...list,id:id(9),name:'Other'};
  const sections=Array.from({length:101},(_,i)=>({kind:'section',id:id(100+i),workspaceId:w,revision:'1',name:'Group '+i,listId:i===0||i===100?list.id:other.id}));
  const chosen=sections[100];
  await repo.bootstrap({...initial,rows:[list,other,{...task,sectionId:chosen.id},...sections]});
  const first=await repo.taskGroupPage(task.id);
  assert.deepEqual(first.sections,[sections[0],chosen]);assert.equal(first.nextSection,sections[99].id);
  const second=await repo.taskGroupPage(task.id,first.nextSection);
  assert.deepEqual(second.sections,[chosen]);assert.equal(second.nextSection,null);assert.equal(second.viewVersion,first.viewVersion);
  await assert.rejects(repo.taskGroupPage(task.id,task.id),/invalid page anchor/);
  await repo.execute(op(1),{type:'task.organize',id:task.id,baseRevision:'1',listId:list.id,sectionId:sections[0].id,parentId:null,tagIds:[],dependsOn:[],sortKey:task.sortKey},at,'application',first.viewVersion);
  const next=await repo.taskGroupPage(task.id,first.nextSection);
  assert.notEqual(next.viewVersion,first.viewVersion);assert.equal(next.task.sectionId,sections[0].id);assert.deepEqual(next.sections,[chosen,sections[0]]);
 }finally{store.destroy()}
});
test('task extensions preserve historical field values across lists and page boundaries',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),other={...list,id:id(9),name:'Other'};
  const fields=Array.from({length:51},(_,i)=>({kind:'field',id:id(100+i),workspaceId:w,revision:'1',name:'Field '+i,fieldType:'text',listId:other.id,options:[],archived:false}));
  const value={kind:'field-value',id:id(200),workspaceId:w,revision:'1',taskId:task.id,fieldId:fields[50].id,value:'Historical'};
  const reminder={kind:'reminder',id:id(201),workspaceId:w,revision:'1',taskId:task.id,when:{kind:'floating',dateTime:'2026-12-05T09:00'},enabled:true};
  const attachment={kind:'attachment',id:id(202),workspaceId:w,revision:'1',taskId:task.id,name:'proof.txt',size:5,sha256:'a'.repeat(64),archived:false};
  await repo.bootstrap({...initial,rows:[list,other,task,...fields,value,reminder,attachment]});
  const first=await repo.taskExtensions(task.id);
  assert.equal(first.fields.length,0);assert.ok(first.nextField);
  assert.deepEqual(first.reminders,[reminder]);assert.deepEqual(first.attachments,[attachment]);
  const schedule=await repo.taskSchedule(task.id),resources=await repo.taskResources(task.id);
  assert.equal(schedule.viewVersion,first.viewVersion);assert.equal(resources.viewVersion,first.viewVersion);
  assert.deepEqual(schedule.reminders,first.reminders);assert.deepEqual(resources.attachments,first.attachments);
  assert.equal(Object.hasOwn(schedule,'fields'),false);assert.equal(Object.hasOwn(resources,'reminders'),false);
  assert.deepEqual({...schedule,...resources},first);
  const next=await repo.taskExtensions(task.id,undefined,first.nextField);
  assert.deepEqual(next.fields,[fields[50]]);assert.deepEqual(next.values,[value]);
  await assert.rejects(repo.execute(op(1),{type:'field-value.edit',id:value.id,baseRevision:'1',fieldRevision:'1',value:'wrong list'},at),/field-not-active/);
  await repo.execute(op(2),{type:'reminder.edit',id:reminder.id,baseRevision:'1',when:reminder.when,enabled:false},at,'application',next.viewVersion);
  assert.equal((await repo.taskExtensions(task.id)).reminders[0].enabled,false);
 }finally{store.destroy()}
});
test('completion instance advancement respects series end and is atomic with successor',async()=>{
 const {advanceCommand}=await import('../../src/features/tasks/v3/TaskExtensions.tsx');
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope);
  const series={kind:'series',id:id(90),workspaceId:w,revision:'1',listId:list.id,title:'Repeat',notes:'',priority:0,frequency:'completion',interval:2,startsOn:'2026-12-05',endsOn:'2026-12-09',archived:false};
  const instance={...task,title:'Repeat',start:{kind:'date',date:'2026-12-05'},occurrence:{seriesId:series.id,day:'2026-12-05',ruleRevision:'1',mode:'completion',previousId:null,completedOn:null}};
  await repo.bootstrap({...initial,rows:[list,series,instance]});
  const ext=await repo.taskExtensions(instance.id);
  const command=advanceCommand(ext,'2026-12-06',()=>id(91));assert.equal(command.nextId,id(91));
  assert.equal(advanceCommand(ext,'2026-12-08',()=>id(91)).nextId,null);
  assert.equal(advanceCommand({...ext,series:{...series,archived:true}},'2026-12-06',()=>id(91)).nextId,null);
  store.failNext();await assert.rejects(repo.execute(op(1),command,at,'application',ext.viewVersion),/injected/);
  assert.equal((await repo.find(instance.id)).status,'pending');assert.equal(await repo.find(id(91)),undefined);
  await repo.execute(op(1),command,at,'application',ext.viewVersion);
  const successor=await repo.find(id(91));assert.equal(successor.occurrence.day,'2026-12-08');assert.equal(successor.occurrence.previousId,instance.id);
  assert.equal((await repo.find(instance.id)).status,'completed');
 }finally{store.destroy()}
});

test('permanent retirement replaces deleted task with content-free identity, fences resurrection and survives restart',()=>use(async(repo,store)=>{
 const deleted={...task,status:'deleted',revision:'2',deletedAt:at};
 const marker={kind:'task-tombstone',id:task.id,workspaceId:w,revision:'3'};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[marker]}),/invalid task retirement/);
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[deleted]});
 assert.equal((await repo.listTrash()).length,1);
 store.failNext();await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]}),/injected/);
 assert.deepEqual(await repo.find(task.id),deleted);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]});
 assert.deepEqual(await repo.find(task.id),marker);
 assert.deepEqual(await repo.listTrash(),[]);assert.equal(await repo.taskDetail(task.id),null);
 await assert.rejects(repo.execute(op(1),{type:'task.create',id:task.id,listId:list.id,title:'reuse',notes:'',priority:0},at),/identity-reserved/);
 await assert.rejects(repo.execute(op(2),{type:'task.restore',id:task.id,baseRevision:'3'},at),/task-not-found/);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...task,revision:'4'}]}),/invalid entity revision/);
 await assert.rejects(repo.bootstrap({workspaceId:w,cursor:'3',rows:[list]}),/bootstrap loses confirmed data/);
 store.close();store.reopen();assert.deepEqual(await repo.find(task.id),marker);
 await repo.bootstrap({workspaceId:w,cursor:'3',rows:[list,marker]});
 assert.deepEqual(await repo.find(task.id),marker);
}));
test('retirement cannot orphan a dependent or child, and bootstrap may skip the intermediate deletion only with a higher revision',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),deleted={...task,status:'deleted',revision:'2',deletedAt:at};
  const other={...task,id:id(3),dependsOn:[task.id]},marker={kind:'task-tombstone',id:task.id,workspaceId:w,revision:'3'};
  await repo.bootstrap({...initial,rows:[list,deleted,other]});
  await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[marker]}),/retirement leaves live reference/);
  assert.equal((await repo.status()).cursor,'0');assert.deepEqual(await repo.find(task.id),deleted);
  await assert.rejects(repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,marker,other]}),/task-link-not-found/);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...other,revision:'2',dependsOn:[]}]});
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]});
  assert.deepEqual(await repo.find(task.id),marker);
 }finally{store.destroy()}
 const stale=sqliteFixture();try{
  const repo=createV3Repository(stale,scope);await repo.bootstrap(initial);
  const marker={kind:'task-tombstone',id:task.id,workspaceId:w,revision:'3'};
  await assert.rejects(repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,{...marker,revision:'2'}]}),/invalid task tombstone/);
  await repo.bootstrap({workspaceId:w,cursor:'2',rows:[list,marker]});
  assert.deepEqual(await repo.find(task.id),marker);assert.deepEqual(await repo.listActiveTasks(list.id),[]);
 }finally{stale.destroy()}
});
test('local retention removes only confirmed history bodies, keeps conflict, capture and idempotency evidence',()=>use(async(repo,store)=>{
 const capture=await repo.execute(op(1),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'First'}},at,'capture');
 await repo.receiveReceipt(ack(capture,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,revision:'2',title:'First'}]});
 const second=await repo.execute(op(2),{type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'Conflict'}},at);
 await repo.receiveReceipt({...ack(second,'1','2'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();
 const third=await repo.execute(op(3),{type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'Third'}},at);
 await repo.receiveReceipt(ack(third,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...task,revision:'3',title:'Third'}]});
 const fourth=await repo.execute(op(4),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Queued'}},at);
 store.failNext();await assert.rejects(repo.pruneConfirmedHistory('3',2),/injected/);
 assert.equal((await repo.history()).length,3);
 const a=await repo.pruneConfirmedHistory('3',2);assert.deepEqual(a,{removed:1,examined:2,last:'2'});
 const b=await repo.pruneConfirmedHistory('3',2,a.last);assert.deepEqual(b,{removed:1,examined:1,last:'3'});
 assert.equal((await repo.history()).length,1);assert.equal((await repo.history())[0].outcome,'conflict');
 assert.equal((await repo.conflicts()).length,1);assert.equal((await repo.captureStatus(op(1))).phase,'confirmed');
 assert.deepEqual(await repo.execute(op(1),capture.command,at,'capture'),capture);
 assert.deepEqual(await repo.nextPush(),fourth);
 await assert.rejects(repo.prepareUndoEdit('3'),/history not found/);
 await assert.rejects(repo.execute(op(3),third.command,at),/operation identity already used/);
}));

test('child retirement requires atomic parent deletion, keeps definitions and fences stale IDs',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),deleted={...task,status:'deleted',revision:'2',deletedAt:at};
  const child={kind:'checklist',id:id(10),workspaceId:w,revision:'1',taskId:task.id,text:'check',done:false,sortKey:'7fffffffffffffff'};
  const rem={kind:'reminder',id:id(11),workspaceId:w,revision:'1',taskId:task.id,when:{kind:'floating',dateTime:'2026-12-05T09:00'},enabled:true};
  const field={kind:'field',id:id(12),workspaceId:w,revision:'1',listId:list.id,name:'F',fieldType:'text',options:[],archived:false};
  const value={kind:'field-value',id:id(13),workspaceId:w,revision:'1',taskId:task.id,fieldId:field.id,value:'private'};
  const marker=(r)=>({kind:r.kind+'-tombstone',id:r.id,workspaceId:w,revision:String(BigInt(r.revision)+1n)});
  await repo.bootstrap({...initial,rows:[list,deleted,child,rem,field,value]});
  const frame=changes=>({workspaceId:w,from:'0',to:'1',changes});
  await assert.rejects(repo.receiveCommit(frame([marker(rem)])),/child retirement requires parent retirement/);
  await assert.rejects(repo.receiveCommit(frame([marker(deleted),marker(child)])),/retirement leaves live reference/);
  await assert.rejects(repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,deleted,child,marker(rem),field,value]}),/child retirement requires parent retirement/);
  store.failNext();await assert.rejects(repo.receiveCommit(frame([marker(deleted),marker(child),marker(rem),marker(value)])),/injected/);
  assert.deepEqual(await repo.find(child.id),child);
  await repo.receiveCommit(frame([marker(deleted),marker(child),marker(rem),marker(value)]));
  assert.equal((await repo.listChildren(task.id,'checklist')).length,0);assert.deepEqual(await repo.find(field.id),field);
  await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...child,revision:'3'}]}),/invalid entity revision/);
  await assert.rejects(repo.execute(op(1),{type:'checklist.create',id:child.id,taskId:task.id,text:'reuse',sortKey:child.sortKey},at),/identity-reserved/);
  await repo.bootstrap({workspaceId:w,cursor:'2',rows:[list,field,marker(deleted),marker(child),marker(rem),marker(value)]});
 }finally{store.destroy()}
});
test('attachment retirement must follow archive and removes live index but not identity',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,scope),a={kind:'attachment',id:id(14),workspaceId:w,revision:'1',taskId:task.id,name:'a.txt',size:1,sha256:'a'.repeat(64),archived:false};
  const archived={...a,revision:'2',archived:true},marker={kind:'attachment-tombstone',id:a.id,workspaceId:w,revision:'3'};
  await repo.bootstrap({...initial,rows:[list,task,a]});
  await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...marker,revision:'2'}]}),/attachment retirement requires archive/);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[archived]});
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]});
  assert.deepEqual(await repo.find(a.id),marker);assert.equal((await repo.listChildren(task.id,'attachment')).length,0);
  await assert.rejects(repo.execute(op(1),{type:'attachment.create',id:a.id,taskId:task.id,name:'a.txt',size:1,sha256:a.sha256},at),/identity-reserved/);
  await assert.rejects(repo.execute(op(2),{type:'attachment.archive',id:a.id,baseRevision:'3',archived:false},at),/attachment-not-found/);
 }finally{store.destroy()}
});
test('attachment GC validates whole page and retries deletion or acknowledgement failure without losing job',async()=>{
 const {collectRetiredAttachments}=await import('../../server/v3/attachment-gc.ts');
 const job={workspaceId:w,id:id(8),sha256:'b'.repeat(64)},key=w+'/'+job.id+'/'+job.sha256;
 let pending=[job],calls=0,ackFailure=true,object=true,removeFailure=false;
 const queue={async pending(){return pending},async complete(){if(ackFailure)throw Error('ack lost');pending=[]}};
 const objects={async removeIfPresent(k){assert.equal(k,key);calls++;if(removeFailure)throw Error('remove uncertain');object=false},async exists(k){assert.equal(k,key);return object}};
 pending=[job,{...job,workspaceId:id(99)}];
 await assert.rejects(collectRetiredAttachments(w,queue,objects),/invalid gc job/);assert.equal(calls,0);
 pending=[job,job];await assert.rejects(collectRetiredAttachments(w,queue,objects),/duplicate gc identity/);assert.equal(calls,0);
 pending=[job];removeFailure=true;assert.deepEqual(await collectRetiredAttachments(w,queue,objects),{examined:1,completed:0,failed:1});
 removeFailure=false;assert.deepEqual(await collectRetiredAttachments(w,queue,objects),{examined:1,completed:0,failed:1});assert.equal(object,false);assert.equal(pending.length,1);
 ackFailure=false;assert.deepEqual(await collectRetiredAttachments(w,queue,objects),{examined:1,completed:1,failed:0});assert.equal(pending.length,0);
});

test('mixed transaction supports ordered references, atomic local commit and complete confirmation',()=>use(async(repo,store)=>{
 const {transactionCommand}=await import('../../src/core/v3/contracts.ts');
 const c=transactionCommand([{type:'list.create',id:id(10),name:'Project'},{type:'task.create',id:id(11),listId:id(10),title:'First',notes:'',priority:0},{type:'checklist.create',id:id(12),taskId:id(11),text:'Check',sortKey:'7fffffffffffffff'},{type:'reminder.create',id:id(13),taskId:id(11),when:{kind:'floating',dateTime:'2026-12-06T09:00'}}]);
 const bad=transactionCommand([...c.commands,{type:'task.create',id:id(14),listId:id(99),title:'Missing',notes:'',priority:0}]);
 await assert.rejects(repo.execute(op(1),bad,at),/list-not-found/);
 assert.equal(await repo.find(id(10)),undefined);assert.equal((await repo.status()).pending.length,0);
 store.failNext();await assert.rejects(repo.execute(op(1),c,at),/injected/);
 assert.equal(await repo.find(id(10)),undefined);assert.equal((await repo.status()).pending.length,0);
 const o=await repo.execute(op(1),c,at),predicted=await Promise.all(c.commands.map(x=>repo.find(x.id)));
 assert.equal((await repo.status()).pending.length,1);assert.equal(predicted[2].taskId,id(11));
 await assert.rejects(repo.execute(op(2),{type:'task.edit',id:id(11),baseRevision:'1',patch:{title:'locked'}},at),/batch participant locked/);
 store.close();store.reopen();assert.deepEqual(await repo.nextPush(),o);assert.equal((await repo.find(id(11))).title,'First');
 await repo.receiveReceipt(ack(o,'1','1'));
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:predicted.slice(0,2)}),/incomplete batch confirmation/);
 assert.equal((await repo.status()).cursor,'0');
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:predicted});
 assert.equal((await repo.status()).pending.length,0);assert.equal((await repo.history())[0].operation.command.type,'transaction.apply');
 await repo.execute(op(2),{type:'task.edit',id:id(11),baseRevision:'1',patch:{title:'unlocked'}},at);
}));
test('mixed transaction replay does not expose partial optimistic state after remote conflict',()=>use(async(repo,store)=>{
 const {transactionCommand}=await import('../../src/core/v3/contracts.ts');
 const c=transactionCommand([{type:'tag.create',id:id(10),name:'New tag'},{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Mine'}}]);
 const o=await repo.execute(op(1),c,at);
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'Theirs',revision:'2'}]});
 assert.equal(await repo.find(id(10)),undefined);assert.equal((await repo.find(task.id)).title,'Theirs');assert.deepEqual(await repo.nextPush(),o);
 await repo.receiveReceipt({...ack(o,'1','1'),status:'conflict',reason:'field-conflict',entityRevision:null});
 store.close();store.reopen();assert.equal((await repo.status()).pending[0].receipt.status,'conflict');
 await repo.discardRejected();assert.equal((await repo.conflicts())[0].operation.operationId,o.operationId);assert.equal(await repo.find(id(10)),undefined);
 await repo.execute(op(2),{type:'tag.create',id:id(10),name:'Explicit retry'},at);
}));
test('transaction rejects nesting, duplicate targets, special commands and oversized bodies',async()=>{
 const {transactionCommand}=await import('../../src/core/v3/contracts.ts');
 const a={type:'tag.create',id:id(10),name:'Tag'},b={type:'task.create',id:id(11),listId:list.id,title:'First',notes:'',priority:0};
 assert.throws(()=>transactionCommand([a]),/invalid transaction/);
 assert.throws(()=>transactionCommand([a,a]),/duplicate transaction target/);
 assert.throws(()=>transactionCommand([a,transactionCommand([a,b])]),/unsupported transaction member/);
 assert.throws(()=>transactionCommand([a,{type:'task.undoEdit',id:task.id,baseRevision:'1',originalOperationId:op(1),patch:{title:'x'}}]),/unsupported transaction member/);
 assert.throws(()=>transactionCommand(Array.from({length:5},(_,i)=>({...b,id:id(i+20),notes:'x'.repeat(100000)}))),/budget/);
 assert.throws(()=>transactionCommand(Array.from({length:51},(_,i)=>({...a,id:id(i+20)}))),/invalid transaction/);
});

test('account token supplier never uses another owner or a closed session',async()=>{
 const {accountToken,AccountChanged}=await import('../../src/services/v3/account-host.ts');
 let active=true,release;let credentials={owner:w,accessToken:'token-a'};
 const token=accountToken(w,async()=>credentials,()=>active);
 assert.equal(await token(),'token-a');
 credentials={owner:d,accessToken:'token-b'};await assert.rejects(token(),AccountChanged);
 credentials={owner:w,accessToken:'renewed'};assert.equal(await token(),'renewed');
 const delayed=accountToken(w,()=>new Promise(r=>release=r),()=>active);
 const pending=delayed();active=false;release(credentials);await assert.rejects(pending,AccountChanged);
 await assert.rejects(token(),AccountChanged);
});
test('native transaction scheduler serializes reads and writes without poisoning queue on failure',async()=>{
 const {serializeRecordStore}=await import('../../src/services/v3/native-session.ts');
 let release,started=[],inFlight=0,max=0;
 const underlying={async transact(s,m,fn){started.push(m);inFlight++;max=Math.max(max,inFlight);try{return await fn({})}finally{inFlight--}}};
 const store=serializeRecordStore(underlying);
 const first=store.transact('fixture','readwrite',async()=>{await new Promise(r=>release=r);throw Error('first failed')});
 const second=store.transact('fixture','readonly',async()=>42);
 await Promise.resolve();assert.deepEqual(started,['readwrite']);release();
 await assert.rejects(first,/first failed/);assert.equal(await second,42);assert.equal(max,1);
});
test('auto sync pauses offline and hidden, debounces local changes, and stops after terminal auth error',async()=>{
 const {startV3AutoSync}=await import('../../src/services/v3/auto-sync.ts');
 const {SyncTransportError}=await import('../../src/services/v3/transport.ts');
 let online=false,visible=true,listener,wake,attempts=0,error=null,report=[],release;
 const app={subscribe(fn){listener=fn;return()=>{listener=null}},async sync(){attempts++;if(error)throw error;if(release===false)await new Promise(r=>release=r)},async syncState(){return {first:null}}};
 const auto=startV3AutoSync(app,{online:()=>online,visible:()=>visible,listen(fn){wake=fn;return()=>{wake=null}},report:s=>report.push(s.phase)},{debounce:5,poll:30,maxBackoff:60});
 const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,5))}throw Error('auto sync test timeout')};
 try{
  await wait(()=>report.includes('offline'));assert.equal(attempts,0);
  visible=false;online=true;wake();await new Promise(r=>setTimeout(r,12));assert.equal(attempts,0);
  visible=true;wake();await wait(()=>attempts===1);
  error=new SyncTransportError('sync HTTP 403',false,403);listener();await wait(()=>report.at(-1)==='blocked');
  const blockedAttempts=attempts;wake();listener();await new Promise(r=>setTimeout(r,45));assert.equal(attempts,blockedAttempts);
  error=null;auto.retry();await wait(()=>attempts>blockedAttempts);await wait(()=>report.at(-1)==='idle');
  release=false;listener();await wait(()=>typeof release==='function');
  let closed=false;const closing=auto.close().then(()=>closed=true);await Promise.resolve();assert.equal(closed,false);release();await closing;assert.equal(closed,true);
  assert.equal(listener,null);assert.equal(wake,null);const n=attempts;await new Promise(r=>setTimeout(r,40));assert.equal(attempts,n);
 }finally{if(typeof release==='function')release();await auto.close()}
});

test('planning dates and spans preserve civil, floating and exclusive instant semantics',async()=>{
 const {planningDays,dayProjector,taskSpan,calendarSpan,matrixGroup,planningMatcher}=await import('../../src/core/v3/planning.ts');
 const base={mode:'month',day:'2026-12-06',timeZone:'Asia/Tokyo',listId:null};
 const days=planningDays(base);
 assert.equal(days.length,42);assert.equal(days[0],'2026-11-30');assert.equal(days.at(-1),'2027-01-10');
 assert.deepEqual(planningDays({...base,mode:'week'}),days.slice(0,7));
 const day=dayProjector(base.timeZone),date=d=>({kind:'date',date:d}),instant=timestamp=>({kind:'instant',timestamp});
 assert.equal(day(instant('2026-12-05T16:00:00.000Z')),'2026-12-06');
 const event={start:instant('2026-12-05T15:00:00.000Z'),end:instant('2026-12-06T15:00:00.000Z'),archived:false};
 assert.deepEqual(calendarSpan(event,day),{from:'2026-12-06',to:'2026-12-06'});
 assert.deepEqual(calendarSpan({...event,start:date('2026-12-06'),end:date('2026-12-08')},day),{from:'2026-12-06',to:'2026-12-07'});
 assert.deepEqual(calendarSpan({...event,start:{kind:'floating',dateTime:'2026-12-06T23:00'},end:{kind:'floating',dateTime:'2026-12-07T00:00'}},day),{from:'2026-12-06',to:'2026-12-06'});
 assert.equal(taskSpan({...task,deadline:date('2026-12-06')},day).span,null);
 assert.equal(taskSpan({...task,start:date('2026-12-08'),deadline:date('2026-12-06')},day).span,null);
 assert.deepEqual(taskSpan({...task,start:date('2026-12-05'),deadline:date('2026-12-07')},day).span,{from:'2026-12-05',to:'2026-12-07'});
 const match=planningMatcher({...base,mode:'day'});
 assert.equal(match.task({...task,start:date('2026-12-05'),deadline:date('2026-12-07')}),true);
 assert.equal(match.task({...task,status:'deleted',start:date('2026-12-06')}),false);
 assert.equal(match.event(event),true);assert.equal(match.event({...event,archived:true}),false);
 assert.equal(matrixGroup({...task,priority:3,deadline:date('2026-12-06')},base.day,day),'important-urgent');
 assert.equal(matrixGroup({...task,priority:2,deadline:null},base.day,day),'important-later');
 assert.equal(matrixGroup({...task,priority:0,deadline:date('2026-12-05')},base.day,day),'other-urgent');
 assert.throws(()=>planningDays({...base,timeZone:'Invalid/Zone'}),/time zone/);
});
test('planning uses two bounded streams, preserves sparse continuations and invalidates old view tokens',async()=>{
 const store=sqliteFixture(),scans=[];
 try{
  const instrument={transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,get:k=>k==='view-plan-ready'?Promise.resolve(undefined):tx.get(k),scan:(prefix,limit,after)=>{scans.push([prefix,limit]);return tx.scan(prefix,limit,after)}}))};
  const repo=createV3Repository(instrument,scope),date=d=>({kind:'date',date:d});
  const rows=Array.from({length:451},(_,i)=>({...task,id:id(i+2),start:date(i===205||i===450?'2026-12-06':'2025-01-01')}));
  const events=Array.from({length:251},(_,i)=>({kind:'calendar',workspaceId:w,id:id(i+1000),revision:'1',title:'Event '+i,start:date(i===250?'2026-12-06':'2025-01-01'),end:date(i===250?'2026-12-07':'2025-01-02'),archived:false}));
  await repo.bootstrap({...initial,rows:[list,...rows,...events]});
  scans.length=0;
  const q={mode:'day',day:'2026-12-06',timeZone:'UTC',listId:null},a=await repo.planningPage(q);
  assert.equal(a.tasks.length,0);assert.equal(a.events.length,0);assert.equal(a.examinedTasks,200);assert.equal(a.examinedEvents,200);assert.ok(a.next);
  const b=await repo.planningPage(q,a.next);assert.deepEqual(b.tasks.map(r=>r.id),[id(207)]);assert.deepEqual(b.events.map(r=>r.id),[id(1250)]);assert.ok(b.next);assert.equal(b.next.eventsDone,true);
  const c=await repo.planningPage(q,b.next);assert.deepEqual(c.tasks.map(r=>r.id),[id(452)]);assert.equal(c.examinedEvents,0);assert.equal(c.next,null);
  assert.ok(scans.every(([,limit])=>limit===201));
  await assert.rejects(repo.planningPage({...q,day:'2026-12-07'},a.next),/invalid planning token/);
  await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'changed'}},at);
  assert.equal((await repo.planningPage(q,a.next)).status,'restart');
  const board=await repo.planningPage({...q,mode:'board'});assert.equal(board.tasks.length,50);assert.equal(board.examinedEvents,0);assert.ok(board.next);
 }finally{store.destroy()}
});
test('smart list definitions participate in normal transactions, live query and reference validation',()=>use(async(repo,store)=>{
 const filter={view:'all',text:'Task',priority:null,listId:list.id,tagId:null};
 const command={type:'smart-list.create',id:id(10),name:'Matching',filter};
 validateCommand(command);
 await assert.rejects(repo.execute(op(1),{...command,filter:{...filter,tagId:id(99)}},at),/tag-not-found/);
 await assert.rejects(repo.execute(op(2),{...command,filter:{...filter,listId:id(99)}},at),/list-not-found/);
 store.failNext();await assert.rejects(repo.execute(op(3),command,at),/injected/);
 assert.equal((await repo.smartLists()).rows.length,0);
 const request=await repo.execute(op(3),command,at);
 const smart=await repo.find(id(10)),query={kind:'smart',id:id(10),day:'2026-12-06',timeZone:'UTC'};
 assert.equal((await repo.taskPage(query)).rows[0].id,task.id);
 assert.equal((await repo.taskWorkspace(query)).selectedSmart.name,'Matching');
 await repo.receiveReceipt(ack(request,'1','1'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[smart]});
 store.close();store.reopen();assert.deepEqual((await repo.smartLists()).rows,[smart]);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...smart,revision:'2',filter:{...filter,text:'unmatched'}}]});
 assert.equal((await repo.taskPage(query)).rows.length,0);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...smart,revision:'3',filter:{...filter,tagId:id(99)}}]}),/tag-not-found/);
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...smart,revision:'3',archived:true}]});
 assert.equal((await repo.taskPage(query)).rows.length,0);assert.equal((await repo.taskWorkspace(query)).selectedSmart.archived,true);
 assert.throws(()=>validateCommand({...command,filter:{...filter,view:'unknown'}}),/smart filter/);
}));

test('advanced recurrence follows civil calendar intervals and strict exceptions',async()=>{
 const {defaultRecurrenceOptions,validRule}=await import('../../src/core/v3/recurrence.ts');
 const rule={frequency:'workdays',interval:2,startsOn:'2026-12-02',endsOn:null};
 assert.equal(occursOn(rule,'2026-12-04'),true);
 assert.equal(occursOn(rule,'2026-12-05'),false);
 assert.equal(occursOn(rule,'2026-12-07'),false);
 assert.equal(occursOn(rule,'2026-12-14'),true);
 const weekdays={...rule,frequency:'weekdays',options:{...defaultRecurrenceOptions(),weekdays:[0,3],excludedDays:['2026-12-06']}};
 assert.ok(occursOn(weekdays,'2026-12-02'));assert.ok(!occursOn(weekdays,'2026-12-06'));assert.ok(occursOn(weekdays,'2026-12-20'));
 const monthly={...rule,frequency:'monthly-rule',interval:1,startsOn:'2024-01-01',options:{...defaultRecurrenceOptions(),monthlyRule:{mode:'weekday',weekday:1,ordinal:5}}};
 assert.ok(occursOn(monthly,'2024-01-29'));assert.ok(!Array.from({length:29},(_,i)=>'2024-02-'+String(i+1).padStart(2,'0')).some(d=>occursOn(monthly,d)));
 assert.ok(occursOn({...monthly,options:{...monthly.options,monthlyRule:{mode:'last-day',ordinal:2}}},'2024-02-28'));
 assert.ok(!validRule({...weekdays,options:{...weekdays.options,weekdays:[3,3]}}));
 assert.ok(!validRule({...weekdays,options:{...weekdays.options,excludedDays:['2026-02-30']}}));
 assert.ok(!validRule({...weekdays,options:{...weekdays.options,timeZone:'Invalid/Zone'}}));
 assert.ok(!validRule({...monthly,options:{...monthly.options,reset:'24:00'}}));
 assert.ok(!validRule({...rule,frequency:'completion',options:{...defaultRecurrenceOptions(),miss:'skip'}}));
});
test('automatic series eligibility follows optimistic changes, rollback, confirmation and reopen',()=>use(async(repo,store)=>{
 const options={weekdays:[1,3],monthlyRule:null,automatic:true,miss:'skip',timeZone:'UTC',reset:'00:00',excludedDays:[]};
 const fields={listId:list.id,frequency:'weekdays',interval:1,startsOn:'2026-12-01',endsOn:null,title:'Series',notes:'',priority:0,options};
 const c={type:'series.create',id:id(19),...fields};
 assert.equal(await repo.hasAutomaticSeries(),false);
 store.failNext();await assert.rejects(repo.execute(op(19),c,at),/injected/);assert.equal(await repo.hasAutomaticSeries(),false);
 const request=await repo.execute(op(19),c,at);assert.equal(await repo.hasAutomaticSeries(),true);
 const row=await repo.find(c.id);
 await repo.receiveReceipt(ack(request,'1','1'));
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[row]});
 store.close();store.reopen();assert.equal(await repo.hasAutomaticSeries(),true);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...row,revision:'2',archived:true}]});
 assert.equal(await repo.hasAutomaticSeries(),false);
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...row,revision:'3'}]});
 assert.equal(await repo.hasAutomaticSeries(),true);
 await repo.bootstrap({workspaceId:w,cursor:'4',rows:[list,task,{...row,revision:'4',options:{...options,automatic:false}}]});
 assert.equal(await repo.hasAutomaticSeries(),false);
}));

test('recurrence reset uses configured civil time across DST gaps, folds and device zones',async()=>{
 const {effectiveRecurrenceDay}=await import('../../src/core/v3/recurrence.ts');
 const tokyo={timeZone:'Asia/Tokyo',reset:'04:00'};
 assert.equal(effectiveRecurrenceDay(new Date('2026-12-05T18:59:00Z'),tokyo),'2026-12-05');
 assert.equal(effectiveRecurrenceDay(new Date('2026-12-05T19:00:00Z'),tokyo),'2026-12-06');
 const ny={timeZone:'America/New_York',reset:'02:30'};
 assert.equal(effectiveRecurrenceDay(new Date('2026-03-08T06:59:00Z'),ny),'2026-03-07');
 assert.equal(effectiveRecurrenceDay(new Date('2026-03-08T07:00:00Z'),ny),'2026-03-08');
 assert.equal(effectiveRecurrenceDay(new Date('2026-11-01T05:45:00Z'),ny),'2026-10-31');
 assert.equal(effectiveRecurrenceDay(new Date('2026-11-01T06:45:00Z'),ny),'2026-10-31');
});

test('reminders are due only for active tasks, deduplicated after successful delivery and preserved through restart',async()=>{
 const {reminderIdentity,reminderInstant}=await import('../../src/core/v3/reminder-delivery.ts');
 const store=sqliteFixture();
 const now=Date.parse('2026-12-11T12:00:00.000Z'),when={kind:'instant',timestamp:new Date(now-5000).toISOString()};
 const r={kind:'reminder',id:id(50),workspaceId:w,revision:'1',taskId:task.id,when,enabled:true};
 const future={...r,id:id(51),when:{kind:'instant',timestamp:new Date(now+60000).toISOString()}};
 const disabled={...r,id:id(52),enabled:false};
 const old={...r,id:id(53),when:{kind:'instant',timestamp:new Date(now-25*3600000).toISOString()}};
 const day={...r,id:id(54),when:{kind:'date',date:'2026-12-05'}};
 const transport={async bootstrap(){return {...initial,rows:[list,task,r,future,disabled,old]}}};
 let app;
 try{
  assert.equal(reminderInstant(day.when),null);
  app=await openV3Application(store,scope,transport,()=>new Date(now).toISOString());
  assert.deepEqual((await app.reminderPage(now)).rows.map(x=>x.reminder.id),[r.id]);
  const identity=reminderIdentity(r);
  let sends=0;
  await assert.rejects(app.deliverReminder(r.id,identity,async()=>{throw Error('injected notification failure')}),/injected/);
  assert.deepEqual(await app.notificationHistory(),[]);
  let release,started;const entered=new Promise(resolve=>started=resolve);
  const first=app.deliverReminder(r.id,identity,async()=>{sends++;started();await new Promise(resolve=>release=resolve)});
  await entered;
  assert.equal(await app.deliverReminder(r.id,identity,async()=>{sends++}),false);release();assert.equal(await first,true);
  assert.equal(sends,1);assert.equal((await app.reminderPage(now)).rows.length,0);
  await app.dispose();store.close();store.reopen();
  app=await openV3Application(store,scope,transport,()=>new Date(now).toISOString());
  assert.equal(await app.deliverReminder(r.id,identity,async()=>{sends++}),false);
  assert.deepEqual((await app.notificationHistory()).map(r=>[r.kind,r.identity]),[['task',identity]]);
  await app.execute({type:'reminder.edit',id:r.id,baseRevision:'1',when:{kind:'instant',timestamp:new Date(now-1000).toISOString()},enabled:true});
  assert.equal((await app.reminderPage(now)).rows.length,1);
  await app.execute({type:'task.complete',id:task.id,baseRevision:'1'});
  assert.equal((await app.reminderPage(now)).rows.length,0);
  assert.equal(sends,1);
 }finally{await app?.dispose();store.destroy()}
});
test('rebinding freeze preserves pending requests and refuses further writes',async()=>{
 const store=sqliteFixture();
 try{
  const app=await openV3Application(store,scope,{async bootstrap(){return initial}});
  await app.execute({type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'not yet synced'}});
  await assert.rejects(app.freezeForRebind(),/未同步或冲突/);
  await assert.rejects(app.execute({type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'new'}}),/closed/);
  const repo=createV3Repository(store,scope);
  assert.equal((await repo.syncState()).pendingCount,1);
  assert.equal((await repo.find(task.id)).title,'not yet synced');
 }finally{store.destroy()}
});

test('task focus index narrows reads, preserves fallback results and resumes transactional backfill',()=>use(async(repo,store)=>{
 const other={...task,id:id(29000),title:'Other',sortKey:'8fffffffffffffff'};
 const start='2026-12-04T10:00:00.000Z',end='2026-12-04T10:02:00.001Z';
 const focus=(n,taskId)=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt:start,endedAt:end,status:'finished'});
 const related=[focus(29001,task.id),focus(29002,task.id),focus(29410,task.id)];
 const unrelated=Array.from({length:405},(_,i)=>focus(29003+i,other.id));
 const running={...focus(29000,task.id),id:id(28999),status:'running',endedAt:null};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,other,running,...related,...unrelated]});
 const scoped=canonical([w,d,'1']),keys=()=>store.transact(scoped,'readonly',t=>t.scan('view-task-focus:'));
 assert.equal((await keys()).length,408);
 let focusReads=0;
 const instrumented=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>{if(k.startsWith('view:')&&Number(k.slice(-12))>=28999&&k!=='view:'+other.id)focusReads++;return t.get(k)}}))},scope);
 const version=await repo.catalogVersion(),indexed=await instrumented.taskFocusModel(task.id,version);
 const narrow=focusReads;assert.equal(narrow,3);assert.equal(indexed.count,3);assert.equal(indexed.actualMs,360003);
 await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-task-focus:'))await t.remove(k);await t.remove('view-task-focus-ready')});
 focusReads=0;assert.deepEqual(await instrumented.taskFocusModel(task.id,version),indexed);assert.equal(focusReads,409);
 console.log('V3_TASK_FOCUS_READS indexed='+narrow+' fallback='+focusReads);
 assert.equal(await repo.maintainTaskFocusIndex(),false);
 assert.deepEqual(await repo.taskFocusModel(task.id,version),indexed);
 // Finish behind the backfill checkpoint; failure and rejection must restore all projections.
 const cmd={type:'focus.finish',id:running.id,baseRevision:'1',endedAt:end};
 store.failNext();await assert.rejects(repo.execute(op(29000),cmd,end),/injected/);
 assert.equal((await repo.find(running.id)).status,'running');
 assert.equal((await keys()).some(([k])=>k.endsWith(running.id)),false);
 const req=await repo.execute(op(29000),cmd,end);
 assert.equal((await keys()).some(([k])=>k.endsWith(running.id)),true);
 assert.equal((await repo.taskFocusModel(task.id,await repo.catalogVersion())).count,4);
 await repo.receiveReceipt({...ack(req,'1','2'),status:'conflict',entityRevision:null,reason:'revision-conflict'});await repo.discardRejected();
 assert.equal((await keys()).some(([k])=>k.endsWith(running.id)),false);
 store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainTaskFocusIndex(),/injected/);
 assert.equal(await repo.maintainTaskFocusIndex(),false);assert.equal(await repo.maintainTaskFocusIndex(),true);
 assert.equal((await keys()).length,408);
 const v=await repo.catalogVersion(),model=await repo.taskFocusModel(task.id,v);
 assert.deepEqual({...model,viewVersion:version},indexed);
 const queue=await repo.focusQueueModel([task.id,other.id],'2026-12-05','UTC','',v,undefined,start);
 assert.equal(queue.rows[0].actualMs,360003);assert.equal(queue.rows[0].subsequentMs,360003);assert.equal(queue.rows[1].actualMs,405*120001);
 // Confirm a finish after readiness, then reject a mismatched index pointer.
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...running,revision:'2',status:'finished',endedAt:end}]});
 const latest=await repo.catalogVersion();assert.equal((await repo.taskFocusModel(task.id,latest)).count,4);
 await assert.rejects(repo.taskFocusModel(task.id,v),/view-changed/);
 await store.transact(scoped,'readwrite',t=>t.put('view-task-focus:'+task.id+':'+unrelated[0].id,JSON.stringify(unrelated[0].id)));
 await assert.rejects(repo.taskFocusModel(task.id,latest),/invalid report index/);
}));

test('task focus summary matches queue budget, exact elapsed time and bounded sources',()=>use(async repo=>{
 const t={...task,durationMinutes:22},other={...task,id:id(19800),title:'Other',sortKey:'8fffffffffffffff'};
 const stamps=i=>new Date(Date.parse(at)+i*180000).toISOString();
 const finished=Array.from({length:22},(_,i)=>({kind:'focus',id:id(19801+i),workspaceId:w,revision:'1',taskId:t.id,ownerDeviceId:d,startedAt:stamps(i),endedAt:new Date(Date.parse(stamps(i))+120001).toISOString(),status:'finished',clock:{pausedAt:null,pausedMs:60000,changedAt:new Date(Date.parse(stamps(i))+120001).toISOString()}}));
 const ignored=[{...finished[0],id:id(19830),status:'cancelled'},{...finished[0],id:id(19831),status:'running',endedAt:null,clock:undefined},{...finished[0],id:id(19832),taskId:other.id},{...finished[0],id:id(19833),targetMinutes:1,cycle:{focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'break',round:1},clock:undefined}].map(({clock,...r})=>clock?{...r,clock}:r);
 await repo.bootstrap({...initial,cursor:'1',rows:[list,{...t,revision:'2'},other,...finished,...ignored]});
 const version=(await repo.contentImage()).viewVersion,model=await repo.taskFocusModel(t.id,version);
 assert.equal(model.actualMs,1320022);assert.equal(model.budgetMs,1320000);assert.equal(model.remainingMs,0);assert.equal(model.overrunMs,22);
 assert.equal(model.count,22);assert.equal(model.recent.length,20);assert.equal(model.recent[0].id,finished.at(-1).id);assert.equal(model.recent.at(-1).id,finished[2].id);
 const queue=await repo.focusQueueModel([t.id],'2026-12-05','UTC','',version);assert.equal(queue.rows[0].actualMs,model.actualMs);
 const controller=new AbortController();controller.abort();await assert.rejects(repo.taskFocusModel(t.id,version,controller.signal),/abort/i);
 await repo.execute(op(19800),{type:'task.patch',id:t.id,baseRevision:'2',patch:{durationMinutes:30}},at);
 await assert.rejects(repo.taskFocusModel(t.id,version),/view-changed/);
 const updated=await repo.taskFocusModel(t.id,(await repo.contentImage()).viewVersion);assert.equal(updated.remainingMs,479978);assert.equal(updated.overrunMs,0);
}));

test('V3 goal progress matches original local calendar semantics, including optimistic edits and full bounded pages',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  const completed='2026-12-01T01:00:00.000Z',started='2026-12-01T00:00:00.000Z',ended='2026-12-01T00:15:30.000Z';
  const rows=[list,...Array.from({length:205},(_,i)=>({...task,id:id(100+i),title:'Completed '+i,createdAt:completed,status:'completed',completedAt:completed})),{...task,id:id(400),title:'Pending'},
   {...task,id:id(401),createdAt:completed,status:'deleted',deletedAt:at,completedAt:completed},
   {kind:'focus',id:id(402),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:started,endedAt:ended,status:'finished'},
   {kind:'focus',id:id(403),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:started,endedAt:ended,status:'cancelled'}];
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});
  const version=(await repo.taskWorkspace(null)).viewVersion;
  const dates=['2026-11-30','2026-12-01','2025-12-31'];
  assert.deepEqual(await repo.goalProgress(dates,'America/Los_Angeles',version),{
   '2026-11-30':{month:'2026-11',monthlyCompleted:205,yearlyCompleted:205,monthlyFocus:16,yearlyFocus:16},
   '2026-12-01':{month:'2026-12',monthlyCompleted:0,yearlyCompleted:205,monthlyFocus:0,yearlyFocus:16},
   '2025-12-31':{month:'2025-12',monthlyCompleted:0,yearlyCompleted:0,monthlyFocus:0,yearlyFocus:0}
  });
  assert.equal((await repo.goalProgress(['2026-12-01'],'UTC',version))['2026-12-01'].monthlyCompleted,205);
  await repo.execute(op(701),{type:'task.reopen',id:id(100),baseRevision:'1'},at);
  await assert.rejects(repo.goalProgress(dates,'UTC',version),/view-changed/);
  const next=(await repo.taskWorkspace(null)).viewVersion;
  assert.equal((await repo.goalProgress(['2026-12-01'],'UTC',next))['2026-12-01'].monthlyCompleted,204);
  await assert.rejects(repo.goalProgress(['2026-02-30'],'UTC',next),/invalid goal progress query/);
  await assert.rejects(repo.goalProgress(['2026-12-01'],'invalid/time-zone',next),/invalid query time zone/);
  await assert.rejects(repo.goalProgress(['2026-12-01','2026-12-01'],'UTC',next),/invalid goal progress query/);
 }finally{store.destroy()}
});

test('goal snapshot freezes complete historical period only and is immutable afterwards',async()=>{
 const {savePeriodGoal,freezePeriodSnapshotFromProgress,periodEnd}=await import('../../src/core/period-goals.js');
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 const period='2024-02',today='2026-12-06',progress={month:'2024-02',monthlyCompleted:7,monthlyFocus:40,yearlyCompleted:10,yearlyFocus:100};
 assert.equal(periodEnd(period),'2024-02-29');assert.equal(periodEnd('2100-02'),'2100-02-28');assert.equal(periodEnd('9998'),'9998-12-31');
 savePeriodGoal(storage,period,{completed:10,focusMinutes:60});
 assert.throws(()=>freezePeriodSnapshotFromProgress(storage,period,today,'2024-02-12',progress),/完整周期/);
 const frozen=freezePeriodSnapshotFromProgress(storage,period,today,periodEnd(period),progress);
 savePeriodGoal(storage,period,{completed:20,focusMinutes:80});
 assert.deepEqual(freezePeriodSnapshotFromProgress(storage,period,today,periodEnd(period),{...progress,monthlyCompleted:9}),frozen);
 assert.deepEqual(frozen[period].actual,{completed:7,focusMinutes:40});
});

test('V3 local goal preferences are account-scoped and cannot read legacy task snapshots',async()=>{
 const {accountUiPreferences}=await import('../../src/platform/v3/ui-preferences.ts');
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const a=accountUiPreferences(id(1),storage),b=accountUiPreferences(id(2),storage);
 a.setItem('todo-v3-detail-save-mode','manual');assert.equal(a.getItem('todo-v3-detail-save-mode'),'manual');assert.equal(b.getItem('todo-v3-detail-save-mode'),null);
 a.setItem('todo-period-goals-v1','{}');assert.equal(b.getItem('todo-period-goals-v1'),null);
 assert.equal(values.has('todo-period-goals-v1'),false);
 a.setItem('todo-weekly-hours-v1','[]');assert.equal(a.getItem('todo-weekly-hours-v1'),'[]');assert.equal(b.getItem('todo-weekly-hours-v1'),null);assert.equal(values.has('todo-weekly-hours-v1'),false);
 for(const key of ['todo-planner-preferences-v1','todo-work-hours-presets-v1']){a.setItem(key,'[]');assert.equal(a.getItem(key),'[]');assert.equal(b.getItem(key),null);assert.equal(values.has(key),false)}
 assert.throws(()=>a.getItem('todo-data-v2'),/unsupported UI preference/);
});

test('V3 review aggregates authoritative facts, preserves absolute time and prepares only safe fenced rescheduling',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  const stamp=(day,hour,minute=0)=>new Date(2026,11,day,hour,minute,0).toISOString();
  const today='2026-12-06',createdAt=stamp(1,0),completedAt=stamp(6,12);
  const date=value=>({kind:'date',date:value}),floating=value=>({kind:'floating',dateTime:value}),absolute=timestamp=>({kind:'instant',timestamp});
  const done={...task,id:id(500),createdAt,updatedAt:completedAt,status:'completed',completedAt,start:date(today),deadline:absolute(stamp(6,13)),points:7};
  const pending={...task,id:id(501),createdAt,updatedAt:createdAt,start:floating(today+'T10:00'),deadline:date('2026-12-07')};
  const exact={...task,id:id(502),createdAt,updatedAt:createdAt,start:absolute(stamp(6,14))};
  const overdue={...task,id:id(503),createdAt,updatedAt:createdAt,start:date('2026-12-05')};
  const habit={kind:'habit',id:id(504),workspaceId:w,revision:'2',name:'Read',mode:'quantity',target:3,unit:'pages',archived:false,targetVersions:[{from:today,target:5}]};
  const rows=[list,done,pending,exact,overdue,habit,
   {kind:'checkin',id:id(505),workspaceId:w,revision:'1',habitId:habit.id,day:today,amount:2,targetAtRecord:2,targetRevision:'1'},
   {kind:'checkin',id:id(506),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-05',amount:2},
   {kind:'focus',id:id(507),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:stamp(6,9),endedAt:stamp(6,9,30),status:'finished'},
   {kind:'focus',id:id(508),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:stamp(6,8),endedAt:stamp(6,8,30),status:'cancelled'},
   {kind:'calendar',id:id(509),workspaceId:w,revision:'1',title:'Busy',start:floating(today+'T10:10'),end:floating(today+'T10:20'),archived:false}];
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});
  const version=(await repo.taskWorkspace(null)).viewVersion,zone=Intl.DateTimeFormat().resolvedOptions().timeZone,period={since:today,until:today},previous={since:'2026-12-05',until:'2026-12-05'};
  const model=await repo.reviewModel(period,previous,today,zone,version);
  assert.deepEqual(model.visual.metrics,{completed:1,plannedMinutes:90,focusMinutes:30,habitCount:1,points:7,conflicts:1});
  assert.equal(model.visual.insights.deadlineTotal,1);assert.equal(model.visual.insights.deadlineMet,1);
  assert.equal(model.visual.insights.matched,1);assert.equal(model.visual.insights.actual,30);
  assert.deepEqual(model.r.overdue.map(t=>t.id),[overdue.id]);
  assert.deepEqual(model.commands.map(c=>c.id).sort(),[pending.id,overdue.id].sort());
  const command=model.commands.find(c=>c.id===pending.id);
  assert.deepEqual(command.start,floating('2026-12-07T10:00'));assert.deepEqual(command.deadline,pending.deadline);assert.equal(command.durationMinutes,30);
  assert.equal(model.previous.metrics.habitCount,0);
  assert.match(model.r.notes.join(' '),/首次记录目标.*基线目标/);
  await repo.execute(op(702),command,stamp(6,13),'application',version);
  await assert.rejects(repo.reviewModel(period,previous,today,zone,version),/view-changed/);
  const next=await repo.find(pending.id);assert.deepEqual(next.start,command.start);assert.deepEqual(next.deadline,pending.deadline);
  await assert.rejects(repo.reviewModel({since:'2026-10-01',until:today},previous,today,zone,version),/invalid review period/);
 }finally{store.destroy()}
});

test('V3 review excludes post-completion focus and non-scheduled habit association days',()=>use(async repo=>{
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-09',stamp=(day,h,m=0)=>new Date(2026,11,day,h,m).toISOString();
 const done={...task,revision:'2',status:'completed',completedAt:stamp(9,12),updatedAt:stamp(9,12),durationMinutes:30};
 const focus=(n,start,end)=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:start,endedAt:end,status:'finished'});
 const h={kind:'habit',id:id(19900),workspaceId:w,revision:'1',name:'Scheduled',mode:'quantity',target:20,unit:'分钟',archived:false,rhythm:[{from:'2026-11-30',days:[1,3,5],goal:2}],lifecycle:{initial:'active',changes:[{from:'2026-12-02',status:'paused'},{from:'2026-12-07',status:'active'}]}};
 const legacy={kind:'habit',id:id(19901),workspaceId:w,revision:'1',name:'Legacy',mode:'quantity',target:20,unit:'分钟',archived:false};
 const check=(n,habitId,day,amount)=>({kind:'checkin',id:id(n),workspaceId:w,revision:'1',habitId,day,amount});
 await repo.bootstrap({...initial,cursor:'1',rows:[list,done,h,legacy,
  focus(19910,stamp(9,10),stamp(9,10,30)),focus(19911,stamp(9,11,50),stamp(9,12,10)),focus(19912,stamp(9,13),stamp(9,13,15)),
  check(19920,h.id,'2026-11-30',20),check(19921,h.id,'2026-12-01',20),check(19922,h.id,'2026-12-02',20),check(19923,h.id,'2026-12-07',20),check(19924,h.id,'2026-12-10',20),
  check(19925,legacy.id,'2026-12-06',5),check(19926,legacy.id,'2026-12-08',20)]});
 const v=await repo.catalogVersion(),period={since:'2026-12-07',until:today},prior={since:'2026-12-04',until:'2026-12-06'};
 const model=await repo.reviewModel(period,prior,today,zone,v),insights=model.visual.insights;
 assert.equal(model.r.focusMinutes,65);assert.equal(insights.actual,30);assert.equal(insights.matched,1);assert.equal(insights.bias,0);
 assert.equal(insights.evidence,'v3');
 assert.deepEqual(insights.habits.map(h=>[h.name,h.days,h.checked,h.unchecked]),[['Scheduled',3,2,1],['Legacy',4,1,3]]);
 const {validVisual}=await import('../../src/core/review-visual.js'),{insightsMarkdown}=await import('../../src/core/review-insights.js');
 assert.ok(validVisual(model.visual));assert.match(insightsMarkdown(insights),/达标 2 天，未达标 1 天/);
 const old={...model.visual,insights:{...insights}};delete old.insights.evidence;assert.ok(validVisual(old));assert.match(insightsMarkdown(old.insights),/打卡 2 天，未打卡 1 天/);
 const past=await repo.reviewModel({since:'2026-12-01',until:'2026-12-01'},{since:'2026-11-30',until:'2026-11-30'},today,zone,v);
 assert.deepEqual(past.visual.insights.habits.map(h=>[h.days,h.checked]),[[1,1],[0,0]]);
}));

test('V3 palette ranking searches beyond the first page and all live task states with identical full-result semantics',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),tag={kind:'tag',id:id(901),workspaceId:w,revision:'1',name:'蓝图'},other={...list,id:id(902),name:'工程 ＡＢＣ'};
  const rows=[list,tag,other,...Array.from({length:205},(_,i)=>({...task,id:id(1000+i),title:'Common '+i,notes:'rare token'})),
   {...task,id:id(1300),title:'Exact Alpha',listId:other.id,tagIds:[tag.id],notes:'特殊备注'},
   {...task,id:id(1301),title:'Exact Alpha',status:'completed',completedAt:at,listId:other.id,tagIds:[tag.id],notes:'特殊备注'},
   {...task,id:id(1302),title:'Exact Alpha',status:'deleted',deletedAt:at,listId:other.id,tagIds:[tag.id],notes:'特殊备注'}];
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});const version=(await repo.taskWorkspace(null)).viewVersion;
  const result=await repo.searchCommands('rare token','task',[],version);
  assert.equal(result.examined,207);assert.equal(result.matched,205);assert.equal(result.hits.length,60);assert.ok(!Object.hasOwn(result.hits[0],'notes'));
  const best=await repo.searchCommands('exact alpha','task',['task:'+id(1301)],version);
  assert.deepEqual(best.hits.map(x=>x.entityId),[id(1301),id(1300)]);
  assert.deepEqual((await repo.searchCommands('abc 蓝图 特殊备注','task',[],version)).hits.map(x=>x.entityId),[id(1300),id(1301)]);
  assert.equal((await repo.searchCommands('exa alp','task',[],version)).matched,2);
  assert.equal((await repo.searchCommands('打开 蓝图','list',[],version)).hits[0].kind,'tag');
  const q={kind:'search',text:'abc 蓝图 特殊备注'},ids=[];let token=null,pages=0;
  do{const page=await repo.taskPage(q,50,token);assert.equal(page.status,'ok');ids.push(...page.rows.map(x=>x.id));token=page.next;pages++}while(token);
  assert.ok(pages>1);assert.deepEqual(ids,[id(1300),id(1301)]);
  assert.equal(await repo.resolveSearchHit(id(1302),version),null);
  const abort=new AbortController();abort.abort();await assert.rejects(repo.searchCommands('','all',[],version,abort.signal),{name:'AbortError'});
  await repo.execute(op(901),{type:'task.edit',id:id(1300),baseRevision:'1',patch:{title:'Changed'}},at);
  await assert.rejects(repo.resolveSearchHit(id(1300),version),/view-changed/);
  await assert.rejects(repo.searchCommands('','task',[],version),/view-changed/);
  await assert.rejects(repo.searchCommands('x'.repeat(201),'task',[],version),/invalid search text/);
 }finally{store.destroy()}
});

test('V3 palette rejects mixed versions and cancelled scans between bounded pages',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:205},(_,i)=>({...task,id:id(1500+i),title:'Search '+i}))]});
  const version=(await repo.taskWorkspace(null)).viewVersion,abort=new AbortController();let reads=0,mode='abort';
  const wrapped={transact:async(scope,access,fn)=>{
   const result=await store.transact(scope,access,fn);
   if(access==='readonly'&&++reads===1){if(mode==='abort')abort.abort();else await repo.execute(op(902),{type:'task.edit',id:id(1500),baseRevision:'1',patch:{title:'Changed'}},at)}
   return result;
  }};
  const scan=createV3Repository(wrapped,scope);
  await assert.rejects(scan.searchCommands('Search','task',[],version,abort.signal),{name:'AbortError'});assert.equal(reads,1);
  mode='write';reads=0;await assert.rejects(scan.searchCommands('Search','task',[],version),/view-changed/);
 }finally{store.destroy()}
});

test('V3 workflow rules use bounded real task facts and reject unsupported or ambiguous partial writes',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),today='2026-12-05',zone='UTC';
  const tag={kind:'tag',id:id(903),workspaceId:w,revision:'1',name:'Rule tag'};
  const done={...task,id:id(904),title:'Dependency done',status:'completed',completedAt:at};
  const waiting={...task,id:id(905),title:'Rule target',tagIds:[tag.id],dependsOn:[done.id],start:{kind:'date',date:'2026-12-04'},deadline:{kind:'date',date:'2026-12-06'},durationMinutes:35};
  const timed={...task,id:id(906),title:'Exact task',start:{kind:'instant',timestamp:at}};
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,tag,done,waiting,timed]});
  let version=(await repo.workflowWorkspace()).viewVersion;
  const rule=(n,overrides={})=>({id:id(n),name:'Rule '+n,list:'all',condition:'unblocked',action:'tomorrow',enabled:true,trigger:'manual',...overrides});
  const rules=[rule(907,{tag:tag.id}),rule(908,{action:'today',tag:tag.id})];
  const preview=await repo.previewWorkflow(rules,today,zone,version);
  assert.equal(preview.matched,1);assert.equal(preview.blocked,null);assert.equal(preview.changes[0].id,waiting.id);assert.equal(preview.changes[0].after.start.date,'2026-12-06');assert.deepEqual(preview.changes[0].after.deadline,waiting.deadline);assert.equal(preview.changes[0].after.durationMinutes,35);assert.match(preview.issues[0].reason,/冲突/);
  await assert.rejects(repo.executeWorkflow(rules,today,zone,version,op(903),at),/先保存/);
  await assert.rejects(repo.saveWorkflow([rule(907,{condition:'capacity-tight'})],version),/unsupported V3/);
  await assert.rejects(repo.saveWorkflow([rule(907,{action:'done'})],version),/unsupported V3/);
  await assert.rejects(repo.saveWorkflow([rule(907,{trigger:'created'})],version),/unsupported V3/);
  const mixed=await repo.previewWorkflow([...rules,rule(909,{action:'high'})],today,zone,version);
  assert.equal(mixed.blocked,null);assert.equal(mixed.changes[0].kind,'combined');
  assert.match((await repo.previewWorkflow([rule(910,{condition:'any',action:'clear-date'})],today,zone,version)).blocked,/不能安全/);
  await repo.saveWorkflow(rules,version);
  await assert.rejects(repo.executeWorkflow(rules,today,zone,version,op(903),at),/view-changed/);
  version=(await repo.workflowWorkspace()).viewVersion;
  await assert.rejects(repo.executeWorkflow(rules,'2026-12-04',zone,version,op(903),at),/日期已变化/);
  await repo.execute(op(904),{type:'task.edit',id:waiting.id,baseRevision:'1',patch:{title:'Pending edit'}},at);
  version=(await repo.workflowWorkspace()).viewVersion;
  assert.match((await repo.previewWorkflow(rules,today,zone,version)).blocked,/尚未确认/);
  await assert.rejects(repo.executeWorkflow(rules,today,zone,version,op(905),at),/尚未确认/);
  assert.equal((await repo.workflowWorkspace()).logs.length,0);
 }finally{store.destroy()}
});

const stageRule={id:id(930),name:'Start',list:list.id,condition:'todo',action:'doing',enabled:true,trigger:'manual'};
test('V3 workflow stages and patches different tasks atomically, then undoes both stages exactly after restart',()=>use(async(repo,store)=>{
 const other={...list,id:id(931),name:'Other'},running={...task,id:id(932),stage:'doing'},separate={...task,id:id(933),listId:other.id};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[running,other,separate]});
 const rules=[stageRule,{...stageRule,id:id(934),condition:'doing',action:'todo',name:'Reset'},
  {...stageRule,id:id(935),list:other.id,action:'high',name:'Raise'}];
 await repo.saveWorkflow(rules,await repo.catalogVersion());
 const v=await repo.catalogVersion(),readTasks=()=>Promise.all([task,running,separate].map(r=>repo.find(r.id)));
 const execute=()=>repo.executeWorkflow(rules,'2026-12-05','UTC',v,op(930),at);
 store.failNext();await assert.rejects(execute(),/injected/);
 assert.deepEqual(await readTasks(),[task,running,separate]);assert.equal((await repo.workflowWorkspace()).logs.length,0);
 const run=await execute(),after=await readTasks();
 assert.equal(run.command.type,'transaction.apply');
 assert.deepEqual(run.command.commands.map(c=>c.type).sort(),['task.patch','task.stage','task.stage']);
 assert.deepEqual(after[0],{...task,revision:'2',stage:'doing'});
 assert.deepEqual(after[1],{...task,id:running.id,revision:'2'});
 assert.deepEqual(after[2],{...separate,revision:'2',priority:3});
 store.close();store.reopen();
 let model=await repo.workflowWorkspace();
 assert.equal(model.logs[0].trigger,'manual');assert.equal(model.logs[0].canUndo,false);
 assert.deepEqual(model.logs[0].changes.find(c=>c.id===running.id),{id:running.id,title:running.title,before:{stage:'doing'},after:{stage:'todo'}});
 await repo.receiveReceipt(ack(run,'2','2'));
 await assert.rejects(repo.undoWorkflow(run.operationId,await repo.catalogVersion(),op(931),at),/不能安全撤销/);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:after});
 model=await repo.workflowWorkspace();assert.equal(model.logs[0].canUndo,true);
 const undo=await repo.undoWorkflow(run.operationId,model.viewVersion,op(931),at),restored=await readTasks();
 assert.deepEqual(restored,[task,running,separate].map(r=>({...r,revision:'3'})));
 await repo.receiveReceipt(ack(undo,'3','3'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:restored});
 assert.equal((await repo.workflowWorkspace()).logs[0].undone,true);
 assert.equal((await repo.status()).pending.length,0);
}));

test('V3 workflow diagnoses custom stages and refuses same-task mixed writes for the entire run',()=>use(async repo=>{
 const custom={id:'custom:'+id(936),name:'Review',stage:'doing',color:'#6784da'};
 const configured={...list,revision:'2',statusConfig:{rows:[custom],defaultId:null}};
 const bound={...task,id:id(937),stage:'doing',customStage:{listId:list.id,id:custom.id}};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[configured,bound]});
 const rules=[{...stageRule,condition:'any'},{...stageRule,id:id(938),condition:'any',action:'high'}];
 await repo.saveWorkflow(rules,await repo.catalogVersion());
 const v=await repo.catalogVersion(),preview=await repo.previewWorkflow(rules,'2026-12-05','UTC',v);
 assert.match(preview.issues.find(i=>i.taskId===bound.id).reason,/自定义状态/);
 assert.match(preview.blocked,/同一任务.*状态/);
 await assert.rejects(repo.executeWorkflow(rules,'2026-12-05','UTC',v,op(932),at),/同一任务.*状态/);
 assert.deepEqual(await repo.find(bound.id),bound);assert.deepEqual(await repo.find(task.id),task);
 assert.equal((await repo.status()).pending.length,0);assert.deepEqual((await repo.workflowWorkspace()).logs,[]);
 const reset={...stageRule,condition:'doing',action:'todo'};
 const result=await repo.previewWorkflow([reset],'2026-12-05','UTC',v);
 assert.equal(result.matched,0);assert.match(result.issues[0].reason,/自定义状态/);
}));

test('V3 workflow stage checks the confirmed list revision on preview, execution and undo',()=>use(async repo=>{
 const rules=[stageRule],day='2026-12-05';
 await repo.saveWorkflow(rules,await repo.catalogVersion());
 const before=await repo.catalogVersion();
 const custom={id:'custom:'+id(940),name:'Review',stage:'doing',color:'#6784da'};
 const configure=await repo.execute(op(940),await repo.statusMigration(list.id,{rows:[custom],defaultId:null},before),at);
 const pending=await repo.catalogVersion();
 assert.match((await repo.previewWorkflow(rules,day,'UTC',pending)).blocked,/尚未确认/);
 await assert.rejects(repo.executeWorkflow(rules,day,'UTC',pending,op(941),at),/尚未确认/);
 const configured=await repo.find(list.id);
 await repo.receiveReceipt(ack(configure,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[configured]});
 await assert.rejects(repo.executeWorkflow(rules,day,'UTC',before,op(941),at),/view-changed/);
 const run=await repo.executeWorkflow(rules,day,'UTC',await repo.catalogVersion(),op(941),at);
 assert.deepEqual(run.command,{type:'task.stage',id:task.id,baseRevision:'1',listRevision:'2',value:'doing'});
 const row=await repo.find(task.id);
 await repo.receiveReceipt(ack(run,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[row]});
 assert.equal((await repo.workflowWorkspace()).logs[0].canUndo,true);
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...configured,revision:'3',name:'Renamed'}]});
 const model=await repo.workflowWorkspace();assert.equal(model.logs[0].canUndo,false);
 await assert.rejects(repo.undoWorkflow(run.operationId,model.viewVersion,op(942),at),/不能安全撤销/);
 assert.deepEqual(await repo.find(task.id),row);assert.equal((await repo.status()).pending.length,0);
}));

test('V3 workflow preserves legacy config, rejects damaged config or stage journals and never overwrites them',()=>use(async(repo,store)=>{
 const namespace=canonical([w,d,'1']),put=(k,v)=>store.transact(namespace,'readwrite',t=>t.put(k,canonical(v)));
 const old={rules:[{id:id(942),name:'Old',list:'all',condition:'any',action:'today',enabled:true}],auto:false,lastRun:'',snapshot:'none',snapshotAt:'21:00'};
 await put('workflow-config',old);assert.deepEqual((await repo.workflowWorkspace()).state,old);
 const rules=[stageRule];await repo.saveWorkflow(rules,await repo.catalogVersion());
 assert.deepEqual((await repo.workflowWorkspace()).state,{...old,rules});assert.equal((await repo.status()).pending.length,0);
 const run=await repo.executeWorkflow(rules,'2026-12-05','UTC',await repo.catalogVersion(),op(943),at);
 await repo.receiveReceipt(ack(run,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[await repo.find(task.id)]});
 const [[key,raw]]=await store.transact(namespace,'readonly',t=>t.scan('workflow-run:')),journal=JSON.parse(raw),v=await repo.catalogVersion();
 for(const [k,bad] of [['workflow-config',{...old,auto:true}],[key,{...journal,changes:[{...journal.changes[0],listRevision:'7'}]}]]){
  await put(k,bad);
  await assert.rejects(repo.workflowWorkspace(),/workflow/);
  await assert.rejects(repo.saveWorkflow([],v),/workflow/);
  await assert.rejects(repo.undoWorkflow(run.operationId,v,op(944),at),/workflow/);
  assert.equal(await store.transact(namespace,'readonly',t=>t.get(k)),canonical(bad));
  assert.equal(await repo.catalogVersion(),v);assert.equal((await repo.status()).pending.length,0);
  await put(k,k===key?journal:{...old,rules});
 }
 assert.equal((await repo.workflowWorkspace()).logs[0].canUndo,true);
}));

test('V3 workflow journal and atomic mixed task operations survive failure and restart; undo requires confirmed unchanged tasks',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),today='2026-12-05',zone='UTC',tag={kind:'tag',id:id(910),workspaceId:w,revision:'1',name:'Priority only'};
  const dateTask={...task,id:id(911),title:'Date target',start:{kind:'date',date:'2026-12-04'},deadline:{kind:'date',date:today},durationMinutes:40};
  const priorityTask={...task,id:id(912),title:'Priority target',tagIds:[tag.id]};
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,tag,dateTask,priorityTask]});
  const rules=[{id:id(913),name:'Move overdue',list:'all',condition:'overdue',action:'tomorrow',enabled:true,trigger:'manual'},
   {id:id(914),name:'Priority tag',list:'all',tag:tag.id,condition:'unscheduled',action:'high',enabled:true,trigger:'manual'}];
  await repo.saveWorkflow(rules,(await repo.workflowWorkspace()).viewVersion);
  let version=(await repo.workflowWorkspace()).viewVersion;
  store.failNext();
  await assert.rejects(repo.executeWorkflow(rules,today,zone,version,op(910),at),/injected/);
  assert.deepEqual(await repo.find(dateTask.id),dateTask);assert.equal((await repo.status()).pending.length,0);assert.equal((await repo.workflowWorkspace()).logs.length,0);
  const op1=await repo.executeWorkflow(rules,today,zone,version,op(910),at);
  assert.equal(op1.command.type,'transaction.apply');assert.equal(op1.command.commands.length,2);
  const predicted=[await repo.find(dateTask.id),await repo.find(priorityTask.id)];
  assert.equal(predicted[0].start.date,'2026-12-06');assert.equal(predicted[1].priority,3);
  store.close();store.reopen();
  let model=await repo.workflowWorkspace();assert.equal(model.logs[0].state,'pending');assert.equal(model.logs[0].canUndo,false);assert.deepEqual(canonical(model.state.rules),canonical(rules));
  await assert.rejects(repo.undoWorkflow(op1.operationId,model.viewVersion,op(911),at),/不能安全撤销/);
  await repo.receiveReceipt(ack(op1,'1','2'));assert.equal((await repo.workflowWorkspace()).logs[0].state,'pending');
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:predicted});
  model=await repo.workflowWorkspace();assert.equal(model.logs[0].state,'confirmed');assert.equal(model.logs[0].canUndo,true);
  await repo.pruneConfirmedHistory('1');model=await repo.workflowWorkspace();assert.equal(model.logs[0].canUndo,true);
  const inverse=await repo.undoWorkflow(op1.operationId,model.viewVersion,op(911),at);
  model=await repo.workflowWorkspace();assert.equal(model.logs[0].undoState,'pending');assert.equal(model.logs[0].undone,false);assert.equal(model.logs[0].canUndo,false);
  await assert.rejects(repo.undoWorkflow(op1.operationId,model.viewVersion,op(912),at),/不能安全撤销/);
  const restored=[await repo.find(dateTask.id),await repo.find(priorityTask.id)];
  await repo.receiveReceipt(ack(inverse,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:restored});
  model=await repo.workflowWorkspace();assert.equal(model.logs[0].undone,true);assert.equal(restored[0].start.date,'2026-12-04');assert.equal(restored[0].deadline.date,today);assert.equal(restored[0].durationMinutes,40);assert.equal(restored[1].priority,0);
  const next=await repo.executeWorkflow(rules,today,zone,model.viewVersion,op(913),at);
  const after=[await repo.find(dateTask.id),await repo.find(priorityTask.id)];
  await repo.receiveReceipt(ack(next,'3','4'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:after});
  await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[{...after[1],title:'Changed remotely',revision:'5'}]});
  model=await repo.workflowWorkspace();assert.equal(model.logs[0].canUndo,false);
  await assert.rejects(repo.undoWorkflow(next.operationId,model.viewVersion,op(914),at),/不能安全撤销/);
  const other=createV3Repository(store,{...scope,deviceId:'20000000-0000-4000-8000-000000000002'});await other.bootstrap(initial);assert.equal((await other.workflowWorkspace()).logs.length,0);assert.equal((await other.workflowWorkspace()).state.rules.length,0);
 }finally{store.destroy()}
});

test('V3 workflow rejects over-limit previews without creating partial operations and retains terminal conflict evidence',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),today='2026-12-05',zone='UTC';
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:51},(_,i)=>({...task,id:id(2000+i),title:'Rule task '+i}))]});
  const rule={id:id(915),name:'High priority',list:'all',condition:'any',action:'high',enabled:true,trigger:'manual'};
  await repo.saveWorkflow([rule],(await repo.workflowWorkspace()).viewVersion);
  let version=(await repo.workflowWorkspace()).viewVersion;
  const preview=await repo.previewWorkflow([rule],today,zone,version);
  assert.equal(preview.matched,51);assert.equal(preview.rows.length,50);assert.match(preview.blocked,/超过 50/);
  await assert.rejects(repo.executeWorkflow([rule],today,zone,version,op(915),at),/超过 50/);
  assert.equal((await repo.status()).pending.length,0);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,id:id(2050),title:'Rule task 50',status:'completed',completedAt:at,revision:'2'}]});
  version=(await repo.workflowWorkspace()).viewVersion;
  const op1=await repo.executeWorkflow([rule],today,zone,version,op(915),at);
  await repo.receiveReceipt({...ack(op1,'1',null),status:'conflict',reason:'field-conflict'});
  assert.equal((await repo.workflowWorkspace()).logs[0].state,'conflict');
  await repo.discardRejected();const model=await repo.workflowWorkspace();assert.equal(model.logs[0].state,'conflict');assert.equal(model.logs[0].canUndo,false);
  assert.equal((await repo.find(id(2000))).priority,0);
 }finally{store.destroy()}
});

test('V3 task.patch updates seven permitted attributes atomically with one exact revision and preserves unrelated facts',()=>use(async(repo,store)=>{
 const change={type:'task.patch',id:task.id,baseRevision:'1',patch:{title:'Updated',notes:'Notes',priority:3,start:{kind:'date',date:'2026-12-06'},deadline:{kind:'instant',timestamp:at},durationMinutes:90,points:12}};
 for(const patch of [{},{status:'completed'},{priority:null},{durationMinutes:0},{points:100000},{start:{kind:'date',date:'2026-02-30'}},{title:' '},{notes:null}])assert.throws(()=>validateCommand({...change,patch}));
 store.failNext();await assert.rejects(repo.execute(op(2201),change,at),/injected/);
 assert.deepEqual(await repo.find(task.id),task);
 assert.equal((await repo.status()).pending.length,0);
 const request=await repo.execute(op(2201),change,at);
 const result=await repo.find(task.id);
 assert.deepEqual(result,{...task,...change.patch,revision:'2'});
 assert.equal((await repo.status()).pending.length,1);
 await repo.receiveReceipt(ack(request,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[result]});
 await assert.rejects(repo.execute(op(2202),change,at),/revision-conflict/);
 const clear=await repo.execute(op(2202),{type:'task.patch',id:task.id,baseRevision:'2',patch:{start:null}},at);
 const cleared=await repo.find(task.id);assert.equal(cleared.start,null);assert.deepEqual(cleared.deadline,change.patch.deadline);assert.equal(cleared.revision,'3');
 await repo.receiveReceipt(ack(clear,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[cleared]});
 const noop=await repo.execute(op(2203),{type:'task.patch',id:task.id,baseRevision:'3',patch:{start:null,points:12}},at);
 assert.deepEqual(await repo.find(task.id),cleared);
 await repo.receiveReceipt(ack(noop,'2','3'));assert.equal((await repo.status()).pending.length,0);
}));

test('V3 workflow combines date and priority in one task revision and supports previously persisted legacy journal commands',()=>use(async(repo)=>{
 const {workflowCommand,validateWorkflowJournal}=await import('../../src/core/v3/workflow.ts');
 const rule=(n,action)=>({id:id(n),name:action,list:'all',condition:'any',action,enabled:true,trigger:'manual'});
 const rules=[rule(2201,'tomorrow'),rule(2202,'high')],today='2026-12-05';
 await repo.saveWorkflow(rules,(await repo.workflowWorkspace()).viewVersion);
 const version=(await repo.workflowWorkspace()).viewVersion;
 const preview=await repo.previewWorkflow(rules,today,'UTC',version);
 assert.equal(preview.matched,1);assert.equal(preview.blocked,null);assert.equal(preview.changes[0].kind,'combined');
 const o=await repo.executeWorkflow(rules,today,'UTC',version,op(2204),at);
 assert.deepEqual(o.command,{type:'task.patch',id:task.id,baseRevision:'1',patch:{start:{kind:'date',date:'2026-12-06'},priority:3}});
 const result=await repo.find(task.id);assert.equal(result.revision,'2');
 await repo.receiveReceipt(ack(o,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[result]});
 const inverse=await repo.undoWorkflow(o.operationId,(await repo.workflowWorkspace()).viewVersion,op(2205),at);
 assert.deepEqual(inverse.command,{type:'task.patch',id:task.id,baseRevision:'2',patch:{start:null,priority:0}});
 const restored=await repo.find(task.id);assert.equal(restored.revision,'3');assert.equal(restored.start,null);assert.equal(restored.priority,0);
 const changes=[{kind:'priority',id:task.id,title:task.title,baseRevision:'1',before:0,after:3}];
 const legacy={sequence:'1',operation:{...o,command:workflowCommand(changes,false,true)},at,changes,undo:{sequence:'2',operation:{...inverse,command:workflowCommand(changes,true,true)},at}};
 assert.doesNotThrow(()=>validateWorkflowJournal(legacy));
 assert.throws(()=>validateWorkflowJournal({...legacy,operation:{...legacy.operation,command:{...legacy.operation.command,patch:{priority:2}}}}),/journal command mismatch/);
}));

test('V3 manual progress is an independent bounded attribute; 100 percent does not complete tasks or grant points',()=>use(async(repo,store)=>{
 const {patchTask,taskFields,taskTiming}=await import('../../src/features/tasks/v3/task-intents.ts');
 const command={type:'task.patch',id:task.id,baseRevision:'1',patch:{manualProgress:100,points:20}};
 for(const value of [-1,101,0.5,'50',true,undefined])assert.throws(()=>validateCommand({...command,patch:{manualProgress:value}}));
 assert.throws(()=>validateRow({...task,manualProgress:null},w));
 assert.throws(()=>validateRow({...task,manualProgress:101},w));
 store.failNext();await assert.rejects(repo.execute(op(2301),command,at),/injected/);
 assert.deepEqual(await repo.find(task.id),task);
 const staged=await repo.execute(op(2301),command,at);const row=await repo.find(task.id);
 assert.equal(row.manualProgress,100);assert.equal(row.status,'pending');assert.equal(row.completedAt,null);assert.equal(await repo.pointsBalance(),0);assert.equal(row.revision,'2');
 await repo.receiveReceipt(ack(staged,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[row]});
 const complete=await repo.execute(op(2302),{type:'task.complete',id:task.id,baseRevision:'2'},at);const finished=await repo.find(task.id);
 assert.equal(finished.manualProgress,100);assert.equal(await repo.pointsBalance(),20);
 await repo.receiveReceipt(ack(complete,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[finished]});
 await assert.rejects(repo.execute(op(2303),{type:'task.patch',id:task.id,baseRevision:'3',patch:{manualProgress:null}},at),/lifecycle-conflict/);
 const reopen=await repo.execute(op(2303),{type:'task.reopen',id:task.id,baseRevision:'3'},at);
 const reopened=await repo.find(task.id);assert.equal(reopened.manualProgress,100);assert.equal(await repo.pointsBalance(),0);
 await repo.receiveReceipt(ack(reopen,'3','4'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[reopened]});
 const clear=patchTask(reopened,taskFields(reopened),taskTiming(reopened),20,null);
 assert.deepEqual(clear.patch,{manualProgress:null});
 const clearing=await repo.execute(op(2304),clear,at),cleared=await repo.find(task.id);assert.equal(Object.hasOwn(cleared,'manualProgress'),false);
 await repo.receiveReceipt(ack(clearing,'4','5'));await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[cleared]});
 assert.equal(patchTask(cleared,taskFields(cleared),taskTiming(cleared),20,null),null);
}));

test('V3 checklist progress uses all pages, not the currently displayed 100 rows',()=>use(async(repo)=>{
 const children=Array.from({length:205},(_,i)=>({kind:'checklist',id:id(2400+i),workspaceId:w,revision:'1',taskId:task.id,text:'Check '+i,done:i>=100,sortKey:'7fffffffffffffff'}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...children]});
 const first=await repo.taskDetail(task.id);
 assert.equal(first.checklist.length,100);assert.equal(first.checklist.filter(c=>c.done).length,0);
 assert.deepEqual(first.checklistSummary,{total:205,done:105});
 const second=await repo.taskDetail(task.id,first.nextChecklist);
 assert.deepEqual(second.checklistSummary,first.checklistSummary);
 await repo.execute(op(2305),{type:'checklist.edit',id:children[0].id,baseRevision:'1',text:children[0].text,done:true,sortKey:children[0].sortKey},at);
 assert.deepEqual((await repo.taskDetail(task.id)).checklistSummary,{total:205,done:106});
}));

test('V3 list statuses use stable identity and atomic fallback for pending, completed and deleted tasks',()=>use(async(repo,store)=>{
 const {effectiveStatus}=await import('../../src/core/v3/task-status.ts');
 const custom={id:'custom:'+id(2500),name:'Review',stage:'doing',color:'#6784da'},config={rows:[custom],defaultId:null};
 let version=(await repo.taskWorkspace(null)).viewVersion;
 const create=await repo.statusMigration(list.id,config,version);
 assert.deepEqual(create.members,[]);
 const configured=await repo.execute(op(2500),create,at,'application',version);
 const configuredList=await repo.find(list.id);
 await repo.receiveReceipt(ack(configured,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[configuredList]});
 const stage={type:'task.stage',id:task.id,baseRevision:'1',listRevision:'2',value:custom.id};
 await assert.rejects(repo.execute(op(2501),{...stage,listRevision:'1'},at),/status-config-conflict/);
 const change=await repo.execute(op(2501),stage,at),bound=await repo.find(task.id);
 assert.equal(bound.status,'pending');assert.equal(bound.stage,'doing');assert.equal(effectiveStatus(bound,configuredList).name,'Review');assert.equal(await repo.pointsBalance(),0);
 await repo.receiveReceipt(ack(change,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[bound]});
 const completed={...bound,id:id(2501),status:'completed',completedAt:at},deleted={...bound,id:id(2502),status:'deleted',deletedAt:at};
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...completed,revision:'1'},{...deleted,revision:'1'}]});
 version=(await repo.taskWorkspace(null)).viewVersion;
 const migration=await repo.statusMigration(list.id,{rows:[],defaultId:null},version);
 assert.equal(migration.members.length,3);
 await assert.rejects(repo.execute(op(2502),{...migration,members:migration.members.slice(1)},at),/status-membership-conflict/);
 store.failNext();await assert.rejects(repo.execute(op(2502),migration,at),/injected/);
 assert.equal((await repo.find(task.id)).customStage.id,custom.id);
 const invalidList={...configuredList,revision:'3'};delete invalidList.statusConfig;
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[invalidList]}),/invalid task binding/);
 const applied=await repo.execute(op(2502),migration,at),rows=await Promise.all([list.id,task.id,completed.id,deleted.id].map(id=>repo.find(id)));
 assert.equal(rows[0].statusConfig,undefined);for(const r of rows.slice(1)){assert.equal(r.customStage,undefined);assert.equal(r.stage,'doing')}
 assert.equal(rows[2].status,'completed');assert.equal(rows[3].status,'deleted');
 await repo.receiveReceipt(ack(applied,'4','3'));await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:rows});
 assert.equal((await repo.status()).pending.length,0);
}));

test('V3 custom status default, rename, cross-list move and invalid values preserve lifecycle',()=>use(async repo=>{
 const {effectiveStatus}=await import('../../src/core/v3/task-status.ts');
 const custom={id:'custom:'+id(2510),name:'Queued',stage:'todo',color:'#778396'};
 const config={rows:[custom],defaultId:custom.id};
 const list2={...list,id:id(2511),name:'Other'};
 const configured={...list,revision:'2',statusConfig:config};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[configured,list2]});
 assert.equal(effectiveStatus(task,configured).id,custom.id);
 const cmd={type:'task.stage',id:task.id,baseRevision:'1',listRevision:'2',value:custom.id};
 const stage=await repo.execute(op(2510),cmd,at),bound=await repo.find(task.id);
 await repo.receiveReceipt(ack(stage,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[bound]});
 const renamed={...configured,revision:'3',statusConfig:{...config,rows:[{...custom,name:'Ready'}]}};
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[renamed]});
 assert.equal(effectiveStatus(bound,renamed).name,'Ready');
 await repo.execute(op(2511),{type:'task.organize',id:task.id,baseRevision:'2',listId:list2.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:task.sortKey},at);
 const moved=await repo.find(task.id);assert.equal(moved.customStage,undefined);assert.equal(effectiveStatus(moved,list2).id,'todo');assert.equal(moved.status,'pending');
 for(const invalid of [{rows:[{...custom,name:'已完成'}],defaultId:null},{rows:[custom,custom],defaultId:null},{rows:[{...custom,stage:'doing'}],defaultId:custom.id}])assert.throws(()=>validateCommand({type:'list.statusConfig',id:list.id,baseRevision:'3',config:invalid,members:[]}));
}));

test('V3 plan length is independent of estimate; lock protects scheduling, segments and explicit unlock',()=>use(async(repo,store)=>{
 const plan={minutes:75,segments:[{id:id(2600),dateTime:'2026-12-06T23:30',minutes:90}],locked:true};
 const command={type:'task.plan',id:task.id,baseRevision:'1',plan};
 for(const bad of [{...plan,minutes:null},{...plan,minutes:1441},{...plan,segments:[...plan.segments,...plan.segments]},{...plan,segments:[{...plan.segments[0],dateTime:'2026-02-30T09:00'}]}])assert.throws(()=>validateCommand({...command,plan:bad}));
 store.failNext();await assert.rejects(repo.execute(op(2600),command,at),/injected/);assert.deepEqual(await repo.find(task.id),task);
 const lock=await repo.execute(op(2600),command,at),locked=await repo.find(task.id);
 assert.equal(locked.durationMinutes,30);assert.deepEqual(locked.plan,plan);assert.equal(locked.revision,'2');
 await repo.receiveReceipt(ack(lock,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[locked]});
 await assert.rejects(repo.execute(op(2601),{type:'task.patch',id:task.id,baseRevision:'2',patch:{start:{kind:'date',date:'2026-12-06'},title:'Should not change'}},at),/plan-locked/);
 await assert.rejects(repo.execute(op(2601),{type:'task.schedule',id:task.id,baseRevision:'2',start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:30},at),/plan-locked/);
 await assert.rejects(repo.execute(op(2601),{...command,baseRevision:'2',plan:{...plan,locked:false,minutes:60}},at),/plan-locked/);
 await assert.rejects(repo.execute(op(2601),{...command,baseRevision:'2',plan:null},at),/plan-locked/);
 const changed=await repo.execute(op(2601),{type:'task.patch',id:task.id,baseRevision:'2',patch:{durationMinutes:120,deadline:{kind:'date',date:'2026-12-08'}}},at),row=await repo.find(task.id);
 assert.deepEqual(row.plan,plan);assert.equal(row.durationMinutes,120);assert.equal(row.title,task.title);
 await repo.receiveReceipt(ack(changed,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[row]});
 const unlock=await repo.execute(op(2602),{...command,baseRevision:'3',plan:{...plan,locked:false}},at),unlocked=await repo.find(task.id);
 await repo.receiveReceipt(ack(unlock,'3','4'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[unlocked]});
 const clear=await repo.execute(op(2603),{...command,baseRevision:'4',plan:null},at),cleared=await repo.find(task.id);
 assert.equal(cleared.plan,undefined);assert.equal(cleared.durationMinutes,120);
 await repo.receiveReceipt(ack(clear,'4','5'));await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[cleared]});
 assert.equal((await repo.status()).pending.length,0);
}));

test('V3 supplemental time blocks are queried across midnight and keyboard/gesture commits are revision fenced',()=>use(async repo=>{
 const {blockProjection,blockCommand}=await import('../../src/core/v3/plan-blocks.ts');
 const {planBlockSnapshot}=await import('../../src/core/plan-block.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const plan={minutes:45,segments:[{id:id(2610),dateTime:'2026-12-06T23:30',minutes:90}],locked:false};
 const r={...task,revision:'2',start:{kind:'floating',dateTime:'2026-12-04T23:45'},plan};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[r]});
 const query={mode:'day',day:'2026-12-07',timeZone:zone,listId:null},page=await repo.planningPage(query);
 assert.equal(page.tasks[0].id,task.id);
 const projection=blockProjection(page.tasks,query.day,zone);
 assert.equal(projection.segments.length,1);assert.equal(projection.segments[0].ownerId,task.id);assert.equal(projection.segments[0].carryIn,true);assert.equal(projection.segments[0].endTime,'01:00');
 const expected={...planBlockSnapshot(projection.tasks[0],plan.segments[0].id),fence:page.viewVersion+':2'};
 assert.throws(()=>blockCommand(r,expected,{planMinutes:105},'999'),/规划已变化/);
 const command=blockCommand(r,expected,{planMinutes:105},page.viewVersion);
 assert.equal(command.type,'task.plan');assert.equal(command.plan.segments[0].minutes,105);assert.equal(command.plan.minutes,45);
 const primary={...planBlockSnapshot(projection.tasks[0]),fence:page.viewVersion+':2'};
 const resize=blockCommand(r,primary,{planMinutes:60},page.viewVersion);
 assert.equal(resize.plan.minutes,60);assert.deepEqual(resize.plan.segments,plan.segments);
 assert.equal(blockCommand(r,primary,{date:'2026-12-05',time:'09:00'},page.viewVersion).patch.start.dateTime,'2026-12-05T09:00');
 assert.throws(()=>blockCommand({...r,plan:{...plan,locked:true}},expected,{planMinutes:105},page.viewVersion),/已锁定/);
 const carry=await repo.planningPage({...query,day:'2026-12-05'});assert.equal(carry.tasks[0].id,task.id);
 const other=await repo.planningPage({...query,day:'2026-12-09'});assert.equal(other.tasks.length,0);
}));

test('V3 weekly capacity reads all lists, events, segments and exact instants; merges overlap across pages',()=>use(async(repo)=>{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const other={...list,id:id(2700),name:'Other'};
 const filler=Array.from({length:205},(_,i)=>({...task,id:id(2800+i),title:'Unscheduled '+i}));
 const scheduled={...task,revision:'2',start:{kind:'floating',dateTime:'2026-12-07T09:00'},plan:{minutes:60,segments:[{id:id(2701),dateTime:'2026-12-07T13:00',minutes:30}],locked:true}};
 const busy={...task,id:id(2702),listId:other.id,start:{kind:'floating',dateTime:'2026-12-07T09:30'},durationMinutes:60,stage:'doing'};
 const start=new Date('2026-12-07T10:00').toISOString(),end=new Date('2026-12-07T11:00').toISOString();
 const event={kind:'calendar',id:id(2703),workspaceId:w,revision:'1',title:'Busy event',start:{kind:'instant',timestamp:start},end:{kind:'instant',timestamp:end},archived:false};
 const allDay={...event,id:id(2704),start:{kind:'date',date:'2026-12-07'},end:{kind:'date',date:'2026-12-08'}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,other,scheduled,busy,event,allDay,...filler]});
 const version=(await repo.taskWorkspace(null)).viewVersion,q={date:'2026-12-07',days:3,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,week:defaultWeek()};
 const result=await repo.weeklyPlanning(q,version,+new Date('2026-12-07T08:00'));
 assert.equal(result.examined,210);assert.equal(result.unresolved,0);
 assert.equal(result.budgets[0].budget.capacity,540);assert.equal(result.budgets[0].budget.occupied,150);assert.equal(result.budgets[0].budget.remaining,390);
 assert.equal(result.proposal.length,0);
 const abort=new AbortController();abort.abort();await assert.rejects(repo.weeklyPlanning(q,version,Date.now(),abort.signal),/abort/i);
 await repo.execute(op(2700),{type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'Pending'}},at);
 await assert.rejects(repo.weeklyPlanning(q,version,Date.now()),/view-changed/);
 assert.match((await repo.weeklyPlanning(q,(await repo.taskWorkspace(null)).viewVersion,Date.now())).blocked,/先同步/);
}));

test('V3 weekly reflow keeps fixed intervals, checks deadline and revalidates an atomic proposal',()=>use(async(repo,store)=>{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const fixed={...task,id:id(2750),start:{kind:'floating',dateTime:'2026-12-07T09:00'},plan:{minutes:60,segments:[],locked:true}};
 const a={...task,revision:'2',title:'A',priority:3,start:{kind:'floating',dateTime:'2026-12-07T09:00'},deadline:{kind:'floating',dateTime:'2026-12-07T12:00'}};
 const b={...task,id:id(2751),title:'B',start:{kind:'floating',dateTime:'2026-12-07T09:00'},deadline:{kind:'date',date:'2026-12-07'}};
 const impossible={...task,id:id(2752),title:'Keep original',start:{kind:'floating',dateTime:'2026-12-07T09:00'},deadline:{kind:'floating',dateTime:'2026-12-07T09:15'}};
 const linked={...task,id:id(2753),start:{kind:'floating',dateTime:'2026-12-07T09:30'},dependsOn:[fixed.id]};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,a,b,fixed,impossible,linked]});
 const q={date:'2026-12-07',days:3,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,week:defaultWeek()},version=(await repo.taskWorkspace(null)).viewVersion,clock=new Date('2026-12-07T08:00').toISOString();
 const model=await repo.weeklyPlanning(q,version,Date.parse(clock));
 assert.deepEqual(model.proposal.map(r=>[r.id,r.to]),[[a.id,'10:00'],[b.id,'10:30']]);
 await assert.rejects(repo.executeWeeklyReflow(q,[{...model.proposal[0],to:'09:00'},model.proposal[1]],version,op(2750),clock),/预览已变化/);
 store.failNext();await assert.rejects(repo.executeWeeklyReflow(q,model.proposal,version,op(2750),clock),/injected/);
 assert.deepEqual(await repo.find(a.id),a);
 const request=await repo.executeWeeklyReflow(q,model.proposal,version,op(2750),clock);
 assert.equal(request.command.type,'transaction.apply');assert.equal(request.command.commands.length,2);
 const changed=[await repo.find(a.id),await repo.find(b.id)];
 assert.equal(changed[0].start.dateTime,'2026-12-07T10:00');assert.equal(changed[1].start.dateTime,'2026-12-07T10:30');
 for(const row of [fixed,impossible,linked])assert.deepEqual(await repo.find(row.id),row);
 await repo.receiveReceipt(ack(request,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:changed});
 assert.equal((await repo.status()).pending.length,0);
 await assert.rejects(repo.executeWeeklyReflow(q,model.proposal,version,op(2751),clock),/view-changed/);
}));

test('V3 smart planning respects all-list capacity, deadline, reserve, selected tasks and atomic splitting',()=>use(async(repo,store)=>{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const other={...list,id:id(3100),name:'Other'};
 const candidate={...task,revision:'2',durationMinutes:120,priority:3,deadline:{kind:'date',date:'2026-12-08'}};
 const secondary={...task,id:id(3101),durationMinutes:30,title:'Secondary'};
 const locked={...task,id:id(3102),title:'Locked',plan:{minutes:30,locked:true,segments:[]}};
 const linked={...task,id:id(3103),title:'Linked',dependsOn:[locked.id]};
 const overdue={...task,id:id(3104),title:'Past deadline',deadline:{kind:'date',date:'2026-12-06'}};
 const external={kind:'calendar',id:id(3105),workspaceId:w,revision:'1',title:'Busy',start:{kind:'floating',dateTime:'2026-12-07T09:30'},end:{kind:'floating',dateTime:'2026-12-07T10:00'},archived:false};
 const fixed={...task,id:id(3106),listId:other.id,title:'Fixed',start:{kind:'floating',dateTime:'2026-12-08T09:00'},durationMinutes:30};
 const unrelated={...task,id:id(3107),listId:other.id,title:'Excluded other list'};
 const finished={kind:'focus',id:id(3108),workspaceId:w,revision:'1',taskId:candidate.id,ownerDeviceId:scope.deviceId,startedAt:'2026-12-05T08:00:00.000Z',endedAt:'2026-12-05T08:30:00.000Z',status:'finished'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,other,candidate,secondary,locked,linked,overdue,external,fixed,unrelated,finished]});
 const week=defaultWeek().map(r=>({...r,start:'09:00',end:'10:30'}));
 const q={date:'2026-12-07',days:3,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,week,split:true,reserve:10,includeBacklog:true,listId:list.id};
 const clock=new Date('2026-12-07T08:00').toISOString(),version=(await repo.taskWorkspace(null)).viewVersion;
 const model=await repo.smartPlanning(q,version,Date.parse(clock));
 assert.equal(model.blocked,null);
 const p=model.placements.find(r=>r.id===candidate.id);assert.ok(p);assert.equal(p.parts.reduce((sum,r)=>sum+r.minutes,0),90);assert.ok(p.parts.length>1);
 assert.deepEqual(p.parts,[{date:'2026-12-07',time:'09:00',minutes:30},{date:'2026-12-07',time:'10:00',minutes:24},{date:'2026-12-08',time:'09:30',minutes:36}]);
 assert.equal(model.capacity[0].reserved,6);assert.equal(model.capacity[1].reserved,6);
 assert.ok(model.placements.some(r=>r.id===secondary.id));assert.ok(!model.placements.some(r=>r.id===unrelated.id));
 for(const row of [locked,linked,overdue])assert.ok(model.skipped.some(r=>r.id===row.id));
 assert.ok(!(await repo.smartPlanning({...q,split:false},version,Date.parse(clock))).placements.some(r=>r.id===candidate.id));
 await assert.rejects(repo.executeSmartPlanning(q,model.placements,[unrelated.id],version,op(3100),clock),/预览已变化/);
 await assert.rejects(repo.executeSmartPlanning(q,model.placements.map(r=>r.id===candidate.id?{...r,parts:[{date:'2026-12-07',time:'09:00',minutes:120}]}:r),[candidate.id],version,op(3100),clock),/预览已变化/);
 store.failNext();await assert.rejects(repo.executeSmartPlanning(q,model.placements,[candidate.id],version,op(3100),clock),/injected/);
 assert.deepEqual(await repo.find(candidate.id),candidate);
 const request=await repo.executeSmartPlanning(q,model.placements,[candidate.id],version,op(3100),clock);
 assert.equal(request.command.type,'task.plan');assert.equal(request.command.start.dateTime,'2026-12-07T09:00');
 const row=await repo.find(candidate.id);assert.equal(row.revision,'3');assert.equal(row.durationMinutes,120);assert.equal(row.plan.minutes,30);assert.equal(row.plan.segments.length,2);assert.equal(row.plan.segments.reduce((sum,r)=>sum+r.minutes,0),60);assert.deepEqual(await repo.find(secondary.id),secondary);
 await repo.receiveReceipt(ack(request,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[row]});
 assert.equal((await repo.status()).pending.length,0);
 await assert.rejects(repo.executeSmartPlanning(q,model.placements,[candidate.id],version,op(3101),clock),/view-changed/);
}));

test('V3 compound task plan validates start and preserves locked schedules',()=>use(async(repo)=>{
 const plan={minutes:30,segments:[],locked:true};
 const r=await repo.execute(op(3110),{type:'task.plan',id:task.id,baseRevision:'1',plan,start:{kind:'floating',dateTime:'2026-12-07T09:00'}},at);
 const locked=await repo.find(task.id);
 await repo.receiveReceipt(ack(r,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[locked]});
 const command={type:'task.plan',id:task.id,baseRevision:'2',plan:{...plan,locked:false}};
 await assert.rejects(repo.execute(op(3111),{...command,start:{kind:'floating',dateTime:'2026-12-07T10:00'}},at),/plan-locked/);
 for(const bad of [null,{kind:'date',date:'2026-12-07'},{kind:'floating',dateTime:'2026-02-30T09:00'}])await assert.rejects(repo.execute(op(3111),{...command,start:bad},at),/invalid/);
 await assert.rejects(repo.execute(op(3111),{...command,plan:null,start:{kind:'floating',dateTime:'2026-12-07T09:00'}},at),/invalid/);
 assert.deepEqual(await repo.find(task.id),locked);
}));

test('V3 board uses authoritative list configuration, multi-tag lanes and fenced cross-lane commands',()=>use(async(repo,store)=>{
 const {boardLanes,boardGesture,boardCommand}=await import('../../src/core/v3/board.ts');
 const custom={id:'custom:'+id(3200),name:'Review',stage:'doing',color:'#6784da'};
 const def={id:'custom:'+id(3201),name:'Ready',stage:'todo',color:'#778396'};
 const source={...list,revision:'2',statusConfig:{rows:[def,custom],defaultId:def.id}};
 const dest={...list,id:id(3202),name:'Other'};
 const tag={kind:'tag',id:id(3203),workspaceId:w,revision:'1',name:'Tag'};
 const row={...task,revision:'2',tagIds:[tag.id],points:7};
 await repo.bootstrap({...initial,cursor:'1',rows:[source,dest,tag,row]});
 const q={mode:'board',day:'2026-12-07',timeZone:'UTC',listId:source.id},page=await repo.planningPage(q);
 assert.deepEqual(page.boardLists,[source]);assert.deepEqual(page.boardTags,[tag]);
 const scope={group:'status',listId:source.id,showCompleted:true},v=page.viewVersion;
 assert.equal(boardLanes(page.tasks,page.boardLists,page.boardTags,scope)[0].id,def.id);
 assert.equal(boardLanes(page.tasks,page.boardLists,page.boardTags,scope)[0].rows[0].id,row.id);
 const gesture=boardGesture(row,source,scope,v);
 assert.throws(()=>boardCommand(gesture,row,{...source,revision:'3'},scope,v,custom.id,[source,dest]),/已变化/);
 assert.throws(()=>boardCommand(gesture,row,source,scope,'999',custom.id,[source,dest]),/已变化/);
 const change=boardCommand(gesture,row,source,scope,v,custom.id,[source,dest]);assert.equal(change.type,'task.stage');
 store.failNext();await assert.rejects(repo.execute(op(3200),change,at),/injected/);assert.deepEqual(await repo.find(row.id),row);
 const op1=await repo.execute(op(3200),change,at),review=await repo.find(row.id);
 assert.equal(review.stage,'doing');assert.equal(review.customStage.id,custom.id);assert.equal(review.status,'pending');
 await repo.receiveReceipt(ack(op1,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[review]});
 const next=(await repo.planningPage({...q,listId:null})).viewVersion,global={group:'status',listId:null,showCompleted:true};
 assert.equal(boardCommand(boardGesture(review,source,global,next),review,source,global,next,'doing',[source,dest]),null);
 const moveScope={...global,group:'list'};
 const cmd=boardCommand(boardGesture(review,source,moveScope,next),review,source,moveScope,next,'list:'+dest.id,[source,dest]);
 assert.equal(cmd.type,'task.organize');assert.deepEqual(cmd.tagIds,row.tagIds);
 const op2=await repo.execute(op(3201),cmd,at),moved=await repo.find(row.id);assert.equal(moved.listId,dest.id);assert.equal(moved.customStage,undefined);assert.equal(moved.stage,'doing');
 await repo.receiveReceipt(ack(op2,'3','4'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[moved]});
 const tagScope={...global,group:'tag'},current=(await repo.planningPage({...q,listId:null})).viewVersion;
 assert.equal(boardLanes([moved],[dest],[tag],tagScope)[0].rows[0].id,row.id);
 assert.throws(()=>boardCommand(boardGesture(moved,dest,tagScope,current),moved,dest,tagScope,current,'done',[dest]),/不可移动/);
 const done=boardCommand(boardGesture(moved,dest,global,current),moved,dest,global,current,'done',[dest]);
 assert.equal(done.type,'task.complete');await repo.execute(op(3202),done,at);
 assert.equal((await repo.find(row.id)).status,'completed');assert.equal(await repo.pointsBalance(),7);
}));

test('V3 board window aggregates complete local pages and never reports a truncated count as complete',()=>use(async repo=>{
 const tag={kind:'tag',id:id(4999),workspaceId:w,revision:'1',name:'Late tag'};
 const rows=[task,...Array.from({length:124},(_,i)=>({...task,id:id(4000+i),title:'Board '+i,...(i===123?{tagIds:[tag.id]}:{})}))];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,tag,...rows]});
 const q={mode:'board',day:'2026-12-07',timeZone:'UTC',listId:null};
 const first=await repo.planningPage(q);assert.equal(first.tasks.length,50);assert.ok(first.next);
 const whole=await repo.boardWindow(q,first.viewVersion);assert.equal(whole.tasks.length,125);assert.equal(whole.next,null);assert.deepEqual(whole.boardTags,[tag]);assert.equal(whole.examinedTasks,125);
 const {boardLanes}=await import('../../src/core/v3/board.ts');
 assert.equal(boardLanes(whole.tasks,whole.boardLists,whole.boardTags,{group:'status',listId:null,showCompleted:true})[0].rows.length,125);
 assert.equal((await repo.boardWindow(q,'999')).status,'restart');
 const c=new AbortController();c.abort();await assert.rejects(repo.boardWindow(q,first.viewVersion,c.signal),{name:'AbortError'});
 const big=[...rows,...Array.from({length:876},(_,i)=>({...task,id:id(5000+i),title:'Large '+i}))];
 await repo.bootstrap({...initial,cursor:'2',rows:[list,tag,...big]});
 const p=await repo.planningPage(q),limited=await repo.boardWindow(q,p.viewVersion);
 assert.deepEqual(limited,p);assert.ok(limited.next);
}));

test('original row reads referenced labels outside catalog page and bounded checklist facts in same fence',()=>use(async repo=>{
 const catalogs=Array.from({length:101},(_,i)=>({kind:'list',id:id(7000+i),workspaceId:w,revision:'1',name:'List '+i,folderId:null}));
 const tags=Array.from({length:101},(_,i)=>({kind:'tag',id:id(8000+i),workspaceId:w,revision:'1',name:'Tag '+i}));
 const row={...task,id:id(9000),listId:catalogs.at(-1).id,tagIds:[tags.at(-1).id]};
 const many={...row,id:id(9001),title:'Large checklist'};
 const children=[{kind:'checklist',id:id(10000),workspaceId:w,revision:'1',taskId:row.id,text:'done',done:true,sortKey:'7fffffffffffffff'},...Array.from({length:101},(_,i)=>({kind:'checklist',id:id(10100+i),workspaceId:w,revision:'1',taskId:many.id,text:'check '+i,done:false,sortKey:'7fffffffffffffff'}))];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...catalogs,...tags,row,many,...children]});
 const view=await repo.taskWorkspace({kind:'list',listId:row.listId});
 assert.equal(view.lists.some(r=>r.id===row.listId),false);
 assert.equal(view.rowLists.find(r=>r.id===row.listId).name,catalogs.at(-1).name);
 assert.equal(view.rowTags.find(r=>r.id===tags.at(-1).id).name,tags.at(-1).name);
 assert.deepEqual(view.rowChecklist[row.id],{total:1,done:1});assert.equal(view.rowChecklist[many.id],null);
 assert.equal(view.page.viewVersion,view.viewVersion);
}));
test('original row intent preserves floating time and blocks lossy scheduling and incomplete reorder',async()=>{
 const {rowPresentation,rowScheduleCommand,rowReorderCommand,canReorderRows}=await import('../../src/features/tasks/v3/row-presentation.ts');
 const deadline={kind:'instant',timestamp:'2026-12-08T12:00:00.000Z'},floating={...task,start:{kind:'floating',dateTime:'2026-12-06T09:30'},deadline};
 assert.equal(rowPresentation(floating,'2026-12-06',0).task.time,'09:30');
 assert.deepEqual(rowScheduleCommand(floating,'2026-12-07').start,{kind:'floating',dateTime:'2026-12-07T09:30'});
 assert.deepEqual(rowScheduleCommand(floating,'2026-12-07').deadline,deadline);
 assert.equal(rowScheduleCommand(floating,'2026-12-06'),null);
 assert.throws(()=>rowScheduleCommand({...task,start:deadline},'2026-12-07'),/详情/);
 assert.throws(()=>rowScheduleCommand({...task,plan:{minutes:30,locked:true,segments:[]}},'2026-12-07'),/详情/);
 const other={...task,id:id(3)};
 assert.equal(canReorderRows(list,[task,other],false),false);
 assert.throws(()=>rowReorderCommand(list,[task,other],false,task.id,other.id),/完整/);
 assert.deepEqual(rowReorderCommand(list,[task,other],true,task.id,other.id).members.map(r=>r.id),[other.id,task.id]);
 assert.equal(canReorderRows(list,[task,{...other,sectionId:id(10)}],true),false);
});

test('original list presentation scopes layout preferences, preserves time kinds and excludes folded/hidden data from displayed groups',async()=>{
 const {defaultListLayout,layoutRows,listLayoutScope,saveListLayout,readListLayouts,LIST_LAYOUT_KEY,toggleTaskPin,readTaskPins,TASK_PINS_KEY}=await import('../../src/features/tasks/v3/list-layout.ts');
 const {accountUiPreferences}=await import('../../src/platform/v3/ui-preferences.ts');
 const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 const prefs=accountUiPreferences(id(1),storage),other=accountUiPreferences(id(2),storage);
 const layout={...defaultListLayout(),sort:'title',group:'none'},scopeKey=listLayoutScope({kind:'list',listId:list.id});
 prefs.setItem(LIST_LAYOUT_KEY,JSON.stringify(saveListLayout({},scopeKey,layout)));
 assert.deepEqual(readListLayouts(prefs)[scopeKey],layout);assert.deepEqual(readListLayouts(other),{});
 const a={...task,title:'Z'},b={...task,id:id(3),title:'A'},c={...task,id:id(4),title:'Done',status:'completed',completedAt:at};
 const render=(rows,layout,complete,pins=[])=>layoutRows(rows,[list],[],{},layout,complete,list,'UTC',pins).flatMap(b=>b.items.map(t=>t.id));
 assert.deepEqual(render([a,b,c],layout,true),[b.id,a.id,c.id]);
 assert.deepEqual(render([a,b,c],layout,false),[a.id,b.id,c.id]);
 assert.deepEqual(render([a,b,c],{...layout,completed:'hide'},true,[a.id]),[a.id,b.id]);
 prefs.setItem(TASK_PINS_KEY,JSON.stringify(toggleTaskPin([],a.id)));
 assert.deepEqual(readTaskPins(prefs),[a.id]);assert.deepEqual(readTaskPins(other),[]);
 assert.equal(memory.has(LIST_LAYOUT_KEY),false);
 const t={...a,start:{kind:'instant',timestamp:'2026-12-06T23:30:00.000Z'}};
 const groups=layoutRows([t],[list],[],{},{...layout,group:'date'},true,null,'Asia/Tokyo');
 assert.equal(groups[0].name,'2026-12-07');assert.deepEqual(groups[0].items[0].start,t.start);
});

test('original matrix default moves use one fenced patch and preserve time kind and deadline',async()=>{
 const {matrixCapture,matrixMove}=await import('../../src/core/v3/matrix.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,rule={importance:'priority',priority:2,tagId:'',listId:'',urgency:'plan',days:0};
 const row={...task,start:{kind:'floating',dateTime:'2026-12-06T09:30'},deadline:{kind:'instant',timestamp:'2026-12-08T12:00:00.000Z'}};
 const gesture=matrixCapture(row,'1','2026-12-06',zone,null,rule);assert.ok(gesture);
 const c=matrixMove(gesture,row,'1','2026-12-06',zone,null,rule,'important');
 assert.deepEqual(c.patch,{priority:2,start:{kind:'floating',dateTime:'2026-12-07T09:30'}});
 assert.throws(()=>matrixMove(gesture,row,'2','2026-12-06',zone,null,rule,'urgent'),/变化/);
 assert.equal(matrixCapture({...row,plan:{minutes:30,segments:[],locked:true}},'1','2026-12-06',zone,null,rule),null);
 assert.equal(matrixCapture({...row,start:row.deadline},'1','2026-12-06',zone,null,rule),null);
 assert.equal(matrixCapture(row,'1','2026-12-06',zone,null,{...rule,urgency:'deadline'}),null);
});
test('shared calendar projection preserves exclusive end, deadline markers, typed time and fenced moves',async()=>{
 const {calendarFacts,calendarGestureCommand}=await import('../../src/core/v3/calendar-view.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,day=date=>({kind:'date',date});
 const row={...task,start:day('2026-12-06'),deadline:day('2026-12-08')},event={kind:'calendar',id:id(7401),workspaceId:w,revision:'1',title:'All day',start:day('2026-12-06'),end:day('2026-12-08'),archived:false};
 const facts=calendarFacts([row],[event],'1',zone),main=facts.find(f=>f.id==='task:'+row.id),due=facts.find(f=>f.id==='deadline:'+row.id),external=facts.find(f=>f.id==='event:'+event.id);
 assert.equal(main.start,'2026-12-06');assert.equal(due.start,'2026-12-08');assert.equal(due.editable,false);assert.equal(external.end,'2026-12-08');assert.equal(external.editable,false);
 const move={date:'2026-12-07',time:'',minutes:null,allDay:true};assert.deepEqual(calendarGestureCommand(row,main.extendedProps.gesture,'1',zone,'move',move).patch,{start:day('2026-12-07')});
 assert.throws(()=>calendarGestureCommand(row,main.extendedProps.gesture,'2',zone,'move',move),/变化/);
 assert.throws(()=>calendarGestureCommand(row,main.extendedProps.gesture,'1',zone,'move',{...move,allDay:false}),/转换/);
 const floating={...row,start:{kind:'floating',dateTime:'2026-12-06T09:30'},durationMinutes:30};
 const fact=calendarFacts([floating],[],'1',zone)[0];assert.equal(fact.allDay,false);
 const target={date:'2026-12-07',time:'10:00',minutes:30,allDay:false};
 assert.deepEqual(calendarGestureCommand(floating,fact.extendedProps.gesture,'1',zone,'move',target).patch,{start:{kind:'floating',dateTime:'2026-12-07T10:00'}});
 assert.throws(()=>calendarGestureCommand(floating,fact.extendedProps.gesture,'1',zone,'move',{...target,minutes:60}),/时长改变/);
 assert.equal(calendarGestureCommand(floating,fact.extendedProps.gesture,'1',zone,'resize',{date:'2026-12-06',time:'09:30',minutes:60,allDay:false}).plan.minutes,60);
 assert.equal(calendarFacts([{...floating,start:{kind:'instant',timestamp:'2026-12-06T01:00:00.000Z'}}],[],'1',zone)[0].editable,false);
});
test('bounded calendar window merges both streams without claiming complete when fenced out',()=>use(async repo=>{
 const date=date=>({kind:'date',date});
 const rows=[task,...Array.from({length:54},(_,i)=>({...task,id:id(7500+i),title:'Scheduled '+i,start:date('2026-12-06')}))];
 const events=Array.from({length:55},(_,i)=>({kind:'calendar',id:id(7600+i),workspaceId:w,revision:'1',title:'Event '+i,start:date('2026-12-06'),end:date('2026-12-08'),archived:false}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,...rows,...events]});
 const q={mode:'month',day:'2026-12-06',timeZone:'UTC',listId:null},first=await repo.planningPage(q);
 assert.ok(first.next);const window=await repo.boardWindow(q,first.viewVersion);
 assert.equal(window.next,null);assert.equal(window.events.length,55);assert.ok(window.tasks.length>=54);assert.equal(window.examinedEvents,55);assert.equal(window.examinedTasks,54);
 assert.equal((await repo.boardWindow(q,'999')).status,'restart');
}));

test('V3 original timeline reads all dates and unscheduled tasks with exact progress and scope dependencies',()=>use(async repo=>{
 const other={...list,id:id(7700),name:'External'};
 const section={kind:'section',id:id(7701),workspaceId:w,revision:'1',listId:list.id,name:'Phase'};
 const prerequisite={...task,id:id(7702),listId:other.id,title:'External prerequisite'};
 const dated={...task,id:id(7703),sectionId:section.id,title:'Dated',start:{kind:'date',date:'2026-12-06'},deadline:{kind:'instant',timestamp:'2027-05-01T12:00:00.000Z'},dependsOn:[prerequisite.id]};
 const future={...task,id:id(7704),title:'Future',start:{kind:'date',date:'2027-04-01'},manualProgress:25};
 const checks=[{kind:'checklist',id:id(7705),workspaceId:w,revision:'1',taskId:dated.id,text:'Done',done:true,sortKey:'7fffffffffffffff'},{kind:'checklist',id:id(7706),workspaceId:w,revision:'1',taskId:dated.id,text:'Open',done:false,sortKey:'8fffffffffffffff'}];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,other,section,prerequisite,dated,future,...checks]});
 const v=(await repo.planningPage({mode:'board',day:'2026-12-06',timeZone:'UTC',listId:null})).viewVersion;
 const all=await repo.timelineWorkspace(v);assert.equal(all.status,'ok');assert.equal(all.complete,true);assert.equal(all.tasks.length,4);assert.equal(all.progress[dated.id],50);assert.equal(all.progress[future.id],25);assert.equal(all.progress[task.id],null);assert.deepEqual(all.sections,[section]);
 const scoped=await repo.timelineWorkspace(v,list.id);assert.equal(scoped.complete,true);assert.equal(scoped.tasks.length,3);assert.deepEqual(scoped.related,[prerequisite]);assert.equal(scoped.dependenciesComplete,true);
 const {timelinePresentation}=await import('../../src/core/v3/timeline.ts');
 const {timelineProjection,timelineWindow}=await import('../../src/core/project-timeline.js');
 const {analyzeCPM}=await import('../../src/core/timeline-cpm.js');
 const {projectRisks}=await import('../../src/core/timeline-risk.js');
 const {projectPhases}=await import('../../src/core/timeline-phases.js');
 const data=timelinePresentation(scoped.tasks,scoped.related,scoped.lists,scoped.sections,scoped.progress,'Asia/Tokyo');
 const result=timelineProjection(data.tasks,timelineWindow('2026-12-06',180),{listId:list.id,periods:false});
 assert.equal(result.rows.length,2);assert.equal(result.unscheduled.length,1);assert.equal(result.rows.find(r=>r.task.id===dated.id).length,1);assert.equal(result.rows.find(r=>r.task.id===dated.id).progress,50);
 assert.equal(data.tasks.find(r=>r.id===dated.id).deadlineInstant,Date.parse(dated.deadline.timestamp));
 assert.equal(projectPhases(data.tasks,data.lists,{scope:list.id}).find(p=>p.label.endsWith('Phase')).total,1);
 const cpm=analyzeCPM(data.tasks,{scope:list.id,periods:false,assumeOneDay:true});assert.equal(cpm.state,'incomplete');assert.ok(cpm.issues.some(i=>i.type==='external'));
 assert.ok(projectRisks(data.tasks,{scope:list.id,now:new Date('2027-05-01T12:00:01.000Z')}).rows.find(r=>r.task.id===dated.id).reasons.some(r=>r.code==='deadline-overdue'));
 assert.equal((await repo.timelineWorkspace('999')).status,'restart');
 const controller=new AbortController();controller.abort();await assert.rejects(repo.timelineWorkspace(v,null,controller.signal),{name:'AbortError'});
}));
test('V3 timeline bounds the global population and never labels truncated progress complete',()=>use(async repo=>{
 const large=Array.from({length:1000},(_,i)=>({...task,id:id(7800+i),title:'Large '+i}));
 const checks=Array.from({length:101},(_,i)=>({kind:'checklist',id:id(8900+i),workspaceId:w,revision:'1',taskId:task.id,text:'Check '+i,done:true,sortKey:'7fffffffffffffff'}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...large,...checks]});
 const v=(await repo.planningPage({mode:'board',day:'2026-12-06',timeZone:'UTC',listId:null})).viewVersion;
 const result=await repo.timelineWorkspace(v);assert.equal(result.tasks.length,1000);assert.equal(result.complete,false);assert.equal(result.progressComplete,false);assert.equal(result.progress[task.id],null);
}));

test('V3 original statistics projection uses full fenced current facts and authority wallet, without cancelled focus or stale data',()=>use(async repo=>{
 const habit={kind:'habit',id:id(9100),workspaceId:w,revision:'1',name:'Water',mode:'quantity',target:8,unit:'cup',archived:false};
 const done={...task,revision:'2',status:'completed',completedAt:'2026-12-06T01:00:00.000Z',updatedAt:'2026-12-06T01:00:00.000Z',points:20};
 const focus={kind:'focus',id:id(9101),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:'2026-12-06T01:00:00.000Z',endedAt:'2026-12-06T01:02:30.000Z',status:'finished'};
 const cancelled={...focus,id:id(9102),status:'cancelled'};
 const checkin={kind:'checkin',id:id(9103),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-05',amount:8};
 const partial={...checkin,id:id(9104),day:'2026-12-06',amount:4};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,done,habit,focus,cancelled,checkin,partial]});
 const version=(await repo.modulePage('habit','2026-12-06')).viewVersion,zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const r=await repo.statisticsWorkspace('2026-12-06',zone,version);
 assert.equal(r.balance,20);assert.equal(r.data.tasks.length,1);assert.deepEqual(r.data.habits[0].days,['2026-12-05']);assert.equal(r.data.sessions.length,1);assert.equal(r.data.sessions[0].seconds,150);
 await assert.rejects(repo.statisticsWorkspace('2026-12-06',zone,'999'),/view-changed/);
 const controller=new AbortController();controller.abort();await assert.rejects(repo.statisticsWorkspace('2026-12-06',zone,version,controller.signal),{name:'AbortError'});
}));

test('statistics list scope matches complete client filtering and retains global habits and wallet',()=>use(async(repo,store)=>{
 const today='2026-12-06',zone=Intl.DateTimeFormat().resolvedOptions().timeZone,otherList={...list,id:id(39100),name:'Other'};
 const done={...task,revision:'2',status:'completed',completedAt:'2026-12-05T12:00:00.000Z',updatedAt:'2026-12-05T12:00:00.000Z',points:20,start:{kind:'date',date:'2026-12-05'}};
 const other={...done,id:id(39101),listId:otherList.id,revision:'1',points:10};
 const older={...done,id:id(39102),revision:'1',completedAt:'2025-01-01T12:00:00.000Z',updatedAt:'2025-01-01T12:00:00.000Z',createdAt:'2024-01-01T00:00:00.000Z',start:null,points:3};
 const pending={...task,id:id(39103),start:{kind:'date',date:'2026-12-06'}};
 const focus=(n,taskId,start='2026-12-04T00:00:00.000Z')=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt:start,endedAt:new Date(Date.parse(start)+60001).toISOString(),status:'finished'});
 const habit={kind:'habit',id:id(39104),workspaceId:w,revision:'1',name:'Water',mode:'quantity',target:8,unit:'cup',archived:false};
 const check={kind:'checkin',id:id(39105),workspaceId:w,revision:'1',habitId:habit.id,day:today,amount:8};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,otherList,done,other,older,pending,habit,check,focus(39110,done.id),focus(39111,other.id),focus(39112,null),focus(39113,done.id,'2024-12-04T00:00:00.000Z')]});
 const v=await repo.catalogVersion(),full=await repo.statisticsWorkspace(today,zone,v),scoped=await repo.statisticsWorkspace(today,zone,v,undefined,list.id);
 const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>['view-stat-ready','view-review-ready'].includes(k)?Promise.resolve(undefined):t.get(k)}))},scope);
 assert.deepEqual(await legacy.statisticsWorkspace(today,zone,v,undefined,list.id),scoped);
 assert.equal(scoped.scopeListId,list.id);assert.equal(full.scopeListId,null);
 assert.deepEqual(scoped.data.tasks,full.data.tasks.filter(t=>t.listId===list.id));
 assert.deepEqual(scoped.data.sessions,full.data.sessions.filter(s=>s.taskId===done.id));assert.equal(scoped.data.sessions.length,1);assert.equal(scoped.data.forecastSessions.length,2);
 assert.deepEqual(scoped.data.habits,full.data.habits);assert.deepEqual(scoped.data.habitTrend,full.data.habitTrend);assert.equal(scoped.balance,33);
 const {prepareActivity}=await import('../../src/core/stats-drill.js'),{efficiencySummary}=await import('../../src/core/review-insights.js'),{summarizePoints}=await import('../../src/core/points.ts'),{durationSamples}=await import('../../src/core/duration-forecast.js');
 const a=prepareActivity(full.data,list.id,true),b=prepareActivity(scoped.data,list.id,true),since='2026-12-01';
 assert.deepEqual(a.range(since,today),b.range(since,today));assert.deepEqual(a.day('2026-12-04'),b.day('2026-12-04'));assert.equal(a.pending,b.pending);
 assert.deepEqual(efficiencySummary(full.data.tasks,since,today,list.id),efficiencySummary(scoped.data.tasks,since,today,list.id));
 assert.deepEqual(summarizePoints(full.data.tasks,{since,today,list:list.id}),summarizePoints(scoped.data.tasks,{since,today,list:list.id}));
 assert.deepEqual(durationSamples(full.data,today,list.id),durationSamples(scoped.data,today,list.id));
 await assert.rejects(repo.statisticsWorkspace(today,zone,v,undefined,done.id),/invalid statistics list/);
 const controller=new AbortController();controller.abort();await assert.rejects(repo.statisticsWorkspace(today,zone,v,controller.signal,list.id),/abort/i);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...done,revision:'3',listId:otherList.id}]});
 await assert.rejects(repo.statisticsWorkspace(today,zone,v,undefined,list.id),/view-changed/);
 const next=await repo.statisticsWorkspace(today,zone,await repo.catalogVersion(),undefined,list.id);assert.equal(next.data.sessions.length,0);assert.equal(next.balance,33);
}));

test('statistics habit trend uses dated rhythm, lifecycle and frozen target without inferring unknown plans',()=>use(async repo=>{
 const today='2026-12-09',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const h={kind:'habit',id:id(19950),workspaceId:w,revision:'1',name:'Scheduled',mode:'quantity',target:20,unit:'分钟',archived:false,rhythm:[{from:'2026-11-30',days:[1,3,5],goal:2},{from:'2026-12-07',days:[1,2,3],goal:2}],lifecycle:{initial:'active',changes:[{from:'2026-12-02',status:'paused'},{from:'2026-12-07',status:'active'}]},targetVersions:[{from:'2026-12-08',target:40}]};
 const unknown={kind:'habit',id:id(19951),workspaceId:w,revision:'1',name:'No rhythm',mode:'quantity',target:20,unit:'分钟',archived:false};
 const check=(n,habitId,day,amount,target)=>({kind:'checkin',id:id(n),workspaceId:w,revision:'1',habitId,day,amount,...(target===undefined?{}:{targetAtRecord:target,targetRevision:'1'})});
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,unknown,
  check(19960,h.id,'2026-11-30',20),check(19961,h.id,'2026-12-01',20),check(19962,h.id,'2026-12-02',20),
  check(19963,h.id,'2026-12-07',20),check(19964,h.id,'2026-12-08',30,40),check(19965,h.id,'2026-12-09',10,10),
  check(19966,h.id,'2026-12-10',40),check(19967,unknown.id,'2026-12-09',20)]});
 const model=await repo.statisticsWorkspace(today,zone,await repo.catalogVersion()),trend=model.data.habitTrend;
 assert.equal(trend.days.length,180);assert.equal(trend.configured,1);assert.equal(trend.unconfigured,1);assert.equal(trend.unavailable,false);
 assert.deepEqual(trend.days.filter(d=>d.planned),[
  {date:'2026-11-30',planned:1,achieved:1},{date:'2026-12-07',planned:1,achieved:1},
  {date:'2026-12-08',planned:1,achieved:0},{date:'2026-12-09',planned:1,achieved:1}]);
 assert.deepEqual(model.data.habits.find(r=>r.id===h.id).days,['2026-11-30','2026-12-01','2026-12-02','2026-12-07','2026-12-09']);
 const {habitTrendAccumulator}=await import('../../src/core/v3/habit-statistics.ts');
 const bounded=habitTrendAccumulator(today);for(let i=0;i<556;i++)bounded.habit({...h,id:id(40000+i)});
 assert.equal(bounded.result().unavailable,true);assert.deepEqual(bounded.result().days,[]);
}));

test('calendar supplemental layers use actual completion, habit target and focus elapsed facts; forecasts never materialize',()=>use(async repo=>{
 const series={kind:'series',id:id(9120),workspaceId:w,revision:'1',listId:list.id,title:'Daily fixture',notes:'',priority:0,frequency:'daily',interval:1,startsOn:'2026-12-05',endsOn:'2026-12-09',archived:false};
 const completion={...series,id:id(9121),frequency:'completion'};
 const archived={...series,id:id(9122),archived:true};
 const existing={...task,id:id(9123),title:'Existing occurrence',start:{kind:'date',date:'2026-12-06'},occurrence:{seriesId:series.id,day:'2026-12-06',ruleRevision:'1',mode:'fixed',previousId:null,completedOn:null}};
 const deleted={...existing,id:id(9124),start:{kind:'date',date:'2026-12-07'},status:'deleted',deletedAt:at,occurrence:{...existing.occurrence,day:'2026-12-07'}};
 const done={...task,revision:'2',status:'completed',completedAt:'2026-12-05T23:30:00.000Z',updatedAt:'2026-12-05T23:30:00.000Z'};
 const habit={kind:'habit',id:id(9125),workspaceId:w,revision:'2',name:'Water',mode:'quantity',target:8,unit:'cup',archived:false};
 const checkin={kind:'checkin',id:id(9126),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-06',amount:4,targetAtRecord:4,targetRevision:'1'};
 const focus={kind:'focus',id:id(9127),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:'2026-12-05T23:30:00.000Z',endedAt:'2026-12-05T23:32:30.000Z',status:'finished'};
 const cancelled={...focus,id:id(9128),status:'cancelled'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,done,series,completion,archived,existing,deleted,habit,checkin,focus,cancelled]});
 const version=await repo.catalogVersion(),query={from:'2026-12-01',to:'2026-12-31',today:'2026-12-06',zone:'Asia/Tokyo',listId:null,layers:['completed','habit','focus','forecast']};
 const result=await repo.calendarSupplement(query,version);
 assert.equal(result.status,'ok');assert.deepEqual(result.incomplete,[]);
 assert.deepEqual(result.facts.map(f=>f.id).sort(),['history:completed:'+done.id,'history:habit:'+habit.id+':2026-12-06','history:focus:'+focus.id,'forecast:'+series.id+':2026-12-08','forecast:'+series.id+':2026-12-09'].sort());
 assert.ok(result.facts.every(f=>f.allDay&&!f.editable&&!f.extendedProps.gesture));
 assert.equal(result.facts.find(f=>f.extendedProps.historyKind==='completed').start,'2026-12-06');
 const scoped=await repo.calendarSupplement({...query,listId:list.id},version);assert.ok(scoped.facts.every(f=>f.extendedProps.historyKind!=='habit'));
 const year=await repo.calendarYear({year:2026,today:query.today,zone:query.zone,listId:null,layers:query.layers},version);
 assert.deepEqual(year.unknownMonths,[]);assert.deepEqual(year.counts,{'2026-12-06':3,'2026-12-08':1,'2026-12-09':1});
 assert.equal((await repo.syncState()).pendingCount,0);
 await assert.rejects(repo.calendarSupplement({...query,to:'2028-12-31'},version),/invalid calendar/);
 const controller=new AbortController();controller.abort();await assert.rejects(repo.calendarYear({year:2026,today:query.today,zone:query.zone,listId:null,layers:['task']},version,controller.signal),{name:'AbortError'});
 await repo.execute(op(9120),{type:'task.edit',id:existing.id,baseRevision:'1',patch:{notes:'Changed'}},at);
 assert.equal((await repo.calendarSupplement(query,version)).status,'restart');
}));
test('annual calendar does not label unread dense months as zero',()=>use(async repo=>{
 const rows=Array.from({length:1001},(_,i)=>({...task,id:id(92000+i),title:'Dense '+i,start:{kind:'date',date:'2026-06-15'}}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...rows]});
 const v=await repo.catalogVersion(),year=await repo.calendarYear({year:2026,today:'2026-01-01',zone:'UTC',listId:null,layers:['task']},v);
 assert.equal(year.status,'ok');assert.ok(year.unknownMonths.includes(6));assert.equal(Object.hasOwn(year.counts,'2026-06-15'),false);
 assert.ok(!year.unknownMonths.includes(12));
}));
test('V3 content archive is read-only, checks checksum and relationships, includes local visible edits without operation queue',()=>use(async(repo,store)=>{
 const {createContentArchive,inspectContentArchive,compareContent}=await import('../../src/core/v3/content-archive.ts');
 const before=await repo.contentImage();assert.equal(before.pendingCount,0);
 await repo.execute(op(7000),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Local visible change'}},at);
 const after=await repo.contentImage(),text=await createContentArchive(after,at),archive=await inspectContentArchive(text);
 assert.deepEqual(archive.image,after);assert.equal(after.pendingCount,1);assert.equal(after.rows.find(r=>r.id===task.id).title,'Local visible change');
 assert.equal(text.includes(op(7000)),false);assert.equal((await repo.status()).pending.length,1);
 assert.deepEqual(compareContent(after,before).find(r=>r.kind==='task'),{kind:'task',added:0,removed:0,changed:1,unchanged:0});
 await assert.rejects(inspectContentArchive(text.replace('Local visible change','tampered')),/SHA-256/);
 await assert.rejects(createContentArchive({...after,rows:[...after.rows,after.rows[0]]},at),/重复/);
 await assert.rejects(createContentArchive({...after,rows:after.rows.filter(r=>r.kind!=='list')},at),/引用/);
 await assert.rejects(inspectContentArchive(JSON.stringify({...archive,version:2})),/格式/);
 assert.throws(()=>compareContent(after,{...before,workspaceId:id(7000)}),/不同工作空间/);
 const c=new AbortController();c.abort();await assert.rejects(repo.contentImage(c.signal),{name:'AbortError'});
 // Interleave a real local write after reading a page; no mixed image escapes.
 let changed=false;
 const intercepted={transact:async(scope,mode,fn)=>{
  let saw=false;const result=await store.transact(scope,mode,tx=>fn({...tx,scan:async(...args)=>{if(args[0]==='view:')saw=true;return tx.scan(...args)}}));
  if(saw&&!changed){changed=true;await repo.execute(op(7001),{type:'task.edit',id:task.id,baseRevision:'2',patch:{notes:'Concurrent'}},at)}
  return result;
 }};
 await assert.rejects(createV3Repository(intercepted,scope).contentImage(),/view-changed/);
 assert.equal((await repo.find(task.id)).notes,'Concurrent');
}));

test('V3 detail child scan is fenced, bounded, and includes cross-list direct children without descendants or trash',()=>use(async repo=>{
 const other={...list,id:id(8100),name:'Other'};
 const children=Array.from({length:202},(_,i)=>({...task,id:id(8200+i),title:'Child '+i,listId:other.id,parentId:task.id}));
 const nested={...task,id:id(8500),parentId:children[0].id};
 const deleted={...task,id:id(8501),revision:'2',status:'deleted',deletedAt:at,parentId:task.id};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,other,task,...children,nested,deleted]});
 const v=(await repo.taskDetail(task.id)).viewVersion,a=await repo.taskChildrenPage(task.id,v);
 assert.equal(a.examined,200);assert.ok(a.next);
 const b=await repo.taskChildrenPage(task.id,v,a.next);assert.equal(b.next,null);
 assert.deepEqual([...a.children,...b.children].map(r=>r.id).sort(),children.map(r=>r.id).sort());
 await repo.execute(op(8100),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Changed'}},at);
 assert.equal((await repo.taskChildrenPage(task.id,v,a.next)).status,'restart');
}));
test('V3 checklist ordering uses a single version-fenced transaction and preserves content',()=>use(async repo=>{
 const {checklistReorder}=await import('../../src/core/v3/checklist-order.ts');
 const rows=[{kind:'checklist',id:id(8600),workspaceId:w,revision:'1',taskId:task.id,text:'A',done:false,sortKey:'7fffffffffffffff'},{kind:'checklist',id:id(8601),workspaceId:w,revision:'1',taskId:task.id,text:'B',done:true,sortKey:'7fffffffffffffff'}];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...rows]});
 const d=await repo.taskDetail(task.id);assert.equal(d.checklistOrderReady,true);const cmd=checklistReorder(d.checklist,rows[0].id,rows[1].id,true);
 assert.equal(cmd.type,'transaction.apply');await repo.execute(op(8600),cmd,at,'application',d.viewVersion);
 const next=await repo.taskDetail(task.id);assert.equal(next.checklistOrderReady,false);assert.deepEqual(next.checklist.map(r=>[r.text,r.done]),[['B',true],['A',false]]);
 assert.deepEqual(next.checklistSummary,{total:2,done:1});assert.equal((await repo.syncState()).pendingCount,1);
 assert.throws(()=>checklistReorder(rows,rows[0].id,rows[1].id,false),/完整/);
 await assert.rejects(repo.execute(op(8601),cmd,at,'application',d.viewVersion),/view-changed/);
}));
test('V3 task activity reports only evidenced local confirmed operation and rejects stale page',()=>use(async repo=>{
 const command={type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Confirmed'}};
 const request=await repo.execute(op(8700),command,at);
 const pending=await repo.taskDetail(task.id);assert.equal((await repo.taskActivityPage(task.id,pending.viewVersion)).items.length,0);
 await repo.receiveReceipt(ack(request,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'Confirmed',revision:'2'}]});
 const detail=await repo.taskDetail(task.id),result=await repo.taskActivityPage(task.id,detail.viewVersion);
 assert.equal(result.items.length,1);assert.deepEqual(result.items[0].types,['task.edit']);assert.equal(result.items[0].outcome,'confirmed');assert.equal(result.items[0].at,at);
 assert.equal((await repo.taskActivityPage(task.id,pending.viewVersion)).status,'restart');
}));

test('execution period is independent of schedule and deadline, supports CAS and explicit clear',()=>use(async repo=>{
 const {validExecutionPeriod}=await import('../../src/core/v3/contracts.ts');
 assert.equal(validExecutionPeriod({start:'2024-02-29',end:'2024-03-01'}),true);
 for(const bad of [{start:'2025-02-29',end:'2025-03-01'},{start:'2026-01-02',end:'2026-01-01'},{start:'2026-01-01',end:'2040-01-01'},{start:'2026-01-01',end:'2026-01-01',extra:true}])assert.equal(validExecutionPeriod(bad),false);
 const period={start:'2026-12-06',end:'2026-12-08'};
 await repo.execute(op(8800),{type:'task.patch',id:task.id,baseRevision:'1',patch:{taskPeriod:period}},at);
 let r=await repo.find(task.id);assert.deepEqual(r.taskPeriod,period);assert.equal(r.start,null);assert.equal(r.deadline,null);assert.equal(r.durationMinutes,30);
 await repo.execute(op(8801),{type:'task.schedule',id:task.id,baseRevision:'2',start:{kind:'date',date:'2026-12-09'},deadline:{kind:'date',date:'2026-12-10'},durationMinutes:45},at);
 assert.deepEqual((await repo.find(task.id)).taskPeriod,period);
 await repo.execute(op(8802),{type:'task.patch',id:task.id,baseRevision:'3',patch:{taskPeriod:null}},at);
 r=await repo.find(task.id);assert.equal(Object.hasOwn(r,'taskPeriod'),false);assert.equal(r.start.date,'2026-12-09');assert.equal(r.deadline.date,'2026-12-10');
}));
test('atomic child creation inherits parent list and section, stale or missing parent never creates orphan',()=>use(async repo=>{
 const section={kind:'section',id:id(8900),workspaceId:w,revision:'1',listId:list.id,name:'Phase'},parent={...task,revision:'2',sectionId:section.id};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,section,parent]});
 const child={type:'task.create',id:id(8901),listId:list.id,title:'Child',notes:'',priority:0,parent:{id:task.id,revision:'2'}};
 await repo.execute(op(8900),child,at);
 const r=await repo.find(child.id);assert.equal(r.parentId,task.id);assert.equal(r.sectionId,section.id);assert.equal(r.listId,list.id);assert.equal(r.revision,'1');
 assert.equal((await repo.syncState()).pendingCount,1);
 await assert.rejects(repo.execute(op(8901),{...child,id:id(8902),parent:{id:task.id,revision:'1'}},at),/parent-conflict/);
 assert.equal(await repo.find(id(8902)),undefined);
 assert.throws(()=>validateCommand({...child,parent:{id:child.id,revision:'1'}}),/parent/);
}));

test('timeline period command fences full task and version, only writes execution period; calendar includes period-only rows',async()=>{
 const {timelinePeriodCommand,timelinePresentation}=await import('../../src/core/v3/timeline.ts');
 const {timelinePeriodSnapshot}=await import('../../src/core/timeline-edit.js');
 const {planningMatcher}=await import('../../src/core/v3/planning.ts');
 const {calendarFacts}=await import('../../src/core/v3/calendar-view.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,version='4',period={start:'2026-12-06',end:'2026-12-09'},row={...task,taskPeriod:period};
 const presented=timelinePresentation([row],[],[list],[],{},zone,version).tasks[0],snapshot=timelinePeriodSnapshot(presented),next={start:'2026-12-07',end:'2026-12-10'};
 assert.deepEqual(timelinePeriodCommand(row,version,zone,snapshot,next),{type:'task.patch',id:task.id,baseRevision:'1',patch:{taskPeriod:next}});
 assert.equal(timelinePeriodCommand(row,version,zone,snapshot,period),null);
 assert.throws(()=>timelinePeriodCommand({...row,title:'changed'},version,zone,snapshot,next),/变化/);
 assert.throws(()=>timelinePeriodCommand(row,'5',zone,snapshot,next),/变化/);
 assert.throws(()=>timelinePeriodCommand({...row,plan:{locked:true,minutes:30,segments:[]}},version,zone,snapshot,next),/变化/);
 const query={mode:'month',day:'2026-12-06',timeZone:zone,listId:null};
 assert.equal(planningMatcher(query).task(row),true);
 assert.equal(planningMatcher({...query,mode:'week'}).task(row),true);
 assert.equal(planningMatcher({...query,mode:'day'}).task(row),false);
 const events=calendarFacts([row],[],version,zone);assert.equal(events.length,1);assert.equal(events[0].id,'period:'+row.id);assert.equal(events[0].end,'2026-12-10');assert.equal(events[0].editable,false);
});

test('checklist append strictly follows the full ordered tail beyond the first page, rejects stale rank and exhaustion',()=>use(async repo=>{
 const {checklistAppendRank}=await import('../../src/core/v3/checklist-order.ts');
 const rows=Array.from({length:125},(_,i)=>({kind:'checklist',id:id(9100+i),workspaceId:w,revision:'1',taskId:task.id,text:'check '+i,done:i%2===0,sortKey:(BigInt('0x7fffffffffffffff')+BigInt(i)*100n).toString(16).padStart(16,'0')}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...rows]});
 const view=(await repo.taskDetail(task.id)).viewVersion;
 const a=await repo.prepareChecklistAppend(task.id,id(9300),'Append A',view),b=await repo.prepareChecklistAppend(task.id,id(9301),'Append B',view);
 assert.ok(a.sortKey>rows.at(-1).sortKey);assert.equal(a.sortKey,b.sortKey);
 await repo.execute(op(9300),a,at,'application',view);
 await assert.rejects(repo.execute(op(9301),b,at),/checklist-append-conflict/);
 await assert.rejects(repo.prepareChecklistAppend(task.id,id(9302),'stale',view),/view-changed/);
 const after=(await repo.taskDetail(task.id)).viewVersion,c=await repo.prepareChecklistAppend(task.id,id(9302),'Append C',after);
 assert.ok(c.sortKey>a.sortKey);await repo.execute(op(9302),c,at,'application',after);
 assert.equal((await repo.listChildren(task.id,'checklist',500)).at(-1).id,c.id);
 assert.equal(checklistAppendRank('fffffffffffffffe'),null);
 assert.throws(()=>validateCommand({type:'transaction.apply',id:a.id,commands:[a,c]}),/unsupported transaction member/);
}));
test('checklist delete independently retires identity, updates progress, and converges with a second device',()=>use(async(repo)=>{
 const child={kind:'checklist',id:id(9400),workspaceId:w,revision:'1',taskId:task.id,text:'private check',done:true,sortKey:'7fffffffffffffff'};
 const other={...child,id:id(9401),done:false,text:'Other'};
 const image={...initial,cursor:'1',rows:[list,task,child,other]};
 await repo.bootstrap(image);
 const view=(await repo.taskDetail(task.id)).viewVersion,c={type:'checklist.delete',id:child.id,taskId:task.id,baseRevision:'1'};
 await assert.rejects(repo.execute(op(9400),{...c,taskId:other.id},at),/checklist-not-found/);
 await assert.rejects(repo.execute(op(9401),{...c,baseRevision:'2'},at),/revision-conflict/);
 const request=await repo.execute(op(9402),c,at,'application',view);
 const marker={kind:'checklist-tombstone',id:child.id,workspaceId:w,revision:'2'};
 assert.deepEqual(await repo.find(child.id),marker);
 assert.deepEqual((await repo.taskDetail(task.id)).checklistSummary,{total:1,done:0});
 await repo.receiveReceipt(ack(request,'2','2'));
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]});
 assert.equal((await repo.syncState()).pendingCount,0);
 await assert.rejects(repo.execute(op(9403),{type:'checklist.create',id:child.id,taskId:task.id,text:'reuse',sortKey:child.sortKey},at),/identity-reserved/);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...child,revision:'3'}]}),/invalid entity revision/);
 const store=sqliteFixture();try{const second=createV3Repository(store,{...scope,deviceId:id(9499)});await second.bootstrap(image);await second.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[marker]});assert.deepEqual(await second.find(child.id),marker);assert.deepEqual((await second.taskDetail(task.id)).checklistSummary,{total:1,done:0})}finally{store.destroy()}
}));

test('bounded checklist window moves across pages, preserves untouched order and rebalance frees exhausted tail',()=>use(async repo=>{
 const {checklistWindowPlan}=await import('../../src/core/v3/checklist-order.ts');
 const rows=Array.from({length:125},(_,i)=>({kind:'checklist',id:id(12000+i),workspaceId:w,revision:'1',taskId:task.id,text:'Check '+i,done:i%2===0,sortKey:(1000n+BigInt(i)*10n).toString(16).padStart(16,'0')}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...rows]});
 const detail=await repo.taskDetail(task.id);assert.equal(detail.checklistOrderReady,true);assert.equal(detail.followingChecklist,rows[100].id);
 const page2=await repo.taskDetail(task.id,detail.nextChecklist);assert.equal(page2.previousChecklist,rows[99].id);
 const c=await repo.prepareChecklistOrder(task.id,rows[99].id,rows[100].id,detail.viewVersion);
 assert.equal(c.type,'checklist.reorderWindow');assert.equal(c.members.length,2);assert.equal(c.left.id,rows[98].id);assert.equal(c.right.id,rows[101].id);
 await repo.execute(op(12000),c,at,'application',detail.viewVersion);
 const next=await repo.listChildren(task.id,'checklist',500),expected=[...rows];[expected[99],expected[100]]=[expected[100],expected[99]];
 assert.deepEqual(next.map(r=>[r.id,r.text,r.done]),expected.map(r=>[r.id,r.text,r.done]));
 assert.deepEqual(next[98],rows[98]);assert.deepEqual(next[101],rows[101]);
 assert.equal((await repo.syncState()).pendingCount,1);assert.equal((await repo.taskDetail(task.id)).checklistOrderReady,false);
 assert.throws(()=>checklistWindowPlan(task,rows,rows[0].id,rows[100].id),/超过50项/);
 const dense=rows.slice(0,3).map((r,i)=>({...r,sortKey:(0xfffffffffffffffcn+BigInt(i)).toString(16)}));
 const tail=checklistWindowPlan(task,dense,null,null);assert.ok(tail.members.length<=3);assert.equal(tail.right,null);assert.ok(tail.members.at(-1).sortKey<'fffffffffffffffe');
 const tied=rows.slice(0,51).map(r=>({...r,sortKey:'7fffffffffffffff'}));
 assert.ok(checklistWindowPlan(task,tied,tied[0].id,tied[1].id));
 const middle=rows.map(r=>({...r,sortKey:'7fffffffffffffff'}));
 assert.throws(()=>checklistWindowPlan(task,middle,middle[60].id,middle[61].id),/空间不足/);
}));
test('checklist window rejects concurrent insertion and changed boundary, commits one bounded atomic frame',async()=>{
 const store=sqliteFixture();try{
 const repo=createV3Repository(store,scope);
 const rows=Array.from({length:4},(_,i)=>({kind:'checklist',id:id(12200+i),workspaceId:w,revision:'1',taskId:task.id,text:'Item '+i,done:false,sortKey:(100n+BigInt(i)*100n).toString(16).padStart(16,'0')}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...rows]});
 const v=(await repo.taskDetail(task.id)).viewVersion,c=await repo.prepareChecklistOrder(task.id,rows[1].id,rows[2].id,v);
 const extra={...rows[0],id:id(12210),sortKey:'00000000000000fa'};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[extra]});
 await assert.rejects(repo.execute(op(12200),c,at),/checklist-window-conflict/);
 const v2=(await repo.taskDetail(task.id)).viewVersion,c2=await repo.prepareChecklistOrder(task.id,rows[1].id,rows[2].id,v2);
 const boundary={...rows[0],revision:'2',text:'Remote'};
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[boundary]});
 await assert.rejects(repo.execute(op(12201),c2,at),/checklist-window-conflict/);
 const v3=(await repo.taskDetail(task.id)).viewVersion,c3=await repo.prepareChecklistOrder(task.id,rows[1].id,rows[2].id,v3);
 const request=await repo.execute(op(12202),c3,at,'application',v3);
 const projected=await repo.listChildren(task.id,'checklist',500),changed=projected.filter(r=>r.revision==='2'&&r.id!==boundary.id);
 await repo.receiveReceipt(ack(request,'4','1'));await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:changed});
 assert.equal((await repo.syncState()).pendingCount,0);assert.equal((await repo.find(task.id)).revision,'1');
 }finally{store.destroy()}
});

test('archive selective restoration writes one transaction, preserves unselected fields, refuses stale and pending inputs',()=>use(async repo=>{
 const {archiveRestoreCandidates}=await import('../../src/core/v3/content-archive.ts');
 const other={...task,id:id(12501),title:'Other current',notes:'Other notes',priority:2};
 const currentTask={...task,revision:'2',title:'Current',notes:'Current notes',priority:1};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,currentTask,other]});
 const current=await repo.contentImage();assert.deepEqual(await repo.archiveRestoreStatus(),{viewVersion:current.viewVersion,pendingCount:0,hasConflicts:false});const incoming={...current,rows:[list,{...currentTask,title:'Archived',notes:'Archived notes',priority:3},{...other,title:'Other archived',notes:'Archived other',priority:0}]};
 const candidates=archiveRestoreCandidates(current,incoming);
 assert.equal(candidates.candidates.length,2);assert.deepEqual(candidates.candidates[0].fields,['title','notes','priority']);
 const selected=[{id:task.id,fields:['notes']},{id:other.id,fields:['title']}];
 await assert.rejects(repo.restoreArchiveFields({...incoming,workspaceId:id(12502)},selected,current.viewVersion,op(12500),at),/不同工作空间/);
 await assert.rejects(repo.restoreArchiveFields(incoming,[...selected,{id:id(12503),fields:['title']}],current.viewVersion,op(12500),at),/不支持恢复/);
 assert.deepEqual(await repo.contentImage(),current);
 const request=await repo.restoreArchiveFields(incoming,selected,current.viewVersion,op(12500),at);
 assert.equal(request.command.type,'transaction.apply');assert.equal(request.command.commands.length,2);
 const a=await repo.find(task.id),b=await repo.find(other.id);
 assert.equal(a.notes,'Archived notes');assert.equal(a.title,'Current');assert.equal(a.priority,1);
 assert.equal(b.title,'Other archived');assert.equal(b.notes,'Other notes');assert.equal(b.priority,2);
 assert.deepEqual(a.start,currentTask.start);assert.equal(a.points,currentTask.points);
 assert.equal((await repo.syncState()).pendingCount,1);
 await assert.rejects(repo.restoreArchiveFields(incoming,selected,current.viewVersion,op(12501),at),/view-changed/);
 const newView=await repo.contentImage();assert.deepEqual(await repo.archiveRestoreStatus(),{viewVersion:newView.viewVersion,pendingCount:1,hasConflicts:false});
 await assert.rejects(repo.restoreArchiveFields(incoming,[{id:task.id,fields:['title']}],newView.viewVersion,op(12501),at),/请先同步/);
 await repo.receiveReceipt(ack(request,'2','3'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[a,b]});
 assert.equal((await repo.syncState()).pendingCount,0);
 const final=await repo.contentImage();
 await assert.rejects(repo.restoreArchiveFields(incoming,[{id:task.id,fields:['notes']}],final.viewVersion,op(12502),at),/无差异/);
 assert.deepEqual(await repo.contentImage(),final);
}));
test('archive selection excludes deleted, completed, repeating and different identity; validates allowlist and budget',async()=>{
 const {archiveRestoreCandidates,archiveRestoreCommand,validateRestoreSelection}=await import('../../src/core/v3/content-archive.ts');
 const deleted={...task,id:id(12601),status:'deleted',deletedAt:at,revision:'2'},completed={...task,id:id(12602),status:'completed',completedAt:at,revision:'2'};
 const other={...task,id:id(12603),createdAt:'2026-12-01T00:00:00.000Z'},repeating={...task,id:id(12604),occurrence:{mode:'fixed'}};
 const current={workspaceId:w,cursor:'1',viewVersion:'1',pendingCount:0,rows:[task,deleted,completed,other,repeating]};
 const archived={...current,rows:current.rows.map(r=>({...task,id:r.id,title:'Old'}))};
 const result=archiveRestoreCandidates(current,archived);assert.equal(result.candidates.length,1);assert.equal(result.excluded,4);
 for(const fields of [[],['points'],['notes','notes'],['__proto__']])assert.throws(()=>validateRestoreSelection([{id:task.id,fields}]),/恢复字段/);
 assert.throws(()=>validateRestoreSelection(Array.from({length:51},(_,i)=>({id:id(12700+i),fields:['title']}))),/1至50/);
 assert.throws(()=>archiveRestoreCommand(w,new Map(current.rows.map(r=>[r.id,r])),archived,[{id:deleted.id,fields:['title']}]),/不支持恢复/);
 const large=Array.from({length:5},(_,i)=>({...task,id:id(12800+i),notes:'x'.repeat(100000)}));
 const old={...current,rows:large},now=new Map(large.map(r=>[r.id,{...r,notes:''}]));
 assert.throws(()=>archiveRestoreCommand(w,now,old,large.map(r=>({id:r.id,fields:['notes']}))),/transaction budget/);
});

test('archive import creates deterministic fresh identities in one transaction, preserves existing rows and prevents repeat copies',()=>use(async repo=>{
 const {archiveImportCandidates,archiveImportId}=await import('../../src/core/v3/content-archive.ts');
 const source=id(12900),oldList={...list,workspaceId:source,name:'Source list'};
 const sourceTask={...task,workspaceId:source,title:'Imported A',notes:'Archived note',priority:3,start:{kind:'date',date:'2026-12-07'},durationMinutes:90,points:20};
 const sourceTask2={...sourceTask,id:id(12901),title:'Imported B',parentId:sourceTask.id};
 const incoming={workspaceId:source,cursor:'1',viewVersion:'1',pendingCount:0,rows:[oldList,sourceTask,sourceTask2]};
 const current=await repo.contentImage(),preview=await archiveImportCandidates(current,incoming);
 assert.equal(preview.candidates.length,2);assert.equal(preview.reserved,0);
 const selection=[sourceTask.id,sourceTask2.id],a=await archiveImportId(w,source,sourceTask.id),b=await archiveImportId(w,source,sourceTask2.id);
 assert.notEqual(a,sourceTask.id);assert.notEqual(a,b);assert.notEqual(a,await archiveImportId(id(12902),source,sourceTask.id));
 assert.equal(preview.candidates[0].targetId,a);
 await assert.rejects(repo.importArchiveTasks(incoming,selection,id(12903),current.viewVersion,op(12900),at),/目标清单/);
 await assert.rejects(repo.importArchiveTasks(incoming,[sourceTask.id,id(12904)],list.id,current.viewVersion,op(12900),at),/不支持导入/);
 assert.deepEqual(await repo.contentImage(),current);
 const request=await repo.importArchiveTasks(incoming,selection,list.id,current.viewVersion,op(12900),at);
 assert.equal(request.command.type,'transaction.apply');assert.equal(request.command.commands.length,2);
 const first=await repo.find(a),second=await repo.find(b);assert.equal(first.title,sourceTask.title);assert.equal(first.notes,sourceTask.notes);assert.equal(first.priority,3);
 for(const r of [first,second]){assert.equal(r.workspaceId,w);assert.equal(r.listId,list.id);assert.equal(r.parentId,null);assert.equal(r.start,null);assert.equal(r.deadline,null);assert.equal(r.points,0);assert.equal(r.durationMinutes,30);assert.equal(r.revision,'1');assert.equal(r.occurrence,null)}
 assert.deepEqual(await repo.find(task.id),task);assert.equal((await repo.syncState()).pendingCount,1);
 await assert.rejects(repo.importArchiveTasks(incoming,selection,list.id,current.viewVersion,op(12901),at),/view-changed/);
 const pending=await repo.contentImage();await assert.rejects(repo.importArchiveTasks(incoming,selection,list.id,pending.viewVersion,op(12901),at),/先同步/);
 await repo.receiveReceipt(ack(request,'1','1'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[first,second]});
 const next=await repo.contentImage(),changedArchive={...incoming,rows:incoming.rows.map(r=>r.kind==='task'?{...r,title:r.title+' revised'}:r)};
 const again=await archiveImportCandidates(next,changedArchive);assert.equal(again.candidates.length,0);assert.equal(again.reserved,2);
 await assert.rejects(repo.importArchiveTasks(changedArchive,selection,list.id,next.viewVersion,op(12902),at),/拒绝重复/);
 assert.deepEqual(await repo.contentImage(),next);
}));
test('archive same-space import permits absent and retired sources but not active or reserved copies',()=>use(async repo=>{
 const {archiveImportCandidates,archiveImportId,validateImportSelection}=await import('../../src/core/v3/content-archive.ts');
 const retired={kind:'task-tombstone',id:id(13000),workspaceId:w,revision:'3'},missing={...task,id:id(13001),title:'Missing'};
 const oldRetired={...task,id:retired.id,title:'Retired source'};
 const oldMissing={...missing},blocked={...task,id:id(13002),status:'completed',completedAt:at};
 const reservedId=await archiveImportId(w,w,oldMissing.id);
 const retiredCopy={kind:'task-tombstone',id:reservedId,workspaceId:w,revision:'3'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,retired,retiredCopy]});
 const current=await repo.contentImage(),incoming={...current,rows:[list,task,oldRetired,oldMissing,blocked]};
 const preview=await archiveImportCandidates(current,incoming);
 assert.deepEqual(preview.candidates.map(r=>r.sourceId),[retired.id]);assert.equal(preview.excluded,1);assert.equal(preview.reserved,2);
 await assert.rejects(repo.importArchiveTasks(incoming,[task.id],list.id,current.viewVersion,op(13000),at),/已存在来源/);
 await assert.rejects(repo.importArchiveTasks(incoming,[oldMissing.id],list.id,current.viewVersion,op(13000),at),/拒绝重复/);
 await assert.rejects(repo.importArchiveTasks(incoming,[blocked.id],list.id,current.viewVersion,op(13000),at),/不支持导入/);
 for(const selection of [[],[task.id,task.id],Array.from({length:51},(_,i)=>id(13100+i))])assert.throws(()=>validateImportSelection(selection),/导入任务/);
 const request=await repo.importArchiveTasks(incoming,[oldRetired.id],list.id,current.viewVersion,op(13000),at);
 assert.equal(request.command.type,'task.create');assert.notEqual(request.command.id,retired.id);assert.deepEqual(await repo.find(retired.id),retired);
 assert.equal((await repo.find(request.command.id)).title,'Retired source');
}));

test('application archive import revalidates checksum, transaction capacity and atomic rollback',()=>use(async(repo,store)=>{
 const {createContentArchive,inspectContentArchive,archiveImportId}=await import('../../src/core/v3/content-archive.ts');
 const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,offline,()=>at);
 const current=await repo.contentImage(),source=id(13300),sourceList={...list,workspaceId:source};
 const tasks=Array.from({length:5},(_,i)=>({...task,id:id(13301+i),workspaceId:source,title:'Source '+i,notes:'x'.repeat(100000)}));
 const archive=await inspectContentArchive(await createContentArchive({...current,workspaceId:source,rows:[sourceList,...tasks]},at));
 const selection=tasks.map(r=>r.id),target=list.id;
 await assert.rejects(app.importArchiveTasks({...archive,sha256:'0'.repeat(64)},selection.slice(0,1),target,current.viewVersion,op(13300)),/SHA-256/);
 await assert.rejects(app.importArchiveTasks(archive,selection,target,current.viewVersion,op(13301)),/transaction budget/);
 assert.deepEqual(await repo.contentImage(),current);
 store.failNext();
 await assert.rejects(app.importArchiveTasks(archive,selection.slice(0,2),target,current.viewVersion,op(13302)),/injected/);
 assert.deepEqual(await repo.contentImage(),current);assert.equal(await repo.find(await archiveImportId(w,source,tasks[0].id)),undefined);
 await app.dispose();
}));

test('local epoch upgrade preserves exact outbox, identities and cursor, refuses invalid future formats',()=>use(async(repo,store)=>{
 const key=canonical([w,d,'1']);
 const request=await repo.execute(op(13400),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Offline legacy intent'}},at);
 // Finish disposable projections before taking the exact epoch-upgrade snapshot.
 // Startup maintenance has independent backfill tests; it is not the format migration.
 await p1Finish(repo);await p2Finish(repo);await p3Finish(repo);await p4Finish(repo);
 await store.transact(key,'readwrite',async tx=>{const m=JSON.parse(await tx.get('meta'));await tx.put('meta',canonical({...m,format:3}))});
 const snapshot=()=>store.transact(key,'readonly',tx=>tx.scan(''));
 const prior=await snapshot(),priorMeta=JSON.parse(prior.find(([k])=>k==='meta')[1]);
 const offline={bootstrap(){throw Error('must not fetch bootstrap')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 store.failNext();await assert.rejects(openV3Application(store,scope,offline,()=>at),/injected/);assert.deepEqual(await snapshot(),prior);
 const app=await openV3Application(store,scope,offline,()=>at);
 const upgraded=await snapshot(),nextMeta=JSON.parse(upgraded.find(([k])=>k==='meta')[1]);
 assert.deepEqual(nextMeta,{...priorMeta,format:5});assert.deepEqual(upgraded.filter(([k])=>k!=='meta'),prior.filter(([k])=>k!=='meta'));
 assert.equal((await app.find(task.id)).title,'Offline legacy intent');assert.deepEqual(await repo.nextPush(),request);
 await app.dispose();
 await store.transact(key,'readwrite',tx=>tx.put('meta',canonical({...nextMeta,format:6})));
 const future=await snapshot();await assert.rejects(openV3Application(store,scope,offline,()=>at),/unsupported V3 local format/);assert.deepEqual(await snapshot(),future);
}));
test('epoch2 client never falls back to legacy routes and retains unsent operations on upgrade refusal',()=>use(async(repo)=>{
 const {createV3Transport,handshakeV3,SyncTransportError}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const calls=[],url=new URL('https://fixture.invalid/v3/sync');
 const oldServer=async(input,init)=>{calls.push(new URL(input).pathname);assert.equal(init.method,'POST');return new Response(JSON.stringify({error:'not-found'}),{status:404})};
 const transport=createV3Transport(url,scope,async()=>'fixture',oldServer);
 const request=await repo.execute(op(13401),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Waiting for upgrade'}},at);
 const before=await repo.status();
 await assert.rejects(createSyncEngine(repo,transport,{sleep:async()=>{throw Error('unexpected retry')}}).sync(),e=>e instanceof SyncTransportError&&e.status===404&&!e.retryable);
 assert.deepEqual(calls,['/v3/sync/epoch2-push']);assert.deepEqual(await repo.nextPush(),request);assert.deepEqual(await repo.status(),before);
 await assert.rejects(handshakeV3(url,{protocolVersion:1,workspaceId:w,deviceId:d,createWorkspace:false},async()=>'fixture',oldServer),/404/);
 await assert.rejects(transport.bootstrap(),/404/);
 assert.deepEqual(calls,['/v3/sync/epoch2-push','/v3/sync/epoch2-handshake','/v3/sync/epoch2-bootstrap-page']);
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const handler=createSyncHandler(new Proxy({}, {get(){throw Error('legacy request reached DB')}}),async()=>id(1));
 for(const action of ['push','pull','bootstrap-page','connect-account','attachment-upload','epoch3-push']){
  const response=await handler(new Request(url.href+'/'+action,{method:'POST',headers:{authorization:'Bearer fixture'},body:'{}'}));
  assert.equal(response.status,426);assert.deepEqual(await response.json(),{error:'client-upgrade-required'});
 }
}));

test('period inheritance uses civil dates, stable rule revisions and explicit template anchors',()=>use(async repo=>{
 const {inheritedPeriod}=await import('../../src/core/v3/period-inheritance.ts');
 assert.deepEqual(inheritedPeriod(3,'2024-02-28'),{start:'2024-02-28',end:'2024-03-01'});
 assert.deepEqual(inheritedPeriod(1,'9998-12-31'),{start:'9998-12-31',end:'9998-12-31'});
 assert.equal(inheritedPeriod(2,'9998-12-31'),undefined);
 const rule={listId:list.id,frequency:'monthly',interval:1,startsOn:'2024-01-31',endsOn:null,title:'Monthly',notes:'',priority:0};
 const sid=id(13500),tid=id(13501),tpl=id(13502);
 await repo.execute(op(13500),{type:'series.create',id:sid,...rule,periodDays:3},at);
 await repo.execute(op(13501),{type:'series.materialize',id:tid,seriesId:sid,seriesRevision:'1',day:'2024-02-29'},at);
 assert.deepEqual((await repo.find(tid)).taskPeriod,{start:'2024-02-29',end:'2024-03-02'});
 const template={name:'Period template',listId:list.id,title:'Template task',notes:'',priority:1,durationMinutes:45,points:5};
 await repo.execute(op(13502),{type:'template.create',id:tpl,...template,periodDays:4},at);
 await assert.rejects(repo.execute(op(13503),{type:'template.instantiate',id:id(13503),templateId:tpl,templateRevision:'1'},at),/period-anchor-required/);
 await assert.rejects(repo.execute(op(13504),{type:'template.instantiate',id:id(13504),templateId:tpl,templateRevision:'1',anchorDay:'9998-12-31'},at),/period-out-of-range/);
 await repo.execute(op(13505),{type:'template.instantiate',id:id(13505),templateId:tpl,templateRevision:'1',anchorDay:'2026-12-30'},at);
 const instance=await repo.find(id(13505));assert.deepEqual(instance.taskPeriod,{start:'2026-12-30',end:'2027-01-02'});assert.equal(instance.start,null);assert.equal(instance.deadline,null);assert.equal(instance.durationMinutes,45);
 for(const periodDays of [0,-1,3661,1.5,'3'])assert.throws(()=>validateCommand({type:'series.create',id:sid,...rule,periodDays}),/invalid series/);
}));
test('period rule edit preserves omission, clears explicitly and completion successor is atomic',()=>use(async repo=>{
 const sid=id(13600),first=id(13601),next=id(13602),tpl=id(13603);
 const rule={listId:list.id,frequency:'completion',interval:2,startsOn:'2026-12-01',endsOn:null,title:'Completion',notes:'',priority:1};
 const series={kind:'series',id:sid,workspaceId:w,revision:'1',...rule,archived:false,periodDays:3};
 const parent={...task,id:first,title:rule.title,start:{kind:'date',date:rule.startsOn},taskPeriod:{start:'2026-12-01',end:'2026-12-03'},occurrence:{seriesId:sid,day:rule.startsOn,ruleRevision:'1',mode:'completion',previousId:null,completedOn:null}};
 const template={kind:'template',id:tpl,workspaceId:w,revision:'1',name:'Template',listId:list.id,title:'Template task',notes:'',priority:1,durationMinutes:45,points:0,archived:false,periodDays:5};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,series,parent,template]});
 await assert.rejects(repo.execute(op(13600),{type:'series.advance',id:first,baseRevision:'1',seriesRevision:'1',completedOn:'9998-12-28',nextId:next},at),/period-out-of-range/);
 assert.deepEqual(await repo.find(first),parent);assert.equal(await repo.find(next),undefined);
 const advance={type:'series.advance',id:first,baseRevision:'1',seriesRevision:'1',completedOn:'2026-12-29',nextId:next};
 const request=await repo.execute(op(13601),advance,at),finished=await repo.find(first),successor=await repo.find(next);
 assert.deepEqual(finished.taskPeriod,parent.taskPeriod);assert.deepEqual(successor.taskPeriod,{start:'2026-12-31',end:'2027-01-02'});assert.equal(finished.status,'completed');
 await repo.receiveReceipt(ack(request,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[finished,successor]});
 const edit={type:'series.edit',id:sid,baseRevision:'1',...rule,title:'Updated',archived:false};
 await repo.execute(op(13602),edit,at);assert.equal((await repo.find(sid)).periodDays,3);
 await repo.execute(op(13603),{...edit,baseRevision:'2',periodDays:null},at);assert.equal(Object.hasOwn(await repo.find(sid),'periodDays'),false);
 const {kind,workspaceId,revision,periodDays:priorPeriod,...fields}=template;
 await repo.execute(op(13604),{type:'template.edit',...fields,baseRevision:'1',title:'Updated template'},at);assert.equal((await repo.find(tpl)).periodDays,5);
 await repo.execute(op(13605),{type:'template.edit',...fields,baseRevision:'2',title:'Updated template',periodDays:null},at);assert.equal(Object.hasOwn(await repo.find(tpl),'periodDays'),false);
 assert.deepEqual(await repo.find(next),successor);
}));

test('focus pause and resume preserve exact effective time, reject out-of-order and owner/phase conflicts',()=>use(async(repo,store)=>{
 const {focusActiveMs}=await import('../../src/core/v3/contracts.ts');
 const timer=id(13700),start='2026-12-05T00:00:00.000Z',pause='2026-12-05T00:02:00.000Z',resume='2026-12-05T00:07:00.000Z',end='2026-12-05T00:10:00.000Z';
 await repo.execute(op(13700),{type:'focus.start',id:timer,taskId:task.id,startedAt:start,targetMinutes:5},at);
 await repo.execute(op(13701),{type:'focus.pause',id:timer,baseRevision:'1',at:pause},at);
 const frozen=await repo.find(timer);assert.equal(focusActiveMs(frozen,Date.parse(end)),120000);assert.equal(frozen.targetMinutes,5);
 await assert.rejects(repo.execute(op(13702),{type:'focus.pause',id:timer,baseRevision:'2',at:resume},at),/timer-phase-conflict/);
 await assert.rejects(repo.execute(op(13702),{type:'focus.resume',id:timer,baseRevision:'2',at:start},at),/invalid-focus-duration/);
 store.close();store.reopen();assert.deepEqual(await repo.find(timer),frozen);
 await repo.execute(op(13703),{type:'focus.resume',id:timer,baseRevision:'2',at:resume},at);
 await repo.execute(op(13704),{type:'focus.finish',id:timer,baseRevision:'3',endedAt:end},at);
 const finished=await repo.find(timer);assert.equal(focusActiveMs(finished),300000);assert.deepEqual(finished.clock,{pausedAt:null,pausedMs:300000,changedAt:end});
 assert.equal(finished.status,'finished');assert.throws(()=>validateRow({...finished,clock:{...finished.clock,pausedMs:599999}},w),/invalid focus duration/);
 const timer2=id(13705);
 await repo.execute(op(13705),{type:'focus.start',id:timer2,taskId:null,startedAt:start},at);
 await repo.execute(op(13706),{type:'focus.pause',id:timer2,baseRevision:'1',at:'2026-12-05T00:00:30.000Z'},at);
 await assert.rejects(repo.execute(op(13707),{type:'focus.finish',id:timer2,baseRevision:'2',endedAt:end},at),/invalid-focus-duration/);
 await repo.execute(op(13708),{type:'focus.cancel',id:timer2,baseRevision:'2',endedAt:end},at);
 assert.equal(focusActiveMs(await repo.find(timer2)),30000);
}));

test('habit first record snapshots goal version and incremental updates preserve it through target edits',()=>use(async repo=>{
 const habit=id(13800),checkin=id(13801),day='2026-12-05';
 await repo.execute(op(13800),{type:'habit.create',id:habit,name:'Water',mode:'quantity',target:8,unit:'cup'},at);
 await repo.execute(op(13801),{type:'habit.checkin',id:checkin,habitId:habit,habitRevision:'1',day,amount:3},at);
 assert.equal((await repo.find(checkin)).targetAtRecord,8);assert.equal((await repo.find(checkin)).targetRevision,'1');
 await repo.execute(op(13802),{type:'habit.edit',id:habit,baseRevision:'1',name:'Water',target:4,archived:false},at);
 await repo.execute(op(13803),{type:'habit.increment',id:checkin,baseRevision:'1',delta:2},at);
 const recorded=await repo.find(checkin);assert.equal(recorded.amount,5);assert.equal(recorded.targetAtRecord,8);
 await assert.rejects(repo.execute(op(13804),{type:'habit.increment',id:checkin,baseRevision:'1',delta:2},at),/revision-conflict/);
 await assert.rejects(repo.execute(op(13804),{type:'habit.increment',id:checkin,baseRevision:'2',delta:1000000000},at),/habit-quantity-overflow/);
 await assert.rejects(repo.execute(op(13804),{type:'habit.checkin',id:id(13804),habitId:habit,habitRevision:'1',day:'2026-12-06',amount:1},at),/habit-revision-conflict/);
 await repo.execute(op(13805),{type:'habit.checkin',id:id(13805),habitId:habit,habitRevision:'2',day:'2026-12-06',amount:4},at);
 const model=await repo.statisticsWorkspace('2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,(await repo.contentImage()).viewVersion);
 assert.deepEqual(model.data.habits.find(r=>r.id===habit).days,['2026-12-06']);
 await repo.execute(op(13806),{type:'habit.edit',id:habit,baseRevision:'2',name:'Water',target:4,archived:true},at);
 await assert.rejects(repo.execute(op(13807),{type:'habit.increment',id:checkin,baseRevision:'2',delta:2},at),/habit-not-active-quantity/);
 await repo.execute(op(13808),{type:'habit.correct',id:checkin,baseRevision:'2',amount:8},at);
 assert.equal((await repo.find(checkin)).targetAtRecord,8);
}));

test('observed cross-device task history contains only confirmed changed field names, is bounded and survives restart',()=>use(async(repo,store)=>{
 let prior=task;
 for(let i=1;i<=33;i++){
  const row={...prior,title:'Remote '+i,revision:String(i+1),updatedAt:new Date(Date.parse(at)+i*1000).toISOString()};
  await repo.receiveCommit({workspaceId:w,from:String(i-1),to:String(i),changes:[row]});prior=row;
 }
 const view=(await repo.taskDetail(task.id)).viewVersion,data=await repo.taskActivityPage(task.id,view);
 assert.equal(data.items.length,0);assert.equal(data.observed.length,30);assert.equal(data.observed[0].cursor,'33');assert.equal(data.observed.at(-1).cursor,'4');assert.deepEqual(data.observed[0].fields,['title']);
 assert.ok(!JSON.stringify(data.observed).includes('Remote '));
 store.close();store.reopen();assert.deepEqual((await repo.taskActivityPage(task.id,view)).observed,data.observed);
 const changed={...prior,notes:'Confidential change',priority:2,revision:'35',updatedAt:new Date(Date.parse(at)+34000).toISOString()};
 store.failNext();await assert.rejects(repo.receiveCommit({workspaceId:w,from:'33',to:'34',changes:[changed]}),/injected/);
 assert.deepEqual((await repo.taskActivityPage(task.id,view)).observed,data.observed);
 await repo.receiveCommit({workspaceId:w,from:'33',to:'34',changes:[changed]});
 const newView=(await repo.taskDetail(task.id)).viewVersion;
 assert.deepEqual((await repo.taskActivityPage(task.id,newView)).observed[0].fields,['notes','priority']);
 await repo.bootstrap({workspaceId:w,cursor:'36',rows:[list,{...changed,title:'Later snapshot',revision:'37'}]});
 assert.equal((await repo.taskActivityPage(task.id,(await repo.taskDetail(task.id)).viewVersion)).observed[0].cursor,'34');
}));
test('per-list capture defaults are isolated, normalized, atomically created and never rewrite existing task',()=>use(async repo=>{
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const {saveCaptureDefaults,captureDefaultFields}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const a=memoryPreferences(),b=memoryPreferences();saveCaptureDefaults(a,list.id,{priority:3,duration:90,points:8,date:'tomorrow'});
 assert.deepEqual(captureDefaultFields(b,list.id,'2026-12-05'),{priority:0});
 const values=captureDefaultFields(a,list.id,'2026-12-31');
 assert.deepEqual(values,{priority:3,initial:{durationMinutes:90,points:8,startDate:'2027-01-01'}});
 await repo.execute(op(13900),{type:'task.create',id:id(13900),listId:list.id,title:'Default capture',notes:'',...values},at);
 const created=await repo.find(id(13900));assert.equal(created.priority,3);assert.equal(created.durationMinutes,90);assert.equal(created.points,8);assert.deepEqual(created.start,{kind:'date',date:'2027-01-01'});
 assert.deepEqual(await repo.find(task.id),task);
 saveCaptureDefaults(a,list.id,null);assert.deepEqual(captureDefaultFields(a,list.id,'2026-12-05'),{priority:0});
 assert.throws(()=>validateCommand({type:'task.create',id:id(13901),listId:list.id,title:'Invalid',notes:'',priority:0,initial:{durationMinutes:0,points:8,startDate:null}}),/invalid initial task attributes/);
}));

test('template content is revision fenced and atomically inherits tags, checklist and variable overrides',()=>use(async(repo,store)=>{
 const template=id(14000),tag=id(14001),instance=id(14002),child1=id(14003),child2=id(14004);
 await repo.execute(op(14000),{type:'tag.create',id:tag,name:'Project'},at);
 const fields={name:'Launch',listId:list.id,title:'Start {{项目}}',notes:'Notes {{清单}} / {{日期}}',priority:1,durationMinutes:60,points:8,periodDays:3,content:{tagIds:[tag],checklist:['Prepare {{项目}}','Review {{日期}}']}};
 await repo.execute(op(14001),{type:'template.create',id:template,...fields},at);
 const c={type:'template.instantiate',id:instance,templateId:template,templateRevision:'1',anchorDay:'2026-12-31',instance:{listId:list.id,title:'Run {{项目}}',start:{kind:'date',date:'2026-12-30'},durationMinutes:90,priority:3,project:'Alpha {{日期}}'},checklistIds:[child1,child2]};
 await assert.rejects(repo.execute(op(14002),{...c,checklistIds:[child1]},at),/template-checklist-mismatch/);
 await assert.rejects(repo.execute(op(14002),{...c,instance:{...c.instance,project:''}},at),/template-variable-required/);
 await assert.rejects(repo.execute(op(14002),{...c,checklistIds:[child1,task.id]},at),/identity-reserved/);
 store.failNext();await assert.rejects(repo.execute(op(14002),c,at),/injected/);
 assert.equal(await repo.find(instance),undefined);assert.equal(await repo.find(child1),undefined);
 await repo.execute(op(14002),c,at);
 const row=await repo.find(instance);assert.equal(row.title,'Run Alpha {{日期}}');assert.deepEqual(row.tagIds,[tag]);assert.deepEqual(row.taskPeriod,{start:'2026-12-31',end:'2027-01-02'});assert.equal(row.priority,3);assert.equal(row.durationMinutes,90);assert.deepEqual(row.start,c.instance.start);
 assert.equal((await repo.find(child1)).text,'Prepare Alpha {{日期}}');assert.equal((await repo.find(child2)).text,'Review 2026-12-30');assert.equal((await repo.find(child1)).done,false);
 assert.deepEqual((await repo.find(template)).content,fields.content);
 await repo.execute(op(14003),{type:'template.edit',id:template,baseRevision:'1',...fields,content:null,archived:false},at);assert.equal((await repo.find(template)).content,undefined);
 assert.deepEqual((await repo.find(instance)).tagIds,[tag]);
}));
test('capture defaults create group and future reminder in one transaction, skip expired reminders and reject wrong group',()=>use(async repo=>{
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const {saveCaptureDefaults,captureTaskCommand}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const storage=memoryPreferences(),section=id(14100),tid=id(14101),rid=id(14102);
 await repo.execute(op(14100),{type:'section.create',id:section,listId:list.id,name:'Group'},at);
 saveCaptureDefaults(storage,list.id,{priority:3,duration:90,points:8,date:'tomorrow',sectionId:section,reminderTime:'12:30'});
 const c=captureTaskCommand(storage,list.id,'2026-12-05',tid,'With reminder',()=>rid,Date.parse('2026-12-05T00:00:00.000Z'));
 assert.equal(c.type,'transaction.apply');await repo.execute(op(14101),c,at);
 const taskRow=await repo.find(tid),rem=await repo.find(rid);assert.equal(taskRow.sectionId,section);assert.equal(rem.taskId,tid);assert.equal(rem.when.kind,'instant');assert.equal(taskRow.points,8);
 assert.equal(captureTaskCommand(storage,list.id,'2026-12-05',id(14103),'Expired',()=>id(14104),Date.parse('2026-12-08T00:00:00.000Z')).type,'task.create');
 saveCaptureDefaults(storage,list.id,{date:'tomorrow',sectionId:task.id,reminderTime:'12:30'});
 const bad=captureTaskCommand(storage,list.id,'2026-12-05',id(14105),'Wrong group',()=>id(14106),Date.parse('2026-12-05T00:00:00.000Z'));
 await assert.rejects(repo.execute(op(14105),bad,at),/section-not-found/);assert.equal(await repo.find(id(14105)),undefined);assert.equal(await repo.find(id(14106)),undefined);
}));

test('continuous cycle uses confirmed phases, exact elapsed time, long breaks and atomic transitions',()=>use(async(repo,store)=>{
 const cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:3};
 const time=seconds=>new Date(Date.parse(at)+seconds*1000).toISOString();
 const cursor=()=>repo.status().then(s=>s.cursor);
 const confirm=async(request,changes)=>{const from=await cursor(),to=String(Number(from)+1);await repo.receiveReceipt(ack(request,to,changes[0].revision));await repo.receiveCommit({workspaceId:w,from,to,changes})};
 let current=id(14200),request=await repo.execute(op(14200),{type:'focus.start',id:current,taskId:task.id,startedAt:at,targetMinutes:1,cycle:cfg},at);
 assert.equal(await repo.focusCycleCandidate(Date.parse(time(60)),id(14201)),null);
 await confirm(request,[await repo.find(current)]);
 assert.equal((await repo.focusClockState()).due,Date.parse(time(60)));
 assert.equal(await repo.focusCycleCandidate(Date.parse(time(59)),id(14201)),null);
 assert.equal(await repo.focusCycleCandidate(Date.parse(time(121)),id(14201)),null);
 const first=await repo.focusCycleCandidate(Date.parse(time(70)),id(14201));
 await assert.rejects(repo.execute(op(14201),{...first.command,nextId:null},time(70)),/focus-cycle-next-conflict/);
 store.failNext();await assert.rejects(repo.execute(op(14201),first.command,time(70)),/injected/);
 assert.equal((await repo.find(current)).status,'running');assert.equal(await repo.find(id(14201)),undefined);
 for(const [i,seconds,phase,round,target] of [[1,70,'break',1,1],[2,130,'focus',2,1],[3,190,'break',2,2],[4,310,'focus',3,1],[5,370,null,null,null]]){
  const next=id(14200+i),candidate=await repo.focusCycleCandidate(Date.parse(time(seconds)),next);assert.ok(candidate);
  assert.equal(candidate.command.nextId,phase?next:null);
  request=await repo.execute(op(14200+i),candidate.command,time(seconds));
  const finished=await repo.find(current);assert.equal(finished.status,'finished');assert.equal(finished.endedAt,i===1?time(60):time(seconds));
  const changes=[finished];if(phase){const successor=await repo.find(next);assert.equal(successor.cycle.phase,phase);assert.equal(successor.cycle.round,round);assert.equal(successor.targetMinutes,target);assert.equal(successor.startedAt,time(seconds));changes.push(successor)}
  await confirm(request,changes);current=next;
 }
 assert.equal(await repo.focusClockState(),null);
 const history=await repo.modulePage('focus','2026-12-05');assert.equal(history.rows.length,5);assert.equal(history.rows.filter(r=>r.cycle.phase==='focus').length,3);
 assert.deepEqual(history.rows.map(r=>r.id),[4,3,2,1,0].map(i=>id(14200+i)));
}));

test('focus time index upgrades format four atomically and pages newest first across epoch',()=>use(async(repo,store)=>{
 const rows=Array.from({length:53},(_,i)=>{const startedAt=new Date(Date.UTC(i===0?1900:i===1?1960:2026,0,i+1)).toISOString();return {kind:'focus',id:id(14300+52-i),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt,endedAt:new Date(Date.parse(startedAt)+60000).toISOString(),status:'finished'}});
 await repo.bootstrap({...initial,cursor:'1',rows:[...initial.rows,...rows]});
 const key=canonical([w,d,'1']);await store.transact(key,'readwrite',async tx=>{for(const [k] of await tx.scan('view-focus:'))await tx.remove(k);const m=JSON.parse(await tx.get('meta'));await tx.put('meta',canonical({...m,format:4}))});
 const snapshot=()=>store.transact(key,'readonly',tx=>tx.scan('')),prior=await snapshot();
 store.failNext();await assert.rejects(repo.openLocalFormat(),/injected/);assert.deepEqual(await snapshot(),prior);
 assert.equal(await repo.openLocalFormat(),true);const upgraded=await snapshot();assert.deepEqual(upgraded.filter(([k])=>k!=='meta'&&!k.startsWith('view-focus:')),prior.filter(([k])=>k!=='meta'));
 const first=await repo.modulePage('focus','2026-12-05'),second=await repo.modulePage('focus','2026-12-05',first.next);
 assert.equal(first.rows.length,50);assert.equal(second.rows.length,3);assert.equal(second.next,null);assert.deepEqual([...first.rows,...second.rows].map(r=>r.id),rows.reverse().map(r=>r.id));
}));

test('save task as template copies only supported source facts and fences stale or incomplete snapshots',()=>use(async(repo,store)=>{
 const {saveTaskTemplate,templateFromTask}=await import('../../src/features/tasks/v3/task-intents.ts');
 const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,offline,()=>at);
 await app.execute({type:'checklist.create',id:id(70),taskId:task.id,text:'second',sortKey:'2000000000000000'},op(70));
 await app.execute({type:'checklist.create',id:id(71),taskId:task.id,text:'first',sortKey:'1000000000000000'},op(71));
 const detail=await app.taskDetail(task.id);
 assert.throws(()=>templateFromTask(task,detail.checklist,41,id(72)),/不完整/);
 assert.throws(()=>templateFromTask({...task,status:'completed'},[],0,id(72)),/待办/);
 await saveTaskTemplate(app,detail.task,detail.viewVersion,id(72));
 const saved=await app.find(id(72));
 assert.equal(saved.kind,'template');assert.equal(saved.title,task.title);assert.equal(saved.durationMinutes,task.durationMinutes);
 assert.deepEqual(saved.content,{tagIds:[],checklist:['first','second']});
 assert.equal(Object.hasOwn(saved,'status'),false);assert.deepEqual(await app.find(task.id),task);
 await assert.rejects(saveTaskTemplate(app,detail.task,detail.viewVersion,id(73)),/view-changed/);
 assert.equal(await app.find(id(73)),undefined);
}));

test('bulk priority uses a single bounded transaction and preserves unselected task attributes',()=>use(async(repo,store)=>{
 const {bulkPriority}=await import('../../src/features/tasks/v3/task-intents.ts');
 const second={...task,id:id(80),title:'Second',priority:1};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,task,second]});
 const command=bulkPriority([task,second],3);assert.equal(command.type,'transaction.apply');
 assert.throws(()=>bulkPriority([task,task],3),/不同待办/);
 assert.equal(bulkPriority([{...task,priority:3}],3),null);
 store.failNext();await assert.rejects(repo.execute(op(80),command,at),/injected/);
 assert.equal((await repo.find(task.id)).priority,0);assert.equal((await repo.find(second.id)).priority,1);
 await repo.execute(op(80),command,at);
 assert.equal((await repo.find(task.id)).priority,3);assert.equal((await repo.find(second.id)).priority,3);
 assert.equal((await repo.find(second.id)).title,'Second');assert.equal((await repo.status()).pending.length,1);
}));

test('copy task content with rich initial fields and checklist is atomic, isolated and revision fenced',()=>use(async(repo,store)=>{
 const {duplicateTaskCommand,duplicateTaskFromView}=await import('../../src/features/tasks/v3/task-intents.ts');
 const tag={kind:'tag',id:id(90),workspaceId:w,revision:'1',name:'Copy tag'},section={kind:'section',id:id(91),workspaceId:w,revision:'1',listId:list.id,name:'Copy group'};
 const source={...task,revision:'2',tagIds:[tag.id],sectionId:section.id,start:{kind:'floating',dateTime:'2026-12-10T09:30'},manualProgress:50,points:3};
 const check={kind:'checklist',id:id(92),workspaceId:w,revision:'1',taskId:task.id,text:'done before',done:true,sortKey:'1000000000000000'};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,source,tag,section,check]});
 const offline={bootstrap(){throw Error('offline')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
 const app=await openV3Application(store,scope,offline,()=>at),detail=await app.taskDetail(task.id);
 const command=duplicateTaskCommand(source,[check],1,id(93),()=>id(94));
 assert.throws(()=>duplicateTaskCommand(source,[check],50,id(93),()=>id(94)),/不完整/);
 assert.throws(()=>validateCommand({...command.commands[0],initial:{...command.commands[0].initial,startDate:'2026-12-10'}}),/ambiguous/);
 store.failNext();await assert.rejects(repo.execute(op(90),command,at),/injected/);
 assert.equal(await repo.find(id(93)),undefined);assert.equal(await repo.find(id(94)),undefined);
 await duplicateTaskFromView(app,source,detail.viewVersion,id(93),()=>id(94));
 const copy=await repo.find(id(93));assert.equal(copy.title,'Task（副本）');assert.deepEqual(copy.start,source.start);assert.deepEqual(copy.tagIds,[tag.id]);assert.equal(copy.sectionId,section.id);assert.equal(copy.points,3);assert.equal(copy.manualProgress,undefined);assert.equal(copy.occurrence,null);
 assert.equal((await repo.find(id(94))).done,false);assert.deepEqual(await repo.find(task.id),source);assert.deepEqual(await repo.find(check.id),check);
 await assert.rejects(duplicateTaskFromView(app,source,detail.viewVersion,id(95),()=>id(96)),/view-changed/);
 const bad={...command.commands[0],id:id(97),initial:{...command.commands[0].initial,tagIds:[id(999)]}};
 await assert.rejects(repo.execute(op(97),bad,at),/tag-not-found/);assert.equal(await repo.find(id(97)),undefined);
}));
test('parsed batch capture honors explicit metadata and defaults with one bounded transaction',()=>use(async(repo,store)=>{
 const {parsedCaptureCommand,parsedCapturePreview,saveCaptureDefaults}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const prefs=memoryPreferences();saveCaptureDefaults(prefs,list.id,{duration:45,priority:1,points:5,date:'tomorrow',reminderTime:'20:00'});
 const text='Read 明天 09:30 !3 积分2\nReview',now=Date.parse(at);let seq=100;
 const rows=parsedCapturePreview(prefs,list.id,'2026-12-05',text,now);
 assert.equal(rows[0].initial.start.dateTime,'2026-12-06T09:30');assert.equal(rows[0].initial.points,2);assert.equal(rows[0].priority,3);
 assert.equal(rows[1].initial.startDate,'2026-12-06');assert.equal(rows[1].priority,1);assert.equal(rows[1].initial.points,5);
 assert.throws(()=>parsedCapturePreview(prefs,list.id,'2026-12-05',Array(26).fill('Task').join('\n'),now),/50条记录/);
 const command=parsedCaptureCommand(prefs,list.id,'2026-12-05',text,()=>id(seq++),now);assert.equal(command.commands.length,4);
 store.failNext();await assert.rejects(repo.execute(op(100),command,at),/injected/);assert.equal(await repo.find(id(100)),undefined);
 await repo.execute(op(100),command,at);
 assert.deepEqual((await repo.find(id(100))).start,{kind:'floating',dateTime:'2026-12-06T09:30'});assert.equal((await repo.find(id(102))).durationMinutes,45);
 assert.equal((await repo.find(id(101))).taskId,id(100));assert.equal((await repo.status()).pending.length,1);
}));

test('bulk property plans preserve locked occupancy and exact untouched fields and rollback atomically',()=>use(async(repo,store)=>{
 const {bulkPropertyPlan}=await import('../../src/features/tasks/v3/task-intents.ts');
 const dest={...list,id:id(15100),name:'Destination'},section={kind:'section',id:id(15101),workspaceId:w,revision:'1',listId:dest.id,name:'Group'};
 const locked={...task,id:id(15102),title:'Locked',start:{kind:'floating',dateTime:'2026-12-10T09:00'},deadline:{kind:'instant',timestamp:'2026-12-11T10:00:00.000Z'},plan:{minutes:45,segments:[],locked:true},dependsOn:[task.id],points:4};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,task,dest,section,locked]});
 const tasks=[task,locked],lists=[list,dest],sections=[section];
 const duration=bulkPropertyPlan(tasks,{duration:90},lists,sections);
 assert.equal(duration.command.type,'transaction.apply');assert.equal(duration.rows.length,2);assert.ok(duration.rows[1].warning.includes('锁定'));
 assert.equal(bulkPropertyPlan(tasks,{duration:30},lists,sections).command,null);
 assert.throws(()=>bulkPropertyPlan(tasks,{duration:0},lists,sections),/1440/);
 assert.throws(()=>bulkPropertyPlan(tasks,{listId:list.id,sectionId:section.id},lists,sections),/不存在/);
 assert.throws(()=>bulkPropertyPlan(tasks,{deadline:'2026-02-30'},lists,sections));
 assert.throws(()=>bulkPropertyPlan([task,task],{duration:90},lists,sections),/不同待办/);
 const deadline=bulkPropertyPlan(tasks,{deadline:'2026-12-31'},lists,sections);assert.ok(deadline.rows[1].warning.includes('精确'));
 const clear=bulkPropertyPlan(tasks,{deadline:''},lists,sections);assert.equal(clear.command.patch.deadline,null);
 const moved=bulkPropertyPlan(tasks,{listId:dest.id,sectionId:section.id},lists,sections);
 assert.equal(moved.command.commands[1].dependsOn[0],task.id);
 store.failNext();await assert.rejects(repo.execute(op(15100),duration.command,at),/injected/);
 assert.deepEqual(await repo.find(task.id),task);assert.deepEqual(await repo.find(locked.id),locked);
 const r=await repo.execute(op(15101),duration.command,at);
 const next=await repo.find(locked.id);assert.deepEqual(next.plan,locked.plan);assert.deepEqual(next.start,locked.start);assert.deepEqual(next.deadline,locked.deadline);assert.equal(next.durationMinutes,90);assert.equal(next.points,4);
 await assert.rejects(repo.execute(op(15102),moved.command,at),/batch participant locked/);
 assert.equal((await repo.status()).pending.length,1);
 const changes=await Promise.all(tasks.map(t=>repo.find(t.id)));await repo.receiveReceipt(ack(r,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes});
 const current=await Promise.all(tasks.map(t=>repo.find(t.id)));
 const due=bulkPropertyPlan(current,{deadline:'2026-12-31'},lists,sections);
 const rr=await repo.execute(op(15103),due.command,at);
 const dueRows=await Promise.all(tasks.map(t=>repo.find(t.id)));assert.deepEqual(dueRows[1].deadline,{kind:'date',date:'2026-12-31'});assert.deepEqual(dueRows[1].plan,locked.plan);
 await repo.receiveReceipt(ack(rr,'3','3'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:dueRows});
 const move=bulkPropertyPlan(dueRows,{listId:dest.id,sectionId:section.id},lists,sections);
 await repo.execute(op(15104),move.command,at);
 const final=await repo.find(locked.id);assert.equal(final.listId,dest.id);assert.equal(final.sectionId,section.id);assert.deepEqual(final.dependsOn,[task.id]);assert.deepEqual(final.plan,locked.plan);assert.equal(final.durationMinutes,90);
}));

test('named list layouts are local, normalized, bounded and explicitly replace or remove names',async()=>{
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const {defaultListLayout,readListPresets,saveListPreset,LIST_PRESETS_KEY}=await import('../../src/features/tasks/v3/list-layout.ts');
 const store=memoryPreferences(),layout=defaultListLayout();
 const {accountUiPreferences}=await import('../../src/platform/v3/ui-preferences.ts');
 const first=accountUiPreferences(w,store),second=accountUiPreferences(d,store);
 first.setItem(LIST_PRESETS_KEY,JSON.stringify(saveListPreset([],'Private',layout)));
 assert.equal(readListPresets(first)[0].name,'Private');assert.deepEqual(readListPresets(second),[]);
 assert.throws(()=>first.setItem('todo-data','forbidden'),/unsupported/);

 let presets=saveListPreset([],'  Focus  ',{...layout,sort:'priority',order:'desc'});
 presets=saveListPreset(presets,'Focus',{...layout,sort:'title'});
 assert.equal(presets.length,1);assert.equal(presets[0].layout.sort,'title');
 store.setItem(LIST_PRESETS_KEY,JSON.stringify([...presets,{name:'Focus',layout:{sort:'bad',fields:['tags','unknown']}},{name:'',layout:{}},{name:'broken'}]));
 assert.deepEqual(readListPresets(store),[{name:'Focus',layout:{...layout,fields:['tags']}}]);
 const full=Array.from({length:30},(_,i)=>({name:'P'+i,layout}));
 assert.throws(()=>saveListPreset(full,'Extra',layout),/30/);
 assert.equal(saveListPreset(full,'P1',layout).length,30);
 assert.throws(()=>saveListPreset([],' ',layout),/60/);
 store.setItem(LIST_PRESETS_KEY,JSON.stringify([]));assert.deepEqual(readListPresets(store),[]);
});

test('section drag preserves identity and relations, supports empty destinations and rejects partial or foreign snapshots',()=>use(async(repo,store)=>{
 const {sectionDropCommand,canDragSectionRows}=await import('../../src/features/tasks/v3/row-presentation.ts');
 const {layoutRows,defaultListLayout}=await import('../../src/features/tasks/v3/list-layout.ts');
 const a={kind:'section',id:id(15201),workspaceId:w,revision:'1',listId:list.id,name:'A'},b={...a,id:id(15202),name:'B'};
 const peer={...task,id:id(15203),sectionId:a.id,title:'Peer',dependsOn:[task.id],plan:{minutes:30,segments:[],locked:true}},other={...task,id:id(15204),sectionId:a.id,title:'Other'};
 const done={...task,id:id(15205),sectionId:b.id,status:'completed',completedAt:at};
 const rows=[task,peer,other,done],sections=[a,b];
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,a,b,...rows]});
 assert.equal(canDragSectionRows(list,rows,sections,false),false);assert.equal(canDragSectionRows(list,rows,[b],true),false);
 assert.throws(()=>sectionDropCommand(list,rows,sections,false,task.id,peer.id),/完整/);
 assert.equal(sectionDropCommand(list,rows,sections,true,task.id,'section-drop:foreign'),null);
 assert.equal(sectionDropCommand(list,rows,sections,true,task.id,done.id),null);
 const buckets=layoutRows(rows,[list],sections,{},defaultListLayout(),true,list,'UTC');assert.deepEqual(buckets.map(x=>x.id),['unassigned',a.id,b.id,'history:completed']);assert.equal(buckets[2].items.length,0);
 const move=sectionDropCommand(list,rows,sections,true,task.id,peer.id);
 assert.equal(move.type,'transaction.apply');assert.deepEqual(move.commands.map(c=>c.id),[task.id,peer.id,other.id]);assert.ok(move.commands.every(c=>c.sectionId===a.id));
 store.failNext();await assert.rejects(repo.execute(op(15201),move,at),/injected/);assert.deepEqual(await repo.find(task.id),task);
 const request=await repo.execute(op(15201),move,at);
 const changed=await Promise.all([task,peer,other].map(r=>repo.find(r.id)));assert.ok(changed[0].sortKey<changed[1].sortKey&&changed[1].sortKey<changed[2].sortKey);assert.deepEqual(changed[1].plan,peer.plan);assert.deepEqual(changed[1].dependsOn,peer.dependsOn);
 await repo.receiveReceipt(ack(request,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:changed});
 const empty=sectionDropCommand(list,[...changed,done],sections,true,peer.id,'section-drop:'+b.id);
 assert.equal(empty.type,'task.organize');await repo.execute(op(15202),empty,at);
 const moved=await repo.find(peer.id);assert.equal(moved.sectionId,b.id);assert.deepEqual(moved.plan,peer.plan);assert.deepEqual(await repo.find(done.id),done);
}));

test('organization moves a list beyond the sidebar folder page and back through the original versioned command',()=>use(async(repo,store)=>{
 const {readMoveFolders}=await import('../../src/features/tasks/v3/move-catalog.ts');
 const {planCatalogEdit}=await import('../../src/features/tasks/v3/catalog-edit.ts');
 const folders=Array.from({length:101},(_,n)=>({kind:'folder',id:id(15310+n),workspaceId:w,revision:'1',name:'Folder '+n}));
 const target=folders[100],styled={...list,revision:'2',color:'#6784da',icon:'emoji:📚'};
 const tag={kind:'tag',id:id(15420),workspaceId:w,revision:'1',name:'Tag'};
 const tagged={...task,revision:'2',tagIds:[tag.id],notes:'Preserve'};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[...folders,styled,tag,tagged]});
 const app=await openV3Application(store,scope,{},()=>at);
 const move=(row,version,folder)=>planCatalogEdit({kind:'list',mode:'move',row,version},{name:row.name,folder,firstTask:''});
 try{
  const before=await app.taskWorkspace({kind:'list',listId:list.id});
  assert.equal(before.folders.length,100);assert.ok(!before.folders.some(r=>r.id===target.id));
  const choices=await readMoveFolders(app,before.viewVersion);
  assert.deepEqual(choices,folders);
  const edit=move(before.selectedList,before.viewVersion,choices.at(-1).id);
  const submit=()=>app.executeFromView(edit.commands[0],edit.version,op(15311));
  for(const folderId of [tag.id,id(15999)]){
   await assert.rejects(app.executeFromView({...edit.commands[0],folderId},edit.version),/folder-not-found/);
  }
  store.failNext();await assert.rejects(submit(),/injected/);
  assert.equal(await repo.nextPush(),null);assert.deepEqual(await app.find(list.id),styled);
  const request=await submit(),moved={...styled,folderId:target.id,revision:'3'};
  assert.deepEqual(await app.find(list.id),moved);
  await assert.rejects(app.executeFromView(edit.commands[0],edit.version),/view-changed/);
  assert.equal((await app.syncState()).pendingCount,1);
  await repo.receiveReceipt(ack(request,'2','3'));
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[moved]});
  const after=await app.taskWorkspace({kind:'list',listId:list.id});
  assert.deepEqual(after.folders.find(r=>r.id===target.id),target);
  const undo=move(after.selectedList,after.viewVersion,null);
  await app.executeFromView(undo.commands[0],undo.version,op(15312));
 }finally{await app.dispose()}
 store.close();store.reopen();
 assert.deepEqual(await repo.find(list.id),{...styled,revision:'4'});
 assert.deepEqual(await repo.find(task.id),tagged);assert.deepEqual(await repo.find(tag.id),tag);
 assert.deepEqual(await repo.find(target.id),target);
}));

test('list appearance is revision fenced, palette validated, resettable and persisted with original task data',()=>use(async(repo,store)=>{
 const {validListAppearance,validateRow}=await import('../../src/core/v3/contracts.ts');
 const {LIST_SYMBOLS,LIST_EMOJIS}=await import('../../src/core/list-appearance.ts');
 for(const icon of ['',...LIST_SYMBOLS.map(x=>'icon:'+x),...LIST_EMOJIS.map(x=>'emoji:'+x)])assert.equal(validListAppearance({color:'#6784da',icon}),true);
 for(const bad of [{color:'#ABCDEF',icon:''},{color:'#abcdef\n',icon:''},{color:'red',icon:''},{color:'#abcdef',icon:'icon:invalid'},{color:'#abcdef',icon:'emoji:😀😀'},{color:'#abcdef',icon:'',extra:true}])assert.equal(validListAppearance(bad),false);
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,task]});
 const appearance={color:'#4d9a79',icon:'icon:leaf'},command={type:'list.appearance',id:list.id,baseRevision:'1',appearance};
 store.failNext();await assert.rejects(repo.execute(op(15301),command,at),/injected/);
 assert.deepEqual(await repo.find(list.id),list);
 const request=await repo.execute(op(15301),command,at);const changed=await repo.find(list.id);
 assert.deepEqual(changed,{...list,...appearance,revision:'2'});assert.deepEqual(await repo.find(task.id),task);
 await repo.receiveReceipt(ack(request,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[changed]});
 await assert.rejects(repo.execute(op(15302),command,at),/revision-conflict/);
 const reset=await repo.execute(op(15303),{...command,baseRevision:'2',appearance:null},at);
 assert.deepEqual(await repo.find(list.id),{...list,revision:'3'});
 await repo.receiveReceipt(ack(reset,'3','3'));await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...list,revision:'3'}]});
 await repo.execute(op(15304),{type:'list.create',id:id(15304),name:'New styled list',appearance},at);
 assert.equal((await repo.find(id(15304))).icon,'icon:leaf');
 assert.throws(()=>validateRow({...list,color:'#abcdef'},w),/invalid catalog row|invalid list appearance/);
}));

test('folder and tag colors preserve references, reset without null fields and reject stale writes',()=>use(async(repo,store)=>{
 const {validCatalogColor,validateCommand,validateRow}=await import('../../src/core/v3/contracts.ts');
 const folder={kind:'folder',id:id(15401),workspaceId:w,revision:'1',name:'Folder'},tag={kind:'tag',id:id(15402),workspaceId:w,revision:'1',name:'Tag'};
 const owned={...list,revision:'2',folderId:folder.id},tagged={...task,revision:'2',tagIds:[tag.id]};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[folder,tag,owned,tagged]});
 for(const bad of ['red','#ABCDEF','#abcdef\n','#12345',null,123])assert.equal(validCatalogColor(bad),false);
 assert.throws(()=>validateCommand({type:'section.create',id:id(15403),listId:list.id,name:'Group',color:'#abcdef'}));
 assert.throws(()=>validateRow({...tag,color:null},w));
 const edit={type:'catalog.color',id:folder.id,baseRevision:'1',color:'#4d9a79'};
 store.failNext();await assert.rejects(repo.execute(op(15401),edit,at),/injected/);assert.deepEqual(await repo.find(folder.id),folder);
 const req=await repo.execute(op(15401),edit,at),changed=await repo.find(folder.id);assert.deepEqual(changed,{...folder,revision:'2',color:'#4d9a79'});
 await repo.receiveReceipt(ack(req,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[changed]});
 await assert.rejects(repo.execute(op(15402),edit,at),/revision-conflict/);
 await repo.execute(op(15403),{...edit,baseRevision:'2',color:null},at);assert.deepEqual(await repo.find(folder.id),{...folder,revision:'3'});
 await repo.execute(op(15404),{type:'catalog.color',id:tag.id,baseRevision:'1',color:'#6784da'},at);
 assert.equal((await repo.find(tag.id)).color,'#6784da');assert.deepEqual(await repo.find(list.id),owned);assert.deepEqual(await repo.find(task.id),tagged);
 await repo.execute(op(15405),{type:'tag.create',id:id(15405),name:'New tag',color:'#d45b5b'},at);
 assert.equal((await repo.find(id(15405))).color,'#d45b5b');
 await assert.rejects(repo.execute(op(15406),{type:'catalog.color',id:list.id,baseRevision:'2',color:'#6784da'},at),/invalid catalog/);
}));

test('empty section deletion reserves identity, rejects every referenced lifecycle and survives replay',()=>use(async(repo,store)=>{
 const empty={kind:'section',id:id(15501),workspaceId:w,revision:'1',listId:list.id,name:'Empty'},used={...empty,id:id(15502),name:'Used'};
 const active={...task,revision:'2',sectionId:used.id},completed={...active,id:id(15503),revision:'1',status:'completed',completedAt:at},deleted={...active,id:id(15504),revision:'1',status:'deleted',deletedAt:at};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,empty,used,active,completed,deleted]});
 const cmd={type:'section.delete',id:empty.id,baseRevision:'1'};
 await assert.rejects(repo.execute(op(15501),{...cmd,id:used.id},at),/section-not-empty/);
 await assert.rejects(repo.execute(op(15502),{...cmd,baseRevision:'2'},at),/revision-conflict/);
 assert.throws(()=>validateCommand({type:'transaction.apply',id:empty.id,commands:[cmd,{type:'catalog.rename',id:list.id,baseRevision:'1',name:'Changed'}]}),/unsupported transaction member/);
 store.failNext();await assert.rejects(repo.execute(op(15503),cmd,at),/injected/);assert.deepEqual(await repo.find(empty.id),empty);
 const req=await repo.execute(op(15503),cmd,at),tomb={kind:'section-tombstone',id:empty.id,workspaceId:w,revision:'2'};
 assert.deepEqual(await repo.find(empty.id),tomb);
 store.close();store.reopen();assert.deepEqual(await repo.find(empty.id),tomb);
 await repo.receiveReceipt(ack(req,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[tomb]});
 await assert.rejects(repo.execute(op(15504),{type:'section.create',id:empty.id,listId:list.id,name:'Reused'},at),/identity-reserved/);
 await assert.rejects(repo.execute(op(15505),{type:'task.create',id:id(15505),listId:list.id,title:'Invalid target',notes:'',priority:0,initial:{durationMinutes:30,points:0,startDate:null,sectionId:empty.id}},at),/section-not-found/);
 const bad={kind:'section-tombstone',id:used.id,workspaceId:w,revision:'2'};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[bad]}),/retirement leaves live reference/);
 assert.deepEqual(await repo.find(used.id),used);assert.deepEqual(await repo.find(deleted.id),deleted);
 // Leave only a deleted reference: this must still block deletion.
 await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...active,sectionId:null,revision:'3'},{...completed,sectionId:null,revision:'2'}]});
 await assert.rejects(repo.execute(op(15506),{...cmd,id:used.id},at),/section-not-empty/);
}));

test('pending empty section retirement yields to an incoming confirmed task reference',()=>use(async(repo)=>{
 const section={kind:'section',id:id(15510),workspaceId:w,revision:'1',listId:list.id,name:'Race'};
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[section]});
 const request=await repo.execute(op(15510),{type:'section.delete',id:section.id,baseRevision:'1'},at);
 assert.equal((await repo.find(section.id)).kind,'section-tombstone');
 const remote={...task,id:id(15511),sectionId:section.id,title:'Remote task'};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[remote]});
 assert.deepEqual(await repo.find(section.id),section);assert.deepEqual(await repo.find(remote.id),remote);
 assert.deepEqual(await repo.nextPush(),request);
 await repo.receiveReceipt({...ack(request,'2',null),status:'rejected',reason:'section-not-empty'});
 assert.deepEqual(await repo.find(section.id),section);assert.deepEqual(await repo.find(remote.id),remote);
 assert.equal((await repo.status()).pending[0].receipt.reason,'section-not-empty');
 await repo.discardRejected();assert.equal((await repo.status()).pending.length,0);
}));

test('section migration deletes only the group and moves all lifecycle members atomically with strict membership',()=>use(async(repo,store)=>{
 const section={kind:'section',id:id(15601),workspaceId:w,revision:'1',listId:list.id,name:'Migration'};
 const a={...task,revision:'2',sectionId:section.id,plan:{minutes:30,segments:[],locked:true}};
 const b={...task,id:id(15602),sectionId:section.id,status:'completed',completedAt:at};
 const c={...task,id:id(15603),sectionId:section.id,status:'deleted',deletedAt:at,dependsOn:[a.id]};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,section,a,b,c]});
 const version=await repo.catalogVersion(),preview=await repo.sectionMigration(section.id,version),cmd=preview.command;
 assert.deepEqual(preview.counts,{pending:1,completed:1,deleted:1});assert.equal(cmd.type,'section.migrateDelete');assert.equal(cmd.members.length,3);
 await assert.rejects(repo.execute(op(15601),{...cmd,members:cmd.members.slice(0,2)},at),/section-membership-conflict/);
 await assert.rejects(repo.execute(op(15602),{...cmd,members:cmd.members.map((m,i)=>i===0?{...m,baseRevision:'99'}:m)},at),/section-membership-conflict/);
 store.failNext();await assert.rejects(repo.execute(op(15603),cmd,at),/injected/);assert.deepEqual(await repo.find(section.id),section);assert.deepEqual(await repo.find(c.id),c);
 const request=await repo.execute(op(15603),cmd,at);
 const tomb=await repo.find(section.id),moved=await Promise.all([a,b,c].map(r=>repo.find(r.id)));
 assert.equal(tomb.kind,'section-tombstone');for(const [i,r] of [a,b,c].entries())assert.deepEqual(moved[i],{...r,sectionId:null,revision:String(BigInt(r.revision)+1n),updatedAt:at});
 await assert.rejects(repo.execute(op(15604),{type:'task.edit',id:a.id,baseRevision:moved[0].revision,patch:{title:'No'}},at),/batch participant locked/);
 await repo.receiveReceipt(ack(request,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[tomb,...moved]});
 assert.equal((await repo.status()).pending.length,0);assert.deepEqual(await repo.find(c.id),moved[2]);
 await assert.rejects(repo.sectionMigration(section.id,version),/view-changed/);
}));
test('section migration refuses oversized membership and incoming concurrent members before confirmation',()=>use(async(repo)=>{
 const section={kind:'section',id:id(15610),workspaceId:w,revision:'1',listId:list.id,name:'Race'};
 const first={...task,id:id(15611),sectionId:section.id};
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,task,section,first]});
 const {command}=await repo.sectionMigration(section.id,await repo.catalogVersion());
 const request=await repo.execute(op(15610),command,at);
 const incoming={...first,id:id(15612)};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[incoming]});
 assert.deepEqual(await repo.find(section.id),section);assert.deepEqual(await repo.find(first.id),first);assert.deepEqual(await repo.find(incoming.id),incoming);
 await repo.receiveReceipt({...ack(request,'2',null),status:'conflict',reason:'section-membership-conflict'});await repo.discardRejected();
 const rows=[list,task,section,first,incoming,...Array.from({length:99},(_,i)=>({...first,id:id(15700+i)}))];
 await repo.bootstrap({workspaceId:w,cursor:'3',rows});
 await assert.rejects(repo.sectionMigration(section.id,await repo.catalogVersion()),/100个任务/);
}));

test('organization recovers a retired default section explicitly, without losing trash, task relations or other defaults',()=>use(async(repo,store)=>{
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const {saveCaptureDefaults,readCaptureDefaults,captureTaskCommand}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const prefs=memoryPreferences(),section={kind:'section',id:id(15801),workspaceId:w,revision:'1',listId:list.id,name:'Retire'};
 const tag={kind:'tag',id:id(15802),workspaceId:w,revision:'1',name:'Tag'};
 const removed={...task,id:id(15803),sectionId:section.id,status:'deleted',deletedAt:at,notes:'Keep me',tagIds:[tag.id],dependsOn:[task.id]};
 const defaults={duration:45,priority:3,points:7,date:'tomorrow',reminderTime:'12:30',sectionId:section.id};
 const create=()=>captureTaskCommand(prefs,list.id,'2026-12-05',id(15804),'New',()=>id(15805),Date.parse(at));
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,task,section,tag,removed]});
 saveCaptureDefaults(prefs,list.id,defaults);
 const preview=await repo.sectionMigration(section.id,await repo.catalogVersion());
 assert.deepEqual(preview.counts,{pending:0,completed:0,deleted:1});
 const request=await repo.execute(op(15801),preview.command,at);
 const tomb={kind:'section-tombstone',workspaceId:w,id:section.id,revision:'2'};
 const migrated={...removed,revision:'2',sectionId:null};
 await repo.receiveReceipt(ack(request,'2','2'));
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[tomb,migrated]});
 store.close();store.reopen();
 assert.deepEqual(await repo.listTrash(),[migrated]);
 assert.deepEqual(readCaptureDefaults(prefs)[list.id],defaults);
 const version=await repo.catalogVersion();
 await assert.rejects(repo.execute(op(15802),create(),at),/section-not-found/);
 assert.equal(await repo.catalogVersion(),version);assert.equal(await repo.nextPush(),null);
 for(const n of [15804,15805])assert.equal(await repo.find(id(n)),undefined);
 const opened=readCaptureDefaults(prefs);
 saveCaptureDefaults(prefs,list.id,{...opened[list.id],sectionId:null},opened);
 const command=create();
 assert.equal(command.type,'transaction.apply');
 assert.deepEqual(command.commands[0].initial,{durationMinutes:45,points:7,startDate:'2026-12-06'});
 await repo.execute(op(15803),command,at);
 const fresh=await repo.find(id(15804)),reminder=await repo.find(id(15805));
 assert.equal(fresh.sectionId,null);assert.equal(fresh.priority,3);assert.equal(reminder.taskId,fresh.id);
 assert.equal(reminder.when.timestamp,new Date('2026-12-06T12:30').toISOString());
 await repo.execute(op(15804),{type:'task.restore',id:removed.id,baseRevision:'2'},at);
 store.close();store.reopen();
 assert.deepEqual(await repo.listTrash(),[]);
 assert.deepEqual(await repo.find(removed.id),{...migrated,revision:'3',status:'pending',deletedAt:null});
 assert.deepEqual(await repo.find(section.id),tomb);assert.deepEqual(await repo.find(task.id),task);
 assert.deepEqual(await repo.find(tag.id),tag);assert.deepEqual(await repo.find(fresh.id),fresh);
}));

test('statistics forecast includes old sessions of recent completed tasks and preserves true paused end, excludes break',()=>use(async repo=>{
 const done={...task,revision:'2',status:'completed',completedAt:'2026-12-06T12:00:00.000Z',updatedAt:'2026-12-06T12:00:00.000Z'};
 const first={kind:'focus',id:id(17000),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:'2025-01-01T00:00:00.000Z',endedAt:'2025-01-01T00:30:00.000Z',status:'finished'};
 const paused={...first,id:id(17001),startedAt:'2026-12-04T09:00:00.000Z',endedAt:'2026-12-04T10:00:00.000Z',clock:{pausedAt:null,pausedMs:3000000,changedAt:'2026-12-04T10:00:00.000Z'}};
 const rest={...paused,id:id(17002),targetMinutes:10,cycle:{focusMinutes:25,shortBreakMinutes:10,longBreakMinutes:15,longEvery:4,rounds:2,phase:'break',round:1}};
 const late={...paused,id:id(17003),startedAt:'2026-12-06T11:30:00.000Z',endedAt:'2026-12-06T12:30:00.000Z',clock:{...paused.clock,changedAt:'2026-12-06T12:30:00.000Z'}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,done,first,paused,rest,late]});
 const r=await repo.statisticsWorkspace('2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,(await repo.contentImage()).viewVersion);
 assert.equal(r.data.sessions.length,2);assert.equal(r.data.forecastSessions.length,3);
 assert.deepEqual(r.data.forecastSessions.find(s=>s.id===paused.id),{id:paused.id,taskId:done.id,startedAt:paused.startedAt,endedAt:paused.endedAt,seconds:600,mode:'stopwatch'});
 const {durationSamples}=await import('../../src/core/duration-forecast.js');
 assert.equal(durationSamples(r.data,'2026-12-06')[0].actual,40);
}));

test('focus candidate compact prefilter preserves ordering, hold gates and independent backlog totals',()=>use(async(repo,store)=>{
 const day='2026-12-06',zone='UTC',otherList={...list,id:id(37000),name:'Other'};
 const make=(n,title,patch={})=>({...task,id:id(n),listId:n%2?list.id:otherList.id,title,sortKey:(BigInt(n)*100000000000000n).toString(16).padStart(16,'0'),notes:'large notes '.repeat(200),...patch});
 const date=d=>({kind:'date',date:d});
 const matches=Array.from({length:110},(_,i)=>make(37001+i,i%2?'CAFÉ '+i:'Cafe\u0301 '+i,{start:i%3?null:date(day)}));
 // Stored text must be NFC. Query normalization is independent of storage.
 for(const r of matches)r.title=r.title.normalize('NFC');
 const backlog=Array.from({length:110},(_,i)=>make(37200+i,'Backlog '+i,{start:date('2026-12-05')}));
 const unrelated=Array.from({length:200},(_,i)=>make(37400+i,'Unrelated '+i,{start:i%2?null:date('2026-12-07')}));
 const done=Array.from({length:400},(_,i)=>make(37600+i,'CAFÉ done '+i,{status:'completed',completedAt:at}));
 const held=[make(38000,'CAFÉ waiting',{start:date(day),executionHold:{kind:'waiting',date:'2026-12-05',reason:'Reply'}}),make(38001,'CAFÉ snoozed',{start:date(day),executionHold:{kind:'snoozed',date:'2026-12-07',reason:''}}),make(38002,'CAFÉ expired',{start:date(day),executionHold:{kind:'snoozed',date:day,reason:''}}),make(38003,'CAFÉ future',{start:date('2026-12-07')}),make(38004,'Backlog waiting',{start:date(day),executionHold:{kind:'waiting',date:day,reason:'Reply'}})];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,otherList,task,...matches,...backlog,...unrelated,...done,...held]});
 let reads=0,legacy=false,statsOff=false,browseOff=false,compactScans=0;
 const instrumented=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>{if(legacy&&(k==='view-browse-ready'||k==='view-stat-ready')||statsOff&&k==='view-stat-ready'||browseOff&&k==='view-browse-ready')return Promise.resolve(undefined);if(k.startsWith('view:'))reads++;return t.get(k)},scan:async(prefix,...args)=>{const rows=await t.scan(prefix,...args);if(prefix==='view-stat:task:'||prefix==='view-browse:pending:')compactScans+=rows.length;return rows}}))},scope);
 const query=async(text,version=undefined)=>instrumented.focusQueueModel([task.id],day,zone,text,version??await repo.catalogVersion());
 const v=await repo.catalogVersion(),indexed=await query(' cafe\u0301 ',v),narrow=reads,pendingScans=compactScans;
 browseOff=true;compactScans=0;assert.deepEqual(await query(' cafe\u0301 ',v),indexed);assert.equal(compactScans-pendingScans,402);browseOff=false;
 assert.equal(indexed.matched,112);assert.equal(indexed.choices.length,100);assert.equal(indexed.backlogCount,148);assert.equal(indexed.backlog.length,100);
 assert.ok(!indexed.choices.some(r=>r.id===held[0].id||r.id===held[1].id));
 legacy=true;reads=0;assert.deepEqual(await query(' cafe\u0301 ',v),indexed);const wide=reads;
 assert.ok(narrow<wide/2);console.log('V3_FOCUS_CANDIDATE_READS indexed='+narrow+' fallback='+wide);
 reads=0;const blank=await query('',v),blankWide=reads;
 legacy=false;reads=0;assert.deepEqual(await query('',v),blank);const blankNarrow=reads;
 assert.equal(blankWide-blankNarrow,400);console.log('V3_FOCUS_BLANK_READS indexed='+blankNarrow+' fallback='+blankWide);
 statsOff=true;assert.deepEqual(await query(' cafe\u0301 ',v),indexed);statsOff=false;
 // A held task changing status without modifying the statistics fact must
 // still be reconsidered. Search changes also roll back atomically.
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...held[0],revision:'2',executionHold:{kind:'snoozed',date:day,reason:''}}]});
 const fresh=await query(' café ');assert.equal(fresh.matched,113);assert.equal(fresh.backlogCount,149);
 await assert.rejects(query('café',v),/view-changed/);
 const target=unrelated[0],req=await repo.execute(op(37000),{type:'task.edit',id:target.id,baseRevision:'1',patch:{title:'CAFÉ new'}},at);
 assert.equal((await query('café')).matched,114);
 await repo.receiveReceipt({...ack(req,'2','2'),status:'conflict',entityRevision:null,reason:'revision-conflict'});await repo.discardRejected();
 assert.equal((await query('café')).matched,113);
 const controller=new AbortController();controller.abort();await assert.rejects(instrumented.focusQueueModel([],day,zone,'café',await repo.catalogVersion(),controller.signal),/abort/i);
 // A write between compact pages must invalidate the whole accumulated result.
 let touched=false;
 const changing=createV3Repository({transact:async(s,m,fn)=>{
  let scanned=false;const result=await store.transact(s,m,t=>fn({...t,scan:(prefix,...args)=>{if(prefix==='view-browse:pending:')scanned=true;return t.scan(prefix,...args)}}));
  if(m==='readonly'&&scanned&&!touched){touched=true;await repo.execute(op(37001),{type:'task.edit',id:unrelated[1].id,baseRevision:'1',patch:{title:'Changed during query'}},at)}
  return result;
 }},scope);
 await assert.rejects(changing.focusQueueModel([task.id],day,zone,'café',await repo.catalogVersion()),/view-changed/);assert.equal(touched,true);
 const scoped=canonical([w,d,'1']),victim=unrelated[2],statKey='view-stat:task:'+victim.listId+':'+victim.sortKey+':'+victim.id;
 const original=await store.transact(scoped,'readonly',t=>t.get(statKey));
 await store.transact(scoped,'readwrite',t=>t.remove(statKey));
 await assert.rejects(query('café'),/missing focus candidate fact/);
 await store.transact(scoped,'readwrite',t=>t.put(statKey,original));
 assert.equal((await query('café')).matched,113);

}));

test('V3 manual focus queue uses full effective history, dependency gates and atomic cross-task switch',()=>use(async(repo,store)=>{
 const {readQueue,saveQueue,moveQueue,queueEligible,queueStartCommand}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,day='2026-12-06',stamp='2026-12-06T12:00:00.000Z';
 const other={...task,id:id(18000),title:'Second',durationMinutes:12,start:{kind:'date',date:'2026-12-05'}};
 const blocked={...task,id:id(18001),title:'Blocked',dependsOn:[task.id]};
 const old={kind:'focus',id:id(18002),workspaceId:w,revision:'1',taskId:other.id,ownerDeviceId:d,startedAt:'2024-01-01T00:00:00.000Z',endedAt:'2024-01-01T00:10:00.000Z',status:'finished',clock:{pausedAt:null,pausedMs:300000,changedAt:'2024-01-01T00:10:00.000Z'}};
 const rest={...old,id:id(18003),targetMinutes:5,cycle:{focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longEvery:4,rounds:2,phase:'break',round:1}};
 const running={kind:'focus',id:id(18004),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:'2026-12-06T11:58:00.000Z',endedAt:null,status:'running',targetMinutes:25};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,other,blocked,old,rest,running]});
 const storage=memoryPreferences(),q=saveQueue(storage,{date:day,items:[{id:other.id,skipped:false},{id:blocked.id,skipped:false}]});
 assert.deepEqual(readQueue(storage,day),q);assert.deepEqual(moveQueue(q,blocked.id,-1).items.map(i=>i.id),[blocked.id,other.id]);assert.equal(readQueue(memoryPreferences(),day).items.length,0);
 const version=(await repo.contentImage()).viewVersion,model=await repo.focusQueueModel(q.items.map(i=>i.id),day,zone,'Task',version);
 assert.equal(model.switchReady,true);assert.equal(model.matched,1);assert.equal(model.choices[0].id,task.id);assert.equal(model.rows[0].actual,300);assert.equal(model.rows[0].budget,720);assert.equal(model.rows[1].blocked,true);
 const row={...model.rows[0],skipped:false};assert.equal(queueEligible(row),true);assert.equal(queueEligible({...model.rows[1],skipped:false}),false);
 assert.throws(()=>queueStartCommand(row,running,id(999),25,id(18005),stamp),/接管/);
 assert.throws(()=>queueStartCommand(row,{...running,cycle:{focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longEvery:4,rounds:2,phase:'focus',round:1}},d,25,id(18005),stamp),/不可原子切换/);
 const cmd=queueStartCommand(row,running,d,25,id(18005),stamp);assert.equal(cmd.type,'transaction.apply');assert.equal(cmd.commands[1].targetMinutes,7);
 store.failNext();await assert.rejects(repo.execute(op(18000),cmd,stamp,'application',version),/injected/);
 assert.equal((await repo.find(running.id)).status,'running');assert.equal(await repo.find(id(18005)),undefined);
 await repo.execute(op(18000),cmd,stamp,'application',version);
 assert.equal((await repo.find(running.id)).endedAt,stamp);assert.equal((await repo.find(id(18005))).taskId,other.id);
 assert.equal((await repo.modulePage('focus',day)).running.id,id(18005));assert.equal((await repo.find(task.id)).status,'pending');
 await assert.rejects(repo.focusQueueModel([other.id],day,zone,'',version),/view-changed/);
 store.close();store.reopen();assert.equal((await repo.modulePage('focus',day)).running.id,id(18005));
 const after=(await repo.contentImage()).viewVersion;const waiting=await repo.focusQueueModel([task.id],day,zone,'',after);assert.equal(waiting.rows[0].actual,120);assert.equal(waiting.switchReady,false);
}));

test('habit lifecycle preserves prior days and existing checkins, fences new writes, permits explicit corrections',()=>use(async(repo,store)=>{
 const {habitStatus,habitCanRecord}=await import('../../src/core/v3/contracts.ts'),h=id(18100),record=id(18101);
 await repo.execute(op(18100),{type:'habit.create',id:h,name:'Read',mode:'quantity',target:20,unit:'分钟'},at);
 await repo.execute(op(18101),{type:'habit.checkin',id:record,habitId:h,habitRevision:'1',day:'2026-12-04',amount:10},at);
 const pause={type:'habit.lifecycle',id:h,baseRevision:'1',day:'2026-12-05',status:'paused'};
 store.failNext();await assert.rejects(repo.execute(op(18102),pause,at),/injected/);assert.equal((await repo.find(h)).lifecycle,undefined);
 await repo.execute(op(18102),pause,at);
 const paused=await repo.find(h);assert.equal(habitStatus(paused),'paused');assert.equal(habitStatus(paused,'2026-12-04'),'active');assert.equal(habitCanRecord(paused,'2026-12-04'),false);
 await assert.rejects(repo.execute(op(18103),{type:'habit.checkin',id:id(18103),habitId:h,day:'2026-12-05',amount:1},at),/habit-not-active/);
 await assert.rejects(repo.execute(op(18103),{type:'habit.increment',id:record,baseRevision:'1',delta:1},at),/habit-not-active-quantity/);
 await repo.execute(op(18103),{type:'habit.correct',id:record,baseRevision:'1',amount:12},at);
 assert.equal((await repo.find(record)).targetAtRecord,20);
 await assert.rejects(repo.execute(op(18104),{type:'habit.lifecycle',id:h,baseRevision:'2',day:'2026-12-04',status:'active'},at),/habit-lifecycle-date-conflict/);
 await repo.execute(op(18104),{type:'habit.lifecycle',id:h,baseRevision:'2',day:'2026-12-06',status:'active'},at);
 const resumed=await repo.find(h);assert.equal(habitStatus(resumed),'active');assert.equal(habitStatus(resumed,'2026-12-05'),'paused');
 await assert.rejects(repo.execute(op(18105),{type:'habit.checkin',id:id(18105),habitId:h,day:'2026-12-05',amount:1},at),/habit-not-active/);
 await repo.execute(op(18105),{type:'habit.checkin',id:id(18105),habitId:h,habitRevision:'3',day:'2026-12-06',amount:2},at);
 await assert.rejects(repo.execute(op(18106),{type:'habit.edit',id:h,baseRevision:'3',name:'Read',target:20,archived:true},at),/habit-lifecycle-required/);
 await repo.execute(op(18106),{type:'habit.lifecycle',id:h,baseRevision:'3',day:'2026-12-06',status:'archived'},at);
 const archived=await repo.find(h);assert.equal(archived.archived,true);assert.deepEqual(archived.lifecycle.changes,[{from:'2026-12-05',status:'paused'},{from:'2026-12-06',status:'archived'}]);
 assert.equal((await repo.find(id(18105))).amount,2);assert.equal((await repo.find(record)).amount,12);
 assert.throws(()=>validateRow({...archived,archived:false},w),/invalid habit row/);
 store.close();store.reopen();assert.deepEqual(await repo.find(h),archived);
}));
test('confirmed lifecycle histories cannot rewrite settled dates or disappear during bootstrap',()=>use(async repo=>{
 const h={kind:'habit',id:id(18110),workspaceId:w,revision:'1',name:'Read',mode:'binary',target:1,unit:'',archived:false,lifecycle:{initial:'active',changes:[{from:'2026-12-03',status:'paused'},{from:'2026-12-04',status:'active'}]}};
 await repo.bootstrap({...initial,cursor:'1',rows:[...initial.rows,h]});
 const altered={...h,revision:'2',lifecycle:{...h.lifecycle,changes:[{from:'2026-12-03',status:'archived'},h.lifecycle.changes[1]]}};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[altered]}),/immutable habit lifecycle/);
 const {lifecycle,...old}=h;await assert.rejects(repo.bootstrap({...initial,cursor:'2',rows:[...initial.rows,{...old,revision:'2'}]}),/immutable habit lifecycle/);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...h,revision:'2',lifecycle:{...h.lifecycle,changes:[h.lifecycle.changes[0],{from:'2026-12-04',status:'paused'}]}}]});
 assert.equal((await repo.find(h.id)).lifecycle.changes[1].status,'paused');
}));

test('habit rhythm and planning keep independent effective dates, reject stale revisions and share real checkins',()=>use(async repo=>{
 const {habitRhythmAt,habitRest,habitPlanAt}=await import('../../src/core/v3/contracts.ts'),h=id(18200),record=id(18201);
 await repo.execute(op(18200),{type:'habit.create',id:h,name:'Practice',mode:'quantity',target:20,unit:'分钟'},at);
 await repo.execute(op(18201),{type:'habit.rhythm',id:h,baseRevision:'1',day:'2026-12-04',days:[5,1,3],goal:2},at);
 assert.deepEqual((await repo.find(h)).rhythm,[{from:'2026-12-04',days:[1,3,5],goal:2}]);
 await repo.execute(op(18202),{type:'habit.rhythm',id:h,baseRevision:'2',day:'2026-12-05',days:[2,4],goal:2},at);
 const row=await repo.find(h);assert.equal(habitRhythmAt(row,'2026-12-03'),null);assert.equal(habitRest(row,'2026-12-05'),true);assert.equal(habitRhythmAt(row,'2026-12-07').from,'2026-12-07');
 await repo.execute(op(18203),{type:'habit.plan',id:h,baseRevision:'3',day:'2026-12-05',days:[0,6],enabled:true},at);
 assert.equal(habitPlanAt(await repo.find(h),'2026-12-04'),null);
 let v=(await repo.contentImage()).viewVersion;
 assert.equal((await repo.plannedHabits('2026-12-05',v)).rows[0].habit.id,h);
 await repo.execute(op(18204),{type:'habit.checkin',id:record,habitId:h,day:'2026-12-05',habitRevision:'4',amount:10},at);
 await assert.rejects(repo.plannedHabits('2026-12-05',v),/view-changed/);
 v=(await repo.contentImage()).viewVersion;
 assert.equal((await repo.plannedHabits('2026-12-05',v)).rows[0].checkin.amount,10);
 await assert.rejects(repo.execute(op(18205),{type:'habit.plan',id:h,baseRevision:'3',day:'2026-12-06',days:[0],enabled:false},at),/revision-conflict/);
 await repo.execute(op(18205),{type:'habit.lifecycle',id:h,baseRevision:'4',day:'2026-12-06',status:'paused'},at);
 assert.equal((await repo.plannedHabits('2026-12-06',(await repo.contentImage()).viewVersion)).rows.length,0);
 assert.equal((await repo.find(record)).amount,10);
}));

test('habit reminder is daily, respects lifecycle rhythm and saved target, retries failure and survives restart',async()=>{
 const {dueHabitReminder}=await import('../../src/core/v3/reminder-delivery.ts');
 const {localDate}=await import('../../src/core/wall-time.ts');
 const now=Date.now(),day=localDate(new Date(now)),h={kind:'habit',id:id(18300),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false,reminderTime:'00:00'};
 const identity=canonical([h.id,'habit',day]),store=sqliteFixture();
 const transport={async bootstrap(){return {...initial,rows:[list,task,h]}}};
 let app;
 try{
  assert.equal(dueHabitReminder(h,null,now).identity,identity);
  assert.equal(dueHabitReminder({...h,archived:true},null,now),null);
  assert.equal(dueHabitReminder({...h,rhythm:[{from:day,days:[(new Date(now).getDay()+1)%7],goal:1}]},null,now),null);
  const record={kind:'checkin',id:id(18301),workspaceId:w,revision:'1',habitId:h.id,day,amount:10,targetAtRecord:10,targetRevision:'1'};
  assert.equal(dueHabitReminder(h,record,now),null);
  app=await openV3Application(store,scope,transport);
  assert.equal((await app.habitReminderPage(now)).rows[0].identity,identity);
  await assert.rejects(app.deliverHabitReminder(h.id,identity,async()=>{throw Error('injected habit reminder failure')}),/injected/);
  let sends=0,release,started;const entered=new Promise(resolve=>started=resolve);
  const first=app.deliverHabitReminder(h.id,identity,async()=>{sends++;started();await new Promise(resolve=>release=resolve)});
  await entered;assert.equal(await app.deliverHabitReminder(h.id,identity,async()=>{sends++}),false);release();assert.equal(await first,true);
  assert.equal((await app.habitReminderPage(now)).rows.length,0);
  await app.execute({type:'habit.reminder',id:h.id,baseRevision:'1',time:'00:01'});
  await app.dispose();store.close();store.reopen();app=await openV3Application(store,scope,transport);
  assert.equal(await app.deliverHabitReminder(h.id,identity,async()=>{sends++}),false);assert.equal(sends,1);
  assert.deepEqual((await app.notificationHistory()).map(r=>[r.kind,r.identity]),[['habit',identity]]);
  await app.execute({type:'habit.reminder',id:h.id,baseRevision:'2',time:null});
  assert.equal((await app.find(h.id)).reminderTime,undefined);
 }finally{await app?.dispose();store.destroy()}
});
test('cycle statistics count scheduled days and completed full weeks without backfilling or counting rest days',()=>use(async repo=>{
 const h={kind:'habit',id:id(18310),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:30,unit:'分钟',archived:false,rhythm:[{from:'2026-11-23',days:[1,3,5],goal:2},{from:'2026-11-30',days:[1,3,5],goal:3}]};
 const days=['2026-11-23','2026-11-25','2026-11-27','2026-11-30','2026-12-02','2026-12-04','2026-12-05','2026-12-06'];
 const records=days.map((day,i)=>({kind:'checkin',id:id(18320+i),workspaceId:w,revision:'1',habitId:h.id,day,amount:10,targetAtRecord:10,targetRevision:'1'}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,...records]});
 const version=(await repo.contentImage()).viewVersion;
 assert.deepEqual((await repo.habitStatistics(h.id,'2026-12-06',version)).stats,{streak:6,weeks:2,weekCompleted:3,goal:3,fullWeek:true});
 assert.equal((await repo.habitStatistics(h.id,'2026-11-22',version)).stats,null);
 await repo.execute(op(18300),{type:'habit.correct',id:records[5].id,baseRevision:'1',amount:0},at);
 await assert.rejects(repo.habitStatistics(h.id,'2026-12-06',version),/view-changed/);
 const next=(await repo.habitStatistics(h.id,'2026-12-06',(await repo.contentImage()).viewVersion)).stats;
 assert.equal(next.streak,0);assert.equal(next.weekCompleted,2);assert.equal(next.weeks,1);
}));

test('habit cycle facts respect paused weeks, frozen and legacy targets, and historical cutoff',()=>use(async repo=>{
 const h={kind:'habit',id:id(18360),workspaceId:w,revision:'1',name:'Cycle',mode:'quantity',target:20,unit:'分钟',archived:false,rhythm:[{from:'2026-11-23',days:[1,3,5],goal:2}],lifecycle:{initial:'active',changes:[{from:'2026-11-30',status:'paused'},{from:'2026-12-07',status:'active'}]},targetVersions:[{from:'2026-12-07',target:40}]};
 const entries=[['2026-11-22',20],['2026-11-23',20],['2026-11-25',20],['2026-11-30',40],['2026-12-07',10,10],['2026-12-08',40],['2026-12-09',20],['2026-12-11',40,40]];
 const records=entries.map(([day,amount,target],i)=>({kind:'checkin',id:id(18361+i),workspaceId:w,revision:'1',habitId:h.id,day,amount,...(target===undefined?{}:{targetAtRecord:target,targetRevision:'1'})}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,...records]});
 const version=(await repo.contentImage()).viewVersion;
 assert.equal((await repo.habitStatistics(h.id,'2026-11-22',version)).stats,null);
 assert.deepEqual((await repo.habitStatistics(h.id,'2026-12-08',version)).stats,{streak:1,weeks:1,weekCompleted:1,goal:2,fullWeek:true});
 assert.deepEqual((await repo.habitStatistics(h.id,'2026-12-09',version)).stats,{streak:2,weeks:2,weekCompleted:2,goal:2,fullWeek:true});
 assert.deepEqual((await repo.habitStatistics(h.id,'2026-12-11',version)).stats,{streak:3,weeks:2,weekCompleted:3,goal:2,fullWeek:true});
}));

test('habit reminder scanner does not starve later candidates after a failed delivery',async()=>{
 const {startV3HabitReminders}=await import('../../src/services/v3/reminder-service.ts');
 const candidates=[{habit:{id:id(18340)},identity:'first'},{habit:{id:id(18341)},identity:'second'}],delivered=[],errors=[];
 let done;const completed=new Promise(resolve=>done=resolve);
 const service=startV3HabitReminders({async habitReminderPage(){return {rows:candidates,next:null}},async deliverHabitReminder(id,identity,send){await send(candidates.find(c=>c.habit.id===id));return true}},async c=>{
  if(c.identity==='first')throw Error('first reminder failed');delivered.push(c.identity);done();
 },e=>errors.push(e),60000);
 try{await completed;assert.deepEqual(delivered,['second']);assert.equal(errors.length,1);assert.match(errors[0],/first reminder failed/)}finally{await service.close()}
});

test('focus and minute habit credit finish atomically, preserve target and reject stale or duplicate records',()=>use(async(repo,store)=>{
 const habit={kind:'habit',id:id(18400),workspaceId:w,revision:'1',name:'Reading',mode:'quantity',target:20,unit:'分钟',archived:false};
 const timer={kind:'focus',id:id(18401),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:'2026-12-05T10:00:00.000Z',endedAt:null,status:'running',clock:{pausedAt:null,pausedMs:120000,changedAt:'2026-12-05T10:04:00.000Z'}};
 const day='2026-12-05',finish='2026-12-05T10:07:30.000Z',record=id(18402);
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,habit,timer]});
 const version=(await repo.contentImage()).viewVersion,model=await repo.focusHabitOptions(timer.id,day,version,'Reading');
 assert.equal(model.fence,true);assert.equal(model.rows[0].checkin,null);assert.equal(model.rows[0].ready,true);
 const cmd={type:'focus.finishHabit',id:timer.id,baseRevision:'1',endedAt:finish,habitId:habit.id,habitRevision:'1',day,checkinId:record,checkinRevision:null};
 store.failNext();await assert.rejects(repo.execute(op(18400),cmd,finish,'application',version),/injected/);
 assert.equal((await repo.find(timer.id)).status,'running');assert.equal(await repo.find(record),undefined);
 await repo.execute(op(18400),cmd,finish,'application',version);
 const saved=await repo.find(timer.id),c=await repo.find(record);
 assert.deepEqual(saved.habitCredit,{habitId:habit.id,checkinId:record,day,minutes:5});assert.equal(c.amount,5);assert.equal(c.targetAtRecord,20);assert.equal(c.targetRevision,'1');
 assert.equal((await repo.find(task.id)).status,'pending');assert.equal((await repo.syncState()).pendingCount,1);
 await assert.rejects(repo.execute(op(18401),cmd,finish),/batch participant locked/);
 store.close();store.reopen();assert.equal((await repo.find(record)).amount,5);
}));
test('focus credit verifies existing checkin revision and rejects forged incremental commit',()=>use(async repo=>{
 const h={kind:'habit',id:id(18410),workspaceId:w,revision:'2',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 const t={kind:'focus',id:id(18411),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:'2026-12-05T10:00:00.000Z',endedAt:null,status:'running'};
 const c={kind:'checkin',id:id(18412),workspaceId:w,revision:'2',habitId:h.id,day:'2026-12-05',amount:8,targetAtRecord:10,targetRevision:'1'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,t,c]});
 const cmd={type:'focus.finishHabit',id:t.id,baseRevision:'1',endedAt:'2026-12-05T10:03:30.000Z',habitId:h.id,habitRevision:'2',day:c.day,checkinId:c.id,checkinRevision:'2'};
 await assert.rejects(repo.execute(op(18410),{...cmd,checkinRevision:'1'},at),/habit-checkin-conflict/);
 await assert.rejects(repo.execute(op(18410),{...cmd,habitRevision:'1'},at),/habit-revision-conflict/);
 const next={...t,revision:'2',status:'finished',endedAt:cmd.endedAt,habitCredit:{habitId:h.id,checkinId:c.id,day:c.day,minutes:3}};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[next]}),/invalid atomic focus credit/);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[next,{...c,revision:'3',amount:99}]}),/invalid atomic focus credit/);
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[next,{...c,revision:'3',amount:11}]});
 assert.equal((await repo.find(c.id)).targetAtRecord,10);assert.equal((await repo.find(c.id)).amount,11);
 await repo.execute(op(18410),{type:'habit.correct',id:c.id,baseRevision:'3',amount:4},at);
 assert.equal((await repo.find(t.id)).habitCredit.minutes,3);
}));

test('dated habit targets apply tomorrow, preserve recorded targets, and govern new late checkins and focus credits',()=>use(async repo=>{
 const {habitTargetAt,habitRecordTarget}=await import('../../src/core/v3/contracts.ts');
 const h={kind:'habit',id:id(18600),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 const existing={kind:'checkin',id:id(18601),workspaceId:w,revision:'1',habitId:h.id,day:'2026-12-05',amount:20,targetAtRecord:20,targetRevision:'1'};
 const legacy={kind:'checkin',id:id(18602),workspaceId:w,revision:'1',habitId:h.id,day:'2026-12-03',amount:20};
 const timer={kind:'focus',id:id(18603),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:'2026-12-07T10:00:00.000Z',endedAt:null,status:'running'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,existing,legacy,timer]});
 await repo.execute(op(18600),{type:'habit.target',id:h.id,baseRevision:'1',day:'2026-12-05',target:30},at);
 await repo.execute(op(18601),{type:'habit.target',id:h.id,baseRevision:'2',day:'2026-12-05',target:40},at);
 const updated=await repo.find(h.id);
 assert.deepEqual(updated.targetVersions,[{from:'2026-12-06',target:40}]);
 assert.equal(habitTargetAt(updated,'2026-12-05'),20);assert.equal(habitTargetAt(updated,'2026-12-06'),40);
 assert.equal(habitRecordTarget(updated,existing.day,existing),20);assert.equal(habitRecordTarget(updated,legacy.day,legacy),20);
 await assert.rejects(repo.execute(op(18602),{type:'habit.edit',id:h.id,baseRevision:'3',name:'Read',target:50,archived:false},at),/habit-target-version-required/);
 await assert.rejects(repo.execute(op(18602),{type:'habit.target',id:h.id,baseRevision:'3',day:'2026-12-04',target:50},at),/habit-target-date-conflict/);
 await assert.rejects(repo.execute(op(18602),{type:'habit.checkin',id:id(18604),habitId:h.id,day:'2026-12-06',amount:20},at),/habit-revision-required/);
 await repo.execute(op(18602),{type:'habit.checkin',id:id(18604),habitId:h.id,habitRevision:'3',day:'2026-12-04',amount:20},at);
 await repo.execute(op(18603),{type:'habit.checkin',id:id(18605),habitId:h.id,habitRevision:'3',day:'2026-12-06',amount:20},at);
 assert.equal((await repo.find(id(18604))).targetAtRecord,20);assert.equal((await repo.find(id(18605))).targetAtRecord,40);
 // Confirm all habit changes in a separate fixture before multi-entity credit.
}));
test('focus credits use the scheduled target for the credited day',()=>use(async repo=>{
 const h={kind:'habit',id:id(18610),workspaceId:w,revision:'2',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false,targetVersions:[{from:'2026-12-06',target:40}]};
 const t={kind:'focus',id:id(18611),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:'2026-12-07T10:00:00.000Z',endedAt:null,status:'running'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,t]});
 await repo.execute(op(18610),{type:'focus.finishHabit',id:t.id,baseRevision:'1',endedAt:'2026-12-07T10:05:00.000Z',habitId:h.id,habitRevision:'2',day:'2026-12-07',checkinId:id(18612),checkinRevision:null},at);
 assert.equal((await repo.find(id(18612))).targetAtRecord,40);
}));

test('dated target bootstrap accepts a skipped legacy edit but freezes established baseline and history',()=>use(async repo=>{
 const h={kind:'habit',id:id(18620),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h]});
 const versioned={...h,revision:'3',target:25,targetVersions:[{from:'2026-12-06',target:40}]};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...versioned,revision:'2'}]}),/immutable habit target baseline/);
 await repo.bootstrap({...initial,cursor:'3',rows:[list,task,versioned]});
 assert.equal((await repo.find(h.id)).target,25);
 await assert.rejects(repo.bootstrap({...initial,cursor:'4',rows:[list,task,{...versioned,revision:'4',target:26}]}),/immutable habit target baseline/);
 const {targetVersions,...legacy}=versioned;
 await assert.rejects(repo.bootstrap({...initial,cursor:'4',rows:[list,task,{...legacy,revision:'4'}]}),/immutable habit target baseline/);
}));

test('quantity journal preserves a legacy baseline, manual edit and removal, correction and immutable history',()=>use(async(repo,store)=>{
 const h={kind:'habit',id:id(18700),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 const c={kind:'checkin',id:id(18701),workspaceId:w,revision:'3',habitId:h.id,day:'2026-12-05',amount:10,targetAtRecord:20,targetRevision:'1'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,c]});
 const increment={type:'habit.increment',id:c.id,baseRevision:'3',delta:5};
 store.failNext();await assert.rejects(repo.execute(op(18700),increment,at),/injected/);assert.deepEqual(await repo.find(c.id),c);
 await repo.execute(op(18700),increment,at);
 assert.deepEqual((await repo.find(c.id)).journal,{base:10,entries:[{revision:'4',kind:'manual',delta:5}]});
 await repo.execute(op(18701),{type:'habit.logAdjust',id:c.id,baseRevision:'4',entryRevision:'4',amount:8},at);
 assert.equal((await repo.find(c.id)).amount,18);
 await repo.execute(op(18702),{type:'habit.logAdjust',id:c.id,baseRevision:'5',entryRevision:'4',amount:0},at);
 assert.equal((await repo.find(c.id)).amount,10);
 await assert.rejects(repo.execute(op(18703),{type:'habit.logAdjust',id:c.id,baseRevision:'6',entryRevision:'4',amount:7},at),/habit-log-not-editable/);
 await repo.execute(op(18703),{type:'habit.correct',id:c.id,baseRevision:'6',amount:7},at);
 const saved=await repo.find(c.id);assert.equal(saved.amount,7);assert.equal(saved.targetAtRecord,20);
 assert.deepEqual(saved.journal.entries.map(e=>e.delta),[5,3,-8,-3]);
 assert.throws(()=>validateRow({...saved,amount:8},w),/invalid habit journal/);
 store.close();store.reopen();assert.deepEqual(await repo.find(c.id),saved);
}));

test('habit entry preflight mirrors quantity bounds and immutable credit limits',()=>use(async repo=>{
 const {habitEntryBounds,habitJournalFull,habitCreditIssue}=await import('../../src/features/tasks/v3/habit-entry-ui.ts');
 const h={kind:'habit',id:id(18730),workspaceId:w,revision:'1',name:'Ledger',mode:'quantity',target:20,unit:'分钟',archived:false};
 const c={kind:'checkin',id:id(18731),workspaceId:w,revision:'2',habitId:h.id,day:'2026-12-05',amount:2,journal:{base:0,entries:[{revision:'1',kind:'manual',delta:5},{revision:'2',kind:'correction',delta:-3}]}};
 const max={...c,id:id(18732),day:'2026-12-06',revision:'1',amount:1000000000,journal:{base:0,entries:[{revision:'1',kind:'manual',delta:1000000000}]}};
 const full={...c,id:id(18733),day:'2026-12-07',revision:'256',amount:256,journal:{base:0,entries:Array.from({length:256},(_,i)=>({revision:String(i+1),kind:'manual',delta:1}))}};
 const timer={kind:'focus',id:id(18734),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:'2026-12-07T10:00:00.000Z',endedAt:null,status:'running'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,c,max,full,timer]});
 assert.deepEqual(habitEntryBounds(c,'1'),{min:3,max:1000000000,previous:5});
 assert.deepEqual(habitEntryBounds(max,'1'),{min:0,max:1000000000,previous:1000000000});
 assert.equal(habitEntryBounds(full,'1'),null);assert.equal(habitJournalFull(full),true);
 assert.match(habitCreditIssue(full,1),/流水已达上限/);assert.match(habitCreditIssue(max,1),/数量将超过上限/);
 assert.equal(habitCreditIssue({...max,amount:999999999},1),'');assert.match(habitCreditIssue({...max,amount:999999999},2),/数量将超过上限/);
 assert.match(habitCreditIssue(null,0),/有效专注/);assert.equal(habitCreditIssue(null,1440),'');assert.match(habitCreditIssue(null,1441),/有效专注/);
 await assert.rejects(repo.execute(op(18730),{type:'habit.logAdjust',id:c.id,baseRevision:'2',entryRevision:'1',amount:2},at),/habit-quantity-underflow/);
 await repo.execute(op(18730),{type:'habit.logAdjust',id:c.id,baseRevision:'2',entryRevision:'1',amount:3},at);
 assert.equal((await repo.find(c.id)).amount,0);
 const finish={type:'focus.finishHabit',id:timer.id,baseRevision:'1',endedAt:'2026-12-07T10:01:00.000Z',habitId:h.id,habitRevision:'1',day:full.day,checkinId:full.id,checkinRevision:'256'};
 await assert.rejects(repo.execute(op(18731),finish,at),/habit-journal-limit/);
 assert.equal((await repo.find(timer.id)).status,'running');assert.deepEqual(await repo.find(full.id),full);
 await repo.execute(op(18731),{type:'focus.finish',id:timer.id,baseRevision:'1',endedAt:finish.endedAt},at);
 assert.equal((await repo.find(timer.id)).habitCredit,undefined);assert.deepEqual(await repo.find(full.id),full);
}));

test('habit journal rejects forged sources, history rewrite, negative totals and excessive daily entries',()=>use(async repo=>{
 const h={kind:'habit',id:id(18710),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 const c={kind:'checkin',id:id(18711),workspaceId:w,revision:'2',habitId:h.id,day:'2026-12-05',amount:2,journal:{base:0,entries:[{revision:'1',kind:'manual',delta:5},{revision:'2',kind:'correction',delta:-3}]}};
 const bad={...c,journal:{base:0,entries:[{revision:'1',kind:'focus',delta:5,source:id(18712)},{revision:'2',kind:'correction',delta:-3}]}};
 await assert.rejects(repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,bad]}),/invalid-habit-journal-focus-reference/);
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,c]});
 await assert.rejects(repo.execute(op(18710),{type:'habit.logAdjust',id:c.id,baseRevision:'2',entryRevision:'1',amount:0},at),/habit-quantity-underflow/);
 const forged={...c,revision:'3',amount:3,journal:{base:0,entries:[{revision:'1',kind:'manual',delta:4},{revision:'2',kind:'correction',delta:-2},{revision:'3',kind:'manual',delta:1}]}};
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[forged]}),/immutable habit journal/);
 const large={...c,revision:'256',amount:256,journal:{base:0,entries:Array.from({length:256},(_,i)=>({revision:String(i+1),kind:'manual',delta:1}))}};
 await repo.bootstrap({...initial,cursor:'2',rows:[list,task,h,c,{...large,id:id(18713),day:'2026-12-06'}]});
 await assert.rejects(repo.execute(op(18711),{type:'habit.increment',id:id(18713),baseRevision:'256',delta:1},at),/habit-journal-limit/);
 assert.equal((await repo.find(id(18713))).amount,256);
}));

test('automatic focus queue preserves snapshot across stages and stops on changed task revision',()=>use(async(repo,store)=>{
 const {queueSessionCommand}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const other={...task,id:id(18800),title:'Second',durationMinutes:12};
 const third={...task,id:id(18801),title:'Third',durationMinutes:10};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,other,third]});
 const version=(await repo.contentImage()).viewVersion;
 const model=await repo.focusQueueModel([task.id,other.id,third.id],'2026-12-05','UTC','',version);
 const items=model.rows.map(r=>({...r,skipped:false}));
 const cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:4};
 const start=queueSessionCommand(items,cfg,id(18802),at);
 assert.equal(start.cycle.rounds,3);assert.equal(start.queuePlan.members.length,3);
 await assert.rejects(repo.execute(op(18800),{...start,queuePlan:{...start.queuePlan,members:[start.queuePlan.members[0],{...start.queuePlan.members[1],revision:'2'},start.queuePlan.members[2]]}},at),/focus-queue-task-conflict/);
 const time=s=>new Date(Date.parse(at)+s*1000).toISOString();
 const confirm=async(req,changes)=>{const from=(await repo.status()).cursor,to=String(Number(from)+1);await repo.receiveReceipt(ack(req,to,changes[0].revision));await repo.receiveCommit({workspaceId:w,from,to,changes})};
 let req=await repo.execute(op(18800),start,at);await confirm(req,[await repo.find(id(18802))]);
 const advance=async(from,to,seconds)=>{
  const c=await repo.focusCycleCandidate(Date.parse(time(seconds)),id(to));assert.ok(c);assert.equal(c.command.nextId,id(to));
  req=await repo.execute(op(to),c.command,time(seconds));
  const old=await repo.find(id(from)),next=await repo.find(id(to));assert.equal(old.status,'finished');assert.deepEqual(next.queuePlan,start.queuePlan);
  await confirm(req,[old,next]);return next;
 };
 assert.equal((await advance(18802,18803,60)).taskId,task.id);
 assert.equal((await advance(18803,18804,120)).taskId,other.id);
 assert.equal((await advance(18804,18805,180)).cycle.phase,'break');
 const change=await repo.execute(op(18806),{type:'task.edit',id:third.id,baseRevision:'1',patch:{title:'Changed'}},time(180));
 await confirm(change,[await repo.find(third.id)]);
 const stop=await repo.focusCycleCandidate(Date.parse(time(300)),id(18807));assert.equal(stop.command.nextId,null);
 req=await repo.execute(op(18807),stop.command,time(300));await confirm(req,[await repo.find(id(18805))]);
 assert.equal(await repo.focusClockState(),null);assert.equal(await repo.find(id(18807)),undefined);assert.equal((await repo.find(other.id)).status,'pending');
 store.close();store.reopen();assert.deepEqual((await repo.find(id(18804))).queuePlan,start.queuePlan);
 const content=await repo.contentImage();
 const invalid=content.rows.map(r=>r.id===id(18804)?{...r,queuePlan:{...r.queuePlan,members:r.queuePlan.members.map((m,i)=>i===2?{...m,revision:'3'}:m)}}:r);
 await assert.rejects(repo.bootstrap({workspaceId:w,cursor:String(Number((await repo.status()).cursor)+1),rows:invalid}),/invalid-focus-queue-root/);

}));

test('automatic queue rechecks a dependency reopened on another device before starting its task',()=>use(async repo=>{
 const dep={...task,id:id(18820),title:'Prerequisite',status:'completed',completedAt:at};
 const next={...task,id:id(18821),title:'Next',dependsOn:[dep.id]};
 const queuePlan={sessionId:id(18822),members:[{taskId:task.id,revision:'1'},{taskId:next.id,revision:'1'}]};
 const cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const root={kind:'focus',id:queuePlan.sessionId,workspaceId:w,revision:'2',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:new Date(Date.parse(at)+60000).toISOString(),status:'finished',targetMinutes:1,cycle:{...cfg,phase:'focus',round:1},queuePlan};
 const rest={...root,id:id(18823),revision:'1',startedAt:root.endedAt,endedAt:null,status:'running',cycle:{...cfg,phase:'break',round:1}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,dep,next,root,rest]});
 const due=Date.parse(at)+120000;
 assert.equal((await repo.focusCycleCandidate(due,id(18824))).command.nextId,id(18824));
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...dep,revision:'2',status:'pending',completedAt:null,updatedAt:root.endedAt}]});
 const stop=await repo.focusCycleCandidate(due,id(18824));assert.ok(stop);assert.equal(stop.command.nextId,null);
 await assert.rejects(repo.execute(op(18820),{...stop.command,nextId:id(18824)},new Date(due).toISOString()),/focus-cycle-next-conflict/);
 await repo.execute(op(18821),stop.command,new Date(due).toISOString());
 assert.equal(await repo.find(id(18824)),undefined);
}));

test('focus session history aggregates complete chains beyond focus pages with independent paging and stale view fences',()=>use(async(repo,store)=>{
 const second={...task,id:id(18900),title:'Second'};
 const config={focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const sessions=Array.from({length:23},(_,i)=>{
  const root=id(18910+i*3),start=Date.parse(at)+i*86400000,stamp=n=>new Date(start+n*60000).toISOString();
  const queuePlan={sessionId:root,members:[{taskId:task.id,revision:'1'},{taskId:second.id,revision:'1'}]};
  const common={kind:'focus',workspaceId:w,revision:'2',ownerDeviceId:d,status:'finished',queuePlan};
  return [
   {...common,id:root,taskId:task.id,startedAt:stamp(0),endedAt:stamp(6),clock:{pausedAt:null,pausedMs:60000,changedAt:stamp(6)},targetMinutes:5,cycle:{...config,phase:'focus',round:1}},
   {...common,id:id(18911+i*3),taskId:task.id,startedAt:stamp(6),endedAt:stamp(7),targetMinutes:1,cycle:{...config,phase:'break',round:1}},
   {...common,id:id(18912+i*3),taskId:second.id,startedAt:stamp(7),endedAt:stamp(i===0?9:12),targetMinutes:5,cycle:{...config,phase:'focus',round:2}}
  ];
 });
 const unrelated=Array.from({length:405},(_,i)=>({kind:'focus',id:id(35000+i),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:at,endedAt:new Date(Date.parse(at)+60000).toISOString(),status:'finished'}));
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,second,...sessions.flat(),...unrelated]});
 const version=(await repo.contentImage()).viewVersion;
 let reads=0,activeScans=0;
 const measured=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>{if(k.startsWith('view:')&&Number(k.slice(-12))>=18910)reads++;return t.get(k)},scan:(prefix,...args)=>{if(prefix==='view-active:')activeScans++;return t.scan(prefix,...args)}}))},scope);
 const page=await measured.focusSessionHistory(version),indexedReads=reads;
 assert.equal(indexedReads,81);
 const indexedNext=await measured.focusSessionHistory(version,page.next);
 reads=0;const recovery=await measured.focusRecoveryModel(sessions[0][0].id,'2026-12-05','UTC',version),recoveryReads=reads;
 assert.equal(activeScans,0);assert.equal(recoveryReads,50);
 const scoped=canonical([w,d,'1']),clear=()=>store.transact(scoped,'readwrite',async t=>{for(const prefix of ['view-session-root:','view-session-phase:'])for(const [k] of await t.scan(prefix))await t.remove(k);await t.remove('view-session-ready')});
 await clear();reads=0;assert.deepEqual(await measured.focusSessionHistory(version),page);
 assert.equal(reads,948);console.log('V3_SESSION_HISTORY_READS indexed='+indexedReads+' fallback='+reads);
 assert.deepEqual(await measured.focusSessionHistory(version,page.next),indexedNext);
 reads=0;assert.deepEqual(await measured.focusRecoveryModel(sessions[0][0].id,'2026-12-05','UTC',version),recovery);
 console.log('V3_SESSION_RECOVERY_READS indexed='+recoveryReads+' fallback='+reads);assert.equal(reads,521);assert.equal(activeScans,0);
 assert.equal(await repo.maintainSessionIndex(),false);
 assert.deepEqual(await repo.focusSessionHistory(version),page);
 store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainSessionIndex(),/injected/);
 assert.equal(await repo.maintainSessionIndex(),false);assert.equal(await repo.maintainSessionIndex(),true);
 assert.deepEqual(await repo.focusSessionHistory(version),page);
 assert.deepEqual(await repo.focusSessionHistory(version,page.next),indexedNext);
 assert.deepEqual(await repo.focusRecoveryModel(sessions[0][0].id,'2026-12-05','UTC',version),recovery);

 assert.equal(page.total,23);assert.equal(page.rows.length,20);assert.equal(page.rows[0].id,sessions[22][0].id);
 const first=page.rows[0];assert.equal(first.status,'goal-reached');assert.equal(first.focusMs,600000);assert.equal(first.breakMs,60000);assert.equal(first.completed,2);assert.equal(first.phases.length,3);
 assert.deepEqual(first.tasks.map(t=>[t.title,t.focusMs]),[['Task',300000],['Second',300000]]);
 const next=await repo.focusSessionHistory(version,page.next);assert.equal(next.rows.length,3);assert.equal(next.next,null);assert.equal(next.rows.at(-1).status,'ended');assert.equal(next.rows.at(-1).focusMs,420000);
 await assert.rejects(repo.focusSessionHistory(version,sessions[0][1].id),/invalid session history anchor/);
 const abort=new AbortController();abort.abort();await assert.rejects(repo.focusSessionHistory(version,undefined,abort.signal));
 await repo.execute(op(18900),{type:'task.edit',id:second.id,baseRevision:'1',patch:{title:'Renamed'}},at);
 await assert.rejects(repo.focusSessionHistory(version),/view-changed/);
 const changed=await repo.focusSessionHistory((await repo.contentImage()).viewVersion);
 assert.equal(changed.rows[0].tasks[1].title,'Renamed');assert.equal(changed.rows[0].tasks[1].revision,'1');
}));
test('session reference projections follow speculative root creation, rollback and authoritative promotion',()=>use(async(repo,store)=>{
 const rootId=id(36000),second={...task,id:id(36001)},cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,second]});
 const command={type:'focus.start',id:rootId,taskId:task.id,startedAt:at,targetMinutes:1,cycle:cfg,queuePlan:{sessionId:rootId,members:[{taskId:task.id,revision:'1'},{taskId:second.id,revision:'1'}]}};
 const scoped=canonical([w,d,'1']),refs=()=>store.transact(scoped,'readonly',async t=>[...await t.scan('view-session-root:'),...await t.scan('view-session-phase:')]);
 store.failNext();await assert.rejects(repo.execute(op(36000),command,at),/injected/);assert.deepEqual(await refs(),[]);
 const req=await repo.execute(op(36000),command,at);assert.equal((await refs()).length,2);
 assert.equal((await repo.focusSessionHistory(await repo.catalogVersion())).rows[0].status,'running');
 await repo.receiveReceipt({...ack(req,'1','1'),status:'conflict',entityRevision:null,reason:'revision-conflict'});await repo.discardRejected();assert.deepEqual(await refs(),[]);
 const secondReq=await repo.execute(op(36001),command,at),root=await repo.find(rootId);
 await repo.receiveReceipt(ack(secondReq,'2','1'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[root]});
 assert.equal((await refs()).length,2);
 const candidate=await repo.focusCycleCandidate(Date.parse(at)+60000,id(36002));
 const advanced=await repo.execute(op(36002),candidate.command,new Date(Date.parse(at)+60000).toISOString());
 assert.equal((await refs()).length,3);
 assert.equal((await repo.focusSessionHistory(await repo.catalogVersion())).rows[0].phases.length,2);
 await repo.receiveReceipt({...ack(advanced,'2','2'),status:'conflict',entityRevision:null,reason:'revision-conflict'});await repo.discardRejected();
 assert.equal((await refs()).length,2);
 const latest=await repo.catalogVersion();assert.equal((await repo.focusSessionHistory(latest)).rows[0].phases.length,1);
 await store.transact(scoped,'readwrite',t=>t.put('view-session-phase:'+rootId+':'+id(36002),JSON.stringify(rootId)));
 await assert.rejects(repo.focusSessionHistory(latest),/invalid report index/);
}));

test('session summary refuses incomplete or duplicate chains and distinguishes cancelled and active phases',async()=>{
 const {focusSessionSummary}=await import('../../src/core/v3/focus-session-history.ts');
 const rootId=id(19000),cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const queuePlan={sessionId:rootId,members:[{taskId:task.id,revision:'1'},{taskId:id(19001),revision:'1'}]};
 const root={kind:'focus',id:rootId,workspaceId:w,revision:'2',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:new Date(Date.parse(at)+60000).toISOString(),status:'finished',targetMinutes:1,cycle:{...cfg,phase:'focus',round:1},queuePlan};
 const rest={...root,id:id(19002),revision:'1',startedAt:root.endedAt,endedAt:null,status:'running',cycle:{...cfg,phase:'break',round:1}};
 assert.equal(focusSessionSummary(root,[root,rest]).status,'running');
 assert.equal(focusSessionSummary(root,[root,{...rest,status:'cancelled',endedAt:rest.startedAt}]).status,'cancelled');
 assert.equal(focusSessionSummary(root,[root]).status,'ended');
 assert.throws(()=>focusSessionSummary(root,[root,root]),/invalid focus session chain/);
 assert.throws(()=>focusSessionSummary(root,[root,{...rest,cycle:{...cfg,phase:'focus',round:2},taskId:id(19001)}]),/invalid focus session chain/);
});

test('ordinary focus start binds a confirmed habit and frozen day without implicit credit',()=>use(async(repo,store)=>{
 const h={kind:'habit',id:id(19100),workspaceId:w,revision:'1',name:'Reading',mode:'quantity',target:20,unit:'分钟',archived:false};
 const other={...h,id:id(19101),name:'Walking'},day='2026-12-05';
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,other]});
 const version=(await repo.contentImage()).viewVersion,options=await repo.focusHabitOptions(null,day,version,'Reading');
 assert.equal(options.fence,true);assert.equal(options.rows[0].habit.id,h.id);
 const start={type:'focus.start',id:id(19102),taskId:task.id,startedAt:'2026-12-05T10:00:00.000Z',habitBinding:{habitId:h.id,day},habitRevision:'1'};
 await assert.rejects(repo.execute(op(19100),{...start,habitRevision:'2'},at),/habit-revision-conflict/);
 await assert.rejects(repo.execute(op(19100),{...start,habitBinding:{habitId:h.id,day:'2026-12-01'}},at),/invalid focus habit binding/);
 store.failNext();await assert.rejects(repo.execute(op(19100),start,at),/injected/);
 assert.equal(await repo.find(start.id),undefined);
 const req=await repo.execute(op(19100),start,at),timer=await repo.find(start.id);
 await repo.receiveReceipt(ack(req,'2','1'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[timer]});
 assert.deepEqual(timer.habitBinding,start.habitBinding);assert.equal(timer.habitCredit,undefined);
 const bound=await repo.focusHabitOptions(timer.id,day,(await repo.contentImage()).viewVersion,'');
 assert.deepEqual(bound.rows.map(x=>x.habit.id),[h.id]);
 const credit={type:'focus.finishHabit',id:timer.id,baseRevision:'1',endedAt:'2026-12-05T10:03:30.000Z',habitId:h.id,habitRevision:'1',day,checkinId:id(19103),checkinRevision:null};
 await assert.rejects(repo.execute(op(19101),{...credit,habitId:other.id},at),/focus-habit-binding-mismatch/);
 await assert.rejects(repo.execute(op(19101),{...credit,day:'2026-12-06'},at),/focus-habit-binding-mismatch/);
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...timer,revision:'2',habitBinding:{habitId:other.id,day}}]}),/immutable session changed/);
 await repo.execute(op(19101),credit,at);
 assert.equal((await repo.find(credit.checkinId)).amount,3);
 assert.deepEqual((await repo.find(timer.id)).habitBinding,start.habitBinding);
 store.close();store.reopen();assert.deepEqual((await repo.find(timer.id)).habitBinding,start.habitBinding);
}));
test('paused bound habit cannot receive credit, but timer may be saved without contribution',()=>use(async repo=>{
 const h={kind:'habit',id:id(19110),workspaceId:w,revision:'1',name:'Reading',mode:'quantity',target:20,unit:'分钟',archived:false};
 const day='2026-12-05',timer={kind:'focus',id:id(19111),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:'2026-12-05T10:00:00.000Z',endedAt:null,status:'running',habitBinding:{habitId:h.id,day}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,timer]});
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...h,revision:'2',lifecycle:{initial:'active',changes:[{from:day,status:'paused'}]}}]});
 const credit={type:'focus.finishHabit',id:timer.id,baseRevision:'1',endedAt:'2026-12-05T10:03:30.000Z',habitId:h.id,habitRevision:'2',day,checkinId:id(19112),checkinRevision:null};
 await assert.rejects(repo.execute(op(19110),credit,at),/habit-not-active-minutes/);
 await repo.execute(op(19110),{type:'focus.finish',id:timer.id,baseRevision:'1',endedAt:credit.endedAt},at);
 assert.equal((await repo.find(timer.id)).status,'finished');assert.equal(await repo.find(credit.checkinId),undefined);
}));

test('bound cycle credits complete focus phases atomically, never credits breaks and stops for paused habit',()=>use(async(repo,store)=>{
 const h={kind:'habit',id:id(19200),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 const start='2026-12-05T10:00:00.000Z',stamp=n=>new Date(Date.parse(start)+n*1000).toISOString(),day='2026-12-05';
 const config={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const root={kind:'focus',id:id(19201),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:start,endedAt:null,status:'running',targetMinutes:1,cycle:{...config,phase:'focus',round:1},habitBinding:{habitId:h.id,day}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,root]});
 const candidate=await repo.focusCycleCandidate(Date.parse(stamp(60)),id(19202));assert.ok(candidate.command.credit);
 const cmd=candidate.command,recordId=cmd.credit.checkinId;
 const {credit,...without}=cmd;
 await assert.rejects(repo.execute(op(19200),without,stamp(60)),/focus-cycle-credit-required/);
 await assert.rejects(repo.execute(op(19200),{...cmd,credit:{...credit,habitRevision:'2'}},stamp(60)),/habit-revision-conflict/);
 store.failNext();await assert.rejects(repo.execute(op(19200),cmd,stamp(60)),/injected/);
 assert.equal((await repo.find(root.id)).status,'running');assert.equal(await repo.find(recordId),undefined);assert.equal(await repo.find(id(19202)),undefined);
 const confirm=async(req,changes)=>{const from=(await repo.status()).cursor,to=String(Number(from)+1);await repo.receiveReceipt(ack(req,to,changes[0].revision));await repo.receiveCommit({workspaceId:w,from,to,changes})};
 let req=await repo.execute(op(19200),cmd,stamp(60));
 const savedRoot=await repo.find(root.id),savedCheckin=await repo.find(recordId),savedRest=await repo.find(id(19202));
 const {habitBinding:removedBinding,...unboundRest}=savedRest;
 await assert.rejects(repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[savedRoot,savedCheckin,unboundRest]}),/invalid atomic bound focus stage/);
 await confirm(req,[savedRoot,savedCheckin,savedRest]);
 assert.equal((await repo.find(recordId)).amount,1);assert.equal((await repo.find(root.id)).habitCredit.minutes,1);
 assert.equal((await repo.find(id(19202))).cycle.phase,'break');
 const rest=(await repo.focusCycleCandidate(Date.parse(stamp(120)),id(19203))).command;assert.equal(rest.credit,undefined);
 await assert.rejects(repo.execute(op(19201),{...rest,credit:{...credit,checkinRevision:'1'}},stamp(120)),/focus-cycle-credit-required/);
 req=await repo.execute(op(19201),rest,stamp(120));await confirm(req,[await repo.find(id(19202)),await repo.find(id(19203))]);
 assert.equal((await repo.find(recordId)).amount,1);
 const final=(await repo.focusCycleCandidate(Date.parse(stamp(180)),id(19204))).command;
 assert.equal(final.nextId,null);assert.equal(final.credit.checkinId,recordId);
 const from=(await repo.status()).cursor,to=String(Number(from)+1);
 await repo.receiveCommit({workspaceId:w,from,to,changes:[{...h,revision:'2',lifecycle:{initial:'active',changes:[{from:day,status:'paused'}]}}]});
 assert.equal(await repo.focusCycleCandidate(Date.parse(stamp(180)),id(19204)),null);
 await assert.rejects(repo.execute(op(19202),final,stamp(180)),/habit-not-active-minutes/);
 await repo.execute(op(19202),{type:'focus.finish',id:id(19203),baseRevision:'1',endedAt:stamp(180)},stamp(180));
 assert.equal((await repo.find(recordId)).amount,1);
 store.close();store.reopen();assert.equal((await repo.find(recordId)).journal.entries.length,1);
}));

test('variable queue budgets use each remaining duration and credit each exact phase into one bound habit',()=>use(async repo=>{
 const {queueSessionCommand}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const first={...task,revision:'2',durationMinutes:2},second={...task,id:id(19300),durationMinutes:7},h={kind:'habit',id:id(19301),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,first,second,h]});
 const m=await repo.focusQueueModel([first.id,second.id],'2026-12-05','UTC','',(await repo.contentImage()).viewVersion);
 const cfg={focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:4},startTime='2026-12-05T10:00:00.000Z',stamp=n=>new Date(Date.parse(startTime)+n*60000).toISOString();
 const start={...queueSessionCommand(m.rows.map(r=>({...r,skipped:false})),cfg,id(19302),startTime),habitBinding:{habitId:h.id,day:'2026-12-05'},habitRevision:'1'};
 assert.deepEqual(start.queuePlan.members.map(x=>x.minutes),[2,5]);assert.equal(start.targetMinutes,2);
 const {minutes:omitted,...legacyMember}=start.queuePlan.members[1];
 await assert.rejects(repo.execute(op(19300),{...start,queuePlan:{...start.queuePlan,members:[start.queuePlan.members[0],legacyMember]}},startTime),/invalid focus queue plan/);
 await assert.rejects(repo.execute(op(19300),{...start,queuePlan:{...start.queuePlan,members:[start.queuePlan.members[0],{...start.queuePlan.members[1],minutes:6}]}},startTime),/invalid focus queue plan/);
 await assert.rejects(repo.execute(op(19300),{...start,targetMinutes:5},startTime),/invalid focus queue plan/);

 await assert.rejects(repo.execute(op(19300),{...start,targetMinutes:3,queuePlan:{...start.queuePlan,members:[{...start.queuePlan.members[0],minutes:3},start.queuePlan.members[1]]}},startTime),/focus-queue-task-conflict/);
 const confirm=async(req,changes)=>{const from=(await repo.status()).cursor,to=String(Number(from)+1);await repo.receiveReceipt(ack(req,to,changes[0].revision));await repo.receiveCommit({workspaceId:w,from,to,changes})};
 let req=await repo.execute(op(19300),start,startTime);await confirm(req,[await repo.find(start.id)]);
 const advance=async(from,to,n)=>{
  const c=(await repo.focusCycleCandidate(Date.parse(stamp(n)),id(to))).command;
  req=await repo.execute(op(to),c,stamp(n));const changes=[await repo.find(id(from))];if(c.credit)changes.push(await repo.find(c.credit.checkinId));if(c.nextId)changes.push(await repo.find(c.nextId));await confirm(req,changes);return c;
 };
 const firstCredit=await advance(19302,19303,2);assert.equal((await repo.find(firstCredit.credit.checkinId)).amount,2);
 await advance(19303,19304,3);assert.equal((await repo.find(id(19304))).targetMinutes,5);
 assert.equal(await repo.focusCycleCandidate(Date.parse(stamp(7)),id(19305)),null);
 const last=await advance(19304,19305,8);assert.equal(last.nextId,null);assert.equal(last.credit.checkinId,firstCredit.credit.checkinId);
 const saved=await repo.find(last.credit.checkinId);assert.equal(saved.amount,7);assert.deepEqual(saved.journal.entries.map(e=>e.delta),[2,5]);
 const history=await repo.focusSessionHistory((await repo.contentImage()).viewVersion);
 assert.equal(history.rows[0].goalMs,420000);assert.equal(history.rows[0].focusMs,420000);assert.equal(history.rows[0].completed,2);assert.deepEqual(history.rows[0].tasks.map(t=>t.goalMs),[120000,300000]);
}));

test('split queue plans validate contiguous rounds and aggregate repeated tasks and habit credit',()=>use(async repo=>{
 const {queueSessionCommand,queueSessionPlan}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const first={...task,revision:'2',durationMinutes:7},second={...task,id:id(19400),durationMinutes:2},h={kind:'habit',id:id(19401),workspaceId:w,revision:'1',name:'Read',mode:'quantity',target:20,unit:'分钟',archived:false};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,first,second,h]});
 const model=await repo.focusQueueModel([first.id,second.id],'2026-12-05','UTC','',(await repo.contentImage()).viewVersion);
 const facts=model.rows.map(r=>({...r,skipped:false})),cfg={focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:4},time='2026-12-05T10:00:00.000Z',stamp=n=>new Date(Date.parse(time)+n*60000).toISOString();
 const start={...queueSessionCommand(facts,cfg,id(19402),time,true),habitBinding:{habitId:h.id,day:'2026-12-05'},habitRevision:'1'};
 assert.deepEqual(start.queuePlan.members.map(m=>m.minutes),[5,2,2]);assert.equal(start.queuePlan.split,true);
 assert.throws(()=>queueSessionPlan(facts.map(f=>({...f,budget:60000})),cfg,true),/超过20/);
 const [a,b,c]=start.queuePlan.members;
 for(const members of [[a,c,b],[a,{...b,revision:'1'},c]])await assert.rejects(repo.execute(op(19400),{...start,queuePlan:{...start.queuePlan,members}},time),/invalid focus queue plan/);
 await assert.rejects(repo.execute(op(19400),{...start,queuePlan:{...start.queuePlan,members:[a,{...b,minutes:3},c]}},time),/focus-queue-budget-exceeded/);
 const confirm=async(req,changes)=>{const from=(await repo.status()).cursor,to=String(Number(from)+1);await repo.receiveReceipt(ack(req,to,changes[0].revision));await repo.receiveCommit({workspaceId:w,from,to,changes})};
 let req=await repo.execute(op(19400),start,time);await confirm(req,[await repo.find(start.id)]);
 let recordId;
 for(const [i,n] of [5,6,8,10,12].entries()){
  const from=id(19402+i),to=id(19403+i),candidate=await repo.focusCycleCandidate(Date.parse(stamp(n)),to);assert.ok(candidate);
  const cmd=candidate.command;req=await repo.execute(op(19410+i),cmd,stamp(n));const changes=[await repo.find(from)];
  if(cmd.credit){recordId=cmd.credit.checkinId;changes.push(await repo.find(recordId))}
  if(cmd.nextId)changes.push(await repo.find(cmd.nextId));
  await confirm(req,changes);
  if(i===0){const summary=(await repo.focusSessionHistory((await repo.contentImage()).viewVersion)).rows[0];assert.equal(summary.completed,0);assert.equal(summary.completedRounds,1);assert.equal(summary.taskCount,2);}
 }
 const summary=(await repo.focusSessionHistory((await repo.contentImage()).viewVersion)).rows[0];
 assert.equal(summary.completed,2);assert.equal(summary.roundCount,3);assert.equal(summary.goalMs,540000);assert.equal(summary.focusMs,540000);assert.deepEqual(summary.tasks.map(t=>[t.rounds,t.focusMs]),[[2,420000],[1,120000]]);
 const record=await repo.find(recordId);assert.equal(record.amount,9);assert.deepEqual(record.journal.entries.map(e=>e.delta),[5,2,2]);
}));

test('session replan excludes invalid tasks, caps remaining budgets and preserves prior confirmed history',()=>use(async repo=>{
 const second={...task,id:id(19500),title:'Second',durationMinutes:12};
 const blocked={...task,id:id(19501),title:'Blocked',dependsOn:[second.id]};
 const rootId=id(19502),config={focusMinutes:10,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:3};
 const root={kind:'focus',id:rootId,workspaceId:w,revision:'2',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:new Date(Date.parse(at)+4*60000).toISOString(),status:'finished',targetMinutes:10,cycle:{...config,phase:'focus',round:1},queuePlan:{sessionId:rootId,members:[{taskId:task.id,revision:'1',minutes:10},{taskId:second.id,revision:'1',minutes:10},{taskId:blocked.id,revision:'1',minutes:10}]}};
 const extra={kind:'focus',id:id(19503),workspaceId:w,revision:'1',taskId:second.id,ownerDeviceId:d,startedAt:'2026-12-04T10:00:00.000Z',endedAt:'2026-12-04T10:09:00.000Z',status:'finished'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,second,blocked,root,extra]});
 const version=(await repo.contentImage()).viewVersion;
 const model=await repo.focusRecoveryModel(rootId,'2026-12-05','UTC',version);
 assert.deepEqual(model.rows.map(r=>[r.originalRemaining,r.remaining,r.reason]),[[360,360,null],[600,180,null],[600,600,'依赖未完成']]);
 const {recoveryQueueFacts,recoveryStartCommand}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const facts=recoveryQueueFacts(model.rows);
 const cmd=recoveryStartCommand(facts,config,id(19504),'2026-12-05T01:00:00.000Z',true);
 assert.deepEqual(cmd.queuePlan.members.map(m=>m.minutes),[6,3]);assert.equal(cmd.habitBinding,undefined);
 const updated={...second,revision:'2',status:'completed',completedAt:at};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[updated]});
 await assert.rejects(repo.focusRecoveryModel(rootId,'2026-12-05','UTC',version),/view-changed/);
 const refreshed=await repo.focusRecoveryModel(rootId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion);
 assert.equal(refreshed.rows[1].reason,'任务已结束或不可读取');assert.equal(refreshed.rows[1].revision,'2');
 const single=recoveryStartCommand(recoveryQueueFacts(refreshed.rows).filter(r=>r.id===task.id),config,id(19505),'2026-12-05T01:00:00.000Z',true);
 assert.equal(single.taskRevision,'1');assert.equal(single.targetMinutes,6);assert.equal(single.queuePlan,undefined);
 await repo.execute(op(19500),single,single.startedAt);
 assert.deepEqual(await repo.find(rootId),root);
 await assert.rejects(repo.focusRecoveryModel(rootId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion),/请先结束当前计时/);
}));
test('replan refuses optimistic source and completed plan, supports cancellation without credit',()=>use(async repo=>{
 const second={...task,id:id(19510)},rootId=id(19511),cfg={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const root={kind:'focus',id:rootId,workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:null,status:'running',targetMinutes:1,cycle:{...cfg,phase:'focus',round:1},queuePlan:{sessionId:rootId,members:[{taskId:task.id,revision:'1'},{taskId:second.id,revision:'1'}]}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,second,root]});
 const end='2026-12-05T00:00:30.000Z',req=await repo.execute(op(19510),{type:'focus.cancel',id:rootId,baseRevision:'1',endedAt:end},end);
 await assert.rejects(repo.focusRecoveryModel(rootId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion),/原会话尚未同步确认/);
 const cancelled=await repo.find(rootId);await repo.receiveReceipt(ack(req,'2','2'));await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[cancelled]});
 const m=await repo.focusRecoveryModel(rootId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion);
 assert.deepEqual(m.rows.map(r=>r.remaining),[60,60]);
}));

test('recovery deducts later saved focus before calculating a new plan and rejects a fully achieved source',()=>use(async repo=>{
 const second={...task,id:id(19520)},rootId=id(19521),cfg={focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
 const root={kind:'focus',id:rootId,workspaceId:w,revision:'2',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:'2026-12-05T00:02:00.000Z',status:'finished',targetMinutes:5,cycle:{...cfg,phase:'focus',round:1},queuePlan:{sessionId:rootId,members:[{taskId:task.id,revision:'1'},{taskId:second.id,revision:'1'}]}};
 const later={kind:'focus',id:id(19522),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:'2026-12-05T00:03:00.000Z',endedAt:'2026-12-05T00:06:00.000Z',status:'finished'};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,second,root,later]});
 const m=await repo.focusRecoveryModel(rootId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion);
 assert.equal(m.rows[0].originalRemaining,180);assert.equal(m.rows[0].subsequentMs,180000);assert.equal(m.rows[0].remaining,0);assert.equal(m.rows[0].reason,'剩余不足1分钟');
 assert.equal(m.rows[1].remaining,300);
 const otherId=id(19523),plan={...root.queuePlan,sessionId:otherId},first={...root,id:otherId,queuePlan:plan,endedAt:'2026-12-05T00:05:00.000Z'};
 const rest={...first,id:id(19524),startedAt:first.endedAt,endedAt:'2026-12-05T00:06:00.000Z',targetMinutes:1,cycle:{...cfg,phase:'break',round:1}};
 const last={...first,id:id(19525),taskId:second.id,startedAt:rest.endedAt,endedAt:'2026-12-05T00:11:00.000Z',cycle:{...cfg,phase:'focus',round:2}};
 await repo.bootstrap({...initial,cursor:'2',rows:[list,task,second,root,later,first,rest,last]});
 await assert.rejects(repo.focusRecoveryModel(otherId,'2026-12-05','UTC',(await repo.contentImage()).viewVersion),/已达计划目标/);
}));

test('focus queue and session recovery use exact elapsed milliseconds at minute boundaries',()=>use(async repo=>{
 const first={...task,revision:'2',durationMinutes:2},second={...task,id:id(19530),durationMinutes:3},third={...task,id:id(19531),durationMinutes:2};
 const rootId=id(19532),cfg={focusMinutes:3,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:3};
 const root={kind:'focus',id:rootId,workspaceId:w,revision:'2',taskId:first.id,ownerDeviceId:d,startedAt:at,endedAt:new Date(Date.parse(at)+60001).toISOString(),status:'finished',targetMinutes:2,cycle:{...cfg,phase:'focus',round:1},queuePlan:{sessionId:rootId,members:[{taskId:first.id,revision:'2',minutes:2},{taskId:second.id,revision:'1',minutes:3},{taskId:third.id,revision:'1',minutes:2}]}};
 const prior={kind:'focus',id:id(19533),workspaceId:w,revision:'1',taskId:second.id,ownerDeviceId:d,startedAt:'2026-12-04T10:00:00.000Z',endedAt:'2026-12-04T10:02:00.001Z',status:'finished',clock:{pausedAt:null,pausedMs:60000,changedAt:'2026-12-04T10:02:00.001Z'}};
 const exact={...prior,id:id(19534),taskId:third.id,endedAt:'2026-12-04T10:02:00.000Z',clock:{...prior.clock,changedAt:'2026-12-04T10:02:00.000Z'}};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,first,second,third,root,prior,exact]});
 const version=(await repo.contentImage()).viewVersion;
 const model=await repo.focusQueueModel([first.id,second.id,third.id],'2026-12-05','UTC','',version);
 const {queueEligible,queueRemainingMinutes,queueStartCommand,queueSessionPlan,recoveryQueueFacts}=await import('../../src/features/tasks/v3/focus-queue.ts');
 const facts=model.rows.map(r=>({...r,skipped:false}));
 assert.deepEqual(facts.map(r=>[r.actual,r.actualMs,queueRemainingMinutes(r),queueEligible(r)]),[[60,60001,0,false],[60,60001,1,true],[60,60000,1,true]]);
 assert.throws(()=>queueStartCommand(facts[0],null,d,3,id(19535),at),/不可执行/);
 assert.equal(queueStartCommand(facts[1],null,d,3,id(19535),at).targetMinutes,1);
 assert.deepEqual(queueSessionPlan(facts,cfg,true).members.map(m=>m.minutes),[1,1]);
 const recovery=await repo.focusRecoveryModel(rootId,'2026-12-05','UTC',version);
 assert.deepEqual(recovery.rows.map(r=>[r.remaining,r.reason]),[[59,'剩余不足1分钟'],[119,null],[60,null]]);
 const restored=recoveryQueueFacts(recovery.rows);
 assert.deepEqual(restored.map(r=>[r.budget,r.actualMs,queueRemainingMinutes(r)]),[[180,60001,1],[120,60000,1]]);
 assert.deepEqual(queueSessionPlan(restored,cfg,true).members.map(m=>m.minutes),[1,1]);
}));

test('original detail civil controls preserve time semantics and reject conversion of absolute timestamps',async()=>{
 const {civilEditorValue,civilEditorChange,civilDeadlineChange}=await import('../../src/features/tasks/v3/task-intents.ts');
 const date={kind:'date',date:'2026-12-05'},floating={kind:'floating',dateTime:'2026-12-05T13:25'},instant={kind:'instant',timestamp:'2026-12-05T04:25:00.000Z'},zoned={kind:'zoned',dateTime:'2026-12-05T13:25',timeZone:'Asia/Tokyo',timestamp:instant.timestamp};
 assert.deepEqual(civilEditorChange(date,'time','13:25'),floating);
 assert.deepEqual(civilEditorChange(floating,'date','2026-12-06'),{kind:'floating',dateTime:'2026-12-06T13:25'});
 assert.deepEqual(civilEditorChange(floating,'time',''),date);assert.equal(civilEditorChange(floating,'date',''),null);
 assert.throws(()=>civilEditorChange(null,'time','13:25'),/先设置计划日期/);
 for(const value of [instant,zoned]){assert.equal(civilEditorValue(value).absolute,true);assert.throws(()=>civilEditorChange(value,'date','2026-12-06'),/绝对时间/);assert.throws(()=>civilDeadlineChange(value,''),/绝对时间/)}
 assert.deepEqual(civilDeadlineChange(null,'2026-12-05'),date);assert.deepEqual(civilDeadlineChange(date,'2026-12-05T13:25'),floating);assert.equal(civilDeadlineChange(date,''),null);
 assert.throws(()=>civilEditorChange(date,'time','25:00'),/invalid floating time/);assert.throws(()=>civilDeadlineChange(null,'2026-02-30'),/invalid civil date/);
});

test('pending schedule preserves maintained focus queues on unrelated commit against full replay',async()=>{
 const stores=[sqliteFixture(),sqliteFixture()];
 const image=s=>s.transact(canonical([w,d,'1']),'readonly',t=>t.scan(''));
 const other={...task,id:id(24201),title:'Unrelated'};
 const focus={kind:'focus',id:id(24202),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:at,endedAt:'2026-12-05T00:02:00.000Z',status:'finished'};
 try{
  for(const [i,store] of stores.entries()){
   const repo=createV3Repository(store,scope,{projection:i?'full':'incremental'});
   await repo.bootstrap({...initial,rows:[list,task,other,focus]});
   await p1Finish(repo);await p3Finish(repo);
   await repo.execute(op(24203),{type:'task.schedule',id:task.id,baseRevision:'1',start:{kind:'date',date:'2026-12-07'},deadline:null,durationMinutes:45},at);
   const before=new Map(await image(store));
   for(const family of ['view-list-aggregate','view-p3-aggregate']){
    assert.equal(JSON.parse(before.get(family+'-state')).phase,'ready');
    assert.ok(before.has(family+':seen:'+task.id));
   }
   assert.ok(!before.has('view-list-aggregate:move:'+task.id)&&!before.has('view-p3-aggregate:queue:'+task.id));
   // Full replay temporarily removes the unchanged focus owner and queues both repairs.
   await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...other,revision:'2',title:'Remote'}]});
  }
  const oracle=await image(stores[1]);
  assert.ok(new Map(oracle).has('view-list-aggregate:move:'+task.id));
  assert.ok(new Map(oracle).has('view-p3-aggregate:queue:'+task.id));
  assert.deepEqual(await image(stores[0]),oracle);
 }finally{for(const store of stores)store.destroy()}
});

test('incremental edit projection matches full replay across interleaved commits, receipts and conflicts',async()=>{
 const stores=[sqliteFixture(),sqliteFixture()];
 const repos=stores.map((s,i)=>createV3Repository(s,scope,{projection:i?'full':'incremental'}));
 const localScope=canonical([w,d,'1']);
 const image=s=>s.transact(localScope,'readonly',t=>t.scan(''));
 const equal=async()=>assert.deepEqual(await image(stores[0]),await image(stores[1]));
 const both=async(fn)=>{const values=[];for(const r of repos)values.push(await fn(r));assert.deepEqual(values[0],values[1]);await equal();return values[0]};
 try{
  {
   const rows=[list,...Array.from({length:8},(_,i)=>({...task,id:id(21000+i),title:'Task '+i}))];
   await both(r=>r.bootstrap({workspaceId:w,cursor:'0',rows}));
   const stage=(n,k,rev,title)=>both(r=>r.execute(op(n),{type:'task.edit',id:id(21000+k),baseRevision:rev,patch:{title}},at));
   const a=await stage(21000,0,'1','A');
   const b=await stage(21001,1,'1','B');
   const c=await stage(21002,0,'2','A2');
   const noop=await stage(21003,2,'1','Task 2');
   const e=await stage(21004,3,'1','E');
   let cursor=0;
   const frame=async changes=>{const from=String(cursor++),to=String(cursor);await both(r=>r.receiveCommit({workspaceId:w,from,to,changes}));};
   await frame([{...rows[8],revision:'2',title:'Unrelated'}]);
   await both(r=>r.receiveReceipt(ack(a,'2','2')));
   await frame([{...rows[1],revision:'2',title:'A'}]);
   // Commit before its receipt, with other pending edits retained.
   await frame([{...rows[2],revision:'2',title:'B'}]);
   await both(r=>r.receiveReceipt(ack(b,'3','2')));
   await both(r=>r.receiveReceipt(ack(c,'4','3')));
   await frame([{...rows[1],revision:'3',title:'A2'}]);
   // Accepted no-op receipt is settled without a new frame.
   await both(r=>r.receiveReceipt(ack(noop,'4','1')));
   await frame([{...rows[4],revision:'2',title:'Remote E'}]);
   await both(r=>r.receiveReceipt({...ack(e,'5','2'),status:'conflict',reason:'revision-conflict',entityRevision:null}));
   await both(r=>r.discardRejected());
   // A mixed queue deliberately uses the full replay path.
   await stage(21005,4,'1','Mixed edit');
   await both(r=>r.execute(op(21006),{type:'task.complete',id:id(21005),baseRevision:'1'},at));
   await frame([{...rows[7],revision:'2',title:'Mixed unrelated'}]);
   assert.equal((await repos[0].find(id(21004))).title,'Mixed edit');
   assert.equal((await repos[0].find(id(21005))).status,'completed');
  }
 }finally{for(const s of stores)s.destroy()}
});

test('seeded independent edit projection is byte-identical to full replay, including failed transactions',async()=>{
 for(const seed of [1,7,42,20261207]){
  const stores=[sqliteFixture(),sqliteFixture()],repos=stores.map((s,i)=>createV3Repository(s,scope,{projection:i?'full':'incremental'}));
  const localScope=canonical([w,d,'1']),image=s=>s.transact(localScope,'readonly',t=>t.scan(''));
  let state=seed>>>0,cursor=0,serial=22000;const rnd=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n};
  const rows=Array.from({length:12},(_,i)=>({...task,id:id(22000+i),title:'Task '+i}));
  const both=async fn=>{const results=[];for(const repo of repos)results.push(await fn(repo));assert.deepEqual(results[0],results[1]);assert.deepEqual(await image(stores[0]),await image(stores[1]));return results[0]};
  try{
   await both(r=>r.bootstrap({workspaceId:w,cursor:'0',rows:[list,...rows]}));
   for(let i=0;i<32;i++){
    const k=rnd(rows.length),target=rows[k],current=await repos[0].find(target.id);
    const operationId=op(serial++);const req=await both(r=>r.execute(operationId,{type:'task.edit',id:target.id,baseRevision:current.revision,patch:{title:'edit '+seed+' '+i}},at));
    const other=(k+1+rnd(rows.length-1))%rows.length;
    const remote={...rows[other],revision:nextCounter(rows[other].revision,'revision'),title:'remote '+i};
    const frame={workspaceId:w,from:String(cursor),to:String(cursor+1),changes:[remote]};
    if(i%8===0){
     const prior=await image(stores[0]);for(const s of stores)s.failNext();
     for(const r of repos)await assert.rejects(r.receiveCommit(frame),/injected/);
     for(const s of stores)assert.deepEqual(await image(s),prior);
    }
    await both(r=>r.receiveCommit(frame));rows[other]=remote;cursor++;
    const confirmed={...target,revision:nextCounter(target.revision,'revision'),title:'edit '+seed+' '+i};
    const accepted=ack(req,String(cursor+1),confirmed.revision);
    if(rnd(2))await both(r=>r.receiveReceipt(accepted));
    const gotReceipt=(await repos[0].syncState()).first.receipt!==null;
    await both(r=>r.receiveCommit({workspaceId:w,from:String(cursor),to:String(cursor+1),changes:[confirmed]}));cursor++;rows[k]=confirmed;
    if(!gotReceipt)await both(r=>r.receiveReceipt(accepted));
   }
  }finally{for(const s of stores)s.destroy()}
 }
});

test('sync response byte budget paginates UTF-8 rows and complete commit frames without losing continuation',async()=>{
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const {SYNC_RESPONSE_BYTES}=await import('../../src/core/v3/sync-budget.ts');
 const rows=Array.from({length:36},(_,i)=>({...task,id:id(15000+i),notes:'汉'.repeat(100000)}));
 const frames=[{workspaceId:w,from:'0',to:'1',changes:rows.slice(0,18)},{workspaceId:w,from:'1',to:'2',changes:rows.slice(18)}];
 const handler=createSyncHandler({
  async bootstrapPage(actor,s,expected,afterId,limit){
   const remaining=rows.filter(r=>afterId===null||r.id>afterId),page=remaining.slice(0,limit);
   return {status:'ok',workspaceId:w,cursor:'2',rows:page,next:remaining.length>page.length?page.at(-1).id:null};
  },
  async pull(actor,s,cursor,limit){return {status:'ok',head:'2',commits:frames.filter(f=>BigInt(f.from)>=BigInt(cursor)).slice(0,limit)}}
 },async()=>id(999));
 const pages=[];
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const result=await handler(new Request(input,init));assert.equal(result.status,200);
  const body=await result.clone().arrayBuffer();assert.ok(body.byteLength<=SYNC_RESPONSE_BYTES);
  if(String(input).endsWith('bootstrap-page'))pages.push(JSON.parse(new TextDecoder().decode(body)));
  return result;
 },undefined,{fixedSnapshot:false});
 const image=await transport.bootstrap();assert.deepEqual(image.rows,rows);assert.equal(image.cursor,'2');
 assert.equal(pages.length,2);assert.ok(pages[0].rows.length<36);assert.equal(pages[0].next,pages[0].rows.at(-1).id);assert.equal(pages[1].next,null);
 const first=await transport.pull('0',50),second=await transport.pull('1',50);
 assert.deepEqual(first,{status:'ok',head:'2',commits:[frames[0]]});
 assert.deepEqual(second,{status:'ok',head:'2',commits:[frames[1]]});
 assert.deepEqual(await transport.pull('2',50),{status:'ok',head:'2',commits:[]});
});

test('oversized indivisible commit and dishonest streamed response fail closed without deleting accepted outbox',()=>use(async(repo,store)=>{
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const {createV3Transport,SyncTransportError}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {SYNC_RESPONSE_BYTES}=await import('../../src/core/v3/sync-budget.ts');
 const request=await repo.execute(op(15100),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Waiting for authority'}},at);
 await repo.receiveReceipt(ack(request,'1','2'));
 const snapshot=()=>store.transact(canonical([w,d,'1']),'readonly',tx=>tx.scan(''));
 const before=await snapshot();
 const rows=Array.from({length:30},(_,i)=>({...task,id:id(15100+i),notes:'汉'.repeat(100000)}));
 const handler=createSyncHandler({async pull(){return {status:'ok',head:'1',commits:[{workspaceId:w,from:'0',to:'1',changes:rows}]}}},async()=>id(999));
 const base=new URL('https://fixture.invalid/v3/sync');
 const transport=createV3Transport(base,scope,async()=>'fixture',(input,init)=>handler(new Request(input,init)));
 const raw=await handler(new Request(base.href+'/epoch2-pull',{method:'POST',headers:{authorization:'Bearer fixture'},body:JSON.stringify({...scope,cursor:'0',limit:50})}));
 assert.equal(raw.status,413);assert.deepEqual(await raw.json(),{error:'sync-response-too-large'});
 const isOversized=e=>e instanceof SyncTransportError&&e.status===413&&!e.retryable;
 await assert.rejects(createSyncEngine(repo,transport).sync(),isOversized);assert.deepEqual(await snapshot(),before);
 let cancelled=false;
 const chunk=new Uint8Array(1024*1024);
 const dishonest=createV3Transport(base,scope,async()=>'fixture',async()=>new Response(new ReadableStream({pull(controller){controller.enqueue(chunk)},cancel(){cancelled=true}}),{headers:{'content-length':'1'}}));
 await assert.rejects(dishonest.pull('0',50),isOversized);assert.ok(cancelled);assert.deepEqual(await snapshot(),before);
 // Exact budget is accepted by the stream reader (padding is legal JSON).
 const message=JSON.stringify({status:'ok',head:'0',commits:[]});
 const exact=createV3Transport(base,scope,async()=>'fixture',async()=>new Response(message+' '.repeat(SYNC_RESPONSE_BYTES-message.length)));
 assert.deepEqual(await exact.pull('0',50),{status:'ok',head:'0',commits:[]});
}));

test('short bootstrap pages still reject empty and forged continuation anchors',async()=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const base=new URL('https://fixture.invalid/v3/sync');
 for(const page of [{rows:[],next:id(2)},{rows:[task],next:id(3)}]){
  const transport=createV3Transport(base,scope,async()=>'fixture',async()=>new Response(JSON.stringify({status:'ok',workspaceId:w,cursor:'1',...page})));
  await assert.rejects(transport.bootstrap(),/invalid bootstrap continuation/);
 }
});

test('database byte-budget rejection is a nonretryable HTTP 413 and retains the exact outbox',()=>use(async(repo,store)=>{
 const {createSyncHandler,SyncResponseTooLarge}=await import('../../server/v3/handler.ts');
 const {createV3Transport,SyncTransportError}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const request=await repo.execute(op(15200),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Awaiting bounded frame'}},at);
 await repo.receiveReceipt(ack(request,'1','2'));
 const snapshot=()=>store.transact(canonical([w,d,'1']),'readonly',tx=>tx.scan(''));
 const before=await snapshot();
 let calls=0;
 const handler=createSyncHandler({async pull(){calls++;throw new SyncResponseTooLarge('database limit')}},async()=>id(999));
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',(input,init)=>handler(new Request(input,init)));
 await assert.rejects(createSyncEngine(repo,transport).sync(),e=>e instanceof SyncTransportError&&e.status===413&&!e.retryable);
 assert.equal(calls,1);assert.deepEqual(await snapshot(),before);
}));

test('large commit fragments reassemble atomically; interruption, corruption and disk rollback preserve outbox',()=>use(async(repo,store)=>{
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {SYNC_RESPONSE_BYTES}=await import('../../src/core/v3/sync-budget.ts');
 const req=await repo.execute(op(15300),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Awaiting frame'}},at);
 await repo.receiveReceipt(ack(req,'1','2'));
 const changes=[{...task,revision:'2',title:'Awaiting frame'},...Array.from({length:30},(_,i)=>({...task,id:id(15301+i),notes:'汉'.repeat(100000)}))];
 const frame={workspaceId:w,from:'0',to:'1',changes},manifest={status:'fragment-required',head:'1',from:'0',to:'1',total:changes.length,fingerprint:'a'.repeat(64)};
 const snapshot=()=>store.transact(canonical([w,d,'1']),'readonly',async tx=>(await tx.scan('')).filter(([k])=>!k.startsWith('fragment-stage:')));
 const before=await snapshot();
 let mode='interrupted',offsets=[],acks=[];
 const handler=createSyncHandler({
  async pull(actor,s,cursor){return cursor==='0'?manifest:{status:'ok',head:'1',commits:[]}},
  async commitFragment(actor,s,cursor,offset){
   offsets.push(offset);assert.deepEqual(await snapshot(),before);
   if(offset>0&&mode==='interrupted')throw Error('connection lost');
   const rows=changes.slice(offset,offset+16),next=offset+rows.length;
   return {status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:changes.length,fingerprint:offset>0&&mode==='fingerprint'?'b'.repeat(64):manifest.fingerprint,offset,next:mode==='gap'?next+1:next===changes.length?null:next,changes:offset>0&&mode==='duplicate'?[changes[0],...rows.slice(1)]:rows};
  },
  async ack(actor,s,cursor){acks.push(cursor)}
 },async()=>id(999));
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const response=await handler(new Request(input,init));assert.ok((await response.clone().arrayBuffer()).byteLength<=SYNC_RESPONSE_BYTES);return response;
 });
 const engine=createSyncEngine(repo,transport,{sleep:async()=>{}});
 await assert.rejects(engine.sync(),/503/);assert.deepEqual(await snapshot(),before);assert.deepEqual(acks,[]);
 for(const bad of ['fingerprint','gap','duplicate']){
  mode=bad;await assert.rejects(engine.sync(),/invalid commit fragment|invalid fragment continuation|duplicate change/);assert.deepEqual(await snapshot(),before);assert.deepEqual(acks,[]);
 }
 mode='ok';store.failNext();await assert.rejects(engine.sync(),/injected/);assert.deepEqual(await snapshot(),before);
 offsets=[];store.close();store.reopen();const reopened=createV3Repository(store,scope);await createSyncEngine(reopened,transport,{sleep:async()=>{}}).sync();assert.deepEqual(offsets,[16]);assert.deepEqual(acks,['1']);
 assert.equal((await repo.syncState()).pendingCount,0);assert.equal((await repo.syncState()).cursor,'1');
 for(const row of frame.changes)assert.deepEqual(await repo.find(row.id),row);
}));

test('fragment compaction resets instead of publishing a partial frame, and rejects invalid requests',async()=>{
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 let calls=0;
 const manifest={status:'fragment-required',head:'1',from:'0',to:'1',total:2,fingerprint:'a'.repeat(64)};
 const handler=createSyncHandler({
  async pull(){return manifest},
  async commitFragment(actor,s,cursor,offset){calls++;return offset?{status:'reset-required',head:'2'}:{status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:2,fingerprint:manifest.fingerprint,offset:0,next:1,changes:[task]}}
 },async()=>id(999));
 const base=new URL('https://fixture.invalid/v3/sync');
 const transport=createV3Transport(base,scope,async()=>'fixture',(input,init)=>handler(new Request(input,init)));
 assert.deepEqual(await transport.pull('0',50),{status:'reset-required',head:'2'});assert.equal(calls,2);
 for(const offset of [-1,1000,1.5,'0']){
  const r=await handler(new Request(base.href+'/epoch2-commit-fragment',{method:'POST',headers:{authorization:'Bearer fixture'},body:JSON.stringify({...scope,cursor:'0',offset})}));assert.equal(r.status,400);
 }
 assert.equal(calls,2);
});

test('fragment assembly has a total byte budget in addition to per-response limits',()=>use(async(repo,store)=>{
 const {createV3Transport,SyncTransportError}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {SYNC_RESPONSE_BYTES,SYNC_FRAME_BYTES,jsonBytes}=await import('../../src/core/v3/sync-budget.ts');
 const notes='汉'.repeat(100000),total=225,manifest={status:'fragment-required',head:'1',from:'0',to:'1',total,fingerprint:'a'.repeat(64)};
 const snapshot=()=>store.transact(canonical([w,d,'1']),'readonly',async tx=>(await tx.scan('')).filter(([k])=>!k.startsWith('fragment-stage:')));
 const before=await snapshot();let parts=0,served=0;
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  if(String(input).endsWith('epoch2-pull'))return new Response(JSON.stringify(manifest));
  assert.ok(String(input).endsWith('epoch2-commit-fragment'));
  const {offset}=JSON.parse(init.body),length=Math.min(20,total-offset),next=offset+length;
  const changes=Array.from({length},(_,i)=>({...task,id:id(16000+offset+i),notes}));
  const reply={status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total,fingerprint:manifest.fingerprint,offset,next:next===total?null:next,changes};
  assert.ok(jsonBytes(reply)<SYNC_RESPONSE_BYTES);
  served+=changes.reduce((n,r)=>n+jsonBytes(r),0);parts++;
  return new Response(JSON.stringify(reply));
 });
 await assert.rejects(createSyncEngine(repo,transport).sync(),e=>e instanceof SyncTransportError&&e.status===413&&!e.retryable);
 assert.ok(served>SYNC_FRAME_BYTES);assert.equal(parts,12);assert.deepEqual(await snapshot(),before);
}));

test('fixed snapshot retries expiration without mixing versions and closes every valid opened snapshot',async()=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const first=id(17001),second=id(17002),sid1=id(17003),sid2=id(17004);
 const rows=[{...task,id:first},{...task,id:second}];
 let opens=0,closed=[],pageCount=0;
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);
  let result;
  if(route==='epoch2-bootstrap-page')result={status:'ok',workspaceId:w,cursor:'1',rows:[rows[0]],next:first};
  else if(route==='epoch2-snapshot-open'){opens++;result={workspaceId:w,snapshotId:opens===1?sid1:sid2,cursor:String(opens),total:2}}
  else if(route==='epoch2-snapshot-page'){
   pageCount++;
   if(body.snapshotId===sid1&&body.afterId!==null)result={status:'expired',workspaceId:w,snapshotId:sid1};
   else result={status:'ok',workspaceId:w,snapshotId:body.snapshotId,cursor:String(opens),total:2,rows:[{...rows[body.afterId===null?0:1],title:'version '+opens}],next:body.afterId===null?first:null};
  }else if(route==='epoch2-snapshot-close'){closed.push(body.snapshotId);result={ok:true}}
  else throw Error('unexpected route '+route);
  return new Response(JSON.stringify(result));
 });
 const image=await transport.bootstrap();
 assert.equal(image.cursor,'2');assert.deepEqual(image.rows.map(r=>r.title),['version 2','version 2']);assert.equal(pageCount,4);assert.deepEqual(closed,[sid1,sid2]);
});

test('invalid fixed snapshot pages never publish partial images and close their snapshot',()=>use(async(repo,store)=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const snapshot=()=>store.transact(canonical([w,d,'1']),'readonly',tx=>tx.scan(''));
 const before=await snapshot(),sid=id(17100),row={...task,id:id(17101)};
 for(const invalid of ['wrong-cursor','missing-row','wrong-id','duplicate','bad-next']){
  let closed=0;
  const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
   const route=String(input).split('/').at(-1),body=JSON.parse(init.body);let response;
   if(route==='epoch2-bootstrap-page')response={status:'ok',workspaceId:w,cursor:'1',rows:[row],next:row.id};
   else if(route==='epoch2-snapshot-open')response={workspaceId:w,snapshotId:sid,cursor:'1',total:2};
   else if(route==='epoch2-snapshot-close'){closed++;response={ok:true}}
   else {
    response={status:'ok',workspaceId:w,snapshotId:invalid==='wrong-id'?id(17102):sid,cursor:invalid==='wrong-cursor'?'2':'1',total:2,rows:[row],next:invalid==='missing-row'?null:invalid==='bad-next'?id(17102):body.afterId===null?row.id:null};
   }
   return new Response(JSON.stringify(response));
  });
  await assert.rejects(async()=>repo.bootstrap(await transport.bootstrap()),/snapshot/);
  assert.equal(closed,1);assert.deepEqual(await snapshot(),before);
 }
}));

test('durable snapshot download resumes after SQLite reopen and publishes atomically with pending outbox',()=>use(async(repo,store)=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const {snapshotRows,snapshotMeta}=await import('../../src/services/v3/snapshot-stage.ts');
 const req=await repo.execute(op(18000),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'local intent'}},at);
 await repo.receiveReceipt(ack(req,'1','2'));
 const rows=[list,{...task,revision:'2',title:'local intent'},...Array.from({length:3},(_,i)=>({...task,id:id(18001+i)}))];
 const sid=id(18000),manifest={workspaceId:w,snapshotId:sid,cursor:'1',total:rows.length};
 const scoped=canonical([w,d,'1']);
 const live=()=>store.transact(scoped,'readonly',async tx=>(await tx.scan('')).filter(([k])=>!k.startsWith('snapshot-stage:')&&!k.startsWith('image:')));
 const before=await live();let mode='interrupt',opens=0,closes=0,anchors=[];
 const transport=()=>createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);let p;
  if(route==='epoch2-bootstrap-page')p={status:'ok',workspaceId:w,cursor:'1',rows:rows.slice(0,2),next:rows[1].id};
  else if(route==='epoch2-snapshot-open'){opens++;p=manifest}
  else if(route==='epoch2-snapshot-close'){closes++;p={ok:true}}
  else if(route==='epoch2-snapshot-page'){
   anchors.push(body.afterId);
   const offset=body.afterId===null?0:rows.findIndex(r=>r.id===body.afterId)+1;
   if(mode==='interrupt'&&offset>0)return new Response('{}',{status:503});
   const next=Math.min(offset+2,rows.length);
   p={status:'ok',...manifest,rows:rows.slice(offset,next),next:next===rows.length?null:rows[next-1].id};
  }else throw Error('unexpected route '+route);
  return new Response(JSON.stringify(p));
 });
 await assert.rejects(transport().bootstrapInto(repo,'1'),/503/);
 assert.deepEqual(await live(),before);
 assert.equal((await repo.snapshotProgress()).count,2);assert.equal(closes,0);
 store.close();store.reopen();
 const reopened=createV3Repository(store,scope);
 mode='resume';anchors=[];
 const failing={...reopened,async publishSnapshot(p){store.failNext();await reopened.publishSnapshot(p)}};
 // New authority head may be higher; the retained snapshot can still be resumed.
 await assert.rejects(transport().bootstrapInto(failing,'2','0'),/injected/);
 assert.deepEqual(await live(),before);
 assert.deepEqual(anchors,[rows[1].id,rows[3].id]);assert.equal(opens,1);
 assert.equal((await reopened.snapshotProgress()).complete,true);
 store.close();store.reopen();
 const finalRepo=createV3Repository(store,scope);anchors=[];
 await transport().bootstrapInto(finalRepo,'1');
 assert.deepEqual(anchors,[rows.at(-1).id]);assert.equal(opens,1);assert.equal(closes,1);
 assert.equal(await finalRepo.snapshotProgress(),null);
 assert.equal((await finalRepo.syncState()).cursor,'1');assert.equal((await finalRepo.syncState()).pendingCount,0);
 assert.deepEqual((await finalRepo.list()).sort((a,b)=>a.id.localeCompare(b.id)),rows);
 assert.equal(await store.transact(scoped,'readonly',tx=>tx.get(snapshotMeta)),undefined);
 assert.deepEqual(await store.transact(scoped,'readonly',tx=>tx.scan(snapshotRows)),[]);
}));

test('snapshot page checkpoint rolls back together with rows and fresh workspace remains uninitialized',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  const m={workspaceId:w,snapshotId:id(18100),cursor:'0',total:2};
  const first=await repo.beginSnapshot(m);
  const page={status:'ok',...m,rows:[list],next:list.id};
  store.failNext();await assert.rejects(repo.appendSnapshot(first,page),/injected/);
  assert.deepEqual(await repo.snapshotProgress(),first);
  assert.equal(await repo.isInitialized(),false);
  const next=await repo.appendSnapshot(first,page);
  await assert.rejects(repo.appendSnapshot(first,page),/stage changed/);
  assert.equal(await repo.openLocalFormat(),false);
  await assert.rejects(repo.publishSnapshot(next),/incomplete/);
  const complete=await repo.appendSnapshot(next,{status:'ok',...m,rows:[task],next:null});
  await repo.publishSnapshot(complete);
  assert.equal(await repo.isInitialized(),true);assert.deepEqual(await repo.list(),initial.rows);
  assert.equal(await repo.snapshotProgress(),null);
 }finally{store.destroy()}
});

test('image publication switches prebuilt projection, shares pending and history, and reclaims retired image in bounded batches',()=>use(async(repo,store)=>{
 const {activeImageKey,retiredImageKey,imagePrefix}=await import('../../src/services/v3/image-generation.ts');
 const scoped=canonical([w,d,'1']);
 const raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 const request=await repo.execute(op(18200),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'unsent local edit'}},at);
 const first=id(18200),m={workspaceId:w,snapshotId:first,cursor:'1',total:2};
 let p=await repo.beginSnapshot(m);
 p=await repo.appendSnapshot(p,{status:'ok',...m,rows:[list,task],next:null});
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(activeImageKey)),undefined);
 assert.equal((await repo.find(task.id)).title,'unsent local edit');
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(imagePrefix(first)+'view:'+task.id))).title,task.title);
 const before=await raw();store.failNext();
 await assert.rejects(repo.publishSnapshot(p),/injected/);assert.deepEqual(await raw(),before);
 await repo.publishSnapshot(p);
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),first);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(retiredImageKey)),undefined);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get('view:'+task.id)),undefined);
 assert.equal((await repo.find(task.id)).title,'unsent local edit');
 assert.deepEqual((await repo.syncState()).first.operation,request);
 assert.equal((await repo.syncState()).cursor,'1');
 await repo.receiveReceipt(ack(request,'2','2'));
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...task,revision:'2',title:'unsent local edit'}]});
 assert.equal((await repo.syncState()).pendingCount,0);
 const sharedBefore=(await raw()).filter(([k])=>k.startsWith('finished:')||k.startsWith('identity:')||k.startsWith('history:'));
 const second=id(18201),m2={workspaceId:w,snapshotId:second,cursor:'2',total:2};
 let p2=await repo.beginSnapshot(m2);
 p2=await repo.appendSnapshot(p2,{status:'ok',...m2,rows:[list,{...task,revision:'2',title:'unsent local edit'}],next:null});
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),first);
 await repo.publishSnapshot(p2);
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),second);
 assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan(imagePrefix(first))),[]);
 assert.deepEqual((await raw()).filter(([k])=>k.startsWith('finished:')||k.startsWith('identity:')||k.startsWith('history:')),sharedBefore);
 assert.equal((await repo.find(task.id)).title,'unsent local edit');
 assert.equal((await repo.listTasks(list.id))[0].id,task.id);
}));

test('image switch leaves durable retirement marker when cleanup fails and retries without touching active rows',()=>use(async(repo,store)=>{
 const {activeImageKey,retiredImageKey,imagePrefix}=await import('../../src/services/v3/image-generation.ts');
 const scoped=canonical([w,d,'1']);
 const sid=id(18300),m={workspaceId:w,snapshotId:sid,cursor:'0',total:2};
 let p=await repo.beginSnapshot(m);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:initial.rows,next:null});
 let injected=false;
 const failing={transact(scope,mode,fn){return store.transact(scope,mode,async t=>{
  const tx={...t,async remove(k){if(k.startsWith('confirmed:')&&!injected){injected=true;throw Error('cleanup failure')}await t.remove(k)}};
  return fn(tx);
 })}};
 const publishing=createV3Repository(failing,scope);
 await publishing.publishSnapshot(p);
 assert.equal(injected,true);assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),sid);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(retiredImageKey)),'null');
 assert.deepEqual(await repo.list(),initial.rows);
 await repo.snapshotProgress();assert.equal(await store.transact(scoped,'readonly',t=>t.get(retiredImageKey)),undefined);
 assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan('confirmed:')),[]);
 assert.equal((await store.transact(scoped,'readonly',t=>t.scan(imagePrefix(sid)+'confirmed:'))).length,2);
 assert.deepEqual(await repo.list(),initial.rows);
}));

test('prebuilt image publication avoids rewriting confirmed rows and indexes in the switch transaction',async()=>{
 const {activeImageKey,imagePrefix}=await import('../../src/services/v3/image-generation.ts');
 const store=sqliteFixture(),transactions=[];
 try{
  const instrument={transact(scope,mode,fn){return store.transact(scope,mode,async t=>{
   const stats={put:0,remove:0,switch:false,projectionWrites:0};
   const tx={...t,async put(k,v){stats.put++;if(k===activeImageKey)stats.switch=true;if(k.startsWith('image:')&&!k.endsWith(':view-derived-version'))stats.projectionWrites++;await t.put(k,v)},async remove(k){stats.remove++;await t.remove(k)}};
   const result=await fn(tx);if(mode==='readwrite')transactions.push(stats);return result;
  })}};
  const repo=createV3Repository(instrument,scope);
  const rows=[list,...Array.from({length:1000},(_,i)=>({...task,id:id(20000+i)}))],m={workspaceId:w,snapshotId:id(18400),cursor:'0',total:rows.length};
  let p=await repo.beginSnapshot(m);
  for(let i=0;i<rows.length;i+=100){
   const page=rows.slice(i,i+100);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:page,next:i+page.length===rows.length?null:page.at(-1).id});
  }
  assert.equal(await repo.isInitialized(),false);
  assert.equal((await store.transact(canonical([w,d,'1']),'readonly',t=>t.scan(imagePrefix(m.snapshotId)+'confirmed:'))).length,1001);
  transactions.length=0;
  await repo.publishSnapshot(p);
  const commit=transactions.find(t=>t.switch);
  // One version stamp put and one staged-count removal are constant-size metadata.
  assert.deepEqual(commit,{put:4,remove:2,switch:true,projectionWrites:0});
  assert.equal((await repo.list()).length,1001);
  assert.equal((await repo.listTasks(list.id,100)).length,100);
  console.log('V3_IMAGE_PUBLICATION_WRITES '+JSON.stringify({entities:rows.length,...commit}));
 }finally{store.destroy()}
});

test('active image survives a discarded candidate and direct single-page bootstrap',()=>use(async(repo,store)=>{
 const {activeImageKey,imagePrefix}=await import('../../src/services/v3/image-generation.ts');
 const scoped=canonical([w,d,'1']);
 const m={workspaceId:w,snapshotId:id(18500),cursor:'0',total:2};
 let p=await repo.beginSnapshot(m);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:initial.rows,next:null});await repo.publishSnapshot(p);
 const m2={...m,snapshotId:id(18501),cursor:'1'};
 const nextTask={...task,revision:'2',title:'new title'};
 let next=await repo.beginSnapshot(m2);
 next=await repo.appendSnapshot(next,{status:'ok',...m2,rows:[list,nextTask],next:null});
 assert.equal((await repo.find(task.id)).title,task.title);
 await repo.discardSnapshot(next);
 assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan(imagePrefix(m2.snapshotId))),[]);
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),m.snapshotId);
 assert.equal((await repo.find(task.id)).title,task.title);
 await repo.bootstrap({workspaceId:w,cursor:'1',rows:[list,nextTask]});
 assert.equal((await repo.find(task.id)).title,'new title');
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),m.snapshotId);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get('view:'+task.id)),undefined);
 await assert.rejects(repo.bootstrap(initial),/stale bootstrap/);
 assert.equal((await repo.find(task.id)).title,'new title');
}));

test('durable commit stage keeps completed frame on final transaction failure, resumes with manifest only and clears atomically',()=>use(async(repo,store)=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {fragmentMeta,fragmentRows,fragmentIds}=await import('../../src/services/v3/fragment-stage.ts');
 const request=await repo.execute(op(18600),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Durable frame'}},at);
 await repo.receiveReceipt(ack(request,'1','2'));
 const changes=[{...task,revision:'2',title:'Durable frame'}, {...task,id:id(18601)}];
 const manifest={status:'fragment-required',head:'1',from:'0',to:'1',total:2,fingerprint:'c'.repeat(64)};
 const scoped=canonical([w,d,'1']),live=()=>store.transact(scoped,'readonly',async t=>(await t.scan('')).filter(([k])=>!k.startsWith('fragment-stage:')));
 const before=await live();let offsets=[],acks=[],pulls=0;
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);
  let p;
  if(route==='epoch2-pull'){pulls++;p=body.cursor==='0'?manifest:{status:'ok',head:'1',commits:[]}}
  else if(route==='epoch2-commit-fragment'){offsets.push(body.offset);p={status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:2,fingerprint:manifest.fingerprint,offset:body.offset,next:body.offset===0?1:null,changes:[changes[body.offset]]}}
  else if(route==='epoch2-ack'){acks.push(body.cursor);p={ok:true}}
  else throw Error('unexpected '+route);
  return new Response(JSON.stringify(p));
 });
 const failing={...repo,async receiveCommit(frame){store.failNext();await repo.receiveCommit(frame)}};
 await assert.rejects(createSyncEngine(failing,transport).sync(),/injected/);
 assert.deepEqual(await live(),before);assert.deepEqual(acks,[]);assert.deepEqual(offsets,[0,1]);
 const complete=JSON.parse(await store.transact(scoped,'readonly',t=>t.get(fragmentMeta)));assert.equal(complete.offset,2);
 store.close();store.reopen();offsets=[];pulls=0;
 const reopened=createV3Repository(store,scope);await createSyncEngine(reopened,transport).sync();
 assert.deepEqual(offsets,[]);assert.equal(pulls,2);assert.deepEqual(acks,['1']);
 assert.equal((await reopened.syncState()).pendingCount,0);assert.equal((await reopened.syncState()).cursor,'1');
 assert.deepEqual(await reopened.find(task.id),changes[0]);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(fragmentMeta)),undefined);
 for(const prefix of [fragmentRows,fragmentIds])assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan(prefix)),[]);
}));

test('fragment checkpoint atomicity, immutable manifest and compaction recovery preserve accepted operation',()=>use(async(repo,store)=>{
 const {createV3Transport}=await import('../../src/services/v3/transport.ts');
 const {createSyncEngine}=await import('../../src/services/v3/sync-engine.ts');
 const {fragmentMeta,fragmentRows,fragmentIds}=await import('../../src/services/v3/fragment-stage.ts');
 const request=await repo.execute(op(18700),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Recovered'}},at);
 await repo.receiveReceipt(ack(request,'1','2'));
 const m={status:'fragment-required',head:'1',from:'0',to:'1',total:2,fingerprint:'d'.repeat(64)};
 const p=await repo.beginFragment(m),updated={...task,revision:'2',title:'Recovered'};
 const page={status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:2,fingerprint:m.fingerprint,offset:0,next:1,changes:[updated]};
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 const before=await raw();store.failNext();await assert.rejects(repo.appendFragment(p,page),/injected/);assert.deepEqual(await raw(),before);
 const next=await repo.appendFragment(p,page);await assert.rejects(repo.appendFragment(p,page),/stage changed/);
 await assert.rejects(repo.beginFragment({...m,fingerprint:'e'.repeat(64)}),/manifest changed/);
 assert.equal(next.offset,1);assert.equal((await repo.syncState()).cursor,'0');
 let acks=[];
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);let result;
  if(route==='epoch2-pull')result=body.cursor==='0'?m:{status:'ok',head:'2',commits:[]};
  else if(route==='epoch2-commit-fragment'){assert.equal(body.offset,1);result={status:'reset-required',head:'2'}}
  else if(route==='epoch2-bootstrap-page')result={status:'ok',workspaceId:w,cursor:'2',rows:[list,updated],next:null};
  else if(route==='epoch2-ack'){acks.push(body.cursor);result={ok:true}}
  else throw Error('unexpected '+route);
  return new Response(JSON.stringify(result));
 });
 await createSyncEngine(repo,transport).sync();
 assert.equal((await repo.syncState()).cursor,'2');assert.equal((await repo.syncState()).pendingCount,0);assert.deepEqual(acks,['2']);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(fragmentMeta)),undefined);
 for(const prefix of [fragmentRows,fragmentIds])assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan(prefix)),[]);
 assert.deepEqual(await repo.find(task.id),updated);
}));

test('streamed snapshot graph validation agrees with original whole-image oracle on randomized task links',async()=>{
 const {validateStagedImage}=await import('../../src/services/v3/snapshot-validation.ts');
 const {relationshipError}=await import('../../src/core/v3/task-domain.ts');
 const {jsonBytes}=await import('../../src/core/v3/sync-budget.ts');
 let seed=0x923bc1;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32};
 for(let trial=0;trial<240;trial++){
  const n=12,rows=[list,...Array.from({length:n},(_,i)=>({...task,id:id(19000+i),parentId:null,dependsOn:[]}))];
  for(let i=1;i<rows.length;i++){
   const row=rows[i];if(random()<.4&&i>1)row.parentId=rows[1+Math.floor(random()*(i-1))].id;
   if(random()<.6&&i>1)row.dependsOn=[rows[1+Math.floor(random()*(i-1))].id];
  }
  if(trial%4===1){rows[1].parentId=rows[2].id;rows[2].dependsOn=[rows[1].id]}
  if(trial%4===2)rows[1].dependsOn=[id(19999)];
  if(trial%4===3)rows[1].listId=id(19998);
  const map=new Map(rows.map(r=>[r.id,r])),visited=new Set(),oracle=rows.map(r=>relationshipError(r,k=>map.get(k),visited)).find(Boolean);
  const records=rows.flatMap(r=>[['confirmed:'+r.id,JSON.stringify(r)],['view:'+r.id,JSON.stringify(r)]]);
  records.push(['wallet:balance','0']);
  const tx={async get(k){return records.find(r=>r[0]===k)?.[1]},async scan(prefix,limit,after){assert.ok(limit<=32);return records.filter(([k])=>k.startsWith(prefix)&&(!after||k>after)).slice(0,limit)},async put(){throw Error('unexpected write')},async remove(){throw Error('unexpected remove')}};
  const p={workspaceId:w,snapshotId:id(19099),cursor:'0',total:rows.length,count:rows.length,bytes:rows.reduce((n,r)=>n+jsonBytes(r)+2,0),afterId:rows.at(-1).id,complete:true};
  if(oracle)await assert.rejects(validateStagedImage(tx,p));else await validateStagedImage(tx,p);
 }
});

test('streamed validation checks business index ownership and refuses corrupt candidate without switching',()=>use(async(repo,store)=>{
 const {imagePrefix,activeImageKey}=await import('../../src/services/v3/image-generation.ts');
 const h={kind:'habit',id:id(19100),workspaceId:w,revision:'1',name:'Habit',mode:'binary',target:1,unit:'',archived:false};
 const c={kind:'checkin',id:id(19101),workspaceId:w,revision:'1',habitId:h.id,day:'2026-12-05',amount:1};
 const m={workspaceId:w,snapshotId:id(19102),cursor:'1',total:4};
 let p=await repo.beginSnapshot(m);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:[list,task,h,c],next:null});
 const scoped=canonical([w,d,'1']),key=imagePrefix(m.snapshotId)+'confirmed-business:checkin:'+h.id+':'+c.day;
 await store.transact(scoped,'readwrite',t=>t.put(key,JSON.stringify(task.id)));
 const before=await store.transact(scoped,'readonly',t=>t.scan(''));
 await assert.rejects(repo.publishSnapshot(p),/business identity|invalid index/);
 assert.deepEqual(await store.transact(scoped,'readonly',t=>t.scan('')),before);
 assert.equal(await store.transact(scoped,'readonly',t=>t.get(activeImageKey)),undefined);
 assert.deepEqual(await repo.list(),initial.rows);
}));

test('native read cache evicts large scans but preserves staged writes, negative reads and CAS',async()=>{
 const {createV3NativeStore}=await import('../../src/services/v3/native-sqlite.ts');
 const live=new Map(Array.from({length:80},(_,i)=>['view:'+String(i).padStart(3,'0'),JSON.stringify('汉'.repeat(100000))]));
 let reads=0,version='0';
 const invoke=async(cmd,a)=>{
  if(cmd==='native_v3_read'){if(a.expected!==null&&a.expected!==version)throw Error('CAS');if(a.exact!==null)reads++;
   return {version,rows:a.exact!==null?(live.has(a.exact)?[[a.exact,live.get(a.exact)]]:[]):a.prefix===null?[]:[...live].filter(([k])=>k.startsWith(a.prefix)&&(!a.after||k>a.after)).slice(0,a.limit??Infinity)}}
  assert.equal(a.expected,version);
  for(const {key,body} of a.writes){if(body===null)live.delete(key);else live.set(key,body)}
  return version=String(Number(version)+1);
 };
 const store=createV3NativeStore('guest',invoke,'fixture-lease');
 await store.transact(canonical([w,d,'1']),'readwrite',async t=>{
  assert.equal((await t.scan('view:',80)).length,80);
  assert.equal(await t.get('view:079'),live.get('view:079'));assert.equal(reads,0);
  assert.equal(await t.get('view:000'),live.get('view:000'));assert.equal(reads,1);
  assert.equal(await t.get('view:missing'),undefined);assert.equal(reads,2);
  assert.equal(await t.get('view:missing'),undefined);assert.equal(reads,2);
  await t.put('view:000','1');assert.equal(await t.get('view:000'),'1');
  await t.remove('view:079');assert.equal(await t.get('view:079'),undefined);
 });
 assert.equal(live.get('view:000'),'1');assert.equal(live.has('view:079'),false);
});

test('session open opportunistically reclaims at most 400 retired records without network',()=>use(async(repo,store)=>{
 const {activeImageKey,retiredImageKey,imagePrefix}=await import('../../src/services/v3/image-generation.ts');
 const scoped=canonical([w,d,'1']),sid=id(19200),m={workspaceId:w,snapshotId:sid,cursor:'0',total:2};
 let p=await repo.beginSnapshot(m);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:initial.rows,next:null});
 await repo.publishSnapshot(p);
 // Synthetic inactive namespace left by a prior interrupted collector.
 const retired=id(19201),prefix=imagePrefix(retired);
 await store.transact(scoped,'readwrite',async t=>{await t.put(retiredImageKey,JSON.stringify(retired));for(let i=0;i<450;i++)await t.put(prefix+'view:'+String(i).padStart(4,'0'),'1')});
 const app=await openV3Application(store,scope,{async bootstrap(){throw Error('must open offline')}});
 assert.equal((await store.transact(scoped,'readonly',t=>t.scan(prefix))).length,50);
 assert.equal(JSON.parse(await store.transact(scoped,'readonly',t=>t.get(activeImageKey))),sid);
 assert.deepEqual(await app.find(task.id),task);await app.dispose();
 await repo.maintainLocalImages();assert.equal(await store.transact(scoped,'readonly',t=>t.get(retiredImageKey)),undefined);
 assert.deepEqual(await repo.list(),initial.rows);
}));

test('undo retention inventory is read-only, bounded and uses confirmed revision rather than optimistic view',()=>use(async(repo,store)=>{
 const first=await repo.execute(op(19301),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'First'}},at,'capture');
 await repo.receiveReceipt(ack(first,'1','2'));
 const r2={...task,revision:'2',title:'First'};await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[r2]});
 const second=await repo.execute(op(19302),{type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'Second'}},at);
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 let before=await raw(),report=await repo.inspectUndoRetention(1);
 assert.equal(report.obsolete,0);assert.equal(report.protectedCount,1);assert.equal(report.next,'1');assert.deepEqual(await raw(),before);
 await repo.receiveReceipt(ack(second,'2','3'));const r3={...r2,revision:'3',title:'Second'};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[r3]});
 before=await raw();report=await repo.inspectUndoRetention(1);
 assert.equal(report.obsolete,1);assert.equal(report.reclaimableBytes,JSON.stringify({title:'Task'}).length-4);
 const page2=await repo.inspectUndoRetention(1,report.next);assert.equal(page2.protectedCount,1);assert.equal(page2.obsolete,0);
 assert.deepEqual(await raw(),before);
 assert.equal((await repo.captureStatus(first.operationId)).phase,'confirmed');
 assert.equal((await repo.prepareUndoEdit('2')).patch.title,'First');
 await assert.rejects(repo.inspectUndoRetention(101),/invalid undo inventory limit/);
}));

test('undo inventory quantifies large obsolete patches and protects uncertain receipt evidence',async()=>{
 const store=sqliteFixture();
 try{
  const original={...task,notes:'汉'.repeat(100000)},repo=createV3Repository(store,scope);
  await repo.bootstrap({...initial,rows:[list,original]});
  const request=await repo.execute(op(19303),{type:'task.edit',id:task.id,baseRevision:'1',patch:{notes:'new'}},at);
  const next={...original,revision:'2',notes:'new'};
  await repo.receiveReceipt(ack(request,'1','2'));await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[next]});
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...next,revision:'3',title:'changed elsewhere'}]});
  const r=await repo.inspectUndoRetention();
  assert.equal(r.obsolete,1);assert.equal(r.reclaimableBytes,new TextEncoder().encode(JSON.stringify({notes:original.notes})).length-4);
  console.log('V3_UNDO_RETENTION_INVENTORY_BYTES '+r.reclaimableBytes);
  const scoped=canonical([w,d,'1']);
  // Synthetic evidence mismatch: read-only inventory must not infer safety.
  await store.transact(scoped,'readwrite',t=>t.put('finished:'+request.operationId,JSON.stringify(ack(request,'1','1'))));
  const uncertain=await repo.inspectUndoRetention();assert.equal(uncertain.obsolete,0);assert.equal(uncertain.unverified,1);assert.equal(uncertain.reclaimableBytes,0);
 }finally{store.destroy()}
});

test('staging inspection distinguishes partial and complete checkpoints without changing live or staged data',()=>use(async(repo,store)=>{
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 let report=await repo.inspectStaging();assert.equal(report.fragment.state,'absent');assert.equal(report.snapshot.state,'absent');assert.deepEqual(report.issues,[]);
 const manifest={status:'fragment-required',head:'1',from:'0',to:'1',total:2,fingerprint:'a'.repeat(64)};
 let fp=await repo.beginFragment(manifest);
 const row={...task,revision:'2',title:'Updated'},extra={...task,id:id(19400)};
 const page=(offset,changes,next)=>({status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:2,fingerprint:manifest.fingerprint,offset,changes,next});
 fp=await repo.appendFragment(fp,page(0,[row],1));
 const sm={workspaceId:w,snapshotId:id(19401),cursor:'1',total:2};
 let sp=await repo.beginSnapshot(sm);sp=await repo.appendSnapshot(sp,{status:'ok',...sm,rows:[list],next:list.id});
 let before=await raw();report=await repo.inspectStaging();
 assert.deepEqual(report.fragment,{state:'partial',checked:1,expected:1,issues:[]});
 assert.deepEqual(report.snapshot,{state:'partial',checked:1,expected:1,issues:[]});assert.deepEqual(await raw(),before);
 fp=await repo.appendFragment(fp,page(1,[extra],null));
 sp=await repo.appendSnapshot(sp,{status:'ok',...sm,rows:[row],next:null});
 store.close();store.reopen();before=await raw();report=await repo.inspectStaging();
 assert.equal(report.fragment.state,'complete');assert.equal(report.snapshot.state,'complete');assert.deepEqual(await raw(),before);
 assert.deepEqual(await repo.find(task.id),task);assert.equal((await repo.syncState()).cursor,'0');
}));

test('staging inspection reports damaged fragment identity, extra index and candidate view without exposing task content',()=>use(async(repo,store)=>{
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 const m={status:'fragment-required',head:'1',from:'0',to:'1',total:1,fingerprint:'b'.repeat(64)};
 const row={...task,revision:'2',notes:'private synthetic fixture'};
 let p=await repo.beginFragment(m);p=await repo.appendFragment(p,{status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:1,fingerprint:m.fingerprint,offset:0,next:null,changes:[row]});
 const sm={workspaceId:w,snapshotId:id(19402),cursor:'1',total:2};let s=await repo.beginSnapshot(sm);
 s=await repo.appendSnapshot(s,{status:'ok',...sm,rows:[list,row],next:null});
 await store.transact(scoped,'readwrite',async t=>{
  await t.put('fragment-stage:id:'+row.id,'1');
  await t.put('image:'+sm.snapshotId+':view:'+row.id,JSON.stringify(task));
 });
 let before=await raw(),report=await repo.inspectStaging();
 assert.deepEqual(report.fragment.issues,['fragment-identity-mismatch']);assert.deepEqual(report.snapshot.issues,['snapshot-view-mismatch']);assert.deepEqual(await raw(),before);
 assert.ok(!JSON.stringify(report).includes(row.notes));assert.ok(!JSON.stringify(report).includes(row.id));
 await store.transact(scoped,'readwrite',async t=>{await t.put('fragment-stage:id:'+row.id,'0');await t.put('fragment-stage:id:'+id(19403),'1')});
 before=await raw();report=await repo.inspectStaging();assert.deepEqual(report.fragment.issues,['fragment-extra-identity']);assert.deepEqual(await raw(),before);
}));

test('staging inspection distinguishes orphan, legacy and pointer alias conditions without repair',()=>use(async(repo,store)=>{
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 await store.transact(scoped,'readwrite',async t=>{await t.put('fragment-stage:row:0000',JSON.stringify(task));await t.put('snapshot-stage:row:'+list.id,JSON.stringify(list));await t.put('image-retired','null')});
 let before=await raw(),report=await repo.inspectStaging();
 assert.deepEqual(report.issues,['retired-pointer-aliases-live']);assert.deepEqual(report.fragment.issues,['orphan-fragment-records']);assert.deepEqual(report.snapshot.issues,['orphan-legacy-snapshot']);assert.deepEqual(await raw(),before);
 const {jsonBytes}=await import('../../src/core/v3/sync-budget.ts');
 await store.transact(scoped,'readwrite',t=>t.put('snapshot-stage:meta',JSON.stringify({workspaceId:w,snapshotId:id(19404),cursor:'1',total:2,count:1,bytes:jsonBytes(list)+2,afterId:list.id,complete:false})));
 report=await repo.inspectStaging();assert.equal(report.snapshot.state,'legacy');
 await store.transact(scoped,'readwrite',t=>t.put('fragment-stage:meta','{}'));
 report=await repo.inspectStaging();assert.deepEqual(report.fragment.issues,['fragment-checkpoint-invalid']);
}));

test('staging inspection reports stale cursor and mismatched byte and row counts',()=>use(async(repo,store)=>{
 const scoped=canonical([w,d,'1']),raw=()=>store.transact(scoped,'readonly',t=>t.scan(''));
 const m={status:'fragment-required',head:'1',from:'0',to:'1',total:1,fingerprint:'c'.repeat(64)};
 const row={...task,revision:'2',title:'Updated'};let p=await repo.beginFragment(m);
 p=await repo.appendFragment(p,{status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:1,fingerprint:m.fingerprint,offset:0,next:null,changes:[row]});
 const sm={workspaceId:w,snapshotId:id(19405),cursor:'1',total:2};let s=await repo.beginSnapshot(sm);
 s=await repo.appendSnapshot(s,{status:'ok',...sm,rows:[list,row],next:null});
 await store.transact(scoped,'readwrite',async t=>{await t.put('fragment-stage:meta',JSON.stringify({...p,bytes:p.bytes+1}));await t.put('snapshot-stage:meta',JSON.stringify({...s,bytes:s.bytes+1}))});
 let before=await raw(),r=await repo.inspectStaging();
 assert.deepEqual(r.fragment.issues,['fragment-byte-mismatch']);assert.deepEqual(r.snapshot.issues,['snapshot-checkpoint-mismatch']);assert.deepEqual(await raw(),before);
 await store.transact(scoped,'readwrite',async t=>{
  const header=JSON.parse(await t.get('meta'));await t.put('meta',JSON.stringify({...header,cursor:'2'}));
 });
 before=await raw();r=await repo.inspectStaging();assert.equal(r.fragment.state,'stale');assert.equal(r.snapshot.state,'stale');assert.deepEqual(await raw(),before);
}));

test('search signatures preserve original full scan results, ranks, paging and dynamic labels',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  const tag={kind:'tag',id:id(19501),workspaceId:w,revision:'1',name:'蓝图 ＡＢＣ'},other={...list,id:id(19502),name:'研究计划'};
  let seed=82427;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
  const titles=['中文测试','任务管理','Café','Cafe\u0301','ＡＢＣ XYZ','İstanbul','ΟΣ','😀火车','a-b-c','全角１２３','𠀀𠀁','普通任务','研究图'];
  const notes=['实验结果','详细备注','Rare needle','蓝图','ﬃ','１２３','𠀀','', '重复'];
  const rows=[list,tag,other,...Array.from({length:450},(_,i)=>({...task,id:id(19600+i),title:titles[rand(titles.length)],notes:notes[rand(notes.length)],listId:i%3===0?other.id:list.id,tagIds:i%5===0?[tag.id]:[],...(i%7===0?{start:{kind:'date',date:'2026-12-08'}}:{}),...(i%11===0?{status:'completed',completedAt:at}:i%13===0?{status:'deleted',deletedAt:at}:{})}))];
  await repo.bootstrap({...initial,rows});
  const legacy=createV3Repository({transact:(scope,mode,fn)=>store.transact(scope,mode,t=>fn({...t,get:k=>k==='view-search-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
  const all=async(r,text)=>{let token=null,ids=[],examined=0;do{const p=await r.taskPage({kind:'search',text},17,token);assert.equal(p.status,'ok');ids.push(...p.rows.map(r=>r.id));examined+=p.examined;token=p.next}while(token);return {ids,examined}};
  const queries=['中文','中试','任务','蓝图','研究 abc','café','ABC','xyz','a c','abc','2026-12','１２３','😀','𠀀','ΟΣ','İ','ffi','rare needle','详细备注','不存在zzzz',''];
  for(const q of queries){const v=await repo.catalogVersion();assert.deepEqual(await all(repo,q),await all(legacy,q),q);assert.deepEqual(await repo.searchCommands(q,'all',[],v),await legacy.searchCommands(q,'all',[],v),q)}
  // Label update is reflected immediately without touching task signatures.
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...tag,revision:'2',name:'全新标签'}]});
  assert.deepEqual(await all(repo,'全新标签'),await all(legacy,'全新标签'));
  assert.ok((await all(repo,'全新标签')).ids.length>0);
  const target=rows.find(r=>r.kind==='task'&&r.status==='pending');
  const command={type:'task.edit',id:target.id,baseRevision:target.revision,patch:{title:'罕见关键词'}};
  const op1=await repo.execute(op(19501),command,at);
  assert.ok((await all(repo,'罕见关键词')).ids.includes(target.id));
  await repo.receiveReceipt({...ack(op1,'1','2'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();
  assert.deepEqual(await all(repo,'罕见关键词'),await all(legacy,'罕见关键词'));
  assert.equal((await all(repo,'罕见关键词')).ids.length,0);
 }finally{store.destroy()}
});

test('legacy search backfill is bounded, resumable, and maintains changes behind the anchor',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),scoped=canonical([w,d,'1']);
  const rows=[list,...Array.from({length:450},(_,i)=>({...task,id:id(20200+i),title:'ordinary '+i}))];
  await repo.bootstrap({...initial,rows});
  // Emulate pre-index format using only this synthetic fixture.
  await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-search:'))await t.remove(k);await t.remove('view-search-ready')});
  assert.equal(await repo.maintainSearchIndex(),false);
  const first=rows[1];await repo.execute(op(19502),{type:'task.edit',id:first.id,baseRevision:'1',patch:{title:'回填后修改'}},at);
  store.close();store.reopen();
  store.failNext();await assert.rejects(repo.maintainSearchIndex(),/injected/);
  assert.equal(await repo.maintainSearchIndex(),false);
  assert.equal(await repo.maintainSearchIndex(),true);
  assert.equal((await repo.searchCommands('回填后修改','task',[],await repo.catalogVersion())).hits[0].entityId,first.id);
  assert.equal((await store.transact(scoped,'readonly',t=>t.scan('view-search:'))).length,450);
  assert.equal(await repo.maintainSearchIndex(),true);
 }finally{store.destroy()}
});

test('adaptive search bypasses dense signature pages and resamples without changing pagination or palette ranks',async()=>{
 const store=sqliteFixture(),scans=[];
 try{
  const wrapped={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,scan:(p,...a)=>{scans.push(p);return t.scan(p,...a)}}))};
  const repo=createV3Repository(wrapped,scope);
  const rows=[list,...Array.from({length:1050},(_,i)=>({...task,id:id(21000+i),title:i<550?'常见任务':'其他工作'}))];
  await repo.bootstrap({...initial,rows});
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k==='view-search-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
  const all=async r=>{let token=null,ids=[];do{const p=await r.taskPage({kind:'search',text:'常见任务'},50,token);ids.push(...p.rows.map(r=>r.id));token=p.next}while(token);return ids};
  scans.length=0;assert.deepEqual(await all(repo),await all(legacy));
  const searchScans=scans.filter(p=>p==='view-search:'||p==='view-active:');
  assert.equal(searchScans[0],'view-search:');assert.equal(searchScans[1],'view-active:');assert.equal(searchScans[9],'view-search:');
  scans.length=0;const v=await repo.catalogVersion();
  assert.deepEqual(await repo.searchCommands('常见任务','task',[],v),await legacy.searchCommands('常见任务','task',[],v));
  assert.ok(scans.includes('view-search:')&&scans.includes('view-active:'));
  await repo.execute(op(19503),{type:'task.edit',id:rows[1].id,baseRevision:'1',patch:{title:'更新'}},at);
  scans.length=0;await repo.taskPage({kind:'search',text:'常见任务'},50);assert.equal(scans[0],'view-search:');
 }finally{store.destroy()}
});

test('browse status partition and compact facts preserve legacy filter and time-zone results',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),tag={kind:'tag',id:id(22001),workspaceId:w,revision:'1',name:'Tag'},other={...list,id:id(22002),name:'Other'};
  const dates=[null,{kind:'date',date:'2026-12-05'},{kind:'floating',dateTime:'2026-12-06T09:00'},{kind:'instant',timestamp:'2026-12-05T23:30:00.000Z'},{kind:'zoned',dateTime:'2026-12-06T08:30',timeZone:'Asia/Tokyo',timestamp:'2026-12-05T23:30:00.000Z'},{kind:'date',date:'2026-12-09'}];
  const rows=[list,tag,other,...Array.from({length:450},(_,i)=>({...task,id:id(22100+i),title:i%4?'普通任务':'Needle',notes:i%4?'':'备注',priority:i%4,start:dates[i%dates.length],listId:i%3?list.id:other.id,tagIds:i%5?[tag.id]:[],...(i%7===0?{status:'completed',completedAt:at}:i%13===0?{status:'deleted',deletedAt:at}:{})}))];
  await repo.bootstrap({...initial,rows});
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k==='view-browse-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
  const all=async(r,q,token=null)=>{let ids=[];do{const p=await r.taskPage(q,17,token);assert.equal(p.status,'ok');ids.push(...p.rows.map(x=>x.id));token=p.next}while(token);return ids};
  const base={kind:'browse',view:'all',day:'2026-12-06',timeZone:'UTC',text:'',priority:null,listId:null,tagId:null};
  for(const zone of ['UTC','Asia/Tokyo','America/Los_Angeles'])for(const view of ['all','today','overdue','upcoming','someday','completed','recurring']){
   const q={...base,view,timeZone:zone};assert.deepEqual(await all(repo,q),await all(legacy,q),JSON.stringify(q));
  }
  for(const q of [{...base,priority:3},{...base,tagId:tag.id,text:'普通'},{...base,listId:other.id,view:'completed'},{...base,text:'Needle',view:'today'}])assert.deepEqual(await all(repo,q),await all(legacy,q));
  // A fallback token can cross over to the new partition because ordering
  // and lifecycle anchor are retained even when the anchor has other status.
  const first=await legacy.taskPage({...base,view:'completed'},17);
  assert.deepEqual([...first.rows.map(x=>x.id),...await all(repo,{...base,view:'completed'},first.next)],await all(legacy,{...base,view:'completed'}));
  const target=rows.find(r=>r.kind==='task'&&r.status==='pending'&&r.priority===0);
  const req=await repo.execute(op(19504),{type:'task.edit',id:target.id,baseRevision:'1',patch:{priority:3}},at);
  assert.ok((await all(repo,{...base,priority:3})).includes(target.id));
  await repo.receiveReceipt({...ack(req,'0','2'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();
  assert.deepEqual(await all(repo,{...base,priority:3}),await all(legacy,{...base,priority:3}));
  const completed={...target,revision:'2',status:'completed',completedAt:at};
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[completed]});
  assert.ok((await all(repo,{...base,view:'completed'})).includes(target.id));
  assert.deepEqual(await all(repo,base),await all(legacy,base));
 }finally{store.destroy()}
});

test('browse backfill is atomic, resumable and consistent with live index maintenance',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),scoped=canonical([w,d,'1']);
  const rows=[list,...Array.from({length:450},(_,i)=>({...task,id:id(22600+i),priority:0}))];
  await repo.bootstrap({...initial,rows});
  await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-browse:'))await t.remove(k);await t.remove('view-browse-ready')});
  assert.equal(await repo.maintainBrowseIndex(),false);
  const target=rows[1];await repo.execute(op(19505),{type:'task.edit',id:target.id,baseRevision:'1',patch:{priority:3}},at);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainBrowseIndex(),/injected/);
  assert.equal(await repo.maintainBrowseIndex(),false);assert.equal(await repo.maintainBrowseIndex(),true);
  const q={kind:'browse',view:'all',day:'2026-12-06',timeZone:'UTC',text:'',priority:3,listId:null,tagId:null};
  assert.equal((await repo.taskPage(q,50)).rows[0].id,target.id);
  assert.equal((await store.transact(scoped,'readonly',t=>t.scan('view-browse:'))).length,450);
 }finally{store.destroy()}
});

test('planning month buckets preserve overlap, ordering and continuation across time zones',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),other={...list,id:id(23001),name:'Other'};
  const date=date=>({kind:'date',date}),instant=timestamp=>({kind:'instant',timestamp}),floating=dateTime=>({kind:'floating',dateTime});
  const patterns=[
   {start:null,deadline:null},
   {start:date('2025-01-01')},
   {start:date('2026-12-05'),deadline:date('2026-12-09')},
   {start:date('2026-11-20'),deadline:date('2027-01-08')},
   {start:date('2025-01-01'),deadline:date('2028-01-01')},
   {start:date('2026-12-09'),deadline:date('2026-12-06')},
   {deadline:date('2026-12-06')},
   {start:instant('2026-12-05T23:30:00.000Z'),durationMinutes:180},
   {start:floating('2026-12-05T23:30'),durationMinutes:180},
   {start:date('2026-11-01'),taskPeriod:{start:'2026-12-01',end:'2027-01-01'}},
   {plan:{minutes:null,segments:[{id:id(23002),dateTime:'2026-12-06T09:00',minutes:60}],locked:false}},
   {start:instant('2026-12-31T23:30:00.000Z'),durationMinutes:10080},
  ];
  const rows=[list,other,...Array.from({length:451},(_,i)=>({...task,id:id(23100+i),listId:i%3?list.id:other.id,...patterns[i%patterns.length],...(i%7===0?{status:'completed',completedAt:at}:i%13===0?{status:'deleted',deletedAt:at}:{})}))];
  const pairs=[
   [date('2025-01-01'),date('2025-01-02')],
   [date('2026-12-05'),date('2026-12-06')],
   [date('2026-12-06'),date('2026-12-07')],
   [date('2026-11-20'),date('2027-01-08')],
   [date('2020-01-01'),date('2030-01-01')],
   [instant('2026-12-05T23:00:00.000Z'),instant('2026-12-06T00:00:00.000Z')],
   [floating('2026-12-05T23:00'),floating('2026-12-06T00:00')],
  ];
  for(let i=0;i<240;i++){const [start,end]=pairs[i%pairs.length];rows.push({kind:'calendar',id:id(24000+i),workspaceId:w,revision:'1',title:'Event '+i,start,end,archived:i%11===0})}
  await repo.bootstrap({...initial,rows});
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k==='view-plan-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
  const all=async(r,q,token=null)=>{let tasks=[],events=[],pages=0;do{const p=await r.planningPage(q,token);assert.equal(p.status,'ok');tasks.push(...p.tasks.map(x=>x.id));events.push(...p.events.map(x=>x.id));token=p.next;assert.ok(++pages<30)}while(token);return {tasks,events}};
  for(const timeZone of ['UTC','Asia/Tokyo','America/Los_Angeles'])for(const mode of ['day','week','month','timeline','board','matrix']){
   const q={mode,day:'2026-12-06',timeZone,listId:null};assert.deepEqual(await all(repo,q),await all(legacy,q),JSON.stringify(q));
  }
  const q={mode:'month',day:'2026-12-06',timeZone:'Asia/Tokyo',listId:list.id};
  assert.deepEqual(await all(repo,q),await all(legacy,q));
  const p=await legacy.planningPage(q),tail=await all(repo,q,p.next),whole=await all(legacy,q);
  assert.deepEqual([...p.tasks.map(r=>r.id),...tail.tasks],whole.tasks);assert.deepEqual([...p.events.map(r=>r.id),...tail.events],whole.events);
  const target=rows.find(r=>r.kind==='task'&&r.status==='pending'&&r.start===null&&r.deadline===null);
  const req=await repo.execute(op(23001),{type:'task.schedule',id:target.id,baseRevision:'1',start:date('2026-12-06'),deadline:null,durationMinutes:30},at);
  assert.ok((await all(repo,{...q,listId:null})).tasks.includes(target.id));
  await repo.receiveReceipt({...ack(req,'0','2'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();
  assert.deepEqual(await all(repo,{...q,listId:null}),await all(legacy,{...q,listId:null}));
 }finally{store.destroy()}
});

test('planning index backfill rolls back and resumes with concurrent edits, wide spans and deduplication',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),scoped=canonical([w,d,'1']),date=date=>({kind:'date',date});
  const rows=[list,...Array.from({length:250},(_,i)=>({...task,id:id(25000+i),start:date('2026-11-30'),deadline:date('2027-01-02')}))];
  await repo.bootstrap({...initial,rows});
  await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-plan:'))await t.remove(k);await t.remove('view-plan-ready')});
  assert.equal(await repo.maintainPlanningIndex(),false);
  const target=rows[1];await repo.execute(op(23002),{type:'task.schedule',id:target.id,baseRevision:'1',start:date('2026-12-01'),deadline:date('2030-01-01'),durationMinutes:30},at);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainPlanningIndex(),/injected/);
  assert.equal(await repo.maintainPlanningIndex(),false);assert.equal(await repo.maintainPlanningIndex(),true);
  const q={mode:'month',day:'2026-12-06',timeZone:'UTC',listId:null};
  let token=null,ids=[];do{const p=await repo.planningPage(q,token);ids.push(...p.tasks.map(x=>x.id));token=p.next}while(token);
  assert.equal(ids.length,250);assert.equal(new Set(ids).size,250);
  const keys=await store.transact(scoped,'readonly',t=>t.scan('view-plan:task:wide:'));assert.equal(keys.length,1);assert.equal(JSON.parse(keys[0][1]),target.id);
 }finally{store.destroy()}
});

test('incrementally maintained statistics facts equal full entity oracle through edits and rollback',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const habit={kind:'habit',id:id(26001),workspaceId:w,revision:'1',name:'Water',mode:'quantity',target:8,unit:'cup',archived:false};
  const tasks=Array.from({length:450},(_,i)=>({...task,id:id(26100+i),title:'统计 '+i,notes:'unneeded notes '.repeat(100),start:i%2?{kind:'date',date:'2026-12-05'}:null,points:i%4,status:i%3===0?'completed':'pending',completedAt:i%3===0?'2026-12-05T10:00:00.000Z':null,updatedAt:i%3===0?'2026-12-05T10:00:00.000Z':at}));
  const focuses=Array.from({length:230},(_,i)=>({...{kind:'focus',id:id(27000+i),workspaceId:w,revision:'1',taskId:tasks[i].id,ownerDeviceId:d,startedAt:i%2?'2025-01-01T00:00:00.000Z':'2026-12-04T10:00:00.000Z',endedAt:i%2?'2025-01-01T00:30:00.000Z':'2026-12-04T10:30:00.000Z'},status:i%5===0?'cancelled':'finished'}));
  const checkins=[{kind:'checkin',id:id(28001),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-05',amount:6,targetAtRecord:6,targetRevision:'1'},{kind:'checkin',id:id(28002),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-06',amount:6}];
  await repo.bootstrap({...initial,rows:[list,habit,...tasks,...focuses,...checkins]});
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>['view-stat-ready','view-review-ready'].includes(k)?Promise.resolve(undefined):t.get(k)}))},scope);
  const compare=async(today='2026-12-06')=>{const v=await repo.catalogVersion(),actual=await repo.statisticsWorkspace(today,zone,v);assert.deepEqual(actual,await legacy.statisticsWorkspace(today,zone,v));return actual};
  let reads=0,factReads=0,legacyReview=false;
  const measured=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>{if(legacyReview&&['view-stat-ready','view-review-ready'].includes(k))return Promise.resolve(undefined);if(k.startsWith('view:'))reads++;return t.get(k)},scan:async(prefix,...args)=>{const r=await t.scan(prefix,...args);if(prefix==='view-stat:focus:'||prefix==='view-stat:checkin:')factReads+=r.length;return r}}))},scope);
  const review=async(today='2026-12-06')=>{const v=await repo.catalogVersion(),period={since:'2026-12-05',until:today},previous={since:'2026-12-03',until:'2026-12-04'};reads=0;factReads=0;legacyReview=false;const actual=await measured.reviewModel(period,previous,today,zone,v),narrow=reads,compact=factReads;legacyReview=true;reads=0;assert.deepEqual(await measured.reviewModel(period,previous,today,zone,v),actual);const wide=reads;legacyReview=false;return {actual,narrow,wide,compact}};
  const r=await review();assert.equal(r.narrow,152);assert.equal(r.wide,684);assert.equal(r.compact,186);console.log('V3_REVIEW_ENTITY_READS indexed='+r.narrow+' fallback='+r.wide+' compact='+r.compact);
  const first=await compare();assert.equal(first.data.tasks.length,450);assert.deepEqual(first.data.habits[0].days,['2026-12-05']);assert.ok(first.data.forecastSessions.some(s=>s.startedAt.startsWith('2025')));
  await compare('2026-12-07');await review('2026-12-07');
  const target=tasks[1],req=await repo.execute(op(26001),{type:'task.edit',id:target.id,baseRevision:'1',patch:{title:'乐观修改',notes:'not a statistic'}},at);
  assert.equal((await compare()).data.tasks.find(r=>r.id===target.id).title,'乐观修改');await review();
  await repo.receiveReceipt({...ack(req,'0','2'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();assert.equal((await compare()).data.tasks.find(r=>r.id===target.id).title,target.title);await review();
  const next={...target,revision:'2',status:'completed',completedAt:'2026-12-05T10:00:00.000Z',updatedAt:'2026-12-05T10:00:00.000Z',points:20};
  store.failNext();await assert.rejects(repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[next]}),/injected/);await compare();
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[next,{...habit,revision:'2',target:6}]});
  const updated=await compare();assert.equal(updated.data.tasks.find(r=>r.id===target.id).status,'completed');assert.deepEqual(updated.data.habits[0].days,['2026-12-05','2026-12-06']);
  const scoped=canonical([w,d,'1']),facts=await store.transact(scoped,'readonly',t=>t.scan('view-stat:'));
  assert.ok(!facts.some(([,raw])=>raw.includes('unneeded notes')));assert.equal(facts.filter(([k])=>k.startsWith('view-stat:focus:')).length,184);await review();
  const controller=new AbortController();let aborted=false;
  const cancelling=createV3Repository({transact:async(s,m,fn)=>{let scanned=false;const result=await store.transact(s,m,t=>fn({...t,scan:(prefix,...args)=>{if(prefix==='view-stat:focus:')scanned=true;return t.scan(prefix,...args)}}));if(scanned&&!aborted){aborted=true;controller.abort()}return result}},scope);
  const version=await repo.catalogVersion(),period={since:'2026-12-05',until:'2026-12-06'},previous={since:'2026-12-03',until:'2026-12-04'};
  await assert.rejects(cancelling.reviewModel(period,previous,'2026-12-06',zone,version,controller.signal),/abort/i);assert.equal(aborted,true);
 }finally{store.destroy()}
});

test('statistics fact backfill preserves reports and version fencing during incremental upgrade',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope),scoped=canonical([w,d,'1']),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tasks=Array.from({length:250},(_,i)=>({...task,id:id(28100+i),title:'Old '+i}));
  await repo.bootstrap({...initial,rows:[list,...tasks]});
  await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-stat:'))await t.remove(k);await t.remove('view-stat-ready')});
  assert.equal(await repo.maintainStatisticsIndex(),false);
  const target=tasks[0];await repo.execute(op(26002),{type:'task.edit',id:target.id,baseRevision:'1',patch:{title:'Changed behind anchor'}},at);
  const v=await repo.catalogVersion(),fallback=await repo.statisticsWorkspace('2026-12-06',zone,v);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainStatisticsIndex(),/injected/);
  assert.equal(await repo.maintainStatisticsIndex(),false);assert.equal(await repo.maintainStatisticsIndex(),true);
  assert.deepEqual(await repo.statisticsWorkspace('2026-12-06',zone,v),fallback);
  assert.equal((await store.transact(scoped,'readonly',t=>t.scan('view-stat:task:'))).length,250);
  let reads=0;
  const changing=createV3Repository({transact:async(s,m,fn)=>{const result=await store.transact(s,m,fn);if(m==='readonly'&&++reads===2)await repo.execute(op(26003),{type:'task.edit',id:tasks[1].id,baseRevision:'1',patch:{title:'New view'}},at);return result}},scope);
  await assert.rejects(changing.statisticsWorkspace('2026-12-06',zone,v),/view-changed/);
 }finally{store.destroy()}
});


test('contextual capture preserves list defaults while honoring today, tag and applied priority',async()=>{
 const {captureTaskCommand,saveCaptureDefaults}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const prefs=memoryPreferences(),tagId=id(28901),tid=id(28902);
 saveCaptureDefaults(prefs,list.id,{duration:45,priority:1,points:7,date:'tomorrow'});
 const now=Date.parse('2026-12-05T00:00:00.000Z');
 const plain=captureTaskCommand(prefs,list.id,'2026-12-05',tid,'Plain',()=>id(28903),now);
 assert.equal(plain.initial.startDate,'2026-12-06');
 const c=captureTaskCommand(prefs,list.id,'2026-12-05',tid,'Context',()=>id(28903),now,{today:true,tagId,priority:3});
 assert.equal(c.listId,list.id);assert.equal(c.priority,3);assert.deepEqual(c.initial,{durationMinutes:45,points:7,startDate:'2026-12-05',tagIds:[tagId]});
 const empty=captureTaskCommand(memoryPreferences(),list.id,'2026-12-05',tid,'Today',()=>id(28903),now,{today:true});
 assert.equal(empty.initial.startDate,'2026-12-05');assert.equal(empty.initial.durationMinutes,30);
});

test('single capture uses the existing parser, explicit context precedence and literal fallback',()=>use(async(repo,store)=>{
 const {singleCapturePreview,singleCaptureCommand,captureTaskCommand,saveCaptureDefaults}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const prefs=memoryPreferences(),today='2026-12-05',now=Date.parse('2026-12-04T00:00:00.000Z');
 const tag={kind:'tag',id:id(28920),workspaceId:w,revision:'1',name:'Capture'};
 const group={kind:'section',id:id(28921),workspaceId:w,revision:'1',name:'Capture group',listId:list.id};
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,tag,group]});
 saveCaptureDefaults(prefs,list.id,{duration:45,priority:1,points:7,date:'tomorrow',sectionId:group.id,reminderTime:'20:00'});
 const ctx={today:true,tagId:tag.id,priority:2};
 const p=singleCapturePreview(prefs,list.id,today,'明天下午3点整理项目文档 !3 积分2',now,ctx);
 assert.equal(p.error,'');assert.equal(p.parsed.title,'整理项目文档');assert.equal(p.priority,3);
 assert.deepEqual(p.initial,{durationMinutes:45,points:2,startDate:null,sectionId:group.id,tagIds:[tag.id],start:{kind:'floating',dateTime:'2026-12-06T15:00'}});
 assert.ok(p.reminder);
 const c=singleCaptureCommand(list.id,id(28922),p,()=>id(28923));
 assert.equal(c.type,'transaction.apply');
 store.failNext();await assert.rejects(repo.execute(op(28922),c,at),/injected/);assert.equal(await repo.find(id(28922)),undefined);assert.equal(await repo.find(id(28923)),undefined);
 await repo.execute(op(28922),c,at);
 const r=await repo.find(id(28922));assert.equal(r.title,p.parsed.title);assert.equal(r.priority,3);assert.deepEqual(r.start,p.initial.start);assert.deepEqual(r.tagIds,[tag.id]);assert.equal(r.sectionId,group.id);assert.equal((await repo.find(id(28923))).taskId,r.id);
 const relative=singleCapturePreview(prefs,list.id,today,'阅读 !2',now,ctx);
 assert.equal(relative.initial.startDate,today);
 const raw=captureTaskCommand(prefs,list.id,today,id(28924),'明天下午3点整理项目文档 !3',()=>id(28925),now,ctx);
 assert.equal(raw.commands[0].title,'明天下午3点整理项目文档 !3');assert.equal(raw.commands[0].priority,2);assert.equal(raw.commands[0].initial.startDate,today);
 for(const text of ['明天的计划','明天下午3点99分整理','明天下午3点到4点会议','明天下午13点整理','明天上午12点开会','明天晚上12点开会','明天中午9点开会','a'.repeat(800)])assert.equal(singleCapturePreview(prefs,list.id,today,text,now,ctx),null,text);
 for(const [text,time,title] of [['明天下午3点半整理','15:30','整理'],['后天上午9点05分阅读','09:05','阅读'],['今天凌晨1点检查','01:00','检查'],['整理 09:30 !3','09:30','整理']]){
  const value=singleCapturePreview(prefs,list.id,today,text,now,ctx);assert.equal(value.parsed.time,time);assert.equal(value.parsed.title,title);
 }
 const empty=singleCapturePreview(prefs,list.id,today,'明天 !3',now,ctx);assert.ok(empty.error);assert.throws(()=>singleCaptureCommand(list.id,id(28926),empty,()=>id(28927)),/标题为空/);
 assert.notDeepEqual(singleCapturePreview(prefs,list.id,today,'阅读 明天',now,ctx),singleCapturePreview(prefs,list.id,'2026-12-06','阅读 明天',now,ctx));
 assert.equal(singleCapturePreview(prefs,list.id,today,'阅读 明天',Date.parse('2026-12-09T00:00:00Z'),ctx).reminder,null);
}));

test('next action page resolves dependencies beyond the scanned page and fences stale continuation',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const complete={...task,id:id(99),status:'completed',completedAt:at};
  const pending={...task,id:id(100),title:'Pending dependency'};
  const rows=[{...task,dependsOn:[complete.id]},{...task,id:id(3),dependsOn:[pending.id]},...Array.from({length:50},(_,i)=>({...task,id:id(10+i)})),complete,pending];
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...rows]});
  const q={kind:'browse',view:'all',day:'2026-12-09',timeZone:'Asia/Tokyo',text:'',priority:null,listId:null,tagId:null};
  const version=(await repo.taskWorkspace(q)).viewVersion;
  const page=await repo.nextActionPage(q,version);
  assert.equal(page.status,'ok');assert.ok(page.next);assert.equal(page.facts.length,50);
  assert.deepEqual(page.facts.find(f=>f.task.id===id(2)).blockers,[]);
  assert.deepEqual(page.facts.find(f=>f.task.id===id(3)).blockers,[pending.id]);
  const listPage=await repo.taskWorkspace(q);assert.equal(listPage.rowBlocked[id(2)],false);assert.equal(listPage.rowBlocked[id(3)],true);
  await repo.execute(op(99),{type:'task.complete',id:pending.id,baseRevision:'1'},at);
  assert.equal((await repo.nextActionPage(q,version,page.next)).status,'restart');
  const fresh=await repo.taskWorkspace(q);
  assert.equal((await repo.nextActionPage(q,fresh.viewVersion)).facts.find(f=>f.task.id===id(3)).blockers.length,0);
 }finally{store.destroy()}
});

test('execution hold persists independently of dates and reminders; confirmed history tracks change',()=>use(async(repo,store)=>{
 const hold={kind:'waiting',date:'2026-12-09',reason:'等待回复'};
 const command={type:'task.patch',id:task.id,baseRevision:'1',patch:{executionHold:hold}};
 for(const executionHold of [{...hold,reason:''},{...hold,date:'2026-02-30'},{...hold,extra:true},{...hold,kind:'done'}]){
  assert.throws(()=>validateCommand({...command,patch:{executionHold}}),/execution hold/);
 }
 store.failNext();await assert.rejects(repo.execute(op(29001),command,at),/injected/);
 assert.equal((await repo.find(task.id)).executionHold,undefined);
 const req=await repo.execute(op(29001),command,at);
 store.close();store.reopen();const reopened=createV3Repository(store,scope);
 assert.deepEqual((await reopened.find(task.id)).executionHold,hold);
 const after={...task,revision:'2',executionHold:hold};
 await reopened.receiveReceipt(ack(req,'1','2'));
 await reopened.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[after]});
 assert.deepEqual(await reopened.find(task.id),after);
 const act=await reopened.taskActivityPage(task.id,await reopened.catalogVersion());
 assert.ok(act.items.some(i=>i.types.includes('task.executionHold')));
 assert.ok(act.observed.some(i=>i.fields.includes('executionHold')));
 await reopened.execute(op(29002),{...command,baseRevision:'2',patch:{executionHold:null}},at);
 const cleared=await reopened.find(task.id);
 assert.equal(cleared.executionHold,undefined);assert.deepEqual(cleared.start,task.start);assert.deepEqual(cleared.deadline,task.deadline);assert.equal(cleared.durationMinutes,task.durationMinutes);
}));

test('R3 capacity separates past free time, current plans, saved focus and missed tasks safely',async()=>{const store=sqliteFixture(),repo=createV3Repository(store,scope);try{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const date='2026-12-07',zone=Intl.DateTimeFormat().resolvedOptions().timeZone,clock=new Date(date+'T12:00').toISOString();
 const floating=dateTime=>({kind:'floating',dateTime});
 const timed=(n,time,extra={})=>({...task,id:id(n),title:'R3 '+n,start:floating(date+'T'+time),durationMinutes:30,...extra});
 const missed=timed(30001,'09:00'),worked=timed(30002,'09:30'),waiting=timed(30003,'10:00',{executionHold:{kind:'waiting',date,reason:'Reply'}}),snoozed=timed(30004,'10:30',{executionHold:{kind:'snoozed',date:'2026-12-08',reason:''}}),ongoing=timed(30005,'11:50'),future=timed(30006,'14:00'),done=timed(30007,'11:00',{status:'completed',completedAt:clock,updatedAt:clock}),carry=timed(30008,'23:30',{durationMinutes:90,plan:{minutes:90,locked:true,segments:[]}}),untimed={...task,id:id(30009),start:{kind:'date',date},durationMinutes:45};
 const focus=(n,taskId,start,end,extra={})=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt:new Date(start).toISOString(),endedAt:new Date(end).toISOString(),status:'finished',...extra});
 const session=focus(30010,worked.id,date+'T09:30',date+'T10:00',{clock:{pausedAt:null,pausedMs:600000,changedAt:new Date(date+'T09:50').toISOString()}});
 const unbound=focus(30011,null,date+'T11:00',date+'T11:15');
 const cancelled=focus(30012,missed.id,date+'T08:00',date+'T08:15',{status:'cancelled'});
 await repo.bootstrap({...initial,rows:[list,missed,worked,waiting,snoozed,ongoing,future,done,carry,untimed,session,unbound,cancelled]});
 const q={date,days:3,zone,week:defaultWeek()},v=await repo.catalogVersion(),model=await repo.weeklyPlanning(q,v,Date.parse(clock));
 const first=model.budgets[0];
 assert.equal(first.currentTimedMinutes,240);
 assert.equal(model.budgets[1].currentTimedMinutes,60);
 assert.equal(first.datedEstimateMinutes,45);
 assert.equal(first.recordedFocusMinutes,35);assert.equal(first.unboundFocusMinutes,15);
 assert.equal(first.futureFree,310);
 assert.ok(first.budget.remaining>first.futureFree);
 assert.deepEqual(model.proposal.map(r=>[r.id,r.reason,r.to]),[[missed.id,'missed','12:20']]);
 assert.equal((await repo.find(missed.id)).start.dateTime,date+'T09:00');
 await repo.executeWeeklyReflow(q,model.proposal,v,op(30001),clock);
 assert.equal((await repo.find(missed.id)).start.dateTime,date+'T12:20');
 for(const r of [worked,waiting,snoozed,ongoing,future,done,carry])assert.deepEqual(await repo.find(r.id),r);
}finally{store.destroy()}});

test('R3 smart planning and review respect active execution holds without blocking expired snoozes',async()=>{const store=sqliteFixture(),repo=createV3Repository(store,scope);try{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const date='2026-12-07',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const waiting={...task,id:id(30101),start:{kind:'date',date},executionHold:{kind:'waiting',date:'2026-12-06',reason:'Reply'}};
 const snoozed={...task,id:id(30102),start:{kind:'date',date},executionHold:{kind:'snoozed',date:'2026-12-08',reason:''}};
 const expired={...task,id:id(30103),start:{kind:'date',date},executionHold:{kind:'snoozed',date,reason:''}};
 const multi={...task,id:id(30104),start:{kind:'floating',dateTime:date+'T15:00'},plan:{minutes:30,segments:[{id:id(30105),dateTime:date+'T16:00',minutes:30}],locked:false}};
 await repo.bootstrap({...initial,rows:[list,waiting,snoozed,expired,multi]});
 const v=await repo.catalogVersion(),model=await repo.smartPlanning({date,days:1,zone,week:defaultWeek(),split:true,reserve:0,includeBacklog:true,listId:null},v,+new Date(date+'T08:00'));
 assert.deepEqual(model.placements.map(r=>r.id),[expired.id]);
 assert.match(model.skipped.find(r=>r.id===waiting.id).reason,/待跟进/);
 assert.match(model.skipped.find(r=>r.id===snoozed.id).reason,/暂缓/);
 const review=await repo.reviewModel({since:date,until:date},{since:'2026-12-06',until:'2026-12-06'},date,zone,v);
 assert.deepEqual(review.commands.map(r=>r.id),[expired.id]);
}finally{store.destroy()}});

test('R3 immutable daily baseline is version fenced, atomic and compares only observed completion and post-capture focus',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const date='2026-12-07',zone=Intl.DateTimeFormat().resolvedOptions().timeZone,stamp=time=>new Date(date+'T'+time).toISOString(),capture=stamp('09:00'),doneAt=stamp('11:00');
  const planned={...task,start:{kind:'floating',dateTime:date+'T10:00'},durationMinutes:60,plan:{minutes:45,segments:[{id:id(30210),dateTime:date+'T14:00',minutes:15}],locked:false}};
  const missing={...task,id:id(30201),start:{kind:'date',date},durationMinutes:30},unfinished={...task,id:id(30202),start:{kind:'date',date},durationMinutes:20};
  const doneBefore={...task,id:id(30203),start:{kind:'date',date},status:'completed',completedAt:stamp('08:00'),updatedAt:stamp('08:00')};
  const future={...task,id:id(30204),start:{kind:'date',date:'2026-12-08'}};
  await repo.bootstrap({...initial,rows:[list,planned,missing,unfinished,doneBefore,future]});
  const v=await repo.catalogVersion();
  await assert.rejects(repo.freezePlanBaseline('2026-12-06',zone,v,capture),/当天计划/);
  store.failNext();await assert.rejects(repo.freezePlanBaseline(date,zone,v,capture),/injected/);
  assert.equal(await repo.catalogVersion(),v);
  const period={since:date,until:date},prior={since:'2026-12-06',until:'2026-12-06'};
  assert.equal((await repo.reviewModel(period,prior,date,zone,v)).baseline,null);
  const base=await repo.freezePlanBaseline(date,zone,v,capture);
  assert.deepEqual(base.tasks.map(r=>r.id),[planned.id,missing.id,unfinished.id]);
  assert.equal(base.viewVersion,v);assert.equal(base.cursor,'0');
  const peer=createV3Repository(store,scope),next=await peer.catalogVersion();
  await assert.rejects(peer.freezePlanBaseline(date,zone,v,capture),/view-changed/);
  await assert.rejects(peer.freezePlanBaseline(date,zone,next,capture),/不可覆盖/);
  const done={...planned,revision:'2',status:'completed',completedAt:doneAt,updatedAt:doneAt,start:{kind:'date',date:'2026-12-08'},durationMinutes:120};
  const removed={...missing,revision:'2',status:'deleted',deletedAt:doneAt,updatedAt:doneAt};
  const focus=(n,start,end,extra={})=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId:planned.id,ownerDeviceId:d,startedAt:stamp(start),endedAt:stamp(end),status:'finished',...extra});
  const session=focus(30211,'09:30','10:00',{clock:{pausedAt:null,pausedMs:600000,changedAt:stamp('09:50')}});
  const before=focus(30212,'08:30','09:10'),after=focus(30213,'11:00','11:30'),cancelled=focus(30214,'10:00','10:20',{status:'cancelled'});
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[done,removed,session,before,after,cancelled]});
  store.close();store.reopen();
  const reopened=createV3Repository(store,scope),version=await reopened.catalogVersion();
  const result=await reopened.reviewModel(period,prior,'2026-12-08',zone,version),b=result.baseline;
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>['view-stat-ready','view-review-ready'].includes(k)?Promise.resolve(undefined):t.get(k)}))},scope);assert.deepEqual(await legacy.reviewModel(period,prior,'2026-12-08',zone,version),result);
  assert.deepEqual(b.baseline,base);assert.equal(b.planned,3);assert.equal(b.plannedMinutes,110);
  assert.equal(b.completed,1);assert.equal(b.changed,1);assert.equal(b.missing,1);
  assert.equal(b.matched,1);assert.equal(b.estimated,60);assert.equal(b.recorded,20);assert.equal(b.bias,-40);
  assert.equal(b.rows.find(r=>r.original.id===unfinished.id).focusMinutes,null);
  assert.equal(b.rows.find(r=>r.original.id===planned.id).current.durationMinutes,120);
  assert.match(result.r.notes.join(' '),/计划基线冻结于/);
  assert.equal(result.r.notes.filter(n=>n.includes('本机计划基线覆盖 1/1 天')).length,1);
  const past=await reopened.reviewModel(prior,{since:'2026-12-05',until:'2026-12-05'},date,zone,version);
  assert.equal(past.baseline,null);assert.match(past.baselineBlocked,/不能补录/);
  assert.equal(past.r.notes.filter(n=>n.includes('本机计划基线覆盖 0/1 天')).length,1);
  assert.equal((await reopened.status()).pending.length,0);
 }finally{store.destroy()}
});

test('单日完整回顾保留异时区说明，使用本地覆盖数且不套用其他时区的冻结任务',()=>use(async(repo,store)=>{
 const date='2027-02-01',zone=overviewZone(),other=zone==='UTC'?'Asia/Tokyo':'UTC',version=await repo.catalogVersion();
 const foreign={format:1,date,zone:other,capturedAt:date+'T04:00:00.000Z',cursor:'0',viewVersion:version,tasks:[]};
 await store.transact(canonical([w,d,'1']),'readwrite',t=>t.put('plan-baseline:'+date,JSON.stringify(foreign)));
 const model=await repo.reviewModel({since:date,until:date},{since:'2027-01-31',until:'2027-01-31'},date,zone,version);
 assert.equal(model.baseline,null);assert.equal(model.baselinePeriod.frozen,0);
 assert.equal(model.r.notes.filter(n=>n.includes('本机计划基线覆盖 0/1 天')&&n.includes('其他时区')).length,1);
 assert.match(model.baselineBlocked,/时区/);
}));

test('R3 plan baseline rejects optimistic state and does not overwrite concurrent freeze',()=>use(async(repo,store)=>{
 const date='2026-12-07',zone=Intl.DateTimeFormat().resolvedOptions().timeZone,at=new Date(date+'T09:00').toISOString();
 await repo.execute(op(30300),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'pending'}},at);
 const v=await repo.catalogVersion();
 await assert.rejects(repo.freezePlanBaseline(date,zone,v,at),/同步待确认/);
 const r=await repo.reviewModel({since:date,until:date},{since:'2026-12-06',until:'2026-12-06'},date,zone,v);
 assert.equal(r.baseline,null);assert.match(r.baselineBlocked,/同步待确认/);
}));

test('R3 relative reminder follows schedule, invalidates stale candidates and retains fixed reminder semantics',async()=>{
 const {reminderIdentity,resolveReminder}=await import('../../src/core/v3/reminder-delivery.ts');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const now=Date.parse('2026-12-09T09:00:00.000Z'),time=minutes=>({kind:'instant',timestamp:new Date(now+minutes*60000).toISOString()});
  const row={...task,start:time(10),deadline:time(60)},when={kind:'relative',anchor:'start',beforeMinutes:15};
  const rem={kind:'reminder',id:id(30401),workspaceId:w,revision:'1',taskId:task.id,when,enabled:true};
  const fixed={...rem,id:id(30402),when:time(-5)},due={...rem,id:id(30403),when:{kind:'relative',anchor:'deadline',beforeMinutes:60}};
  await repo.bootstrap({...initial,rows:[list,row,rem,fixed,due]});
  for(const bad of [{...when,beforeMinutes:-1},{...when,beforeMinutes:1.5},{...when,anchor:'date'},{...when,beforeMinutes:10081},{...when,extra:1}]){
   assert.throws(()=>validateCommand({type:'reminder.create',id:rem.id,taskId:row.id,when:bad}),/relative reminder/);
  }
  const page=await repo.reminderPage(now),identity=page.rows.find(r=>r.reminder.id===rem.id).identity;
  assert.equal(page.rows.length,3);assert.equal(identity,reminderIdentity(rem,row));
  await repo.markReminder(rem.id,identity);assert.equal((await repo.reminderPage(now)).rows.length,2);
  const future={...row,revision:'2',start:time(90)};
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[future]});
  assert.equal(await repo.reminderCandidate(rem.id,identity,now),null);
  const shifted=await repo.reminderPage(now+75*60000);
  const fresh=shifted.rows.find(r=>r.reminder.id===rem.id);assert.ok(fresh);assert.notEqual(fresh.identity,identity);
  assert.equal(await repo.reminderCandidate(rem.id,identity,now+75*60000),null);
  assert.ok(await repo.reminderCandidate(rem.id,fresh.identity,now+75*60000));
  assert.equal(shifted.rows.find(r=>r.reminder.id===fixed.id).identity,reminderIdentity(fixed));
  assert.equal(resolveReminder(when,{...row,start:{kind:'date',date:'2026-12-09'}}),null);
  await repo.markReminder(rem.id,fresh.identity);store.close();store.reopen();
  assert.equal(await createV3Repository(store,scope).reminderCandidate(rem.id,fresh.identity,now+75*60000),null);
 }finally{store.destroy()}
});

test('R3 running focus reserves future capacity and overrun preview preserves current and locked tasks',async()=>{
 const {defaultWeek}=await import('../../src/core/v3/weekly-planning.ts');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const date='2026-12-07',clock=new Date(date+'T10:00').toISOString(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const t=(n,time,extra={})=>({...task,id:id(n),title:'Focus '+n,start:{kind:'floating',dateTime:date+'T'+time},durationMinutes:30,...extra});
  const active=t(30501,'09:00',{stage:'doing'}),next=t(30502,'10:00'),fixed=t(30503,'10:30',{plan:{minutes:30,segments:[],locked:true}}),backlog={...task,id:id(30504),start:{kind:'date',date},durationMinutes:15};
  const session={kind:'focus',id:id(30505),workspaceId:w,revision:'1',taskId:active.id,ownerDeviceId:d,startedAt:new Date(date+'T09:30').toISOString(),endedAt:null,status:'running',targetMinutes:25};
  await repo.bootstrap({...initial,rows:[list,active,next,fixed,backlog,session]});
  const q={date,days:1,zone,week:defaultWeek()},v=await repo.catalogVersion(),now=Date.parse(clock);
  const model=await repo.weeklyPlanning(q,v,now);
  assert.deepEqual(model.proposal.map(r=>[r.id,r.reason,r.to]),[[next.id,'focus-overrun','11:00']]);
  const smart=await repo.smartPlanning({...q,split:false,reserve:0,includeBacklog:true,listId:null},v,now);
  assert.ok(smart.placements.find(r=>r.id===backlog.id).parts[0].time>='11:00');
  await repo.executeWeeklyReflow(q,model.proposal,v,op(30501),clock);
  assert.deepEqual(await repo.find(active.id),active);assert.deepEqual(await repo.find(fixed.id),fixed);assert.deepEqual(await repo.find(session.id),session);
  assert.equal((await repo.find(next.id)).start.dateTime,date+'T11:00');
 }finally{store.destroy()}
});

test('R3 period baseline counts task-days with coverage and frozen estimates never use revised durations',async()=>{
 const {frozenDurationSamples,durationSamples}=await import('../../src/core/duration-forecast.js');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,first='2026-12-07',second='2026-12-08',third='2026-12-09',stamp=(date,time)=>new Date(date+'T'+time).toISOString();
  const original={...task,start:{kind:'date',date:first},durationMinutes:30};
  await repo.bootstrap({...initial,rows:[list,original]});
  await repo.freezePlanBaseline(first,zone,await repo.catalogVersion(),stamp(first,'08:00'));
  const moved={...original,revision:'2',start:{kind:'date',date:second},durationMinutes:60};
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[moved]});
  await repo.freezePlanBaseline(second,zone,await repo.catalogVersion(),stamp(second,'08:00'));
  const done={...moved,revision:'3',durationMinutes:100,status:'completed',completedAt:stamp(second,'12:00'),updatedAt:stamp(second,'12:00')};
  const session={kind:'focus',id:id(30601),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:stamp(second,'09:00'),endedAt:stamp(second,'10:30'),status:'finished'};
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[done,session]});
  const version=await repo.catalogVersion(),period={since:first,until:third},previous={since:'2026-12-04',until:'2026-12-06'};
  const review=await repo.reviewModel(period,previous,third,zone,version),b=review.baselinePeriod;
  const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>['view-stat-ready','view-review-ready'].includes(k)?Promise.resolve(undefined):t.get(k)}))},scope);assert.deepEqual(await legacy.reviewModel(period,previous,third,zone,version),review);
  assert.equal(b.frozen,2);assert.equal(b.planned,2);assert.equal(b.plannedMinutes,90);assert.equal(b.completed,1);assert.equal(b.changed,2);
  assert.equal(b.matched,1);assert.equal(b.estimated,60);assert.equal(b.recorded,90);assert.equal(b.bias,30);
  assert.deepEqual(b.dates.map(r=>[r.state,r.planned,r.completed]),[['frozen',1,0],['frozen',1,1],['missing',null,null]]);
  assert.match(review.r.notes.join(' '),/覆盖 2\/3 天/);
  const stats=await repo.statisticsWorkspace(third,zone,version),samples=durationSamples(stats.data,third);
  assert.equal(samples[0].estimate,100);
  const historical=frozenDurationSamples(stats.data,samples);
  assert.equal(historical.length,1);assert.equal(historical[0].estimate,60);assert.equal(historical[0].actual,90);
  // A saved overlapping session makes the measurement ambiguous in both models.
  await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...session,id:id(30602),startedAt:stamp(second,'09:30'),endedAt:stamp(second,'10:00')}]});
  const latest=await repo.catalogVersion(),r=await repo.reviewModel(period,previous,third,zone,latest);
  assert.deepEqual(await legacy.reviewModel(period,previous,third,zone,latest),r);
  assert.equal(r.baselinePeriod.matched,0);assert.equal(r.baselinePeriod.bias,null);
  const s=await repo.statisticsWorkspace(third,zone,latest);
  assert.equal(frozenDurationSamples(s.data,durationSamples(s.data,third)).length,0);
 }finally{store.destroy()}
});

test('R3 followup delivery is same-day, scoped, deduplicated with an atomic local history',async()=>{
 const {dueFollowup}=await import('../../src/core/v3/reminder-delivery.ts');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const date='2026-12-09',now=Date.parse(date+'T09:00:00'),waiting={...task,executionHold:{kind:'waiting',date,reason:'Reply'}};
  const snoozed={...waiting,id:id(30701),executionHold:{kind:'snoozed',date,reason:''}},past={...waiting,id:id(30702),executionHold:{kind:'waiting',date:'2026-12-08',reason:'Reply'}};
  await repo.bootstrap({...initial,rows:[list,waiting,snoozed,past]});
  assert.equal(dueFollowup(waiting,now-1),null);assert.equal(dueFollowup(waiting,now+86400000),null);
  const page=await repo.followupPage(now);assert.equal(page.rows.length,1);
  const c=page.rows[0];assert.equal(c.task.id,task.id);
  const record={kind:'followup',id:task.id,title:task.title,identity:c.identity,submittedAt:new Date(now).toISOString()};
  store.failNext();await assert.rejects(repo.markFollowup(task.id,date,record),/injected/);
  assert.equal((await repo.notificationHistory()).length,0);assert.ok(await repo.followupCandidate(task.id,c.identity,now));
  await repo.markFollowup(task.id,date,record);
  assert.equal(await repo.followupCandidate(task.id,c.identity,now),null);
  store.close();store.reopen();const reopened=createV3Repository(store,scope);
  assert.deepEqual(await reopened.notificationHistory(),[record]);assert.equal((await reopened.followupPage(now)).rows.length,0);
  const queue=await reopened.focusQueueModel([task.id,snoozed.id],date,Intl.DateTimeFormat().resolvedOptions().timeZone,'',await reopened.catalogVersion());
  assert.equal(queue.rows[0].held,true);assert.equal(queue.rows[1].held,false);
 }finally{store.destroy()}
});

test('R4 project goals union list and explicit task membership, fence edits and keep global progress independent',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const date='2026-12-09',zone='UTC',doneAt=date+'T11:00:00.000Z',other={...list,id:id(30800),name:'Other'},a={...task,status:'completed',completedAt:doneAt,updatedAt:doneAt},b={...a,id:id(30801),listId:other.id},c={...a,id:id(30802),status:'pending',completedAt:null},old={...a,id:id(30803),createdAt:'2026-11-30T00:00:00.000Z',completedAt:'2026-11-30T23:59:00.000Z'},removed={...a,id:id(30804),status:'deleted',deletedAt:doneAt};
  const focus=(n,taskId,startedAt=date+'T09:00:00.000Z',status='finished')=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt,endedAt:new Date(Date.parse(startedAt)+30*60000).toISOString(),status});
  await repo.bootstrap({...initial,rows:[list,other,a,b,c,old,removed,focus(30811,a.id),focus(30812,b.id),focus(30813,c.id),focus(30814,null),focus(30815,removed.id),focus(30816,a.id,date+'T09:00:00.000Z','cancelled')]});
  const goal={id:id(30820),period:'2026-12',title:'Project',listIds:[list.id],taskIds:[a.id,b.id],completed:3,focusMinutes:120},v=await repo.catalogVersion();
  await assert.rejects(repo.saveProjectGoal(goal.id,{...goal,taskIds:[b.id,b.id]},v),/重复/);
  await assert.rejects(repo.saveProjectGoal(goal.id,{...goal,taskIds:[removed.id]},v),/不可用/);
  store.failNext();await assert.rejects(repo.saveProjectGoal(goal.id,goal,v),/injected/);
  assert.equal(await repo.catalogVersion(),v);
  await repo.saveProjectGoal(goal.id,goal,v);
  await assert.rejects(repo.saveProjectGoal(goal.id,goal,v),/view-changed/);
  await assert.rejects(repo.projectGoalModel(goal.period,date,zone,v),/view-changed/);
  const next=await repo.catalogVersion(),m=await repo.projectGoalModel(goal.period,date,zone,next),r=m.rows[0];
  const {groups,topContributors,...total}=r;
  assert.deepEqual(total,{goal,active:4,pending:1,completed:2,contributors:3,focusMinutes:90});
  assert.deepEqual(groups,[{listId:list.id,members:3,completed:1,focusMinutes:60},{listId:other.id,members:1,completed:1,focusMinutes:30}]);
  assert.deepEqual(topContributors.map(t=>[t.id,t.completed,t.focusMinutes]),[[a.id,true,30],[b.id,true,30],[c.id,false,30]]);
  assert.deepEqual(topContributors.map(t=>t.focusCount),[1,1,1]);
  assert.equal(m.labels[list.id],list.name);assert.equal(m.labels[b.id],b.title);
  assert.equal((await repo.goalProgress([date],zone,next))[date].monthlyFocus,150);
  assert.equal((await repo.projectGoalModel('2026',date,zone,next)).rows.length,0);
  // Move the pending list member away; explicitly linked tasks continue contributing.
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...c,revision:'2',listId:other.id}]});
  const last=await repo.catalogVersion(),changed=await repo.projectGoalModel(goal.period,date,zone,last);
  assert.deepEqual([changed.rows[0].active,changed.rows[0].completed,changed.rows[0].focusMinutes],[3,2,60]);
  store.close();store.reopen();const reopened=createV3Repository(store,scope);
  assert.deepEqual((await reopened.projectGoalModel(goal.period,date,zone,last)).rows,changed.rows);
  await reopened.saveProjectGoal(goal.id,null,last);
  assert.equal((await reopened.projectGoalModel(goal.period,date,zone,await reopened.catalogVersion())).rows.length,0);
  assert.equal((await reopened.find(a.id)).status,'completed');
 }finally{store.destroy()}
});

const projectGoal={id:id(30821),period:'2026-12',title:'本月',listIds:[list.id],taskIds:[task.id],completed:2,focusMinutes:30};
const projectModel=async repo=>repo.projectGoalModel(projectGoal.period,'2026-12-09','UTC',await repo.catalogVersion());
test('project goal history is atomic with the view fence, survives reopen and restores a deleted goal',()=>use(async(repo,store)=>{
 const g=projectGoal,updated={...g,title:'调整',completed:9},v=await repo.catalogVersion();
 const read=()=>store.transact(canonical([w,d,'1']),'readonly',t=>t.scan('project-goals'));
 assert.deepEqual((await projectModel(repo)).history,[]);
 store.failNext();await assert.rejects(repo.saveProjectGoal(g.id,g,v,at),/injected/);
 assert.deepEqual(await read(),[]);assert.equal(await repo.catalogVersion(),v);
 await repo.saveProjectGoal(g.id,g,v,at);
 const next=await repo.catalogVersion(),before=await read();
 await assert.rejects(repo.saveProjectGoal(g.id,updated,v,at),/view-changed/);
 await assert.rejects(repo.saveProjectGoal(g.id,null,v,at),/view-changed/);
 for(const value of [updated,null]){
  store.failNext();await assert.rejects(repo.saveProjectGoal(g.id,value,next,at),/injected/);
  assert.deepEqual(await read(),before);assert.equal(await repo.catalogVersion(),next);
 }
 await repo.saveProjectGoal(g.id,updated,next,at);
 const edited=await repo.catalogVersion();
 await repo.saveProjectGoal(g.id,null,edited,at);
 store.close();store.reopen();const reopened=createV3Repository(store,scope),deleted=await projectModel(reopened);
 const versions=[{at,action:'create',goal:g},{at,action:'update',goal:updated},{at,action:'delete',goal:updated}];
 assert.deepEqual(deleted.history,versions);assert.deepEqual(deleted.allGoals,[]);assert.deepEqual(deleted.rows,[]);
 await assert.rejects(reopened.saveProjectGoal(g.id,deleted.history[2].goal,edited,at,true),/view-changed/);
 await reopened.saveProjectGoal(g.id,deleted.history[2].goal,deleted.viewVersion,at,true);
 const restored=await projectModel(reopened);
 assert.deepEqual(restored.rows[0].goal,updated);
 assert.deepEqual(restored.history,[...versions,{at,action:'create',goal:updated}]);
 await reopened.saveProjectGoal(g.id,restored.history[0].goal,restored.viewVersion,at,true);
 const reverted=await projectModel(reopened);
 assert.deepEqual(reverted.allGoals,[g]);assert.deepEqual(reverted.history.at(-1),{at,action:'update',goal:g});
 assert.equal(reverted.pendingCount,0);assert.equal(await reopened.nextPush(),null);
}));

test('project goal history keeps the last 100 writes FIFO across periods without sharing workspace state',()=>use(async(repo,store)=>{
 const year={...projectGoal,id:id(30822),period:'2026',title:'年度'};
 await repo.saveProjectGoal(year.id,year,await repo.catalogVersion(),at);
 for(let i=1;i<=99;i++)await repo.saveProjectGoal(projectGoal.id,{...projectGoal,completed:i},await repo.catalogVersion(),at);
 const full=await projectModel(repo);
 assert.equal(full.history.length,100);assert.deepEqual(full.history[0].goal,year);
 assert.equal(full.rows.length,1);assert.deepEqual(full.allGoals,[year,{...projectGoal,completed:99}]);
 await repo.saveProjectGoal(projectGoal.id,null,full.viewVersion,at);
 const after=await projectModel(repo);
 assert.deepEqual(after.history,[...full.history.slice(1),{at,action:'delete',goal:full.allGoals[1]}]);
 assert.deepEqual(after.allGoals,[year]);assert.equal(after.rows.length,0);
 await repo.bootstrap(initial);
 assert.deepEqual((await projectModel(repo)).history,after.history);
 const other=createV3Repository(store,{...scope,workspaceId:id(30823)});
 await other.bootstrap({workspaceId:id(30823),cursor:'0',rows:[]});
 const isolated=await projectModel(other);
 assert.deepEqual(isolated.history,[]);assert.deepEqual(isolated.allGoals,[]);
}));

test('project goal history rejects corrupt persisted records on reads and writes, including null and over-limit data',()=>use(async(repo,store)=>{
 const v=await repo.catalogVersion(),entry={at,action:'create',goal:projectGoal},key='project-goals:history';
 const local=(mode,fn)=>store.transact(canonical([w,d,'1']),mode,fn);
 for(const history of [null,{},Array(101).fill(entry),[{...entry,action:'bad'}],[entry,{...entry,goal:{...projectGoal,period:'2026-13'}}]]){
  await local('readwrite',t=>t.put(key,canonical(history)));
  await assert.rejects(projectModel(repo),/项目目标/);
  await assert.rejects(repo.saveProjectGoal(projectGoal.id,projectGoal,v,at),/项目目标/);
  assert.equal(await repo.catalogVersion(),v);
  assert.deepEqual(await local('readonly',t=>t.scan('project-goals')),[[key,canonical(history)]]);
 }
}));

test('project goal history alone prevents fresh bootstrap and old workspaces need no migration',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),namespace=canonical([w,d,'1']);
 try{
  await store.transact(namespace,'readwrite',t=>t.put('project-goals:history','[]'));
  await assert.rejects(repo.bootstrap(initial),/incomplete local workspace/);
  await store.transact(namespace,'readwrite',t=>t.remove('project-goals:history'));
  await repo.bootstrap(initial);
  await store.transact(namespace,'readwrite',t=>t.put('project-goals',canonical([projectGoal])));
  const old=await projectModel(repo);assert.deepEqual(old.history,[]);assert.deepEqual(old.allGoals,[projectGoal]);
  await repo.saveProjectGoal(projectGoal.id,null,old.viewVersion,at);
  assert.deepEqual((await projectModel(repo)).history,[{at,action:'delete',goal:projectGoal}]);
 }finally{store.destroy()}
});

test('project goal history restore rechecks unavailable links even when they remain on the current goal',()=>use(async(repo)=>{
 const g=projectGoal;
 await repo.saveProjectGoal(g.id,g,await repo.catalogVersion(),at);
 await repo.execute(op(30824),{type:'task.delete',id:task.id,baseRevision:task.revision},at);
 const before=await projectModel(repo);
 assert.equal(before.labels[task.id],null);
 await assert.rejects(repo.saveProjectGoal(g.id,before.history[0].goal,before.viewVersion,at,true),/目标关联已不可用/);
 assert.deepEqual(await projectModel(repo),before);
 await repo.saveProjectGoal(g.id,null,before.viewVersion,at);
 const deleted=await projectModel(repo);
 for(const value of [deleted.history.at(-1).goal,{...g,listIds:[id(30825)],taskIds:[]}]){
  await assert.rejects(repo.saveProjectGoal(g.id,value,deleted.viewVersion,at,true),/目标关联已不可用/);
 }
 assert.deepEqual(await projectModel(repo),deleted);
}));

test('R4 bundle template preview expands relative dates and variables, creates one atomic fresh graph and preserves definitions',async()=>{
 const {validateBundle,bundlePreview,bundleCommand}=await import('../../src/core/v3/bundle-template.ts');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const a=id(30901),b=id(30902),c=id(30903),node=(key,title,extra={})=>({key,title,notes:'',priority:2,durationMinutes:30,points:0,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[],...extra});
  const template={id:id(30910),name:'Release',nodes:[node(c,'发布 {{清单}}',{dayOffset:3,deadlineOffset:4,dependencies:[b]}),node(b,'审查 {{项目}}',{parent:a,dependencies:[a],dayOffset:1,checklist:['测试 {{日期}}']}),node(a,'准备 {{项目}}',{notes:'{{清单}}',dayOffset:-1})]};
  const input={templateId:template.id,listId:list.id,anchor:'2028-02-29',project:'V3'};
  await repo.bootstrap({...initial,rows:[list]});
  const v=await repo.catalogVersion();
  assert.throws(()=>validateBundle({...template,nodes:template.nodes.map(n=>n.key===a?{...n,dependencies:[c]}:n)}),/循环/);
  assert.throws(()=>validateBundle({...template,nodes:template.nodes.map(n=>n.key===a?{...n,checklist:Array(40).fill('a')}:n.key===b?{...n,checklist:Array(10).fill('b')}:n)}),/预算/);
  assert.throws(()=>bundlePreview(template,{...input,project:''},list.name),/项目变量/);
  assert.throws(()=>bundlePreview(template,{...input,anchor:'9998-12-31'},list.name),/日期/);
  store.failNext();await assert.rejects(repo.saveBundleTemplate(template.id,template,v),/injected/);assert.equal((await repo.bundleTemplateModel(v)).rows.length,0);
  await repo.saveBundleTemplate(template.id,template,v);
  await assert.rejects(repo.previewBundle(input,v),/view-changed/);
  const version=await repo.catalogVersion(),preview=await repo.previewBundle(input,version);
  assert.deepEqual(preview.rows.map(n=>[n.key,n.date,n.deadlineDate]),[[a,'2028-02-28',null],[b,'2028-03-01',null],[c,'2028-03-03','2028-03-04']]);
  assert.equal(preview.entityCount,4);assert.equal(preview.rows[1].checklist[0],'测试 2028-03-01');
  await assert.rejects(repo.executeBundle(input,{...preview,totalMinutes:0},version,op(30901),at),/预览已变化/);
  store.failNext();await assert.rejects(repo.executeBundle(input,preview,version,op(30902),at),/injected/);
  assert.equal((await repo.syncState()).pendingCount,0);assert.equal((await repo.listTasks(list.id)).length,0);
  const o=await repo.executeBundle(input,preview,version,op(30903),at);
  assert.equal(o.command.type,'transaction.apply');assert.equal(o.command.commands.length,4);
  const [first,child,check,last]=o.command.commands;
  assert.equal((await repo.find(first.id)).title,'准备 V3');
  assert.deepEqual((await repo.find(child.id)).dependsOn,[first.id]);assert.equal((await repo.find(child.id)).parentId,first.id);
  assert.equal((await repo.find(check.id)).taskId,child.id);assert.equal((await repo.find(check.id)).done,false);
  assert.deepEqual((await repo.find(last.id)).deadline,{kind:'date',date:'2028-03-04'});
  assert.deepEqual((await repo.find(last.id)).dependsOn,[child.id]);
  assert.equal((await repo.syncState()).pendingCount,1);
  const latest=await repo.catalogVersion();await assert.rejects(repo.executeBundle(input,preview,version,op(30904),at),/view-changed/);
  store.close();store.reopen();const reopened=createV3Repository(store,scope);
  assert.deepEqual((await reopened.bundleTemplateModel(latest)).rows,[template]);
  const second=await reopened.executeBundle(input,await reopened.previewBundle(input,latest),latest,op(30905),at);
  assert.ok(second.command.commands.every(n=>!o.command.commands.some(old=>old.id===n.id)));
  assert.equal((await reopened.syncState()).pendingCount,2);
  await reopened.saveBundleTemplate(template.id,null,await reopened.catalogVersion());
  assert.equal((await reopened.bundleTemplateModel(await reopened.catalogVersion())).rows.length,0);assert.ok(await reopened.find(first.id));
 }finally{store.destroy()}
});

test('组合模板文件只生成草稿，保存新副本核对版本和标签，写失败可重试且重开后不入队',async()=>{
 const {serializeBundleTemplate,readBundleTemplateFile}=await import('../../src/core/v3/bundle-template.ts');
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const tag={kind:'tag',id:id(30940),workspaceId:w,revision:'1',name:'模板标签'};
  const node={key:id(30941),title:'准备',notes:'',priority:2,durationMinutes:30,points:0,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[tag.id]};
  const source={id:id(30943),name:'复核',nodes:[node,{...node,key:id(30942),title:'发布',parent:node.key,dependencies:[node.key],checklist:['核对 {{日期}}']}]};
  await repo.bootstrap({...initial,rows:[...initial.rows,tag]});
  await repo.saveBundleTemplate(source.id,source,await repo.catalogVersion());
  const model=await repo.bundleTemplateModel(await repo.catalogVersion());
  assert.equal(model.workspaceId,w);
  const file=new Blob([serializeBundleTemplate(model.rows[0],model.workspaceId)]);
  const draft=await readBundleTemplateFile(file,model,id(30944));
  assert.deepEqual(draft,{...source,id:id(30944)});
  assert.deepEqual(await repo.bundleTemplateModel(model.viewVersion),model);
  for(const wrong of [id(30999),list.id]){
   const invalid=structuredClone(draft);invalid.nodes[1].tagIds=[wrong];
   await assert.rejects(repo.saveBundleTemplate(draft.id,invalid,model.viewVersion),/标签不可用/);
  }
  store.failNext();await assert.rejects(repo.saveBundleTemplate(draft.id,draft,model.viewVersion),/injected/);
  assert.deepEqual(await repo.bundleTemplateModel(model.viewVersion),model);
  const edited={...source,name:'另一窗口的修改'};
  await repo.saveBundleTemplate(source.id,edited,model.viewVersion);
  await assert.rejects(repo.saveBundleTemplate(draft.id,draft,model.viewVersion),/view-changed/);
  const current=await repo.bundleTemplateModel(await repo.catalogVersion());
  assert.deepEqual(current.rows,[edited]);
  const copy=await readBundleTemplateFile(file,current,id(30945));
  await repo.saveBundleTemplate(copy.id,copy,current.viewVersion);
  store.close();store.reopen();const reopened=createV3Repository(store,scope),v=await reopened.catalogVersion();
  assert.deepEqual((await reopened.bundleTemplateModel(v)).rows,[edited,copy]);
  const preview=await reopened.previewBundle({templateId:copy.id,listId:list.id,anchor:'2028-02-29',project:''},v);
  assert.deepEqual(preview.rows[1].checklist,['核对 2028-02-29']);
  assert.deepEqual(preview.rows[0].tagIds,[tag.id]);
  assert.deepEqual(await reopened.listTasks(list.id),[task]);
  assert.equal((await reopened.syncState()).pendingCount,0);assert.equal(await reopened.nextPush(),null);
 }finally{store.destroy()}
});

test('组合模板文件保存前区分旧库缺键和已损坏目录，拒绝覆盖 null、非法 JSON 及错误定义',()=>use(async(repo,store)=>{
 const key='bundle-templates',v=await repo.catalogVersion();
 const node={key:id(30950),title:'准备',notes:'',priority:0,durationMinutes:30,points:0,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[]};
 const copy={id:id(30952),name:'副本',nodes:[node,{...node,key:id(30951)}]};
 const local=(mode,fn)=>store.transact(canonical([w,d,'1']),mode,fn);
 assert.deepEqual((await repo.bundleTemplateModel(v)).rows,[]);
 // SQLite rejects malformed JSON at the storage boundary, before a repository read.
 await assert.rejects(local('readwrite',t=>t.put(key,'{')),/json_valid/);
 assert.equal(await local('readonly',t=>t.get(key)),undefined);
 for(const raw of ['null','{}','[{}]',canonical([copy,copy])]){
  await local('readwrite',t=>t.put(key,raw));
  await assert.rejects(repo.bundleTemplateModel(v));
  await assert.rejects(repo.saveBundleTemplate(copy.id,copy,v));
  assert.equal(await local('readonly',t=>t.get(key)),raw);
  assert.equal(await repo.catalogVersion(),v);
 }
 assert.equal(await repo.nextPush(),null);
}));

test('R4 initial dependencies reject self, missing and deleted tasks and roll back entire transaction',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  await repo.bootstrap({...initial,rows:[list]});
  const a=id(30920),b=id(30921),create=(id,dependsOn)=>({type:'task.create',id,listId:list.id,title:'Bundle task',notes:'',priority:0,initial:{durationMinutes:30,points:0,startDate:null,dependsOn}});
  assert.throws(()=>validateCommand(create(a,[a])),/initial dependencies/);
  assert.throws(()=>validateCommand({...create(a,[]),initial:{...create(a,[]).initial,deadlineDate:'2028-02-30'}}),/initial deadline/);
  await assert.rejects(repo.execute(op(30920),{type:'transaction.apply',id:a,commands:[create(a,[]),create(b,[id(30999)])]},at),/task-link-not-active/);
  assert.equal(await repo.find(a),undefined);assert.equal((await repo.syncState()).pendingCount,0);
  assert.equal((await repo.listTasks(list.id)).length,0);
 }finally{store.destroy()}
});

test('R4 project forecast respects shared fixed capacity, cross-list overlap union and dependency ordering',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const date='2028-02-28',zone=Intl.DateTimeFormat().resolvedOptions().timeZone,now=Date.parse(date+'T09:00:00'),other={...list,id:id(31001),name:'Other'},third={...list,id:id(31002),name:'Third'};
  const a={...task,title:'Prepare',start:{kind:'date',date}},b={...task,id:id(31003),title:'Review',dependsOn:[a.id]},competing={...task,id:id(31004),listId:other.id,title:'Urgent',priority:3,deadline:{kind:'date',date}};
  const fixed1={...task,id:id(31005),listId:other.id,title:'Fixed 1',start:{kind:'floating',dateTime:date+'T09:00'},durationMinutes:20},fixed2={...fixed1,id:id(31006),listId:third.id,title:'Fixed 2',start:{kind:'floating',dateTime:date+'T09:10'}};
  const sameList={...fixed1,id:id(31007),start:{kind:'floating',dateTime:date+'T09:15'},durationMinutes:10};
  await repo.bootstrap({...initial,rows:[list,other,third,a,b,competing,fixed1,fixed2,sameList]});
  const query={listId:list.id,date,zone,days:14,week:Array.from({length:7},(_,day)=>({day,enabled:true,start:'09:00',end:'10:00'})),reserve:0,historical:false};
  const v=await repo.catalogVersion(),m=await repo.projectForecast(query,v,now);
  assert.equal(m.days[0].usable,30);assert.equal(m.days[0].crossProjectMinutes,15);assert.equal(m.days[1].crossProjectMinutes,0);
  assert.deepEqual(m.days[0].conflictListIds,[other.id,third.id]);assert.deepEqual(m.conflictTasks.map(r=>r.id),[fixed1.id,fixed2.id,sameList.id]);
  assert.equal(m.solo.finish,Date.parse('2028-02-29T09:30:00'));assert.equal(m.shared.finish,Date.parse('2028-02-29T10:00:00'));
  assert.equal(m.solo.finished,2);assert.equal(m.shared.finished,2);assert.equal(m.shared.external,4);
  assert.equal(m.shared.rows.find(r=>r.id===b.id).end,m.shared.finish);
  assert.equal(m.shared.usage[0].used,30);assert.equal(m.shared.usage[1].used,60);
  assert.equal(m.projects.find(r=>r.listId===other.id).unknown,2);assert.equal(m.labels[third.id],'Third');
  const reserved=await repo.projectForecast({...query,reserve:50,historical:true},v,now);
  assert.equal(reserved.calibration.factor,null);assert.equal(reserved.calibration.applied,1);assert.equal(reserved.days[0].available,15);
  assert.equal((await repo.syncState()).pendingCount,0);assert.equal(await repo.catalogVersion(),v);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...a,revision:'2',executionHold:{kind:'waiting',date,reason:'External'}}]});
  await assert.rejects(repo.projectForecast(query,v,now),/view-changed/);
  const held=await repo.projectForecast(query,await repo.catalogVersion(),now);
  assert.equal(held.solo.finish,null);assert.equal(held.shared.finished,0);assert.match(held.shared.rows.find(r=>r.id===b.id).reason,/前置任务/);
 }finally{store.destroy()}
});

test('R4 project forecast includes external prerequisites, reserves running focus, and avoids uncertain completion',async()=>{
 const {projectForecastAccumulator}=await import('../../src/core/v3/project-forecast.ts');
 const date='2028-02-28',now=Date.parse(date+'T09:00:00'),query={listId:list.id,date,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,days:14,week:Array.from({length:7},(_,day)=>({day,enabled:true,start:'09:00',end:'10:00'})),reserve:0,historical:true};
 const external={...task,id:id(31021),listId:id(31022),title:'External'},dependent={...task,dependsOn:[external.id],deadline:{kind:'date',date}},aggregate=projectForecastAccumulator(query,now);
 aggregate.task(dependent);aggregate.task(external);
 aggregate.focus({kind:'focus',id:id(31023),workspaceId:w,revision:'1',taskId:null,ownerDeviceId:d,startedAt:new Date(now-60000).toISOString(),endedAt:null,status:'running',targetMinutes:16});
 const m=aggregate.result('0',0,{count:12,factor:1.5});
 assert.equal(m.days[0].available,45);assert.equal(m.solo.external,1);assert.equal(m.solo.rows[0].minutes,45);assert.equal(m.solo.finish,Date.parse('2028-02-29T09:45:00'));assert.equal(m.solo.late,1);
 const overlap=projectForecastAccumulator(query,now);overlap.task(task);
 for(const i of [0,5])overlap.focus({kind:'focus',id:id(31030+i),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:new Date(now-(30-i)*60000).toISOString(),endedAt:new Date(now-(10-i)*60000).toISOString(),status:'finished'});
 const unknown=overlap.result('0',0,{count:0,factor:null});assert.equal(unknown.solo.finish,null);assert.match(unknown.solo.rows[0].reason,/重叠/);
});

test('R4 project archive freezes original membership, timing and marks, retains moved and missing separately and exports immutable evidence',async()=>{
 const {projectReviewSummary}=await import('../../src/core/v3/project-archive.ts'),store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,capture='2026-12-07T09:00:00.000Z',finish='2026-12-09T12:00:00.000Z',done='2026-12-08T12:00:00.000Z',other={...list,id:id(31100),name:'Other'};
  const a={...task,durationMinutes:60},b={...task,id:id(31101)},c={...task,id:id(31102)},added={...task,id:id(31103)},baselineId=id(31110),reviewId=id(31111),marks=[{taskId:a.id,date:'2026-12-07'},{taskId:b.id,date:'2026-12-08'},{taskId:c.id,date:'2026-12-09'}];
  await repo.bootstrap({...initial,rows:[list,other,a,b,c]});
  const v=await repo.catalogVersion();
  store.failNext();await assert.rejects(repo.captureProjectArchive(baselineId,list.id,'baseline',zone,marks,'',v,capture),/injected/);
  assert.equal((await repo.projectArchiveCatalog(v)).rows.length,0);
  const baseline=await repo.captureProjectArchive(baselineId,list.id,'baseline',zone,marks,'',v,capture);
  assert.equal(baseline.tasks.length,3);
  const v1=await repo.catalogVersion();
  await assert.rejects(repo.captureProjectArchive(id(31112),list.id,'baseline',zone,marks,'',v1,capture),/不可覆盖/);
  await assert.rejects(repo.captureProjectArchive(reviewId,list.id,'review',zone,marks,'',v,finish),/view-changed/);
  const completed={...a,revision:'2',status:'completed',completedAt:done,updatedAt:done,durationMinutes:90},moved={...b,revision:'2',listId:other.id,updatedAt:done},missing={...c,revision:'2',status:'deleted',deletedAt:done,updatedAt:done};
  const session=(n,taskId,start,end,extra={})=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt:start,endedAt:end,status:'finished',...extra});
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[completed,moved,missing,added,session(31120,a.id,'2026-12-07T10:00:00.000Z','2026-12-07T10:30:00.000Z',{clock:{pausedAt:null,pausedMs:600000,changedAt:'2026-12-07T10:20:00.000Z'}}),session(31121,a.id,'2026-12-07T08:00:00.000Z','2026-12-07T08:15:00.000Z'),session(31122,b.id,'2026-12-07T11:00:00.000Z','2026-12-07T11:10:00.000Z')]});
  const v2=await repo.catalogVersion(),review=await repo.captureProjectArchive(reviewId,list.id,'review',zone,[{taskId:a.id,date:'2026-12-09'}],'保留复盘总结',v2,finish),s=projectReviewSummary(review);
  assert.deepEqual(review.baseline,baseline);assert.equal(s.total,2);assert.equal(s.completed,1);assert.equal(s.added,1);
  assert.deepEqual(s.rows.map(r=>r.membership),['retained','moved','missing']);assert.equal(s.rows[0].changed,true);
  assert.equal(s.matched,1);assert.equal(s.estimated,60);assert.equal(s.recorded,20);assert.equal(s.bias,-40);assert.equal(s.recordedFocus,35);assert.equal(s.knownFocus,1);
  assert.deepEqual(s.baselineMarks.map(m=>m.state),['late','moved','missing']);assert.equal(s.marks[0].state,'onTime');
  const latest=await repo.catalogVersion();
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...completed,revision:'3',title:'New title',durationMinutes:100}]});
  store.close();store.reopen();const reopened=createV3Repository(store,scope),v3=await reopened.catalogVersion();
  assert.notEqual(v3,latest);assert.deepEqual(await reopened.readProjectArchive(reviewId,v3),review);
  assert.equal((await reopened.projectArchiveCatalog(v3)).rows.length,2);
  assert.equal((await reopened.syncState()).pendingCount,0);
  await reopened.execute(op(31130),{type:'task.edit',id:a.id,baseRevision:'3',patch:{title:'Pending'}},finish);
  await assert.rejects(reopened.captureProjectArchive(id(31113),list.id,'review',zone,[],'',await reopened.catalogVersion(),finish),/同步待确认/);
 }finally{store.destroy()}
});

test('R4 project archive catalog projects and orders all pages up to 50 records',()=>use(async(repo,store)=>{
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,namespace=canonical([w,d,'1']);
 const review=await repo.captureProjectArchive(id(31150),list.id,'review',zone,[],'',await repo.catalogVersion(),at);
 await repo.execute(op(31150),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Pending'}},at);
 const viewVersion=await repo.catalogVersion(),rows=Array.from({length:50},(_,i)=>({id:id(31150+i),kind:'review',listId:list.id,name:list.name,zone,capturedAt:at,taskCount:1}));
 rows.at(-1).capturedAt='2026-12-06T00:00:00.000Z';
 await store.transact(namespace,'readwrite',async t=>{
  for(const {id,capturedAt} of rows.slice(1))await t.put('project-archive:'+id,canonical({...review,id,capturedAt}));
 });
 assert.deepEqual(await repo.projectArchiveCatalog(viewVersion),{viewVersion,pendingCount:1,rows:[rows.at(-1),...rows.slice(0,-1)]});
 await store.transact(namespace,'readwrite',t=>t.put('project-archive:'+id(31200),canonical({...review,id:id(31200)})));
 await assert.rejects(repo.projectArchiveCatalog(viewVersion),{message:'项目归档目录超出上限'});
}));

test('R4 project archive reads check arguments, version, contents and identity before duplicate baselines',()=>use(async(repo,store)=>{
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,stale=await repo.catalogVersion(),other=id(31151);
 const baseline=await repo.captureProjectArchive(id(31150),list.id,'baseline',zone,[],'',stale,at),version=await repo.catalogVersion();
 const inject=value=>store.transact(canonical([w,d,'1']),'readwrite',t=>t.put('project-archive:'+other,canonical(value)));
 const rejectBoth=async(v,message)=>{
  await assert.rejects(repo.projectArchiveCatalog(v),{message});
  await assert.rejects(repo.readProjectArchive(other,v),{message});
 };
 await assert.rejects(repo.readProjectArchive('bad','bad'),{message:'invalid entity'});
 await rejectBoth('bad','invalid cursor');
 await assert.rejects(repo.readProjectArchive(other,version),{message:'项目归档无效'});
 await inject({});
 await rejectBoth(stale,'view-changed');
 await rejectBoth(version,'项目归档无效或超出512 KiB');
 await inject(baseline);
 await rejectBoth(version,'项目归档身份不一致');
 await inject({...baseline,id:other});
 await assert.rejects(repo.projectArchiveCatalog(version),{message:'项目基线重复'});
 await assert.rejects(repo.captureProjectArchive(id(31152),list.id,'review',zone,[],'',version,at),{message:'项目基线重复'});
}));

test('R4 project review without baseline retains unknown effort and excludes overlapping focus',async()=>{
 const {projectArchiveAccumulator,projectReviewSummary}=await import('../../src/core/v3/project-archive.ts');
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,at='2026-12-09T12:00:00.000Z',a=projectArchiveAccumulator(list.id,zone,at,[],null);
 a.task(task);
 for(const [n,start,end] of [[31140,'09:00','09:30'],[31141,'09:15','09:45']])a.focus({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId:task.id,ownerDeviceId:d,startedAt:'2026-12-09T'+start+':00.000Z',endedAt:'2026-12-09T'+end+':00.000Z',status:'finished'});
 const review=a.review({format:1,id:id(31142),listId:list.id,name:list.name,zone,capturedAt:at,cursor:'0',viewVersion:'0'},''),s=projectReviewSummary(review);
 assert.equal(s.added,null);assert.equal(s.recordedFocus,null);assert.equal(s.bias,null);assert.equal(review.focus[0].all,null);assert.equal(review.baseline,null);
});

test('review compact task index backfills atomically, detects missing facts and fences paginated reads',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),scoped=canonical([w,d,'1']),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 try{
  const today='2026-12-06',period={since:today,until:today},prior={since:'2026-12-05',until:'2026-12-05'};
  const tasks=Array.from({length:250},(_,i)=>({...task,id:id(39700+i),title:'Review '+i,notes:'Excluded payload '.repeat(100),start:i%3===0?{kind:'date',date:today}:null,deadline:{kind:'date',date:today}}));
  await repo.bootstrap({...initial,rows:[list,...tasks]});
  await store.transact(scoped,'readwrite',async t=>{for(const [k] of await t.scan('view-review:task:'))await t.remove(k);await t.remove('view-review-ready')});
  assert.equal(await repo.maintainReviewIndex(),false);
  await repo.execute(op(39700),{type:'task.edit',id:tasks[0].id,baseRevision:'1',patch:{title:'Updated behind checkpoint'}},at);
  const version=await repo.catalogVersion(),fallback=await repo.reviewModel(period,prior,today,zone,version);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainReviewIndex(),/injected/);
  assert.equal(await repo.maintainReviewIndex(),false);assert.equal(await repo.maintainReviewIndex(),true);
  assert.deepEqual(await repo.reviewModel(period,prior,today,zone,version),fallback);
  const records=await store.transact(scoped,'readonly',t=>t.scan('view-review:task:'));
  assert.equal(records.length,250);assert.ok(records.every(([,raw])=>!raw.includes('Excluded payload')));
  let scanned=false;const controller=new AbortController();
  const cancelled=createV3Repository({transact:async(s,m,fn)=>{const result=await store.transact(s,m,t=>fn({...t,scan:(p,...a)=>{if(p==='view-review:task:')scanned=true;return t.scan(p,...a)}}));if(scanned)controller.abort();return result}},scope);
  await assert.rejects(cancelled.reviewModel(period,prior,today,zone,version,controller.signal),/abort/i);
  let changed=false;
  const changing=createV3Repository({transact:async(s,m,fn)=>{let page=false;const result=await store.transact(s,m,t=>fn({...t,scan:(p,...a)=>{if(p==='view-review:task:')page=true;return t.scan(p,...a)}}));if(page&&!changed){changed=true;await repo.execute(op(39701),{type:'task.edit',id:tasks[1].id,baseRevision:'1',patch:{title:'Concurrent edit'}},at)}return result}},scope);
  await assert.rejects(changing.reviewModel(period,prior,today,zone,version),/view-changed/);
  await store.transact(scoped,'readwrite',t=>t.remove(records[220][0]));
  await assert.rejects(repo.reviewModel(period,prior,today,zone,await repo.catalogVersion()),/incomplete review task index/);
 }finally{store.destroy()}
});

test('legacy writer invalidates ready facts and interrupted cleanup never blesses stale rows',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),ns=canonical([w,d,'1']),zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06';
 const period={since:today,until:today},prior={since:'2026-12-05',until:'2026-12-05'};
 const tasks=Array.from({length:250},(_,i)=>({...task,id:id(51000+i),title:'Legacy '+i}));
 // The simulated old client uses the real command path, but drops all
 // writes/removals of the new indexes and the maintenance version stamp.
 const old=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,
  put:(k,v)=>/^view-(derived-|review|stat:|task-focus|session-)/.test(k)?Promise.resolve():t.put(k,v),
  remove:k=>/^view-(derived-|review|stat:|task-focus|session-)/.test(k)?Promise.resolve():t.remove(k)
 }))},scope);
 const reports=async()=>{const v=await repo.catalogVersion();return [await repo.statisticsWorkspace(today,zone,v),await repo.reviewModel(period,prior,today,zone,v)]};
 const finish=async()=>{for(const maintain of [repo.maintainStatisticsIndex,repo.maintainReviewIndex]){let done=false;for(let i=0;i<12&&!done;i++)done=await maintain();assert.ok(done)}};
 try{
  await repo.bootstrap({...initial,rows:[list,...tasks]});
  const original=await repo.catalogVersion();
  await old.execute(op(51000),{type:'task.edit',id:tasks[0].id,baseRevision:'1',patch:{title:'Legacy changed same key'}},at);
  await assert.rejects(repo.statisticsWorkspace(today,zone,original),/view-changed/);
  const fallback=await reports();assert.ok(fallback[0].data.tasks.some(t=>t.title==='Legacy changed same key'));
  assert.equal(await repo.maintainStatisticsIndex(),false);assert.equal(await repo.maintainReviewIndex(),false);
  assert.deepEqual(await reports(),fallback);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainReviewIndex(),/injected/);
  await old.execute(op(51001),{type:'task.edit',id:tasks[1].id,baseRevision:'1',patch:{title:'Legacy during cleanup'}},at);
  const latest=await reports();assert.ok(latest[0].data.tasks.some(t=>t.title==='Legacy during cleanup'));
  await repo.execute(op(51002),{type:'task.edit',id:tasks[2].id,baseRevision:'1',patch:{title:'New writer during rebuild'}},at);
  const expected=await reports();await finish();assert.deepEqual(await reports(),expected);
  const facts=await store.transact(ns,'readonly',t=>t.scan('view-review:task:'));assert.equal(facts.length,250);
  assert.ok(facts.some(([,v])=>JSON.parse(v).title==='Legacy changed same key'));
  assert.ok(facts.some(([,v])=>JSON.parse(v).title==='Legacy during cleanup'));
  assert.ok(facts.some(([,v])=>JSON.parse(v).title==='New writer during rebuild'));
 }finally{store.destroy()}
});

test('legacy staged snapshot cannot publish unmaintained derived facts as ready',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),ns=canonical([w,d,'1']),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const m={workspaceId:w,snapshotId:id(51999),cursor:'0',total:2};
 try{
  let p=await repo.beginSnapshot(m);
  p=await repo.appendSnapshot(p,{status:'ok',...m,rows:initial.rows,next:null});
  await store.transact(ns,'readwrite',async t=>{
   const candidate=imageTransaction(t,m.snapshotId);
   await candidate.remove('view-derived-stage-count');
   for(const prefix of ['view-stat:','view-review:task:'])for(const [k] of await candidate.scan(prefix))await candidate.remove(k);
  });
  await repo.publishSnapshot(p);
  const version=await repo.catalogVersion(),today='2026-12-06',period={since:today,until:today},prior={since:'2026-12-05',until:'2026-12-05'};
  const statistics=await repo.statisticsWorkspace(today,zone,version),review=await repo.reviewModel(period,prior,today,zone,version);
  assert.equal(statistics.data.tasks.length,1);
  assert.equal(await repo.maintainStatisticsIndex(),true);assert.equal(await repo.maintainReviewIndex(),true);
  assert.deepEqual(await repo.statisticsWorkspace(today,zone,version),statistics);
  assert.deepEqual(await repo.reviewModel(period,prior,today,zone,version),review);
 }finally{store.destroy()}
});

test('adaptive index batches shrink immediately, grow slowly and respect bounds',async()=>{
 const {adaptiveIndexBatch,checkedIndexBatch}=await import('../../src/services/v3/index-batch.ts');
 const c=adaptiveIndexBatch();
 for(let i=0;i<7;i++)c.observe(5);assert.equal(c.size(),64);
 c.observe(5);assert.equal(c.size(),72);
 c.observe(100);assert.equal(c.size(),16);
 for(let i=0;i<1000;i++)c.observe(5);assert.equal(c.size(),200);
 c.observe(40);assert.equal(c.size(),100);
 for(let i=0;i<7;i++)c.observe(5);c.observe(20);c.observe(5);assert.equal(c.size(),100);
 for(const x of [0,15,201,NaN,16.5])assert.throws(()=>checkedIndexBatch(x),/invalid/);
});

test('R5.9 maintenance pacing debounces incomplete leased rounds and resets on ready',async()=>{
 const {indexMaintenancePacing}=await import('../../src/services/v3/index-maintenance.ts');
 const p=indexMaintenancePacing();
 assert.equal(p.delay(),40);
 p.before(false);p.after(false);assert.equal(p.delay(),40);
 p.before(false);assert.equal(p.delay(),16);p.after(false);assert.equal(p.delay(),16);
 p.after(true);assert.equal(p.delay(),40);
 for(let i=0;i<4;i++){p.before(false);p.after(true);assert.equal(p.delay(),40)}
 p.before(false);p.after(false);p.before(false);assert.equal(p.delay(),16);
 p.before(true);assert.equal(p.delay(),40);
});
test('R5.9 scheduled pacing uses 16ms only for sustained rebuild and preserves foreground protection',async()=>{
 const {scheduleIndexMaintenance}=await import('../../src/services/v3/index-maintenance.ts');
 // Virtual time for deterministic timer/quiet-window assertions. Flush the
 // async lease/status/step chain before inspecting the next scheduled timer.
 let now=0,seq=0,remaining=5,blocked=false,busy=false,checks=0;
 const pending=new Map(),steps=[],timers=[];
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalNow=performance.now;
 globalThis.setTimeout=(fn,delay)=>{const key=++seq;pending.set(key,{fn,at:now+delay,delay});timers.push(delay);return key};
 globalThis.clearTimeout=key=>pending.delete(key);
 Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
 const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
 const tick=async(expected)=>{assert.equal(pending.size,1);const [key,t]=pending.entries().next().value;assert.equal(t.delay,expected);pending.delete(key);now=t.at;t.fn();await flush()};
 const scheduler=scheduleIndexMaintenance({status:async()=>{checks++;return [remaining===0]},steps:[async batch=>{steps.push({now,batch});remaining--;return remaining===0}],lease:async work=>{if(blocked)return false;await work();return true},changed(){},busy:()=>busy});
 try{
  await tick(40);assert.equal(steps.length,1);
  await tick(40);assert.equal(steps.length,2);
  await tick(16);assert.equal(steps.length,3);
  scheduler.pause();const pauseAt=now;await tick(350);assert.equal(steps.length,4);assert.ok(steps.at(-1).now-pauseAt>=350);
  blocked=true;await tick(16);assert.equal(steps.length,4);assert.equal(pending.values().next().value.delay,250);
  blocked=false;busy=true;await tick(250);assert.equal(steps.length,4);
  busy=false;await tick(250);assert.equal(steps.length,5);assert.equal(remaining,0);
  assert.equal(pending.values().next().value.delay,2000);
  scheduler.wake();await tick(40);assert.equal(steps.length,5);
  // A single dirty maintenance round is not enough to enter fast mode.
  remaining=1;scheduler.wake();await tick(40);assert.equal(remaining,0);
  remaining=2;scheduler.wake();await tick(40);await tick(40);assert.equal(remaining,0);
  scheduler.wake();assert.equal(pending.values().next().value.delay,40);
  assert.ok(steps.every(s=>s.batch>=16&&s.batch<=200));assert.ok(checks>=steps.length*2);
 }finally{await scheduler.stop();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Object.defineProperty(performance,'now',{configurable:true,value:originalNow})}
 assert.equal(pending.size,0);
});

test('R5.10 quota cooldown grows to cap, survives foreground wake and resets only on full readiness',async()=>{
 const {scheduleIndexMaintenance}=await import('../../src/services/v3/index-maintenance.ts');
 let now=1000000,seq=0,ready=false,error='QuotaExceededError',calls=0;
 const pending=new Map(),notices=[];
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalDate=Date.now,originalNow=performance.now;
 globalThis.setTimeout=(fn,delay)=>{const key=++seq;pending.set(key,{fn,at:now+delay,delay});return key};
 globalThis.clearTimeout=key=>pending.delete(key);Date.now=()=>now;
 Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
 const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
 const timer=()=>{assert.equal(pending.size,1);return pending.entries().next().value};
 const tick=async(delay)=>{const [key,t]=timer();assert.equal(t.delay,delay);pending.delete(key);now=t.at;t.fn();await flush()};
 const scheduler=scheduleIndexMaintenance({status:async()=>[ready],steps:[async()=>{calls++;if(error)throw new DOMException('injected',error);return false}],lease:async work=>{await work();return true},changed(){},busy:()=>false,quotaChanged:q=>notices.push({...q})});
 try{
  await tick(40);
  for(const [i,delay] of [10000,20000,40000,80000,160000,300000,300000].entries()){
   assert.equal(notices.at(-1).failures,Math.min(i+1,6));assert.equal(notices.at(-1).until-now,delay);
   now+=100;scheduler.wake();assert.equal(timer()[1].delay,delay-100);
   scheduler.pause();assert.equal(timer()[1].delay,delay-100);
   assert.equal(calls,i+1);
   await tick(delay-100);
  }
  error=null;await tick(300000);assert.equal(notices.at(-1).failures,6);
  ready=true;await tick(16);assert.deepEqual(notices.at(-1),{failures:0,until:0});
  ready=false;error='QuotaExceededError';scheduler.wake();await tick(40);assert.equal(timer()[1].delay,10000);
  // Complete and then verify unrelated exceptions retain the prior 1s policy.
  ready=true;await tick(10000);ready=false;error='UnknownError';scheduler.wake();await tick(40);assert.equal(timer()[1].delay,1000);
  scheduler.wake();assert.equal(timer()[1].delay,40);
 }finally{await scheduler.stop();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Date.now=originalDate;Object.defineProperty(performance,'now',{configurable:true,value:originalNow})}
});
test('R5.10 peer quota cooldown extends local deadline without rebroadcast or stale clearing',async()=>{
 const {scheduleIndexMaintenance}=await import('../../src/services/v3/index-maintenance.ts');
 let now=1000000,seq=0,calls=0,ready=false;
 const pending=new Map(),notices=[];
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalDate=Date.now,originalNow=performance.now;
 globalThis.setTimeout=(fn,delay)=>{const key=++seq;pending.set(key,{fn,at:now+delay,delay});return key};
 globalThis.clearTimeout=key=>pending.delete(key);Date.now=()=>now;
 Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
 const scheduler=scheduleIndexMaintenance({status:async()=>[ready],steps:[async()=>{calls++;throw new DOMException('injected','QuotaExceededError')}],lease:async work=>{await work();return true},changed(){},busy:()=>false,quotaChanged:q=>notices.push({...q})});
 const timer=()=>{assert.equal(pending.size,1);return pending.entries().next().value};
 const tick=async(delay)=>{const [key,t]=timer();assert.equal(t.delay,delay);pending.delete(key);now=t.at;t.fn();for(let i=0;i<30;i++)await Promise.resolve()};
 try{
  scheduler.acceptQuota({failures:2,until:now+20000});assert.equal(timer()[1].delay,20000);
  scheduler.acceptQuota({failures:0,until:0});scheduler.acceptQuota({failures:1,until:now+5000});scheduler.acceptQuota({failures:6,until:now+300001});
  assert.equal(timer()[1].delay,20000);assert.equal(notices.length,0);
  now+=100;scheduler.pause();scheduler.wake();assert.equal(timer()[1].delay,19900);
  await tick(19900);assert.equal(calls,1);assert.equal(notices.at(-1).failures,3);assert.equal(timer()[1].delay,40000);
  ready=true;await tick(40000);assert.deepEqual(notices.at(-1),{failures:0,until:0});
 }finally{await scheduler.stop();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Date.now=originalDate;Object.defineProperty(performance,'now',{configurable:true,value:originalNow})}
});

test('R5.11 capacity thresholds, throttling, hysteresis and unavailable estimates',async()=>{
 const {createCapacityMonitor,allowedMaintenance}=await import('../../src/services/v3/storage-pressure.ts');
 let now=0,usage=80,quota=100,calls=0,fail=false;
 const m=createCapacityMonitor(async()=>{calls++;if(fail)throw Error('unavailable');return {usage,quota}},()=>now);
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
 const sample=async(u,q=100)=>{usage=u;quota=q;now+=30000;m.refresh();await flush()};
 m.refresh();assert.equal(m.initialPending(),true);await flush();assert.equal(m.status().mode,'protect');assert.equal(calls,1);
 for(let i=0;i<100;i++)m.refresh();await flush();assert.equal(calls,1);
 assert.deepEqual(Array.from({length:12},(_,i)=>allowedMaintenance('protect',i)),[true,true,true,true,true,true,true,false,false,false,false,false]);
 await sample(90);assert.equal(m.status().mode,'critical');
 assert.deepEqual(Array.from({length:12},(_,i)=>allowedMaintenance('critical',i)),[true,true,true,false,false,true,true,false,false,false,false,false]);
 await sample(84);assert.equal(m.status().mode,'critical');await sample(86);await sample(84);assert.equal(m.status().mode,'critical');await sample(84);assert.equal(m.status().mode,'protect');
 await sample(84,120);assert.equal(m.status().mode,'protect');await sample(84,120);assert.equal(m.status().mode,'normal');
 fail=true;await sample(90);assert.equal(m.status().mode,'normal');assert.equal(m.status().available,false);
 const none=createCapacityMonitor();none.refresh();assert.equal(none.status().mode,'normal');assert.equal(none.initialPending(),false);
 fail=false;await sample(95);fail=true;await sample(0);assert.equal(m.status().mode,'critical');assert.equal(m.status().available,false);
});
test('R5.11 capacity scheduler defers optional work without falsifying readiness and resumes',async()=>{
 const {createCapacityMonitor}=await import('../../src/services/v3/storage-pressure.ts');
 const {scheduleIndexMaintenance}=await import('../../src/services/v3/index-maintenance.ts');
 let now=0,usage=95,seq=0;
 const pending=new Map(),flags=Array(12).fill(false),calls=[];
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalNow=performance.now;
 globalThis.setTimeout=(fn,delay)=>{const key=++seq;pending.set(key,{fn,at:now+delay,delay});return key};
 globalThis.clearTimeout=key=>pending.delete(key);Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
 const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve()};
 const m=createCapacityMonitor(async()=>({usage,quota:100}),()=>now);
 const scheduler=scheduleIndexMaintenance({capacity:m,status:async()=>[...flags],steps:flags.map((_,i)=>async()=>{calls.push(i);flags[i]=true;return true}),lease:async work=>{await work();return true},changed(){},busy:()=>false});
 const tick=async()=>{assert.equal(pending.size,1);const [key,t]=pending.entries().next().value;pending.delete(key);now=t.at;t.fn();await flush()};
 try{
  for(let i=0;i<10;i++)await tick();
  assert.deepEqual(calls,[0,1,2,5,6]);assert.equal(flags.filter(Boolean).length,5);assert.equal(pending.values().next().value.delay,2000);
  usage=70;for(let i=0;i<50&&!flags.every(Boolean);i++)await tick();
  assert.ok(flags.every(Boolean));assert.equal(m.status().mode,'normal');
 }finally{await scheduler.stop();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Object.defineProperty(performance,'now',{configurable:true,value:originalNow})}
});
test('R5.11 capacity protection is not a foreground write authorization gate',async()=>use(async(repo,store)=>{
 const {createCapacityMonitor}=await import('../../src/services/v3/storage-pressure.ts');
 const capacity=createCapacityMonitor(async()=>({usage:99,quota:100}));capacity.refresh();for(let i=0;i<20;i++)await Promise.resolve();
 const app=await openV3Application(store,scope,{bootstrap(){throw Error("offline")}},()=>at,{capacity,deferIndexes:true,exclusive:async(_,work)=>work(),changed(){},foreground:async work=>work()});
 try{
  assert.equal(app.capacityStatus().mode,'critical');
  const row=await app.find(task.id);
  await app.execute({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'capacity protected write'}});
  assert.equal((await app.find(task.id)).title,'capacity protected write');
  assert.equal((await app.status()).pending.length,1);
 }finally{await app.dispose()}
}));
test('derived cleanup shares one budget across session prefixes and separates final backfill',async()=>{
 const {cleanDerived}=await import('../../src/services/v3/index-lifecycle.ts');
 const store=sqliteFixture(),ns=canonical([w,d,'1']),ready='view-session-ready';
 try{
  await store.transact(ns,'readwrite',async t=>{
   await t.put(ready+'-cleanup','1');
   for(let i=0;i<12;i++){await t.put('view-session-root:'+i,'1');await t.put('view-session-phase:'+i,'1')}
  });
  const clean=()=>store.transact(ns,'readwrite',t=>cleanDerived(t,ready,16));
  assert.equal(await clean(),false);
  assert.equal(await store.transact(ns,'readonly',async t=>(await t.scan('view-session-root:')).length+(await t.scan('view-session-phase:')).length),8);
  assert.equal(await clean(),false);
  assert.equal(await clean(),true);
 }finally{store.destroy()}
});

// Compare the new materialized overview against the original *entity* scan,
// not another reader of the aggregate buckets. All 364 day slots are checked.
const overviewZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
async function overviewOracle(repo,store,today,zone=overviewZone()){
 const {shiftDay,dayKey}=await import('../../src/core/civil-date.ts');
 const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k==='view-stat-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
 const version=await repo.catalogVersion(),full=await legacy.statisticsWorkspace(today,zone,version);
 const days=Array.from({length:364},(_,i)=>({date:shiftDay(today,i-363),completed:0,focusCount:0,focusMs:0})),byDay=new Map(days.map(d=>[d.date,d]));
 for(const t of full.data.tasks)if(t.status==='completed'){
  const d=byDay.get(dayKey(new Date(t.completedAt)));if(d)d.completed++;
 }
 for(const s of full.data.sessions){
  const d=byDay.get(dayKey(new Date(s.startedAt)));assert.ok(d);d.focusCount++;d.focusMs+=Math.round(s.seconds*1000);
 }
 const expected={viewVersion:version,today,zone,scopeListId:null,active:full.data.tasks.length,pending:full.data.tasks.filter(t=>t.status==='pending').length,balance:full.balance,days};
 const actual=await repo.statisticsOverview(today,zone,version);
 assert.deepEqual(actual,expected);return actual;
}
async function finishOverview(repo){
 for(let i=0;i<100;i++)if(await repo.maintainStatisticsAggregate(16))return;
 assert.fail('aggregate backfill did not finish');
}
const overviewFocus=(n,taskId,start,status='finished',ms=60001)=>({kind:'focus',id:id(n),workspaceId:w,revision:'1',taskId,ownerDeviceId:d,startedAt:start,endedAt:status==='running'?null:new Date(Date.parse(start)+ms).toISOString(),status});
test('R5.8 overview reconciles every daily bucket through commands, list migration, rollback and deletion',async()=>use(async(repo,store)=>{
 const today='2026-12-06',other={...list,id:id(61000),name:'Other'},bound=overviewFocus(61001,task.id,'2026-12-04T23:59:59.000Z'),unbound=overviewFocus(61002,null,'2026-12-05T01:00:00.000Z'),cancelled=overviewFocus(61003,null,'2026-12-05T02:00:00.000Z','cancelled');
 await repo.bootstrap({...initial,cursor:'1',rows:[list,other,{...task,revision:'2',points:7},bound,unbound,cancelled]});
 const compare=()=>overviewOracle(repo,store,today);
 const first=await compare();assert.equal(first.active,1);assert.equal(first.pending,1);assert.equal(first.days.reduce((n,x)=>n+x.focusCount,0),2);assert.equal(first.days.reduce((n,x)=>n+x.focusMs,0),120002);
 let n=61010,cursor=1;
 const command=async(cmd,when=at)=>{
  const req=await repo.execute(op(n++),cmd,when);await compare();
  const row=await repo.find(cmd.id);await repo.receiveReceipt(ack(req,String(cursor+1),row.revision));
  await repo.receiveCommit({workspaceId:w,from:String(cursor),to:String(++cursor),changes:[row]});return compare();
 };
 await command({type:'task.create',id:id(61005),listId:list.id,title:'New',notes:'',priority:0});
 await command({type:'task.edit',id:task.id,baseRevision:'2',patch:{title:'Edited'}});
 const preMove=await compare();
 const moved=await command({type:'task.organize',id:task.id,baseRevision:'3',listId:other.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:task.sortKey});
 assert.deepEqual(moved.days,preMove.days);assert.equal(moved.active,preMove.active);
 const completed=await command({type:'task.complete',id:task.id,baseRevision:'4'});
 assert.equal(completed.pending,1);assert.equal(completed.balance,7);
 store.failNext();await assert.rejects(repo.execute(op(n++),{type:'task.reopen',id:task.id,baseRevision:'5'},at),/injected/);assert.deepEqual(await compare(),completed);
 const rejected=await repo.execute(op(n++),{type:'task.reopen',id:task.id,baseRevision:'5'},at);
 assert.equal((await compare()).balance,0);
 await repo.receiveReceipt({...ack(rejected,String(cursor),'5'),status:'conflict',entityRevision:null,reason:'field-conflict'});await repo.discardRejected();
 assert.equal((await compare()).balance,7);
 await command({type:'task.reopen',id:task.id,baseRevision:'5'});
 const deleted=await command({type:'task.delete',id:task.id,baseRevision:'6'});
 assert.equal(deleted.active,1);assert.equal(deleted.days.reduce((n,x)=>n+x.focusCount,0),2);
 await command({type:'task.restore',id:task.id,baseRevision:'7'});
 const v=await repo.catalogVersion();await assert.rejects(repo.statisticsOverview(today,overviewZone(),'999'),/view-changed/);
 const controller=new AbortController();controller.abort();await assert.rejects(repo.statisticsOverview(today,overviewZone(),v,controller.signal),/abort/i);
}));

test('R5.8 overview backfill resumes with interleaved insert update delete on both sides of anchor and legacy writers',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),ns=canonical([w,d,'1']),today='2026-12-06',zone=overviewZone();
 const state='view-aggregate-state',prefix='view-aggregate:';
 // Simulate R5.7: it writes all old projection keys including
 // view-derived-version, but cannot read/write/remove R5.8 keys.
 const isNew=k=>k===state||k.startsWith(prefix);
 const old=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>isNew(k)?Promise.resolve(undefined):t.get(k),put:(k,v)=>isNew(k)?Promise.resolve():t.put(k,v),remove:k=>isNew(k)?Promise.resolve():t.remove(k)}))},scope);
 try{
  const tasks=Array.from({length:64},(_,i)=>({...task,id:id(62000+i*10),title:'Backfill '+i,points:1}));
  await old.bootstrap({...initial,rows:[list,...tasks]});
  const query=async()=>repo.statisticsOverview(today,zone,await repo.catalogVersion());
  assert.equal(await query(),null);
  assert.equal(await repo.maintainStatisticsAggregate(16),false); // clean
  assert.equal(await repo.maintainStatisticsAggregate(16),false); // first 16
  const checkpoint=await store.transact(ns,'readonly',async t=>JSON.parse(await t.get(state)));
  assert.equal(checkpoint.phase,'fill');assert.ok(checkpoint.after>='view:'+tasks[10].id&&checkpoint.after<'view:'+tasks[30].id);
  assert.equal(await query(),null);
  // Insert and delete on both sides of the durable checkpoint.
  const completed=r=>({...r,status:'completed',completedAt:at,updatedAt:at});
  const deleted=r=>({...r,status:'deleted',deletedAt:at});
  const changes=[{...completed(tasks[2]),revision:'2'},{...deleted(tasks[3]),revision:'2'},{...completed(tasks[40]),revision:'2'},{...deleted(tasks[41]),revision:'2'},completed({...task,id:id(61999),points:3}),{...task,id:id(62999),points:2}];
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes});
  assert.equal(await query(),null);
  store.close();store.reopen();store.failNext();
  await assert.rejects(repo.maintainStatisticsAggregate(16),/injected/);
  assert.equal(await query(),null);await finishOverview(repo);
  const after=await overviewOracle(repo,store,today);assert.equal(after.active,64);assert.equal(after.pending,61);assert.equal(after.balance,5);
  await old.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...completed(tasks[5]),revision:'2'}]});
  const stamp=await store.transact(ns,'readonly',async t=>({derived:JSON.parse(await t.get('view-derived-version')),aggregate:JSON.parse(await t.get(state)).version}));
  assert.equal(stamp.derived,await repo.catalogVersion());assert.notEqual(stamp.aggregate,stamp.derived);assert.equal(await query(),null);
  assert.equal(await repo.maintainStatisticsAggregate(16),false);
  assert.equal(await repo.maintainStatisticsAggregate(16),false);
  // Old writer during partial rebuild invalidates checkpoint again.
  await old.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...completed(tasks[6]),revision:'2'}]});
  assert.equal(await query(),null);
  await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[{...completed(tasks[7]),revision:'2'}]});
  assert.equal(await query(),null);await finishOverview(repo);
  const rebuilt=await overviewOracle(repo,store,today);assert.equal(rebuilt.pending,58);assert.equal(rebuilt.balance,8);
 }finally{store.destroy()}
});

test('R5.8 overview natural-month and DST boundaries reconcile after device time-zone change',async()=>{
 const saved=process.env.TZ,store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  process.env.TZ='UTC';
  const dates=['2026-02-28T23:59:59.999Z','2026-03-01T00:00:00.000Z','2026-03-08T06:59:59.000Z','2026-03-08T07:00:00.000Z','2026-11-01T05:59:59.000Z','2026-11-01T06:00:00.000Z','2026-11-30T23:59:59.999Z','2026-12-01T00:00:00.000Z','2025-12-07T00:00:00.000Z','2025-12-08T00:00:00.000Z','2026-12-07T00:00:00.000Z'];
  const tasks=dates.map((date,i)=>({...task,id:id(63000+i),createdAt:'2025-01-01T00:00:00.000Z',updatedAt:date,status:'completed',completedAt:date,points:1}));
  const focuses=dates.map((date,i)=>overviewFocus(63100+i,tasks[i].id,date,'finished',60001+i));
  await repo.bootstrap({...initial,rows:[list,...tasks,...focuses]});
  const today='2026-12-06',utc=await overviewOracle(repo,store,today);
  assert.equal(utc.days.length,364);assert.equal(utc.days[0].date,'2025-12-08');assert.equal(utc.days.find(d=>d.date==='2026-03-01').completed,1);
  for(const zone of ['America/New_York','Asia/Tokyo']){
   process.env.TZ=zone;assert.equal(overviewZone(),zone);
   const v=await repo.catalogVersion();assert.equal(await repo.statisticsOverview(today,zone,v),null);
   await finishOverview(repo);const r=await overviewOracle(repo,store,today);
   assert.equal(r.active,dates.length);assert.equal(r.balance,dates.length);
   assert.notDeepEqual(r.days,utc.days);
   if(zone==='America/New_York'){
    assert.equal(r.days.find(d=>d.date==='2026-02-28').completed,2);
    assert.equal(r.days.find(d=>d.date==='2026-03-08').completed,2);
    assert.equal(r.days.find(d=>d.date==='2026-11-01').completed,2);
   }else assert.equal(r.days.find(d=>d.date==='2026-12-01').completed,2);
  }
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved;store.destroy()}
});

test('R5.8 overview candidate publication never inherits flat buckets and rebuilds independently',async()=>use(async(repo,store)=>{
 const today='2026-12-06',zone=overviewZone();
 await overviewOracle(repo,store,today);
 const next={...task,revision:'2',status:'completed',completedAt:at,points:4};
 const m={workspaceId:w,snapshotId:id(64000),cursor:'1',total:2};
 let p=await repo.beginSnapshot(m);p=await repo.appendSnapshot(p,{status:'ok',...m,rows:[list,next],next:null});
 assert.equal((await overviewOracle(repo,store,today)).pending,1);
 await repo.publishSnapshot(p);
 assert.equal(await repo.statisticsOverview(today,zone,await repo.catalogVersion()),null);
 await finishOverview(repo);const actual=await overviewOracle(repo,store,today);assert.equal(actual.pending,0);assert.equal(actual.balance,4);
}));

// P1 uses the pre-aggregation entity scan, including its task-membership
// filter for focus records, as the independent oracle for all 364 day slots.
const p1Namespace=canonical([w,d,'1']),p1State='view-list-aggregate-state',p1Prefix='view-list-aggregate:',p1Queue=p1Prefix+'move:';
const p1Query=async(repo,listId,today='2026-12-06')=>repo.statisticsOverview(today,overviewZone(),await repo.catalogVersion(),undefined,listId);
async function p1Oracle(repo,store,listId,today='2026-12-06'){
 const zone=overviewZone(),version=await repo.catalogVersion();
 const {shiftDay,dayKey}=await import('../../src/core/civil-date.ts');
 const legacy=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k==='view-stat-ready'?Promise.resolve(undefined):t.get(k)}))},scope);
 const full=await legacy.statisticsWorkspace(today,zone,version,undefined,listId);
 const days=Array.from({length:364},(_,i)=>({date:shiftDay(today,i-363),completed:0,focusCount:0,focusMs:0})),byDay=new Map(days.map(d=>[d.date,d]));
 for(const r of full.data.tasks)if(r.status==='completed'){const day=byDay.get(dayKey(new Date(r.completedAt)));if(day)day.completed++}
 for(const r of full.data.sessions){const day=byDay.get(dayKey(new Date(r.startedAt)));assert.ok(day);day.focusCount++;day.focusMs+=Math.round(r.seconds*1000)}
 const expected={viewVersion:version,today,zone,scopeListId:listId,active:full.data.tasks.length,pending:full.data.tasks.filter(r=>r.status==='pending').length,balance:full.balance,days};
 const actual=await p1Query(repo,listId,today);assert.deepEqual(actual,expected);return actual;
}
async function p1Finish(repo,batch=32){
 for(let i=0;i<2000;i++)if(await repo.maintainListStatisticsAggregate(batch))return i+1;
 assert.fail('P1 maintenance did not finish');
}
const p1Sum=(r,k)=>r.days.reduce((n,d)=>n+d[k],0);
const p1Move=(r,listId)=>({type:'task.organize',id:r.id,baseRevision:r.revision,listId,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:r.sortKey});
function p1Legacy(store,r57=false){
 // Simulate old versions at the storage boundary: neither reads nor writes
 // their unknown derived namespaces. Both still advance the existing fence.
 const ignored=k=>k.startsWith('view-list-aggregate')||r57&&k.startsWith('view-aggregate');
 return createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>ignored(k)?Promise.resolve(undefined):t.get(k),put:(k,v)=>ignored(k)?Promise.resolve():t.put(k,v),remove:k=>ignored(k)?Promise.resolve():t.remove(k),scan:async(p,...args)=>(await t.scan(p,...args)).filter(([k])=>!ignored(k))}))},scope);
}
test('R5.8 P1 large focus migration is bounded, unavailable mid-queue, exact after repeated moves and restart',async()=>{
 const store=sqliteFixture(),scans=[],writes=[];
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async scan(prefix,limit,after){const rows=await t.scan(prefix,limit,after);scans.push({prefix,limit,count:rows.length});return rows},async put(k,v){writes.push(k);await t.put(k,v)}}))};
 const repo=createV3Repository(instrument,scope);
 try{
  const a=list,b={...list,id:id(65001),name:'B'},c={...list,id:id(65002),name:'C'},target={...task,id:id(65010),points:7};
  // 2,400 effective focus records distributed over 24 calendar months;
  // the old all-history forecast and recent report paths are independent.
  const focus=Array.from({length:2400},(_,i)=>overviewFocus(66000+i,target.id,new Date(Date.UTC(2025,i%24,5,12,Math.floor(i/24)%60,0)).toISOString(),'finished',60001+i));
  const other={...task,id:id(65011),listId:b.id},unbound=overviewFocus(69000,null,'2026-12-01T00:00:00.000Z'),cancel=overviewFocus(69001,target.id,'2026-12-01T01:00:00.000Z','cancelled');
  await repo.bootstrap({...initial,rows:[a,b,c,target,other,...focus,unbound,cancel]});
  await p1Finish(repo,64);
  const before=await p1Oracle(repo,store,a.id),beforeB=await p1Oracle(repo,store,b.id);assert.equal(before.active,1);assert.ok(p1Sum(before,'focusCount')>1000);assert.equal(p1Sum(beforeB,'focusCount'),0);
  scans.length=writes.length=0;
  await repo.execute(op(65001),p1Move(target,b.id),at);
  assert.equal(scans.length,0,'foreground migration must not scan any records');
  assert.equal(writes.filter(k=>k.startsWith(p1Queue)).length,1);
  assert.equal(writes.filter(k=>k.startsWith(p1Prefix+'task:')).length,0);
  assert.equal(await p1Query(repo,a.id),null);assert.equal(await p1Query(repo,b.id),null);
  const global=await overviewOracle(repo,store,'2026-12-06');assert.equal(p1Sum(global,'focusCount'),p1Sum(before,'focusCount')+1);
  scans.length=0;
  assert.equal(await repo.maintainListStatisticsAggregate(16),false);
  const monthScan=scans.find(s=>s.prefix===p1Prefix+'task:'+target.id+':');
  assert.ok(monthScan&&monthScan.limit===17&&monthScan.count===17);
  assert.equal(await p1Query(repo,b.id),null);
  // During partial redistribution a newly inserted focus into an existing
  // month and a new earlier month must use the appropriate current owner.
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[overviewFocus(69002,target.id,'2025-01-06T12:00:00.000Z'),overviewFocus(69003,target.id,'2024-12-06T12:00:00.000Z'),overviewFocus(69004,target.id,'2026-12-06T12:00:00.000Z')]});
  await repo.execute(op(65002),p1Move(await repo.find(target.id),c.id),at);
  assert.equal(await p1Query(repo,c.id),null);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainListStatisticsAggregate(16),/injected/);
  assert.equal(await p1Query(repo,c.id),null);await p1Finish(repo,16);
  const afterA=await p1Oracle(repo,store,a.id),afterB=await p1Oracle(repo,store,b.id),afterC=await p1Oracle(repo,store,c.id);
  assert.equal(afterA.active,0);assert.equal(afterB.active,1);assert.equal(p1Sum(afterA,'focusCount'),0);assert.equal(p1Sum(afterB,'focusCount'),0);
  assert.equal(afterC.active,1);assert.equal(p1Sum(afterC,'focusCount'),p1Sum(before,'focusCount')+1);
 }finally{store.destroy()}
});
test('R5.8 P1 interleaved backfill handles task migration ahead of and behind checkpoint',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const b={...list,id:id(70001),name:'B'},early={...task,id:id(70002)},late={...task,id:id(70999)};
  // Focus rows sort both before and after the corresponding task rows.
  const focus=[...Array.from({length:12},(_,i)=>overviewFocus(69900+i,late.id,'2026-11-30T23:59:59.000Z')),
   ...Array.from({length:12},(_,i)=>overviewFocus(70010+i,early.id,'2026-12-01T00:00:00.000Z')),
   ...Array.from({length:12},(_,i)=>overviewFocus(71000+i,late.id,'2026-12-01T00:00:00.000Z'))];
  await repo.bootstrap({...initial,rows:[list,b,early,late,...focus]});
  assert.equal(await p1Query(repo,list.id),null);
  assert.equal(await repo.maintainListStatisticsAggregate(16),false);
  assert.equal(await repo.maintainListStatisticsAggregate(16),false);
  const state=await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p1State)));
  assert.ok(state.after>='view:'+early.id&&state.after<'view:'+late.id);
  // late has subtotals although its task contribution has not been visited.
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...early,revision:'2',listId:b.id},{...late,revision:'2',listId:b.id}]});
  assert.equal(await p1Query(repo,b.id),null);
  const queued=await store.transact(p1Namespace,'readonly',t=>t.scan(p1Queue));assert.ok(queued.some(([k])=>k===p1Queue+late.id));
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[overviewFocus(69899,late.id,'2026-12-01T00:00:01.000Z'),overviewFocus(71999,early.id,'2026-12-01T00:00:02.000Z')]});
  store.close();store.reopen();await p1Finish(repo,16);
  const a=await p1Oracle(repo,store,list.id),result=await p1Oracle(repo,store,b.id);
  assert.equal(a.active,0);assert.equal(result.active,2);assert.equal(p1Sum(result,'focusCount'),38);
 }finally{store.destroy()}
});
test('R5.8 P1 R5.7 and P0 writers independently invalidate P1 including interrupted rebuild',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const b={...list,id:id(72001),name:'B'},target={...task,id:id(72002)},focus=overviewFocus(72003,target.id,'2026-12-01T00:00:00.000Z');
  const old=p1Legacy(store,true),p0=p1Legacy(store);
  await old.bootstrap({...initial,rows:[list,b,target,focus]});await finishOverview(repo);await p1Finish(repo);
  await p1Oracle(repo,store,list.id);
  await p0.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...target,revision:'2',listId:b.id}]});
  assert.equal(await p1Query(repo,b.id),null);
  const stamps=await store.transact(p1Namespace,'readonly',async t=>({p1:JSON.parse(await t.get(p1State)).version,p0:JSON.parse(await t.get('view-aggregate-state')).version,derived:JSON.parse(await t.get('view-derived-version'))}));
  assert.notEqual(stamps.p1,stamps.p0);assert.equal(stamps.p0,stamps.derived);
  await overviewOracle(repo,store,'2026-12-06');
  assert.equal(await repo.maintainListStatisticsAggregate(16),false);
  await old.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...target,revision:'3',status:'completed',completedAt:at,points:5}]});
  assert.equal(await p1Query(repo,list.id),null);assert.equal(await repo.statisticsOverview('2026-12-06',overviewZone(),await repo.catalogVersion()),null);
  await p1Finish(repo,16);await finishOverview(repo);
  const result=await p1Oracle(repo,store,list.id);assert.equal(result.active,1);assert.equal(result.pending,0);assert.equal(p1Sum(result,'focusCount'),1);assert.equal(result.balance,5);
  assert.equal((await p1Oracle(repo,store,b.id)).active,0);
 }finally{store.destroy()}
});
test('R5.8 P1 ordinary mutations, focus finish, task deletion restoration and missing list match full scan',async()=>use(async(repo,store)=>{
 const b={...list,id:id(73001),name:'B'},bound=overviewFocus(73002,task.id,'2026-12-01T00:00:00.000Z');
 await repo.bootstrap({...initial,cursor:'1',rows:[list,b,task,bound]});
 await p1Finish(repo);
 const compare=async()=>{const a=await p1Oracle(repo,store,list.id);await p1Oracle(repo,store,b.id);return a};
 assert.equal(p1Sum(await compare(),'focusCount'),1);
 await assert.rejects(p1Query(repo,id(73999)),/invalid|row/i);
 await assert.rejects(p1Query(repo,task.id),/invalid statistics list/);
 await repo.execute(op(73001),{type:'task.create',id:id(73010),listId:list.id,title:'New',notes:'',priority:0},at);
 assert.equal((await compare()).active,2);
 await repo.execute(op(73002),{type:'task.edit',id:id(73010),baseRevision:'1',patch:{title:'Edit'}},at);await compare();
 await repo.execute(op(73003),{type:'task.complete',id:id(73010),baseRevision:'2'},at);assert.equal((await compare()).pending,1);
 await repo.execute(op(73004),{type:'task.reopen',id:id(73010),baseRevision:'3'},at);assert.equal((await compare()).pending,2);
 const start='2026-12-05T12:00:00.000Z',end='2026-12-05T12:02:00.001Z';
 await repo.execute(op(73005),{type:'focus.start',id:id(73020),taskId:task.id,startedAt:start},start);assert.equal(p1Sum(await compare(),'focusCount'),1);
 await repo.execute(op(73006),{type:'focus.finish',id:id(73020),baseRevision:'1',endedAt:end},end);
 assert.equal(p1Sum(await compare(),'focusMs'),180002);
 store.failNext();await assert.rejects(repo.execute(op(73007),{type:'task.delete',id:task.id,baseRevision:'1'},at),/injected/);assert.equal(p1Sum(await compare(),'focusCount'),2);
 await repo.execute(op(73007),{type:'task.delete',id:task.id,baseRevision:'1'},at);
 assert.equal(await p1Query(repo,list.id),null);await p1Finish(repo,16);assert.equal(p1Sum(await compare(),'focusCount'),0);
 assert.equal(p1Sum(await overviewOracle(repo,store,'2026-12-06'),'focusCount'),2);
 await repo.execute(op(73008),{type:'task.restore',id:task.id,baseRevision:'2'},at);assert.equal(await p1Query(repo,list.id),null);
 await p1Finish(repo,16);assert.equal(p1Sum(await compare(),'focusCount'),2);
}));
test('R5.8 P1 natural month, DST and time zone changes rebuild scoped buckets exactly',async()=>{
 const saved=process.env.TZ,store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  process.env.TZ='UTC';
  const b={...list,id:id(74001),name:'B'},dates=['2025-12-07T23:59:59.999Z','2025-12-08T00:00:00.000Z','2026-02-28T23:59:59.999Z','2026-03-01T00:00:00.000Z','2026-03-08T06:59:59.000Z','2026-03-08T07:00:00.000Z','2026-11-01T05:59:59.000Z','2026-11-01T06:00:00.000Z','2026-11-30T23:59:59.999Z','2026-12-01T00:00:00.000Z','2026-12-07T00:00:00.000Z'];
  const tasks=dates.map((date,i)=>({...task,id:id(74100+i),createdAt:'2025-01-01T00:00:00.000Z',updatedAt:date,status:'completed',completedAt:date,points:1})),focus=dates.map((date,i)=>overviewFocus(74200+i,tasks[i].id,date,'finished',60001+i));
  await repo.bootstrap({...initial,rows:[list,b,...tasks,...focus]});await p1Finish(repo);
  const utc=await p1Oracle(repo,store,list.id);assert.equal(utc.days[0].date,'2025-12-08');assert.equal(utc.days.find(d=>d.date==='2026-03-01').completed,1);
  for(const zone of ['America/New_York','Asia/Tokyo']){
   process.env.TZ=zone;assert.equal(await p1Query(repo,list.id),null);await p1Finish(repo,16);
   const r=await p1Oracle(repo,store,list.id);assert.notDeepEqual(r.days,utc.days);assert.equal(r.active,dates.length);
   if(zone==='America/New_York'){assert.equal(r.days.find(d=>d.date==='2026-02-28').focusCount,2);assert.equal(r.days.find(d=>d.date==='2026-03-08').focusCount,2);assert.equal(r.days.find(d=>d.date==='2026-11-01').focusCount,2)}
   else assert.equal(r.days.find(d=>d.date==='2026-12-01').focusCount,2);
  }
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...tasks[8],revision:'2',listId:b.id}]});
  assert.equal(await p1Query(repo,b.id),null);await p1Finish(repo,16);await p1Oracle(repo,store,list.id);assert.equal(p1Sum(await p1Oracle(repo,store,b.id),'focusCount'),1);
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved;store.destroy()}
});

// R5.8 P2: use the authoritative entity-scan statistics path, then the same
// public selectors used by the original statistics workspace. No P2 bucket
// contents or implementation formulas are used to construct the expected values.
const p2State='view-p2-aggregate-state',p2Prefix='view-p2-aggregate:',p2Day='2026-12-06';
const p2Query=async(repo,today=p2Day,range=14,listId=null)=>repo.statisticsPartitions(today,overviewZone(),range,await repo.catalogVersion(),undefined,listId);
async function p2Finish(repo,batch=64){
 for(let i=0;i<5000;i++)if(await repo.maintainPartitions(batch))return i+1;
 assert.fail('P2 maintenance did not finish');
}
function p2Legacy(store,oldWriter=false){
 const hidden=k=>k==='view-stat-ready'||oldWriter&&(k===p2State||k.startsWith(p2Prefix));
 return createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>hidden(k)?Promise.resolve(undefined):t.get(k),put:(k,v)=>oldWriter&&hidden(k)?Promise.resolve():t.put(k,v),remove:k=>oldWriter&&hidden(k)?Promise.resolve():t.remove(k),scan:async(p,...args)=>(await t.scan(p,...args)).filter(([k])=>!oldWriter||!hidden(k))}))},scope);
}
async function p2Oracle(repo,store,today=p2Day,range=14,listId=null){
 const {efficiencySummary}=await import('../../src/core/review-insights.js');
 const {summarizePoints}=await import('../../src/core/points.ts');
 const {shiftDay}=await import('../../src/core/civil-date.ts');
 const zone=overviewZone(),version=await repo.catalogVersion(),since=shiftDay(today,1-range);
 const full=await p2Legacy(store).statisticsWorkspace(today,zone,version,undefined,listId);
 const points=summarizePoints(full.data.tasks,{since,today,list:listId??'all'});
 const zero={positive:0,negative:0,net:0,count:0};
 const expected={viewVersion:version,today,zone,range,scopeListId:listId,balance:full.balance,
  efficiency:efficiencySummary(full.data.tasks,since,today,listId??'all'),
  points:{total:points.total,period:points.period,daily:Array.from({length:range},(_,i)=>{const date=shiftDay(since,i);return {date,...(points.daily.get(date)??zero)}})},
  habits:{habitCount:full.data.habits.reduce((n,h)=>n+h.days.filter(day=>day>=since&&day<=today).length,0),habitTrend:full.data.habitTrend}};
 const actual=await p2Query(repo,today,range,listId);assert.deepEqual(actual,expected);return actual;
}
const p2Date=date=>({kind:'date',date});
const p2Task=(n,plan,done,points=0,owner=list.id)=>({...task,id:id(n),listId:owner,start:typeof plan==='string'?p2Date(plan):plan,points,createdAt:'1900-01-01T00:00:00.000Z',updatedAt:done??at,status:done?'completed':'pending',completedAt:done});
const p2Habit=(n,configured=true)=>({kind:'habit',id:id(n),workspaceId:w,revision:'1',name:'Habit '+n,mode:'quantity',target:8,unit:'cup',archived:false,...(configured?{rhythm:[{from:'2026-06-01',days:[0,1,2,3,4,5,6],goal:7}]}:{})});
const p2Check=(n,h,day,amount,target)=>({kind:'checkin',id:id(n),workspaceId:w,revision:'1',habitId:h.id,day,amount,...(target===undefined?{}:{targetAtRecord:target,targetRevision:'1'})});
test('R5.8 P2 task mutations and scoped efficiency, signed points, cutoff and historical totals match full scan',async()=>use(async(repo,store)=>{
 const b={...list,id:id(75001),name:'B'},stamp='2026-12-05T12:00:00.000Z';
 const rows=[
  p2Task(75002,'2026-12-01','2026-12-05T12:00:00.000Z',13),
  p2Task(75003,'2026-12-06','2026-11-30T12:00:00.000Z',-7),
  p2Task(75004,'2026-12-05','2026-12-07T12:00:00.000Z',999),
  p2Task(75005,'2026-09-08','2026-12-06T12:00:00.000Z',4),
  p2Task(75006,'2026-09-07','2026-12-06T12:00:00.000Z',-3),
  p2Task(75007,null,'2024-12-31T12:00:00.000Z',30),
  p2Task(75008,null,'1999-12-31T12:00:00.000Z',-2),
  p2Task(75009,null,'2026-01-01T12:00:00.000Z',10,b.id),
  p2Task(75010,null,'2027-01-01T12:00:00.000Z',500,b.id),
  p2Task(75011,'2026-12-05',null,5),
  p2Task(75012,'2026-12-06','2026-12-06T12:00:00.000Z',0,b.id)];
 await repo.bootstrap({...initial,cursor:'1',rows:[list,b,task,...rows]});
 assert.equal(await p2Query(repo),null);await p2Finish(repo);
 const compare=async()=>{for(const r of [1,7,14,30,90])for(const l of [null,list.id,b.id])await p2Oracle(repo,store,p2Day,r,l)};
 await compare();
 const result=await p2Oracle(repo,store,p2Day,90);assert.equal(result.points.total.net,45);assert.equal(result.points.period.net,7);
 // 89-day late completion falls within a 90-day period; 90-day late
 // completion contributes to dated/onTime but not the period's plannedDone.
 assert.equal(result.efficiency.planned,6);assert.equal(result.efficiency.plannedDone,4);
 await p2Oracle(repo,store,'2026-12-03',90);await p2Oracle(repo,store,'2000-01-01',7);await p2Oracle(repo,store,'2027-01-02',90);
 const newId=id(75020),run=async(n,c,when=stamp)=>{await repo.execute(op(n),c,when);await compare()};
 await run(75020,{type:'task.create',id:newId,listId:list.id,title:'new',notes:'',priority:0,initial:{durationMinutes:30,points:5,startDate:'2026-12-04'}});
 await run(75021,{type:'task.schedule',id:newId,baseRevision:'1',start:p2Date('2026-12-01'),deadline:null,durationMinutes:45});
 await run(75022,{type:'task.complete',id:newId,baseRevision:'2'});
 await run(75023,{type:'task.points',id:newId,baseRevision:'3',points:-11});
 store.failNext();await assert.rejects(repo.execute(op(75024),{type:'task.delete',id:newId,baseRevision:'4'},stamp),/injected/);await compare();
 await run(75024,{type:'task.delete',id:newId,baseRevision:'4'});
 await run(75025,{type:'task.restore',id:newId,baseRevision:'5'});
 await run(75026,{type:'task.reopen',id:rows[0].id,baseRevision:'1'});
 await run(75027,p1Move(await repo.find(newId),b.id));
 const version=await repo.catalogVersion();await assert.rejects(repo.statisticsPartitions(p2Day,overviewZone(),91,version),/invalid P2/);
 const cancelled=new AbortController();cancelled.abort();await assert.rejects(repo.statisticsPartitions(p2Day,overviewZone(),14,version,cancelled.signal),/abort/i);
}));
test('R5.8 P2 habit snapshots, legacy goals, rhythm/lifecycle, checkin correction and journal undo match full scan',async()=>use(async(repo,store)=>{
 const h=p2Habit(75100),u=p2Habit(75101,false),legacy=p2Check(75102,h,'2026-11-30',5),snapshot=p2Check(75103,h,'2026-12-01',5,8),unconfigured=p2Check(75104,u,'2026-12-05',8,8);
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,h,u,legacy,snapshot,unconfigured]});await p2Finish(repo);
 const compare=async()=>{for(const n of [1,7,14,30,90])await p2Oracle(repo,store,p2Day,n);return p2Oracle(repo,store,p2Day,14)};
 assert.equal((await compare()).habits.habitCount,1);
 await repo.execute(op(75100),{type:'habit.edit',id:h.id,baseRevision:'1',name:h.name,target:4,archived:false},at);
 assert.equal((await compare()).habits.habitCount,2); // legacy changes, snapshot does not
 const record=id(75110);await repo.execute(op(75101),{type:'habit.checkin',id:record,habitId:h.id,habitRevision:'2',day:'2026-12-05',amount:2},at);await compare();
 await repo.execute(op(75102),{type:'habit.increment',id:record,baseRevision:'1',delta:3},at);
 assert.equal((await compare()).habits.habitCount,3);
 await repo.execute(op(75103),{type:'habit.logAdjust',id:record,baseRevision:'2',entryRevision:'2',amount:0},at);
 assert.equal((await compare()).habits.habitCount,2);
 await repo.execute(op(75104),{type:'habit.correct',id:record,baseRevision:'3',amount:0},at);await compare();
 await repo.execute(op(75105),{type:'habit.lifecycle',id:h.id,baseRevision:'2',day:'2026-12-05',status:'paused'},at);await compare();
 await repo.execute(op(75106),{type:'habit.lifecycle',id:h.id,baseRevision:'3',day:'2026-12-06',status:'active'},at);await compare();
 await repo.execute(op(75107),{type:'habit.rhythm',id:h.id,baseRevision:'4',day:'2026-12-06',days:[1,3],goal:2},at);await p2Oracle(repo,store,'2026-12-14',30);
 await repo.execute(op(75108),{type:'habit.target',id:h.id,baseRevision:'5',day:'2026-12-06',target:10},at);await compare();
 const v=await repo.catalogVersion(),partition=await repo.habitPartition(h.id,p2Day,180,v);
 const full=(await repo.listCheckins(h.id)).map(({habitId,day,amount,targetAtRecord})=>({habitId,day,amount,...(targetAtRecord===undefined?{}:{targetAtRecord})})).sort((a,b)=>a.day.localeCompare(b.day));
 assert.deepEqual(partition.records,full);assert.equal(partition.records.find(r=>r.day==='2026-12-05').amount,0);
}));
test('R5.8 P2 writes on both sides of backfill checkpoint, rollback, restart and legacy writer invalidate independently',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),old=p2Legacy(store,true);
 try{
  const h=p2Habit(75200),checks=[p2Check(75201,h,'2026-11-30',8),p2Check(75999,h,'2026-12-01',4,8)];
  const rows=Array.from({length:40},(_,i)=>p2Task(75300+i*10,'2026-12-01',null,i+1));
  await old.bootstrap({...initial,rows:[list,h,...checks,...rows]});
  assert.equal(await p2Query(repo),null);assert.equal(await repo.maintainPartitions(16),false);assert.equal(await repo.maintainPartitions(16),false);
  const state=await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p2State)));assert.ok(state.after>='view:'+rows[5].id&&state.after<'view:'+rows[25].id);
  const completed=r=>({...r,revision:'2',status:'completed',completedAt:at,updatedAt:at}),deleted=r=>({...r,revision:'2',status:'deleted',deletedAt:at,updatedAt:at});
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[completed(rows[2]),deleted(rows[3]),completed(rows[30]),deleted(rows[31]),{...checks[0],revision:'2',amount:0},{...checks[1],revision:'2',amount:8},p2Task(75250,'2026-12-01',at,5),p2Task(75998,'2026-12-01',at,-3)]});
  assert.equal(await p2Query(repo),null);store.close();store.reopen();store.failNext();
  await assert.rejects(repo.maintainPartitions(16),/injected/);assert.equal(await p2Query(repo),null);await p2Finish(repo,16);await p2Oracle(repo,store);
  await old.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[completed(rows[5])]});
  const stamps=await store.transact(p1Namespace,'readonly',async t=>({p2:JSON.parse(await t.get(p2State)).version,derived:JSON.parse(await t.get('view-derived-version'))}));
  assert.notEqual(stamps.p2,stamps.derived);assert.equal(stamps.derived,await repo.catalogVersion());assert.equal(await p2Query(repo),null);
  for(let i=0;i<500;i++){await repo.maintainPartitions(16);const s=await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p2State)));if(s.phase==='fill'&&s.after!==null)break}
  await old.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[completed(rows[6])]});assert.equal(await p2Query(repo),null);
  await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[completed(rows[7])]});assert.equal(await p2Query(repo),null);
  await p2Finish(repo,16);await p2Oracle(repo,store);
 }finally{store.destroy()}
});
test('R5.8 P2 natural month, DST, instant/floating dates and habit civil dates survive zone rebuild',async()=>{
 const saved=process.env.TZ,store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  process.env.TZ='UTC';
  const stamps=['2026-02-28T23:59:59.999Z','2026-03-01T00:00:00.000Z','2026-03-08T06:59:59.000Z','2026-03-08T07:00:00.000Z','2026-11-01T05:59:59.000Z','2026-11-01T06:00:00.000Z','2026-11-30T23:59:59.999Z','2026-12-01T00:00:00.000Z'];
  const rows=stamps.map((s,i)=>p2Task(76000+i,i%2?{kind:'floating',dateTime:s.slice(0,16)}:{kind:'instant',timestamp:s},s,i%2?-(i+1):i+1));
  const h=p2Habit(76100),checks=[p2Check(76101,h,'2026-11-30',8,8),p2Check(76102,h,'2026-12-01',8,8)];
  await repo.bootstrap({...initial,rows:[list,h,...rows,...checks]});await p2Finish(repo);
  const utc=await p2Oracle(repo,store,p2Day,90);await p2Oracle(repo,store,'2026-03-09',90);
  for(const zone of ['America/New_York','Asia/Tokyo']){
   process.env.TZ=zone;assert.equal(overviewZone(),zone);assert.equal(await p2Query(repo),null);await p2Finish(repo,16);
   const r=await p2Oracle(repo,store,p2Day,90);await p2Oracle(repo,store,'2026-03-09',90);
   assert.notDeepEqual(r.points.daily,utc.points.daily);assert.deepEqual(r.habits,utc.habits);
  }
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved;store.destroy()}
});
test('R5.8 P2 habit budget distinguishes configured count from catalogue count and preserves checkin count when trend is unavailable',async()=>use(async(repo,store)=>{
 const configured=Array.from({length:555},(_,i)=>p2Habit(77000+i)),extra=p2Habit(78000,false),record=p2Check(78001,extra,'2026-12-05',8,8);
 await repo.bootstrap({...initial,cursor:'1',rows:[list,task,...configured,extra,record]});await p2Finish(repo);
 const a=await p2Oracle(repo,store);assert.equal(a.habits.habitTrend.configured,555);assert.equal(a.habits.habitTrend.unconfigured,1);assert.equal(a.habits.habitTrend.unavailable,false);assert.equal(a.habits.habitCount,1);
 const extraConfigured={...extra,revision:'2',rhythm:configured[0].rhythm};
 await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[extraConfigured]});
 const b=await p2Oracle(repo,store);assert.equal(b.habits.habitTrend.configured,556);assert.equal(b.habits.habitTrend.unavailable,true);assert.deepEqual(b.habits.habitTrend.days,[]);assert.equal(b.habits.habitCount,1);
 const own=await repo.habitPartition(extra.id,p2Day,14,await repo.catalogVersion());assert.equal(own.records.length,1);
}));

// R5.8 P3: compare public pages/forecast against the original full entity
// scan and original selectors; never derive expected rows from P3 keys.
const p3State='view-p3-aggregate-state',p3Prefix='view-p3-aggregate:',p3Today='2026-12-06';
const p3Stamp=(date,time='12:00')=>new Date(date+'T'+time).toISOString();
function p3Legacy(store,writer=false){
 const hidden=k=>k==='view-stat-ready'||writer&&(k===p3State||k.startsWith(p3Prefix));
 return createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>hidden(k)?Promise.resolve(undefined):t.get(k),put:(k,v)=>writer&&hidden(k)?Promise.resolve():t.put(k,v),remove:k=>writer&&hidden(k)?Promise.resolve():t.remove(k),scan:async(p,...args)=>(await t.scan(p,...args)).filter(([k])=>!writer||!hidden(k))}))},scope);
}
async function p3Finish(repo,batch=32){
 for(let i=0;i<10000;i++)if(await repo.maintainEvidence(batch))return i+1;
 assert.fail('P3 maintenance did not finish');
}
async function p3Ready(repo,batch=32){
 await p3Finish(repo,batch);await finishOverview(repo);await p1Finish(repo,batch);
}
const p3Forecast=async(repo,today=p3Today,listId=null,estimate=30)=>repo.durationEvidence(today,overviewZone(),await repo.catalogVersion(),estimate,undefined,listId);
const p3Page=async(repo,date,kind,listId=null,limit=7,cursor=null,today=p3Today)=>repo.activityDrillPage(today,date,overviewZone(),await repo.catalogVersion(),kind,limit,cursor,undefined,listId);
async function p3ForecastOracle(repo,store,today=p3Today,listId=null,estimate=30){
 const {durationSamples,frozenDurationSamples,durationDiagnostics,durationForecast}=await import('../../src/core/duration-forecast.js');
 const version=await repo.catalogVersion(),zone=overviewZone(),full=await p3Legacy(store).statisticsWorkspace(today,zone,version,undefined,listId);
 const samples=durationSamples(full.data,today,listId??'all'),frozen=frozenDurationSamples(full.data,samples);
 const expected={viewVersion:version,today,zone,scopeListId:listId,pendingCount:full.data.forecastPendingCount,estimate,accuracy:'exact',diagnostics:durationDiagnostics(samples),forecast:durationForecast(samples,estimate),frozenDiagnostics:durationDiagnostics(frozen),frozenForecast:durationForecast(frozen,estimate)};
 const actual=await p3Forecast(repo,today,listId,estimate);assert.deepEqual(actual,expected);return actual;
}
async function p3DrillOracle(repo,store,date,kind,listId=null,limit=7,today=p3Today){
 const {prepareActivity}=await import('../../src/core/stats-drill.js');
 const version=await repo.catalogVersion(),zone=overviewZone(),full=await p3Legacy(store).statisticsWorkspace(today,zone,version,undefined,listId);
 const day=prepareActivity(full.data,listId??'all',true).day(date),expected=kind==='task'?day.tasks:day.sessions;
 let cursor=null,all=[],pages=0;
 do{
  const page=await p3Page(repo,date,kind,listId,limit,cursor,today);assert.ok(page);
  assert.equal(page.viewVersion,version);assert.equal(page.zone,zone);assert.equal(page.scopeListId,listId);assert.equal(page.date,date);assert.equal(page.kind,kind);assert.equal(page.total,expected.length);assert.equal(page.focusMinutes,day.focusMinutes);
  assert.deepEqual(page.rows,expected.slice(all.length,all.length+limit));
  all.push(...page.rows);cursor=page.next;if(cursor)assert.equal(page.rows.length,limit);
  assert.ok(++pages<=Math.ceil(expected.length/limit)+1);
 }while(cursor);
 assert.deepEqual(all,expected);assert.equal(new Set(all.map(r=>r.id)).size,all.length);
 assert.equal(pages,Math.max(1,Math.ceil(expected.length/limit)));return all;
}
test('R5.8 P3 drill pages preserve source order, exact totals, empty/full/tail pages and fenced cursors',async()=>{
 const store=sqliteFixture(),scans=[],gets=[],instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async scan(p,n,a){const page=await t.scan(p,n,a);if(m==='readonly')scans.push({p,n,count:page.length});return page},async get(k){if(m==='readonly')gets.push(k);return t.get(k)}}))},repo=createV3Repository(instrument,scope);
 try{
  const b={...list,id:id(81000),name:'B'},date='2026-12-05',stamp=p3Stamp(date),rows=Array.from({length:26},(_,i)=>({...p2Task(81100+i,date,stamp,i%3,i%2?list.id:b.id),sortKey:String(999-i%9).padStart(16,'0')}));
  const deleted={...p2Task(81200,date,null),status:'deleted',deletedAt:stamp,updatedAt:stamp},pending=p2Task(81201,date,null);
  const sessions=rows.map((r,i)=>overviewFocus(81300+25-i,r.id,p3Stamp(date,'09:00'),'finished',60001+i));
  sessions.push(overviewFocus(81326,null,p3Stamp(date,'10:00')),overviewFocus(81327,deleted.id,p3Stamp(date,'10:00')),overviewFocus(81328,pending.id,p3Stamp(date,'10:00')),overviewFocus(81329,rows[0].id,p3Stamp(date,'11:00'),'cancelled'));
  await repo.bootstrap({...initial,rows:[list,b,...rows,deleted,pending,...sessions]});
  assert.equal(await p3Page(repo,date,'task'),null);await p3Ready(repo);
  for(const owner of [null,list.id,b.id])for(const kind of ['task','focus'])for(const limit of [1,7,13,100])await p3DrillOracle(repo,store,date,kind,owner,limit);
  for(const kind of ['task','focus'])assert.deepEqual(await p3DrillOracle(repo,store,'2026-12-04',kind),[]);
  scans.length=gets.length=0;
  const first=await p3Page(repo,date,'focus',null,7),version=first.viewVersion;
  assert.ok(first.next);assert.ok(scans.every(s=>s.p.startsWith(p3Prefix+'drill:focus:all:'+date)||s.p===p3Prefix+'queue:'));assert.equal(scans.find(s=>s.p.includes(':drill:')).n,8);assert.ok(gets.filter(k=>k.startsWith('view:')).length<=14);
  await assert.rejects(p3Page(repo,date,'task',null,7,first.next),/cursor/);
  await assert.rejects(p3Page(repo,'2026-12-04','focus',null,7,first.next),/cursor/);
  await assert.rejects(p3Page(repo,date,'focus',b.id,7,first.next),/cursor/);
  await assert.rejects(p3Page(repo,date,'focus',null,7,{...first.next,after:'unrelated'}),/cursor/);
  await assert.rejects(p3Page(repo,date,'focus',null,101),/invalid drill query/);
  const peer=createV3Repository(store,scope);await peer.execute(op(81000),{type:'task.edit',id:rows[0].id,baseRevision:'1',patch:{title:'Changed title'}},stamp);
  await assert.rejects(repo.activityDrillPage(p3Today,date,overviewZone(),version,'focus',7,first.next),/view-changed/);
  await assert.rejects(p3Page(repo,date,'focus',null,7,first.next),/cursor/);
  await p3DrillOracle(repo,store,date,'focus');
  const cancelled=new AbortController();cancelled.abort();await assert.rejects(repo.activityDrillPage(p3Today,date,overviewZone(),await repo.catalogVersion(),'task',7,null,cancelled.signal),/abort/i);
 }finally{store.destroy()}
});

test('单日统计只读取对应月份，分页游标固定为调用时的值',async()=>{
 const store=sqliteFixture(),keys=[];
 let invalid;
 const repo=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,
  async get(k){if(m==='readonly')keys.push(k);if(k===invalid)return '[0,1]';return t.get(k)}
 }))},scope);
 try{
  const date='2026-12-05',stamp=p3Stamp(date),zone=overviewZone();
  const rows=Array.from({length:12},(_,i)=>p2Task(86010+i,date,stamp));
  const sessions=rows.map((r,i)=>overviewFocus(86040+i,r.id,p3Stamp(date,'08:00')));
  await repo.bootstrap({...initial,rows:[list,...rows,...sessions]});await p3Ready(repo);
  const version=await repo.catalogVersion();
  for(const owner of [null,list.id])for(const kind of ['task','focus']){
   keys.length=0;
   const first=await repo.activityDrillPage(p3Today,date,zone,version,kind,7,null,undefined,owner);
   assert.equal(first.total,12);assert.equal(first.rows.length,7);assert.ok(first.next);
   const prefix=owner?'view-list-aggregate:list:'+owner+':':'view-aggregate:';
   assert.deepEqual(keys.filter(k=>k.includes(':month:')),[prefix+'month:2026-12']);
   assert.ok(keys.includes(prefix+'totals'));
   const cursor={...first.next};
   keys.length=0;
   const pending=repo.activityDrillPage(p3Today,date,zone,version,kind,7,cursor,undefined,owner);
   cursor.after='changed-after-call';cursor.version='invalid';
   const last=await pending;
   assert.equal(last.total,12);assert.equal(last.rows.length,5);assert.equal(last.next,null);
   assert.deepEqual(keys.filter(k=>k.includes(':month:')),[prefix+'month:2026-12']);
   assert.equal(new Set([...first.rows,...last.rows].map(r=>r.id)).size,12);
   await assert.rejects(repo.activityDrillPage(p3Today,date,zone,version,kind,7,cursor,undefined,owner),/cursor/);
  }
 for(const prefix of ['view-aggregate:','view-list-aggregate:list:'+list.id+':']){
   const owner=prefix==='view-aggregate:'?null:list.id;
   invalid=prefix+'totals';
   await assert.rejects(p3Page(repo,date,'task',owner),/invalid statistics aggregate totals/);
   invalid=prefix+'month:2026-12';
   await assert.rejects(p3Page(repo,date,'focus',owner),/invalid statistics aggregate bucket/);
  }
 }finally{store.destroy()}
});

test('统计查询在取消后停止读取，事务结束时取消也不能发布数据',async()=>{
 const store=sqliteFixture();
 let controller,stop,atCommit=false,extra=0;
 const repo=createV3Repository({async transact(s,m,fn){
  const track=k=>{
   if(m!=='readonly'||!controller)return;
   if(controller.signal.aborted)extra++;
   if(stop?.(k))controller.abort();
  };
  const result=await store.transact(s,m,t=>fn({...t,
   async get(k){const result=await t.get(k);track(k);return result},
   async scan(k,...args){const result=await t.scan(k,...args);track(k);return result}
  }));
  if(m==='readonly'&&atCommit)controller.abort();
  return result;
 }},scope);
 try{
  const date='2026-12-05',zone=overviewZone(),habit=p2Habit(86070),done=p2Task(86071,date,p3Stamp(date));
  await repo.bootstrap({...initial,rows:[list,habit,done,overviewFocus(86072,done.id,p3Stamp(date,'08:00'))]});
  await p3Ready(repo);await p2Finish(repo);
  const v=await repo.catalogVersion();
  const month=k=>k.includes(':month:'),derived=k=>k==='view-derived-version';
  for(const [run,until] of [
   [s=>repo.statisticsOverview(p3Today,zone,v,s),month],
   [s=>repo.statisticsOverview(p3Today,zone,v,s,list.id),month],
   [s=>repo.activityDrillPage(p3Today,date,zone,v,'focus',7,null,s,list.id),month],
   [s=>repo.activityDrillPage(p3Today,date,zone,v,'task',7,null,s),k=>k.includes(':drill:task:')],
   [s=>repo.statisticsPartitions(p3Today,zone,14,v,s),derived],
   [s=>repo.durationEvidence(p3Today,zone,v,30,s),derived],
   [s=>repo.habitPartition(habit.id,p3Today,30,v,s),derived]
  ]){
   for(const commit of [false,true]){
    controller=new AbortController();extra=0;atCommit=commit;stop=commit?null:until;
    await assert.rejects(run(controller.signal),{name:'AbortError'});
    assert.ok(controller.signal.aborted);assert.equal(extra,0);
   }
  }
 }finally{store.destroy()}
});

test('统计拒绝存储中与请求身份不符的同类清单或习惯',async()=>{
 const store=sqliteFixture(),other={...list,id:id(86080)},habit=p2Habit(86081);
 let redirect=false;
 const repo=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,
  async get(k){
   if(redirect&&k==='view:'+list.id)return canonical(other);
   if(redirect&&k==='view:'+habit.id)return canonical({...habit,id:id(86082)});
   return t.get(k);
  }
 }))},scope);
 try{
  await repo.bootstrap({...initial,rows:[list,other,task,habit]});
  await p3Ready(repo);await p2Finish(repo);
  const v=await repo.catalogVersion(),zone=overviewZone();
  redirect=true;
  for(const run of [
   ()=>repo.statisticsOverview(p3Today,zone,v,undefined,list.id),
   ()=>repo.statisticsWorkspace(p3Today,zone,v,undefined,list.id),
   ()=>repo.statisticsPartitions(p3Today,zone,14,v,undefined,list.id),
   ()=>repo.activityDrillPage(p3Today,p3Today,zone,v,'task',7,null,undefined,list.id),
   ()=>repo.durationEvidence(p3Today,zone,v,30,undefined,list.id),
   ()=>repo.habitPartition(habit.id,p3Today,14,v)
  ])await assert.rejects(run(),/invalid .*row|identity/);
 }finally{store.destroy()}
});

test('R5.8 P3 exact forecast, 500-sample quantiles, same-day exclusion, frozen estimates and overlapping/late focus',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  const b={...list,id:id(82000),name:'B'},first='2026-12-03',second='2026-12-04';
  const pending=Array.from({length:12},(_,i)=>({...p2Task(82100+i,first,null,0,list.id),durationMinutes:20+i}));
  await repo.bootstrap({...initial,rows:[list,b,...pending]});
  await repo.freezePlanBaseline(first,overviewZone(),await repo.catalogVersion(),p3Stamp(first,'08:00'));
  const done=pending.map((r,i)=>({...r,revision:'2',status:'completed',completedAt:p3Stamp(first),updatedAt:p3Stamp(first),durationMinutes:35+i}));
  const focus=done.map((r,i)=>overviewFocus(82300+i,r.id,p3Stamp(first,'09:00'),'finished',60001*(i+10)));
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[...done,...focus]});
  await p3Ready(repo);
  const a=await p3ForecastOracle(repo,store,first);assert.equal(a.diagnostics.count,12);assert.equal(a.diagnostics.evaluated,0);assert.equal(a.frozenDiagnostics.count,12);assert.notDeepEqual(a.forecast,a.frozenForecast);
  const more=Array.from({length:510},(_,i)=>({...p2Task(83000+i,second,p3Stamp(second),0,i%3?list.id:b.id),durationMinutes:10+i%31}));
  const sessions=more.map((r,i)=>overviewFocus(84000+i,r.id,i===0?'2025-01-01T01:00:00.000Z':p3Stamp(second,'08:00'),'finished',60000*(i%53+1)));
  // The only valid focus for the extra task is the historical one; late
  // focus, cancelled and unbound rows must not add evidence.
  const extra=p2Task(85000,second,p3Stamp(second)),bad=p2Task(85001,second,p3Stamp(second));
  const extraFocus=[overviewFocus(85010,extra.id,'2025-01-01T01:00:00.000Z','finished',60001),overviewFocus(85011,extra.id,p3Stamp(second,'13:00')),overviewFocus(85012,extra.id,p3Stamp(second,'09:00'),'cancelled'),overviewFocus(85013,null,p3Stamp(second,'09:00')),overviewFocus(85014,bad.id,p3Stamp(second,'09:00'),'finished',3600000),overviewFocus(85015,bad.id,p3Stamp(second,'09:30'),'finished',3600000)];
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[...more,extra,bad]});await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[...sessions,...extraFocus]});assert.equal(await p3Forecast(repo),null);await p3Ready(repo,64);
  const result=await p3ForecastOracle(repo,store);assert.equal(result.diagnostics.count,523);assert.equal(result.forecast.count,500);assert.equal(result.diagnostics.evaluated,200);assert.equal(result.frozenDiagnostics.count,12);
  for(const owner of [list.id,b.id])for(const estimate of [1,30,1440])await p3ForecastOracle(repo,store,p3Today,owner,estimate);
  await repo.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[{...done[0],revision:'3',durationMinutes:120},overviewFocus(85100,done[1].id,p3Stamp(first,'09:00'),'finished',120000)]});assert.equal(await p3Forecast(repo),null);
  await p3Ready(repo);const updated=await p3ForecastOracle(repo,store);assert.equal(updated.diagnostics.count,522);assert.equal(updated.frozenDiagnostics.count,11);
  await repo.execute(op(82000),{type:'task.reopen',id:extra.id,baseRevision:'1'},p3Stamp(p3Today));await p3Ready(repo);assert.equal((await p3ForecastOracle(repo,store)).diagnostics.count,521);
 }finally{store.destroy()}
});
test('R5.8 P3 migration and backfill interleaving, queue restart, atomic failure and old writer invalidate exact evidence',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),old=p3Legacy(store,true);
 try{
  const b={...list,id:id(86000),name:'B'},c={...list,id:id(86001),name:'C'},date='2026-12-05',target=p2Task(86999,date,p3Stamp(date,'23:00'));
  const focus=Array.from({length:48},(_,i)=>overviewFocus(86100+i,target.id,new Date(Date.parse(p3Stamp(date,'01:00'))+i*120000).toISOString(),'finished',60001));
  await old.bootstrap({...initial,rows:[list,b,c,target,...focus]});
  await repo.maintainEvidence(16);await repo.maintainEvidence(16); // focus IDs precede task ID
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...target,revision:'2',listId:b.id},overviewFocus(86050,target.id,p3Stamp(date,'00:00')),overviewFocus(87000,target.id,p3Stamp(date,'04:00'))]});
  assert.equal(await p3Forecast(repo),null);await p3Ready(repo,16);
  await p3ForecastOracle(repo,store,p3Today,b.id);assert.equal((await p3DrillOracle(repo,store,date,'focus',b.id)).length,50);
  await repo.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...target,revision:'3',listId:c.id}]});
  assert.equal(await p3Forecast(repo),null);assert.equal(await p3Page(repo,date,'focus',b.id),null);assert.equal(await repo.maintainEvidence(16),false);
  let checkpoint=await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p3Prefix+'queue:'+target.id)));assert.ok(checkpoint.after);
  store.close();store.reopen();store.failNext();await assert.rejects(repo.maintainEvidence(16),/injected/);
  assert.deepEqual(await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p3Prefix+'queue:'+target.id))),checkpoint);
  await repo.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[{...target,revision:'4',listId:list.id},overviewFocus(87001,target.id,p3Stamp(date,'00:10'))]});
  assert.equal(await p3Forecast(repo),null);await p3Ready(repo,16);assert.equal((await p3DrillOracle(repo,store,date,'focus',list.id)).length,51);
  for(const owner of [null,b.id,c.id,list.id])await p3ForecastOracle(repo,store,p3Today,owner);
  await old.receiveCommit({workspaceId:w,from:'3',to:'4',changes:[{...target,revision:'5',listId:b.id,durationMinutes:90}]});
  assert.equal(await p3Forecast(repo),null);assert.equal(await p3Page(repo,date,'focus'),null);assert.equal(await repo.maintainEvidence(16),false);
  await old.receiveCommit({workspaceId:w,from:'4',to:'5',changes:[{...target,revision:'6',listId:c.id,durationMinutes:60}]});
  await p3Ready(repo,16);assert.equal((await p3DrillOracle(repo,store,date,'focus',c.id)).length,51);await p3ForecastOracle(repo,store,p3Today,c.id);
  await repo.receiveCommit({workspaceId:w,from:'5',to:'6',changes:[{...target,revision:'7',status:'deleted',completedAt:null,deletedAt:p3Stamp(p3Today),updatedAt:p3Stamp(p3Today),listId:c.id}]});
  await p3Ready(repo,16);assert.equal((await p3DrillOracle(repo,store,date,'focus',c.id)).length,0);assert.equal((await p3DrillOracle(repo,store,date,'focus')).filter(r=>r.availableTask).length,0);assert.equal((await p3ForecastOracle(repo,store)).diagnostics.count,0);
 }finally{store.destroy()}
});
test('R5.9 P3 shared queue budget, multi-owner atomic rollback and exact restart',async()=>{
 const store=sqliteFixture(),date='2026-12-05',rows=Array.from({length:80},(_,i)=>p2Task(95000+i,date,p3Stamp(date,'23:00'))),b={...list,id:id(94999),name:'B'};
 const focus=rows.map((r,i)=>overviewFocus(96000+i,r.id,p3Stamp(date,'09:00'))),long=Array.from({length:48},(_,i)=>overviewFocus(97000+i,rows[40].id,new Date(Date.parse(p3Stamp(date,'12:00'))+i*120000).toISOString()));
 const queue=p3Prefix+'queue:',owned=p3Prefix+'owner:',observed=[];
 let sample=null,slowOwner=false;
 const instrument={transact:(ns,mode,fn)=>store.transact(ns,mode,t=>fn({...t,async scan(p,n,a){const page=await t.scan(p,n,a);if(sample&&mode==='readwrite'&&(p===queue||p.startsWith(owned)))sample.scans.push({p,n,rows:page.length});return page},async remove(k){if(sample&&mode==='readwrite'&&k.startsWith(queue)){sample.removed++;if(slowOwner){slowOwner=false;await new Promise(resolve=>setTimeout(resolve,25))}}return t.remove(k)}}))};
 const repo=createV3Repository(instrument,scope);
 const snapshot=()=>store.transact(p1Namespace,'readonly',t=>t.scan(p3Prefix));
 const step=async(batch=32)=>{sample={scans:[],removed:0};const start=performance.now();try{return await repo.maintainEvidence(batch)}finally{observed.push({...sample,ms:performance.now()-start});sample=null}};
 try{
  await repo.bootstrap({...initial,rows:[list,b,...rows,...focus,...long]});
  for(let i=0;i<100;i++){const phase=await store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p3State)??'null')?.phase);if(phase==='ready')break;await step();}
  assert.equal(await store.transact(p1Namespace,'readonly',async t=>(await t.scan(queue)).length),80);
  assert.equal(await p3Forecast(repo),null);
  const before=await snapshot();store.failNext();await assert.rejects(step(),/injected/);assert.deepEqual(await snapshot(),before);assert.ok(observed.at(-1).removed>1);
  // An intentionally slow owner must commit alone; do not begin another
  // owner after the soft boundary. This is not a hard IDB deadline.
  slowOwner=true;await step();assert.equal(observed.at(-1).removed,1);assert.ok(observed.at(-1).ms>=20);
  await step();assert.ok(observed.at(-1).removed>1);assert.ok(await p3Forecast(repo)===null);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...rows[0],revision:'2',listId:b.id},{...rows[40],revision:'2',listId:b.id}]});
  store.close();store.reopen();
  let calls=0;while(true){calls++;if(await step())break;assert.ok(calls<80)}
  const queueSteps=observed.filter(s=>s.scans.some(x=>x.p===queue));
  for(const s of queueSteps){const owners=s.scans.filter(x=>x.p===queue&&x.rows).length,records=s.scans.filter(x=>x.p.startsWith(owned)).reduce((sum,x)=>sum+Math.min(x.rows,x.n-1),0);assert.ok(owners+records<=32);assert.ok(owners<=32);assert.ok(s.scans.every(x=>x.n<=33));}
  assert.ok(queueSteps.some(s=>s.removed>1));assert.ok(calls<30);
  await p3Ready(repo);await p3ForecastOracle(repo,store);await p3ForecastOracle(repo,store,p3Today,b.id);await p3DrillOracle(repo,store,date,'focus',b.id);
  console.log('R59_QUEUE '+JSON.stringify({owners:80,remainingCalls:calls,queueSteps:queueSteps.length,maxMs:Math.max(...queueSteps.filter(x=>x.removed!==1).map(x=>x.ms)),maxOwners:Math.max(...queueSteps.map(x=>x.removed))}));
 }finally{store.destroy()}
});
test('R5.9 status snapshot reuses metadata and fence, rejects old writer and preserves independent flags',async()=>use(async(repo,store)=>{
 await p3Ready(repo);for(const fn of [repo.maintainPartitions,repo.maintainReviewReport])for(let i=0;!await fn(32);i++)assert.ok(i<100);
 const keys=[],instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){keys.push(k);return t.get(k)}}))},peer=createV3Repository(instrument,scope);
 const before=await peer.indexMaintenanceStatus();assert.deepEqual(before,Array(12).fill(true));
 assert.equal(keys.filter(k=>k==='meta').length,1);assert.equal(keys.filter(k=>k==='view-derived-version').length,1);
 await store.transact(p1Namespace,'readwrite',async t=>{const m=JSON.parse(await t.get('meta'));m.viewVersion=String(BigInt(m.viewVersion)+1n);await t.put('meta',JSON.stringify(m))});
 keys.length=0;assert.deepEqual(await peer.indexMaintenanceStatus(),[true,true,true,...Array(9).fill(false)]);assert.equal(keys.filter(k=>k==='meta').length,1);assert.equal(keys.filter(k=>k==='view-derived-version').length,1);
}));
test('R5.8 P3 civil month and DST boundary rebuild preserves original drill and forecast attribution',async()=>{
 const saved=process.env.TZ,store=sqliteFixture(),repo=createV3Repository(store,scope);
 try{
  process.env.TZ='UTC';
  const stamps=['2026-02-28T23:59:59.999Z','2026-03-01T00:00:00.000Z','2026-03-08T06:59:59.000Z','2026-03-08T07:00:00.000Z','2026-11-01T05:59:59.000Z','2026-11-01T06:00:00.000Z','2026-11-30T23:59:59.999Z','2026-12-01T00:00:00.000Z'];
  const rows=stamps.map((s,i)=>p2Task(88000+i,null,s)),sessions=rows.map((r,i)=>overviewFocus(88100+i,r.id,new Date(Date.parse(r.completedAt)-120000).toISOString()));
  await repo.bootstrap({...initial,rows:[list,...rows,...sessions]});await p3Ready(repo);
  const compare=async()=>{for(const today of ['2026-03-09',p3Today])await p3ForecastOracle(repo,store,today);for(const date of ['2026-02-28','2026-03-01','2026-03-08','2026-11-01','2026-11-30','2026-12-01'])for(const kind of ['task','focus'])await p3DrillOracle(repo,store,date,kind,null,2)};
  await compare();
  for(const zone of ['America/New_York','Asia/Tokyo']){
   process.env.TZ=zone;assert.equal(overviewZone(),zone);assert.equal(await p3Forecast(repo),null);assert.equal(await p3Page(repo,'2026-11-30','task'),null);await p3Ready(repo);await compare();
  }
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved;store.destroy()}
});
test('R5.8 P3 dense evidence exceeds unchanged logical budget without returning truncated diagnostics',async()=>use(async(repo,store)=>{
 await p3Ready(repo);
 // Budget-only fixture: directly seed valid compact evidence, not full
 // authoritative rows, to exercise the actual reader's 24MiB guard cheaply.
 // Full projection correctness is independently tested above.
 const date='2026-12-05',completedAt=Date.parse(p3Stamp(date)),prefix=p3Prefix+'sample:all:'+date+':',num=36000;
 await store.transact(p1Namespace,'readwrite',async t=>{
  for(let i=0;i<num;i++){
   const v={id:id(90000+i),date,completedAt,estimate:30,actual:15,firstFocus:completedAt-900000};
   await t.put(prefix+new Date(completedAt).toISOString()+':'+v.id,canonical(v));
  }
 });
 const version=await repo.catalogVersion();
 assert.deepEqual(await p3Forecast(repo),{viewVersion:version,today:p3Today,zone:overviewZone(),scopeListId:null,unavailable:'budget'});
 const other=await p3Forecast(repo,p3Today,list.id);assert.equal(other.diagnostics.count,0);assert.equal(other.forecast,null);
}));

// R5.8 P4: the original entity-scan review is the independent oracle.
const p4Use=async fn=>{const store=sqliteFixture();try{await fn(createV3Repository(store,scope),store)}finally{store.destroy()}};
const p4State='view-p4-aggregate-state',p4Prefix='view-p4-aggregate:';
const p4Today='2026-12-06',p4Period={since:'2026-12-04',until:'2026-12-06'},p4Previous={since:'2026-12-01',until:'2026-12-03'};
const p4Floating=dateTime=>({kind:'floating',dateTime});
const p4Instant=timestamp=>({kind:'instant',timestamp});
async function p4Finish(repo,batch=16){
 for(let i=0;i<10000;i++)if(await repo.maintainReviewReport(batch))return;
 assert.fail('P4 maintenance did not finish');
}
async function p4Ready(repo,batch=16){await p3Ready(repo,batch);await p2Finish(repo,batch);await p4Finish(repo,batch)}
function p4Legacy(store,writer=false){
 const hidden=k=>writer?(k===p4State||k.startsWith(p4Prefix)):['view-review-ready','view-stat-ready'].includes(k);
 return createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>hidden(k)?Promise.resolve(undefined):t.get(k),put:(k,v)=>writer&&hidden(k)?Promise.resolve():t.put(k,v),remove:k=>writer&&hidden(k)?Promise.resolve():t.remove(k),scan:async(p,...args)=>(await t.scan(p,...args)).filter(([k])=>!writer||!hidden(k))}))},scope);
}
const p4Summary=async(repo,p=p4Period,prior=p4Previous,today=p4Today)=>repo.reviewReportSummary(p,prior,today,overviewZone(),await repo.catalogVersion());
const p4Page=async(repo,kind,limit=3,cursor=null,p=p4Period,today=p4Today)=>repo.reviewReportPage(p,today,overviewZone(),await repo.catalogVersion(),kind,limit,cursor);
const p4Exact=s=>{assert.equal(s.status,'exact');return s.value};
const p4Pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]]));
const p4Metrics=m=>({...p4Pick(m.visual.metrics,['completed','plannedMinutes','focusMinutes','points']),outstanding:m.r.outstanding.length,overdue:m.r.overdue.length,...p4Pick(m.visual.insights,['deadlineTotal','deadlineMet']),efficiency:p4Pick(m.visual.insights,['planned','plannedDone','dated','onTime','completionRate','onTimeRate']),trend:m.visual.trend});
async function p4Oracle(repo,store,p=p4Period,prior=p4Previous,today=p4Today){
 const {shiftDay}=await import('../../src/core/v3/planning.ts'),zone=overviewZone(),v=await repo.catalogVersion(),legacy=p4Legacy(store);
 const expected=await legacy.reviewModel(p,prior,today,zone,v),before=shiftDay(prior.since,-1),prev=await legacy.reviewModel(prior,{since:before,until:before},today,zone,v);
 const actual=await p4Summary(repo,p,prior,today);
 assert.equal(actual.viewVersion,v);assert.equal(actual.zone,zone);assert.deepEqual(actual.period,p);assert.deepEqual(actual.previous,prior);
 assert.deepEqual(p4Exact(actual.metrics),{current:p4Metrics(expected),previous:p4Metrics(prev)});
 assert.deepEqual(p4Exact(actual.habits),{habits:expected.r.habits,habitCount:expected.r.habitCount,previousHabitCount:expected.previous.metrics.habitCount});
 const conflict=p4Exact(actual.conflicts);assert.equal(conflict.conflictCount,expected.r.conflictCount);assert.equal(conflict.previousConflictCount,expected.previous.metrics.conflicts);
 assert.deepEqual(p4Exact(actual.deviation),p4Pick(expected.visual.insights,['matched','estimated','actual','bias','medianError']));
 assert.deepEqual(p4Exact(actual.longTrend),{months:expected.visual.months,goalProgress:p4Pick(expected.visual.insights,['month','yearlyCompleted','yearlyFocus','monthlyCompleted','monthlyFocus'])});
 for(const k of ['baseline','habitAssociation','listTime'])assert.deepEqual(actual[k],{status:'full-path-required'});
 return {actual,expected};
}
async function p4All(repo,kind,limit=3,p=p4Period,today=p4Today){
 let cursor=null,rows=[],pages=0;const seen=new Set();
 do{
  const page=await p4Page(repo,kind,limit,cursor,p,today),value=p4Exact(page);assert.ok(value.rows.length<=limit);
  assert.deepEqual(page.period,p);assert.equal(page.kind,kind);assert.equal(page.viewVersion,await repo.catalogVersion());
  for(const row of value.rows){assert.ok(!seen.has(row.id),'duplicate '+row.id);seen.add(row.id);rows.push(row)}
  cursor=value.next;assert.ok(++pages<2000,'pagination failed to progress');
 }while(cursor);
 return rows;
}
const p4Sort=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
async function p4PagesOracle(repo,store,p=p4Period,prior=p4Previous,today=p4Today,limits=[1,3,100]){
 const v=await repo.catalogVersion(),full=await p4Legacy(store).reviewModel(p,prior,today,overviewZone(),v);
 for(const limit of limits){
  for(const k of ['completed','planned','outstanding','overdue'])assert.deepEqual(p4Sort(await p4All(repo,k,limit,p,today)),p4Sort(full.r[k]));
  assert.deepEqual(p4Sort(await p4All(repo,'action',limit,p,today)),p4Sort(full.commands));
 }
 return full;
}
test('R5.8 P4 summary and historical deviation exactly match independent review including overlaps and late focus',async()=>p4Use(async(repo,store)=>{
 const date='2026-12-05',done=p3Stamp(date,'12:00'),a={...p2Task(91001,date,done,9),deadline:p2Date(date)},b={...p2Task(91002,'2026-12-04',done,-3),durationMinutes:40,deadline:p4Instant(p3Stamp(date,'11:00'))},c=p2Task(91003,'2026-12-01',p3Stamp('2026-12-02'),5),old=p2Task(91004,'2020-01-01',null),pending=p2Task(91005,date,null),future=p2Task(91006,'2026-12-06',p3Stamp('2026-12-07'),4);
 const h=p2Habit(91007,false),h2=p2Habit(91008,true);
 const focus=[overviewFocus(91100,a.id,p3Stamp(date,'09:00'),'finished',1800000),overviewFocus(91101,a.id,p3Stamp(date,'09:10'),'finished',1800000),overviewFocus(91102,a.id,p3Stamp(date,'11:50'),'finished',1200000),overviewFocus(91103,b.id,'2020-01-01T00:00:00.000Z','finished',900000),overviewFocus(91104,b.id,p3Stamp(date,'12:30'),'finished',600000),overviewFocus(91105,null,p3Stamp(date,'08:00'),'finished',89999),overviewFocus(91106,null,p3Stamp(date,'08:01'),'finished',90001)];
 await repo.bootstrap({...initial,rows:[list,a,b,c,old,pending,future,h,h2,...focus,p2Check(91200,h,date,3,3),p2Check(91201,h,'2026-12-01',7),p2Check(91202,h2,'2026-12-02',8)]});
 assert.equal((await p4Summary(repo)).metrics.status,'not-ready');await p4Ready(repo);
 const {actual,expected}=await p4Oracle(repo,store);
 assert.equal(actual.metrics.value.current.plannedMinutes,130);assert.equal(actual.metrics.value.current.overdue,1);
 assert.equal(actual.metrics.value.current.deadlineTotal,2);assert.equal(actual.metrics.value.current.deadlineMet,1);
 assert.deepEqual(actual.deviation.value,{matched:2,estimated:70,actual:75,bias:5,medianError:27.5});
 assert.equal((await p3Forecast(repo)).diagnostics.count,1);assert.equal(expected.r.completed.length,2);
 const historical={since:'2020-01-01',until:'2020-01-02'},prior={since:'2019-12-30',until:'2019-12-31'};await p4Oracle(repo,store,historical,prior);
 await p4PagesOracle(repo,store);const raw=await p4Legacy(store).statisticsWorkspace(p4Today,overviewZone(),await repo.catalogVersion());const wanted=raw.data.sessions.filter(f=>{const d=new Date(f.startedAt);return d>=new Date(p4Period.since+'T00:00')&&d<new Date('2026-12-07T00:00')});
 const actualFocus=await p4All(repo,'focus',2);assert.deepEqual(p4Sort(actualFocus.map(f=>p4Pick(f,['id','taskId','startedAt','endedAt','seconds','mode']))),p4Sort(wanted));
}));
test('R5.8 P4 cross-day conflicts and action eligibility, authoritative revisions and cursor fences',async()=>p4Use(async(repo,store)=>{
 const date='2026-12-05',day='2026-12-04',a={...p2Task(92001,p4Floating(date+'T00:05'),null),durationMinutes:30},b={...p2Task(92002,p4Floating(day+'T23:50'),null),durationMinutes:30},touch={...p2Task(92003,p4Floating(date+'T00:35'),null),durationMinutes:30};
 const event={kind:'calendar',id:id(92004),workspaceId:w,revision:'1',title:'remote segment collision',start:p4Floating('2026-12-07T10:00'),end:p4Floating('2026-12-07T11:00'),archived:false};
 const segment={...p2Task(92005,date,null),plan:{minutes:30,locked:false,segments:[{id:id(92006),dateTime:'2026-12-07T10:15',minutes:30}]}};
 const locked={...p2Task(92007,date,null),plan:{minutes:30,locked:true,segments:[]}},waiting={...p2Task(92008,date,null),executionHold:{kind:'waiting',date,reason:'reply'}},snoozed={...p2Task(92009,date,null),executionHold:{kind:'snoozed',date:'2026-12-07',reason:''}},expired={...p2Task(92010,date,null),executionHold:{kind:'snoozed',date,reason:''}},absolute=p2Task(92011,p4Instant(p3Stamp(date,'17:00')),null),future=p2Task(92012,'2026-12-07',null);
 const series={kind:'series',id:id(92013),workspaceId:w,revision:'1',listId:list.id,frequency:'daily',interval:1,startsOn:date,endsOn:null,title:'repeat',notes:'',priority:0,archived:false};
 const repeat={...p2Task(92014,date,null),occurrence:{seriesId:series.id,day:date,ruleRevision:'1',mode:'fixed',previousId:null,completedOn:null}};
 const old=p2Task(92015,'2025-01-01',null),rows=[a,b,touch,segment,locked,waiting,snoozed,expired,absolute,future,repeat,old];
 await repo.bootstrap({...initial,rows:[list,series,event,...rows]});await p4Ready(repo);
 const {actual}=await p4Oracle(repo,store);assert.deepEqual(actual.conflicts.value.current,[a.id,b.id,segment.id].sort());
 const full=await p4PagesOracle(repo,store);assert.deepEqual(full.commands.map(c=>c.id).sort(),[a.id,b.id,touch.id,expired.id,old.id].sort());
 assert.deepEqual(full.commands.find(c=>c.id===a.id),{type:'task.schedule',id:a.id,baseRevision:'1',start:p4Floating('2026-12-07T00:05'),deadline:null,durationMinutes:30});
 const first=await p4Page(repo,'action',1),cursor=p4Exact(first).next;assert.ok(cursor);
 await assert.rejects(p4Page(repo,'planned',1,cursor),/cursor/);await assert.rejects(p4Page(repo,'action',101),/invalid review page query/);
 await repo.execute(op(92000),{type:'task.edit',id:a.id,baseRevision:'1',patch:{title:'peer edit'}},p3Stamp(date));
 await assert.rejects(repo.reviewReportPage(p4Period,p4Today,overviewZone(),first.viewVersion,'action',1,cursor),/view-changed/);
 await assert.rejects(p4Page(repo,'action',1,cursor),/cursor/);await assert.rejects(repo.execute(op(92001),full.commands.find(c=>c.id===a.id),p3Stamp(date),'application',first.viewVersion),/view-changed/);
 await p4PagesOracle(repo,store);
}));
test('R5.8 P4 backfill interleaving, rollback and old writer invalidate/rebuild',async()=>p4Use(async(repo,store)=>{
 const old=p4Legacy(store,true),date='2026-12-05',rows=Array.from({length:24},(_,i)=>p2Task(93000+i,date,null));
 await old.bootstrap({...initial,rows:[list,...rows]});await repo.maintainReviewReport(16);await repo.maintainReviewReport(16);
 const checkpoint=()=>store.transact(p1Namespace,'readonly',async t=>JSON.parse(await t.get(p4State)));
 const before=await checkpoint();assert.ok(before.after);
 store.failNext();await assert.rejects(repo.maintainReviewReport(16),/injected/);assert.deepEqual(await checkpoint(),before);
 await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...rows[0],revision:'2',start:p2Date('2020-01-01')},{...rows.at(-1),revision:'2',status:'completed',completedAt:p3Stamp(date),updatedAt:p3Stamp(date)},p2Task(92999,date,null),p2Task(93100,date,null)]});
 assert.equal((await p4Summary(repo)).metrics.status,'not-ready');await p4Ready(repo,16);await p4Oracle(repo,store);await p4PagesOracle(repo,store);
 await old.receiveCommit({workspaceId:w,from:'1',to:'2',changes:[{...rows[1],revision:'2',start:p4Floating(date+'T10:00'),durationMinutes:50}]});
 const stale=await p4Summary(repo);assert.equal(stale.metrics.status,'not-ready');assert.equal(stale.conflicts.status,'not-ready');assert.equal((await p4Page(repo,'planned')).status,'not-ready');
 await p4Ready(repo,16);await p4Oracle(repo,store);await p4PagesOracle(repo,store);
}));
test('R5.8 P4 zone rebuild and civil/DST boundaries preserve original review',async()=>p4Use(async(repo,store)=>{
 const saved=process.env.TZ;try{
 process.env.TZ='UTC';
 const done=['2026-02-28T23:59:59.999Z','2026-03-01T00:00:00.000Z','2026-03-08T06:59:59.000Z','2026-03-08T07:00:00.000Z','2026-11-01T05:59:59.000Z','2026-11-01T06:00:00.000Z'].map((s,i)=>({...p2Task(94000+i,null,s,i-2),deadline:p4Instant(s)}));
 const spring=p2Task(94010,p4Floating('2026-03-08T02:30'),null),fold=p2Task(94011,p4Floating('2026-11-01T01:30'),null),normal=p2Task(94012,p4Floating('2026-11-01T02:30'),null);
 await repo.bootstrap({...initial,rows:[list,...done,spring,fold,normal,...done.map((r,i)=>overviewFocus(94100+i,r.id,new Date(Date.parse(r.completedAt)-60000).toISOString(),'finished',90000))]});
 for(const zone of ['UTC','America/New_York','Asia/Tokyo']){
  process.env.TZ=zone;if(zone!=='UTC')assert.equal((await p4Summary(repo)).metrics.status,'not-ready');await p4Ready(repo);
  for(const [p,prior,today] of [[{since:'2026-02-28',until:'2026-03-08'},{since:'2026-02-20',until:'2026-02-27'},'2026-03-08'],[{since:'2026-10-31',until:'2026-11-01'},{since:'2026-10-29',until:'2026-10-30'},'2026-11-01']]){
   const {actual}=await p4Oracle(repo,store,p,prior,today);await p4PagesOracle(repo,store,p,prior,today,[2]);
   if(zone==='America/New_York')assert.equal(actual.conflicts.value.unresolvedIntervals,2);
  }
 }
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved}
}));
test('R5.8 P4 conflict budget returns no partial result and other summary sections remain exact',async()=>p4Use(async(repo,store)=>{
 await repo.bootstrap(initial);await p4Ready(repo);
 // Budget-only compact facts, separately from real projection oracles above.
 await store.transact(p1Namespace,'readwrite',async t=>{
  for(let i=0;i<4000;i++){const owner=id(95000+i),start=Date.parse('2026-12-05T10:00:00Z');await t.put(p4Prefix+'busy:'+owner,canonical({plannedDay:'2026-12-05',unresolved:0,ranges:Array.from({length:31},(_,j)=>({id:owner,start:start+j*60000,end:start+(j+2)*60000}))}))}
 });
 const result=await p4Summary(repo);assert.deepEqual(result.conflicts,{status:'budget'});assert.equal(result.metrics.status,'exact');assert.equal(result.deviation.status,'exact');
}));

test('R5.12 quota error activates critical protection at low reported usage, including peer cooldown',async()=>{
 const {createCapacityMonitor}=await import('../../src/services/v3/storage-pressure.ts');
 const {scheduleIndexMaintenance}=await import('../../src/services/v3/index-maintenance.ts');
 let now=1000000,seq=0,fail=true;
 const pending=new Map(),flags=Array(12).fill(false),calls=[],notices=[];
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout,originalDate=Date.now,originalNow=performance.now;
 globalThis.setTimeout=(fn,delay)=>{const key=++seq;pending.set(key,{fn,at:now+delay,delay});return key};
 globalThis.clearTimeout=key=>pending.delete(key);Date.now=()=>now;Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
 const m=createCapacityMonitor(async()=>({usage:8,quota:100}),()=>now);
 const flush=async()=>{for(let i=0;i<50;i++)await Promise.resolve()};
 const scheduler=scheduleIndexMaintenance({capacity:m,status:async()=>[...flags],steps:flags.map((_,i)=>async()=>{calls.push(i);if(fail)throw new DOMException('injected','QuotaExceededError');flags[i]=true;return true}),lease:async work=>{await work();return true},changed(){},busy:()=>false,quotaChanged:q=>notices.push(q)});
 const tick=async()=>{assert.equal(pending.size,1);const [key,t]=pending.entries().next().value;pending.delete(key);now=t.at;t.fn();await flush()};
 try{
  await tick();await tick();
  assert.equal(m.status().mode,'critical');assert.equal(m.status().usage,8);assert.equal(notices.at(-1).failures,1);assert.equal(pending.values().next().value.delay,10000);
  fail=false;for(let i=0;i<10;i++)await tick();
  assert.ok([0,1,2,5,6].every(i=>flags[i]));assert.ok([3,4,7,8,9,10,11].every(i=>!flags[i]));
  for(let i=0;i<50&&!flags.every(Boolean);i++)await tick();
  assert.ok(flags.every(Boolean));assert.equal(m.status().mode,'normal');
  scheduler.acceptQuota({failures:2,until:now+20000});assert.equal(m.status().mode,'critical');
 }finally{await scheduler.stop();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;Date.now=originalDate;Object.defineProperty(performance,'now',{configurable:true,value:originalNow})}
});
test('R5.12 in-flight pre-error estimate cannot count toward quota recovery; absent estimate stays protected',async()=>{
 const {createCapacityMonitor}=await import('../../src/services/v3/storage-pressure.ts');
 let now=0,resolve;
 const m=createCapacityMonitor(()=>new Promise(r=>resolve=r),()=>now);
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
 m.refresh();await flush();m.quotaExceeded();resolve({usage:8,quota:100});await flush();assert.equal(m.status().mode,'critical');
 for(let i=0;i<2;i++){now+=30000;m.refresh();await flush();resolve({usage:8,quota:100});await flush();assert.equal(m.status().mode,i===0?'critical':'normal')}
 const unknown=createCapacityMonitor();unknown.quotaExceeded();unknown.refresh();assert.equal(unknown.status().mode,'critical');
});

test('R7-03 DST gap and fold are rejected for floating fixed and relative reminders; explicit instants remain distinct',async()=>{
 const {reminderInstant,resolveReminder,dueReminder}=await import('../../src/core/v3/reminder-delivery.ts');
 const previous=process.env.TZ;process.env.TZ='America/New_York';
 try{
  const floating=dateTime=>({kind:'floating',dateTime});
  const rule={kind:'relative',anchor:'start',beforeMinutes:15};
  for(const dateTime of ['2026-03-08T02:30','2026-11-01T01:30']){
   const value=floating(dateTime),r={id:id(39001),when:value,enabled:true};
   assert.equal(reminderInstant(value),null);assert.equal(resolveReminder(rule,{...task,start:value}),null);
   for(const instant of ['2026-03-08T07:30:00Z','2026-11-01T05:30:00Z','2026-11-01T06:30:00Z'])assert.equal(dueReminder(r,task,Date.parse(instant)),false);
  }
  assert.equal(reminderInstant(floating('2026-03-08T03:30')),Date.parse('2026-03-08T07:30:00Z'));
  for(const timestamp of ['2026-11-01T05:30:00.000Z','2026-11-01T06:30:00.000Z']){
   const value={kind:'zoned',dateTime:'2026-11-01T01:30',timeZone:'America/New_York',timestamp};validateTemporal(value);
   assert.equal(reminderInstant(value),Date.parse(timestamp));
   assert.equal(resolveReminder(rule,{...task,start:value}),Date.parse(timestamp)-900000);
  }
  process.env.TZ='Asia/Tokyo';
  assert.equal(reminderInstant(floating('2026-11-01T01:30')),Date.parse('2026-10-31T16:30:00Z'));
 }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous}
});

test('R7-03 injected clock covers cross-day catch-up boundary, rule edit identity/history, stale candidates and revision fences',async()=>{
 const store=sqliteFixture();let app;let now=Date.parse('2026-12-11T00:00:00.000Z');
 const instant=n=>({kind:'instant',timestamp:new Date(n).toISOString()});
 const row={...task,start:instant(now-5*60000),deadline:instant(now+10*60000)};
 const original={kind:'relative',anchor:'start',beforeMinutes:15};
 const reminder={kind:'reminder',id:id(39002),workspaceId:w,revision:'1',taskId:task.id,when:original,enabled:true};
 const transport={async bootstrap(){return {...initial,rows:[list,row,reminder]}}};
 const clock=()=>new Date(now).toISOString();
 try{
  app=await openV3Application(store,scope,transport,clock);
  const [{identity}]= (await app.reminderPage(now)).rows;
  const at=now-20*60000;
  assert.equal((await app.reminderPage(at-1)).rows.length,0);
  assert.equal((await app.reminderPage(at+86400000)).rows.length,1);
  assert.equal((await app.reminderPage(at+86400001)).rows.length,0);
  let sends=0;const send=async()=>{sends++};
  assert.equal(await app.deliverReminder(reminder.id,identity,send),true);
  const history=await app.notificationHistory();assert.equal(history.length,1);assert.equal(history[0].submittedAt,clock());
  const version=await app.catalogVersion(),edit={type:'reminder.edit',id:reminder.id,baseRevision:'1',when:{kind:'relative',anchor:'deadline',beforeMinutes:5},enabled:true};
  await app.executeFromView(edit,version);
  const edited=await app.find(reminder.id);assert.equal(edited.id,reminder.id);assert.equal(edited.revision,'2');assert.equal(edited.enabled,true);assert.deepEqual(edited.when,edit.when);
  assert.deepEqual(await app.notificationHistory(),history);
  await assert.rejects(app.executeFromView({...edit,baseRevision:'2',enabled:false},version),/view-changed/);
  await assert.rejects(app.executeFromView(edit,await app.catalogVersion()),e=>e.message==='revision-conflict');
  const {validateOperation}=await import('../../src/core/v3/contracts.ts');
  assert.throws(()=>validateOperation({protocolVersion:1,...scope,operationId:op(39003),predecessor:{operationId:op(39004),entityRevision:'2'},command:edit}),e=>e.message==='predecessor revision mismatch');
  assert.deepEqual(await app.find(reminder.id),edited);
  assert.equal(await app.deliverReminder(reminder.id,identity,send),false);
  now+=5*60000;
  const [fresh]=(await app.reminderPage(now)).rows;assert.notEqual(fresh.identity,identity);
  assert.equal(await app.deliverReminder(reminder.id,fresh.identity,send),true);
  assert.equal(await app.deliverReminder(reminder.id,fresh.identity,send),false);
  assert.equal(sends,2);assert.deepEqual((await app.notificationHistory()).map(r=>r.identity),[fresh.identity,identity]);
  await app.dispose();store.close();store.reopen();app=await openV3Application(store,scope,transport,clock);
  assert.equal(await app.deliverReminder(reminder.id,fresh.identity,send),false);assert.equal(sends,2);
 }finally{await app?.dispose();store.destroy()}
});

test('R7-03 series single exception preserves instance identity and historical generation version; skip affects only selected date',()=>use(async(repo,store)=>{
 const {skipFixedOccurrence}=await import('../../src/features/tasks/v3/RecurrenceControls.tsx');
 const sid=id(39100),first=id(39101),later=id(39102),rule={listId:list.id,frequency:'daily',interval:1,startsOn:'2026-12-10',endsOn:null,title:'Original series',notes:'Original notes',priority:2,periodDays:3};
 await repo.execute(op(39100),{type:'series.create',id:sid,...rule},at);
 await repo.execute(op(39101),{type:'series.materialize',id:first,seriesId:sid,seriesRevision:'1',day:'2026-12-10'},at);
 const series=await repo.find(sid),before=await repo.find(first);
 await repo.execute(op(39102),{type:'task.patch',id:first,baseRevision:'1',patch:{title:'Only this instance',notes:'Exception',priority:0,start:{kind:'date',date:'2026-12-13'}}},at);
 const edited=await repo.find(first);
 assert.equal(edited.id,first);assert.deepEqual(edited.occurrence,before.occurrence);assert.equal(edited.title,'Only this instance');assert.deepEqual(edited.start,{kind:'date',date:'2026-12-13'});assert.deepEqual(await repo.find(sid),series);
 const skip=skipFixedOccurrence(series,'2026-12-11');
 validateCommand(skip);
 await repo.execute(op(39103),skip,at);
 const updated=await repo.find(sid);assert.equal(updated.revision,'2');assert.equal(updated.periodDays,3);assert.deepEqual(updated.options.excludedDays,['2026-12-11']);
 assert.equal(occursOn(updated,'2026-12-11'),false);assert.equal(occursOn(updated,'2026-12-12'),true);
 await assert.rejects(repo.execute(op(39104),{type:'series.materialize',id:later,seriesId:sid,seriesRevision:'2',day:'2026-12-11'},at),/invalid-occurrence-date/);
 await assert.rejects(repo.execute(op(39104),skipFixedOccurrence(series,'2026-12-12'),at),/revision-conflict/);
 await assert.rejects(repo.execute(op(39104),{type:'series.materialize',id:later,seriesId:sid,seriesRevision:'1',day:'2026-12-12'},at),/series-revision-conflict/);
 await repo.execute(op(39104),{type:'series.materialize',id:later,seriesId:sid,seriesRevision:'2',day:'2026-12-12'},at);
 const next=await repo.find(later);assert.equal(next.title,rule.title);assert.equal(next.notes,rule.notes);assert.equal(next.priority,rule.priority);assert.equal(next.occurrence.ruleRevision,'2');assert.deepEqual(next.taskPeriod,{start:'2026-12-12',end:'2026-12-14'});
 assert.deepEqual(await repo.find(first),edited);
 await repo.execute(op(39105),skipFixedOccurrence(updated,'2026-12-10'),at);
 assert.deepEqual(await repo.find(first),edited);assert.deepEqual(await repo.find(later),next);
 store.close();store.reopen();assert.deepEqual(await repo.find(first),edited);assert.deepEqual(await repo.find(later),next);
}));
test('R7-03 skip guard rejects non-occurrences, archived, automatic, completion and exclusion overflow without changing contracts',async()=>{
 const {skipFixedOccurrence}=await import('../../src/features/tasks/v3/RecurrenceControls.tsx');
 const {defaultRecurrenceOptions}=await import('../../src/core/v3/recurrence.ts');
 const row={kind:'series',id:id(39200),workspaceId:w,revision:'1',listId:list.id,frequency:'daily',interval:1,startsOn:'2026-01-01',endsOn:'2026-12-31',title:'Series',notes:'',priority:0,archived:false,options:defaultRecurrenceOptions('Asia/Tokyo')};
 for(const r of [{...row,archived:true},{...row,frequency:'completion'},{...row,options:{...row.options,automatic:true}}])assert.throws(()=>skipFixedOccurrence(r,'2026-12-11'),/manual-fixed-series-required/);
 for(const day of ['2026-02-30','2025-12-31','2027-01-01'])assert.throws(()=>skipFixedOccurrence(row,day),/invalid-occurrence-date/);
 const excluded=Array.from({length:100},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
 assert.throws(()=>skipFixedOccurrence({...row,options:{...row.options,excludedDays:excluded}},'2026-12-11'),/series-exclusion-limit/);
 assert.throws(()=>skipFixedOccurrence({...row,options:{...row.options,excludedDays:['2026-12-11']}},'2026-12-11'),/invalid-occurrence-date/);
 assert.throws(()=>validateCommand({type:'task.patch',id:task.id,baseRevision:'1',patch:{occurrence:{seriesId:row.id}}}),/invalid task patch field/);
 assert.throws(()=>validateCommand({type:'series.bindTask',id:task.id,baseRevision:'1',seriesId:row.id,seriesRevision:'1',day:'2026-12-11'}),/unsupported command/);
});
test('receipt replay scans once, observes persisted head and rolls back without changing causal order',async()=>{
 const db=sqliteFixture();
 let scans=0,onHead;
 const store={transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,
  async scan(prefix,...args){if(prefix==='outbox:')scans++;return t.scan(prefix,...args)},
  async put(k,v){await t.put(k,v);if(k.startsWith('outbox:')&&onHead){const hook=onHead;onHead=null;await hook(t,k,v)}}
 }))};
 try{
  const repo=createV3Repository(store,scope);
  await repo.bootstrap(initial);
  const first=await repo.execute(op(1),{type:'task.edit',id:id(2),baseRevision:'1',patch:{title:'updated'}},at);
  const second=await repo.execute(op(2),{type:'task.edit',id:id(2),baseRevision:'2',patch:{notes:'tail'}},at);
  const accepted=ack(first,'1','2');
  const before=await repo.status();
  await assert.rejects(repo.receiveReceipt(ack(second,'2','3')),/out-of-order/);
  onHead=(t,k,v)=>t.put(k,JSON.stringify({...JSON.parse(v),blocked:42}));
  await assert.rejects(repo.receiveReceipt(accepted),/invalid outbox/);
  onHead=(t,k,v)=>t.put(k,canonical({...JSON.parse(v),receipt:{...accepted,cursor:'2'}}));
  await assert.rejects(repo.receiveReceipt(accepted),/outbox write mismatch/);
  db.failNext();await assert.rejects(repo.receiveReceipt(accepted),/injected/);
  assert.deepEqual(await repo.status(),before);
  const input={...accepted};
  onHead=()=>{input.cursor='0'};
  scans=0;
  const applying=repo.receiveReceipt(input);
  input.cursor='3';
  await applying;
  const acceptedScans=scans;
  assert.deepEqual((await repo.status()).pending[0].receipt,accepted);
  await repo.receiveReceipt(accepted);
  await assert.rejects(repo.receiveReceipt({...accepted,cursor:'2'}),/receipt changed/);
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'updated',revision:'2'}]});
  await repo.receiveReceipt(accepted);
  assert.deepEqual(await repo.nextPush(),second);
  const conflict={...ack(second,'1',null),status:'conflict',reason:'stale'};
  scans=0;await repo.receiveReceipt(conflict);const conflictScans=scans;
  assert.equal((await repo.status()).pending[0].blocked,'stale');
  assert.equal((await repo.find(id(2))).notes,'');
  assert.deepEqual([acceptedScans,conflictScans],[1,1]);
 }finally{db.destroy()}
});

for(const withSchedule of [false,true])for(const phase of ['ready','fill','new-focus','noop','frame-first'])test((withSchedule?'mixed schedule':'pure edit')+' warm replay matches full: '+phase,async()=>{
 const stores=[sqliteFixture(),sqliteFixture()];
 const repos=stores.map((s,i)=>createV3Repository(s,scope,{projection:i?'full':'incremental'}));
 const image=s=>s.transact(canonical([w,d,'1']),'readonly',t=>t.scan(''));
 const both=async fn=>{
  const a=await fn(repos[0]),b=await fn(repos[1]);assert.deepEqual(a,b);
  assert.deepEqual(await image(stores[0]),await image(stores[1]));return a;
 };
 const owner={...task,id:id(24999)},other={...task,id:id(24800),title:'Other'};
 const focus=overviewFocus(24300,owner.id,'2026-12-05T00:00:00.000Z','finished',120000);
 try{
  const rows=[list,owner,other,...(phase==='new-focus'?[]:[focus])];
  if(phase==='fill')for(let i=0;i<20;i++)rows.push({...task,id:id(24400+i)});
  await both(async r=>{
   await r.bootstrap({...initial,rows});
   if(phase==='fill'){
    for(let i=0;i<2;i++){await r.maintainListStatisticsAggregate(16);await r.maintainEvidence(16)}
   }else{await p1Finish(r);await p3Finish(r)}
  });
  const before=new Map(await image(stores[0]));
  for(const family of ['view-list-aggregate','view-p3-aggregate']){
   assert.equal(JSON.parse(before.get(family+'-state')).phase,phase==='fill'?'fill':'ready');
   assert.equal(before.has(family+':seen:'+owner.id),phase!=='new-focus');
  }
  const reads=async r=>[await p1Query(r,list.id),await p3Forecast(r,p3Today,list.id)];
  const edit=(n,baseRevision,title)=>both(r=>r.execute(op(n),{type:'task.edit',id:owner.id,baseRevision,patch:{title}},at));
  const start=phase==='noop'?owner.start:{kind:'date',date:'2026-12-06'};
  const acceptedOwner=withSchedule?{...owner,start}:{...owner,title:'A'};
  const first=withSchedule
   ?await both(r=>r.execute(op(24301),{type:'task.schedule',id:owner.id,baseRevision:'1',start,deadline:owner.deadline,durationMinutes:owner.durationMinutes},at))
   :await edit(24301,'1',phase==='noop'?owner.title:'A');
  if(phase==='noop'){await both(r=>r.receiveReceipt(ack(first,'0','1')));return}
  const second=await edit(24302,'2','B');
  const frame=(n,row)=>both(r=>r.receiveCommit({workspaceId:w,from:String(n-1),to:String(n),changes:[row]}));
  if(phase==='frame-first'){
   await frame(1,{...acceptedOwner,revision:'2'});
   await both(r=>r.receiveReceipt(ack(first,'1','2')));
   await frame(2,{...acceptedOwner,revision:'3',title:'B'});
   await both(r=>r.receiveReceipt(ack(second,'2','3')));
  }else{
   await frame(1,phase==='new-focus'?focus:{...other,revision:'2',title:'Remote'});
   assert.deepEqual(await both(reads),[null,null]);
   await both(r=>r.receiveReceipt(ack(first,'2','2')));
   await frame(2,{...acceptedOwner,revision:'2'});
   await both(r=>r.receiveReceipt(ack(second,'3','3')));
   await frame(3,{...acceptedOwner,revision:'3',title:'B'});
  }
  await both(async r=>{await p1Finish(r);await p3Finish(r)});
  for(const result of await both(reads))assert.notEqual(result,null);
 }finally{for(const s of stores)s.destroy()}
});

test('confirmed activity rejects unknown fields, mismatched keys and future cursors',async()=>{
 const {readObservedActivity}=await import('../../src/services/v3/observed-task-activity.ts');
 const row={cursor:'2',revision:'1',at,fields:['title']};
 const read=(value,suffix='2',through='2')=>readObservedActivity({
  scan:async(prefix,limit)=>{
   assert.equal(prefix,'observed-task:'+task.id+':');assert.equal(limit,30);
   return [[prefix+suffix.padStart(19,'0'),JSON.stringify(value)]];
  }
 },task.id,through);
 assert.deepEqual(await read(row),[row]);
 await assert.rejects(read({...row,fields:['bogus']}),/invalid observed task activity/);
 await assert.rejects(read({...row,notes:'not metadata'}),/invalid observed task activity/);
 await assert.rejects(read(row,'1'),/invalid observed task cursor/);
 await assert.rejects(read(row,'2','1'),/invalid observed task cursor/);
});

test('mixed schedule and edits replay only related owners while preserving the full durable image',async()=>{
 const stores=[sqliteFixture(),sqliteFixture()];
 const writes=[];
 const instrument={transact:(s,m,fn)=>stores[0].transact(s,m,t=>fn({...t,
  put(k,v){writes.push(k);return t.put(k,v)},
  remove(k){writes.push(k);return t.remove(k)}
 }))};
 const repos=[createV3Repository(instrument,scope),createV3Repository(stores[1],scope,{projection:'full'})];
 const image=db=>db.transact(canonical([w,d,'1']),'readonly',t=>t.scan(''));
 const both=async action=>{
  writes.length=0;
  const [a,b]=await Promise.all(repos.map(action));
  assert.deepEqual(a,b);
  assert.deepEqual(await image(stores[0]),await image(stores[1]));
  return a;
 };
 const planned={...task,id:id(25201)},edited={...task,id:id(25202)},other={...task,id:id(25203)};
 const schedule={type:'task.schedule',id:planned.id,baseRevision:'1',start:{kind:'floating',dateTime:'2026-12-06T10:30'},deadline:{kind:'date',date:'2026-12-08'},durationMinutes:45};
 const projected={...planned,revision:'2',start:schedule.start,deadline:schedule.deadline,durationMinutes:45};
 const frame=(n,...changes)=>({workspaceId:w,from:String(n-1),to:String(n),changes});
 const changed=frame(1,{...other,title:'Independent',revision:'2'});
 try{
  await both(r=>r.bootstrap({...initial,rows:[list,planned,edited,other]}));
  await both(r=>p4Ready(r));
  const first=await both(r=>r.execute(op(25201),schedule,at));
  const second=await both(r=>r.execute(op(25202),{type:'task.edit',id:edited.id,baseRevision:'1',patch:{title:'Local'}},at));
  const third=await both(r=>r.execute(op(25203),{type:'task.edit',id:planned.id,baseRevision:'2',patch:{notes:'After schedule'}},at));
  const prior=await image(stores[0]);
  stores[0].failNext();
  await assert.rejects(repos[0].receiveCommit(changed),/injected/);
  assert.deepEqual(await image(stores[0]),prior);
  await both(r=>r.receiveCommit(changed));
  assert.ok(!writes.some(k=>k==='view:'+planned.id||k==='view:'+edited.id),'unrelated predictions should not be rewritten');
  await both(r=>p4Summary(r));
  await both(r=>r.receiveReceipt(ack(first,'2','2')));
  assert.ok(!writes.includes('view:'+edited.id));
  await both(r=>r.receiveCommit(frame(2,projected)));
  assert.equal((await both(r=>r.find(planned.id))).notes,'After schedule');
  // Frame before receipt, then conflict at the head with another queued edit.
  await both(r=>r.receiveCommit(frame(3,{...edited,revision:'2',title:'Local'})));
  await both(r=>r.receiveReceipt(ack(second,'3','2')));
  await both(r=>r.execute(op(25204),{...schedule,baseRevision:'3',start:null},at));
  await both(r=>r.receiveReceipt({...ack(third,'3',null),status:'conflict',reason:'revision-conflict'}));
  assert.equal((await both(r=>r.status())).pending[1].blocked,'predecessor-conflict');
  await both(r=>r.discardRejected());
  await both(r=>p4Ready(r));
  await both(r=>p4Summary(r));
 }finally{for(const s of stores)s.destroy()}
});

test('outbox validation rejects a false receipt in the tail before accepting any head',()=>use(async(repo,store)=>{
 const a=await repo.execute(op(25301),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'First'}},at);
 await repo.execute(op(25302),{type:'task.schedule',id:task.id,baseRevision:'2',start:null,deadline:null,durationMinutes:45},at);
 const ns=canonical([w,d,'1']);
 await store.transact(ns,'readwrite',async tx=>{
  const [, [key,value]]=await tx.scan('outbox:');
  await tx.put(key,JSON.stringify({...JSON.parse(value),receipt:false}));
 });
 const image=()=>store.transact(ns,'readonly',t=>t.scan(''));
 const before=await image();
 await assert.rejects(repo.receiveReceipt(ack(a,'1','2')),/invalid receipt/);
 assert.deepEqual(await image(),before);
}));

test('mixed schedule chains stay byte-identical through interleaved confirmations, reconnects and retries',async()=>{
 const stores=[sqliteFixture(),sqliteFixture()];
 const open=()=>stores.map((s,i)=>createV3Repository(s,scope,{projection:i?'full':'incremental'}));
 let repos=open();
 const image=s=>s.transact(canonical([w,d,'1']),'readonly',t=>t.scan(''));
 const both=async action=>{
  const [a,b]=await Promise.all(repos.map(action));
  assert.deepEqual(a,b);
  assert.deepEqual(await image(stores[0]),await image(stores[1]));
  return a;
 };
 const rows=Array.from({length:10},(_,i)=>({...task,id:id(25400+i),title:'Task '+i}));
 const queue=[];
 try{
  await both(r=>r.bootstrap({...initial,rows:[list,...rows]}));
  for(let round=0;round<3;round++)for(let j=0;j<rows.length;j++){
   const index=(j*7+round*3)%rows.length;
   const row=rows[index],base={id:row.id,baseRevision:row.revision};
   const change=(round+index)%2
    ?{start:{kind:'date',date:'2026-12-'+(10+index+round)},durationMinutes:25+round,deadline:null}
    :{title:'Round '+round+' edit '+index};
   const command='start' in change?{type:'task.schedule',...base,...change}:{type:'task.edit',...base,patch:change};
   const operation=await both(r=>r.execute(op(25400+queue.length),command,at));
   const confirmed={...row,...change,revision:nextCounter(row.revision,'revision')};
   rows[index]=confirmed;
   queue.push({operation,confirmed});
  }
  for(const [i,{operation,confirmed}] of queue.entries()){
   if(i%5===0)repos=open();
   assert.deepEqual(await both(r=>r.nextPush()),operation);
   const receipt=ack(operation,String(i+1),confirmed.revision);
   const frame={workspaceId:w,from:String(i),to:String(i+1),changes:[confirmed]};
   if(i%2)await both(r=>r.receiveReceipt(receipt));
   await both(r=>r.receiveCommit(frame));
   await both(r=>r.receiveReceipt(receipt));
   assert.equal((await both(r=>r.syncState())).pendingCount,queue.length-i-1);
  }
  for(const row of rows)assert.deepEqual(await both(r=>r.find(row.id)),row);
 }finally{for(const s of stores)s.destroy()}
});

test('V3 full and partitioned reviews round once at 390000 ms across six valid focus sessions',()=>p4Use(async(repo,store)=>{
 const date='2026-12-05',done=p2Task(25500,date,new Date(2026,11,5,14).toISOString(),6);
 const sessions=[64996,64996,64996,64996,64996,65020].map((ms,i)=>overviewFocus(25501+i,done.id,new Date(2026,11,5,10,i*2).toISOString(),'finished',ms));
 await repo.bootstrap({...initial,rows:[list,done,...sessions]});
 await p4Ready(repo);
 const {actual,expected}=await p4Oracle(repo,store);
 assert.equal(actual.metrics.value.current.focusMinutes,7);
 assert.equal(actual.metrics.value.current.trend.find(d=>d.date===date).focusMinutes,7);
 assert.equal(actual.longTrend.value.goalProgress.yearlyFocus,7);
 assert.equal(actual.deviation.value.actual,7);
 assert.equal(actual.deviation.value.bias,7-done.durationMinutes);
 assert.equal(expected.visual.lists.find(l=>l.id===list.id).actual,7);
}));

test('P4 half-year trends match full reports across New Year, leap day and international date boundaries',()=>p4Use(async(repo,store)=>{
 const old=process.env.TZ;
 try{
  process.env.TZ='UTC';
  const instants=['2023-08-31T23:59:59.999Z','2023-09-01T00:00:00.000Z','2023-12-31T23:59:59.999Z','2024-01-01T00:00:00.000Z','2024-02-29T10:30:00.000Z','2024-03-01T00:00:00.000Z'];
  const done=instants.map((s,i)=>p2Task(25600+i,p4Instant(s),s,i%2?9:-4));
  const focus=done.map((r,i)=>overviewFocus(25700+i,r.id,new Date(Date.parse(r.completedAt)-90000).toISOString(),'finished',75000));
  await repo.bootstrap({...initial,rows:[list,...done,...focus]});
  for(const zone of ['UTC','Asia/Shanghai','Pacific/Kiritimati','America/Los_Angeles']){
   process.env.TZ=zone;
   await p4Ready(repo);
   for(const [p,prior] of [
    [{since:'2024-01-01',until:'2024-01-02'},{since:'2023-12-30',until:'2023-12-31'}],
    [{since:'2024-02-01',until:'2024-02-29'},{since:'2024-01-01',until:'2024-01-29'}],
   ])await p4Oracle(repo,store,p,prior,p.until);
  }
 }finally{if(old===undefined)delete process.env.TZ;else process.env.TZ=old}
}));

test('P4 earliest legal review keeps six month labels without reading unsupported prior dates',()=>p4Use(async(repo,store)=>{
 const period={since:'1900-01-02',until:'1900-01-02'},previous={since:'1900-01-01',until:'1900-01-01'};
 await repo.bootstrap(initial);
 await p4Ready(repo);
 const version=await repo.catalogVersion();
 const full=await p4Legacy(store).reviewModel(period,previous,period.until,overviewZone(),version);
 const summary=await p4Summary(repo,period,previous,period.until);
 const trend=p4Exact(summary.longTrend);
 assert.equal(trend.months.length,6);
 assert.deepEqual(trend.months,full.visual.months);
 assert.deepEqual(p4Exact(summary.metrics).current,p4Metrics(full));
}));

test('palette resolution verifies key identity and respects cancellation before and during reads',()=>use(async(repo,store)=>{
 const version=await repo.catalogVersion(),abort=new AbortController();
 abort.abort();
 await assert.rejects(repo.resolveSearchHit(task.id,version,abort.signal),{name:'AbortError'});
 const pending=new AbortController();
 const interrupted=createV3Repository({transact:(key,mode,fn)=>store.transact(key,mode,tx=>fn({...tx,async get(k){
  const raw=await tx.get(k);if(k==='view:'+task.id)pending.abort();return raw;
 }}))},scope);
 await assert.rejects(interrupted.resolveSearchHit(task.id,version,pending.signal),{name:'AbortError'});
 await store.transact(canonical([w,d,'1']),'readwrite',tx=>tx.put('view:'+task.id,canonical({...task,id:id(25800)})));
 await assert.rejects(repo.resolveSearchHit(task.id,version),/invalid search target/);
}));

test('palette resolution cannot publish a target cancelled as the read transaction finishes',()=>use(async(repo,store)=>{
 const version=await repo.catalogVersion(),controller=new AbortController();
 const delayed=createV3Repository({async transact(key,mode,fn){
  const result=await store.transact(key,mode,fn);
  if(mode==='readonly'&&result?.id===task.id)controller.abort();
  return result;
 }},scope);
 await assert.rejects(delayed.resolveSearchHit(task.id,version,controller.signal),{name:'AbortError'});
 assert.deepEqual(await repo.resolveSearchHit(task.id,version),task);
}));

test('blank palette reads compact facts, matches full ranking and never loads task bodies when ready',async()=>{
 const db=sqliteFixture();
 const second={...list,id:id(26000),name:'Projects'},tag={kind:'tag',id:id(26001),workspaceId:w,revision:'1',name:'蓝图'};
 const rows=Array.from({length:237},(_,i)=>({
  ...task,id:id(26100+i),listId:i%2?list.id:second.id,tagIds:i%7?[]:[tag.id],
  title:'Work '+i,notes:i===210?'含有稀有备注 🦉':'x'.repeat(i===0?100000:2000),
  start:i%3===0?{kind:'instant',timestamp:at}:i%3===1?{kind:'date',date:'2026-12-07'}:{kind:'floating',dateTime:'2026-12-08T08:30'},
  ...(i%5?{}:{status:'completed',completedAt:at}),
 }));
 const deleted={...task,id:id(27000),status:'deleted',deletedAt:at};
 const tasks=new Set([...rows,deleted].map(r=>'view:'+r.id)),readBodies=[],statsPages=[];
 const other=createV3Repository(db,scope);
 const measured=hide=>createV3Repository({transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,
  async get(k){
   if(hide&&(k==='view-stat-ready'||k==='view-search-ready'))return;
   if(!hide&&tasks.has(k))readBodies.push(k);
   return t.get(k);
  },
  async scan(k,limit,after){
   if(!hide&&k==='view-stat:task:')statsPages.push({limit,after});
   return t.scan(k,limit,after);
  }
 }))},scope);
 const fast=measured(false),full=measured(true);
 try{
  await other.bootstrap({...initial,rows:[list,second,tag,...rows,deleted]});
  const recent=['task:'+rows.at(-1).id,'task:'+rows[210].id,'task:'+deleted.id,'tag:'+tag.id];
  async function compare(text,filter='task'){
   const v=await other.catalogVersion();
   readBodies.length=0;statsPages.length=0;
   const actual=await fast.searchCommands(text,filter,recent,v);
   assert.deepEqual(actual,await full.searchCommands(text,filter,recent,v));
   return actual;
  }
  for(const filter of ['task','all','command','list']){
   const result=await compare('　 ',filter);
   if(filter==='task'||filter==='all'){
    assert.equal(result.hits[0].entityId,rows.at(-1).id);
    assert.equal(result.matched,filter==='task'?237:240);
    assert.equal(result.hits.length,60);
    assert.equal(statsPages.length,3);
    assert.ok(statsPages.every(p=>p.limit<=101));
   }
   assert.equal(readBodies.length,0);
  }
  for(const text of ['含有稀有备注','🦉','蓝图 work','work','不存在zzz'])await compare(text);
  await other.execute(op(26001),{type:'task.edit',id:rows[236].id,baseRevision:'1',patch:{title:'Edited'}},at);
  assert.equal((await compare('')).hits[0].name,'Edited');
  assert.equal(readBodies.length,0);
  // Missing optional facts must not hide a task, change its order, or lose
  // the exact count. Keep using the authoritative active keys for paging.
  const f=rows[210];
  await db.transact(canonical([w,d,'1']),'readwrite',t=>t.remove('view-stat:task:'+f.listId+':'+f.sortKey+':'+f.id));
  assert.equal((await compare('')).matched,237);
  assert.ok(readBodies.includes('view:'+f.id));
  assert.ok(readBodies.length<=100);
 }finally{db.destroy()}
});

test('blank palette rejects a mismatched active identity and a stale page after an unrelated write',async()=>{
 const db=sqliteFixture();
 const rows=Array.from({length:110},(_,i)=>({...task,id:id(27100+i)}));
 const repo=createV3Repository(db,scope);
 try{
  await repo.bootstrap({...initial,rows:[list,...rows]});
  const version=await repo.catalogVersion();
  let reads=0;
  const scan=createV3Repository({transact:async(s,m,fn)=>{
   const result=await db.transact(s,m,fn);
   if(++reads===1)await repo.execute(op(27000),{type:'task.edit',id:rows[102].id,baseRevision:'1',patch:{title:'Changed'}},at);
   return result;
  }},scope);
  await assert.rejects(scan.searchCommands('','task',[],version),/view-changed/);
  const r=rows[0];
  await db.transact(canonical([w,d,'1']),'readwrite',t=>t.put('view-active:'+r.listId+':'+r.sortKey+':'+r.id,canonical(rows[1].id)));
  await assert.rejects(repo.searchCommands('','task',[],await repo.catalogVersion()),/invalid palette index/);
 }finally{db.destroy()}
});

test('blank palette falls back for malformed facts, stops after cancellation, and verifies label identity',async()=>{
 const db=sqliteFixture(),repo=createV3Repository(db,scope);
 try{
  await repo.bootstrap({...initial,rows:[list,task]});
  const version=await repo.catalogVersion(),controller=new AbortController();
  let corrupt=false,reads=0;
  const wrapped=createV3Repository({transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,
   async get(k){if(k.startsWith('view:'))reads++;return t.get(k)},
   async scan(...args){
    const rows=await t.scan(...args);
    if(args[0]==='view-stat:task:'){
     if(corrupt)return rows.map(([k])=>[k,'{']);
     controller.abort();
    }
    return rows;
   }
  }))},scope);
  await assert.rejects(wrapped.searchCommands('','task',[],version,controller.signal),{name:'AbortError'});
  assert.equal(reads,0);
  corrupt=true;
  assert.deepEqual(await wrapped.searchCommands('','task',[],version),await repo.searchCommands('','task',[],version));
  assert.equal(reads,2);
  await db.transact(canonical([w,d,'1']),'readwrite',t=>t.put('view:'+list.id,canonical({...list,id:id(27700)})));
  await assert.rejects(repo.searchCommands('','task',[],version),/invalid search label/);
  await assert.rejects(wrapped.searchCommands('','task',[],version),/invalid search label/);
 }finally{db.destroy()}
});

test('planning cancels inside a page and refuses a stale window before scanning either stream',async()=>{
 const store=sqliteFixture(),base=createV3Repository(store,scope);
 const q={mode:'month',day:'2026-12-06',timeZone:'UTC',listId:null};
 try{
  const rows=Array.from({length:85},(_,i)=>({...task,id:id(28000+i),start:{kind:'date',date:q.day}}));
  await base.bootstrap({...initial,rows:[list,...rows]});
  const version=await base.catalogVersion();
  for(const index of [true,false]){
   let abortAt='',controller=new AbortController(),reads=0,scans=0,transactions=0;
   const repo=createV3Repository({transact:(s,m,fn)=>{
    transactions++;
    return store.transact(s,m,t=>fn({...t,
     async get(k){
      if(!index&&k==='view-plan-ready')return;
      const v=await t.get(k);
      if(k.startsWith('view:')){reads++;if(abortAt==='row')controller.abort()}
      return v;
     },
     async scan(...args){const result=await t.scan(...args);scans++;if(abortAt==='scan')controller.abort();return result}
    }));
   }},scope);
   assert.equal((await repo.boardWindow(q,'999')).status,'restart');
   assert.deepEqual({scans,reads},{scans:0,reads:0});
   for(const page of [true,false])for(abortAt of ['before','scan','row']){
    controller=new AbortController();reads=scans=transactions=0;
    if(abortAt==='before')controller.abort();
    const pending=page?repo.planningPage(q,null,controller.signal):repo.boardWindow(q,version,controller.signal);
    await assert.rejects(pending,{name:'AbortError'});
    assert.equal(transactions,abortAt==='before'?0:1);
    assert.equal(reads,abortAt==='row'?1:0);
    if(abortAt==='scan')assert.equal(scans,1);
   }
  }
 }finally{store.destroy()}
});

test('planning holds its original query and continuation even when inputs are reused',async()=>{
 const db=sqliteFixture(),repo=createV3Repository(db,scope);
 const q={mode:'month',day:'2026-12-05',timeZone:'UTC',listId:null};
 try{
  const rows=Array.from({length:114},(_,i)=>({...task,id:id(28200+i),start:{kind:'date',date:q.day}}));
  await repo.bootstrap({...initial,rows:[list,...rows]});
  const query={...q},pending=repo.planningPage(query);
  query.day='2025-05-01';
  const first=await pending;
  assert.equal(first.tasks.length,50);
  assert.deepEqual(first.next.query,q);
  const token=structuredClone(first.next),second=repo.planningPage(q,token);
  token.taskAfter=rows[88].id;token.query.day='2025-05-01';
  const result=await second;
  assert.deepEqual(result.tasks.map(t=>t.id),rows.slice(50,100).map(t=>t.id));
  const window={...q},all=repo.boardWindow(window,first.viewVersion);
  window.mode='matrix';window.listId=id(28500);
  assert.deepEqual((await all).tasks.map(t=>t.id),rows.map(t=>t.id));
  const saved={...q},original=await repo.planningPage(saved);
  saved.day='2025-05-01';
  assert.deepEqual(original.next.query,q);
 }finally{db.destroy()}
});

test('planning validates the entity behind a continuation and every board label',async()=>{
 const db=sqliteFixture(),repo=createV3Repository(db,scope);
 const q={mode:'board',day:'2026-12-06',timeZone:'UTC',listId:null};
 try{
  const tag={kind:'tag',id:id(28501),name:'Important',revision:'1',workspaceId:w};
  const rows=Array.from({length:55},(_,i)=>({...task,id:id(28600+i),tagIds:[tag.id]}));
  await repo.bootstrap({...initial,rows:[list,tag,...rows]});
  const page=await repo.planningPage(q),scopeKey=canonical([w,d,'1']);
  const replace=(row,other)=>db.transact(scopeKey,'readwrite',t=>t.put('view:'+row.id,canonical(other)));
  await replace(rows[49],rows[50]);
  await assert.rejects(repo.planningPage(q,page.next),/invalid planning anchor/);
  await replace(rows[49],rows[49]);
  await replace(list,{...list,id:id(28700)});
  await assert.rejects(repo.planningPage(q),/invalid board list/);
  await replace(list,list);
  await replace(tag,{...tag,id:id(28701)});
  await assert.rejects(repo.planningPage(q),/invalid board tag/);
 }finally{db.destroy()}
});

test('planning restarts a whole window after a peer write and suppresses a result cancelled at commit',async()=>{
 const db=sqliteFixture(),base=createV3Repository(db,scope),q={mode:'week',day:'2026-12-05',timeZone:'UTC',listId:null};
 try{
  const rows=Array.from({length:63},(_,i)=>({...task,id:id(28800+i),start:{kind:'date',date:q.day}}));
  await base.bootstrap({...initial,rows:[list,...rows]});
  const version=await base.catalogVersion(),controller=new AbortController();
  let batches=0;
  const repo=createV3Repository({transact:async(s,m,fn)=>{
   const result=await db.transact(s,m,fn);
   batches++;
   if(batches===1)await base.execute(op(28800),{type:'task.edit',id:rows.at(-1).id,baseRevision:'1',patch:{title:'Changed by peer'}},at);
   if(batches===3)controller.abort();
   return result;
  }},scope);
  const stale=await repo.boardWindow(q,version);
  assert.deepEqual(stale,{status:'restart',viewVersion:await base.catalogVersion()});
  assert.equal(batches,2);
  await assert.rejects(repo.planningPage(q,null,controller.signal),{name:'AbortError'});
  const fresh=await repo.boardWindow(q,stale.viewVersion);
  assert.equal(fresh.tasks.length,63);
  assert.equal(fresh.tasks.at(-1).title,'Changed by peer');
 }finally{db.destroy()}
});

test('跨午夜的浮动时间在提交读取前切换本机时区时拒绝发布旧匹配',async()=>{
 const before=process.env.TZ,db=sqliteFixture();
 try{
  const base=createV3Repository(db,scope);
  const row={...task,start:{kind:'floating',dateTime:'2026-12-05T23:45'},durationMinutes:30};
  const q={mode:'day',day:'2026-12-06',timeZone:'America/New_York',listId:null};
  const repo=createV3Repository({transact:async(s,m,fn)=>{
   const result=await db.transact(s,m,fn);
   process.env.TZ=process.env.TZ==='UTC'?q.timeZone:'UTC';
   return result;
  }},scope);
  process.env.TZ=q.timeZone;
  await base.bootstrap({...initial,rows:[list,row]});
  assert.deepEqual((await base.planningPage(q)).tasks.map(r=>r.id),[task.id]);
  await assert.rejects(repo.planningPage(q),/时区已变化/);
  assert.deepEqual((await base.planningPage(q)).tasks,[]);
  await assert.rejects(repo.planningPage(q),/时区已变化/);
  // Board membership does not depend on resolving floating wall times.
  assert.equal((await repo.planningPage({...q,mode:'board'})).tasks.length,1);
 }finally{
  if(before===undefined)delete process.env.TZ;else process.env.TZ=before;
  db.destroy();
 }
});

async function calendarFixture(db){
 const habit={kind:'habit',id:id(29400),workspaceId:w,revision:'1',name:'Walk',mode:'quantity',target:5,unit:'minutes',archived:false};
 const checkin={kind:'checkin',id:id(29401),workspaceId:w,revision:'1',habitId:habit.id,day:'2026-12-06',amount:5};
 const done={...task,status:'completed',completedAt:'2026-12-06T03:00:00.000Z',updatedAt:'2026-12-06T03:00:00.000Z'};
 const focus={kind:'focus',id:id(29402),workspaceId:w,revision:'1',taskId:done.id,ownerDeviceId:d,startedAt:'2026-12-06T01:30:00.000Z',endedAt:'2026-12-06T01:32:30.000Z',status:'finished'};
 const another={...focus,id:id(29403),startedAt:'2026-12-06T02:30:00.000Z',endedAt:'2026-12-06T02:32:30.000Z'};
 const planned={...task,id:id(29404),start:{kind:'date',date:checkin.day}};
 const series={kind:'series',id:id(29405),workspaceId:w,revision:'1',listId:list.id,title:'Daily',notes:'',priority:0,frequency:'daily',interval:1,startsOn:checkin.day,endsOn:'2026-12-07',archived:false};
 const base=createV3Repository(db,scope);
 await base.bootstrap({...initial,rows:[list,done,habit,checkin,focus,another,planned,series]});
 const version=await base.catalogVersion();
 const query={from:checkin.day,to:'2026-12-07',today:checkin.day,zone:'UTC',listId:null,layers:['completed','habit','focus','forecast']};
 return {base,version,query,habit,done,series};
}
test('日历补充图层和年度汇总固定调用时的日期、清单和图层顺序',async()=>{
 const db=sqliteFixture();
 try{
  const {base,version,query}=await calendarFixture(db);
  const repo=createV3Repository({transact:(s,m,fn)=>Promise.resolve().then(()=>db.transact(s,m,fn))},scope);
  const annual={year:2026,today:query.today,zone:query.zone,listId:null,layers:['task','completed']};
  const original=await base.calendarSupplement(query,version);
  const pending=repo.calendarSupplement(query,version);
  query.layers.splice(0,4,'forecast');query.from=query.to;query.listId=list.id;
  assert.deepEqual(await pending,original);
  assert.deepEqual(original.facts.map(f=>f.extendedProps.historyKind??'forecast'),['completed','habit','focus','focus','forecast','forecast']);
  const year=repo.calendarYear(annual,version);
  annual.layers.splice(0,2,'forecast');annual.year=2027;
  assert.deepEqual((await year).counts,{'2026-12-06':2});
  await assert.rejects(repo.calendarSupplement({...query,layers:['focus','focus']},version),/invalid calendar/);
  await assert.rejects(repo.calendarYear({...annual,layers:['unknown']},version),/invalid year/);
  assert.equal((await base.syncState()).pendingCount,0);
 }finally{db.destroy()}
});

test('日历历史校验关联记录身份，按同一任务复用标题且不替缺失任务推断清单',async()=>{
 const db=sqliteFixture();
 try{
  const {version,query,habit,done}=await calendarFixture(db);
  let reads=0,mode='valid';
  const repo=createV3Repository({transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,async get(k){
   if(k==='view:'+done.id){
    reads++;
    if(mode==='missing')return;
    if(mode==='wrong-task')return JSON.stringify({...done,id:id(29409),title:'Wrong task'});
   }
   if(k==='view:'+habit.id&&mode==='wrong-habit')return JSON.stringify({...habit,id:id(29410),name:'Wrong habit'});
   return t.get(k);
  }}))},scope);
  const read=(layer,listId=null)=>repo.calendarSupplement({...query,listId,layers:[layer]},version);
  assert.equal((await read('focus')).facts.length,2);
  assert.equal(reads,1);
  mode='missing';
  const fallback=await read('focus');
  assert.equal(fallback.facts.length,2);
  assert.ok(fallback.facts.every(f=>f.title.endsWith('未绑定或不可读取任务')));
  assert.deepEqual((await read('focus',list.id)).facts,[]);
  mode='wrong-habit';await assert.rejects(read('habit'),/invalid habit history owner/);
  mode='wrong-task';await assert.rejects(read('focus'),/invalid focus history owner/);
 }finally{db.destroy()}
});

test('日历在索引扫描、检查实例及事务返回时取消，不发起后续读取也不发布旧计数',async()=>{
 const db=sqliteFixture();
 try{
  const {version,query}=await calendarFixture(db);
  for(const action of ['supplement','annual'])for(const stage of ['before','scan','instance','commit']){
   const control=new AbortController();
   let after=0,transactions=0,checked=0;
   const repo=createV3Repository({transact:async(s,m,fn)=>{
    transactions++;
    const result=await db.transact(s,m,t=>fn({...t,
     async get(k){
      if(control.signal.aborted)after++;
      const v=await t.get(k);
      if(k.startsWith('view-business:series:')&&stage==='instance'){checked++;control.abort()}
      return v;
     },
     async scan(...args){
      if(control.signal.aborted)after++;
      const rows=await t.scan(...args);
      if(args[0]==='view-kind:series:'&&stage==='scan')control.abort();
      return rows;
     }
    }));
    if(stage==='commit')control.abort();
    return result;
   }},scope);
   if(stage==='before')control.abort();
   const layers=['forecast'];
   const result=action==='supplement'?repo.calendarSupplement({...query,layers},version,control.signal)
    :repo.calendarYear({year:2026,today:query.today,zone:query.zone,listId:null,layers},version,control.signal);
   await assert.rejects(result,{name:'AbortError'});
   assert.equal(after,0,action+' '+stage);
   assert.equal(transactions,stage==='before'?0:1);
   assert.equal(checked,stage==='instance'?1:0);
  }
 }finally{db.destroy()}
});

test('日历在禁用历史图层时不查统计索引，索引未就绪时明确标注不完整',async()=>{
 const db=sqliteFixture();
 try{
  const {version,query}=await calendarFixture(db);
  let readyChecks=0,scans=0;
  const repo=createV3Repository({transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,
   async get(k){if(k==='view-stat-ready'){readyChecks++;return}return t.get(k)},
   async scan(...args){if(args[0].startsWith('view-stat:'))scans++;return t.scan(...args)}
  }))},scope);
  assert.deepEqual((await repo.calendarSupplement({...query,layers:[]},version)).facts,[]);
  assert.deepEqual((await repo.calendarSupplement({...query,layers:['habit'],listId:list.id},version)).incomplete,[]);
  assert.equal((await repo.calendarSupplement({...query,layers:['forecast']},version)).facts.length,2);
  assert.equal(readyChecks,0);
  const limited=await repo.calendarSupplement(query,version);
  assert.deepEqual(limited.incomplete,['completed','habit','focus']);
  assert.equal(limited.facts.length,2);
  const year=await repo.calendarYear({year:2026,today:query.today,zone:query.zone,listId:null,layers:query.layers},version);
  assert.deepEqual(year.incomplete,limited.incomplete);
  assert.deepEqual(year.unknownMonths,[1,2,3,4,5,6,7,8,9,10,11,12]);
  assert.deepEqual({readyChecks,scans},{readyChecks:2,scans:0});
  assert.equal((await repo.calendarSupplement({...query,layers:[]},'999')).status,'restart');
 }finally{db.destroy()}
});

test('完整统计按日期分页读取冻结计划，保留日期倒序、任务顺序和清单范围',async()=>use(async(repo,store)=>{
 const {shiftDay}=await import('../../src/core/v3/planning.ts');
 const {baselineTask}=await import('../../src/core/v3/plan-baseline.ts');
 const today='2024-03-02',zone=overviewZone(),version=await repo.catalogVersion(),namespace=canonical([w,d,'1']);
 const make=date=>{
  const first={...task,start:{kind:'date',date},durationMinutes:30};
  return {format:1,date,zone,capturedAt:new Date(date+'T09:00').toISOString(),cursor:'0',viewVersion:version,
   tasks:[baselineTask(first),baselineTask({...first,id:id(3),durationMinutes:10})]};
 };
 const insert=async days=>store.transact(namespace,'readwrite',async t=>{
  for(const i of days){
   const date=shiftDay(today,-i);
   await t.put('plan-baseline:'+date,JSON.stringify(make(date)));
  }
 });
 const calls=[];
 const observe=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,
  async get(k){if(k.startsWith('plan-baseline:'))calls.push(['get',k]);return t.get(k)},
  async scan(k,n,after){if(k.startsWith('plan-baseline:'))calls.push(['scan',k,n,after]);return t.scan(k,n,after)}
 }))},scope);
 async function query(offsets,selected=false){
  calls.length=0;
  const result=await observe.statisticsWorkspace(today,zone,version,undefined,selected?list.id:null);
  const expected=offsets.flatMap(i=>{
   const b=make(shiftDay(today,-i));
   return b.tasks.slice(0,selected?1:2).map(({id,durationMinutes})=>({id,estimate:durationMinutes,date:b.date,capturedAt:b.capturedAt}));
  });
  assert.deepEqual(result.data.frozenEstimates,expected);
  assert.ok(calls.every(([name,,limit])=>name==='scan'&&limit>0&&limit<=7),'基线必须分页读取');
  assert.ok(calls.length<=1+Math.floor(offsets.length/7),'未跳过没有基线的日期');
 }
 await query([]);
 await insert([180,179,-1,365]);
 await query([179]);
 const offsets=[0,1,2,3,4,5,6,7,8,15,21,28,57,98,130,168,179];
 await insert(offsets.slice(0,-1));
 await query(offsets);await query(offsets,true);
 const wrong=make(shiftDay(today,-3));
 await store.transact(namespace,'readwrite',t=>t.put('plan-baseline:'+today,JSON.stringify(wrong)));
 await assert.rejects(observe.statisticsWorkspace(today,zone,version),/计划基线身份不一致/);
}));

test('完整统计在清单读取、末次余额和事务返回时取消，不发布部分结果',async()=>use(async(repo,store)=>{
 const today='2026-12-05',zone=overviewZone(),version=await repo.catalogVersion();
 for(const legacy of [false,true])for(const stage of ['scan','balance','published']){
  const controller=new AbortController();
  const error=new Error('停止统计 '+stage);
  let later=0;
  const observed=createV3Repository({transact:async(s,m,fn)=>{
   let finalPage=false;
   const value=await store.transact(s,m,t=>fn({...t,
    async get(k){
     if(controller.signal.aborted)later++;
     if(legacy&&k==='view-stat-ready')return undefined;
     const raw=await t.get(k);
     if(k==='wallet:balance'){
      finalPage=true;
      if(stage==='balance')controller.abort(error);
     }
     return raw;
    },
    async scan(p,n,a){
     if(controller.signal.aborted)later++;
     const page=await t.scan(p,n,a);
     if(p==='view-kind:list:'&&stage==='scan')controller.abort(error);
     return page;
    }
   }));
   if(finalPage&&stage==='published')controller.abort(error);
   return value;
  }},scope);
  await assert.rejects(observed.statisticsWorkspace(today,zone,version,controller.signal),e=>e===error);
  assert.equal(later,0);
 }
}));

test('完整统计在基线分页后重查版本和本机时区，拒绝指向不同 ID 的目录记录',async()=>use(async(repo,store)=>{
 const today='2024-03-01',zone=overviewZone(),previous=process.env.TZ,version=await repo.catalogVersion();
 const {shiftDay}=await import('../../src/core/v3/planning.ts');
 await store.transact(canonical([w,d,'1']),'readwrite',async t=>{
  for(let i=0;i<16;i++){
   const date=shiftDay(today,-i);
   const b={format:1,date,zone,capturedAt:new Date(date+'T10:00').toISOString(),cursor:'0',viewVersion:version,tasks:[]};
   await t.put('plan-baseline:'+date,JSON.stringify(b));
  }
 });
 for(const stage of ['version','zone','identity']){
  let pages=0;
  const observed=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,
   async get(k){
    if(stage==='identity'&&k==='view:'+id(49001))return JSON.stringify(list);
    const raw=await t.get(k);
    if(stage==='version'&&k==='meta'&&pages)return JSON.stringify({...JSON.parse(raw),viewVersion:nextCounter(version)});
    return raw;
   },
   async scan(p,n,a){
    const rows=await t.scan(p,n,a);
    if(stage==='identity'&&p==='view-kind:list:')return rows.map(([k])=>[k,JSON.stringify(id(49001))]);
    if(p==='plan-baseline:'){
     pages++;
     if(stage==='zone')process.env.TZ=zone==='UTC'?'Asia/Tokyo':'UTC';
    }
    return rows;
   }
  }))},scope);
  try{
   await assert.rejects(observed.statisticsWorkspace(today,zone,version),stage==='identity'?/invalid report index/:/view-changed/);
   if(stage==='version')assert.equal(pages,1);
   if(stage==='identity')assert.equal(pages,0);
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous}
 }
}));

test('离线回放每次核对队列原文，未变的独立队尾不重复解析，内容变动后重新校验',async()=>{
 const db=sqliteFixture(),namespace=canonical([w,d,'1']);
 let scans=0,rows=0;
 const store={transact:(s,m,fn)=>db.transact(s,m,t=>fn({...t,async scan(prefix,...args){
  const page=await t.scan(prefix,...args);
  if(prefix==='outbox:'){scans++;rows+=page.length}
  return page;
 }}))};
 const repo=createV3Repository(store,scope);
 const image=()=>db.transact(namespace,'readonly',t=>t.scan(''));
 const other={...task,id:id(49100),title:'B'};
 try{
  await repo.bootstrap({...initial,rows:[list,task,other]});
  const first=await repo.execute(op(49101),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'A1'}},at);
  const second=await repo.execute(op(49102),{type:'task.schedule',id:other.id,baseRevision:'1',start:null,deadline:null,durationMinutes:55},at);
  const receipt=ack(first,'1','2');
  const [k,raw]=await db.transact(namespace,'readonly',async t=>(await t.scan('outbox:'))[1]);
  const change=(value,key=k)=>db.transact(namespace,'readwrite',async t=>{
   if(k!==key)await t.remove(k);
   await t.put(key,value);
  });
  await repo.receiveReceipt(receipt);
  const publicCopy=await repo.status();
  publicCopy.pending[1].operation.command.durationMinutes=999;
  scans=rows=0;
  const parse=JSON.parse;
  let decodes=0;
  try{
   JSON.parse=function(value,...args){if(value===raw)decodes++;return parse.call(JSON,value,...args)};
   await repo.receiveReceipt(receipt);
   await repo.receiveReceipt(receipt);
  }finally{JSON.parse=parse}
  assert.equal(scans,2);assert.equal(rows,4);
  assert.equal(decodes,0,'未变化且不参与本次回放的记录不应重复解析');
  const changedScope=raw.replace(d,'20000000-0000-4000-8000-000000000002');
  assert.notEqual(changedScope,raw);assert.equal(changedScope.length,raw.length);
  await change(changedScope);
  await assert.rejects(repo.receiveReceipt(receipt),/outbox scope mismatch/);
  const wrong={...parse(raw),receipt:false};
  await change(JSON.stringify(wrong));
  const prior=await image();
  await assert.rejects(repo.receiveReceipt(receipt),/invalid receipt/);
  assert.deepEqual(await image(),prior);
  await change(raw);
  const different='outbox:000000000000000000x';
  await change(raw,different);
  await assert.rejects(repo.receiveReceipt(receipt),/invalid outbox record/);
  await db.transact(namespace,'readwrite',async t=>{await t.remove(different);await t.put(k,raw)});
  await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'A1',revision:'2'}]});
  assert.deepEqual(await repo.nextPush(),second);
  const frame={workspaceId:w,from:'1',to:'2',changes:[{...other,revision:'2',durationMinutes:55}]};
  await repo.receiveReceipt(ack(second,'2','2'));
  db.failNext();
  await assert.rejects(repo.receiveCommit(frame),/injected/);
  assert.equal((await repo.syncState()).pendingCount,1);
  await repo.receiveCommit(frame);
  assert.equal((await repo.syncState()).pendingCount,0);
  assert.equal((await repo.find(other.id)).durationMinutes,55);
 }finally{db.destroy()}
});

async function reviewWindowFixture(repo){
 const rows=Array.from({length:5},(_,i)=>p2Task(49200+i,p4Today,p3Stamp(p4Today,'14:00')));
 await repo.bootstrap({...initial,rows:[list,...rows,p2Task(49210,p4Period.since,null),p2Task(49211,p4Today,null)]});
 await p4Ready(repo);
 return {version:await repo.catalogVersion(),zone:overviewZone()};
}

test('回顾汇总和完整报告使用调用时的两个区间，返回后不持有调用者参数',async()=>p4Use(async repo=>{
 const {version,zone}=await reviewWindowFixture(repo);
 for(const method of ['reviewModel','reviewReportSummary']){
  const expected=await repo[method](p4Period,p4Previous,p4Today,zone,version);
  const period={...p4Period},previous={...p4Previous};
  const inflight=repo[method](period,previous,p4Today,zone,version);
  period.since=period.until;
  previous.until=previous.since;
  const actual=await inflight;
  assert.equal(method==='reviewModel'?actual.baselinePeriod.dates.length:actual.period.since,method==='reviewModel'?3:p4Period.since);
  assert.deepEqual(actual,expected);
  period.until='2026-12-25';previous.since='2026-11-01';
  assert.deepEqual(actual,expected);
 }
}));

test('回顾分页在异步读取前保存日期、排序锚点和嵌套明细游标',async()=>p4Use(async repo=>{
 const {version,zone}=await reviewWindowFixture(repo);
 for(const kind of ['planned','completed']){
  const read=(period,cursor)=>repo.reviewReportPage(period,p4Today,zone,version,kind,1,cursor);
  const first=await read(p4Period,null),next=p4Exact(first).next;
  assert.ok(next);
  const expected=await read(p4Period,next);
  const cursor=structuredClone(next),period={...p4Period};
  const inflight=read(period,cursor);
  if(cursor.drill)cursor.drill.after='changed';else cursor.after='changed';
  period.since='2026-12-05';
  const actual=await inflight;
  assert.deepEqual(actual,expected);
  cursor.period.until='2026-12-12';period.until='2028-01-01';
  assert.deepEqual(actual,expected);
 }
}));

test('回顾分页拒绝日期越界、排序字段损坏及游标类型错配',async()=>p4Use(async repo=>{
 const {version,zone}=await reviewWindowFixture(repo);
 const read=(kind,cursor)=>repo.reviewReportPage(p4Period,p4Today,zone,version,kind,1,cursor);
 const next=p4Exact(await read('planned',null)).next;
 for(const after of [p4Prefix+'planned:zzzz',next.after.replace(p4Period.since,'2026-11-20'),next.after.replace(p4Period.since,'2026-12-15'),next.after.replace(task.sortKey,'x')]){
  assert.notEqual(after,next.after);
  await assert.rejects(read('planned',{...next,after}),/invalid.*cursor|invalid rank/);
 }
 const done=p4Exact(await read('completed',null)).next;
 assert.ok(done.drill);
 for(const cursor of [{...done,date:null},{...done,drill:false},{...done,after:''},{...done,drill:{...done.drill,date:p4Period.since}}]){
  await assert.rejects(read('completed',cursor),/invalid.*cursor/);
 }
}));

test('回顾汇总、明细与完整报告在事务中或返回时取消，不再读取也不发布旧结果',async()=>p4Use(async(repo,store)=>{
 const {version,zone}=await reviewWindowFixture(repo);
 const queries=[
  (r,s)=>r.reviewReportSummary(p4Period,p4Previous,p4Today,zone,version,s),
  (r,s)=>r.reviewReportPage(p4Period,p4Today,zone,version,'planned',1,null,s),
  (r,s)=>r.reviewModel(p4Period,p4Previous,p4Today,zone,version,s)
 ];
 for(const query of queries)for(const stage of ['meta','return','zone']){
  const previous=process.env.TZ,controller=new AbortController(),error=new Error('停止回顾');
  let later=0,first=true;
  const observed=createV3Repository({transact:async(s,m,fn)=>{
   const value=await store.transact(s,m,t=>fn({...t,
    async get(k){
     if(controller.signal.aborted)later++;
     const result=await t.get(k);
     if(stage==='meta'&&k==='meta')controller.abort(error);
     return result;
    },
    async scan(...args){if(controller.signal.aborted)later++;return t.scan(...args)}
   }));
   if(first){
    first=false;
    if(stage==='return')controller.abort(error);
    if(stage==='zone')process.env.TZ=zone==='UTC'?'Asia/Tokyo':'UTC';
   }
   return value;
  }},scope);
  try{
   await assert.rejects(query(observed,controller.signal),e=>stage==='zone'?e.message==='view-changed':e===error);
   assert.equal(later,0);
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous}
 }
}));

test('统计明细的清单游标同时核对索引前缀和任务排序键所属清单',async()=>p4Use(async repo=>{
 const {version,zone}=await reviewWindowFixture(repo);
 const page=c=>repo.activityDrillPage(p4Today,p4Today,zone,version,'task',1,c,undefined,list.id);
 const next=(await page(null)).next;
 assert.ok(next);
 const after=next.after.replace(p4Today+':'+list.id,p4Today+':'+id(49299));
 assert.notEqual(after,next.after);
 await assert.rejects(page({...next,after}),/invalid drill cursor/);
 assert.equal((await page(next)).rows.length,1);
}));

test('统计和回顾在同一时区批量建索引、改计划和读明细时复用日期格式器',async()=>p4Use(async repo=>{
 const rows=Array.from({length:80},(_,i)=>p2Task(49300+i,i%2?p4Today:p4Floating(p4Today+'T10:20'),null));
 await repo.bootstrap({...initial,rows:[list,...rows]});
 const Native=Intl.DateTimeFormat,zone=overviewZone(),counts={};let calls=0;
 Intl.DateTimeFormat=new Proxy(Native,{construct(target,args){
  const o=args[1];if(o?.timeZone===zone&&o.calendar==='gregory'&&o.numberingSystem==='latn')calls++;
  return Reflect.construct(target,args);
 }});
 const measure=async(name,fn)=>{calls=0;const result=await fn();counts[name]=calls;return result};
 try{
  await measure('statistics',()=>p2Finish(repo,16));
  await measure('review',()=>p4Finish(repo,16));
  const changes=rows.map((r,i)=>({...r,revision:'2',start:i%2?p4Floating(p4Period.since+'T10:20'):p2Date(p4Period.since)}));
  await measure('update',()=>repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes}));
  const version=await repo.catalogVersion();
  const full=await measure('model',()=>repo.reviewModel(p4Period,p4Previous,p4Today,zone,version));
  assert.equal(full.commands.length,80);
  for(const kind of ['planned','action']){
   const page=p4Exact(await measure(kind,()=>p4Page(repo,kind,100)));
   assert.equal(page.rows.length,80);
   if(kind==='planned')assert.ok(page.rows.every(r=>r.date===p4Period.since));
   else assert.deepEqual(p4Sort(page.rows),p4Sort(full.commands));
  }
 }finally{Intl.DateTimeFormat=Native}
 assert.ok(Object.values(counts).every(n=>n<=4),JSON.stringify(counts));
}));

test('回顾推迟到明天时跳过跳时、重复时刻和日期上界，保留正常时间与任务版本',async()=>{
 const saved=process.env.TZ;
 try{
  process.env.TZ='America/New_York';
  for(const [today,blocked,valid] of [
   ['2026-03-07','02:30','2026-03-08T03:30'],
   ['2026-10-31','01:30','2026-11-01T03:30'],
   ['9998-12-31','01:30',null]
  ])await p4Use(async repo=>{
   const {shiftDay}=await import('../../src/core/v3/planning.ts');
   const previous=shiftDay(today,-1),period={since:today,until:today},prior={since:previous,until:previous};
   const rows=[p2Task(49400,p4Floating(today+'T'+blocked),null),{...p2Task(49401,p4Floating(today+'T03:30'),null),revision:'3'},p2Task(49402,today,null)];
   await repo.bootstrap({...initial,rows:[list,...rows]});await p4Ready(repo);
   const full=await repo.reviewModel(period,prior,today,overviewZone(),await repo.catalogVersion());
   const commands=p4Exact(await p4Page(repo,'action',10,null,period,today)).rows;
   assert.deepEqual(p4Sort(commands),p4Sort(full.commands));
   assert.deepEqual(commands.map(c=>[c.id,c.baseRevision,c.start]),valid?[
    [rows[1].id,'3',p4Floating(valid)],[rows[2].id,'1',p2Date(valid.slice(0,10))]
   ]:[]);
  });
 }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved}
});

test('模板变量展开对标题、备注和检查项统一按 Unicode 标量计数，超限整次拒绝',()=>use(async repo=>{
 for(const [index,field] of ['title','notes','checklist'].entries()){
  const limit=field==='notes'?100000:1000,base=14500+index*10;
  const template=id(base),taskId=id(base+1),child=id(base+2);
  const text='文'.repeat(limit-10)+'{{项目}}';
  const patch=field==='checklist'?{content:{tagIds:[],checklist:[text]}}:{[field]:text};
  const fields={name:'Launch '+field,listId:list.id,title:'模板',notes:'',priority:1,durationMinutes:60,points:8,...patch};
  await repo.execute(op(base),{type:'template.create',id:template,...fields},at);
  const create=amount=>({type:'template.instantiate',id:taskId,templateId:template,templateRevision:'1',
   instance:{listId:list.id,title:fields.title,start:null,durationMinutes:60,priority:1,project:'🧠'.repeat(amount)},
   ...(field==='checklist'?{checklistIds:[child]}:{})});
  await assert.rejects(repo.execute(op(base+1),create(11),at),/template-expanded-content-invalid/);
  assert.equal(await repo.find(taskId),undefined);
  assert.equal(await repo.find(child),undefined);
  await repo.execute(op(base+1),create(10),at);
  const saved=field==='checklist'?(await repo.find(child)).text:(await repo.find(taskId))[field];
  assert.equal(saved==='文'.repeat(limit-10)+'🧠'.repeat(10),true);
 }
}));
