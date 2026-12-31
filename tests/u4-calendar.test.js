import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire,register} from 'node:module';
import {createElement,cloneElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {calendarFacts,calendarMarker,calendarFactLayer} from '../src/core/v3/calendar-view.ts';
import {sidebarColor} from '../src/core/list-appearance.ts';
import {calendarTaskColors,applyCalendarDisplay,normalizeCalendarDisplay,CALENDAR_LAYER_COLORS} from '../src/core/calendar-display.js';
import {CALENDAR_LAYERS,normalizeCalendarLayers} from '../src/core/calendar-layer-preferences.js';
import {CalendarYear} from '../src/components/CalendarYear.jsx';
import {CalendarLayerOptions} from '../src/components/CalendarDisplaySettings.jsx';

// FullCalendar imports three stylesheets. Node only needs the JSX for SSR.
// Check the real CSS separately with the same PostCSS as the ownership audit.
register('data:text/javascript,'+encodeURIComponent(
 "export function load(url,context,next){return url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:next(url,context)}"));
const {CalendarWorkspace}=await import('../src/features/tasks/v3/CalendarWorkspace.tsx');
const {CalendarGrid}=await import('../src/components/CalendarGrid.jsx');
const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const read=file=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
const source=read('features/tasks/v3/CalendarWorkspace.tsx');
const css=read('features/tasks/v3/styles/planning.css');
const sheet=postcss.parse(css),tokens=postcss.parse(read('design-system/tokens.css'));
function values(tree,selector){
 const result={};
 tree.walkRules(selector,rule=>{
  if(rule.parent.type==='root')rule.walkDecls(d=>{result[d.prop]=d.value});
 });
 return result;
}
const anchor='2026-12-16',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const date=day=>({kind:'date',date:'2026-12-'+day});
const lists=[{id:'A',name:'合成清单',color:'#e219A4'},{id:'B',name:'无色清单'}];
const task={id:'T',listId:'A',title:'准备',start:date(16),deadline:date(17),durationMinutes:45,status:'pending',revision:'1',
 taskPeriod:{start:'2026-12-14',end:'2026-12-15'}};
const timed={...task,id:'U',title:'资料',listId:'B',start:{kind:'floating',dateTime:anchor+'T10:00'},deadline:null,taskPeriod:null};
const events=[{id:'E',title:'合成事件',start:date(18),end:date(19)}];
function render(mode,display={},props={}){
 const preferences={getItem:key=>key==='todo-calendar-display-v1'?JSON.stringify(display):null};
 const previous=globalThis.window;
 globalThis.window={matchMedia:()=>({matches:false})};
 try{
  return renderToStaticMarkup(createElement(CalendarWorkspace,{
   app:{},mode,anchor,zone,listId:null,version:'1',rows:[task,timed],events,owners:lists,lists:[],preferences,...props
  }));
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous}
}
const eventTags=html=>html.match(/<[^>]*\bworkspace-event workspace-event-[^>]+>/g)??[];
const colors=(html,layer)=>eventTags(html).filter(tag=>tag.includes('workspace-event-'+layer+' ')).map(tag=>{
 assert.ok(tag.includes('v3-calendar-event')&&tag.includes('--fc-event-contrast-color:var(--text)'));
 return tag.match(/--fc-event-color:(#[\da-f]{6})/i)[1];
});

test('月历和周历都只显示一个选项触发器与独立的当日日程，面板复用原八个复选框和显示配置',()=>{
 for(const mode of ['month','week']){
  const html=render(mode);
  const actions=html.match(/<div class="v3-calendar-actions">(.*?)<\/div>/)[1];
  assert.equal(actions.match(/<button/g).length,2);
  assert.match(actions,/aria-haspopup="dialog" aria-expanded="false"[^>]*>日历选项/);
  assert.match(actions,/aria-expanded="false"[^>]*>查看当日日程 · 12-16/);
  assert.ok(!/年度日历|显示任务栏|日历图层|显示配置|calendar-productivity-controls/.test(html));
 }
 const panel=source.slice(source.indexOf('<PropertyActionPopover'),source.indexOf('</PropertyActionPopover>'));
 assert.match(panel,/label="日历选项".*open=\{optionsOpen\} onOpenChange=\{setOptionsOpen\}/);
 assert.match(panel,/返回月历.*返回周历.*年度日历[^]*隐藏任务栏.*显示任务栏[^]*日历图层[^]*<LayerOptions [^]*<Settings /);
 assert.match(panel,/onChange=\{changeLayer\}[^]*layerAlert[^]*preferences\.setItem\(CALENDAR_DISPLAY_KEY,[^]*catch\{return false\}[^]*setDisplay\(next\)/);
 const html=renderToStaticMarkup(createElement(CalendarLayerOptions,{available:CALENDAR_LAYERS,layers:normalizeCalendarLayers(null),onChange:()=>{}}));
 assert.match(html,/role="group" aria-label="日历图层选项"/);
 assert.equal(html.match(/type="checkbox"/g).length,8);
 assert.equal(html.match(/checked=""/g).length,4);
});

test('全日与定时任务用同批清单色，其他图层和图例使用各自颜色，设置优先',()=>{
 assert.match(read('features/tasks/v3/PlanningWorkspace.tsx'),/<CalendarWorkspace [^>]*owners=\{data.boardLists\}/);
 for(const mode of ['month','week']){
  const html=render(mode,{legend:true});
  assert.deepEqual(colors(html,'task').sort(),[lists[0].color,sidebarColor(lists[1])].sort());
  assert.equal(html.match(/data-follows-list="true"/g).length,1);
  assert.match(html,/data-legend-layer="task"><i [^>]*data-follows-list="true"[^>]*><\/i>任务安排<small>（清单色）/);
  for(const key of ['deadline','period','external']){
   assert.deepEqual(colors(html,key),[CALENDAR_LAYER_COLORS[key]]);
   assert.ok(html.includes('data-legend-layer="'+key+'"><i aria-hidden="true" style="--legend-color:'+CALENDAR_LAYER_COLORS[key]+'"'));
  }
  const custom=render(mode,{legend:true,colors:{task:'#000000',deadline:'#FFFFFF'},density:'comfortable',titleMode:'wrap',dayMaxEvents:6});
  assert.match(custom,/data-calendar-density="comfortable" data-calendar-title="wrap" data-calendar-max-events="6"/);
  assert.deepEqual(colors(custom,'task'),['#000000','#000000']);
  assert.deepEqual(colors(custom,'deadline'),['#ffffff']);
  assert.ok(!custom.includes('data-follows-list'));
  assert.ok(custom.includes('data-legend-layer="deadline"><i aria-hidden="true" style="--legend-color:#ffffff"'));
 }
});

test('只读任务、补充段与缺失清单均按任务归属着色，颜色不改变手势或历史事实',()=>{
 const rows=[{...timed,plan:{locked:true,minutes:30,segments:[{id:'S',dateTime:anchor+'T15:00',minutes:20}]}},task];
 const lookup=calendarTaskColors(rows,[{...lists[1],color:'invalid',name:'重命名'},lists[0]]);
 assert.equal(lookup.get('U'),sidebarColor(lists[1]));
 assert.equal(calendarTaskColors(rows,[]).get('U'),lookup.get('U'));
 const facts=calendarFacts(rows,events,'1',zone);
 assert.ok(facts.some(f=>f.id==='segment:U:S'&&!f.editable));
 for(const kind of ['completed','habit','focus','forecast']){
  facts.push(calendarMarker(kind,kind,anchor,{task:false,ownerId:'T',...(kind==='forecast'?{forecast:true}:{historyKind:kind})}));
 }
 const original=structuredClone(facts);
 for(const fact of facts){
  const layer=calendarFactLayer(fact),base={...fact,color:CALENDAR_LAYER_COLORS[layer]};
  const normal=applyCalendarDisplay(base,normalizeCalendarDisplay(null),lookup);
  const override=applyCalendarDisplay(base,normalizeCalendarDisplay({colors:{[layer]:'#112233'}}),lookup);
  assert.deepEqual(normal,{...base,color:layer==='task'?lookup.get(fact.extendedProps.ownerId):base.color});
  assert.deepEqual(override,{...base,color:'#112233'});
  assert.equal(normal.extendedProps,fact.extendedProps);
 }
 assert.deepEqual(facts,original);
});

test('FullCalendar 7 实际输出区分今日、选中日和周列头，保留时间轴、冲突与拖动钩子',()=>{
 for(const initialView of ['dayGridMonth','timeGridWeek']){
  const grid=CalendarGrid({initialView,initialDate:anchor,planningDate:'2026-12-17',events:[],headerToolbar:false,rounded:true,display:normalizeCalendarDisplay(null)});
  const html=renderToStaticMarkup(cloneElement(grid,{now:anchor+'T10:00:00'}));
  const current=html.match(/<[^>]+aria-current="date"[^>]+>/g)??[];
  assert.ok(current.some(tag=>tag.includes('v3-calendar-day')&&tag.includes('data-date="'+anchor+'"')));
  assert.ok(current.every(tag=>!tag.includes('todo-selected-day')));
  assert.equal(current.some(tag=>tag.includes('v3-calendar-header')),initialView==='timeGridWeek');
  assert.equal(html.includes('v3-calendar-header todo-selected-day'),initialView==='timeGridWeek');
  assert.equal(grid.props.nowIndicator,true);
  assert.equal(grid.props.highlightClass,'v3-calendar-drop');
  assert.equal(grid.props.popoverCloseClass,'v3-calendar-close');
  const mirror=grid.props.eventClass({isMirror:true,event:{extendedProps:{task:true,conflict:true}}});
  assert.match(mirror,/workspace-event-task workspace-event-conflict v3-calendar-event v3-calendar-mirror/);
 }
 const week=render('week');
 for(const hook of ['lane','hour','all-day','divider','major','minor','resize','time','title'])assert.ok(week.includes('v3-calendar-'+hook),hook);
 assert.ok(!render('week',{},{busy:true}).includes('v3-calendar-resize'));
 assert.match(source,/info\.revert\(\);if\(busy\|\|info.jsEvent\?\.type==='touchcancel'\)return/);
 assert.match(source,/calendarGestureCommand\(row,expected,version,zone,operation,target\)[^]*app.executeFromView\(c,version\)/);
});

test('事件条和手柄只作用于 V3 网格，两个入口均遵循减少动态效果',t=>{
 const previous=globalThis.matchMedia;
 t.after(()=>{if(previous===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=previous});
 globalThis.matchMedia=query=>({matches:query==='(prefers-reduced-motion: reduce)'});
 const props={display:normalizeCalendarDisplay(null),eventDrop:()=>{},eventResize:()=>{}};
 const v3=CalendarGrid({...props,rounded:true}).props,shared=CalendarGrid(props).props;
 const info={event:{extendedProps:{task:true}},isMirror:true};
 assert.equal(shared.eventClass(info),'workspace-event workspace-event-task');
 assert.equal(shared.highlightClass,undefined);
 assert.equal(shared.dragRevertDuration,0);
 assert.equal(v3.dragRevertDuration,0);
 globalThis.matchMedia=()=>({matches:false});
 for(const rounded of [true,false])assert.equal(CalendarGrid({...props,rounded}).props.dragRevertDuration,undefined);
 assert.equal(v3.columnEventAfterClass({isEndResizable:false}),'');
 assert.equal(v3.columnEventAfterClass({isEndResizable:true}),'v3-calendar-resize');
 assert.ok(v3.columnEventAfterClass({isEndResizable:true,isSelected:true}).includes('v3-calendar-resize-touch'));
 assert.equal(v3.eventDrop,props.eventDrop);assert.equal(v3.eventResize,props.eventResize);
 assert.match(css,/body>\.v3-calendar-event\{[^}]*box-shadow:var\(--calendar-popover-shadow\)/);
 assert.match(css,/\.v3-calendar-drop\{outline:2px dashed var\(--accent\)/);
 assert.match(css,/\.calendar-event-popover\.v3-calendar-popover\{[^}]*border-radius:var\(--radius-surface\)[^}]*box-shadow:var\(--calendar-popover-shadow\)/);
 assert.match(css,/\.v3-calendar-event\.workspace-event-conflict:not\(:focus-visible\)\{outline:1px dashed var\(--warning\)/);
});

test('今日品牌描边与选中填充、当前时刻线、焦点、强制颜色及触控下限独立',()=>{
 assert.match(css,/\.v3-calendar-lane\)\[aria-current=date\]\{\s*outline:2px solid var\(--accent\);\s*outline-offset:-2px/);
 assert.match(css,/\[data-calendar-view=week\] \.v3-calendar-header\[aria-current=date\]\{[^}]*box-shadow:inset 0 -3px var\(--accent\)/);
 assert.match(css,/\.v3-calendar-day.todo-selected-day\{[^}]*--calendar-selection-tint/);
 assert.match(css,/--fc-classic-now:var\(--accent\)/);
 assert.match(css,/@media\(forced-colors:active\)[^]*--fc-classic-now:Highlight[^]*outline:2px solid Highlight/);
 assert.match(css,/\.v3-calendar-event:focus-visible,[^]*\.v3-calendar-more:focus-visible,[^]*outline:2px solid var\(--accent\)/);
 assert.match(css,/\.v3-calendar-day-entry\{[^}]*min-width:var\(--control-touch-height\);\s*min-height:var\(--control-touch-height\)/);
 assert.match(css,/@media\(max-width:860px\),\(pointer:coarse\)\{\s*\.v3-shell \.v3-calendar-actions>button,[^}]*\.custom-field-choice[^}]*\.v3-calendar-more,[^}]*min-height:var\(--control-touch-height\)/);
 assert.equal(values(tokens,':root')['--control-touch-height'],'44px');
 assert.match(read('components/CalendarGrid.jsx'),/prefers-reduced-motion: reduce[^\n]*dragRevertDuration:0/);
 assert.doesNotMatch(css,/!important|\.fc-classic-/);
});

function rgb(hex){
 assert.match(hex,/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i);
 return (hex.length===4?hex.slice(1).replace(/./g,'$&$&'):hex.slice(1)).match(/../g).map(v=>parseInt(v,16));
}
function luminance(rgb){
 return rgb.map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
}
function contrast(text,background){
 const x=luminance(text),y=luminance(background);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('任意六位清单或图层色在双主题、双外观及悬停下的事件文字对比度下界 ≥4.5',()=>{
 const rule=values(sheet,':root .workspace-event.v3-calendar-event');
 assert.equal(rule['border-inline-start'],'3px solid var(--block-color)');
 assert.equal(rule['--block-color'],'var(--fc-event-color,var(--accent))');
 assert.equal(rule.opacity,'1');
 assert.equal(rule.color,'var(--text)');
 assert.equal(rule.background,'color-mix(in srgb,var(--block-color) var(--calendar-event-tint,18%),var(--bg))');
 assert.equal(values(sheet,':root .workspace-event.v3-calendar-event:hover').background,'color-mix(in srgb,var(--block-color) var(--calendar-event-hover-tint),var(--bg))');
 assert.match(css,/\.v3-calendar-event-body,\.v3-calendar-time,\.v3-calendar-title\)\{color:var\(--text\)/);
 const studio=values(tokens,':root[data-visual-profile=studio]');
 assert.equal(studio['--calendar-event-tint'],'var(--timeline-block-tint)');
 for(const dark of [false,true])for(const profile of [{},studio]){
  const theme={...values(tokens,':root'),...(dark?values(tokens,':root[data-theme=dark]'):{}),...profile};
  // Each sRGB channel contributes monotonically. Darkest tint on light,
  // lightest tint on dark bound every allowed color, including overrides.
  for(const tint of [profile['--timeline-block-tint']??'18%',theme['--calendar-event-hover-tint']]){
   const a=parseFloat(tint)/100;
   const bg=rgb(theme['--bg']).map(x=>(dark?Math.ceil:Math.floor)(x*(1-a)+(dark?255:0)*a));
   const value=contrast(rgb(theme['--text']),bg);
   assert.ok(value>=4.5,JSON.stringify({dark,tint,value}));
  }
 }
});

test('年历保留未知月份、当天和选中状态，日程列表保留不完整与失败提示',()=>{
 const year=renderToStaticMarkup(createElement(CalendarYear,{year:2026,today:anchor,selected:'2026-12-17',dayCounts:{[anchor]:4},unknownMonths:[1]}));
 assert.equal(year.match(/class="calendar-year-month"/g).length,12);
 assert.match(year,/data-density="unknown" aria-label="2026-01-01 · 统计未完整"/);
 assert.match(year,/data-density="3" aria-label="2026-12-16 · 4 项日程" aria-current="date" aria-pressed="false"/);
 assert.match(year,/aria-label="2026-12-17 · 0 项日程" aria-pressed="true"/);
 assert.ok(render('month',{},{partial:true}).includes('当前批次 · 日期网格可能还有未加载的任务或事件。'));
 for(const label of ['（可能不完整）','图层设置保存失败，原配置未改变','统计未完整','统计不完整。','重新读取','当前已读取的日程为空'])assert.ok(source.includes(label),label);
 assert.match(read('components/CalendarDisplaySettings.jsx'),/保存失败，原配置未改变。/);
});
