import {useMemo,useState,useEffect} from 'react';
import {GlisseContext,useGlisseRuntime} from '../../../src/design-system/glisse-runtime.jsx';
import {GlisseBackdrop} from '../../../src/design-system/GlisseBackdrop.jsx';
import {useCompactLayout} from '../../../src/components/useCompactLayout.js';
import {useAppearance} from '../../../src/appearance.jsx';
import {defaults} from '../../../src/core/shortcuts.js';
import {V3WorkspaceSettings} from '../../../src/platform/v3/WorkspaceSettingsShell.tsx';
import type {V3Application} from '../../../src/services/v3/web-session.ts';
import {createRoot} from 'react-dom/client';
import {openV3WebSession} from '../../../src/services/v3/web-session.ts';
import {accountUiPreferences,accountAppearancePreferences} from '../../../src/platform/v3/ui-preferences.ts';
import {browserWorkspaceUI} from '../../../src/platform/v3/workspace-ui.ts';
import {WorkspaceEntry} from '../../../src/platform/v3/WorkspaceEntry.tsx';
import {counter,uuid} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,ListRow} from '../../../src/core/v3/contracts.ts';
import 'react-day-picker/style.css';
import '../../../src/app-styles.js';

// Public Pages is an explicit compile-time target, not a runtime bypass.
declare const __TODO_V3_PAGES_DEMO__: boolean;
const hosted=typeof __TODO_V3_PAGES_DEMO__!=='undefined'&&__TODO_V3_PAGES_DEMO__;
const loopback=['127.0.0.1','localhost'].includes(location.hostname);
if(!loopback&&!(hosted&&location.origin==='https://weepwood.github.io'&&location.pathname.startsWith('/TODO-V3/')))throw Error('isolated demo origin required');
// The hosted demo never opens the loopback fixture or any authenticated account scope.
const suffix=hosted?'000000063071':'000000063070';
const w=uuid('10000000-0000-4000-8000-'+suffix,'workspace'),d=uuid('20000000-0000-4000-8000-'+suffix,'device'),owner='30000000-0000-4000-8000-'+suffix;
const id=(n:number)=>uuid('40000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity'),revision=counter('1','revision');
const localDay=(offset=0)=>{const x=new Date();x.setDate(x.getDate()+offset);return [x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-')};
const now=new Date(),at=new Date(now.getTime()-86400000*14).toISOString(),completedAt=new Date(now.getTime()-3600000).toISOString(),scope={workspaceId:w,deviceId:d,generation:counter('1','generation')};
const lists:ListRow[]=['收集箱','工作项目','个人学习','生活安排'].map((name,i)=>({kind:'list',id:id(i+1),workspaceId:w,revision,name,folderId:null}));
const tags=['重要','开发','学习'].map((name,i)=>({kind:'tag' as const,id:id(20+i),workspaceId:w,revision,name}));
const data:[string,number,number|null,TaskRow['priority'],number,boolean?][]=[
 ['整理今天的任务',0,0,2,30],['检查 V3 索引性能',1,0,3,60],['验证日历时间范围查询',1,0,2,45],['整理统计模块测试结果',1,1,1,30],['阅读网络编程笔记',2,0,1,45],['练习 TypeScript 类型设计',2,2,2,60],['制定本周计划',0,-1,2,20],['准备项目发布清单',1,4,3,90],['散步与运动',3,0,1,30],['购买日常用品',3,1,0,20],['整理阅读资料',2,null,0,25],['完成数据层回归测试',1,-1,2,60,true],['阅读工程设计文档',2,-2,1,45,true],['整理工作台',3,-3,0,20,true]
];
const tasks:TaskRow[]=data.map(([title,l,day,priority,durationMinutes,done],i)=>({kind:'task',id:id(100+i),workspaceId:w,listId:lists[l].id,revision,sectionId:null,parentId:null,tagIds:i%3===0?[tags[i%tags.length].id]:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(i)*0x100000000n).toString(16).padStart(16,'0'),start:day===null?null:{kind:'date',date:localDay(day)},deadline:l===1&&day!==null?{kind:'date',date:localDay(day+2)}:null,durationMinutes,points:done?10:0,occurrence:null,title,notes:'本地合成演示任务，可自由编辑。',priority,status:done?'completed':'pending',completedAt:done?completedAt:null,deletedAt:null,createdAt:at,updatedAt:done?completedAt:at}));
// Opt-in R2 fixture: exercise a dependency which is not in the Today list.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('r2')){
 tasks[2]={...tasks[2],dependsOn:[tasks[3].id]};
 tasks[0]={...tasks[0],stage:'doing'};
}
// Extra pagination fixture is opt-in and isolated by browser context.
if(new URLSearchParams(location.search).has('multipage')){
 const paged:ListRow={kind:'list',id:id(900),workspaceId:w,revision,name:'分页测试清单',folderId:null};lists.push(paged);
 for(let i=1;i<=125;i++)tasks.push({...tasks[0],id:id(1000+i),listId:paged.id,title:'分页任务 '+String(i).padStart(3,'0'),sortKey:(0x2000000000000000n+BigInt(i)*0x100000000n).toString(16).padStart(16,'0'),tagIds:[],start:null,priority:0});
}
const habit={kind:'habit' as const,id:id(300),workspaceId:w,revision,name:'每日阅读',mode:'quantity' as const,target:30,unit:'分钟',archived:false,...(loopback&&!hosted&&new URLSearchParams(location.search).has('r54-trend')?{rhythm:[{from:localDay(-27),days:[0,1,2,3,4,5,6],goal:4}],lifecycle:{initial:'active' as const,changes:[{from:localDay(-5),status:'paused' as const},{from:localDay(-3),status:'active' as const}]}}:{})};
const checks=Array.from({length:7},(_,i)=>({kind:'checkin' as const,id:id(310+i),workspaceId:w,revision,habitId:habit.id,day:localDay(-i),amount:i%3?30:15}));
const focus=Array.from({length:8},(_,i)=>({kind:'focus' as const,id:id(400+i),workspaceId:w,revision,taskId:tasks[i%tasks.length].id,ownerDeviceId:d,startedAt:new Date(now.getTime()-86400000*(i+1)).toISOString(),endedAt:new Date(now.getTime()-86400000*(i+1)+1500000).toISOString(),status:'finished' as const,targetMinutes:25}));
const recoveryFixture:EntityRow[]=[];
// Only pre-confirmed rows can participate in a multi-entity advance.
// Exercise the real write path without connecting this fixture to a server.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('phone-repeat')){
 for(const [n,title,archived,endsOn] of [
  [0,'复习本周笔记',false,null],[1,'整理月底账单',false,localDay(1)],[2,'结束阅读计划',true,null]
 ] as const){
  const seriesId=id(2600+n),day=localDay();
  recoveryFixture.push({kind:'series',id:seriesId,workspaceId:w,revision,listId:lists[0].id,
   title,notes:'',priority:2,frequency:'completion',interval:3,startsOn:day,endsOn,archived});
  recoveryFixture.push({...tasks[0],id:id(2610+n),title,tagIds:[],sortKey:'600000000000000'+n,
   occurrence:{seriesId,mode:'completion',day,ruleRevision:revision,previousId:null,completedOn:null}});
 }
}
// P3 browser-only fixture: one civil day, enough real task and focus facts for two pages.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('r58-p3')){
 const completed=new Date(now.getTime()-86400000*2);completed.setHours(18,0,0,0);
 const start=new Date(completed);start.setHours(9,0,0,0);
 for(let i=1;i<=65;i++){
  const taskId=id(2000+i),title='P3 任务 '+String(i).padStart(3,'0');
  recoveryFixture.push({...tasks[0],id:taskId,title,tagIds:[],start:null,deadline:null,status:'completed',points:0,completedAt:completed.toISOString(),updatedAt:completed.toISOString(),sortKey:(0x3000000000000000n+BigInt(i)*100n).toString(16).padStart(16,'0')});
  recoveryFixture.push({kind:'focus',id:id(3000+i),workspaceId:w,revision,taskId,ownerDeviceId:d,startedAt:start.toISOString(),endedAt:new Date(start.getTime()+1200000).toISOString(),status:'finished'});
 }
}

