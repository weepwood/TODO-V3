import {useEffect,useMemo,useState} from 'react';
import {SharedFeedbackField as Feedback} from '../../../components/TypedControls.ts';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import {canonical,habitCanRecord,habitRecordTarget,habitStatus,HABIT_JOURNAL_LIMIT} from '../../../core/v3/contracts.ts';
import type {CheckinRow,HabitRow,Revision} from '../../../core/v3/contracts.ts';
import {integerFeedback,formInteger} from '../../../core/v3/form-validation.ts';
import {HabitDayButton} from '../../workspaces/LifeSurfaces.jsx';
import {BusinessForm as Form,type Execute} from './BusinessForm.tsx';
import {checkinCommand,habitEntryBounds,habitEntryIndex,habitJournalFull,habitLabels,HABIT_AMOUNT_MAX} from './habit-entry-ui.ts';
import {useRetainedDialog} from './useRetainedDialog.ts';
import {localDay} from './workspace-metadata.ts';

type Props={
 row:HabitRow;checkin:CheckinRow|undefined;day:string;disabled:boolean;execute:Execute;
 onDirty:(id:string,dirty:boolean)=>void;quiet?:boolean;
};
type LogDraft={revision:Revision;identity:string;value:string;entry:Revision};
type QuantityDraft={identity:string;initial:string;amount:string;delta:string};

export function HabitActions(props:Props){
 const {row,checkin,day,disabled,execute,quiet}=props;
 const canRecord=habitCanRecord(row,day),checked=checkin?.amount===1;
 return <>
  <small className="v3-habit-record-context">{quiet
   ? day+(checkin&&checkin.targetAtRecord===undefined?' · 旧目标估算':'')
   : day+' · '+habitLabels[habitStatus(row,day)]+' · '+(checkin?.amount??0)+' / '+habitRecordTarget(row,day,checkin)+' '+row.unit+
    (checkin?.targetAtRecord!==undefined?'（首次记录目标）':checkin?'（旧记录估算）':'')}</small>
  {!canRecord&&<small>当前习惯或所选日期不在进行中；禁止新增及增量，已有记录仍可明确修正。</small>}
  {row.mode==='binary'
   ? <HabitDayButton label={(checked?'取消打卡 ':'打卡 ')+row.name} checked={checked}
      today={day===localDay()} date={day} disabled={disabled||!canRecord&&!checkin}
      onClick={()=>execute(()=>checkinCommand(row,checkin,day,checked?0:1))}/>
   : <QuantityActions {...props} canRecord={canRecord}/>}
 </>;
}

function QuantityActions({row,checkin,day,disabled,execute,onDirty,quiet,canRecord}:Props&{canRecord:boolean}){
 // Clean inputs always display the current row. Only an edit captures its
 // original value and identity, including same-revision journal replacements.
 const value=String(checkin?.amount??0);
 const identity=useMemo(()=>canonical([day,row.id,row.revision,checkin??null]),[day,row.id,row.revision,checkin]);
 const [draft,setDraft]=useState<QuantityDraft|null>(null);
 const [logDraft,setLogDraft]=useState<LogDraft|null>(null);
 const logPresence=useRetainedDialog(logDraft),shownLog=logPresence.value;
 const amount=draft?.amount??value,delta=draft?.delta??'';
 const dirty=!!draft||!!logDraft,stale=!!draft&&draft.identity!==identity||!!logDraft&&logDraft.identity!==identity;
 useEffect(()=>{onDirty(row.id,dirty);return()=>onDirty(row.id,false)},[row.id,dirty,onDirty]);
 const change=(amount:string,delta:string)=>{
  const initial=draft?.initial??value;
  setDraft(amount===initial&&delta===''?null:{identity:draft?.identity??identity,initial,amount,delta});
 };
 const discard=()=>{setDraft(null);setLogDraft(null)};
 const full=habitJournalFull(checkin),capacity=HABIT_AMOUNT_MAX-(checkin?.amount??0);
 const amountError=integerFeedback(amount,0,HABIT_AMOUNT_MAX);
 const deltaError=delta===''?'':capacity<1?'当日数量已达上限':integerFeedback(delta,1,capacity);
 const logBounds=useMemo(()=>shownLog&&checkin?habitEntryBounds(checkin,shownLog.entry):null,[checkin,shownLog?.entry]);
 const logError=shownLog&&logBounds?integerFeedback(shownLog.value,Math.max(1,logBounds.min),logBounds.max):'';
 const canChange=!disabled&&!stale&&!full;
 const correctable=canChange&&(canRecord||!!checkin),incrementable=canChange&&canRecord&&capacity>0;
 const correct=()=>execute(()=>checkinCommand(row,checkin,day,formInteger(amount,0,HABIT_AMOUNT_MAX)),()=>{
  // A separately typed increment still belongs to the old journal.
  setDraft(previous=>previous!==draft?previous:previous&&delta?{...previous,initial:amount}:null);
 });
 const increment=()=>execute(()=>{
  const n=formInteger(delta,1,HABIT_AMOUNT_MAX);
  return checkin?{type:'habit.increment',id:checkin.id,baseRevision:checkin.revision,delta:n}:checkinCommand(row,checkin,day,n);
 },()=>setDraft(previous=>previous===draft?null:previous));
 const correction=<Form className="v3-habit-quantity-form" label={'保存数量 '+row.name}
  disabled={!correctable||!!amountError||amount===value} submit={correct}>
  <Feedback layout="stable" label="当日总量" error={amountError}>
   <input aria-label={'数量 '+row.name} type="number" min={0} max={HABIT_AMOUNT_MAX} step={1} disabled={!correctable}
    value={amount} onChange={e=>change(e.target.value,delta)}/>
  </Feedback>
 </Form>;
 return <>
  <Form className="v3-habit-quantity-form" label={'增加数量 '+row.name}
   disabled={!incrementable||amount!==value||delta===''||!!deltaError} submit={increment}>
   <Feedback layout="stable" label="增加数量" error={deltaError}>
    <input aria-label={'增加数量 '+row.name} type="number" min={1} max={Math.max(1,capacity)} step={1}
     disabled={!incrementable} value={delta} onChange={e=>change(amount,e.target.value)}/>
   </Feedback>
  </Form>
  {/* A committed increment can add rows while the pointer is held down. */}
  {quiet?<details className="v3-habit-correction">
   <summary>更正当日总量{draft&&amount!==draft.initial?' · 有草稿':''}</summary>{correction}
  </details>:correction}
  {stale&&<div role="status">打卡记录已变化。<button type="button" className="secondary" disabled={disabled} onClick={()=>{
   if(window.confirm('放弃数量草稿并载入当前记录？'))discard();
  }}>载入数量 {row.name}</button></div>}
  {dirty&&!stale&&<button type="button" className="secondary compact" onClick={discard}>放弃数量草稿</button>}
  {full&&<p role="status">当日流水已达 {HABIT_JOURNAL_LIMIT} 项上限，无法继续修改或增加数量。</p>}
  {checkin&&<JournalDetails row={row} checkin={checkin} disabled={disabled||dirty} execute={execute}
   edit={(entry,n)=>setLogDraft({revision:checkin.revision,identity,entry,value:String(n)})}/>}
  {shownLog&&checkin&&<SharedDialog key={logPresence.session} open={logPresence.open}
   onExited={logPresence.onExited} onPresented={logPresence.onPresented} layout="structured"
   title={row.name+' · 修改单笔记录'} onClose={()=>setLogDraft(null)}>
   <p>更正会保留原始流水并原子更新当日总量。</p>
   {shownLog.identity!==identity&&<p role="alert">记录已变化，请取消后重新打开。</p>}
   <Feedback layout="stable" label="新数量" error={logError}>
    <input aria-label="单笔新数量" type="number" min={Math.max(1,logBounds?.min??1)} max={logBounds?.max??HABIT_AMOUNT_MAX}
     step={1} disabled={!logPresence.open||disabled||shownLog.identity!==identity||!logBounds}
     value={shownLog.value} onChange={e=>setLogDraft({...shownLog,value:e.target.value})}/>
   </Feedback>
   <div className="dialog-actions">
    <button type="button" className="secondary" onClick={()=>setLogDraft(null)}>取消</button>
    <button type="button" className="primary"
     disabled={!logPresence.open||disabled||shownLog.identity!==identity||!logBounds||!!logError||Number(shownLog.value)===logBounds.previous}
     onClick={()=>{
      if(!logDraft)return;
      execute(()=>({type:'habit.logAdjust',id:checkin.id,baseRevision:logDraft.revision,
       entryRevision:logDraft.entry,amount:Number(logDraft.value)}),()=>setLogDraft(null));
     }}>保存单笔</button>
   </div>
  </SharedDialog>}
 </>;
}

