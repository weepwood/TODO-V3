import {useEffect,useMemo,useState} from 'react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {ReportIndexes} from './report-indexes.ts';

export type StatisticsSource={app:V3Application;version:Cursor;today:string;zone:string;scope:EntityId|null;indexes:ReportIndexes|null};
type Query=Omit<StatisticsSource,'indexes'>;
type Full=Awaited<ReturnType<V3Application['statisticsWorkspace']>>;
type Overview=NonNullable<Awaited<ReturnType<V3Application['statisticsOverview']>>>;
type Partition=Awaited<ReturnType<V3Application['statisticsPartitions']>>;
type Limited={model:Overview;reason:'budget'|'summary'};

function verify(model:Pick<Full,'viewVersion'|'today'|'zone'|'scopeListId'>,query:Query){
 if(model.viewVersion!==query.version||model.today!==query.today||model.zone!==query.zone||model.scopeListId!==query.scope)throw Error('统计范围不一致，请重新读取');
}
const OVER_BUDGET='统计超过本机安全读取上限';

// A single result belongs to a single request. Keep the last complete
// report mounted for panel/heatmap continuity, but inert until revalidated.
export function useStatisticsRead({app,version,today,zone,scope,indexes}:StatisticsSource,wantsFull:boolean){
 const [attempt,retry]=useState(0);
 const begin=indexes?.begin,ready=scope===null?indexes?.overview:indexes?.listOverview;
 const request=useMemo(()=>({app,version,today,zone,scope,begin,wantsFull,attempt,ready}),[app,version,today,zone,scope,begin,wantsFull,attempt,ready]);
 const [published,setPublished]=useState<{request:typeof request;model:Full}|null>(null);
 const [status,setStatus]=useState<{request:typeof request;limited?:Limited;rebuilding:boolean;error?:string}|null>(null);
 useEffect(()=>{
  if(!request.begin)return;
  const {app,version,today,zone,scope,wantsFull}=request;
  const controller=new AbortController(),{signal}=controller,finish=request.begin();
  let rebuilding=false;
  const run=async()=>{
   const model=await app.statisticsOverview(today,zone,version,signal,scope);
   if(signal.aborted)return;
   if(model){
    verify(model,request);
    // All tasks and recent focus facts count toward the existing budget.
    const budget=model.active+model.days.reduce((n,d)=>n+d.focusCount,0)>=100000;
    if(budget||!wantsFull){
     setStatus({request,rebuilding,limited:{model,reason:budget?'budget':'summary'}});
     return;
    }
   }else{
    rebuilding=true;
    setStatus({request,rebuilding});
   }
   try{
    const full=await app.statisticsWorkspace(today,zone,version,signal,scope);
    if(signal.aborted)return;
    verify(full,request);
    setPublished({request,model:full});
   }catch(e){
    if(signal.aborted)return;
    if(!model||!String(e).includes(OVER_BUDGET))throw e;
    setStatus({request,rebuilding,limited:{model,reason:'budget'}});
   }
  };
  run().catch(e=>{
   if(!signal.aborted)setStatus({request,rebuilding,error:String(e instanceof Error?e.message:e)||'统计读取失败'});
  }).finally(finish);
  return ()=>{controller.abort();finish()};
 },[request]);
 const exact=status?.request===request?status:null;
 const current=published&&published.request.app===app&&published.request.today===today&&published.request.zone===zone?published.model:null;
 return {current,stale:published?.request!==request,limited:exact?.limited,error:exact?.error,rebuilding:!!exact?.rebuilding,retry:()=>retry(n=>n+1)};
}

// Range changes affect partitions only. They must not discard the full
// report or start another expensive full query.
export function useStatisticsPartitions({app,version,today,zone,scope,indexes}:StatisticsSource,range:number){
 const [attempt,retryPartition]=useState(0);
 const begin=indexes?.begin,ready=indexes?.partitions;
 const request=useMemo(()=>({app,version,today,zone,scope,range,begin,attempt,ready}),[app,version,today,zone,scope,range,begin,attempt,ready]);
 const [result,setResult]=useState<{request:typeof request;model:Partition;error?:string}|null>(null);
 useEffect(()=>{
  if(!request.begin)return;
  const {app,version,today,zone,scope,range}=request;
  const controller=new AbortController(),{signal}=controller,finish=request.begin();
  const run=async()=>{
   const model=await app.statisticsPartitions(today,zone,range,version,signal,scope);
   if(signal.aborted)return;
   if(model){
    verify(model,request);
    if(model.range!==range)throw Error('统计分区范围不一致');
   }
   setResult({request,model});
  };
  run().catch(e=>{
   if(!signal.aborted)setResult({request,model:null,error:String(e instanceof Error?e.message:e)||'统计分区读取失败'});
  }).finally(finish);
  return ()=>{controller.abort();finish()};
 },[request]);
 return {partitionCurrent:result?.request===request?result:null,retryPartition:()=>retryPartition(n=>n+1)};
}
