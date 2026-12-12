import test from 'node:test';
import assert from 'node:assert/strict';
import {counter,uuid,emptyOrganization,emptyTiming} from '../src/core/v3/contracts.ts';
import type {TaskRow,ListRow,EntityId,EntityRow} from '../src/core/v3/contracts.ts';
import {relationshipError} from '../src/core/v3/task-domain.ts';

const id=(n:number)=>uuid('30000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity');
const workspaceId=uuid('10000000-0000-4000-8000-000000000001','workspace');
const at='2026-12-05T00:00:00.000Z',revision=counter('1','revision');
const list:ListRow={kind:'list',id:id(1),name:'Inbox',folderId:null,workspaceId,revision};
const task=(n:number):TaskRow=>({kind:'task',id:id(n),workspaceId,revision,...emptyOrganization(list.id),...emptyTiming,
 title:'Task',notes:'',priority:0,occurrence:null,points:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});

test('relation validation reads the list once per root, including already-traversed roots',()=>{
 const leaf=task(2),parent={...task(3),parentId:leaf.id};
 const rows=new Map<EntityId,EntityRow>([[list.id,list],[leaf.id,leaf]]);
 let reads=0;
 const get=(key:EntityId)=>{if(key===list.id)reads++;return rows.get(key)};
 const visited=new Set<EntityId>();
 assert.equal(relationshipError(parent,get,visited),null);
 assert.deepEqual([...visited],[leaf.id,parent.id]);
 assert.equal(relationshipError(leaf,get,visited),null);
 assert.equal(reads,2);
 assert.equal(relationshipError({...leaf,tagIds:[id(999)]},get,visited),'tag-not-found');
 rows.set(list.id,{...list,workspaceId:uuid('10000000-0000-4000-8000-000000000002','workspace')});
 assert.equal(relationshipError(leaf,get,visited),'list-not-found');
});
test('mixed parent and dependency paths preserve shared targets, deleted links and failure precedence',()=>{
 const a=task(2),b={...task(3),parentId:a.id},c={...task(4),dependsOn:[a.id]},d={...task(5),parentId:b.id,dependsOn:[c.id]};
 const rows=new Map<EntityId,EntityRow>([[list.id,list],[a.id,{...a,status:'deleted',deletedAt:at}],[b.id,b],[c.id,c]]);
 const get=(key:EntityId)=>rows.get(key);
 const visited=new Set<EntityId>();
 assert.equal(relationshipError(d,get,visited),null);
 assert.deepEqual([...visited],[a.id,c.id,b.id,d.id]);
 rows.set(a.id,{...a,parentId:d.id});
 assert.equal(relationshipError(d,get),'relationship-cycle');
 assert.equal(relationshipError({...d,dependsOn:[d.id,id(999)]},get),'task-link-not-found');
});
test('deep chains do not depend on the JavaScript call stack',()=>{
 const rows=new Map<EntityId,EntityRow>([[list.id,list]]);
 let last=task(2);rows.set(last.id,last);
 for(let n=3;n<=15001;n++){last={...task(n),parentId:last.id};rows.set(last.id,last)}
 const visited=new Set<EntityId>();
 assert.equal(relationshipError(last,key=>rows.get(key),visited),null);
 assert.equal(visited.size,15000);
});
