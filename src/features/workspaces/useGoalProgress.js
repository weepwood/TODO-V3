import {useEffect,useState} from 'react';
// One read fence per result. Keep the last successful same-query result for
// draft stability, but mark it stale and forbid snapshot / action commits.
export function useVersionedQuery(source,version,request){
 const key=JSON.stringify(request);
 const [state,setState]=useState(null),[attempt,retry]=useState(0);
 useEffect(()=>{
  if(!source||version==null||key==='null')return;
  let active=true;const controller=new AbortController();
  Promise.resolve().then(()=>source(JSON.parse(key),version,controller.signal)).then(rows=>{if(active)setState({key,version,source,rows,error:''})},e=>{if(active)setState(old=>({key,version,source,rows:old?.key===key&&old.source===source?old.rows:null,error:String(e?.message??e)}))});
  return()=>{active=false;controller.abort()};
 },[source,version,key,attempt]);
 const same=state?.key===key&&state.source===source,ready=!!source&&same&&state.version===version&&!!state.rows&&!state.error;
 return {rows:same?state.rows:null,ready,error:same&&state.version===version?state.error:'',retry:()=>retry(n=>n+1)};
}
export function useGoalProgress(source,version,dates){return useVersionedQuery(source,version,dates.length?dates:null)}
