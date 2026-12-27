import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceRequest} from '../src/features/tasks/v3/workspace-request.ts';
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
