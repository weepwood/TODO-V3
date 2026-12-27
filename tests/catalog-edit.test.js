import test from 'node:test';
import assert from 'node:assert/strict';
import {planCatalogEdit} from '../src/features/tasks/v3/catalog-edit.ts';
import {transactionCommand,validateCommand} from '../src/core/v3/contracts.ts';

const input={name:'读书',folder:null,firstTask:''};
const create={kind:'list',mode:'create',version:'42'};
const row={kind:'list',id:'10000000-0000-4000-8000-000000000001',revision:'12'};

test('新清单和首个任务共用事务，导航复用同一批 ID，保留打开时版本',()=>{
 const plan=planCatalogEdit(create,{...input,firstTask:'第一章'});
 assert.equal(plan.version,'42');
 assert.equal(plan.commands.length,2);
 validateCommand(transactionCommand(plan.commands));
 const [list,task]=plan.commands;
 assert.equal(list.type,'list.create');
 assert.equal(task.type,'task.create');
 assert.equal(task.listId,list.id);
 assert.deepEqual(plan.destination,{listId:list.id,taskId:task.id});
 const empty=planCatalogEdit(create,input);
 assert.equal(empty.commands.length,1);
 assert.deepEqual(empty.destination,{listId:empty.commands[0].id});
});
test('分类编辑保留实体修订号，区分清除外观、移动和重命名',()=>{
 for(const [kind,mode,type,fields] of [
  ['list','move','list.organize',{folderId:null}],
  ['list','appearance','list.appearance',{appearance:null}],
  ['tag','appearance','catalog.color',{color:null}],
  ['folder','rename','catalog.rename',{name:input.name}],
  ['section','rename','catalog.rename',{name:input.name}]
 ]){
  const plan=planCatalogEdit({...create,kind,mode,row:{...row,kind}},input);
  assert.deepEqual(plan,{version:'42',commands:[{type,id:row.id,baseRevision:'12',...fields}]});
  validateCommand(plan.commands[0]);
 }
});
test('分组缺少所属清单或编辑目标类型不一致时拒绝生成命令',()=>{
 assert.throws(()=>planCatalogEdit({...create,kind:'section'},input),/invalid catalog action/);
 assert.throws(()=>planCatalogEdit({...create,kind:'folder',row,mode:'rename'},input),/invalid catalog action/);
 const edit=planCatalogEdit({...create,kind:'section',listId:row.id},input);
 validateCommand(edit.commands[0]);
 assert.equal(edit.commands[0].listId,row.id);
});
