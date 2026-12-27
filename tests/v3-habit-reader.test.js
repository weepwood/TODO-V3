import assert from 'node:assert/strict';
import test from 'node:test';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2028-03-01';
const habit=n=>({...base,id:id(n),kind:'habit',name:'拉伸 '+n,mode:'quantity',target:10,unit:'分钟',archived:false});
const record=(n,day)=>({...base,id:id(n),kind:'checkin',habitId:id(1),day,amount:8});
async function setup(t){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity);
 const rows=[...Array.from({length:51},(_,i)=>habit(i+1)),record(60,day),record(61,'2028-02-29'),
  record(62,'2028-02-24'),record(63,'2028-02-23')];
 await repo.bootstrap({workspaceId,cursor:'0',rows});
 const wrap=fn=>createV3Repository({transact:(s,m,body)=>store.transact(s,m,tx=>body(fn(tx)))},identity);
 return {repo,rows,wrap,version:await repo.catalogVersion()};
}

test('习惯周按本地日期跨闰日分页，与桌面一致且不加载清单、专注和钱包',async t=>{
 const {repo,wrap,version}=await setup(t);
 const scans=[],business=[];
 const narrow=wrap(tx=>({...tx,scan(k,n,a){scans.push([k,n]);return tx.scan(k,n,a)},
  get(k){if(k.startsWith('view-business:'))business.push(k);return tx.get(k)}}));
 const first=await narrow.habitPage(day,version);
 assert.deepEqual(scans,[['view-kind:habit:',51]]);
 assert.equal(business.length,350);
 assert.ok(business.every(k=>k.startsWith('view-business:checkin:')));
 const full=await repo.modulePage('habit',day);
 assert.deepEqual(first.rows,full.rows);assert.deepEqual(first.habitWeek,full.habitWeek);
 assert.deepEqual(first.habitWeek.map(r=>r.day),[day,'2028-02-29','2028-02-24']);
 assert.equal(first.rows.length,50);assert.equal(first.next,full.next);
 const last=await narrow.habitPage(day,version,first.next);
 assert.equal(last.next,null);assert.deepEqual(last.rows,[habit(51)]);assert.deepEqual(last.habitWeek,[]);
 assert.equal((await narrow.habitPage('1900-01-01',version)).habitWeek.length,0);
 await assert.rejects(narrow.habitPage('2027-02-29',version),/invalid habit day/);
 await assert.rejects(narrow.habitPage(day,version,id(60)),/invalid page anchor/);
});

test('习惯周在版本变化和取消后停止读取，拒绝错日及错位的记录',async t=>{
 const {repo,rows,wrap,version}=await setup(t);
 let scans=0;
 const aborted=new AbortController();
 const between=wrap(tx=>({...tx,scan(k,n,a){scans++;return tx.scan(k,n,a)},async get(k){
  const r=await tx.get(k);
  if(k.startsWith('view-business:checkin:'))aborted.abort();
  return r;
 }}));
 await assert.rejects(between.habitPage(day,'999'),/view-changed/);
 assert.equal(scans,0);
 await assert.rejects(between.habitPage(day,version,undefined,aborted.signal),{name:'AbortError'});
 await assert.rejects(between.habitPage(day,version,undefined,aborted.signal),{name:'AbortError'});
 assert.equal(scans,1);
 for(const [key,value,error] of [
  ['view-business:checkin:'+id(1)+':'+day,id(61),/invalid checkin index/],
  ['view:'+id(60),rows.find(r=>r.id===id(61)),/invalid view row identity/]
 ]){
  const bad=wrap(tx=>({...tx,get(k){return k===key?Promise.resolve(JSON.stringify(value)):tx.get(k)}}));
  await assert.rejects(bad.habitPage(day,version),error);
  await assert.rejects(bad.modulePage('habit',day),error);
 }
 assert.equal((await repo.habitPage(day,version)).habitWeek.length,3);
});

test('本次新建的习惯固定在首页，跨页后不会重复或漏掉其他习惯',async t=>{
 const {repo,version}=await setup(t);
 for(const recent of [id(1),id(25),id(50),id(51),id(90),id(60)]){
  const first=await repo.habitPage(day,version,undefined,undefined,recent);
  const next=await repo.habitPage(day,version,first.next,undefined,recent);
  const all=[...first.rows,...next.rows].map(row=>row.id);
  assert.equal(first.rows.length,50);assert.equal(next.rows.length,1);assert.equal(next.next,null);
  assert.equal(all[0],recent<=id(51)?recent:id(1));
  assert.deepEqual(all.slice(1),all.slice(1).sort());
  assert.deepEqual(all.sort(),Array.from({length:51},(_,i)=>id(i+1)));
  assert.equal(first.habitWeek.length+next.habitWeek.length,3);
 }
});
