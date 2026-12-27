import type {CheckinRow,Cursor,EntityId,EntityRow,HabitRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import {lookupEntity} from './entity-record.ts';
import {get} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {readAtVersion,type ViewMeta,type WorkspaceRead} from './workspace-read.ts';

type QueryIndex=(t:RecordTransaction,prefix:string,limit:number,after?:EntityId)=>Promise<EntityRow[]>;

export async function dailyCheckin(t:RecordTransaction,space:WorkspaceId,habitId:EntityId,day:string){
 const id=await get<EntityId>(t,'view-business:checkin:'+habitId+':'+day);
 if(id===undefined)return null;
 const record=await lookupEntity(t,id,space);
 if(record?.kind!=='checkin'||record.habitId!==habitId||record.day!==day)throw Error('invalid checkin index');
 return record;
}

// The desktop module and phone week must agree on both the seven local
// dates and the historical record identity. Never guess from nearby days.
export async function readHabitWeek(t:RecordTransaction,space:WorkspaceId,rows:EntityRow[],day:string){
 const checkins:CheckinRow[]=[],habitWeek:CheckinRow[]=[];
 const days=Array.from({length:7},(_,i)=>shiftDay(day,-i)).filter(civilDay);
 for(const habit of rows){
  if(habit.kind!=='habit')throw Error('invalid habit index');
  for(const date of days){
   const row=await dailyCheckin(t,space,habit.id,date);
   if(!row)continue;
   habitWeek.push(row);if(date===day)checkins.push(row);
  }
 }
 return {checkins,habitWeek};
}

export function createHabitReader(space:WorkspaceId,read:WorkspaceRead,meta:ViewMeta,queryIndex:QueryIndex){
 return (day:string,expected:Cursor,after?:EntityId,signal?:AbortSignal)=>
  readAtVersion(read,meta,expected,signal)(async(t,m)=>{
   if(!civilDay(day))throw Error('invalid habit day');
   const batch=await queryIndex(t,'view-kind:habit:',51,after);
   if(!batch.every((r):r is HabitRow=>r.kind==='habit'))throw Error('invalid habit index');
   const rows=batch.slice(0,50);
   const {habitWeek}=await readHabitWeek(t,space,rows,day);
   return {viewVersion:m.viewVersion,day,rows,habitWeek,next:batch.length>50?rows.at(-1)!.id:null};
  });
}
