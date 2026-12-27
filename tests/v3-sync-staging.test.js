import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../src/core/v3/contracts.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {fragmentIds,fragmentRows,fragmentRowKey} from '../src/services/v3/fragment-stage.ts';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const scope=canonical([workspaceId,deviceId,'1']);
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2027-01-12T09:00:00.000Z';
const list={...base,id:id(1),kind:'list',name:'项目',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'待办 '+n,notes:'内容 🧪',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const manifest=total=>({status:'fragment-required',from:'0',to:'1',head:'1',total,fingerprint:'a'.repeat(64)});
const part=(total,offset,...changes)=>({...manifest(total),status:'ok',workspaceId,offset,next:offset+changes.length===total?null:offset+changes.length,changes});
async function setup(t){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity);
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list]});
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},identity);
 const snapshot=()=>store.transact(scope,'readonly',tx=>tx.scan(''));
 return {repo,store,via,snapshot};
}

async function stage(repo,changes){
 let progress=await repo.beginFragment(manifest(changes.length));
 for(let start=0;start<changes.length;start+=100){
  progress=await repo.appendFragment(progress,part(changes.length,start,...changes.slice(start,start+100)));
 }
 return progress;
}

test('分片在入队时固定清单、预期位置和行内容，提交组装只读取请求发起时的进度',async t=>{
 const {repo,store}=await setup(t);
 const input=manifest(2),started=repo.beginFragment(input);
 input.head='8';input.total=1;
 const progress=await started;
 assert.equal(progress.total,2);assert.equal(progress.head,'1');
 const first=part(2,0,task(8)),appended=repo.appendFragment(progress,first);
 progress.offset=1;first.changes[0].title='不应写入';first.changes[0].tagIds.push(id(9));
 const next=await appended;
 store.close();store.reopen();
 const last=await repo.appendFragment(next,part(2,1,task(7)));
 const staged=repo.stagedCommit(last);last.bytes++;
 const frame=await staged;
 assert.deepEqual(frame,{workspaceId,from:'0',to:'1',changes:[task(8),task(7)]});
 assert.equal((await repo.status()).cursor,'0');
 await repo.receiveCommit(frame);
 assert.deepEqual(await repo.listTasks(list.id),[task(7),task(8)]);
 assert.equal((await repo.status()).cursor,'1');
 assert.deepEqual(await store.transact(scope,'readonly',tx=>tx.scan('fragment-stage:')),[]);
});

test('分片组装按位置分页，额外读取一项检查尾部，索引和正文均无逐条点查',async t=>{
 for(const n of [1,31,32,33,100,201,1000]){
  const {repo,via}=await setup(t);
  const changes=Array.from({length:n},(_,i)=>task(2000-i));
  const progress=await stage(repo,changes);
  const pages=[];
  const reader=via(tx=>({...tx,
   get(k){
    assert.ok(!k.startsWith(fragmentIds)&&!k.startsWith(fragmentRows));
    return tx.get(k);
   },
   scan(prefix,limit,after){
    if(prefix===fragmentIds||prefix===fragmentRows){
     pages.push(prefix);assert.ok(limit>0&&limit<=(prefix===fragmentIds?n+1:32));
    }
    return tx.scan(prefix,limit,after);
   }
  }));
  assert.deepEqual((await reader.stagedCommit(progress)).changes,changes);
  assert.equal(pages.filter(p=>p===fragmentIds).length,1);
  assert.equal(pages.filter(p=>p===fragmentRows).length,Math.floor(n/32)+1);
 }
});

