import assert from 'node:assert/strict';
import test from 'node:test';
import {maxTaskTags,sameTags,selectedTags,tagSelection,toggleTag} from '../src/features/tasks/v3/tag-selection.ts';
import {readTaskTags} from '../src/features/tasks/v3/move-catalog.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const ids=Array.from({length:102},(_,i)=>id(i+1));
const catalog=new Set(ids);
const base={id:id(110),status:'pending',revision:'2',listId:id(111),sectionId:id(112),parentId:id(113),
 tagIds:[id(1),id(2)],dependsOn:[id(114)],sortKey:'7fffffffffffffff'};
const empty={add:[],remove:[]};

test('重读时保留其他页面新增的标签，只合并手机明确增删的内容',()=>{
 const remove=toggleTag(base.tagIds,empty,id(1));
 const changes=toggleTag(base.tagIds,remove,id(3));
 assert.deepEqual(changes,{add:[id(3)],remove:[id(1)]});
 const latest={...base,revision:'3',tagIds:[id(1),id(4)]};
 const result=tagSelection(latest,changes,catalog);
 assert.deepEqual(result.ids,[id(3),id(4)]);
 assert.deepEqual(result.command,{type:'task.organize',id:latest.id,baseRevision:'3',tagIds:result.ids,listId:latest.listId,
  parentId:latest.parentId,sectionId:latest.sectionId,dependsOn:latest.dependsOn,sortKey:latest.sortKey});
 assert.deepEqual(selectedTags([id(3),id(4)],changes),[id(3),id(4)]);
 assert.deepEqual(base.tagIds,[id(1),id(2)]);
 assert.ok(sameTags([id(2),id(1)],base.tagIds));
 assert.equal(sameTags(base.tagIds,[id(2)]),false);
 assert.equal(sameTags(base.tagIds,[id(1),id(1)]),false);
 assert.equal(sameTags([id(1),id(1)],[id(1)]),false);
});

test('重复选择、标签失效、任务状态变化或冲突后超出一百个标签均不写入',()=>{
 const off=toggleTag(base.tagIds,empty,id(2));
 const restored=toggleTag(base.tagIds,off,id(2));
 assert.equal(tagSelection({...base,tagIds:[id(2),id(1)]},restored,catalog).command,null);
 assert.equal(tagSelection({...base,status:'completed'},off,catalog).command,null);
 const extra={add:[id(101)],remove:[]};
 const missing=tagSelection(base,extra,new Set(base.tagIds));
 assert.deepEqual(missing.missing,[id(101)]);assert.equal(missing.command,null);
 const full={...base,tagIds:ids.slice(0,maxTaskTags)};
 assert.equal(full.tagIds.length,100);
 assert.equal(toggleTag(full.tagIds,empty,id(101)),empty);
 const overflow=tagSelection(full,extra,catalog);
 assert.equal(overflow.ids.length,101);assert.equal(overflow.command,null);
 const changed=toggleTag(full.tagIds,extra,id(1));
 assert.equal(tagSelection(full,changed,catalog).command.tagIds.length,100);
});

test('手机编辑标签只读取标签目录，跨页、取消、版本检查都经过共同的读取逻辑',async()=>{
 const calls=[],controller=new AbortController();
 const source={
  listCatalog:async(kind,limit,after,signal)=>{
   calls.push([kind,after]);assert.equal(signal,controller.signal);
   const from=ids.indexOf(after)+1;
   return ids.slice(from,from+limit).map(id=>({kind,id}));
  },
  catalogVersion:async()=>'7'
 };
 assert.deepEqual((await readTaskTags(source,'7',controller.signal)).map(row=>row.id),ids);
 assert.deepEqual(calls,[['tag',undefined],['tag',id(100)]]);
 await assert.rejects(readTaskTags(source,'8',controller.signal),/view-changed/);
 controller.abort(Error('closed'));
 await assert.rejects(readTaskTags(source,'7',controller.signal),/closed/);
});
