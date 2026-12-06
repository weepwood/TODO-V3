import {useMemo,useState} from 'react';
import type {ComponentType} from 'react';
import {BoardView} from '../../../components/BoardView.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {boardGesture,boardCommand,boardLanes} from '../../../core/v3/board.ts';
import type {BoardGroup,BoardScope,BoardGesture} from '../../../core/v3/board.ts';
import type {TaskRow,ListRow,EntityId,Cursor,CatalogRow} from '../../../core/v3/contracts.ts';
import {temporalLabel} from './task-intents.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {Run} from './TaskOrganization.tsx';
import type {V3Application} from '../../../services/v3/web-session.ts';

// A bounded, read-only board presentation model. No legacy workspace snapshot,
// no legacy writer, no conversion of timestamps for domain commands.
function display(row:TaskRow){
 return {id:row.id,title:row.title,listId:row.listId,status:row.status,deletedAt:row.deletedAt,completedAt:row.completedAt,
  priority:row.priority,stage:row.stage??'todo',customStage:row.customStage,tags:row.tagIds,
  date:row.start?temporalLabel(row.start):'',deadline:row.deadline?temporalLabel(row.deadline):null,
  duration:row.durationMinutes,points:row.points,manualProgress:row.manualProgress};
}
type Card=ReturnType<typeof display>;
type Source={
 partial:boolean;riskSupported:false;
 lanes:(group:BoardGroup,listId:EntityId|null,showCompleted:boolean)=>Array<{id:string;name:string;color?:string;stage?:'todo'|'doing';rows:Card[]}>;
 capture:(id:EntityId,group:BoardGroup,listId:EntityId|null,showCompleted:boolean)=>BoardGesture|null;
 move:(id:EntityId,target:string,group:BoardGroup,listId:EntityId|null,showCompleted:boolean,expected?:BoardGesture)=>void;
 canComplete:(id:EntityId)=>boolean;hasProgress:(id:EntityId)=>boolean;
};
const OriginalBoard=BoardView as ComponentType<{data:{tasks:Card[];lists:ListRow[];tags:CatalogRow[]};source:Source;scopeListId:EntityId|null;scopeRows:Card[];scopeShowCompleted:boolean;onScopeShowCompleted:(v:boolean)=>void;blocked:boolean;compactLayout:boolean;preferencesStorage:UiPreferences;showCustomStatuses:boolean;showTaskPeriods:boolean;showCustomFields:boolean;showProgress:boolean;select:(id:EntityId)=>void;mode:'board';today:string}>;
export function BoardWorkspace({app,rows,owners,tags,lists,listId,version,busy,partial,run,onOpen,preferences}:{app:V3Application;rows:TaskRow[];owners:ListRow[];tags:CatalogRow[];lists:ListRow[];listId:EntityId|null;version:Cursor;busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;preferences:UiPreferences}){
 const [showCompleted,setShowCompleted]=useState(true),compact=useCompactLayout();
 const allLists=useMemo(()=>Array.from(new Map([...lists,...owners].map(l=>[l.id,l])).values()),[lists,owners]);
 const ownerMap=useMemo(()=>new Map(owners.map(l=>[l.id,l])),[owners]),rowMap=useMemo(()=>new Map(rows.map(r=>[r.id,r])),[rows]);
 const cards=useMemo(()=>rows.map(display),[rows]),cardMap=useMemo(()=>new Map(cards.map(r=>[r.id,r])),[cards]);
 const scope=(group:BoardGroup,listId:EntityId|null,showCompleted:boolean):BoardScope=>({group,listId,showCompleted});
 function capture(id:EntityId,group:BoardGroup,listId:EntityId|null,showCompleted:boolean){
  const row=rowMap.get(id),list=row&&ownerMap.get(row.listId);
  return row&&list?boardGesture(row,list,scope(group,listId,showCompleted),version):null;
 }
 const source:Source={partial,riskSupported:false,
  lanes:(group,listId,showCompleted)=>boardLanes(rows,allLists,tags,scope(group,listId,showCompleted)).map(l=>({...l,rows:l.rows.map(r=>cardMap.get(r.id)!)})),
  capture,
  move:(id,target,group,listId,showCompleted,expected)=>{
   if(busy)return;
   const snapshot=expected??capture(id,group,listId,showCompleted);if(!snapshot||snapshot.row.id!==id)return;
   void run(async()=>{
    const row=rowMap.get(id),list=row&&ownerMap.get(row.listId);if(!row||!list)throw Error('看板已变化，请重新移动');
    const command=boardCommand(snapshot,row,list,scope(group,listId,showCompleted),version,target,allLists);
    if(command)await app.executeFromView(command,version);
   });
  },
  canComplete:id=>{const row=rowMap.get(id);return !!row&&row.occurrence?.mode!=='completion'},
  hasProgress:id=>{const row=rowMap.get(id);return !!row&&(row.manualProgress!==undefined||row.status==='completed')},
 };
 return <OriginalBoard data={{tasks:cards,lists:allLists,tags}} source={source} scopeListId={listId} scopeRows={cards} scopeShowCompleted={showCompleted} onScopeShowCompleted={setShowCompleted} blocked={busy} compactLayout={compact} preferencesStorage={preferences} showCustomStatuses showCustomFields={false} showTaskPeriods={false} showProgress select={onOpen} mode="board" today=""/>;
}
