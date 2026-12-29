import test from 'node:test';
import assert from 'node:assert/strict';
import {paletteTaskPage,resolvePaletteHit,workspaceRequest} from '../src/features/tasks/v3/workspace-request.ts';
import {canonical} from '../src/core/v3/contracts.ts';

test('默认清单解析后与直接请求身份相同，目录翻页和刷新不改变任务选择范围',()=>{
 const query={kind:'list',listId:'a'},history=[null];
 const start=workspaceRequest(null,history,0);
 assert.deepEqual(start.args,[null,undefined,undefined,undefined]);
 const direct=workspaceRequest(query,history,0);
 assert.equal(start.resolvedKey(query),direct.key);
 for(const args of [[1],[0,'a'],[0,undefined,'b'],[0,undefined,undefined,'c']]){
  const other=workspaceRequest(query,history,...args);
  assert.notEqual(other.key,direct.key);
  assert.ok(other.matchesPage({listId:'a',kind:'list'},[null]));
 }
 assert.ok(!direct.matchesPage({kind:'trash'},history));
});
test('分页读取只传尾游标，比较保留完整返回路径，稳定引用不再扫描历史',()=>{
 const query={kind:'search',text:'中文'},token={viewVersion:'9',query,anchor:'two'};
 let scans=0;
 const history=[null,{...token,get anchor(){scans++;return 'one'}},token];
 const req=workspaceRequest(query,history,7,'a','b','c');
 assert.deepEqual(req.args,[token,'a','b','c']);
 assert.equal(req.key,canonical([query,history,'a','b','c',7]));
 assert.ok(!req.matchesPage(query,[null,token]));
 assert.ok(req.matchesPage(query,structuredClone(history)));
 const initial=scans;
 for(let i=0;i<100;i++){
  assert.ok(req.matchesPage(query,history));
  assert.equal(req.resolvedKey(query),req.key);
  assert.equal(req.resolvedKey({...query}),req.key);
 }
 assert.equal(scans,initial);
});

const task={kind:'task',id:'a',title:'同名任务',revision:'3',listId:'box',status:'pending'};
const hit={kind:'task',id:'task:a',entityId:'a',name:task.title};
const detail={task,viewVersion:'9'};
const signal=new AbortController().signal;
const source={
 resolveSearchHit:async()=>task,
 taskDetail:async()=>structuredClone(detail)
};

const lookup=(taskPage,options={})=>({app:{taskPage},version:detail.viewVersion,signal,current:()=>true,...options});
const page=(rows,next=null,examined=rows.length)=>({status:'ok',viewVersion:'9',rows,next,examined});
const token=(query,anchor)=>({viewVersion:'9',query,anchor});
const list={kind:'list',listId:'box'},completed={...task,status:'completed'};

test('命令面板选中第二页的同名任务，按实体定位到所在分组并保留完整搜索路径',async()=>{
 const query={kind:'search',text:'同名'},tokens=[null,{viewVersion:'9',query,anchor:'one'}];
 const buckets=[{id:'first',items:[{...task,id:'b'}]},{id:'folded',items:[task]}];
 const read=lookup(()=>assert.fail('当前页命中不应翻页'));
 const target=await paletteTaskPage(task,buckets,query,tokens,read);
 assert.equal(target.query,query);
 assert.equal(target.tokens,tokens);
 assert.equal(target.bucket,'folded');
 await assert.rejects(async()=>paletteTaskPage({...task,revision:'4'},buckets,query,tokens,read),/view-changed/);
});

test('当前页无目标从所属清单或已完成首页查起，不把旧游标带入新查询',async()=>{
 const query={kind:'list',listId:'other'},tokens=[null,{viewVersion:'9',query,anchor:'two'}];
 const buckets=[{id:'first',items:[{...task,id:'b'}]}];
 const reads=[],read=lookup(async(q,size,after,s)=>{reads.push([q,size,after]);assert.equal(s,signal);return page([])});
 const pending=await paletteTaskPage(task,buckets,query,tokens,read);
 assert.deepEqual(pending,{query:list,tokens:[null],bucket:null});
 const done=await paletteTaskPage(completed,buckets,query,tokens,read);
 assert.equal(done.query.kind,'browse');
 assert.equal(done.query.view,'completed');
 assert.deepEqual(done.tokens,[null]);
 assert.deepEqual(reads,[[list,50,null],[done.query,50,null]]);
});

