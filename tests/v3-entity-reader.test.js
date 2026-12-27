import assert from 'node:assert/strict';
import test from 'node:test';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import {viewIndex,lifecycleIndex,focusTimeIndex} from '../src/services/v3/view-projection.ts';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const scope={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12',at=day+'T09:00:00.000Z';
const list={...base,id:id(1),kind:'list',name:'工作',folderId:null},other={...list,id:id(2),name:'个人'};
const tag={...base,id:id(3),kind:'tag',name:'外出'},alt={...tag,id:id(4),name:'等待'};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'任务 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const blocker=task(5),target={...task(6),tagIds:[tag.id],dependsOn:[blocker.id]},third=task(7);
const deleted={...task(8),status:'deleted',deletedAt:at};
const habit={...base,id:id(9),kind:'habit',name:'饮水',mode:'quantity',target:8,unit:'杯',archived:false};
const checkin=i=>({...base,id:id(20+i),kind:'checkin',habitId:habit.id,day:'2027-01-1'+i,amount:1});
const check=i=>({...base,kind:'checklist',id:id(100+i),taskId:target.id,text:'检查 '+i,done:i%2===0,sortKey:'7fffffffffffffff'});
const session=i=>({...base,kind:'focus',id:id(500+i),taskId:target.id,ownerDeviceId:deviceId,startedAt:at,endedAt:day+'T09:10:00.000Z',status:'finished'});

async function setup(t,checks=[check(0),check(1)]){
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 t.after(()=>store.destroy());
 const rows=[list,other,tag,alt,blocker,target,third,deleted,habit,checkin(0),checkin(1),...checks,session(0),session(1)];
 await repo.bootstrap({workspaceId,cursor:'0',rows});
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},scope);
 const replace=(from,to,prefix='view:')=>via(tx=>({...tx,get:k=>tx.get(k===prefix+from.id?prefix+to.id:k)}));
 return {repo,via,replace};
}

test('按 ID 读取的本机行、确认行和任务详情拒绝同种类的其他记录',async t=>{
 const {repo,replace}=await setup(t);
 assert.equal(await repo.find(id(999)),undefined);assert.equal(await repo.taskDetail(id(999)),null);
 for(const method of ['find','findConfirmed','taskDetail','taskSchedule','taskResources','taskExtensions']){
  const r=replace(target,third,method==='findConfirmed'?'confirmed:':'view:');
  await assert.rejects(r[method](target.id),/row identity/,method);
 }
 for(const [a,b] of [[list,other],[tag,alt],[blocker,third]]){
  await assert.rejects(replace(a,b).taskDetail(target.id),/row identity/);
 }
});

test('目录快照核对每个存储键与实体身份，拒绝重复行',async t=>{
 const {via}=await setup(t);
 const r=via(tx=>({...tx,async scan(...args){
  const rows=await tx.scan(...args);
  return args[0]==='view:'?rows.map(([k,v])=>[k,k==='view:'+target.id?JSON.stringify(third):v]):rows;
 }}));
 await assert.rejects(r.list(),/row identity/);
});

function families(){
 return [
  [list,viewIndex(list),(r,a)=>r.listCatalog('list',1,a)],
  [blocker,viewIndex(blocker),(r,a)=>r.listTasks(list.id,1,a)],
  [blocker,lifecycleIndex(blocker),(r,a)=>r.listActiveTasks(list.id,1,a)],
  [deleted,lifecycleIndex(deleted),(r,a)=>r.listTrash(1,a)],
  [checkin(0),viewIndex(checkin(0)),(r,a)=>r.listCheckins(habit.id,1,a)],
  [check(0),viewIndex(check(0)),(r,a)=>r.listChildren(target.id,'checklist',1,a)],
  [session(0),focusTimeIndex(session(0)),async(r,a)=>(await r.modulePage('focus',day,a)).rows]
 ];
}

