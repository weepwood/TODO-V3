import {useMemo,useState} from 'react';
import {Check,List,Tag} from 'lucide-react';
import type {EntityId,ListRow} from '../../../core/v3/contracts.ts';

type Choice={id:EntityId;name:string};
type Options<T extends Choice>={disabled:boolean;selected:EntityId|null;choose:(row:T)=>void};
type CatalogProps<T extends Choice>=Omit<Options<T>,'selected'>&{rows:T[];label:'清单'|'标签'}&(
 {selected:EntityId|null;all?:()=>void;max?:never}|{selected:EntityId[];max:number;all?:never}
);
const normalize=(s:string)=>s.normalize('NFKC').trim().toLowerCase();

export function PhoneCatalogChoices<T extends Choice>({rows,label,disabled,selected,choose,all,max}:CatalogProps<T>){
 const [text,type]=useState(''),[limit,expand]=useState(50);
 const needle=normalize(text);
 const picked=new Set(Array.isArray(selected)?selected:selected?[selected]:[]);
 const full=max!==undefined&&picked.size>=max;
 const Icon=label==='清单'?List:Tag;
 const matches=useMemo(()=>needle?rows.filter(row=>normalize(row.name).includes(needle)):rows,[rows,needle]);
 return <section className="phone-picker-lists" aria-label={'目标'+label}>
  {(!all||rows.length>10)&&<input type="search" aria-label={'搜索'+label} autoComplete="off" disabled={disabled}
   placeholder={'搜索'+label} maxLength={400} value={text} onChange={e=>{type(e.target.value);expand(50)}}/>}
  <div className="phone-menu">
   {all&&!needle&&<button type="button" disabled={disabled} aria-pressed={!selected} onClick={all}>
    <Icon/><span>全部{label}</span>{!selected&&<Check/>}
   </button>}
   {matches.slice(0,limit).map(row=><button type="button" key={row.id} aria-pressed={picked.has(row.id)}
    disabled={disabled||full&&!picked.has(row.id)} onClick={()=>choose(row)}><Icon/><span>{row.name}</span>{picked.has(row.id)&&<Check/>}</button>)}
  </div>
  {!matches.length&&<p role="status" className="phone-wait">{needle?'没有匹配的'+label:'没有可选的'+label}</p>}
  {matches.length>limit&&<button type="button" className="phone-more" disabled={disabled}
   onClick={()=>expand(n=>n+50)}>加载更多{label}</button>}
 </section>;
}

export function PhoneListChoices({lists,...options}:Options<ListRow>&{lists:ListRow[]}){
 return <PhoneCatalogChoices rows={lists} label="清单" {...options}/>;
}
