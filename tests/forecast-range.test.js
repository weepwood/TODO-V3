import test from 'node:test';
import assert from 'node:assert/strict';
import {readDurationEvidence,EvidenceBudget,evidencePrefix} from '../src/services/v3/statistics-evidence.ts';
import {shiftDay} from '../src/core/civil-date.ts';

const id=n=>'90000000-0000-4000-8000-'+String(n).padStart(12,'0');
const keyFor=(owner,date)=>evidencePrefix+'sample:'+(owner??'all')+':'+date+':';
function row(n,date,owner=null){
 const at=date+'T12:00:00.000Z',completedAt=Date.parse(at);
 const sample={id:id(n),date,completedAt,estimate:20,actual:25,firstFocus:completedAt-1500000};
 return [keyFor(owner,date)+at+':'+sample.id,JSON.stringify(sample)];
}
function fixture(entries){
 const calls=[],read=[],charged=[];
 entries.sort(([a],[b])=>a<b?-1:a>b?1:0);
 const t={async scan(prefix,limit,after){
  assert.ok(limit>0&&limit<=201);
  assert.ok(after===undefined||after.startsWith(prefix));
  calls.push(prefix);
  const page=entries.filter(([k])=>k.startsWith(prefix)&&(after===undefined||k>after)).slice(0,limit);
  read.push(...page.map(([k])=>k));
  return page;
 }};
 const budget=new EvidenceBudget();
 const charge={take(k,raw){charged.push(k);budget.take(k,raw)}};
 return {t,calls,read,charged,charge};
}

test('预测样本严格覆盖 180 天，跨年、闰日、月初与月末均不读取其他日期或清单',async()=>{
 for(const today of ['2023-12-31','2024-02-28','2024-02-29','2024-03-01','2024-04-09','2024-05-10','2024-06-18','2024-07-19','2024-08-29','2024-09-30','2024-10-28']){
  for(const owner of [null,id(1)]){
   const expected=Array.from({length:180},(_,i)=>row(i+10,shiftDay(today,i-179),owner));
   const others=[row(1,shiftDay(today,-180),owner),row(2,shiftDay(today,1),owner),row(3,today,owner?null:id(1))];
   const f=fixture([...others,...expected]);
   const result=await readDurationEvidence(f.t,today,'UTC',owner,f.charge);
   assert.deepEqual(result,expected.map(([,raw])=>JSON.parse(raw)),today);
   assert.deepEqual(f.read,expected.map(([k])=>k));
   assert.deepEqual(f.charged,f.read);
   assert.ok(f.calls.length<=18,today+' '+f.calls.length);
  }
 }
});

test('预测分页跨越不同日期时不重复读样本，保留原单日分页的预算计费',async()=>{
 const entries=[],expectedCharges=[];
 for(const [day,count] of [['2026-11-01',13],['2026-11-02',401],['2026-11-03',200],['2026-11-29',201]]){
  for(let i=0;i<count;i++){
   const pair=row(entries.length+1,day);entries.push(pair);
   if(i>0&&i%200===0)expectedCharges.push(pair[0]);
   expectedCharges.push(pair[0]);
  }
 }
 const f=fixture(entries);
 const value=await readDurationEvidence(f.t,'2026-12-06','UTC',null,f.charge);
 assert.equal(value.length,815);
 assert.deepEqual(f.read,entries.map(([k])=>k));
 assert.deepEqual(f.charged,expectedCharges);
 assert.ok(f.calls.length<=22);
});

test('预测读取拒绝日期与键不符的记录，取消时不处理已返回的批次',async()=>{
 const [k,raw]=row(8,'2026-12-03');
 const invalid=fixture([[k.replace('12-03','12-04'),raw]]);
 await assert.rejects(readDurationEvidence(invalid.t,'2026-12-06','UTC',null,invalid.charge),/invalid P3 duration evidence/);
 const controller=new AbortController();
 let calls=0,charges=0;
 const t={async scan(){calls++;controller.abort();return [[k,raw]]}};
 await assert.rejects(readDurationEvidence(t,'2026-12-06','UTC',null,{take(){charges++}},controller.signal),{name:'AbortError'});
 assert.equal(calls,1);
 assert.equal(charges,0);
});