test('分片多余行、缺行、重复偏移、错位和字节变化全部拒绝，修复前不改变游标或暂存内容',async t=>{
 const {repo,via,snapshot}=await setup(t);
 const changes=Array.from({length:65},(_,i)=>task(200-i));
 const progress=await stage(repo,changes),before=await snapshot();
 for(const fault of ['extra','missing','gap','offset','id','bytes','extra-id','invalid-id']){
  const reader=via(tx=>({...tx,async scan(prefix,...args){
   const rows=await tx.scan(prefix,...args);
   if(prefix===fragmentRows){
    if(fault==='extra'&&rows.some(([k])=>k===fragmentRowKey(64)))rows.push([fragmentRowKey(65),canonical(task(444))]);
    const i=rows.findIndex(([k])=>k===fragmentRowKey(32));
    if(i>=0){
     if(fault==='missing')rows.splice(i,1);
     if(fault==='gap')rows[i][0]=fragmentRowKey(31);
     if(fault==='id')rows[i][1]=canonical(changes[33]);
     if(fault==='bytes')rows[i][1]=canonical({...changes[32],notes:'多写入的内容'});
    }
   }
   if(prefix===fragmentIds){
    if(fault==='offset')rows[1][1]=rows[0][1];
    if(fault==='extra-id')rows.push([fragmentIds+id(888),'0']);
    if(fault==='invalid-id')rows[0][0]=fragmentIds+'bad';
   }
   return rows;
  }}));
  await assert.rejects(reader.stagedCommit(progress),/invalid|mismatch|exceeds|incomplete/,fault);
  assert.deepEqual(await snapshot(),before);
 }
 assert.deepEqual((await repo.stagedCommit(progress)).changes,changes);
});

test('追加失败及陈旧进度可恢复，完成前不对外暴露任何分片',async t=>{
 const {repo,store,snapshot}=await setup(t);
 const start=await repo.beginFragment(manifest(2));
 const first=await repo.appendFragment(start,part(2,0,task(7)));
 const before=await snapshot();
 await assert.rejects(repo.stagedCommit(first),/incomplete/);
 await assert.rejects(repo.appendFragment(start,part(2,0,task(7))),/stage changed/);
 await assert.rejects(repo.appendFragment(first,part(2,1,task(7))),/duplicate change/);
 store.failNext();
 await assert.rejects(repo.appendFragment(first,part(2,1,task(8))),/injected/);
 assert.deepEqual(await snapshot(),before);
 const end=await repo.appendFragment(first,part(2,1,task(8)));
 assert.deepEqual((await repo.stagedCommit(end)).changes,[task(7),task(8)]);
 assert.equal(await repo.find(id(7)),undefined);
});

const snapshotManifest=(name,total)=>({workspaceId,snapshotId:id(name),cursor:'1',total});
const snapshotPage=(m,rows,next=null)=>({...m,status:'ok',rows,next});

test('快照开始、追加、发布、丢弃均以调用时的内容和版本为准',async t=>{
 const {repo,store}=await setup(t);
 const m=snapshotManifest(300,2),input=structuredClone(m);
 const started=repo.beginSnapshot(input);input.total=1;input.snapshotId=id(301);
 const start=await started;
 assert.equal(start.snapshotId,m.snapshotId);assert.equal(start.total,2);
 const page=snapshotPage(m,[structuredClone(list),task(7)]);
 const appended=repo.appendSnapshot(start,page);
 start.snapshotId=id(311);page.rows[1].tagIds.push(id(320));page.rows[0].name='迟到修改';
 const complete=await appended;
 store.close();store.reopen();
 assert.deepEqual(await repo.snapshotProgress(),complete);
 assert.equal(await repo.find(id(7)),undefined);
 const published=repo.publishSnapshot(complete);complete.bytes++;
 await published;
 assert.deepEqual(await repo.find(list.id),list);
 assert.deepEqual(await repo.findConfirmed(id(7)),task(7));
 const pending=await repo.beginSnapshot(snapshotManifest(333,2));
 const discarded=repo.discardSnapshot(pending);pending.snapshotId=m.snapshotId;
 await discarded;
 assert.equal(await repo.snapshotProgress(),null);
 assert.deepEqual(await repo.find(id(7)),task(7));
});