test('从清单首页逐页按实体找到第三页目标，返回完整游标链且不再读下一页',async()=>{
 const history=[null,token(list,'one'),token(list,'two')],seen=[];
 const read=lookup(async(q,size,after,s)=>{
  assert.deepEqual(q,list);assert.equal(size,50);assert.equal(s,signal);
  seen.push(after);
  assert.ok(seen.length<=3);
  return seen.length<3?page([{...task,id:'b'}],history[seen.length],50):page([task],token(q,'three'),50);
 });
 const target=await paletteTaskPage(task,[],list,[null],read);
 assert.deepEqual(target,{query:list,tokens:history,bucket:null});
 assert.deepEqual(seen,history);
});

test('已完成视图穿过带游标的空页，到末页仍未找到则退回首页',async()=>{
 for(const found of [true,false]){
  let reads=0;
  const read=lookup(async(q,size,after)=>{
   assert.equal(q.view,'completed');assert.equal(size,50);
   if(++reads===1)return page([],token(q,'one'),200);
   assert.deepEqual(after,token(q,'one'));
   return page(found?[completed]:[]);
  });
  const target=await paletteTaskPage(completed,[],null,[null],read);
  assert.equal(reads,2);
  assert.deepEqual(target.tokens,found?[null,token(target.query,'one')]:[null]);
  assert.equal(target.bucket,null);
 }
});

test('按 examined 累计 10000 项，边界页仍可命中，耗尽后不再扫描并回退首页',async()=>{
 for(const found of [true,false]){
  let reads=0;
  const read=lookup(async q=>{
   assert.ok(++reads<=50,'空页也要计入扫描预算');
   return page(found&&reads===50?[completed]:[],token(q,String(reads)),200);
  });
  const target=await paletteTaskPage(completed,[],null,[null],read);
  assert.equal(reads,50);
  assert.equal(target.tokens.length,found?50:1);
  assert.equal(target.tokens[0],null);
  assert.equal(target.query.view,'completed');
  assert.equal(target.bucket,null);
 }
});

test('剩余预算不足一页或检查数无法安全扣减时，停止读取并回退首页',async()=>{
 for(const [first,limit] of [[100,50],[0,1],[Number.EPSILON,1],[10001,1]]){
  let reads=0;
  const read=lookup(async q=>{
   assert.ok(++reads<=limit);
   return page([],token(q,String(reads)),reads===1?first:200);
  });
  const target=await paletteTaskPage(completed,[],null,[null],read);
  assert.equal(reads,limit);
  assert.deepEqual(target.tokens,[null]);
 }
});

test('扫描中版本漂移、同一 ID 和修订号的内容不符、restart 都拒绝且不重扫',async()=>{
 for(const stale of [
  {...page([task]),viewVersion:'10'},page([{...task,notes:'并发改动'}]),
  {status:'restart',viewVersion:'9'},page([],{...token(list,'two'),viewVersion:'10'},50)
 ]){
  let reads=0;
  const read=lookup(async q=>[page([],token(q,'one'),50),stale,page([task])][reads++]);
  await assert.rejects(paletteTaskPage(task,[],null,[null],read),/view-changed/);
  assert.equal(reads,2);
 }
});

