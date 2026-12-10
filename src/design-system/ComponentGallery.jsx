import {GlisseContext,useGlisse} from './glisse-runtime.jsx';
import React,{useState,useEffect,useRef} from 'react';
import {SearchField,Segmented,DraftNumberField,CheckInput,RadioInput,Switch,PriorityValue,StatusValue,ListValue,GroupValue} from './Controls.jsx';
import {DatePicker} from '../components/DatePicker.jsx';
import {TimeControl} from '../components/TimeControl.jsx';
import {DateTimeControl} from '../components/DateTimeControl.jsx';
import {ColorControl} from '../components/ColorControl.jsx';
import {SmartSelect,SelectOption} from '../components/SmartSelect.jsx';
import {ActionButton,Field,NumberField,Menu,Empty,Modal} from '../ui.jsx';
import {FieldMessage,numberError} from './FieldFeedback.jsx';
import {Plus,RefreshCw,LoaderCircle,Check,Search,Inbox,CalendarDays,ChevronDown,Layers} from 'lucide-react';
import {SidebarRow} from '../components/SidebarRow.jsx';
import {TaskCompletionButton,TaskRowTitle} from '../features/tasks/TaskRowParts.jsx';
import {Disclosure} from './Disclosure.jsx';
import {InfoTip} from './InfoTip.jsx';
import {ContextMenu} from '../ui.jsx';
import {WorkspaceToolbar} from '../layouts/WorkspaceFrame.tsx';
export const gallerySections=[['sizes','尺寸预览'],['tokens','主题与语义令牌'],['actions','基础操作'],['states','状态检查'],['properties','任务属性'],['selection','搜索与选择'],['forms','表单反馈'],['overlays','日期、时间与弹层'],['workspace','任务与导航'],['composition','组合控件'],['feedback','反馈与空状态']];
const sectionIds=new Map(gallerySections.map(([id,title])=>[title,id]));
function GallerySection({title,caption,children}){return <section id={sectionIds.get(title)}><header><h3>{title}</h3><p className="muted small">{caption}</p></header>{children}</section>}
function Sample({name,children}){return <div className="gallery-sample"><span className="gallery-caption">{name}</span>{children}</div>}
function WorkspaceSamples(){
 const [selected,setSelected]=useState('today'),[done,setDone]=useState(false),[expanded,setExpanded]=useState(true),[mode,setMode]=useState('list'),[message,setMessage]=useState('');
 return <GallerySection title="任务与导航" caption="真实工作台共享组件，使用独立演示状态。">
  <div className="gallery-grid">
   <Sample name="侧栏导航 · SidebarRow"><div className="gallery-nav-preview"><SidebarRow viewKey="gallery-today" label="今天" icon={CalendarDays} count={3} active={selected==='today'} onClick={()=>setSelected('today')}/><SidebarRow viewKey="gallery-inbox" label="收集箱" icon={Inbox} count={8} active={selected==='inbox'} onClick={()=>setSelected('inbox')}/><SidebarRow viewKey="gallery-all" label="所有任务" icon={Layers} active={selected==='all'} onClick={()=>setSelected('all')}/></div></Sample>
   <Sample name="任务完成按钮 · TaskCompletionButton"><div className="gallery-row">{[0,1,2,3].map(priority=><TaskCompletionButton key={priority} priority={priority} status="pending" taskTitle={'优先级 '+priority} onClick={()=>setMessage('已点击优先级 '+priority)}/>)}<TaskCompletionButton priority={2} status="completed" taskTitle="已完成示例" disabled/><TaskCompletionButton priority={0} status="skipped" taskTitle="已跳过示例" disabled/></div><div className="gallery-row"><TaskCompletionButton priority={3} status={done?'completed':'pending'} taskTitle="整理组件设计" onClick={()=>setDone(v=>!v)}/><TaskRowTitle title="整理组件设计"/></div></Sample>
  </div>
  <Sample name="连续分段动效 · Segmented"><Segmented continuous className="segment-track" label="演示连续分段" value={mode} onValueChange={setMode} options={[{value:'list',label:'列表'},{value:'board',label:'看板'},{value:'matrix',label:'四象限'}]}/></Sample>
  <Sample name="折叠面板 · Disclosure"><ActionButton aria-expanded={expanded} aria-controls="gallery-disclosure" icon={ChevronDown} onClick={()=>setExpanded(v=>!v)}>展开 / 收起</ActionButton><Disclosure id="gallery-disclosure" open={expanded}><p className="muted small">折叠时保留内容状态，并遵循减少动态效果的系统设置。</p></Disclosure></Sample>
  <div className="gallery-row"><span>悬浮说明 <InfoTip label="演示说明">这是公共提示组件。</InfoTip></span><ContextMenu items={[{label:'示例操作',run:()=>setMessage('右键菜单已执行')}]}><ActionButton>右键查看菜单</ActionButton></ContextMenu></div>
  <FieldMessage success={message}/>
 </GallerySection>
}
function TokenReadout({density,font}){
 const ref=useRef(null),[values,setValues]=useState([]);
 const tokens=[['--control-height','控件高度'],['--radius-control','控件圆角'],['--control-font','控件字号'],['--control-padding-x','水平内边距'],['--switch-width','开关宽度'],['--popup-radius','弹层圆角'],['--motion-fast','快速反馈'],['--motion-selection','选中动效']];
 useEffect(()=>{
  const read=()=>{if(!ref.current)return;const style=getComputedStyle(ref.current);setValues(tokens.map(([key,label])=>[key,label,style.getPropertyValue(key).trim()]))};
  read();const observer=new MutationObserver(read);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-visual-profile','data-density','data-font','data-material','data-theme']});return()=>observer.disconnect();
 },[density,font]);
 return <div ref={ref} className="gallery-token-readout">{values.map(([key,label,value])=><div key={key}><span>{label}</span><strong>{value}</strong><code>{key}</code></div>)}</div>
}
function StateSamples(){
 const [text,setText]=useState(''),[enabled,setEnabled]=useState(false);
 return <GallerySection title="状态检查" caption="真实组件状态。移动鼠标、按 Tab 或点击控件可检查悬停、键盘焦点与选中状态。">
  <div className="gallery-grid">
   <Sample name="默认 / Hover / Focus"><ActionButton variant="primary">可交互按钮</ActionButton><ActionButton disabled>不可用按钮</ActionButton></Sample>
   <Sample name="搜索 / 禁用 / 错误"><SearchField aria-label="状态搜索" value={text} onValueChange={setText} placeholder="搜索任务…"/><SearchField aria-label="禁用搜索" disabled value="不可编辑" onValueChange={()=>{}}/><SearchField aria-label="错误搜索" aria-invalid="true" value="输入有误" onValueChange={()=>{}}/></Sample>
   <Sample name="开关 / 选中 / 禁用"><div className="gallery-row"><Switch aria-label="状态开关" checked={enabled} onCheckedChange={setEnabled}/><Switch aria-label="已开启示例" checked onCheckedChange={()=>{}} disabled/><Switch aria-label="已关闭示例" checked={false} onCheckedChange={()=>{}} disabled/></div></Sample>
  </div>
 </GallerySection>
}
function CompositionSamples(){
 const [hidden,setHidden]=useState(false),[detail,setDetail]=useState(false),[open,setOpen]=useState(false),[name,setName]=useState('示例任务'),[priority,setPriority]=useState('normal'),[message,setMessage]=useState('');
 return <GallerySection title="组合控件" caption="复用真实工作台工具栏、菜单和结构化弹窗；所有演示数据均为临时状态。">
  <Sample name="工作台工具栏 · WorkspaceToolbar"><div className="v3-shell gallery-toolbar-preview"><WorkspaceToolbar compact={false} sidebarHidden={hidden} toggleSidebar={()=>setHidden(v=>!v)} toggleMobileNav={()=>{}} title="今天" module="calendar" quickAdd={()=>setOpen(true)} history={{canUndo:false,canRedo:false,undo:()=>{},redo:()=>{}}} detailVisible={detail} toggleDetail={()=>setDetail(v=>!v)} openSearch={()=>setMessage('已触发搜索')}/></div></Sample>
  <Sample name="图标菜单、分隔线与子菜单"><Menu trigger={<ActionButton>组合操作菜单</ActionButton>} items={[{label:'编辑任务',icon:Plus,run:()=>setOpen(true)},{label:'移动至',icon:Inbox,items:[{label:'收集箱',run:()=>setMessage('已选择收集箱')}]},{separator:true},{label:'当前选项',checked:true,run:()=>setMessage('当前选项已选择')},{label:'不可用操作',disabled:true},{label:'删除示例',danger:true,run:()=>setMessage('仅模拟删除')}]}/></Sample>
  <Sample name="结构化弹窗 · Modal"><ActionButton onClick={()=>setOpen(true)}>打开组合弹窗</ActionButton></Sample>
  <Modal open={open} onClose={()=>setOpen(false)} title="组合控件示例" description="统一标题、表单间距与页脚边界。" layout="structured">
   <Field label="任务名称" help="仅在展厅保存"><input aria-label="组合任务名称" value={name} onChange={e=>setName(e.target.value)}/></Field>
   <Field label="优先级"><SmartSelect aria-label="组合任务优先级" value={priority} onValueChange={setPriority}><SelectOption value="normal">普通</SelectOption><SelectOption value="high">高优先级</SelectOption></SmartSelect></Field>
   <div className="dialog-actions"><ActionButton onClick={()=>setOpen(false)}>取消</ActionButton><ActionButton variant="primary" onClick={()=>{setOpen(false);setMessage('组合示例已保存')}}>保存示例</ActionButton></div>
  </Modal>
  <FieldMessage success={message}/>
 </GallerySection>
}
function GalleryContent(){
 const [value,setValue]=useState(''),[segment,setSegment]=useState('a'),[number,setNumber]=useState(30),[draft,setDraft]=useState(''),[check,setCheck]=useState(false),[enabled,setEnabled]=useState(false),[radio,setRadio]=useState('a'),[date,setDate]=useState(''),[time,setTime]=useState('09:00'),[reminder,setReminder]=useState(''),[color,setColor]=useState('#5276d6'),[dialog,setDialog]=useState(false),[notice,setNotice]=useState(''),[multi,setMulti]=useState(['a']),[name,setName]=useState(''),[touched,setTouched]=useState(false);
 const opts=[{value:'a',label:'选项一'},{value:'b',label:'选项二'},{value:'c',label:'禁用',disabled:true}];
 return <>
 <GallerySection title="主题与语义令牌" caption="跟随当前外观主题，真实 CSS 变量，不改变工作空间主题。"><div className="gallery-swatches">{[['--bg','背景'],['--panel','表面'],['--active','选中'],['--accent','强调'],['--danger','错误'],['--success','成功'],['--warning','警告'],['--text','正文'],['--muted','次要文字'],['--line','分隔线']].map(([v,n])=><div key={v}><i style={{background:'var('+v+')'}}/><small>{n}</small><code>{v}</code></div>)}</div></GallerySection>
 <GallerySection title="基础操作" caption="可交互按钮、禁用状态、复选、单选和开关。"><div className="gallery-row"><ActionButton variant="primary" icon={Plus} onClick={()=>setNotice('主要操作已执行')}>主要操作</ActionButton><ActionButton onClick={()=>setNotice('次要操作已执行')}>次要操作</ActionButton><ActionButton variant="ghost" onClick={()=>setNotice('轻量操作已执行')}>轻量操作</ActionButton><ActionButton variant="outline-action" onClick={()=>setNotice('描边操作已执行')}>描边操作</ActionButton><ActionButton disabled>禁用</ActionButton><ActionButton disabled icon={LoaderCircle}>加载中</ActionButton></div><div className="gallery-grid"><Sample name="复选框"><div className="gallery-row"><label><CheckInput checked={check} onChange={e=>setCheck(e.target.checked)}/>复选</label><label><CheckInput checked disabled readOnly/>禁用</label></div></Sample><Sample name="单选框"><div className="gallery-row"><label><RadioInput name="gallery-radio" checked={radio==='a'} onChange={()=>setRadio('a')}/>A</label><label><RadioInput name="gallery-radio" checked={radio==='b'} onChange={()=>setRadio('b')}/>B</label><label><RadioInput name="gallery-radio" disabled/>禁用</label></div></Sample><Sample name="开关"><div className="gallery-row"><Switch aria-label="演示开关" checked={enabled} onCheckedChange={setEnabled}/><Switch aria-label="禁用开关" checked disabled onCheckedChange={()=>{}}/></div></Sample></div><FieldMessage success={notice}/></GallerySection>
 <StateSamples/>
 <GallerySection title="任务属性" caption="优先级、清单、分组与任务状态统一图标。"><div className="gallery-row">{[0,1,2,3].map(v=><PriorityValue key={v} value={v}/>)}</div><div className="gallery-row">{['todo','doing','completed','skipped','trash'].map(v=><StatusValue key={v} status={v}/>)}</div><div className="gallery-row"><ListValue list={{id:'inbox',name:'收集箱'}}/><ListValue list={{id:'work',name:'工作',color:'#5276d6'}}/><GroupValue group={{name:'示例分组'}}/><GroupValue/></div></GallerySection>
 <GallerySection title="搜索与选择" caption="输入、清空、单选、多选、禁用选项和下拉键盘操作。"><SearchField aria-label="演示搜索" value={value} onValueChange={setValue} placeholder="输入内容并清除"/><Sample name="单选"><Segmented className="segmented workspace-segment" label="演示分段" value={segment} onValueChange={setSegment} options={opts}/></Sample><Sample name="多选"><Segmented className="segmented workspace-segment" label="演示多选" value={multi} multiple onValueChange={setMulti} options={opts}/></Sample><Field label="下拉选择" help="可通过方向键选择"><SmartSelect aria-label="演示下拉" value={segment} onValueChange={setSegment}><SelectOption value="a">选项一</SelectOption><SelectOption value="b">选项二</SelectOption><SelectOption value="c" disabled>禁用选项</SelectOption></SmartSelect></Field></GallerySection>
 <GallerySection title="表单反馈" caption="帮助、必填、无效输入、合法值与边界反馈；保留表单草稿。"><Field label="即时数值"><NumberField label="演示即时数值" value={number} onCommit={setNumber} min={0} max={180} unit="分钟"/></Field><Field layout="stable" label="表单草稿" help="请输入 0 至 180 的整数" error={draft!==''?numberError(draft,0,180):undefined} success={draft!==''&&!numberError(draft,0,180)?'数值有效':undefined}><DraftNumberField label="演示数值草稿" value={draft} onValueChange={setDraft} min={0} max={180}/></Field><Field layout="stable" label="名称" required help="离开输入框后验证" error={touched&&!name.trim()?'名称不能为空':undefined} success={name.trim()?'名称有效':undefined}><input aria-label="演示必填名称" value={name} onBlur={()=>setTouched(true)} onChange={e=>setName(e.target.value)}/></Field><Field label="固定错误" announce={false} error="请输入 0 至 180 之间的整数"><DraftNumberField label="错误数值示例" value="181" onValueChange={()=>{}} min={0} max={180} disabled/></Field></GallerySection>
 <GallerySection title="日期、时间与弹层" caption="直接使用实际日期选择器、提醒编辑器、颜色控件、菜单与弹窗。"><Field label="日期" help="可直接输入日期或使用日历选择"><DatePicker label="演示日期" value={date} onChange={setDate}/></Field><Field label="时间" help="格式：HH:mm"><TimeControl label="演示时间" value={time} onChange={setTime}/></Field><Field label="提醒" help="应用后才提交提醒"><DateTimeControl label="演示提醒" value={reminder} onChange={setReminder}/></Field><Field label="颜色" help="预设色或六位十六进制"><ColorControl label="演示颜色" value={color} onChange={setColor}/></Field><div className="gallery-row"><Menu trigger={<ActionButton>示例菜单</ActionButton>} items={[{label:'示例操作',run:()=>setNotice('菜单操作已执行')},{label:'不可用操作',disabled:true}]}/><ActionButton onClick={()=>setDialog(true)}>打开示例弹窗</ActionButton></div><Modal open={dialog} title="组件示例弹窗" description="此操作不修改工作空间。" onClose={()=>setDialog(false)}><div className="dialog-actions"><ActionButton onClick={()=>setDialog(false)}>取消</ActionButton><ActionButton variant="primary" icon={Check} onClick={()=>{setNotice('示例弹窗已确认');setDialog(false)}}>确认</ActionButton></div></Modal></GallerySection>
 <WorkspaceSamples/>
 <CompositionSamples/>
 <GallerySection title="反馈与空状态" caption="非破坏性演示；不请求网络、不创建真实任务。"><FieldMessage help="帮助说明：输入正确格式后可继续。"/><FieldMessage announce={false} error="错误反馈：请检查输入。"/><FieldMessage success="操作已完成。"/><Empty Icon={Inbox} title="没有匹配结果" hint="尝试调整筛选条件。"/></GallerySection>
 </>
}
export function ComponentGallery(){
 const runtime=useGlisse();
 const [generation,setGeneration]=useState(0),[density,setDensity]=useState('inherit'),[font,setFont]=useState('inherit');
 const choices=(values)=>[{value:'inherit',label:'跟随应用'},...values.map(([value,label])=>({value,label}))];
 return <div className="component-gallery" data-preview-density={density} data-preview-font={font}>
  <div className="gallery-heading"><div><h3>公共组件展厅</h3><p className="muted small">独立演示状态，仅用于预览公共控件；不写入任务或同步数据。</p></div><ActionButton variant="ghost" compact icon={RefreshCw} onClick={()=>{setGeneration(n=>n+1);setDensity('inherit');setFont('inherit')}}>重置演示</ActionButton></div>
  <GallerySection title="尺寸预览" caption="仅调整展厅内控件；弹层跟随应用外观。手机保留触控尺寸。">
   <div className="gallery-preview"><div><span className="gallery-caption">控件密度</span><Segmented label="展厅密度" value={density} onValueChange={setDensity} options={choices([['compact','紧凑'],['regular','标准'],['relaxed','舒展']])}/></div>
   <div><span className="gallery-caption">文字大小</span><Segmented label="展厅文字大小" value={font} onValueChange={setFont} options={choices([['small','较小'],['normal','标准'],['large','较大']])}/></div></div>
   <TokenReadout density={density} font={font}/>
  </GallerySection>
  <GlisseContext.Provider value={{...runtime,density:density==='inherit'?runtime.density:density}}><GalleryContent key={generation}/></GlisseContext.Provider>
 </div>
}
