import assert from 'node:assert/strict';
import test from 'node:test';
import {readCaptureLists,readMoveFolders,readMoveCatalog,readListSections,readSearchCatalog} from '../src/features/tasks/v3/move-catalog.ts';

function catalog(total=101){
 const calls=[];
 const app={
  async listCatalog(kind,limit,after,signal){
   calls.push({kind,limit,after,signal});
   const start=Number(after??0);
   return Array.from({length:Math.max(0,Math.min(total-start,limit))},(_,i)=>{
    const id=String(start+i+1);
    return kind==='list'?{kind,id}:{kind,id,listId:i%2?'else':'target'};
   });
  },
  async catalogVersion(){return '7'}
 };
 return {app,calls};
}

test('移动目录每页探测一行并排除锚点，恰好一万行可读，多一行不发布部分结果',async()=>{
 for(const n of [0,1,99,100,101,200,10000]){
  const {app,calls}=catalog(n);
  const result=await readMoveCatalog(app,'7');
  for(const rows of [result.lists,result.sections]){
   assert.equal(rows.length,n);assert.ok(rows.every((r,i)=>r.id===String(i+1)));
  }
  assert.equal(calls.length,2*Math.max(1,Math.ceil(n/100)));
  assert.ok(calls.every(c=>c.limit===101));
 }
 await assert.rejects(readMoveCatalog(catalog(10001).app,'7'),/超过读取预算/);
});

test('单清单分组不扫描清单目录，跨版本和目录类型错位拒绝发布',async()=>{
 const {app,calls}=catalog();
 const sections=await readListSections(app,'target','7');
 assert.ok(calls.every(c=>c.kind==='section'));
 assert.equal(sections.length,51);assert.equal(sections.at(-1).id,'101');
 await assert.rejects(readMoveCatalog(app,'6'),/view-changed/);
 await assert.rejects(readListSections(app,'target','6'),/view-changed/);
 await assert.rejects(readMoveCatalog({...app,listCatalog:async()=>[{kind:'section'}]},'7'),/目录类型/);
});

test('目录读取把取消信号传给存储层，分页或最后一次版本校验后取消不会继续',async()=>{
 for(const stage of ['before','page','version']){
  const {app,calls}=catalog();
  const ctrl=new AbortController(),reason=Error('closed');
  if(stage==='before')ctrl.abort(reason);
  const src={
   async listCatalog(...args){
    const rows=await app.listCatalog(...args);
    if(stage==='page')ctrl.abort(reason);
    return rows;
   },
   async catalogVersion(){ctrl.abort(reason);return '7'}
  };
  await assert.rejects(readMoveCatalog(src,'7',ctrl.signal),e=>e===reason);
  assert.equal(calls.length,stage==='before'?0:stage==='page'?1:4);
  assert.ok(calls.every(c=>c.signal===ctrl.signal));
 }
});

test('任务录入只读取清单，目录版本改变时不返回混合结果',async()=>{
 const {app,calls}=catalog();
 const lists=await readCaptureLists(app,'7');
 assert.equal(lists.length,101);assert.equal(lists.at(-1).id,'101');
 assert.deepEqual(calls.map(c=>[c.kind,c.after]),[['list',undefined],['list','100']]);
 await assert.rejects(readCaptureLists(app,'8'),/view-changed/);
});

test('移动清单读取全部文件夹，拒绝混合版本、类型错位和超过一万项的目录',async()=>{
 const {app,calls}=catalog(201);
 const result=await readMoveFolders(app,'7');
 assert.deepEqual(result.map(r=>r.id),Array.from({length:201},(_,i)=>String(i+1)));
 assert.deepEqual(calls.map(c=>[c.kind,c.after]),[undefined,'100','200'].map(after=>['folder',after]));
 assert.deepEqual(await readMoveFolders(catalog(0).app,'7'),[]);
 assert.equal((await readMoveFolders(catalog(10000).app,'7')).length,10000);
 await assert.rejects(readMoveFolders(catalog(10001).app,'7'),/超过读取预算/);
 await assert.rejects(readMoveFolders(app,'6'),/view-changed/);
 await assert.rejects(readMoveFolders({...app,listCatalog:async()=>[{kind:'tag'}]},'7'),/目录类型/);
});

test('关闭移动清单弹窗后取消分页和最终版本复核，不发布不完整的文件夹选项',async()=>{
 for(const stage of ['page','version']){
  const {app,calls}=catalog(101),ctrl=new AbortController(),reason=Error('closed');
  const src={
   async listCatalog(...args){
    const page=await app.listCatalog(...args);
    if(stage==='page')ctrl.abort(reason);
    return page;
   },
   async catalogVersion(){ctrl.abort(reason);return '7'}
  };
  await assert.rejects(readMoveFolders(src,'7',ctrl.signal),e=>e===reason);
  assert.equal(calls.length,stage==='page'?1:2);
  assert.ok(calls.every(c=>c.signal===ctrl.signal));
 }
});

test('手机搜索跨页读取清单和标签，不加载分组，核对整个目录快照',async()=>{
 const {app,calls}=catalog(201);
 const result=await readSearchCatalog(app,'7');
 assert.deepEqual(calls.map(c=>[c.kind,c.after]),['list','tag'].flatMap(kind=>[undefined,'100','200'].map(after=>[kind,after])));
 for(const rows of [result.lists,result.tags]){
  assert.equal(rows.length,201);assert.equal(rows.at(-1).id,'201');
 }
 await assert.rejects(readSearchCatalog(app,'6'),/view-changed/);
 await assert.rejects(readSearchCatalog({...app,listCatalog:async kind=>kind==='list'?[]:[{kind:'section'}]},'7'),/目录类型/);
 const controller=new AbortController();
 await assert.rejects(readSearchCatalog({...app,listCatalog:async(...args)=>{
  if(args[0]==='tag')controller.abort(Error('close'));
  return app.listCatalog(...args);
 }},'7',controller.signal),/close/);
 assert.equal(calls.at(-1).kind,'tag');assert.equal(calls.at(-1).after,undefined);
});
