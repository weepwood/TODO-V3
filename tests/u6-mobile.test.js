import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {BROWSE_BUDGET} from '../src/core/v3/task-query.ts';
import {sidebarCounts} from '../src/features/tasks/v3/sidebar-counts.ts';
import {draftFromTask} from '../src/features/tasks/v3/task-draft.ts';
import {PhoneRows,PhoneSummary} from '../src/features/mobile/v3/PhoneRows.tsx';
import {PhoneProperties} from '../src/features/mobile/v3/PhoneProperties.tsx';
import {PhoneSubtasks} from '../src/features/mobile/v3/PhoneSubtasks.tsx';
import {openV3Application} from '../src/services/v3/application.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={workspaceId:id(900),deviceId:id(901),generation:'1'};
const now='2026-12-16T10:00:00.000Z',day=now.slice(0,10),zone='Asia/Tokyo';
const date=date=>({kind:'date',date});
const query={kind:'browse',view:'today',day,timeZone:zone,listId:null,priority:null,tagId:null,text:''};
const list={kind:'list',id:id(1),workspaceId:scope.workspaceId,revision:'1',name:'项目清单',color:'#107654',icon:'icon:book',folderId:null};
const task={kind:'task',id:id(2),workspaceId:scope.workspaceId,revision:'1',listId:list.id,sectionId:null,parentId:null,
 title:'复核安排',notes:'',status:'pending',priority:3,start:date(day),deadline:null,durationMinutes:25,points:0,
 sortKey:'7fffffffffffffff',tagIds:[],dependsOn:[],occurrence:null,createdAt:now,updatedAt:now,completedAt:null,deletedAt:null};
const late={...task,id:id(3),title:'补交周报',start:date('2026-12-15'),priority:2,durationMinutes:40};
const done={...task,id:id(4),title:'已核对',status:'completed',completedAt:now};
const summary=(rows,partial=false)=>render(PhoneSummary,{count:sidebarCounts(rows,query,partial)});
const values=html=>[...html.matchAll(/<dd>([^< ]+)/g)].map(m=>m[1]);
function rows(items,props={},facts={}){
 const page={page:{rows:items,next:null},rowLists:[list],rowBlocked:{},rowChecklist:{[task.id]:{total:3,done:1},[late.id]:{total:0,done:0}},...facts};
 return render(PhoneRows,{pages:[page],today:day,zone,view:'today',disabled:false,...props});
}

test('phone today projects pending starts into the view zone, excludes deadlines and counts a split task once',()=>{
 const html=summary([late,done,
  {...task,start:{kind:'floating',dateTime:day+'T07:30'},plan:{minutes:10,segments:[{id:id(8),dateTime:day+'T12:00',minutes:15}],locked:false}},
  {...task,id:id(5),start:null,deadline:date('2026-12-14')},
  {...task,id:id(6),start:{kind:'instant',timestamp:'2026-12-15T15:00:00.000Z'},durationMinutes:35},
  {...task,id:id(7),start:{kind:'instant',timestamp:'2026-12-16T15:00:00.000Z'}}]);
 assert.deepEqual(values(html),['3','100','1']);
 assert.match(html,/aria-label="今天概览".*待办.*预计时长.*分钟.*data-late="true".*逾期/);
 assert.doesNotMatch(html,/完成率|progress|%|v3-today-overview/);
});

test('phone summary omits unknown metrics, distinguishes complete zeroes and shows only proven lower bounds',()=>{
 assert.deepEqual(values(summary([])),['0','0','0']);
 assert.doesNotMatch(summary([]),/data-late/);
 assert.equal(summary([],true),'');
 assert.equal(summary([done],true),'');
 assert.deepEqual(values(summary([task],true)),['≥1','≥25']);
 assert.deepEqual(values(summary([task,late],true)),['≥2','≥65','≥1']);
 for(const durationMinutes of [null,undefined,0,-2,1.5,NaN,Infinity]){
  const html=summary([late,{...task,durationMinutes}],true);
  assert.deepEqual(values(html),['≥2','≥1']);
  assert.doesNotMatch(html,/预计时长|分钟|NaN/);
 }
});

