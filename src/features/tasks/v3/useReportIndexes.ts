import {useEffect,useMemo,useState} from 'react';
import type {Cursor} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {watchReportIndexes} from './report-indexes.ts';
import type {ReportIndexes} from './report-indexes.ts';

export function useReportIndexes(app:V3Application,version:Cursor,enabled=true){
 const session=useMemo(()=>({app,version,enabled}),[app,version,enabled]);
 const [snapshot,setSnapshot]=useState<{session:typeof session;indexes:ReportIndexes}|null>(null);
 useEffect(()=>{
  if(!session.app||!session.version||!session.enabled)return;
  return watchReportIndexes(session.app,indexes=>setSnapshot({session,indexes}));
 },[session]);
 return snapshot?.session===session?snapshot.indexes:null;
}