type JournalProps={row:HabitRow;checkin:CheckinRow;disabled:boolean;execute:Execute;edit:(entry:Revision,n:number)=>void};
function JournalDetails(props:JournalProps){
 const [open,setOpen]=useState(false);
 return <details onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>当日逐笔记录 · {props.checkin.journal?.entries.length??0} 项</summary>
  {open&&<JournalEntries {...props}/>}
 </details>;
}

function JournalEntries({row,checkin,disabled,execute,edit}:JournalProps){
 const index=useMemo(()=>habitEntryIndex(checkin),[checkin]);
 return <>
  <p className="muted small">旧汇总基线不拆成虚构记录；手动单笔可修改或删除，专注来源与总量修正保留历史。每个日期最多 {HABIT_JOURNAL_LIMIT} 次变更，达到上限后拒绝新增。</p>
  <div className="record-row"><span>不可追溯旧汇总基线</span><strong>{checkin.journal?.base??checkin.amount} {row.unit}</strong></div>
  {checkin.journal&&[...checkin.journal.entries].reverse().map(e=>{
   const item=e.kind==='manual'?index(e.revision):null;
   const bounds=item?.bounds,available=!disabled&&!!bounds;
   return <div key={e.revision} className="record-row"><span>
    <strong>{e.kind==='manual'?'手动记录':e.kind==='focus'?'专注贡献':e.kind==='adjust'?'单笔更正':'总量修正'}</strong>
    <small>版本 {e.revision} · {e.delta>0?'+':''}{e.delta} {row.unit}{e.kind==='adjust'?' · 原记录 '+e.source:e.kind==='focus'?' · 专注 '+e.source:''}</small>
    {item&&<small>当前单笔数量：{item.amount} {row.unit}{item.amount===0?'（已删除）':''}</small>}
    {bounds&&bounds.min>0&&<small>当前总量限制：此笔至少保留 {bounds.min} {row.unit}。</small>}
   </span>{e.kind==='manual'&&<>
    <button type="button" className="text-link" disabled={!available}
     onClick={()=>{if(bounds)edit(e.revision,bounds.previous)}}>修改单笔</button>
    <button type="button" className="text-link" disabled={!available||!bounds||bounds.min>0}
     title={bounds&&bounds.min>0?'删除会导致当日总量为负，请先更正总量':undefined} onClick={()=>{
      if(window.confirm('删除此笔记录？将保留更正历史并更新每日总量。')){
       execute(()=>({type:'habit.logAdjust',id:checkin.id,baseRevision:checkin.revision,entryRevision:e.revision,amount:0}));
      }
     }}>删除单笔</button>
   </>}</div>;
  })}
 </>;
}
