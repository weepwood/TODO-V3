import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {CalendarDays,CalendarRange,CheckCheck,ChevronLeft,ChevronRight,CircleCheckBig,Ellipsis,Goal,Inbox,List,ListFilter,ListTodo,Monitor,Pencil,Plus,Search,Settings2,Sun,Timer,TimerReset} from 'lucide-react';
import type {EntityId,ListRow} from '../../../core/v3/contracts.ts';
import {PhoneSearchFilters} from './PhoneSearchFilters.tsx';
import {PhoneSearch,usePhoneSearch} from './PhoneSearch.tsx';
import {preferredList,isInbox} from '../../../core/v3/list-selection.ts';
import {readSidebar} from '../../tasks/v3/sidebar-preferences.ts';
import {useSidebarCounts} from '../../tasks/v3/sidebar-counts.ts';
import {civilWeekday} from '../../../core/civil-date.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {browseQuery} from '../../tasks/v3/browse-query.ts';
import {memoryPreferences,type UiPreferences} from '../../tasks/v3/ui-preferences.ts';
import {useFocusCycle} from '../../tasks/v3/useFocusCycle.ts';
import {useCivilClock,useMobileTasks,type WorkspaceContext} from './useMobileTasks.ts';
import {usePhoneCompletion} from './usePhoneCompletion.ts';
import {usePhoneNavigation,type Screen} from './usePhoneNavigation.ts';
import {PhoneRows,PhoneSummary} from './PhoneRows.tsx';
import {readFocusCycle} from '../../tasks/v3/focus-preferences.ts';
import {usePhoneFocus} from './usePhoneFocus.ts';
import PhoneHabits from './PhoneHabits.tsx';
import PhoneHabitEditor from './PhoneHabitEditor.tsx';
import PhoneHabitEntry from './PhoneHabitEntry.tsx';
import {PhoneSettings,PhoneFocusDuration,type PhoneTheme} from './PhoneSettings.tsx';
import PhoneListEditor from './PhoneListEditor.tsx';
import PhoneFocusPicker from './PhoneFocusPicker.tsx';
import PhoneFocus,{PhoneActiveFocus} from './PhoneFocus.tsx';
import PhoneCalendar from './PhoneCalendar.tsx';
import PhoneCapture from './PhoneCapture.tsx';
import PhoneReminders from './PhoneReminders.tsx';
import PhoneAdvance from './PhoneAdvance.tsx';
import PhoneTags from './PhoneTags.tsx';
import PhoneMove from './PhoneMove.tsx';
import PhoneDetail from './PhoneDetail.tsx';
import './phone.css';

type Props={app:V3Application;preferences?:UiPreferences;headerActions?:ReactNode;hostTools?:ReactNode;appearance?:PhoneTheme};
const titles={settings:'设置',habits:'习惯',today:'今天',lists:'清单',calendar:'日历',focus:'专注',upcoming:'未来七天',more:'更多',search:'搜索',completed:'已完成'};
const tabs=[['today','今天',Sun],['lists','清单',ListTodo],['calendar','日历',CalendarRange],['more','更多',Ellipsis]] as const;
function desktopURL(settings=false){
 const url=new URL(location.href);url.searchParams.set('ui','desktop');
 url.searchParams.delete('settings');url.searchParams.delete('panel');
 if(settings)url.searchParams.set('panel','settings');
 return url.href;
}
function catalogItems(data:WorkspaceContext,visit:(screen:Screen)=>void){
 return data.lists.map(list=><button type="button" key={list.id}
  onClick={()=>visit({name:'collection',view:'all',list,title:list.name})}>
  {isInbox(list)?<Inbox/>:<List/>}<span>{list.name}</span><ChevronRight/>
 </button>);
}

function Today({app,data,today,zone}:{app:V3Application;data:WorkspaceContext;today:string;zone:string}){
 const count=useSidebarCounts(app,data.viewVersion,zone,today);
 return count?<PhoneSummary count={count}/>:null;
}

