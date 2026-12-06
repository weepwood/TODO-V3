import {useState} from 'react';
import type {ComponentType} from 'react';
import {SmartSelect,SelectOption} from '../../components/SmartSelect.jsx';
import type {EntityId} from '../../core/v3/contracts.ts';
import type {archiveImportCandidates} from '../../core/v3/content-archive.ts';
const Select=SmartSelect as unknown as ComponentType<Record<string,unknown>>,Option=SelectOption as unknown as ComponentType<Record<string,unknown>>;
type Preview=Awaited<ReturnType<typeof archiveImportCandidates>>;
export function ArchiveImportTasks({preview,disabled,onImport}:{preview:Preview;disabled:boolean;onImport:(ids:EntityId[],list:EntityId)=>void}){
 const [page,setPage]=useState(0),[selected,setSelected]=useState<EntityId[]>([]),[target,setTarget]=useState<EntityId|null>(null),[query,setQuery]=useState(''),[listQuery,setListQuery]=useState(''),[confirm,setConfirm]=useState(false);
 const candidates=preview.candidates.filter(r=>(r.title+' '+r.sourceList).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 const pages=Math.max(1,Math.ceil(candidates.length/10)),index=Math.min(page,pages-1);
 const matching=preview.lists.filter(l=>l.name.toLocaleLowerCase().includes(listQuery.trim().toLocaleLowerCase()));
 const visible=matching.slice(0,100),current=preview.lists.find(l=>l.id===target);
 const lists=current&&!visible.some(l=>l.id===current.id)?[current,...visible]:visible;
 const selectedSet=new Set(selected);
 return <section className="archive-restore" aria-label="导入为新任务">
 <h3>导入为新任务</h3><p className="muted small">仅复制普通待办任务的标题、备注、优先级到指定清单，生成新身份。不会复制原日期、进度、积分、父子关系、标签、重复规则、检查项或附件。已存在的同空间来源任务及已占用的导入身份会跳过；已删除的导入身份也不可再次复用。</p>
 <p>可导入 {preview.candidates.length} 个 · 已存在或身份占用 {preview.reserved} 个 · 不支持 {preview.excluded} 个 · 已选 {selected.length}/50</p>
 {preview.candidates.length>0&&<>
 <label>搜索目标清单<input aria-label="搜索导入目标清单" value={listQuery} disabled={disabled} onChange={e=>setListQuery(e.target.value)}/></label>
 <Select aria-label="导入目标清单" value={target??''} disabled={disabled} onValueChange={(v:string)=>{setTarget(v as EntityId);setConfirm(false)}}><Option value="" disabled>请选择目标清单</Option>{lists.map(l=><Option key={l.id} value={l.id}>{l.name} · {l.id.slice(-8)}</Option>)}</Select>
 {matching.length>100&&<small>仅显示前100个匹配清单，请搜索缩小范围。</small>}
 <label>筛选来源任务<input aria-label="筛选归档任务" value={query} disabled={disabled} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
 {candidates.slice(index*10,index*10+10).map(r=><div className="archive-restore-task" key={r.sourceId}><label><input type="checkbox" aria-label={'导入任务 '+r.title} checked={selectedSet.has(r.sourceId)} disabled={disabled||(!selectedSet.has(r.sourceId)&&selected.length>=50)} onChange={e=>{setConfirm(false);setSelected(prev=>e.target.checked?[...prev,r.sourceId]:prev.filter(id=>id!==r.sourceId))}}/>{r.title}</label><small>来源：{r.sourceList} · 优先级 {r.priority}</small><details><summary>查看备注</summary><div className="archive-values"><pre>{r.notes||'（空）'}</pre></div></details></div>)}
 {pages>1&&<div className="button-grid"><button className="secondary" type="button" disabled={index===0} onClick={()=>setPage(index-1)}>上一页</button><small>{index+1}/{pages}</small><button className="secondary" type="button" disabled={index+1===pages} onClick={()=>setPage(index+1)}>下一页</button></div>}
 {selected.length>0&&<><details><summary>已选任务（含其他页）</summary>{selected.map(id=><p key={id}>{preview.candidates.find(r=>r.sourceId===id)?.title??id}</p>)}</details><label><input type="checkbox" aria-label="确认创建所选新任务" disabled={disabled||!target} checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> 确认复制到 {current?.name??'所选目标清单'}，作为新操作同步，不恢复其他属性。</label></>}
 <div className="button-grid"><button type="button" className="secondary" disabled={disabled||!selected.length} onClick={()=>{setSelected([]);setConfirm(false)}}>清除导入选择</button><button type="button" className="primary" disabled={disabled||!selected.length||!target||!confirm} onClick={()=>{if(target){setConfirm(false);onImport(selected,target)}}}>导入所选任务</button></div>
 </>}
 </section>;
}
