import type {EntityId} from '../../core/v3/contracts.ts';
import {validateBaseline} from '../../core/v3/plan-baseline.ts';
import type {FrozenEstimate,PlanBaseline} from '../../core/v3/plan-baseline.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import type {RecordTransaction} from './record-store.ts';
import type {WorkspaceRead} from './workspace-read.ts';

export const baselinePrefix='plan-baseline:';
export const baselineKey=(date:string)=>baselinePrefix+date;

export function decodeBaseline(k:string,raw:string){
 const b:unknown=JSON.parse(raw);
 validateBaseline(b);
 if(baselineKey(b.date)!==k)throw Error('计划基线身份不一致');
 return b;
}

export async function readBaseline(t:RecordTransaction,date:string){
 const k=baselineKey(date),raw=await t.get(k);
 return raw===undefined?undefined:decodeBaseline(k,raw);
}

export function baselineEstimates(b:PlanBaseline,selected:Set<EntityId>|null=null){
 const facts:FrozenEstimate[]=[];
 for(const task of b.tasks)if(!selected||selected.has(task.id)){
  facts.push({id:task.id,date:b.date,capturedAt:b.capturedAt,estimate:task.durationMinutes});
 }
 return facts;
}

// The daily baseline key sorts by civil date. Seek to the first eligible
// day, skip gaps, and hold at most seven bodies before projecting estimates.
export async function* planBaselines(page:WorkspaceRead,since:string,until:string){
 const last=baselineKey(until),limit=7;
 let after=baselineKey(shiftDay(since,-1));
 while(after<last){
  const rows=await page(t=>t.scan(baselinePrefix,limit,after));
  for(const [k,raw] of rows){
   if(!k.startsWith(baselinePrefix)||k<=after)throw Error('计划基线索引不一致');
   after=k;
   if(k>last)break;
   yield decodeBaseline(k,raw);
  }
  if(rows.length<limit)break;
 }
}

export async function readFrozenEstimates(page:WorkspaceRead,today:string,zone:string,selected:Set<EntityId>|null){
 const days:FrozenEstimate[][]=[];
 for await(const b of planBaselines(page,shiftDay(today,-179),today)){
  if(b.zone===zone)days.push(baselineEstimates(b,selected));
 }
 // Preserve newest day first and the original task order within each day.
 return days.reverse().flat();
}
