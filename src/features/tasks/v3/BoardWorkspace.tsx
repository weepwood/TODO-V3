import {useMemo,useState} from 'react';
import type {ComponentType} from 'react';
import {usePlanningCheck,type planningCheckProps} from './usePlanningCheck.ts';
import {localDay} from './workspace-metadata.ts';
import {BoardView} from '../../../components/BoardView.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {boardGesture,boardCommand,boardLanes} from '../../../core/v3/board.ts';
import type {BoardGroup,BoardScope,BoardGesture} from '../../../core/v3/board.ts';
import type {TaskRow,ListRow,EntityId,Cursor,CatalogRow} from '../../../core/v3/contracts.ts';
import {matrixCanMove,matrixCapture,matrixMove} from '../../../core/v3/matrix.ts';
import type {MatrixRule,MatrixGesture} from '../../../core/v3/matrix.ts';
import {dayProjector} from '../../../core/v3/planning.ts';
import {rowPresentation} from './row-presentation.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {Run} from './TaskOrganization.tsx';
import type {V3Application} from '../../../services/v3/web-session.ts';

// A bounded, read-only board presentation model. No legacy workspace snapshot,
// no legacy writer, no conversion of timestamps for domain commands.
function display(row:TaskRow,today:string,zone:string,day?:ReturnType<typeof dayProjector>){
 const {task,source}=rowPresentation(row,today,Date.now(),zone);
 return {...task,
  date:day?day(row.start)??'':source.startExact??'',deadline:day?day(row.deadline):source.deadlineExact??null,
  dateLabel:source.completedLabel??source.startLabel,dateExact:source.completedExact??source.startExact,
  deadlineLabel:source.deadlineLabel,deadlineExact:source.deadlineExact,
  late:row.status==='pending'&&source.startLate,deadlineLate:row.status==='pending'&&source.deadlineOverdue};
}
type Card=ReturnType<typeof display>;
type Gesture=BoardGesture|MatrixGesture;

type Source={
 partial:boolean;riskSupported:false;empty?:(id:EntityId|null)=>React.ReactNode;
 lanes:(group:BoardGroup,listId:EntityId|null,showCompleted:boolean)=>Array<{id:string;name:string;color?:string;stage?:'todo'|'doing';rows:Card[]}>|undefined;
 capture:(id:EntityId,group:BoardGroup,listId:EntityId|null,showCompleted:boolean,rule:MatrixRule)=>Gesture|null;
 move:(id:EntityId,target:string,group:BoardGroup,listId:EntityId|null,showCompleted:boolean,expected:Gesture|undefined,rule:MatrixRule)=>void;
 canMove?:(id:EntityId)=>boolean;
 check:(id:EntityId,readOnly:boolean)=>ReturnType<typeof planningCheckProps>;
 canComplete:(id:EntityId)=>boolean;hasProgress:(id:EntityId)=>boolean;
};
const OriginalBoard=BoardView as ComponentType<{data:{tasks:Card[];lists:ListRow[];tags:CatalogRow[]};source:Source;quiet?:boolean;scopeListId:EntityId|null;scopeRows:Card[];scopeShowCompleted:boolean;onScopeShowCompleted:(v:boolean)=>void;blocked:boolean;compactLayout:boolean;preferencesStorage:UiPreferences;showCustomStatuses:boolean;showTaskPeriods:boolean;showCustomFields:boolean;showProgress:boolean;select:(id:EntityId)=>void;mode:'board'|'matrix';today:string}>;
export function BoardWorkspace({app,renderEmpty,rows,owners,tags,lists,listId,version,busy,partial,run,onOpen,preferences,mode='board',today='',zone='UTC'}:{app:V3Application;renderEmpty:Source['empty'];rows:TaskRow[];owners:ListRow[];tags:CatalogRow[];lists:ListRow[];listId:EntityId|null;version:Cursor;busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;preferences:UiPreferences;mode?:'board'|'matrix';today?:string;zone?:string}){
 const [showCompleted,setShowCompleted]=useState(true),compact=useCompactLayout();
 const allLists=useMemo(()=>Array.from(new Map([...lists,...owners].map(l=>[l.id,l])).values()),[lists,owners]);
 const ownerMap=useMemo(()=>new Map(owners.map(l=>[l.id,l])),[owners]),rowMap=useMemo(()=>new Map(rows.map(r=>[r.id,r])),[rows]);
 const currentDay=localDay(),check=usePlanningCheck(app,version,busy,run);
 const cards=useMemo(()=>{const day=mode==='matrix'?dayProjector(zone):undefined;return rows.map(r=>display(r,currentDay,zone,day))},[rows,mode,zone,currentDay]),cardMap=useMemo(()=>new Map(cards.map(r=>[r.id,r])),[cards]);
 const scope=(group:BoardGroup,listId:EntityId|null,showCompleted:boolean):BoardScope=>({group,listId,showCompleted});
 function capture(id:EntityId,group:BoardGroup,listId:EntityId|null,showCompleted:boolean,rule:MatrixRule){
  const row=rowMap.get(id),list=row&&ownerMap.get(row.listId);
  if(mode==='matrix')return row?matrixCapture(row,version,today,zone,listId,rule):null;
  return row&&list?boardGesture(row,list,scope(group,listId,showCompleted),version):null;
 }
 const source:Source={partial,riskSupported:false,
  empty:mode==='board'&&!partial?renderEmpty:undefined,
  lanes:(group,listId,showCompleted)=>mode==='matrix'?undefined:boardLanes(rows,allLists,tags,scope(group,listId,showCompleted)).map(l=>({...l,rows:l.rows.map(r=>cardMap.get(r.id)!)})),
  capture,
  move:(id,target,group,listId,showCompleted,expected,rule)=>{
   if(busy)return;
   const snapshot=expected??capture(id,group,listId,showCompleted,rule);if(!snapshot||snapshot.row.id!==id)return;
   void run(async()=>{
    const row=rowMap.get(id),list=row&&ownerMap.get(row.listId);if(!row||!list)throw Error('看板已变化，请重新移动');
    const command=mode==='matrix'&&'rule' in snapshot?matrixMove(snapshot,row,version,today,zone,listId,rule,target):mode==='board'&&'list' in snapshot?boardCommand(snapshot,row,list,scope(group,listId,showCompleted),version,target,allLists):null;
    if(command)await app.executeFromView(command,version);
   });
  },
  canMove:mode==='matrix'?id=>{const row=rowMap.get(id);return !!row&&matrixCanMove(row)&&zone===Intl.DateTimeFormat().resolvedOptions().timeZone}:undefined,
  check:(id,readOnly)=>{
   const row=rowMap.get(id)!;
   return check(row,readOnly||!ownerMap.has(row.listId));
  },
  canComplete:id=>{const row=rowMap.get(id);return !!row&&row.occurrence?.mode!=='completion'},
  hasProgress:id=>{const row=rowMap.get(id);return !!row&&(row.manualProgress!==undefined||row.status==='completed')},
 };
 return <OriginalBoard quiet data={{tasks:cards,lists:allLists,tags}} source={source} scopeListId={listId} scopeRows={cards} scopeShowCompleted={showCompleted} onScopeShowCompleted={setShowCompleted} blocked={busy} compactLayout={compact} preferencesStorage={preferences} showCustomStatuses showCustomFields={false} showTaskPeriods={false} showProgress select={onOpen} mode={mode} today={today}/>;
}
