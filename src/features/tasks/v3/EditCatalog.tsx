import {useState} from 'react';
import type {CatalogRow,EntityId,ListAppearance} from '../../../core/v3/contracts.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import type {DialogPresentation} from './useRetainedDialog.ts';
import type {CatalogDialog,CatalogInput} from './catalog-edit.ts';
import {SharedAction as Button} from '../../../components/TypedControls.ts';
import {V3Select as SharedSelect,V3Option as Option} from '../../../components/TypedSelect.ts';
import {ListIconPicker} from '../../../components/ListIconPicker.jsx';
import {ColorControl} from '../../../components/ColorControl.jsx';
import {validListAppearance} from '../../../core/v3/contracts.ts';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';

export function EditCatalog({dialog,folders,busy,stale,onSave,onClose,open,onExited,onPresented}:DialogPresentation&{dialog:CatalogDialog;folders:CatalogRow[];busy:boolean;stale:boolean;onSave:(input:CatalogInput)=>void;onClose:()=>void}){
 const [name,setName]=useState(dialog.row?.name??''),[folder,setFolder]=useState<EntityId|null>(dialog.row?.kind==='list'?dialog.row.folderId:null);
 const label={list:'清单',folder:'文件夹',tag:'标签',section:'分组'}[dialog.kind];
 const row=dialog.row;
 const baseAppearance=row&&row.kind!=='section'&&row.color!==undefined?{color:row.color,icon:row.kind==='list'?row.icon??'':''}:null;
 const [appearance,setAppearance]=useState<ListAppearance|null>(baseAppearance),[firstTask,setFirstTask]=useState(''),[appearanceOpen,setAppearanceOpen]=useState(dialog.mode==='appearance');
 const editAppearance=dialog.kind!=='section'&&(dialog.mode==='create'||dialog.mode==='appearance');
 const setColor=(color:string)=>setAppearance(v=>({color,icon:v?.icon??''}));
 const setIcon=(icon:string)=>setAppearance(v=>({color:v?.color??'#778396',icon}));
 const dirty=dialog.mode==='appearance'?canonical(appearance)!==canonical(baseAppearance):dialog.mode==='move'?dialog.row?.kind==='list'&&folder!==dialog.row.folderId:name!==(dialog.row?.name??'')||dialog.mode==='create'&&(!!firstTask||canonical(appearance)!==canonical(baseAppearance));
 const close=()=>{if(!busy&&(!dirty||window.confirm('放弃未保存的分类编辑？')))onClose()};
 return <Modal open={open} onClose={close} title={dialog.mode==='appearance'?label+'外观':(dialog.mode==='create'?'新建':dialog.mode==='move'?'移动':'重命名')+label} className="entity-dialog" description={undefined} onCloseAutoFocus={undefined} onExited={onExited} onPresented={onPresented}><form onSubmit={e=>{e.preventDefault();if(name.trim()&&!busy&&!stale&&dirty&&(!appearance||validListAppearance(appearance)))onSave({name:name.trim(),folder,appearance:editAppearance?appearance:undefined,firstTask:firstTask.trim()})}}>
  {stale&&<p role="alert">工作空间已变化，请关闭后重新打开此编辑。</p>}
  {dialog.mode==='move'?<label className="field"><span>文件夹</span><SharedSelect aria-label="所属文件夹" value={folder??''} disabled={busy||stale} onValueChange={v=>setFolder(v?folders.find(f=>f.id===v)?.id??null:null)}><Option value="">无</Option>{folder&&!folders.some(f=>f.id===folder)&&<Option value={folder}>当前文件夹</Option>}{folders.map(f=><Option key={f.id} value={f.id}>{f.name}</Option>)}</SharedSelect></label>:dialog.mode==='appearance'?<p className="muted small">{name}</p>:<label className="field"><span>名称</span><input className="dialog-input" aria-label={dialog.kind==='list'&&dialog.mode==='create'?'新清单名称':dialog.kind==='section'&&dialog.mode==='create'?'新分组名称':'分类名称'} autoFocus value={name} maxLength={200} disabled={busy||stale} onChange={e=>setName(e.target.value)} required/></label>}
  {dialog.kind==='list'&&dialog.mode==='create'&&<label className="field"><span>首个任务（可选）</span><input className="dialog-input" aria-label="清单首个任务（可选）" value={firstTask} maxLength={1000} disabled={busy||stale} onChange={e=>setFirstTask(e.target.value)}/></label>}
  {editAppearance&&dialog.mode==='create'&&<button type="button" className="text-link" aria-expanded={appearanceOpen} onClick={()=>setAppearanceOpen(v=>!v)}>图标与颜色</button>}
  {editAppearance&&appearanceOpen&&<fieldset disabled={busy||stale} className="v3-appearance-fields">{dialog.kind==='list'&&<div className="entity-list-icon"><span className="muted">清单图标</span><ListIconPicker value={appearance?.icon??''} onChange={setIcon} color={appearance?.color??'#778396'} listId={dialog.row?.id} allowCustom={false}/></div>}<label className="field"><span>颜色</span><ColorControl value={appearance?.color??'#778396'} onChange={setColor}/></label><Button type="button" disabled={!appearance||busy||stale} onClick={()=>setAppearance(null)}>恢复默认外观</Button><p className="muted small">{dialog.kind==='list'?'颜色与内置图标随清单同步。自定义 Emoji 暂不支持。':'颜色随分类同步。'}</p></fieldset>}
  <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>取消</button><button className="primary" disabled={busy||stale||!name.trim()||!dirty}>{dialog.kind==='list'&&dialog.mode==='create'?'创建清单':dialog.kind==='section'&&dialog.mode==='create'?'创建分组':'保存分类'}</button></div>
 </form></Modal>;
}
