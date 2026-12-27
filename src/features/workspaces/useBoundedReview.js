import {useEffect,useMemo,useState} from 'react';
import {watchReviewIndexes} from './review-index.ts';

export function useReviewIndexes(app,version,enabled){
 const session=useMemo(()=>({app,version,enabled}),[app,version,enabled]);
 const [snapshot,setSnapshot]=useState(null);
 useEffect(()=>{
  if(!app||!version||!enabled)return;
  return watchReviewIndexes(app,indexes=>setSnapshot({session,indexes}));
 },[session]);
 return snapshot?.session===session?snapshot.indexes:null;
}

// Each section owns its cursor, retries and cancellation. A shared status
// change invalidates only sections which depend on the changed index.
export function useBoundedReview({source,version,period,previous,today,indexes},kind=null,cursor=null,enabled=true){
 const {app,zone}=source;
 const [attempt,retry]=useState(0),[state,setState]=useState(null);
 const readiness=kind===null?indexes?.summary:kind==='completed'||kind==='focus'?indexes?.evidence:indexes?.plans;
 const key=JSON.stringify([version,zone,period,previous,today,kind,cursor,attempt,readiness]);
 const begin=enabled&&!indexes?.error?indexes?.begin:undefined;
 const request=useMemo(()=>({app,key,begin}),[app,key,begin]);
 useEffect(()=>{
  if(!begin)return;
  const controller=new AbortController(),finish=begin();
  const run=async()=>{
   const model=kind?await app.reviewReportPage(period,today,zone,version,kind,50,cursor,controller.signal):await app.reviewReportSummary(period,previous,today,zone,version,controller.signal);
   if(controller.signal.aborted)return;
   if(model.viewVersion!==version||model.zone!==zone||model.today!==today||JSON.stringify(model.period)!==JSON.stringify(period)||(kind?model.kind!==kind:JSON.stringify(model.previous)!==JSON.stringify(previous)))throw Error('回顾数据范围不一致');
   setState({request,model});
  };
  run().catch(e=>{if(!controller.signal.aborted)setState({request,error:String(e?.message??e)||'回顾读取失败'})}).finally(finish);
  return()=>{controller.abort();finish()};
 },[request]);
 if(enabled&&indexes?.error)return {result:{error:indexes.error},retry:indexes.retry};
 return {result:begin&&state?.request===request?state:null,retry:()=>retry(n=>n+1)};
}

export function useReviewPage(query,kind,enabled=true){
 const [cursor,setCursor]=useState(null),[page,setPage]=useState(1),[selection,setSelection]=useState(null);
 const stale=!!cursor&&cursor.version!==query.version;
 const {result,retry}=useBoundedReview(query,kind,cursor,enabled&&!stale);
 const expired=stale||/cursor|view-changed/.test(result?.error||'');
 // The first page has no cursor to expire. Bind the selection to the exact
 // read so a newer command for the same task cannot inherit an old check.
 const chosen=selection&&selection.request===result?.request?selection.ids:[];
 const choose=(id,checked)=>setSelection(old=>{
  if(!result?.request)return null;
  const ids=old?.request===result.request?old.ids:[];
  if(checked&&ids.length>=20)return old;
  return {request:result.request,ids:checked?[...new Set([...ids,id])]:ids.filter(x=>x!==id)};
 });
 const reset=()=>{setCursor(null);setPage(1);setSelection(null);retry()};
 const advance=next=>{setSelection(null);setCursor(next);setPage(n=>n+1)};
 return {kind,page,chosen,choose,result,expired,reset,advance,settled:!enabled||expired||!!result};
}
