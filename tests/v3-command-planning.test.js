import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical,transactionCommand} from '../src/core/v3/contracts.ts';
import {initialRanks} from '../src/core/data/record-order.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {viewIndex} from '../src/services/v3/view-projection.ts';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2027-01-12T09:00:00.000Z',op=id(9000);
const list={...base,id:id(1),kind:'list',name:'日常',folderId:null},other={...list,id:id(2),name:'工作'};
const section={...base,kind:'section',id:id(3),listId:list.id,name:'收件箱'},alt={...section,id:id(4),name:'稍后'};
const task={...base,id:id(5),kind:'task',listId:list.id,sectionId:section.id,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'准备资料',notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const next={...task,id:id(6),title:'写总结'};
const habit={...base,id:id(7),kind:'habit',name:'饮水',mode:'quantity',target:8,unit:'杯',archived:false};
const checks=initialRanks(5).map((sortKey,i)=>({...base,kind:'checklist',taskId:task.id,id:id(10+i),sortKey,text:'事项 '+i,done:false}));
const edit=row=>({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'已更新'}});
const create={type:'task.create',id:id(20),listId:list.id,title:'新任务',notes:'',priority:0};

async function setup(t,projection='incremental'){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity,{projection});
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list,other,section,alt,task,next,habit,...checks]});
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},identity,{projection});
 const replace=(k,value)=>via(tx=>({...tx,get:q=>q===k?JSON.stringify(value):tx.get(q)}));
 const snapshot=()=>store.transact(canonical([workspaceId,deviceId,'1']),'readonly',tx=>tx.scan(''));
 const version=await repo.catalogVersion();
 return {repo,via,replace,snapshot,version};
}

test('执行单条命令和组合命令前核实目标及依赖，失败不占用操作 ID',async t=>{
 const {repo,replace,snapshot}=await setup(t);
 const initial=await snapshot();assert.ok(initial.length>0);
 const batch=transactionCommand([edit(next),edit(task)]);
 for(const [command,row,value] of [[edit(task),task,next],[create,list,other],[batch,task,next],[create,create,null]]){
  const broken=replace('view:'+row.id,value);
  await assert.rejects(broken.execute(op,command,at),/row identity|row scope mismatch/);
  assert.deepEqual(await snapshot(),initial);
 }
 await repo.execute(op,batch,at);
 assert.equal((await repo.find(next.id)).title,'已更新');
 assert.equal((await repo.find(task.id)).title,'已更新');
 assert.equal((await repo.status()).pending.length,1);
});

test('重放待提交操作时依赖身份不匹配会回滚整个回包，可以重试',async t=>{
 for(const policy of ['incremental','full']){
  const {repo,replace,snapshot}=await setup(t,policy);
  await repo.execute(op,create,at);
  const initial=await snapshot(),commit={workspaceId,from:'0',to:'1',changes:[{...next,title:'同步更新',revision:'2'}]};
  await assert.rejects(replace('view:'+list.id,other).receiveCommit(commit),/row identity/);
  assert.deepEqual(await snapshot(),initial);
  await repo.receiveCommit(commit);
  assert.equal((await repo.find(create.id)).title,create.title);
  assert.equal((await repo.findConfirmed(next.id)).title,'同步更新');
  assert.equal((await repo.status()).cursor,'1');
 }
});

test('分组和状态迁移拒绝错误父记录及索引值指向的其他任务',async t=>{
 const {repo,replace,via,snapshot,version}=await setup(t);
 const status=r=>r.statusMigration(list.id,{rows:[],defaultId:null},version);
 const migrate=r=>r.sectionMigration(section.id,version);
 const initial=await snapshot();
 await assert.rejects(status(replace('view:'+list.id,other)),/row identity/);
 await assert.rejects(migrate(replace('view:'+section.id,alt)),/row identity/);
 const mismatched=via(tx=>({...tx,
  async scan(...args){return (await tx.scan(...args)).map(([k,v])=>[k,k===viewIndex(task)?JSON.stringify(id(888)):v])},
  get:k=>k==='view:'+id(888)?JSON.stringify(task):tx.get(k)
 }));
 await assert.rejects(status(mismatched),/row identity/);
 await assert.rejects(migrate(mismatched),/row identity/);
 assert.deepEqual(await snapshot(),initial);
 assert.equal((await migrate(repo)).command.members.length,2);
});

test('检查项写入复核尾项和重排左右边界，拒绝索引值与实体不一致',async t=>{
 const {repo,replace,via,snapshot,version}=await setup(t);
 const initial=await snapshot(),last=checks.at(-1);
 const stale=via(tx=>({...tx,
  async scan(...args){return (await tx.scan(...args)).map(([k,v])=>[k,k===viewIndex(last)?JSON.stringify(id(888)):v])},
  get:k=>k==='view:'+id(888)?JSON.stringify(last):tx.get(k)
 }));
 await assert.rejects(stale.prepareChecklistAppend(task.id,id(21),'尾项',version),/row identity|invalid checklist/);
 const cmd=await repo.prepareChecklistOrder(task.id,checks[1].id,checks[2].id,version);
 for(const row of [checks[0],checks[3]]){
  const wrong=via(tx=>({...tx,
   async scan(...args){return (await tx.scan(...args)).map(([k,v])=>[k,k===viewIndex(row)?JSON.stringify(id(888)):v])},
   get:k=>k===viewIndex(row)?JSON.stringify(id(888)):tx.get(k)
  }));
  await assert.rejects(wrong.execute(op,cmd,at),/invalid checklist/);
 }
 await assert.rejects(replace('view:'+checks[1].id,checks[2]).execute(op,cmd,at),/row identity/);
 assert.deepEqual(await snapshot(),initial);
 await repo.execute(op,cmd,at);
 assert.deepEqual((await repo.listChildren(task.id,'checklist')).map(r=>r.id),[0,2,1,3,4].map(i=>checks[i].id));
});

test('损坏的业务索引不能被当作空记录继续写入',async t=>{
 const {repo,replace,snapshot}=await setup(t);
 const initial=await snapshot(),day=at.slice(0,10),key='view-business:checkin:'+habit.id+':'+day;
 const command={type:'habit.checkin',id:id(25),habitId:habit.id,day,amount:1};
 for(const value of [null,false,'',0,'abc']){
  await assert.rejects(replace(key,value).execute(op,command,at),/invalid entity|invalid business index/);
  assert.deepEqual(await snapshot(),initial);
 }
 await repo.execute(op,command,at);
 assert.equal((await repo.find(command.id)).amount,1);
});
