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

test('命令面板选中第二页的同名任务，按实体定位到所在分组并保留完整搜索路径',()=>{
 const query={kind:'search',text:'同名'},tokens=[null,{viewVersion:'9',query,anchor:'one'}];
 const buckets=[{id:'first',items:[{...task,id:'b'}]},{id:'folded',items:[task]}];
 const target=paletteTaskPage(task,buckets,query,tokens);
 assert.equal(target.query,query);
 assert.equal(target.tokens,tokens);
 assert.equal(target.bucket,'folded');
 assert.throws(()=>paletteTaskPage({...task,revision:'4'},buckets,query,tokens),/view-changed/);
});

test('当前页无目标只请求所属清单或已完成首页，不把旧游标带入新查询',()=>{
 const query={kind:'list',listId:'other'},tokens=[null,{viewVersion:'9',query,anchor:'two'}];
 const buckets=[{id:'first',items:[{...task,id:'b'}]}];
 const pending=paletteTaskPage(task,buckets,query,tokens);
 assert.deepEqual(pending,{query:{kind:'list',listId:'box'},tokens:[null],bucket:null});
 const completed=paletteTaskPage({...task,status:'completed'},buckets,query,tokens);
 assert.equal(completed.query.kind,'browse');
 assert.equal(completed.query.view,'completed');
 assert.deepEqual(completed.tokens,[null]);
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
