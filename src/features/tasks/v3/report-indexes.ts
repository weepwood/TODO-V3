import type {V3Application} from '../../../services/v3/web-session.ts';

type IndexSource=Pick<V3Application,'subscribe'|'indexMaintenanceStatus'>;
export type ReportIndexes={
 listOverview:boolean;
 overview:boolean;
 partitions:boolean;
 evidence:boolean;
 plans:boolean;
 summary:string;
 begin:()=>()=>void;
 retry:()=>void;
 error?:string;
};

// Keep the positional application contract here. List aggregates don't
// affect review summaries. Readiness is a hint for retry, never a substitute
// for checking the actual index in the repository's transaction.
function readiness(flags:boolean[]){
 const [listOverview=false,overview=false,partitions=false,evidence=false,plans=false]=flags.slice(7,12);
 return {listOverview,overview,partitions,evidence,plans,summary:[overview,partitions,evidence,plans].join(':')};
}
export function watchReportIndexes(app:IndexSource,publish:(state:ReportIndexes)=>void){
 let closed=false,queued=false,checking=false,again=false;
 let last:string|undefined,readers=0;
 function check(){
  if(closed||queued)return;
  if(checking){again=true;return}
  queued=true;
  queueMicrotask(inspect);
 }
 // Check once after a group of overlapping reads. A readiness transition
 // during a read may have the same workspace version and no later signal.
 function begin(){
  readers++;
  let done=false;
  return ()=>{
   if(done)return;
   done=true;
   if(--readers===0)check();
  };
 }
 async function inspect(){
  queued=false;
  if(closed)return;
  checking=true;
  try{
   const state=readiness(await app.indexMaintenanceStatus());
   const stamp=state.listOverview+':'+state.summary;
   if(!closed&&stamp!==last){
    last=stamp;
    publish({...state,begin,retry:check});
   }
  }catch(e){
   // Preserve the last observed readiness if a background check fails.
   if(!closed&&last===undefined)publish({...readiness([]),begin,retry:check,error:String(e instanceof Error?e.message:e)||'无法获取统计与回顾索引状态'});
  }finally{
   checking=false;
   if(again){again=false;check()}
  }
 }
 const off=app.subscribe(check);
 check();
 return ()=>{closed=true;off()};
}
