import assert from 'node:assert/strict';
import test from 'node:test';
import * as bundles from '../src/core/v3/bundle-template.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const workspaceId=id(1),target={workspaceId,rows:[]};
const node=(key,title)=>({key,title,notes:'',priority:2,durationMinutes:40,points:-3,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[]});
const template={id:id(2),name:'发布 🌲',nodes:[
 {...node(id(3),'复核 {{项目}}'),notes:'{{清单}}\n第二行',dayOffset:1,deadlineOffset:2,parent:id(4),dependencies:[id(4)],checklist:['检查 {{日期}}']},
 {...node(id(4),'准备'),dayOffset:-1}
]};
const file=(value=template)=>({format:'todo-v3-bundle-template',version:1,tagWorkspaceId:null,template:value});
const blob=value=>new Blob([JSON.stringify(value)]);
const read=(data,model=target,next=id(5))=>bundles.readBundleTemplateFile(data,model,next);

test('组合 JSON 只导出单份定义，无标签可跨空间，导入新副本保持拓扑、相对日期和变量',async()=>{
 const text=bundles.serializeBundleTemplate(template,workspaceId);
 assert.deepEqual(JSON.parse(text),file());
 const model={workspaceId:id(6),rows:[structuredClone(template)]};
 const copy=await read(new Blob([text]),model);
 assert.deepEqual(copy,{...template,id:id(5)});
 const preview=bundles.bundlePreview(copy,{templateId:copy.id,listId:id(7),anchor:'2028-02-29',project:'测试'},'工作');
 assert.deepEqual(preview.rows.map(r=>[r.key,r.date,r.title]),[[id(4),'2028-02-28','准备'],[id(3),'2028-03-01','复核 测试']]);
 assert.equal(preview.rows[1].notes,'工作\n第二行');
 assert.deepEqual(preview.rows[1].checklist,['检查 2028-03-01']);
 copy.nodes[1].title='独立编辑';
 assert.deepEqual(model.rows,[template]);
 assert.deepEqual(JSON.parse(text),file());
});

test('组合文件仅对带标签的定义绑定工作空间，拒绝跨空间引用或移除绑定',async()=>{
 const tagged=structuredClone(template);tagged.nodes[1].tagIds=[id(8)];
 const text=bundles.serializeBundleTemplate(tagged,workspaceId);
 assert.deepEqual(JSON.parse(text),{...file(tagged),tagWorkspaceId:workspaceId});
 assert.deepEqual(await read(new Blob([text])),{...tagged,id:id(5)});
 await assert.rejects(read(new Blob([text]),{...target,workspaceId:id(9)}),/工作空间/);
 await assert.rejects(read(blob(file(tagged))),/工作空间/);
 await assert.rejects(read(blob({...file(),tagWorkspaceId:workspaceId})),/工作空间/);
});

test('组合文件拒绝无效 UTF-8、损坏 JSON、未知版本、额外字段和非法图，超限先拒绝再读取',async()=>{
 let reads=0;
 await assert.rejects(read({size:bundles.BUNDLE_FILE_BYTES+1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0)}}),/文件过大/);
 assert.equal(reads,0);
 const [before,after]=JSON.stringify(file()).split('准备');
 for(const data of [new Blob(['{']),new Blob([before,new Uint8Array([255]),after]),
  blob(null),blob(template),blob({...file(),format:'todo-v3-project-goals'}),blob({...file(),version:2}),blob({...file(),rows:[]})]){
  await assert.rejects(read(data),/格式/);
 }
 for(const patch of [{extra:true},{tagIds:['bad']},{title:'\ud800'},{dependencies:[id(3)]},{parent:id(7)},{key:id(3)},{points:100000}]){
  const bad=structuredClone(template);Object.assign(bad.nodes[1],patch);
  assert.throws(()=>bundles.serializeBundleTemplate(bad,workspaceId));
  await assert.rejects(read(blob(file(bad))));
 }
});

test('组合 JSON 导入拒绝复用文件或目录身份，复用 40 份与总字节上限',async()=>{
 await assert.rejects(read(blob(file()),target,template.id),/标识/);
 await assert.rejects(read(blob(file()),{...target,rows:[{...template,id:id(5)}]}),/重复/);
 const many=Array.from({length:40},(_,i)=>({...template,id:id(100+i)}));
 await assert.rejects(read(blob(file()),{...target,rows:many}),/40/);
 const large=structuredClone(template);large.nodes[0].notes='中'.repeat(80000);
 const rows=many.slice(0,4).map(r=>({...large,id:r.id}));
 await assert.rejects(read(blob(file(large)),{...target,rows}),/1 MiB/);
});

test('组合模板按 UTF-8 字节限制大小，恰好 256 KiB 的定义导出后可重新导入',async()=>{
 const full=structuredClone(template);
 const left=bundles.BUNDLE_BYTES-Buffer.byteLength(JSON.stringify(full));
 full.nodes[1].notes='中'.repeat(Math.floor(left/3))+'a'.repeat(left%3);
 assert.equal(Buffer.byteLength(JSON.stringify(full)),262144);
 const text=bundles.serializeBundleTemplate(full,workspaceId);
 assert.deepEqual(await read(new Blob([text])),{...full,id:id(5)});
 full.nodes[1].notes+='a';
 assert.throws(()=>bundles.serializeBundleTemplate(full,workspaceId),/预算/);
 await assert.rejects(read(blob(file(full))),/预算/);
});