test('异常快照指针指向正在使用或待回收的数据时，不允许追加或发布',async t=>{
 for(const alias of ['image-active','image-retired'])for(const phase of ['append','publish']){
  const {repo,store,snapshot}=await setup(t);
  const m=snapshotManifest(301,2),start=await repo.beginSnapshot(m);
  const page=snapshotPage(m,[list,task(7)]);
  const progress=phase==='append'?start:await repo.appendSnapshot(start,page);
  await store.transact(scope,'readwrite',tx=>tx.put(alias,canonical(m.snapshotId)));
  const before=await snapshot();
  if(phase==='append')await assert.rejects(repo.appendSnapshot(progress,page),/image/);
  else await assert.rejects(repo.publishSnapshot(progress),/image/);
  await assert.rejects(repo.snapshotProgress(),/image/);
  await assert.rejects(repo.discardSnapshot(progress),/image/);
  assert.deepEqual(await snapshot(),before);
 }
});

test('缺少候选快照的基础记录时不能追加、发布或更改活动指针',async t=>{
 for(const phase of ['append','publish']){
  const {repo,store,snapshot}=await setup(t);
  const m=snapshotManifest(302,2),start=await repo.beginSnapshot(m);
  const page=snapshotPage(m,[list,task(7)]);
  const progress=phase==='append'?start:await repo.appendSnapshot(start,page);
  await store.transact(scope,'readwrite',tx=>tx.remove('image:'+m.snapshotId+':wallet:balance'));
  const before=await snapshot();
  if(phase==='append')await assert.rejects(repo.appendSnapshot(progress,page),/wallet|image/);
  else await assert.rejects(repo.publishSnapshot(progress),/wallet|image/);
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await repo.list(),[list]);
 }
});

test('调用后篡改旧进度不能丢弃或发布当前候选，发布失败后可重开并重试',async t=>{
 const {repo,store,snapshot}=await setup(t);
 const m=snapshotManifest(400,2),start=await repo.beginSnapshot(m);
 const middle=await repo.appendSnapshot(start,snapshotPage(m,[list],list.id));
 const end=await repo.appendSnapshot(middle,snapshotPage(m,[task(7)]));
 const before=await snapshot();
 for(const name of ['discardSnapshot','publishSnapshot']){
  const stale=structuredClone(middle);
  const operation=repo[name](stale);Object.assign(stale,end);
  await assert.rejects(operation,/stage changed/);
  assert.deepEqual(await snapshot(),before);
 }
 store.failNext();
 await assert.rejects(repo.publishSnapshot(end),/injected/);
 assert.deepEqual(await snapshot(),before);
 store.close();store.reopen();await repo.publishSnapshot(end);
 assert.deepEqual(await repo.find(id(7)),task(7));
});

test('回收旧快照只处理目标前缀，异常返回回滚本批并保留可恢复标记',async t=>{
 const {repo,store,via,snapshot}=await setup(t);
 const retired=id(710),prefix='image:'+retired+':';
 await store.transact(scope,'readwrite',async tx=>{
  await tx.put('image-retired',canonical(retired));
  await tx.put(prefix+'view:'+list.id,canonical(list));
 });
 const before=await snapshot();
 const wrong=via(tx=>({...tx,async scan(...args){
  const rows=await tx.scan(...args);
  if(args[0]===prefix)rows.push(['view:'+list.id,canonical(list)]);
  return rows;
 }}));
 await assert.rejects(wrong.snapshotProgress(),/invalid retired image key/);
 assert.deepEqual(await snapshot(),before);
 await wrong.maintainLocalImages();
 assert.deepEqual(await snapshot(),before);
 await repo.maintainLocalImages();
 const after=new Map(await snapshot());
 assert.ok(!after.has('image-retired')&&!after.has(prefix+'view:'+list.id));
 assert.deepEqual(await repo.find(list.id),list);
});

async function prepareSnapshot(repo,name,cursor,rows){
 const m={...snapshotManifest(name,rows.length),cursor};
 let p=await repo.beginSnapshot(m);
 for(let i=0;i<rows.length||i===0;i+=100){
  const chunk=rows.slice(i,i+100);
  p=await repo.appendSnapshot(p,snapshotPage(m,chunk,i+chunk.length<rows.length?chunk.at(-1).id:null));
 }
 return p;
}

