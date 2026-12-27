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