export default function MobileWorkspace({app,preferences:storage,headerActions,hostTools,appearance}:Props){
 const preferences=useMemo(()=>storage??memoryPreferences(),[storage]);
 useFocusCycle(app);
 const {today,zone}=useCivilClock();
 const {route:{screen,layer},guard,back,visit,replace,tab,open}=usePhoneNavigation();
 const search=usePhoneSearch(screen);
 const {term:text,completed,priority,list:searchList,tag:searchTag}=search.values;
 const [calendarDay,setCalendarDay]=useState<string>(),[weekly,showWeek]=useState(false);
 const [catalog,setCatalog]=useState<(EntityId|undefined)[]>([undefined]);
 const [capture,prepare]=useState<{page:WorkspaceContext;list:ListRow;searchable:boolean}>();
 const [createdHabit,pinHabit]=useState<EntityId>();
 const [edited,rememberList]=useState<ListRow>();
 const name=screen.name;
 const nested=name==='settings'||name==='habits'||name==='focus'||name==='upcoming'||name==='search'||name==='collection'||name==='completed';
 const selected=screen.name==='collection'?screen.list:undefined;
 const listId=selected?.id??searchList?.id??null,tagId=searchTag?.id??null;
 const view=screen.name==='collection'?screen.view:name==='upcoming'||name==='completed'?name:
  name==='search'?(completed?'completed':'all'):'today';
 const query=useMemo(()=>({...browseQuery(view,text,listId),priority,tagId,day:today,timeZone:zone}),[view,text,listId,priority,tagId,today,zone]);
 const tasks=useMobileTasks(app,screen,query,name==='lists'||selected?catalog.at(-1):undefined);
 const {data,loading,failure,scroller,showTasks}=tasks;
 const first=tasks.pages[0];
 const visibleList=selected&&(first?.filterList??(edited?.id===listId?edited:selected));
 const title=screen.name==='collection'?visibleList?.name??screen.title:titles[screen.name];
 const {busy,notice,clear,say,issue,setIssue,toggle,undo,pause}=usePhoneCompletion(app,tasks.refresh,id=>open({kind:'advance',id}));
 const blocked=busy||loading||!!failure;
 const [binding,bind]=useState<{screen:Screen;id:EntityId|null}>();
 const focusTask=screen.name==='focus'?(binding?.screen===screen?binding.id:screen.taskId??null):null;
 const focus=usePhoneFocus(app,name==='today'||name==='focus'?data?.viewVersion:undefined,focusTask);
 const captureLists=capture?.page.lists??[],captureList=capture?.list;
 const add=()=>{
  if(!data||blocked)return;
  const list=data.lists.find(l=>l.id===listId)??visibleList??first?.filterList??searchList??preferredList(data.lists,readSidebar(preferences).archived);
  if(!list){open({kind:'list-editor'});return}
  const paged=!!data.nextList||!!((name==='lists'||selected)&&catalog.at(-1));
  prepare({page:data,list,searchable:paged||data.lists.length>10});open({kind:'capture'});
 };
 useEffect(()=>{
  clear();
  if(name!=='habits')pinHabit(undefined);
 },[screen,catalog]);
 return <div className="phone-app" data-mobile-ready={data?'true':undefined}>
  <div className="phone-window" data-nested={nested} inert={!!layer}>
   <header className="phone-header">
    {nested&&<button className="phone-icon" aria-label="返回" onClick={()=>back()}><ChevronLeft size={26}/></button>}
    <h1>{title}</h1>
    {name==='today'&&<button className="phone-current-day" aria-label="打开今日日历" onClick={()=>{setCalendarDay(undefined);tab('calendar')}}><time dateTime={today}>{Number(today.slice(5,7))}月{Number(today.slice(-2))}日　周{'日一二三四五六'[civilWeekday(today)]}</time></button>}
    <div className="phone-tools">
     {name==='search'&&<button type="button" className="phone-filter-open" aria-label="筛选清单和标签"
      disabled={blocked||search.typing} onClick={()=>open({kind:'search-filters'})}><ListFilter size={18}/>筛选</button>}
     {name==='calendar'&&<>
      <button className="phone-range" onClick={()=>showWeek(!weekly)}>{weekly?'按月':'按周'}</button>
      <button className="phone-range" onClick={()=>visit({name:'upcoming'})}>近期</button>
     </>}
     {name==='habits'&&<button className="phone-icon" aria-label="新建习惯" disabled={blocked}
      onClick={()=>open({kind:'habit-editor'})}><Plus size={24}/></button>}
     {visibleList&&<button className="phone-icon" aria-label="重命名清单" disabled={blocked}
      onClick={()=>open({kind:'list-editor',row:visibleList})}><Pencil size={19}/></button>}
     {name!=='search'&&name!=='settings'&&name!=='habits'&&name!=='focus'&&<button className="phone-icon" aria-label="搜索待办" onClick={()=>visit({name:'search'})}><Search size={22}/></button>}
     {name==='today'&&<button className="phone-icon" aria-label="查看已完成" onClick={()=>visit({name:'completed'})}><CircleCheckBig size={22}/></button>}
     {nested&&name!=='settings'&&name!=='habits'&&name!=='focus'&&<button className="phone-icon" aria-label="添加任务" onClick={add} disabled={blocked}><Plus size={24}/></button>}
    </div>
   </header>
   {name==='search'&&<PhoneSearch search={search} listName={first?.filterList?.name} tagName={first?.filterTag?.name}/>}
   <div ref={scroller} className="phone-scroll" onScroll={tasks.remember}>
    {data?.rejection&&<p role="alert">有同步操作需要处理，请在桌面工作区核对。</p>}
    <main aria-label={title} aria-busy={loading}>
     {name==='today'&&data&&!failure&&<Today app={app} data={data} today={today} zone={zone}/>}
     {name==='today'&&focus.status?.timer&&focus.ready&&<PhoneActiveFocus timer={focus.status.timer}
      title={focus.status.task?.title} visit={()=>visit({name:'focus'})}/>}
     {name==='settings'&&<PhoneSettings editing={layer?.kind==='focus-duration'} preferences={preferences}
      appearance={appearance} desktop={desktopURL(true)} editTime={snapshot=>open({kind:'focus-duration',snapshot})}/>}
     {name==='habits'&&data&&<PhoneHabits key={createdHabit} recent={createdHabit}
      manage={row=>open({kind:'habit-editor',row})} app={app} today={today} version={data.viewVersion} blocked={blocked}
      guard={guard} show={say} refresh={tasks.refresh} edit={entry=>open({kind:'habit-entry',entry})}/>}
     {name==='focus'&&data&&<PhoneFocus app={app} version={data.viewVersion} focus={focus} selected={focusTask}
      pick={()=>open({kind:'focus-picker'})} initialMinutes={readFocusCycle(preferences).focusMinutes} guard={guard} blocked={blocked} refresh={tasks.refresh}/>}
     {showTasks&&data&&!search.waiting&&<PhoneRows add={add} clear={name==='search'&&(text||completed||priority!==null||listId||tagId)?()=>search.edit({text:'',term:'',completed:false,priority:null,list:undefined,tag:undefined}):undefined}
      filtering={name==='search'} pages={tasks.pages} view={view} today={today} zone={zone} disabled={blocked}
      open={id=>open({kind:'detail',id})} complete={task=>{if(!blocked)void toggle(task,data.viewVersion)}}/>}
     {name==='calendar'&&data&&<PhoneCalendar app={app} weekly={weekly} version={data.viewVersion} today={today}
      zone={zone} selected={calendarDay??today} choose={setCalendarDay} busy={blocked}
      refresh={tasks.refresh} open={id=>open({kind:'detail',id})}/>}
     {name==='lists'&&<>
      <section className="phone-menu">
       <button onClick={()=>visit({name:'collection',title:'全部待办',view:'all'})}><ListTodo/><span>全部待办</span><ChevronRight/></button>
       <button onClick={()=>visit({name:'upcoming'})}><CalendarRange/><span>未来七天</span><ChevronRight/></button>
       <button onClick={()=>visit({name:'collection',title:'未安排',view:'someday'})}><CalendarDays/><span>未安排</span><ChevronRight/></button>
       <button onClick={()=>visit({name:'collection',title:'此前未完成',view:'overdue'})}><TimerReset/><span>此前未完成</span><ChevronRight/></button>
       <button onClick={()=>visit({name:'completed'})}><CheckCheck/><span>已完成</span><ChevronRight/></button>
      </section>
      <section className="phone-menu">
       <div className="phone-catalog-tools"><h2>我的清单</h2>
        <button onClick={()=>open({kind:'list-editor'})} disabled={blocked}><Plus size={19}/>新建清单</button>
       </div>
       {data&&!data.lists.length&&<p className="phone-meta">新建一份清单，就可以添加任务。</p>}
       {data&&catalogItems(data,visit)}
       <div className="phone-pages">
        {catalog.length>1&&<button onClick={()=>setCatalog(catalog.slice(0,-1))}>上一页清单</button>}
        {data?.nextList&&<button disabled={blocked} onClick={()=>setCatalog([...catalog,data.nextList??undefined])}>下一页清单</button>}
       </div>
      </section>
     </>}
     {name==='more'&&<section className="phone-menu">
      <button onClick={()=>visit({name:'focus'})}><Timer/><span>专注</span><ChevronRight/></button>
      <button onClick={()=>visit({name:'habits'})}><Goal/><span>习惯</span><ChevronRight/></button>
      {headerActions&&<div className="phone-account">{headerActions}</div>}
      <button onClick={()=>visit({name:'settings'})}><Settings2/><span>设置</span><ChevronRight/></button>
      <a href={desktopURL()}><Monitor/><span>切换到桌面工作区</span><ChevronRight/></a>
      {data&&<p className="phone-meta">{data.pendingCount?'本机有 '+data.pendingCount+' 项操作待确认':'本机没有待确认的操作'}</p>}
     </section>}
     {loading&&<p className="phone-wait" role="status">正在读取…</p>}
     {showTasks&&!search.waiting&&tasks.more&&<button className="phone-more" disabled={loading} onClick={tasks.more}>加载更多任务</button>}
    </main>
   </div>
   {failure&&!layer&&<div role="alert" className="phone-write-error">{failure}<button onClick={tasks.retry}>重试</button></div>}
   {issue&&!layer&&!failure&&<div role="alert" className="phone-write-error">{issue}<button onClick={()=>setIssue('')}>知道了</button></div>}
   {notice&&!layer&&!issue&&!failure&&<div className="phone-toast" onFocus={()=>pause(true)} onBlur={()=>pause(false)}>
    {notice.receipt&&<CircleCheckBig size={20} aria-hidden="true"/>}
    <span role="status">{notice.message}</span>
    {notice.receipt&&<button type="button" aria-label="撤销完成" disabled={busy||loading} onClick={()=>void undo()}>撤销</button>}
   </div>}
   {!nested&&<nav aria-label="手机导航" className="phone-dock">
    {tabs.map(([key,label,Icon])=><button key={key} aria-current={key===name?'page':undefined}
     onClick={()=>{if(name===key)scroller.current?.scrollTo({top:0});else tab(key)}}><Icon size={22}/>{label}</button>)}
    <button className="phone-add" disabled={blocked} aria-label="添加任务" onClick={add}><Plus size={28}/></button>
   </nav>}
  </div>
  {layer?.kind==='search-filters'&&name==='search'&&data&&<PhoneSearchFilters app={app} version={data.viewVersion}
   initial={search.values} blocked={blocked} failure={failure} refresh={tasks.refresh} back={()=>back()}
   apply={filters=>{search.edit(filters);back()}}/>}
  {layer?.kind==='focus-duration'&&<PhoneFocusDuration initial={layer.snapshot} preferences={preferences}
   guard={guard} back={()=>back()} saved={()=>{back(true);say('默认专注时长已更新')}}/>}
  {layer?.kind==='habit-editor'&&<PhoneHabitEditor app={app} today={today} row={layer.row} guard={guard}
   back={()=>back()} saved={result=>{
    if(!layer.row){pinHabit(result.id);scroller.current?.scrollTo({top:0})}
    back(true);say(layer.row?'习惯已更新':'习惯已创建');
   }}/>}
  {layer?.kind==='habit-entry'&&<PhoneHabitEntry app={app} initial={layer.entry} guard={guard}
   back={()=>back()} saved={message=>{back(true);say(message)}}/>}
  {layer?.kind==='list-editor'&&<PhoneListEditor app={app} row={layer.row} guard={guard} back={()=>back()}
   saved={list=>{
    rememberList(list);
    if(layer.row){back(true);say('清单名称已更新')}
    else replace({name:'collection',title:list.name,list,view:'all'});
   }}/>}
  {layer?.kind==='focus-picker'&&screen.name==='focus'&&data&&<PhoneFocusPicker app={app}
   version={data.viewVersion} id={focusTask} blocked={blocked} running={!!focus.status?.timer}
   choose={id=>{bind({screen,id});back()}} back={()=>back()} refresh={tasks.refresh}/>}
  {layer?.kind==='capture'&&capture&&captureList&&<PhoneCapture app={app} preferences={preferences} version={data?.viewVersion??capture.page.viewVersion}
   tag={first?.filterTag??searchTag} initialPriority={priority??undefined}
   searchable={capture.searchable} picking={!!layer.picker} pick={()=>open({kind:'capture',picker:true})} refresh={tasks.refresh}
   lists={captureLists.includes(captureList)?captureLists:[captureList,...captureLists]} initialList={captureList} today={name==='today'}
   date={name==='calendar'?calendarDay??today:undefined} guard={guard} back={()=>back()}
   saved={id=>open({kind:'detail',id},true)}/>}
  {layer?.kind==='reminders'&&<PhoneReminders app={app} key={layer.id} id={layer.id} guard={guard} back={()=>back()}
   edit={layer.edit} open={edit=>open({kind:'reminders',id:layer.id,edit})} saved={()=>back(true)}/>}
  {layer?.kind==='advance'&&<PhoneAdvance app={app} key={layer.id} id={layer.id} guard={guard} back={()=>back()}
   saved={next=>{back(true);say(next?'已完成，下次安排在 '+next:'已完成本次任务')}}/>}
  {layer?.kind==='tags'&&<PhoneTags key={layer.id} id={layer.id} app={app} guard={guard} back={()=>back()}
   saved={()=>{back(true);say('标签已更新')}}/>}
  {layer?.kind==='move'&&<PhoneMove key={layer.id} id={layer.id} app={app} guard={guard} back={()=>back()}
   saved={()=>{back(true);say('已移动任务')}}/>}
  {layer?.kind==='detail'&&<PhoneDetail key={layer.id} id={layer.id} app={app} context={loading||failure?undefined:data} refresh={tasks.refresh}
   openReminders={()=>open({kind:'reminders',id:layer.id})}
   openTags={()=>open({kind:'tags',id:layer.id})}
   openMove={()=>open({kind:'move',id:layer.id})} openFocus={()=>visit({name:'focus',taskId:layer.id})} guard={guard} back={()=>back()}
   saved={()=>{back(true);say('已保存到本机')}}/>}
  {hostTools}
 </div>;
}