test('发布按顺序对照两份映像，新增记录可穿插，旧任务不再逐个点查候选副本',async t=>{
 const {repo,store,via}=await setup(t);
 const prior=Array.from({length:400},(_,i)=>task(20+i*2));
 await repo.bootstrap({workspaceId,cursor:'1',rows:[list,...prior]});
 const rows=[list,...Array.from({length:820},(_,i)=>task(10+i))];
 const p=await prepareSnapshot(repo,3600,'2',rows);
 const prefix='image:'+p.snapshotId+':confirmed:',calls={prior:0,candidate:0,gets:0};
 const reader=via(tx=>({...tx,
  get(k){if(k.startsWith(prefix))calls.gets++;return tx.get(k)},
  async scan(k,limit,after){
   const page=await tx.scan(k,limit,after);
   if(k===prefix){calls.candidate+=page.length;assert.ok(limit<=32)}
   if(k==='confirmed:'&&await tx.get('image-active')===undefined){calls.prior+=page.length;assert.ok(limit<=32)}
   return page;
  }
 }));
 await reader.publishSnapshot(p);
 assert.deepEqual(calls,{prior:401,candidate:821,gets:1});
 store.close();store.reopen();
 assert.deepEqual(await repo.list(),rows);
 assert.equal((await repo.status()).cursor,'2');
});

test('首项、分页交界、末项缺失和同游标分歧都会阻止切换并保留旧数据',async t=>{
 const {repo,snapshot}=await setup(t);
 const prior=[list,...Array.from({length:70},(_,i)=>task(i+50))];
 await repo.bootstrap({workspaceId,cursor:'1',rows:prior});
 let n=0;
 for(const [cursor,rows,reason] of [
  ...[1,31,32,33,70].map(i=>['2',prior.filter((_,j)=>i!==j),/loses confirmed/]),
  ['2',prior.map((r,i)=>i===32?{...r,title:'未升版本'}:r),/loses confirmed/],
  ['1',[...prior,task(200)],/divergent/],
  ['1',[list,task(4),...prior.slice(1)],/divergent/],
  ['1',prior.slice(0,-1),/divergent/],
  ['1',prior.map((r,i)=>i===60?{...r,revision:'2',title:'不同'}:r),/divergent/],
 ]){
  const p=await prepareSnapshot(repo,3700+n++,cursor,rows),before=await snapshot();
  await assert.rejects(repo.publishSnapshot(p),reason);
  assert.deepEqual(await snapshot(),before);
  await repo.discardSnapshot(p);
 }
 await repo.publishSnapshot(await prepareSnapshot(repo,3900,'1',prior));
 assert.deepEqual(await repo.list(),prior);
});

test('全量导入和候选快照核对旧映像的键、身份与顺序，错位不能被静默覆盖',async t=>{
 for(const mode of ['identity','order'])for(const direct of [true,false]){
  const {repo,via,snapshot}=await setup(t);
  const rows=[list,task(7),task(8)];
  await repo.bootstrap({workspaceId,cursor:'1',rows});
  const stage=direct?null:await prepareSnapshot(repo,3800,'2',rows);
  const before=await snapshot();
  const reader=via(tx=>({...tx,async scan(prefix,...args){
   const page=await tx.scan(prefix,...args);
   if(prefix!=='confirmed:'||!page.length)return page;
   if(mode==='order')return [page[0],...page];
   return page.map(([k,v])=>[k,k==='confirmed:'+id(7)?canonical(task(8)):v]);
  }}));
  const call=direct?reader.bootstrap({workspaceId,cursor:'2',rows}):reader.publishSnapshot(stage);
  await assert.rejects(call,/confirmed row identity|confirmed.*order/);
  assert.deepEqual(await snapshot(),before);
 }
});