// P4 isolated browser fixture, including a deterministic cross-day overlap.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('r58-p4')){
 const done=new Date(now);done.setHours(12,0,0,0);
 const start=new Date(done);start.setHours(9,0,0,0);
 for(let i=1;i<=65;i++){
  const taskId=id(4000+i);
  recoveryFixture.push({...tasks[0],id:taskId,title:'P4 完成 '+String(i).padStart(3,'0'),tagIds:[],start:null,deadline:null,status:'completed',points:0,completedAt:done.toISOString(),updatedAt:done.toISOString(),sortKey:(0x4000000000000000n+BigInt(i)*100n).toString(16).padStart(16,'0')});
  recoveryFixture.push({kind:'focus',id:id(5000+i),workspaceId:w,revision,taskId,ownerDeviceId:d,startedAt:start.toISOString(),endedAt:new Date(start.getTime()+1200000).toISOString(),status:'finished'});
  recoveryFixture.push({...tasks[0],id:id(6000+i),title:'P4 待办 '+String(i).padStart(3,'0'),tagIds:[],start:{kind:'date',date:localDay()},deadline:null,sortKey:(0x5000000000000000n+BigInt(i)*100n).toString(16).padStart(16,'0')});
 }
 recoveryFixture.push({...tasks[0],id:id(7001),title:'P4 跨日冲突',tagIds:[],start:{kind:'floating',dateTime:localDay()+'T00:05'},durationMinutes:30,deadline:null});
 recoveryFixture.push({kind:'calendar',id:id(7002),workspaceId:w,revision,title:'P4 跨日时间块',start:{kind:'floating',dateTime:localDay(-1)+'T23:50'},end:{kind:'floating',dateTime:localDay()+'T00:20'},archived:false});
}

