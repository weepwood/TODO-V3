import {useState} from 'react';
import type {RestoreCandidate,RestoreField,RestoreSelection} from '../../core/v3/content-archive.ts';
import {RESTORE_FIELDS} from '../../core/v3/content-archive.ts';
const labels:Record<RestoreField,string>={title:'标题',notes:'备注',priority:'优先级'};
export function ArchiveRestoreFields({candidates,excluded,disabled,selected,onSelection,onRestore}:{candidates:RestoreCandidate[];excluded:number;disabled:boolean;selected:RestoreSelection[];onSelection:(v:RestoreSelection[])=>void;onRestore:()=>void}){
 const [page,setPage]=useState(0),[confirm,setConfirm]=useState(false);
 const pages=Math.max(1,Math.ceil(candidates.length/10)),index=Math.min(page,pages-1),chosen=new Map(selected.map(r=>[r.id,r.fields]));
 const toggle=(id:RestoreCandidate['id'],field:RestoreField,checked:boolean)=>{
  setConfirm(false);const fields=new Set(chosen.get(id)??[]);if(checked)fields.add(field);else fields.delete(field);
  const next=selected.filter(r=>r.id!==id);if(fields.size)next.push({id,fields:RESTORE_FIELDS.filter(k=>fields.has(k))});onSelection(next);
 };
 return <section className="archive-restore" aria-label="选择性恢复任务属性">
 <h3>选择性恢复任务属性</h3><p className="muted small">仅同工作空间的现有普通待办任务：标题、备注、优先级。不会恢复已删除任务、重复实例、计划、积分、附件或任何其他属性。先保存或放弃正在编辑的任务草稿。</p>
 <p>可恢复 {candidates.length} 个任务 · 不支持或已不可用 {excluded} 个 · 已选 {selected.length}/50 个任务</p>
 {candidates.slice(index*10,index*10+10).map(row=><details key={row.id} className="archive-restore-task"><summary>{row.title} · {chosen.get(row.id)?.length??0}/{row.fields.length} 项</summary>{row.fields.map(field=><div className="archive-restore-field" key={field}><label><input type="checkbox" aria-label={'恢复'+labels[field]+' '+row.title} checked={chosen.get(row.id)?.includes(field)??false} disabled={disabled||(!chosen.has(row.id)&&selected.length>=50)} onChange={e=>toggle(row.id,field,e.target.checked)}/>{labels[field]}</label><div className="archive-values"><div><small>当前</small><pre>{String(row.before[field])||'（空）'}</pre></div><div><small>归档</small><pre>{String(row.after[field])||'（空）'}</pre></div></div></div>)}</details>)}
 {pages>1&&<div className="button-grid"><button type="button" className="secondary" disabled={index===0} onClick={()=>setPage(index-1)}>上一页</button><small>{index+1}/{pages}</small><button type="button" className="secondary" disabled={index+1===pages} onClick={()=>setPage(index+1)}>下一页</button></div>}
 {selected.length>0&&<><details><summary>已选恢复项目（含其他页）</summary>{selected.map(r=><p key={r.id}>{candidates.find(c=>c.id===r.id)?.title??r.id}：{r.fields.map(f=>labels[f]).join('、')}</p>)}</details><label><input type="checkbox" aria-label="确认仅覆盖所选属性" checked={confirm} disabled={disabled} onChange={e=>setConfirm(e.target.checked)}/> 确认用归档内容覆盖所选属性，并作为新操作同步。此操作暂无专用撤销。</label></>}
 <div className="button-grid"><button type="button" className="secondary" disabled={disabled||!selected.length} onClick={()=>{onSelection([]);setConfirm(false)}}>清除选择</button><button type="button" className="primary danger" disabled={disabled||!selected.length||!confirm} onClick={()=>{setConfirm(false);onRestore()}}>恢复所选属性</button></div>
 </section>;
}