test('连续发布两代快照时，排序靠前的提醒仍需与父任务一起永久删除',async t=>{
 const {repo,snapshot}=await setup(t);
 const parent={...task(900),revision:'2',status:'deleted',deletedAt:at};
 const reminder={...base,id:id(6),kind:'reminder',taskId:parent.id,when:{kind:'floating',dateTime:'2027-01-13T10:00'},enabled:true};
 const mark=r=>({kind:r.kind+'-tombstone',id:r.id,workspaceId,revision:String(BigInt(r.revision)+1n)});
 const middle=Array.from({length:70},(_,i)=>task(i+50));
 const initial=[list,reminder,...middle,parent];
 await repo.publishSnapshot(await prepareSnapshot(repo,3990,'1',initial));
 const wrong=await prepareSnapshot(repo,3991,'2',[list,mark(reminder),...middle,parent]);
 const before=await snapshot();
 await assert.rejects(repo.publishSnapshot(wrong),/child retirement requires parent retirement/);
 assert.deepEqual(await snapshot(),before);
 await repo.discardSnapshot(wrong);
 const retired=[list,mark(reminder),...middle,mark(parent)];
 await repo.publishSnapshot(await prepareSnapshot(repo,3992,'2',retired));
 assert.deepEqual(await repo.list(),retired);
 assert.deepEqual(await repo.findConfirmed(parent.id),mark(parent));
 const reverse=await prepareSnapshot(repo,3993,'3',initial);
 await assert.rejects(repo.publishSnapshot(reverse),/loses confirmed data|retired identity/);
 assert.deepEqual(await repo.list(),retired);
});

test('直接导入在入队时固定游标和嵌套数据，核对期间修改原对象也不影响入库',async t=>{
 for(const when of ['queued','checking']){
  const {repo,store,via}=await setup(t);
  const input={workspaceId,cursor:'1',rows:[structuredClone(list),task(7),task(8)]};
  const expected=structuredClone(input);
  let changed=false;
  const mutate=()=>{
   changed=true;
   input.cursor='4';
   input.rows[1].title='已经被修改';
   input.rows[2].tagIds.push(id(9));
   input.rows.push(task(10));
  };
  const reader=via(tx=>({...tx,async scan(prefix,...args){
   if(prefix==='confirmed:'&&when==='checking'&&!changed)mutate();
   return tx.scan(prefix,...args);
  }}));
  const pending=reader.bootstrap(input);
  if(when==='queued')mutate();
  await pending;
  assert.equal(changed,true);
  store.close();store.reopen();
  assert.equal((await repo.status()).cursor,expected.cursor);
  assert.deepEqual(await repo.list(),expected.rows);
  for(const row of expected.rows)assert.deepEqual(await repo.findConfirmed(row.id),row);
 }
});

test('仓库创建后修改设备参数，不能更改命令身份、历史和回执所属范围',async t=>{
 const {repo,store}=await setup(t),source={...identity};
 const bound=createV3Repository(store,source);
 await bound.bootstrap({workspaceId,cursor:'1',rows:[list,task(7)]});
 Object.assign(source,{workspaceId:id(11),deviceId:id(12),generation:'2'});
 const cmd={type:'task.edit',id:id(7),baseRevision:'1',patch:{title:'真实修改'}};
 const pending=await bound.execute(id(600),cmd,at);
 for(const [k,v] of Object.entries(identity))assert.equal(pending[k],v);
 const first=await repo.nextPush();
 assert.deepEqual(first,pending);
 assert.deepEqual(await repo.status(),await bound.status());
 const change=await repo.find(id(7));
 await bound.receiveReceipt({...identity,operationId:pending.operationId,status:'accepted',cursor:'2',reason:null,entityRevision:'2'});
 await bound.receiveCommit({workspaceId,from:'1',to:'2',changes:[change]});
 store.close();store.reopen();
 assert.deepEqual(await repo.status(),{cursor:'2',pending:[]});
 assert.deepEqual(await repo.findConfirmed(id(7)),change);
});

