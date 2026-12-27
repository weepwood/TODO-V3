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
