import {counter,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow,HabitRow,TaskRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {dayProjector} from '../../core/v3/planning.ts';
import {calendarDateProjector,calendarFacts,calendarFactLayer,calendarMarker,calendarForecastDays,extraCalendarLayers} from '../../core/v3/calendar-view.ts';
import type {CalendarFact,CalendarLayer,ExtraCalendarLayer} from '../../core/v3/calendar-view.ts';
import {get,key} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import type {createPlanningReader} from './planning-reader.ts';
import {statisticsPrefix,statisticsReady,readStatisticsTask,readStatisticsFocus,readStatisticsCheckin} from './statistics-index.ts';
import {withReadSignal} from './workspace-read.ts';
import type {WorkspaceRead,ViewMeta} from './workspace-read.ts';

type CalendarScope={today:string;zone:string;listId:EntityId|null};
type Supplement=CalendarScope&{from:string;to:string;layers:ExtraCalendarLayer[]};
type YearQuery=CalendarScope&{year:number;layers:CalendarLayer[]};
type QueryIndex=(t:RecordTransaction,prefix:string,limit:number)=>Promise<EntityRow[]>;
type MonthWindow=ReturnType<typeof createPlanningReader>['boardWindow'];
type Owner=Pick<TaskRow,'kind'|'title'|'listId'>|Pick<HabitRow,'kind'|'name'|'target'>;

const outputLimit=1000,historyLimit=2000,seriesLimit=100,occurrenceLimit=4000;
const isExtra=(layer:CalendarLayer):layer is ExtraCalendarLayer=>extraCalendarLayers.includes(layer as ExtraCalendarLayer);

// Scope this cache to one transaction. Linked tasks may carry long notes;
// history needs only their display name and list. A missing task does not
// identify a list and cannot be attributed to a scoped focus session.
function historyOwners(t:RecordTransaction,space:WorkspaceId){
 const owners=new Map<EntityId,Owner|undefined>();
 async function lookup(id:EntityId,layer:'focus'|'habit'){
  if(!owners.has(id)){
   const r=await get<EntityRow>(t,key('view:',id));
   if(r===undefined)owners.set(id,undefined);
   else{
    validateRow(r,space);
    if(r.id!==id||r.kind!=='task'&&r.kind!=='habit')throw Error('invalid '+layer+' history owner');
    owners.set(id,r.kind==='habit'?{kind:r.kind,name:r.name,target:r.target}:{kind:r.kind,title:r.title,listId:r.listId});
   }
  }
  return owners.get(id);
 }
 return {
  async habit(id:EntityId){
   const row=await lookup(id,'habit');
   if(row?.kind!=='habit')throw Error('invalid habit history owner');
   return row;
  },
  async task(id:EntityId){
   const row=await lookup(id,'focus');
   if(row&&row.kind!=='task')throw Error('invalid focus history owner');
   return row;
  }
 };
}

// Every layer has its own bounds. A partial result always names the layers
// whose source or output did not fit, even when their first page was empty.
export function createCalendarReader(space:WorkspaceId,read:WorkspaceRead,meta:ViewMeta,queryIndex:QueryIndex,boardWindow:MonthWindow){
 async function calendarSupplement(query:Supplement,expected:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  const {from,to,today,zone,listId}=query;
  counter(expected,'cursor');
  if(listId!==null)uuid(listId,'entity');
  if(!civilDay(from)||!civilDay(to)||!civilDay(today)||from>to||Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z')>366*86400000||
    !Array.isArray(query.layers))throw Error('invalid calendar supplemental query');
  const layers=[...query.layers];
  if(layers.some(k=>!extraCalendarLayers.includes(k))||new Set(layers).size!==layers.length)throw Error('invalid calendar supplemental query');
  const project=dayProjector(zone);
  const inRange=(d:string)=>d>=from&&d<=to;
  const date=(timestamp:string)=>project({kind:'instant',timestamp})!;
  return withReadSignal(read,signal)(async t=>{
   const {viewVersion}=await meta(t);
   if(viewVersion!==expected)return {status:'restart' as const,viewVersion};
   const facts:CalendarFact[]=[],incomplete:ExtraCalendarLayer[]=[];
   const owner=historyOwners(t,space);
   const needsHistory=layers.some(k=>k!=='forecast'&&(k!=='habit'||listId===null));
   const indexed=needsHistory&&await t.get(statisticsReady)==='1';
   for(const layer of layers){
    signal?.throwIfAborted();
    // Habit records have no list ownership.
    if(layer==='habit'&&listId!==null)continue;
    const output:CalendarFact[]=[];
    let limited=false;
    const add=(fact:CalendarFact)=>{
     if(output.length>=outputLimit)limited=true;
     else output.push(fact);
    };
    if(layer==='forecast'){
     const series=await queryIndex(t,'view-kind:series:',seriesLimit+1);
     limited=series.length>seriesLimit;
     let checks=0;
     outer:for(const r of series.slice(0,seriesLimit)){
      if(r.kind!=='series')throw Error('invalid series index');
      if(r.archived||r.frequency==='completion'||listId!==null&&r.listId!==listId)continue;
      for(const d of calendarForecastDays(r,from,to,today)){
       if(++checks>occurrenceLimit){limited=true;break outer}
       if(await t.get('view-business:series:'+r.id+':'+d)!==undefined||
          await t.get('confirmed-business:series:'+r.id+':'+d)!==undefined)continue;
       add(calendarMarker('forecast:'+r.id+':'+d,'预测 · '+r.title,d,{task:false,forecast:true,seriesId:r.id}));
       if(limited&&output.length>=outputLimit)break outer;
      }
     }
    }else if(!indexed)limited=true;
    else{
     const kind=layer==='completed'?'task':layer==='habit'?'checkin':'focus';
     const prefix=statisticsPrefix+kind+':'+(layer==='completed'&&listId!==null?listId+':':'');
     const rows=await t.scan(prefix,historyLimit+1);
     limited=rows.length>historyLimit;
     for(const [k,raw] of rows.slice(0,historyLimit)){
      signal?.throwIfAborted();
      if(layer==='completed'){
       const r=readStatisticsTask(k,raw);
       if(r.status!=='completed'||!r.completedAt)continue;
       const d=date(r.completedAt);
       if(inRange(d))add(calendarMarker('history:completed:'+r.id,'完成 · '+r.title,d,{task:false,historyKind:'completed',ownerId:r.id}));
      }else if(layer==='habit'){
       const r=readStatisticsCheckin(k,raw);
       if(!inRange(r.day))continue;
       const h=await owner.habit(r.habitId);
       if(r.amount>=(r.targetAtRecord??h.target))add(calendarMarker('history:habit:'+r.habitId+':'+r.day,'习惯 · '+h.name,r.day,{task:false,historyKind:'habit'}));
      }else{
       const r=readStatisticsFocus(k,raw),d=date(r.startedAt);
       if(!inRange(d))continue;
       const task=r.taskId?await owner.task(r.taskId):undefined;
       if(listId!==null&&task?.listId!==listId)continue;
       const title=task?.title??'未绑定或不可读取任务';
       add(calendarMarker('history:focus:'+r.id,'专注 '+Math.floor(r.seconds/60)+' 分钟 · '+title,d,{task:false,historyKind:'focus'}));
      }
     }
    }
    facts.push(...output);
    if(limited)incomplete.push(layer);
   }
   return {status:'ok' as const,viewVersion,facts,incomplete};
  });
 }

 // Months share one version, not a long-running transaction. A bounded
 // window with a continuation never contributes a partial count.
 async function calendarYear(query:YearQuery,expected:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  const {year,today,zone,listId}=query;
  counter(expected,'cursor');
  if(!Number.isInteger(year)||year<1900||year>9997||!civilDay(today)||!Array.isArray(query.layers))throw Error('invalid year calendar query');
  const layers=[...query.layers];
  if(layers.some(k=>!['task','period','deadline','external',...extraCalendarLayers].includes(k))||new Set(layers).size!==layers.length)throw Error('invalid year calendar query');
  if(listId!==null)uuid(listId,'entity');
  const dateOf=calendarDateProjector(zone);
  const counts:Record<string,number>={},unknownMonths:number[]=[];
  const add=(fact:CalendarFact,prefix=String(year)+'-')=>{
   const date=dateOf(fact);
   if(date.startsWith(prefix))counts[date]=(counts[date]??0)+1;
  };
  if(layers.some(k=>!isExtra(k)))for(let month=1;month<=12;month++){
   signal?.throwIfAborted();
   const prefix=year+'-'+String(month).padStart(2,'0')+'-';
   const page=await boardWindow({mode:'month',day:prefix+'01',timeZone:zone,listId},expected,signal);
   signal?.throwIfAborted();
   if(page.status==='restart')return page;
   if(page.next){unknownMonths.push(month);continue}
   for(const f of calendarFacts(page.tasks,page.events,expected,zone))if(layers.includes(calendarFactLayer(f)))add(f,prefix);
  }
  // Even when no historical layer is enabled, recheck the final version.
  const extra=await calendarSupplement({from:year+'-01-01',to:year+'-12-31',today,zone,listId,layers:layers.filter(isExtra)},expected,signal);
  signal?.throwIfAborted();
  if(extra.status==='restart')return extra;
  for(const f of extra.facts)add(f);
  return {status:'ok' as const,viewVersion:expected,counts,
   unknownMonths:extra.incomplete.length?Array.from({length:12},(_,i)=>i+1):unknownMonths,incomplete:extra.incomplete};
 }
 return {calendarSupplement,calendarYear};
}
