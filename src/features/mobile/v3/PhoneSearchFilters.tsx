import {useState} from 'react';
import type {CatalogRow,Cursor,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readSearchCatalog} from '../../tasks/v3/move-catalog.ts';
import {PhoneCatalogChoices} from './PhoneListChoices.tsx';
import {PhoneDialog} from './PhoneDialog.tsx';
import {usePhoneCatalog} from './usePhoneCatalog.ts';

export type Filters={list?:ListRow;tag?:CatalogRow&{kind:'tag'}};
type Props={
 app:V3Application;version:Cursor;initial:Filters;blocked:boolean;failure:string;refresh:()=>void;
 back:()=>void;apply:(value:Filters)=>void;
};

export function PhoneSearchFilters({app,version,initial,blocked,failure,refresh,back,apply}:Props){
 const [field,show]=useState<'list'|'tag'>(initial.tag&&!initial.list?'tag':'list');
 const [listId,pickList]=useState(initial.list?.id);
 const [tagId,pickTag]=useState(initial.tag?.id);
 const {data,issue,reload,loading}=usePhoneCatalog(app,version,readSearchCatalog,'筛选条件',refresh);
 const list=data?.lists.find(row=>row.id===listId);
 const tag=data?.tags.find(row=>row.id===tagId);
 const missing=listId&&!list?'清单':tagId&&!tag?'标签':null;
 const disabled=blocked||!data;
 return <PhoneDialog title="筛选任务" back={back}>
  <section className="phone-detail phone-filters">
   <header className="phone-bar">
    <button type="button" onClick={back}>取消</button>
    <h2 data-initial-focus tabIndex={-1}>筛选任务</h2>
    <button type="button" disabled={disabled||!!missing} onClick={()=>apply({list,tag})}>应用</button>
   </header>
   <div className="phone-filter-switch" role="group" aria-label="选择筛选项">
    <button type="button" aria-label="清单" aria-description={list?.name??"不限"} aria-pressed={field==='list'} onClick={()=>show('list')}>
     清单<span>{list?.name??(listId?data?'请核对':initial.list?.name??'读取中':'不限')}</span>
    </button>
    <button type="button" aria-label="标签" aria-description={tag?.name??"不限"} aria-pressed={field==='tag'} onClick={()=>show('tag')}>
     标签<span>{tag?.name??(tagId?data?'请核对':initial.tag?.name??'读取中':'不限')}</span>
    </button>
   </div>
   <div className="phone-editor" key={field}>
    {loading&&<p className="phone-wait" role="status">正在读取筛选条件…</p>}
    {(issue||failure)&&<div role="alert">{issue||failure}<button type="button" onClick={reload}>重新读取</button></div>}
    {data&&missing&&<p role="alert">已选{missing}不可用，请重新选择。</p>}
    {data&&(field==='list'?
     <PhoneCatalogChoices rows={data.lists} label="清单" selected={listId??null} disabled={disabled}
      all={()=>pickList(undefined)} choose={row=>pickList(row.id)}/>:
     <PhoneCatalogChoices rows={data.tags} label="标签" selected={tagId??null} disabled={disabled}
      all={()=>pickTag(undefined)} choose={row=>pickTag(row.id)}/>)}
   </div>
  </section>
 </PhoneDialog>;
}