test('直接替换分批清理已知索引，保留待发命令、历史及未知记录，重开后仍可重放',async t=>{
 for(const staged of [false,true]){
  const {repo,store,via,snapshot}=await setup(t);
  const rows=[list,...Array.from({length:205},(_,i)=>task(10+i))];
  if(staged)await repo.publishSnapshot(await prepareSnapshot(repo,6123,'1',rows));
  else await repo.bootstrap({workspaceId,cursor:'1',rows});
  const cmd={type:'task.edit',id:id(10),baseRevision:'1',patch:{title:'离线更新'}};
  const pending=await repo.execute(id(601),cmd,at);
  const image=staged?'image:'+id(6123)+':':'';
  const unknown=image+'view-future:data';
  await store.transact(scope,'readwrite',tx=>tx.put(unknown,'true'));
  const before=new Map(await snapshot());
  const sizes=[];
  const reader=via(tx=>({...tx,async scan(k,limit,after){
   const page=await tx.scan(k,limit,after);
   if(k===image+'confirmed:'||k===image+'view:'||k.startsWith(image+'view-')){
    assert.ok(limit>=1&&limit<=100,'无界索引扫描 '+k);
    if(k===image+'view:')sizes.push(page.length);
   }
   return page;
  }}));
  await reader.bootstrap({workspaceId,cursor:'2',rows:[...rows,task(800)]});
  assert.ok(sizes.length>=3&&Math.max(...sizes)<=100);
  store.close();store.reopen();
  const after=new Map(await snapshot());
  assert.equal(after.get(unknown),'true');
  for(const [k,v] of before)if(/^(history|identity|outbox|tail|prediction):/.test(k))assert.equal(after.get(k),v);
  assert.deepEqual(await repo.nextPush(),pending);
  assert.equal((await repo.find(id(10))).title,'离线更新');
  assert.deepEqual(await repo.findConfirmed(id(10)),task(10));
  assert.deepEqual(await repo.find(id(800)),task(800));
 }
});

test('替换的清理页如有越界键、倒序或中途写失败，所有数据连同未完成下载一起回滚',async t=>{
 const {repo,via,snapshot,store}=await setup(t);
 const rows=[list,...Array.from({length:107},(_,i)=>task(i+10))];
 await repo.bootstrap({workspaceId,cursor:'1',rows});
 const p=await prepareSnapshot(repo,6125,'2',rows);
 const before=await snapshot();
 for(const fault of ['outside','order','failed']){
  let removed=0;
  const reader=via(tx=>({...tx,async scan(k,...args){
   const page=await tx.scan(k,...args);
   if(k!=='view:'||!page.length)return page;
   if(fault==='outside')return [['meta','{}'],...page.slice(1)];
   if(fault==='order')return [...page].reverse();
   return page;
  },async remove(k){
   if(fault==='failed'&&k.startsWith('view:')&&++removed===103)throw Error('write failed');
   return tx.remove(k);
  }}));
  await assert.rejects(reader.bootstrap({workspaceId,cursor:'2',rows}),/invalid bootstrap (key|order)|write failed/);
  store.close();store.reopen();
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await repo.snapshotProgress(),p);
 }
 await repo.bootstrap({workspaceId,cursor:'2',rows});
 assert.equal(await repo.snapshotProgress(),null);
 assert.deepEqual(await repo.list(),rows);
});

test('缺失元数据时保留未知映像，导入已有空间仅清除精确的索引状态和清理标志',async t=>{
 const store=sqliteFixture();t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity),unknown='view-future:data';
 await store.transact(scope,'readwrite',tx=>tx.put(unknown,'true'));
 const input={workspaceId,cursor:'0',rows:[list]};
 await assert.rejects(repo.isInitialized(),/incomplete local workspace/);
 await assert.rejects(repo.bootstrap(input),/incomplete local workspace/);
 await store.transact(scope,'readwrite',async tx=>{
  assert.equal(await tx.get(unknown),'true');
  await tx.remove(unknown);
 });
 await repo.bootstrap(input);
 const extra=['view-stat-ready-later','view-derived-version-2','view-search-progress-extra','view-aggregate-state-2'];
 await store.transact(scope,'readwrite',async tx=>{
  for(const k of extra)await tx.put(k,'true');
  await tx.put('view-stat-ready-cleanup','1');
  await tx.put('view-stat-progress','1');
 });
 await repo.bootstrap(input);
 await store.transact(scope,'readonly',async tx=>{
  for(const k of extra)assert.equal(await tx.get(k),'true');
  assert.equal(await tx.get('view-stat-ready-cleanup'),undefined);
  assert.equal(await tx.get('view-stat-progress'),undefined);
  assert.equal(await tx.get('view-stat-ready'),'1');
 });
});

