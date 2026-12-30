import {useEffect,useState} from 'react';
import type {EntityId,ListAppearance} from '../../../core/v3/contracts.ts';
import {canonical,validListAppearance} from '../../../core/v3/contracts.ts';
import type {DialogPresentation} from './useRetainedDialog.ts';
import type {CatalogDialog,CatalogInput} from './catalog-edit.ts';
import {SharedAction as Button} from '../../../components/TypedControls.ts';
import {V3Select as SharedSelect,V3Option as Option} from '../../../components/TypedSelect.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readMoveFolders} from './move-catalog.ts';
import {ListIconPicker} from '../../../components/ListIconPicker.jsx';
import {ColorControl} from '../../../components/ColorControl.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';

export function EditCatalog({dialog,app,busy,stale,retryRead,onSave,onClose,open,onExited,onPresented}:DialogPresentation&{dialog:CatalogDialog;app:V3Application;busy:boolean;stale:boolean;retryRead:(()=>void)|undefined;onSave:(input:CatalogInput)=>void;onClose:()=>void}){
 const [name,setName]=useState(dialog.row?.name??''),[folder,setFolder]=useState<EntityId|null>(dialog.row?.kind==='list'?dialog.row.folderId:null);
 const label={list:'清单',folder:'文件夹',tag:'标签',section:'分组'}[dialog.kind];
 const row=dialog.row;
 const baseAppearance=row&&row.kind!=='section'&&row.color!==undefined?{color:row.color,icon:row.kind==='list'?row.icon??'':''}:null;
 const [appearance,setAppearance]=useState<ListAppearance|null>(baseAppearance),[firstTask,setFirstTask]=useState(''),[appearanceOpen,setAppearanceOpen]=useState(dialog.mode==='appearance');
 const editAppearance=dialog.kind!=='section'&&(dialog.mode==='create'||dialog.mode==='appearance');
 const setColor=(color:string)=>setAppearance(v=>({color,icon:v?.icon??''}));
 const setIcon=(icon:string)=>setAppearance(v=>({color:v?.color??'#778396',icon}));
 const dirty=dialog.mode==='appearance'?canonical(appearance)!==canonical(baseAppearance):dialog.mode==='move'?dialog.row?.kind==='list'&&folder!==dialog.row.folderId:name!==(dialog.row?.name??'')||dialog.mode==='create'&&(!!firstTask||canonical(appearance)!==canonical(baseAppearance));
 const [folders,setFolders]=useState<Awaited<ReturnType<typeof readMoveFolders>>|null>(null);
 const [folderError,setFolderError]=useState(''),[attempt,retry]=useState(0);
 const moving=dialog.mode==='move',currentFolder=row?.kind==='list'?row.folderId:null;
 useEffect(()=>{
  if(!moving||!open||stale)return;
  const controller=new AbortController(),{signal}=controller;
  setFolderError('');setFolders(null);
  void readMoveFolders(app,dialog.version,signal).then(rows=>{
   if(signal.aborted)return;
   if(currentFolder&&!rows.some(r=>r.id===currentFolder))throw Error('原文件夹已不可用，请重新打开');
   setFolders(rows);
  }).catch(e=>{
   if(!signal.aborted)setFolderError(e instanceof Error&&e.message==='view-changed'?'工作空间已变化，请关闭后重新打开此编辑。':e instanceof Error?e.message:'文件夹读取失败');
  });
  return ()=>controller.abort();
 },[app,moving,open,stale,dialog.version,currentFolder,attempt]);
 const disabled=busy||stale||!!retryRead||moving&&!folders;
 const chooseFolder=(value:string)=>{
  const target=folders?.find(f=>f.id===value);
  if(!disabled&&(!value||target))setFolder(target?.id??null);
 };
 const close=()=>{if(!busy&&(!dirty||window.confirm('放弃未保存的分类编辑？')))onClose()};
 return <Modal open={open} onClose={close} title={dialog.mode==='appearance'?label+'外观':(dialog.mode==='create'?'新建':dialog.mode==='move'?'移动':'重命名')+label} className="entity-dialog" description={undefined} onCloseAutoFocus={undefined} onExited={onExited} onPresented={onPresented}><form onSubmit={e=>{e.preventDefault();if(name.trim()&&!disabled&&dirty&&(!appearance||validListAppearance(appearance)))onSave({name:name.trim(),folder,appearance:editAppearance?appearance:undefined,firstTask:firstTask.trim()})}}>
  {retryRead?<p role="alert">工作空间读取失败，草稿已保留。<button type="button" className="text-link" disabled={busy} onClick={retryRead}>重新读取</button></p>:stale&&<p role="alert">工作空间已变化，请关闭后重新打开此编辑。</p>}
  {moving&&!folders&&!stale&&!retryRead&&(folderError
   ?<p role="alert">{folderError} <button type="button" className="text-link" disabled={busy} onClick={()=>retry(n=>n+1)}>重新读取文件夹</button></p>
   :<p role="status">正在读取文件夹…</p>)}
  {moving?folders&&<label className="field"><span>文件夹</span>
   <SharedSelect aria-label="所属文件夹" value={folder??''} disabled={disabled} onValueChange={chooseFolder}>
    <Option value="">无</Option>
    {folders.map(f=><Option key={f.id} value={f.id}>{f.name}</Option>)}
   </SharedSelect>
  </label>:dialog.mode==='appearance'?<p className="muted small">{name}</p>:<label className="field"><span>名称</span><input className="dialog-input" aria-label={dialog.kind==='list'&&dialog.mode==='create'?'新清单名称':dialog.kind==='section'&&dialog.mode==='create'?'新分组名称':'分类名称'} autoFocus value={name} maxLength={200} disabled={disabled} onChange={e=>setName(e.target.value)} required/></label>}
  {dialog.kind==='list'&&dialog.mode==='create'&&<label className="field"><span>首个任务（可选）</span><input className="dialog-input" aria-label="清单首个任务（可选）" value={firstTask} maxLength={1000} disabled={disabled} onChange={e=>setFirstTask(e.target.value)}/></label>}
  {editAppearance&&dialog.mode==='create'&&<button type="button" className="text-link" disabled={disabled} aria-expanded={appearanceOpen} onClick={()=>setAppearanceOpen(v=>!v)}>图标与颜色</button>}
  {editAppearance&&appearanceOpen&&<fieldset disabled={disabled} className="v3-appearance-fields">{dialog.kind==='list'&&<div className="entity-list-icon"><span className="muted">清单图标</span><ListIconPicker value={appearance?.icon??''} onChange={setIcon} color={appearance?.color??'#778396'} listId={dialog.row?.id} allowCustom={false}/></div>}<label className="field"><span>颜色</span><ColorControl value={appearance?.color??'#778396'} onChange={setColor}/></label><Button type="button" disabled={!appearance||disabled} onClick={()=>setAppearance(null)}>恢复默认外观</Button><p className="muted small">{dialog.kind==='list'?'支持内置图标和预设 Emoji，暂不支持自定义 Emoji。':'颜色随分类保存。'}</p></fieldset>}
  <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>取消</button><button className="primary" disabled={disabled||!name.trim()||!dirty}>{dialog.kind==='list'&&dialog.mode==='create'?'创建清单':dialog.kind==='section'&&dialog.mode==='create'?'创建分组':'保存分类'}</button></div>
 </form></Modal>;
}
