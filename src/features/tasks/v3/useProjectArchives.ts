import {useEffect,useMemo,useState} from 'react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

// A closed panel, a new workspace version or another selection invalidates
// the read immediately. Retrying one read leaves its sibling untouched.
function useArchiveRead<T>(read:(()=>Promise<T>)|null){
 const [attempt,retry]=useState(0);
 const [result,setResult]=useState<{read:()=>Promise<T>;data:T|null;error:string}|null>(null);
 useEffect(()=>{
  if(!read)return;
  let active=true;
  read().then(data=>{
   if(active)setResult({read,data,error:''});
  },error=>{
   if(active)setResult({read,data:null,error:String(error?.message??error)||'归档读取失败'});
  });
  return ()=>{active=false};
 },[read,attempt]);
 const current=result?.read===read?result:null;
 return {data:current?.data??null,error:current?.error??'',retry:()=>{setResult(null);retry(n=>n+1)}};
}

export function useProjectArchives(app:V3Application,version:Cursor,open:boolean,selected:EntityId|null){
 const catalog=useArchiveRead(useMemo(()=>open?async()=>{
  const data=await app.projectArchiveCatalog(version);
  if(data.viewVersion!==version)throw Error('归档目录版本已变化');
  return data;
 }:null,[app,version,open]));

 // A successful capture advances the view. Wait for the matching directory
 // before requesting the snapshot, even if its ID is already known.
 const entry=catalog.data?.rows.find(row=>row.id===selected);
 const detail=useArchiveRead(useMemo(()=>entry?async()=>{
  const value=await app.readProjectArchive(entry.id,version);
  if(value.id!==entry.id||value.kind!==entry.kind||value.listId!==entry.listId)throw Error('项目归档与目录不一致');
  return value;
 }:null,[app,version,entry]));
 return {catalog,detail,entry};
}
