import assert from 'node:assert/strict';
import test from 'node:test';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import {canonical} from '../src/core/v3/contracts.ts';

const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=(n:number)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={workspaceId:w,deviceId:d,generation:'1'};
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const stamp='2026-11-01T05:30:00.000Z';
const row=(n:number)=>({kind:'task',id:id(n),workspaceId:w,listId:id(1),revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'instant',timestamp:n%2?stamp:'2026-11-01T06:30:00.000Z'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:n%3?'Cafe\u0301':'Other',notes:n%6?'':'CAFÉ',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:stamp,updatedAt:stamp});
const query={kind:'browse',view:'today',day:'2026-11-01',timeZone:'America/New_York',text:'CAFÉ',priority:null,listId:null,tagId:null};

test('one date projection per compact candidate, even when the same hour occurs twice',async t=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  const rows=Array.from({length:200},(_,n)=>row(n+2));
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...rows]});
  const fmt=t.mock.method(Intl.DateTimeFormat.prototype,'formatToParts');
  const page=await repo.taskPage(query,200);
  assert.equal(page.status,'ok');
  assert.equal(page.examined,200);
  assert.deepEqual(page.rows.map(r=>r.id),rows.filter((_,i)=>(i+2)%3!==0||(i+2)%6===0).map(r=>r.id));
  assert.equal(fmt.mock.callCount(),page.examined);
 }finally{store.destroy()}
});

test('an indexed match still verifies canonical facts against the authoritative task',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,scope);
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,row(2)]});
  await store.transact(canonical([w,d,'1']),'readwrite',async tx=>{
   const [[key,raw]]=await tx.scan('view-browse:pending:');
   await tx.put(key,canonical({...JSON.parse(raw),priority:1}));
  });
  await assert.rejects(repo.taskPage(query,10),/invalid browse index/);
 }finally{store.destroy()}
});
