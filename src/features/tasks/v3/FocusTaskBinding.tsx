import {useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {FocusTaskSelect} from '../../workspaces/LifeSurfaces.jsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import {useFocusTaskPicker} from './useFocusTaskPicker.ts';

type Candidate={id:string;title:string;disabled?:boolean};
const Select=FocusTaskSelect as unknown as ComponentType<{value:string;options:Candidate[];disabled:boolean;onChange:(v:string)=>void;onSearchChange?:(v:string)=>void;footer?:ReactNode}>;

export function useFocusTaskBinding(app:V3Application,version:Cursor,initial:EntityId|null,running:boolean){
 const [id,setId]=useState<EntityId|null>(initial),[explicit,setExplicit]=useState(false);
 useEffect(()=>{if(!explicit&&!running)setId(initial)},[explicit,initial,running]);
 const {current,displayed,search,error,retry,previous,next,valid}=useFocusTaskPicker(app,version,id,!running);
 const selected=current?.selected??null;
 const rows=new Map<string,Candidate>();
 for(const t of displayed?.rows??[])rows.set(t.id,{id:t.id,title:t.title,disabled:!current});
 if(displayed?.selected&&displayed.selected.id===id)rows.set(id,{id,title:displayed.selected.title,disabled:!current});
 if(id&&!rows.has(id))rows.set(id,{id,title:current?'所选任务不可用':'正在读取所选任务…',disabled:true});
 const ready=(explicit||id===initial)&&(!id||!!selected&&selected.id===id);
 const change=(value:string)=>{if(!value){setExplicit(true);setId(null);return}const t=[...(current?.rows??[]),...(selected?[selected]:[])].find(r=>r.id===value);if(t){setExplicit(true);setId(t.id)}};
 const picker=(disabled:boolean)=><><Select value={id??''} options={[...rows.values()]} disabled={disabled} onChange={change} onSearchChange={search} footer={<div className="focus-task-search-footer">
  {error?<small role="alert">{error} {valid&&<button type="button" className="text-link" onClick={retry}>重试</button>}</small>:!current?<small role="status">正在查找任务…</small>:<small>{current.rows.length?'本批 '+current.rows.length+' 项':current.next?'本批暂无匹配':'暂无匹配待办'}{current.next?' · 还有候选':''}</small>}
  {previous&&<button type="button" className="text-link" disabled={!current} onClick={previous}>上一批</button>}
  {next&&<button type="button" className="text-link" onClick={next}>下一批</button>}
 </div>}/>{id&&!ready&&<small role="status" className="muted">{current?'所选任务已完成、删除或不可用，请重新选择或取消绑定。':'正在核对所选任务…'}</small>}</>;
 return {id,ready,picker};
}
