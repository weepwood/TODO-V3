import {useEffect,useState} from 'react';
import type {Cursor} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

type Reader<T>=(app:V3Application,version:Cursor,signal:AbortSignal)=>Promise<T>;
type Result<T>={read:Reader<T>;version:Cursor;attempt:number;data?:T;issue?:string};

// Never publish a partial catalog or show choices from another snapshot.
export function usePhoneCatalog<T>(app:V3Application,version:Cursor,read:Reader<T>,label:string,refresh:()=>void){
 const [attempt,retry]=useState(0);
 const [result,setResult]=useState<Result<T>>();
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller;
  void read(app,version,signal).then(data=>{
   if(!signal.aborted)setResult({read,version,attempt,data});
  }).catch(error=>{
   if(signal.aborted)return;
   const changed=error instanceof Error&&error.message==='view-changed';
   const issue=changed?label+'已变化，请重新读取。':'读取'+label+'失败，请重试。';
   setResult({read,version,attempt,issue});
  });
  return ()=>controller.abort();
 },[app,read,version,attempt,label]);
 const current=result?.read===read&&result.version===version&&result.attempt===attempt?result:null;
 return {data:current?.data,issue:current?.issue,loading:!current,reload:()=>{refresh();retry(n=>n+1)}};
}
