import {useMemo,useState} from 'react';
import {Check,List} from 'lucide-react';
import type {EntityId,ListRow} from '../../../core/v3/contracts.ts';

type Props={lists:ListRow[];disabled:boolean;selected:EntityId;choose:(list:ListRow)=>void};
const normalize=(s:string)=>s.normalize('NFKC').trim().toLowerCase();

export function PhoneListChoices({lists,disabled,selected,choose}:Props){
 const [text,type]=useState(''),[limit,expand]=useState(50);
 const needle=normalize(text);
 const rows=useMemo(()=>needle?lists.filter(row=>normalize(row.name).includes(needle)):lists,[lists,needle]);
 return <section className="phone-picker-lists" aria-label="目标清单">
  <input type="search" aria-label="搜索清单" autoComplete="off" disabled={disabled}
   placeholder="搜索清单" maxLength={400} value={text} onChange={e=>{type(e.target.value);expand(50)}}/>
  <div className="phone-menu">
   {rows.slice(0,limit).map(row=><button type="button" key={row.id} aria-pressed={selected===row.id}
    disabled={disabled} onClick={()=>choose(row)}><List/><span>{row.name}</span>{selected===row.id&&<Check/>}</button>)}
  </div>
  {!rows.length&&<p role="status" className="phone-wait">{needle?'没有匹配的清单':'没有可选的清单'}</p>}
  {rows.length>limit&&<button type="button" className="phone-more" disabled={disabled}
   onClick={()=>expand(n=>n+50)}>加载更多清单</button>}
 </section>;
}