test('offline application keeps the bounded summary independent of the 50 visible phone rows',async t=>{
 const store=sqliteFixture(),tasks=Array.from({length:201},(_,i)=>({...task,id:id(i+2)}));
 const app=await openV3Application(store,scope,{bootstrap:async()=>({workspaceId:scope.workspaceId,cursor:'0',rows:[list,...tasks]})},()=>now);
 t.after(async()=>{await app.dispose();store.destroy()});
 const feed=await app.taskFeed(query,50,null);
 const result=await app.taskPage({...query,view:'all'},BROWSE_BUDGET,null);
 assert.equal(feed.page.rows.length,50);
 assert.equal(result.status,'ok');
 assert.equal(result.viewVersion,feed.viewVersion);
 assert.equal(result.rows.length,200);
 assert.ok(result.next);
 assert.deepEqual(values(summary(result.rows,!!result.next)),['≥200','≥5000']);
 const html=render(PhoneRows,{pages:[feed],today:day,zone,view:'today',disabled:false});
 assert.match(html,/已显示 50/);
 assert.doesNotMatch(html,/phone-summary|预计时长/);
});

test('phone groups preserve task order, independent check and open targets, list identity, checklist and date badges',()=>{
 const html=rows([task,late]);
 assert.equal((html.match(/class="phone-group"/g)??[]).length,2);
 assert.ok(html.indexOf('今日安排')<html.indexOf('此前未完成'));
 assert.match(html,/phone-edge.*40 分钟.*phone-late.*逾期 · 昨天/);
 assert.match(html,/data-priority="3".*aria-label="完成「复核安排」" aria-description="高优先级" aria-pressed="false".*<\/button><button .*aria-label="查看「复核安排」"/);
 assert.match(html,/phone-title">复核安排.*phone-meta.*background-color:#107654.*项目清单.*1\/3 检查项.*phone-edge.*25 分钟/);
 assert.doesNotMatch(html,/子任务|0\/0|phone-summary|v3-task/);
 const search=rows([task],{view:'all',filtering:true});
 assert.match(search,/role="status">找到 1 项.*phone-edge.*今天/);
 assert.doesNotMatch(search,/今日安排|今天概览/);
});

test('phone row distinguishes incomplete checklists, blockers and completed series from reopenable tasks',()=>{
 const blocked=rows([task],{}, {rowBlocked:{[task.id]:true},rowChecklist:{[task.id]:null}});
 assert.match(blocked,/phone-check" .*disabled="".*等待前置任务.*检查项待读取/);
 assert.doesNotMatch(blocked,/0\/0|0\/1/);
 const history=rows([done],{view:'completed'});
 assert.match(history,/data-done="true".*aria-label="重新打开「已核对」".*aria-pressed="true".*今天完成/);
 assert.doesNotMatch(history,/disabled=|逾期|25 分钟/);
 const series=rows([{...done,occurrence:{mode:'completion'}}],{view:'completed'});
 assert.match(series,/disabled="".*已完成重复任务「已核对」/);
 assert.match(rows([],{}, {page:{rows:[],next:{}}}),/当前页没有匹配项，可继续加载/);
 assert.match(rows([]),/今天没有待办.*给今天安排一件小事吧。.*新建待办/);
});

test('phone properties keep independent controls and the collapsed child panel does not read or edit tasks',()=>{
 const properties=render(PhoneProperties,{draft:draftFromTask(task),invalid:false});
 assert.deepEqual([...properties.matchAll(/aria-label="([^"]+)"/g)].map(m=>m[1]),['调整计划开始','调整截止时间','优先级','调整预计时长']);
 assert.match(properties,/25 分钟/);
 const children=render(PhoneSubtasks,{app:{},id:task.id,version:'1'});
 assert.match(children,/phone-card" aria-label="独立子任务".*aria-expanded="false".*子任务/);
 assert.doesNotMatch(children,/检查项|暂无|编辑|查看「/);
});

const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const root=new URL('../src/features/mobile/v3/',import.meta.url);
const css=readdirSync(root).filter(name=>/^phone.*\.css$/.test(name)).map(name=>readFileSync(new URL(name,root),'utf8')).join('\n');
const sheet=postcss.parse(css);
function properties(selector){
 const result={};
 sheet.walkRules(rule=>{
  if(rule.parent.type==='root'&&rule.selectors.includes(selector))rule.walkDecls(d=>{result[d.prop]=d.value});
 });
 return result;
}

test('mobile cards, labels, motion and safe areas use shared tokens and stay isolated from desktop selectors',()=>{
 for(const name of ['.phone-group','.phone-card','.phone-agenda','.phone-scroll>main>.phone-menu']){
  const style=properties(name);
  assert.equal(style.background,'var(--card)');
  assert.equal(style.border,'1px solid var(--line)');
  assert.equal(style['border-radius'],'var(--radius-surface)');
 }
 assert.match(properties('.phone-summary')['background-image'],/linear-gradient.*var\(--accent\)/);
 assert.equal(properties('.phone-summary [data-late]').color,'var(--danger)');
 assert.equal(properties('.phone-late').color,'var(--danger)');
 assert.equal(properties('.phone-app')['--phone-touch'],'var(--control-touch-height)');
 assert.match(properties('.phone-dock').padding,/env\(safe-area-inset-bottom\)/);
 assert.equal(properties('.phone-dock .phone-add')['grid-area'],'1 / 3');
 assert.match(properties('.phone-task')['min-height'],/--task-row-height/);
 assert.match(properties('.phone-app')['--phone-title'],/--font-task-title/);
 assert.match(properties('.phone-app')['--phone-input'],/max\(16px/);
 assert.doesNotMatch(css,/!important|\.v3-|\.fc-|calendar-layer|font-size:\d+px|#[0-9a-fA-F]{3,8}\b/);
 sheet.walkRules(rule=>{
  if(rule.parent.name!=='keyframes')for(const selector of rule.selectors)assert.match(selector,/^\.phone-/,selector);
 });
});

test('phone completion and dock distinguish visual size, touch floor and reduced motion',()=>{
 const hit=properties('.phone-app :is(button,select,a,input,textarea)');
 assert.deepEqual([hit['min-width'],hit['min-height']],['var(--phone-touch)','var(--phone-touch)']);
 const circle=properties('.phone-check span');
 assert.deepEqual([circle.width,circle.height,circle['border-radius']],['22px','22px','50%']);
 assert.equal(properties('.phone-check').width,'var(--phone-touch)');
 assert.equal(properties('.phone-task[data-done=true] .phone-check span').background,'var(--accent)');
 assert.equal(properties('.phone-task[data-done=true] .phone-title')['text-decoration'],'line-through');
 assert.equal(properties('.phone-dock button[aria-current]').color,'var(--accent-text)');
 assert.match(css,/prefers-reduced-motion:reduce[^@]*phone-check span\{transition:none\}[^@]*transform:none/);
 assert.match(css,/forced-colors:active[^@]*HighlightText/);
});

test('both ends of the phone summary gradient retain text contrast in all twelve theme and accent pairs',()=>{
 const tokens=postcss.parse(readFileSync(new URL('../../../design-system/tokens.css',root),'utf8'));
 const mix=properties('.phone-app')['--phone-pressed'].match(/^color-mix\(in srgb,var\(--accent\) (\d+)%,black\)$/);
 const luminance=(hex,scale=1)=>{
  const digits=hex.length===4?hex.slice(1).replace(/./g,'$&$&'):hex.slice(1);
  return digits.match(/../g).reduce((sum,v,i)=>{
   const x=parseInt(v,16)*scale/255;
   return sum+(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];
  },0);
 };
 assert.equal(properties('.phone-summary').color,'var(--accent-contrast)');
 for(const dark of [false,true]){
  const fills=new Set();
  for(const accent of ['coral','blue','teal','violet','rose','slate']){
   const palette={};
   tokens.walkRules(rule=>{
    if(rule.parent.type!=='root')return;
    const selector=rule.selector;
    if(selector.includes('[data-theme=dark]')&&!dark)return;
    if(selector.includes('[data-accent=')&&!selector.includes('[data-accent='+accent+']'))return;
    rule.walkDecls(/^--accent(-contrast)?$/,d=>{palette[d.prop]=d.value});
   });
   fills.add(palette['--accent']);
   for(const scale of [1,Number(mix[1])/100]){
    const fg=luminance(palette['--accent-contrast']),bg=luminance(palette['--accent'],scale);
    const ratio=(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
    assert.ok(ratio>=4.5,JSON.stringify({dark,accent,scale,ratio}));
   }
  }
  assert.equal(fills.size,6);
 }
});