test('目录、任务、回收站、检查项和专注的分页位置必须属于当前索引',async t=>{
 const {via,repo,replace}=await setup(t);
 for(const [row,key,page] of families()){
  assert.equal((await page(repo))[0].id,row.id);
  assert.ok((await page(repo,row.id)).every(r=>r.id!==row.id));
  for(const body of [undefined,JSON.stringify(id(9000))]){
   const r=via(tx=>({...tx,async get(k){return k===key?body:tx.get(k)}}));
   await assert.rejects(page(r,row.id),/anchor/,key);
  }
 }
 await assert.rejects(replace(blocker,third).listTasks(list.id,2,blocker.id),/identity/);
 await assert.rejects(repo.modulePage('focus',day,''),/entity|uuid/i);
});

test('索引值指向其他实体键时，即使读回的记录能重建索引也拒绝',async t=>{
 const {via}=await setup(t);
 const wrong='view:'+id(9000);
 for(const [row,key,page] of families()){
  const r=via(tx=>({...tx,
   get:k=>tx.get(k===wrong?'view:'+row.id:k),
   async scan(...args){return (await tx.scan(...args)).map(([k,v])=>[k,k===key?JSON.stringify(id(9000)):v])}
  }));
  await assert.rejects(page(r),/row identity/,key);
 }
});

test('分页遇到重复、倒序、越界或超过约定数量的索引项时，拒绝整页结果',async t=>{
 const {via}=await setup(t);
 for(const corrupt of [rows=>[rows[0],rows[0]],rows=>[...rows].reverse(),rows=>[...rows,rows[1]],rows=>[['other',rows[0][1]]]]){
  const r=via(tx=>({...tx,async scan(...args){
   const rows=await tx.scan(...args);
   return args[0]==='view-list:'+list.id+':'?corrupt(rows):rows;
  }}));
  await assert.rejects(r.listTasks(list.id,2),/invalid index order/);
 }
});

test('同一排序键下按 ID 接续，所有、活动、回收站任务和习惯记录保留原先范围',async t=>{
 const {repo}=await setup(t);
 const collect=async read=>{
  const ids=[];
  for(let i=0;i<20;i++){
   const page=await read(ids.at(-1));
   if(!page.length)return ids;
   assert.equal(page.length,1);ids.push(page[0].id);
  }
  assert.fail('分页没有结束');
 };
 assert.deepEqual(await collect(a=>repo.listTasks(list.id,1,a)),[blocker.id,target.id,third.id,deleted.id]);
 assert.deepEqual(await collect(a=>repo.listActiveTasks(list.id,1,a)),[blocker.id,target.id,third.id]);
 assert.deepEqual(await collect(a=>repo.listTrash(1,a)),[deleted.id]);
 assert.deepEqual(await collect(a=>repo.listCheckins(habit.id,1,a)),[checkin(0).id,checkin(1).id]);
 assert.deepEqual(await collect(a=>repo.listChildren(target.id,'checklist',1,a)),[check(0).id,check(1).id]);
 await assert.rejects(repo.listActiveTasks(list.id,10,deleted.id),/anchor/);
 await assert.rejects(repo.listTasks(other.id,10,target.id),/anchor/);
 for(const n of [0,-1,1.5,501,Infinity])await assert.rejects(repo.listCatalog('tag',n),/limit/);
});

function checklistRows(n){
 return Array.from({length:n},(_,i)=>({...check(i),id:id(10000+i)}));
}
function countChecklist(via){
 const counts={bodies:0,largest:0};
 const repo=via(tx=>({...tx,
  async get(k){
   if(k.startsWith('view:')&&k.slice(5)>=id(10000))counts.bodies++;
   return tx.get(k);
  },
  async scan(prefix,limit,after){
   if(prefix.startsWith('view-child:'))counts.largest=Math.max(counts.largest,limit);
   return tx.scan(prefix,limit,after);
  }
 }));
 return {repo,counts};
}