test('切换过快照的空间在清理前核对实际命名空间，其他映像同名键不能混入',async t=>{
 const {repo,via,snapshot}=await setup(t);
 const rows=[list,task(5)],p=await prepareSnapshot(repo,7100,'1',rows);
 await repo.publishSnapshot(p);
 const prefix='image:'+p.snapshotId+':',before=await snapshot();
 const reader=via(tx=>({...tx,async scan(k,...args){
  const page=await tx.scan(k,...args);
  if(k!==prefix+'view:')return page;
  return page.map(([key,raw])=>[key.replace(p.snapshotId,id(7101)),raw]);
 }}));
 await assert.rejects(reader.bootstrap({workspaceId,cursor:'2',rows}),/invalid image scan key/);
 assert.deepEqual(await snapshot(),before);
});

test('分片满页追加对照位置索引，零散续传只查本次传入的身份',async t=>{
 const {repo,via}=await setup(t);
 const changes=Array.from({length:1000},(_,i)=>task(2000-i));
 let p=await repo.beginFragment(manifest(1000));
 const calls={ids:0,rows:0,indexScans:0,bodyScans:0,indexEntries:0};
 const importer=via(tx=>({...tx,
  get(k){
   if(k.startsWith(fragmentIds))calls.ids++;
   if(k.startsWith(fragmentRows))calls.rows++;
   return tx.get(k);
  },
  async scan(prefix,limit,after){
   const page=await tx.scan(prefix,limit,after);
   if(prefix===fragmentIds){calls.indexScans++;calls.indexEntries+=page.length;assert.ok(limit<=1001)}
   if(prefix===fragmentRows){calls.bodyScans++;assert.equal(limit,1)}
   return page;
  }
 }));
 for(let start=0;start<900;start+=100){
  p=await importer.appendFragment(p,part(1000,start,...changes.slice(start,start+100)));
 }
 assert.deepEqual(calls,{ids:0,rows:0,indexScans:9,bodyScans:9,indexEntries:3600});
 for(let start=900;start<1000;start++){
  p=await importer.appendFragment(p,part(1000,start,changes[start]));
 }
 assert.deepEqual(calls,{ids:100,rows:0,indexScans:9,bodyScans:109,indexEntries:3600});
 assert.deepEqual((await repo.stagedCommit(p)).changes,changes);
});

test('同页重复、跨页重复和断点之后的额外正文阻止分片写入，进度可继续使用',async t=>{
 const {repo,store,snapshot,via}=await setup(t);
 const changes=Array.from({length:201},(_,i)=>task(2000-i));
 const start=await repo.beginFragment(manifest(201));
 const first=await repo.appendFragment(start,part(201,0,...changes.slice(0,100)));
 const before=await snapshot();
 let puts=0;
 const importer=via(tx=>({...tx,put(k,v){puts++;return tx.put(k,v)}}));
 for(const sample of [
  [changes[100],changes[100]],
  [...changes.slice(100,199),changes[99]],
  [changes[99]],
 ]){
  await assert.rejects(importer.appendFragment(first,part(201,100,...sample)),/duplicate change/);
  assert.deepEqual(await snapshot(),before);
 }
 const tail=fragmentRowKey(200);
 await store.transact(scope,'readwrite',tx=>tx.put(tail,canonical(changes[200])));
 const dirty=await snapshot();
 await assert.rejects(importer.appendFragment(first,part(201,100,changes[100])),/duplicate change/);
 assert.deepEqual(await snapshot(),dirty);
 assert.equal(puts,0);
 await store.transact(scope,'readwrite',tx=>tx.remove(tail));
 const next=await repo.appendFragment(first,part(201,100,...changes.slice(100,200)));
 const done=await repo.appendFragment(next,part(201,200,changes[200]));
 assert.deepEqual((await repo.stagedCommit(done)).changes,changes);
});

