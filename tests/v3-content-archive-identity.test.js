import {openV3Application} from '../src/services/v3/application.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical} from '../src/core/v3/contracts.ts';
import {archiveImportCandidates,archiveImportId,createContentArchive,inspectContentArchive} from '../src/core/v3/content-archive.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const workspaceId=id(1),destination=id(2),at='2027-01-12T09:00:00.000Z';
const list={workspaceId,revision:'1',id:id(3),kind:'list',name:'工作',folderId:null};
const task=n=>({workspaceId,revision:'1',id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],
 sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'资料 '+n,notes:'中文🌱\n"版本"\\',priority:0,
 status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const image=(n=1)=>({workspaceId,cursor:'0',viewVersion:'1',pendingCount:0,rows:[{...list},...Array.from({length:n},(_,i)=>task(100+i))]});

test('导出等待校验时复用原对象，归档内容与校验仍来自提交时刻',async()=>{
 const source=image(),snapshot=structuredClone(source);
 const exporting=createContentArchive(source,at);
 source.rows[1].title='保存后编辑';
 source.rows[0].name='另一个清单';
 source.rows.push(task(200));
 source.pendingCount=1;
 const text=await exporting;
 const actual=await inspectContentArchive(text);
 assert.deepEqual(actual.image,snapshot);
 assert.equal(text,canonical(actual));
 assert.equal(text,await createContentArchive(snapshot,at));
 await assert.rejects(inspectContentArchive(text.replace('资料 100','新资料')),/校验失败/);
});

test('跨批生成归档预览时固定源任务、身份和可用清单',async()=>{
 const source=image(259),snapshot=structuredClone(source);
 const target={...image(0),workspaceId:destination,rows:[{...list,workspaceId:destination,name:'目标'}]};
 const expected=await archiveImportCandidates(target,snapshot);
 const preview=archiveImportCandidates(target,source);
 for(const row of source.rows.slice(1)){
  row.title='后续编辑';
  row.id=id(900);row.notes='后续备注';
 }
 source.workspaceId=id(22);
 target.rows[0].name='已改名';
 target.rows=[];
 target.workspaceId=id(23);
 const actual=await preview;
 assert.deepEqual(actual,expected);
 assert.equal(actual.candidates.length,259);
 for(const i of [0,127,128,258]){
  const c=actual.candidates[i];
  assert.equal(c.sourceId,id(100+i));
  assert.equal(c.targetId,await archiveImportId(destination,workspaceId,c.sourceId));
 }
});

test('取消归档预览时不会发布空结果或半批数据',async()=>{
 const controller=new AbortController();
 const target={...image(0),workspaceId:destination,rows:[]};
 const preview=archiveImportCandidates(target,image(256),controller.signal);
 controller.abort();
 await assert.rejects(preview,e=>e.name==='AbortError');
 await assert.rejects(archiveImportCandidates(target,image(0),controller.signal),e=>e.name==='AbortError');
});

async function archiveFixture(t,foreground){
 const store=sqliteFixture(),scope={workspaceId,deviceId:id(10),generation:'1'};
 const seed={workspaceId,cursor:'0',rows:image().rows};
 const app=await openV3Application(store,scope,{bootstrap:async()=>seed},()=>at,
  foreground?{foreground,exclusive:(_,fn)=>fn(),changed:()=>{}}:undefined);
 const repo=createV3Repository(store,scope);
 const incoming=image(3);
 incoming.rows[1].title='初始标题';
 incoming.rows[1].notes='归档备注';
 const archive=await inspectContentArchive(await createContentArchive(incoming,at));
 const version=await app.catalogVersion();
 t.after(async()=>{await app.dispose();store.destroy()});
 return {archive,incoming,repo,app,version,store,scopeKey:canonical([workspaceId,scope.deviceId,scope.generation])};
}

for(const entry of ['application','repository']){
 test('归档字段恢复固定任务、选定字段和原文 · '+entry,async t=>{
  const {archive,incoming,app,repo,version}=await archiveFixture(t);
  const chosen=[{id:id(100),fields:['title']}];
  const restoring=entry==='repository'
   ?repo.restoreArchiveFields(incoming,chosen,version,id(401),at)
   :app.restoreArchiveFields(archive,chosen,version,id(401));
  chosen[0].fields[0]='notes';
  archive.image.rows[1].title='提交后更改';
  incoming.rows[1].title='提交后更改';
  const operation=await restoring;
  assert.deepEqual(operation.command.patch,{title:'初始标题'});
  const restored=await repo.find(id(100));
  assert.equal(restored.title,'初始标题');
  assert.equal(restored.notes,task(100).notes);
  assert.deepEqual((await repo.syncState()).first.operation,operation);
 });

 test('复制任务时来源身份和内容属于同一份归档 · '+entry,async t=>{
  const {archive,incoming,app,repo,version}=await archiveFixture(t);
  const selection=[id(101)],expected=await archiveImportId(workspaceId,workspaceId,id(101));
  const copying=entry==='repository'
   ?repo.importArchiveTasks(incoming,selection,list.id,version,id(402),at)
   :app.importArchiveTasks(archive,selection,list.id,version,id(402));
  selection[0]=id(102);
  incoming.rows[2].title='被覆盖';
  archive.image.rows[2].title='被覆盖';
  const operation=await copying;
  assert.equal(operation.command.id,expected);
  const saved=await repo.find(expected);
  assert.equal(saved.title,task(101).title);
  assert.equal(saved.listId,list.id);
  assert.equal(await repo.find(id(101)),undefined);
  assert.deepEqual((await repo.syncState()).first.operation,operation);
 });
}

test('提交时归档已不一致，后续修正原对象不能让这次请求通过校验',async t=>{
 const {archive,app,repo,version}=await archiveFixture(t);
 archive.image.rows[1].title='已改动';
 const restoring=app.restoreArchiveFields(archive,[{id:id(100),fields:['title']}],version,id(409));
 archive.image.rows[1].title='初始标题';
 await assert.rejects(restoring,/校验失败/);
 assert.equal(await repo.catalogVersion(),version);
 assert.equal((await repo.syncState()).pendingCount,0);
});

test('仓储恢复或导入遇到重复来源行时不写入',async t=>{
 const {incoming,repo,version}=await archiveFixture(t);
 incoming.rows.push({...incoming.rows[1],title:'另一条'}, {...incoming.rows[2],title:'另一条'});
 await assert.rejects(repo.restoreArchiveFields(incoming,[{id:id(100),fields:['title']}],version,id(410),at),/重复归档记录/);
 await assert.rejects(repo.importArchiveTasks(incoming,[id(101)],list.id,version,id(411),at),/重复归档记录/);
 assert.equal(await repo.catalogVersion(),version);
 assert.equal((await repo.syncState()).pendingCount,0);
});

test('只复制选中的来源，批量映射顺序稳定，50 项只产生一条待同步操作',async t=>{
 const {repo,version}=await archiveFixture(t);
 const incoming=image(52);
 const original=Array.from({length:50},(_,i)=>id(150-i));
 const ids=original.slice();
 const unused=incoming.rows.at(-1);
 Object.defineProperty(unused,'notes',{enumerable:true,get(){throw Error('unrelated body accessed')}});
 const expected=await Promise.all(original.map(sourceId=>archiveImportId(workspaceId,workspaceId,sourceId)));
 const pending=repo.importArchiveTasks(incoming,ids,list.id,version,id(413),at);
 ids.reverse();
 for(const row of incoming.rows.slice(2,-1))row.title='之后输入的内容';
 const operation=await pending;
 assert.equal(operation.command.type,'transaction.apply');
 assert.deepEqual(operation.command.commands.map(c=>c.id),expected);
 assert.deepEqual(operation.command.commands.map(c=>c.title),original.map((_,i)=>task(150-i).title));
 const state=await repo.syncState();
 assert.equal(state.pendingCount,1);
 assert.deepEqual(state.first.operation,operation);
});

test('选择后工作区已变化时整批拒绝，保留并发写入',async t=>{
 const {repo,archive,version,app}=await archiveFixture(t);
 await repo.receiveCommit({workspaceId,from:'0',to:'1',changes:[{...task(100),revision:'2',title:'其他窗口的标题'}]});
 await assert.rejects(app.restoreArchiveFields(archive,[{id:id(100),fields:['title']}],version,id(414)),/view-changed/);
 await assert.rejects(app.importArchiveTasks(archive,[id(101),id(102)],list.id,version,id(415)),/view-changed/);
 assert.equal((await repo.find(id(100))).title,'其他窗口的标题');
 for(const n of [101,102])assert.equal(await repo.find(await archiveImportId(workspaceId,workspaceId,id(n))),undefined);
 assert.equal((await repo.syncState()).pendingCount,0);
});

test('归档写入验证目标清单和原任务的记录身份，损坏时保持原状',async t=>{
 const {archive,app,repo,version,store,scopeKey}=await archiveFixture(t);
 const snapshot=()=>store.transact(scopeKey,'readonly',tx=>tx.scan(''));
 await store.transact(scopeKey,'readwrite',async tx=>{
  assert.ok(await tx.get('view:'+list.id));
  assert.ok(await tx.get('view:'+id(100)));
  await tx.put('view:'+list.id,canonical({...list,id:id(800)}));
  await tx.put('view:'+id(100),canonical(task(801)));
 });
 const before=await snapshot();
 await assert.rejects(app.restoreArchiveFields(archive,[{id:id(100),fields:['title']}],version,id(416)),/invalid view row identity/);
 await assert.rejects(app.importArchiveTasks(archive,[id(101)],list.id,version,id(417)),/invalid view row identity/);
 assert.equal((await repo.syncState()).pendingCount,0);
 assert.deepEqual(await snapshot(),before);
});

test('归档导入等待前台锁时保留选择与正文，成功只通知一次',async t=>{
 let enter,release;
 const entered=new Promise(resolve=>{enter=resolve}),gate=new Promise(resolve=>{release=resolve});
 const {app,repo,version,archive}=await archiveFixture(t,async work=>{enter();await gate;return work()});
 const ids=[id(101)],events=[];
 app.subscribe(event=>events.push(event));
 const pending=app.importArchiveTasks(archive,ids,list.id,version,id(418));
 await entered;
 ids[0]=id(102);
 archive.image.rows[2].title='另一次编辑';
 release();
 await pending;
 const target=await archiveImportId(workspaceId,workspaceId,id(101));
 assert.equal((await repo.find(target)).title,task(101).title);
 assert.equal(await repo.find(await archiveImportId(workspaceId,workspaceId,id(102))),undefined);
 assert.deepEqual(events,['authority']);
});

test('归档尚未验证时关闭应用会等待在途请求结束，拒绝迟到的恢复且不再读取新参数',async t=>{
 let enter,release;
 const entered=new Promise(resolve=>{enter=resolve}),gate=new Promise(resolve=>{release=resolve});
 const {app,repo,version,archive}=await archiveFixture(t,async work=>{enter();await gate;return work()});
 const selection=[{id:id(100),fields:['title']}];
 const pending=app.restoreArchiveFields(archive,selection,version,id(419));
 await entered;
 let closed=false,read=false;
 const closing=app.dispose().then(()=>{closed=true});
 try{
  await assert.rejects(app.restoreArchiveFields({get image(){read=true;return archive.image}},selection,version,id(420)),/closed/);
  assert.equal(read,false);
  assert.equal(closed,false);
 }finally{release()}
 await assert.rejects(pending,/closed/);
 await closing;
 assert.equal((await repo.find(id(100))).title,task(100).title);
 assert.equal((await repo.syncState()).pendingCount,0);
});