test('检查清单显示当前页并统计全部进度时，每个实体只读取一次',async t=>{
 for(const n of [0,1,100,101,200,201,211,402]){
  const rows=checklistRows(n),{via}=await setup(t,rows);
  for(let start=0;start<=n;start+=100){
   const {repo,counts}=countChecklist(via);
   const result=await repo.taskDetail(target.id,rows[start-1]?.id);
   assert.deepEqual(result.checklistSummary,{total:n,done:Math.ceil(n/2)});
   assert.deepEqual(result.checklist,rows.slice(start,start+100));
   assert.equal(result.previousChecklist,rows[start-1]?.id??null);
   assert.equal(result.followingChecklist,rows[start+100]?.id??null);
   assert.equal(result.nextChecklist,rows[start+100]?rows[start+99].id:null);
   assert.equal(counts.bodies,n);assert.ok(counts.largest<=201);
  }
 }
});

test('一万项仍完整汇总，超出后只取要显示的页，关闭重排并继续支持末页',async t=>{
 const rows=checklistRows(10125),{via,repo}=await setup(t,rows.slice(0,10000));
 const exact=await repo.taskDetail(target.id);
 assert.deepEqual(exact.checklistSummary,{total:10000,done:5000});assert.equal(exact.checklistOrderReady,true);
 await repo.receiveCommit({workspaceId,from:'0',to:'1',changes:rows.slice(10000)});
 for(const start of [0,9950,10000,10100,10125]){
  const {repo:observed,counts}=countChecklist(via);
  const result=await observed.taskDetail(target.id,rows[start-1]?.id);
  assert.equal(result.checklistSummary,null);assert.equal(result.checklistOrderReady,false);
  assert.deepEqual(result.checklist,rows.slice(start,start+100));
  assert.equal(result.followingChecklist,rows[start+100]?.id??null);
  assert.equal(result.nextChecklist,rows[start+100]?rows[start+99].id:null);
  assert.ok(counts.bodies<=102,String(counts.bodies));assert.ok(counts.largest<=201);
 }
 await assert.rejects(repo.taskDetail(target.id,third.id),/anchor/);
});

test('清单进度核对非当前页的任务、排序和索引值，拒绝无效续页',async t=>{
 const rows=checklistRows(223),{repo,via}=await setup(t,rows);
 const last=rows.at(-1),k=viewIndex(last);
 await assert.rejects(repo.taskDetail(target.id,third.id),/anchor/);
 for(const mode of ['owner','rank','pointer','duplicate']){
  const r=via(tx=>({...tx,
   async get(key){
    if(key==='view:'+last.id&&mode==='owner')return JSON.stringify({...last,taskId:third.id});
    if(key==='view:'+last.id&&mode==='rank')return JSON.stringify({...last,sortKey:'1000000000000000'});
    return tx.get(key);
   },
   async scan(...args){
    const entries=await tx.scan(...args);
    return entries.map(([key,v])=>key!==k?[key,v]:mode==='pointer'?[key,JSON.stringify(rows[0].id)]:
     mode==='duplicate'?[viewIndex(rows.at(-2)),JSON.stringify(rows.at(-2).id)]:[key,v]);
   }
  }));
  await assert.rejects(r.taskDetail(target.id),/invalid/);
 }
});

test('跨页移动只读取实际重排范围及两侧边界，保留版本和原有排序结果',async t=>{
 const {initialRanks}=await import('../src/core/data/record-order.ts');
 const {checklistWindowPlan}=await import('../src/core/v3/checklist-order.ts');
 const ranks=initialRanks(600);
 const rows=checklistRows(ranks.length).map((r,i)=>({...r,sortKey:ranks[i]}));
 const {repo,via}=await setup(t,rows);
 const version=await repo.catalogVersion();
 for(const [a,b] of [[99,100],[400,399],[0,49],[599,550],[205,205],[null,null]]){
  const from=a===null?null:rows[a].id,to=b===null?null:rows[b].id;
  const seen=[],reader=via(tx=>({...tx,get(k){
   if(k.startsWith('view:')&&k.slice(5)>=id(10000))seen.push(k.slice(5));
   return tx.get(k);
  }}));
  const command=await reader.prepareChecklistOrder(target.id,from,to,version);
  assert.deepEqual(command,checklistWindowPlan(target,rows,from,to));
  const expected=command?[command.left,...command.members,command.right].filter(Boolean).map(m=>m.id):[];
  assert.deepEqual(seen.sort(),expected.sort());
  assert.ok(seen.length<=52);
 }
 const {repo:limited,counts}=countChecklist(via);
 await assert.rejects(limited.prepareChecklistOrder(target.id,rows[0].id,rows[50].id,version),/超过50/);
 assert.equal(counts.bodies,0);
});

