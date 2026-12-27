import type {V3Application} from '../../services/v3/web-session.ts';

type IndexSource=Pick<V3Application,'subscribe'|'indexMaintenanceStatus'>;
type ReviewIndexes={
 summary:string;
 evidence:boolean;
 plans:boolean;
 begin:()=>()=>void;
 retry:()=>void;
 error?:string;
};

// Summaries depend on aggregates, partitions, evidence and review plans.
// Completed and focus pages need evidence. Other pages need review plans.
// The repository still checks the actual indexes inside its read transaction.
export function watchReviewIndexes(app:IndexSource,publish:(state:ReviewIndexes)=>void){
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
   const flags=await app.indexMaintenanceStatus();
   const summary=flags.slice(8,12).join(':');
   if(!closed&&summary!==last){
    last=summary;
    publish({summary,evidence:flags[10],plans:flags[11],begin,retry:check});
   }
  }catch(e){
   // Preserve the last observed readiness if a background check fails.
   if(!closed&&last===undefined)publish({summary:'',evidence:false,plans:false,begin,retry:check,error:String(e instanceof Error?e.message:e)||'无法获取回顾索引状态'});
  }finally{
   checking=false;
   if(again){again=false;check()}
  }
 }
 const off=app.subscribe(check);
 check();
 return ()=>{closed=true;off()};
}
