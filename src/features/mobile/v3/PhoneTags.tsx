import {useMemo,useState} from 'react';
import {maxTaskTags,sameTags,tagSelection,toggleTag,type TagChanges} from '../../tasks/v3/tag-selection.ts';
import {readTaskTags} from '../../tasks/v3/move-catalog.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {PhoneCatalogChoices} from './PhoneListChoices.tsx';
import {usePhoneOrganization,type OrganizationProps} from './usePhoneOrganization.ts';
import './phone-tags.css';

export default function PhoneTags(props:OrganizationProps){
 const {guard,back}=props;
 const {source,issue,busy,reload,save}=usePhoneOrganization(props,readTaskTags,'修改标签');
 const [changes,edit]=useState<TagChanges>({add:[],remove:[]});
 const [only,showSelected]=useState(false);
 const catalog=source?.catalog;
 const available=useMemo(()=>new Set(catalog?.map(tag=>tag.id)),[catalog]);
 const plan=source?tagSelection(source.task,changes,available):null;
 const locked=busy||!!issue;
 guard.current.dirty=plan?.changed??!!(changes.add.length||changes.remove.length);
 return <PhoneDialog title="编辑标签" back={back}>
  <section className="phone-detail phone-move phone-tags">
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy}>取消</button>
    <h2 data-initial-focus tabIndex={-1}>编辑标签</h2>
    <button type="button" disabled={locked||!plan?.command}
     onClick={()=>{if(plan)void save(plan.command,row=>sameTags(row.tagIds,plan.ids))}}>{busy?'保存中':'保存'}</button>
   </header>
   {issue&&<div role="alert" className="phone-write-error">{issue}<button disabled={busy} onClick={reload}>重新读取</button></div>}
   <div className="phone-editor">
    {!source&&!issue&&<p role="status" className="phone-wait">正在读取可用标签…</p>}
    {source&&plan&&<>
     <h3 className="phone-move-title">{source.task.title}</h3>
     <div className="phone-tags-summary">
      <span role="status">已选 {plan.ids.length} 个标签</span>
      <button type="button" aria-pressed={only} disabled={locked||!only&&!plan.ids.length}
       onClick={()=>showSelected(value=>!value)}>只看已选</button>
     </div>
     {plan.ids.length>=maxTaskTags&&<p className="phone-meta">每项任务最多 {maxTaskTags} 个标签，请先移除不需要的标签。</p>}
     {plan.missing.length>0&&<div role="alert">有标签已不可用，请核对后重新选择。
      <button type="button" disabled={locked} onClick={()=>edit({add:[],remove:[]})}>重置选择</button>
     </div>}
     <PhoneCatalogChoices key={String(only)} label="标签"
      rows={only?source.catalog.filter(row=>plan.ids.includes(row.id)):source.catalog}
      selected={plan.ids} max={maxTaskTags} disabled={locked}
      choose={row=>edit(prev=>toggleTag(source.task.tagIds,prev,row.id))}/>
    </>}
   </div>
  </section>
 </PhoneDialog>;
}