test('局部排序复核参与项及相邻边界，拒绝错误实体、缺失记录、锁定和错位的索引',async t=>{
 const {initialRanks}=await import('../src/core/data/record-order.ts');
 const ranks=initialRanks(206);
 const rows=checklistRows(ranks.length).map((r,i)=>({...r,sortKey:ranks[i]}));
 const {repo,via}=await setup(t,rows);
 const version=await repo.catalogVersion(),from=rows[99].id,to=rows[100].id;
 for(const i of [98,99,100,101])for(const mode of ['identity','missing','rank','tail','batch-lock']){
  const row=rows[i];
  const observed=via(tx=>({...tx,async get(k){
   if(k==='view:'+row.id){
    if(mode==='identity')return JSON.stringify({...row,id:id(888)});
    if(mode==='missing')return undefined;
    if(mode==='rank')return JSON.stringify({...row,sortKey:ranks[1]});
   }
   if(k===mode+':'+row.id)return 'true';
   return tx.get(k);
  }}));
  await assert.rejects(observed.prepareChecklistOrder(target.id,from,to,version),/invalid|row scope mismatch|待确认/);
 }
 const bad=via(tx=>({...tx,async scan(...args){
  const page=await tx.scan(...args);
  const r=rows[160];
  return page.map(([k,v])=>k===viewIndex(r)?[viewIndex({...r,id:rows[1].id}),JSON.stringify(rows[1].id)]:[k,v]);
 }}));
 await assert.rejects(bad.prepareChecklistOrder(target.id,from,to,version),/invalid/);
 assert.equal(await repo.catalogVersion(),version);
});

test('超过一万项的排序准备只检查目录容量，不读取检查项正文',async t=>{
 const rows=checklistRows(10001),{repo,via}=await setup(t,rows);
 const {repo:observed,counts}=countChecklist(via);
 await assert.rejects(observed.prepareChecklistOrder(target.id,rows[1].id,rows[2].id,await repo.catalogVersion()),/10000/);
 assert.equal(counts.bodies,0);assert.ok(counts.largest<=201);
});

test('并列排序值需要扩展窗口时保留被跨过的项和边界，拒绝不匹配的父任务',async t=>{
 const rows=checklistRows(121);
 const {repo,via,replace}=await setup(t,rows);
 const version=await repo.catalogVersion();
 const {repo:observed,counts}=countChecklist(via);
 const move=(r,expected=version)=>r.prepareChecklistOrder(target.id,rows[3].id,rows[4].id,expected);
 const command=await move(observed);
 assert.deepEqual(command.members.map(m=>m.id),[0,1,2,4,3].map(i=>rows[i].id));
 assert.equal(command.left,null);
 assert.equal(command.right.id,rows[5].id);
 assert.equal(counts.bodies,6);
 await assert.rejects(observed.prepareChecklistOrder(target.id,rows[59].id,rows[60].id,version),/空间不足/);
 await assert.rejects(move(observed,String(BigInt(version)+1n)),/view-changed/);
 await assert.rejects(move(replace(target,third)),/row identity/);
 assert.equal(counts.bodies,6);
 for(const k of ['tail:','batch-lock:']){
  const locked=via(tx=>({...tx,get:q=>q===k+target.id?'true':tx.get(q)}));
  await assert.rejects(move(locked),/待确认/);
 }
});