test('分片诊断与组装共用身份和内容检查，检查未完成分片也不逐条点查',async t=>{
 const {repo,via,store,snapshot}=await setup(t);
 const changes=Array.from({length:65},(_,i)=>task(200-i));
 const start=await repo.beginFragment(manifest(65));
 const first=await repo.appendFragment(start,part(65,0,...changes.slice(0,64)));
 const calls=[];
 const observer=via(tx=>({...tx,
  get(k){assert.ok(!k.startsWith(fragmentIds)&&!k.startsWith(fragmentRows));return tx.get(k)},
  scan(prefix,...args){if(prefix===fragmentIds||prefix===fragmentRows)calls.push(prefix);return tx.scan(prefix,...args)},
 }));
 for(const [state,n] of [['partial',64],['complete',65]]){
  if(n===65)await repo.appendFragment(first,part(65,64,changes[64]));
  const before=await snapshot();calls.length=0;
  const {fragment}=await observer.inspectStaging();
  assert.deepEqual(fragment,{state,checked:n,expected:n,issues:[]});
  assert.equal(calls.filter(k=>k===fragmentIds).length,1);
  assert.equal(calls.filter(k=>k===fragmentRows).length,3);
  assert.deepEqual(await snapshot(),before);
 }
 const done=await repo.beginFragment(manifest(65));
 for(const [k,issue] of [
  [fragmentRowKey(32),'fragment-offset-mismatch'],
  [fragmentIds+changes[32].id,'fragment-identity-count-mismatch'],
 ]){
  const original=new Map(await snapshot()).get(k);
  await store.transact(scope,'readwrite',tx=>tx.remove(k));
  const before=await snapshot();
  assert.deepEqual((await observer.inspectStaging()).fragment.issues,[issue]);
  await assert.rejects(observer.stagedCommit(done),/invalid|mismatch/);
  assert.deepEqual(await snapshot(),before);
  await store.transact(scope,'readwrite',tx=>tx.put(k,original));
 }
 assert.deepEqual((await observer.stagedCommit(done)).changes,changes);
});

test('分片正文写入限制并发，任何一项失败均等本批结束再回滚，断点最后推进',async t=>{
 const {repo,via,snapshot,store}=await setup(t);
 const changes=Array.from({length:41},(_,i)=>task(100-i));
 const start=await repo.beginFragment(manifest(changes.length)),before=await snapshot();
 for(const fault of ['sync','async','none']){
  let pending=0,peak=0,finished=0,marker=0;
  const importer=via(tx=>({...tx,put(k,v){
   if(k==='fragment-stage:meta'){
    marker++;assert.equal(pending,0);assert.equal(finished,changes.length*2);
    return tx.put(k,v);
   }
   if(!k.startsWith('fragment-stage:'))return tx.put(k,v);
   if(fault==='sync'&&k===fragmentRowKey(19))throw Error('sync fail');
   pending++;peak=Math.max(pending,peak);
   return new Promise(resolve=>setImmediate(resolve)).then(async()=>{
    if(fault==='async'&&k===fragmentIds+changes[20].id)throw Error('async fail');
    await tx.put(k,v);
    finished++;
   }).finally(()=>{pending--});
  }}));
  const call=importer.appendFragment(start,part(41,0,...changes));
  if(fault!=='none'){
   await assert.rejects(call,new RegExp(fault+' fail'));
   assert.equal(pending,0);
   assert.equal(marker,0);
   store.close();store.reopen();
   assert.deepEqual(await snapshot(),before);
  }else{
   const next=await call;
   assert.equal(marker,1);
   assert.deepEqual((await repo.stagedCommit(next)).changes,changes);
  }
  assert.ok(peak>1&&peak<=16);
 }
});