if(loopback&&!hosted&&new URLSearchParams(location.search).has('r3-recovery')){
 const active=new URLSearchParams(location.search).get('r3-recovery')==='running',sessionId=id(480),startedAt=new Date(now.getTime()-120000).toISOString();
 recoveryFixture.push({kind:'focus',id:sessionId,workspaceId:w,revision,taskId:tasks[7].id,ownerDeviceId:d,startedAt,endedAt:active?null:now.toISOString(),status:active?'running':'finished',targetMinutes:10,cycle:{focusMinutes:10,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'focus',round:1},queuePlan:{sessionId,members:[{taskId:tasks[7].id,revision,minutes:10},{taskId:tasks[8].id,revision,minutes:10}]}});
}
// Opt-in confirmed habit-credit fixtures; never seed the public demo.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('r5-habit')){
 const mode=new URLSearchParams(location.search).get('r5-habit'),startedAt=new Date(now.getTime()-125000).toISOString(),day=(()=>{const d=new Date(startedAt);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})(),habitId=id(490);
 recoveryFixture.push({kind:'habit',id:habitId,workspaceId:w,revision,name:'R5 Capacity fixture',mode:'quantity',target:20,unit:'分钟',archived:false});
 if(mode==='full'){
  recoveryFixture.push({kind:'checkin',id:id(491),workspaceId:w,revision:counter('256','revision'),habitId,day,amount:256,targetAtRecord:20,targetRevision:revision,journal:{base:0,entries:Array.from({length:256},(_,i)=>({revision:counter(String(i+1),'revision'),kind:'manual',delta:1}))}});
 }
 if(mode==='full'||mode==='finish'){
  recoveryFixture.push({kind:'focus',id:id(492),workspaceId:w,revision,taskId:tasks[0].id,ownerDeviceId:d,startedAt,endedAt:null,status:'running',...(mode==='full'?{habitBinding:{habitId,day}}:{})});
 }
}
const events:EntityRow[]=[{kind:'calendar',id:id(500),workspaceId:w,revision,title:'本周项目回顾',start:{kind:'date',date:localDay(1)},end:{kind:'date',date:localDay(2)},archived:false}];
// R6-03: isolated short, overlapping calendar blocks, never public demo.
if(loopback&&!hosted&&new URLSearchParams(location.search).has('r64')){
 for(const [i,time,minutes] of [[0,'09:00',10],[1,'09:05',15],[2,'09:20',10]] as const){
  tasks.push({...tasks[0],id:id(8000+i),title:'R64 short '+i,tagIds:[],start:{kind:'floating',dateTime:localDay(3)+'T'+time},deadline:null,durationMinutes:minutes,sortKey:(0x5000000000000000n+BigInt(i)*100n).toString(16).padStart(16,'0')});
 }
}
const checklist=['检查任务记录','验证索引一致性','记录测试结论'].map((text,i)=>({kind:'checklist' as const,id:id(600+i),workspaceId:w,revision,taskId:tasks[1].id,text,done:i===0,sortKey:(0x1000000000000000n+BigInt(i)*100n).toString(16).padStart(16,'0')}));
const offline=async()=>{throw Error('本地隔离演示，不连接远程服务')};
function SettingsFixture({app}:{app:V3Application}){
 const preferences=useMemo(()=>accountUiPreferences(owner,window.localStorage),[]);
 const appearancePort=useMemo(()=>accountAppearancePreferences(owner,window.localStorage),[]);
 const appearance=useAppearance(appearancePort,'studio'),[theme,setTheme]=useState(()=>localStorage.getItem('todo-v3-demo-theme:'+owner)||'light'),[shortcuts,setShortcuts]=useState(defaults),[open,setOpen]=useState(()=>!hosted&&loopback&&new URLSearchParams(location.search).has("settings")&&browserWorkspaceUI()==='desktop');
 const compact=useCompactLayout(),runtime=useGlisseRuntime(appearance.value.material,compact,appearance.value.density);
 const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(()=>{const media=matchMedia('(prefers-color-scheme: dark)'),change=()=>setSystemDark(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[]);
 const effectiveTheme=theme==='system'?(systemDark?'dark':'light'):theme==='dark'?'dark':'light';
 useEffect(()=>{document.documentElement.dataset.theme=effectiveTheme},[effectiveTheme]);
 const changeTheme=(value:string)=>{localStorage.setItem('todo-v3-demo-theme:'+owner,value);setTheme(value)};
 return <GlisseContext.Provider value={runtime}>{appearance.value.material==='glisse'&&<GlisseBackdrop theme={effectiveTheme}/>}<WorkspaceEntry app={app} phoneTheme={{theme,onTheme:changeTheme}} preferences={preferences} activityScope={owner} onSettings={()=>setOpen(true)} headerActions={hosted?<span className="v3-sync-label" role="status" title="仅合成示例与本机浏览器数据；无账号及云同步">在线演示 · 本机数据</span>:undefined}/><V3WorkspaceSettings open={open} initialSection="appearance" onClose={()=>setOpen(false)} app={app} appearance={appearance} theme={theme} onTheme={changeTheme} shortcuts={shortcuts} onShortcuts={v=>{setShortcuts(v);return true}} account={<p>本地演示，仅保存在当前浏览器，无真实账号或云同步。</p>} platform={<p>演示不连接真实设备或通知服务。</p>} preferences={preferences}/></GlisseContext.Provider>
}
(async()=>{
 const empty=loopback&&!hosted&&new URLSearchParams(location.search).has('empty-phone');
 const session=await openV3WebSession(owner,scope,{bootstrap:async()=>({workspaceId:w,cursor:counter('0','cursor'),rows:empty?[]:[...lists,...tags,...tasks,habit,...checks,...focus,...recoveryFixture,...events,...checklist]}),push:offline,pull:offline,ack:offline});
 Object.assign(window,{fixture:{app:session.app,close:session.close}});
 createRoot(document.getElementById('root')!).render(<SettingsFixture app={session.app}/>);
})().catch(e=>{Object.assign(window,{fixtureError:String(e)});document.getElementById('root')!.textContent=String(e)});