test('移动目录分页读取索引时取消，不再逐条回表读取清单',async t=>{
 const {via}=await setup(t),ctrl=new AbortController(),reason=Error('close catalog');
 let bodies=0,scans=0;
 const repo=via(tx=>({...tx,
  async get(k){if(k.startsWith('view:'))bodies++;return tx.get(k)},
  async scan(prefix,limit,after){
   const rows=await tx.scan(prefix,limit,after);
   if(prefix==='view-kind:list:'){scans++;ctrl.abort(reason)}
   return rows;
  }
 }));
 await assert.rejects(repo.listCatalog('list',101,undefined,ctrl.signal),e=>e===reason);
 assert.equal(scans,1);assert.equal(bodies,0);
 await assert.rejects(repo.listCatalog('list',101,undefined,ctrl.signal),e=>e===reason);
 assert.equal(scans,1);
 assert.equal((await repo.listCatalog('list')).length,2);
});

test('任务行检查进度只为可完整汇总的条目读取正文，百项上限与详情分页独立',async t=>{
 for(const n of [0,1,99,100,101,250]){
  const rows=checklistRows(n),{via}=await setup(t,rows);
  const {repo,counts}=countChecklist(via);
  const result=await repo.taskWorkspace({kind:'list',listId:list.id});
  const expected=n>100?null:{total:n,done:Math.ceil(n/2)};
  assert.deepEqual(result.rowChecklist[target.id],expected,'summary '+n);
  assert.equal(counts.bodies,n>100?0:n,'bodies '+n);
  assert.ok(counts.largest<=101);
  if(n>100){
   const detail=await repo.taskDetail(target.id);
   assert.deepEqual(detail.checklistSummary,{total:n,done:Math.ceil(n/2)});
   assert.equal(detail.checklist.length,100);
  }
 }
});

test('任务行汇总共享千项预算，超出和没有检查项可区分，后续页另算',async t=>{
 const tasks=Array.from({length:12},(_,i)=>task(100+i));
 const rows=tasks.flatMap((task,i)=>i===0?[]:Array.from({length:i===11?1:100},(_,j)=>({
  ...check(j),id:id(10000+i*100+j),taskId:task.id
 })));
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 t.after(()=>store.destroy());
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list,...tasks,...rows]});
 const counted=countChecklist(wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},scope));
 const query={kind:'list',listId:list.id};
 const first=await counted.repo.taskWorkspace(query,11);
 assert.deepEqual(first.rowChecklist[tasks[0].id],{total:0,done:0});
 for(const r of tasks.slice(1,10))assert.deepEqual(first.rowChecklist[r.id],{total:100,done:50});
 assert.equal(first.rowChecklist[tasks[10].id],null);
 assert.equal(counted.counts.bodies,900);
 const next=await counted.repo.taskWorkspace(query,11,first.page.next);
 assert.deepEqual(next.rowChecklist[tasks[11].id],{total:1,done:1});
 assert.equal(counted.counts.bodies,901);
 const all=await counted.repo.taskWorkspace(query);
 assert.equal(all.rowChecklist[tasks[11].id],null);
});

test('任务行检查进度对超过容量的目录也校验末条索引，汇总前核对归属',async t=>{
 const {via}=await setup(t,checklistRows(101));
 const index='view-child:'+target.id+':checklist:';
 const corrupted=via(tx=>({...tx,async scan(prefix,...args){
  const rows=await tx.scan(prefix,...args);
  if(prefix===index)rows.at(-1)[1]=rows[0][1];
  return rows;
 }}));
 await assert.rejects(corrupted.taskWorkspace(null),/invalid checklist index/);
 const fixture=await setup(t,checklistRows(3));
 const mismatch=fixture.via(tx=>({...tx,async get(k){
  const raw=await tx.get(k);
  return k==='view:'+id(10000)?JSON.stringify({...JSON.parse(raw),taskId:third.id}):raw;
 }}));
 await assert.rejects(mismatch.taskWorkspace(null),/invalid checklist owner/);
});