test('跨页 A → B → A 仅接受最后一次，Escape 取消或卸载后的迟到页不得继续导航',async()=>{
 let epoch=0;
 function start(row){
  const request=++epoch,controller=new AbortController(),reply=Promise.withResolvers();
  const read=lookup(async(q,size,after,s)=>{
   assert.equal(s,controller.signal);
   assert.equal(after,null,'过期页不能接着翻页');
   return reply.promise;
  },{signal:controller.signal,current:()=>request===epoch});
  const result=paletteTaskPage(row,[],null,[null],read);
  return {controller,result,publish:(rows=[row])=>reply.resolve(page(rows,token(list,'more'),50))};
 }
 const old=start(task),second=start({...task,id:'b'});
 second.controller.abort();
 const latest=start(task);
 latest.publish();
 assert.deepEqual(await latest.result,{query:list,tokens:[null],bucket:null});
 second.publish([]);old.publish();
 await assert.rejects(second.result,{name:'AbortError'});
 await assert.rejects(old.result,/view-changed/);
 const late=start(task);
 epoch++;late.publish();
 await assert.rejects(late.result,/view-changed/);
});

test('已取消或已经失效的选择不启动分页读取',async()=>{
 const controller=new AbortController();controller.abort();
 const never=()=>assert.fail('选择失效后不能读取');
 await assert.rejects(paletteTaskPage(task,[],null,[null],lookup(never,{signal:controller.signal})),{name:'AbortError'});
 await assert.rejects(paletteTaskPage(task,[],null,[null],lookup(never,{current:()=>false})),/view-changed/);
});

test('解析和详情属于同一命中、版本和任务内容，首次打开直接复用已校验详情',async()=>{
 const reads=[];
 const app={...source,taskDetail:async id=>{reads.push(id);return detail}};
 const target=await resolvePaletteHit(app,hit,'9',signal,()=>true);
 assert.equal(target.detail,detail);
 assert.deepEqual(reads,['a']);
 for(const stale of [null,{...detail,viewVersion:'10'},...[
  {id:'b'},{revision:'4'},{status:'deleted'},{listId:'other'},{title:'已改名'}
 ].map(patch=>({...detail,task:{...task,...patch}}))]){
  await assert.rejects(resolvePaletteHit({...source,taskDetail:async()=>stale},hit,'9',signal,()=>true),/view-changed/);
 }
});

test('错位命中、已失效的解析不启动详情，目录命中不读任务',async()=>{
 let reads=0;
 const app={...source,taskDetail:async()=>{reads++;return detail}};
 for(const stale of [{...hit,id:'task:b'},{...hit,entityId:'b'},{...hit,name:'旧标题'},{...hit,kind:'tag'}]){
  await assert.rejects(resolvePaletteHit(app,stale,'9',signal,()=>true),/view-changed/);
 }
 let current=true;
 await assert.rejects(resolvePaletteHit({...app,resolveSearchHit:async()=>{current=false;return task}},hit,'9',signal,()=>current),/view-changed/);
 const list={kind:'list',id:'box',name:'清单'};
 const target=await resolvePaletteHit({...app,resolveSearchHit:async()=>list},{kind:'list',id:'list:box',entityId:'box',name:'打开 清单'},'9',signal,()=>true);
 assert.deepEqual(target,{row:list,detail:null});
 assert.equal(reads,0);
});

test('连续选择 A → B → A，只允许最新请求完成，取消和卸载后迟到的详情不能生效',async()=>{
 let epoch=0;
 async function start(row){
  const request=++epoch,controller=new AbortController();
  const reading=Promise.withResolvers(),reply=Promise.withResolvers();
  const app={resolveSearchHit:async()=>row,taskDetail:()=>{reading.resolve();return reply.promise}};
  const result=resolvePaletteHit(app,{...hit,entityId:row.id,id:'task:'+row.id},'9',controller.signal,()=>request===epoch);
  await reading.promise;
  return {result,controller,publish:()=>reply.resolve({...detail,task:row})};
 }
 const old=await start(task),second=await start({...task,id:'b'});
 second.controller.abort();
 const latest=await start(task);
 latest.publish();
 assert.deepEqual((await latest.result).detail,detail);
 second.publish();old.publish();
 await assert.rejects(second.result,{name:'AbortError'});
 await assert.rejects(old.result,/view-changed/);
 const late=await start(task);
 epoch++;late.publish();
 await assert.rejects(late.result,/view-changed/);
});
