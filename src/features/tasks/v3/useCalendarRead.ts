import {useEffect,useState} from 'react';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Cursor} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

type Query=Parameters<V3Application['calendarSupplement']>[0]|Parameters<V3Application['calendarYear']>[0];
type Supplement=Extract<Awaited<ReturnType<V3Application['calendarSupplement']>>,{status:'ok'}>;
type Annual=Extract<Awaited<ReturnType<V3Application['calendarYear']>>,{status:'ok'}>;
type Result<T>={app:V3Application;key:string;data:T};

// Keep at most the last month/week supplement and the last year. Only a
// complete result can be reused across view switches. An incomplete one
// may become available as indexes catch up at the same workspace version.
export function useCalendarRead(app:V3Application,version:Cursor,query:Query,busy:boolean){
 const view='year' in query?'annual':'supplement';
 const [attempts,setAttempts]=useState({annual:0,supplement:0});
 const [supplement,setSupplement]=useState<Result<Supplement>|null>(null);
 const [annual,setAnnual]=useState<Result<Annual>|null>(null);
 const [failure,setFailure]=useState<Result<string>|null>(null);
 const key=canonical([version,query,attempts[view]]),year=view==='annual';
 const enabled=year||query.layers.length>0;
 const currentExtra=!year&&enabled&&supplement?.app===app&&supplement.key===key?supplement.data:null;
 const currentYear=year&&annual?.app===app&&annual.key===key?annual.data:null;
 const error=failure?.app===app&&failure.key===key?failure.data:null;
 const complete=currentYear?currentYear.incomplete.length===0&&currentYear.unknownMonths.length===0:
  currentExtra!==null&&currentExtra.incomplete.length===0;
 useEffect(()=>{
  if(busy||!enabled||complete)return;
  const controller=new AbortController(),{signal}=controller;
  setFailure(null);
  const load=async()=>{
   if('year' in query){
    const data=await app.calendarYear(query,version,signal);
    if(signal.aborted)return;
    if(data.status!=='ok'||data.viewVersion!==version)throw Error('日历数据版本已变化，请重新读取');
    setAnnual({app,key,data});
   }else{
    const data=await app.calendarSupplement(query,version,signal);
    if(signal.aborted)return;
    if(data.status!=='ok'||data.viewVersion!==version)throw Error('日历数据版本已变化，请重新读取');
    setSupplement({app,key,data});
   }
  };
  load().catch(reason=>{
   if(!signal.aborted)setFailure({app,key,data:reason instanceof Error?reason.message:String(reason)});
  });
  return()=>controller.abort();
 },[app,key,busy,enabled,complete]);
 return {currentExtra,currentYear,error,retry:()=>setAttempts(v=>({...v,[view]:v[view]+1}))};
}
