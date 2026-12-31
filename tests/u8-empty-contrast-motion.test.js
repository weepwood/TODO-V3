import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkspaceState,TaskEmpty,BoardEmpty} from '../src/features/tasks/v3/WorkspaceState.tsx';
import {BoardWorkspace} from '../src/features/tasks/v3/BoardWorkspace.tsx';
import {PhoneRows} from '../src/features/mobile/v3/PhoneRows.tsx';
import {defaultListLayout,layoutRows} from '../src/features/tasks/v3/list-layout.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';

const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const src=new URL('../src/',import.meta.url);
const read=file=>readFileSync(new URL(file,src),'utf8');
const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const noop=()=>{};
const list={kind:'list',id:'30000000-0000-4000-8000-000000000001',name:'合成清单',folderId:null};
const workspace=read('features/tasks/v3/TaskWorkspace.tsx');
const mobile=read('features/mobile/v3/MobileWorkspace.tsx');
const phonePage=next=>({page:{rows:[],next},rowLists:[]});
const emptyPhone={pages:[phonePage(null)],view:'today',add:noop};
const actions={add:noop,clear:noop,all:noop};

test('U8 desktop empties use distinct icons and reuse the available capture, catalog and filter actions',()=>{
 for(const [props,icon,title,action] of [
  [{today:true},'sun','今天没有待办','添加任务'],
  [{list:true},'list-todo','清单里还没有待办','添加任务'],
  [{create:noop},'list-todo','暂无任务','新建清单'],
  [{filtered:true,completed:true},'search','本页暂无匹配任务','清除条件'],
  [{smart:true},'filter','本页暂无匹配任务','查看所有任务'],
  [{completed:true},'list-todo','还没有已完成的任务','查看所有任务']
 ]){
  const state=TaskEmpty({...actions,...props}),html=render(WorkspaceState,state.props);
  assert.equal(state.type,WorkspaceState);
  assert.ok(html.includes('lucide-'+icon));
  assert.match(html,/<svg [^>]*aria-hidden="true"/);
  assert.ok(html.includes('<h3>'+title+'</h3>'));
  assert.ok(html.includes('class="primary">'+action+'</button>'));
  assert.equal(html.match(/<button /g).length,1);
 }
 const clear=()=>{},add=()=>{};
 assert.equal(TaskEmpty({...actions,clear,add,filtered:true}).props.onAction,clear);
 assert.equal(TaskEmpty({...actions,clear,add,today:true}).props.onAction,add);
 assert.match(render(TaskEmpty,{...actions,disabled:true}),/disabled=""/);
 assert.match(workspace,/clear=\{clearFilters\}/);
 assert.match(workspace,/onClick=\{clearFilters\}>清除筛选/);
 assert.match(workspace,/captureBar&&!studioPicking&&!captureRetry\?\(\)=>captureInput.current\?\.focus\(\)/);
});

test('U8 empty sections do not hide guidance, and folding or paging never declares the list empty',()=>{
 const groups=layoutRows([], [list],[{kind:'section',id:'section',listId:list.id,name:'计划'}],{},defaultListLayout(),true,list,'UTC');
 assert.ok(groups.length>0);
 assert.equal(groups.some(b=>b.items.length),false);
 assert.match(workspace,/activePage\|\|snapshot\?\.query===null&&!captureList/);
 assert.match(workspace,/!reading&&!readError&&!buckets.some\(b=>b.items.length\)&&<TaskEmpty/);
 assert.match(workspace,/partial=\{!!activePage&&!allLoaded\}/);
 assert.doesNotMatch(render(TaskEmpty,{...actions,today:true,partial:true}),/今天没有待办|<button/);
 assert.doesNotMatch(render(TaskEmpty,{...actions,trash:true}),/<button/);
 assert.match(render(WorkspaceState,{kind:'error',title:'读取失败',onRetry:noop}),/role="alert".*重新读取/);
 assert.doesNotMatch(render(WorkspaceState,{kind:'loading',title:'读取中'}),/<button/);
});

test('U8 complete empty boards show one action and retain the column grid, partial boards and matrix do not',t=>{
 const previous=globalThis.window;
 t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous});
 globalThis.window={matchMedia:()=>({matches:false})};
 const board=props=>render(BoardWorkspace,{app:{},lists:[list],owners:[],tags:[],rows:[],mode:'board',today:'2026-12-30',zone:'UTC',
  version:'1',busy:false,partial:false,listId:null,preferences:memoryPreferences(),renderEmpty:id=>createElement(BoardEmpty,{scoped:!!id,open:noop}),...props});
 const html=board({});
 assert.match(html,/lucide-kanban.*看板上还没有任务.*查看所有任务.*board-grid/);
 assert.equal(html.match(/看板上还没有任务/g).length,1);
 assert.doesNotMatch(html,/column-empty/);
 assert.match(board({listId:list.id}),/打开清单/);
 for(const props of [{partial:true},{mode:'matrix'}]){
  const other=board(props);
  assert.match(other,/column-empty/);
  assert.doesNotMatch(other,/看板上还没有任务/);
 }
});

test('U8 phone clears every search filter and routes capture through the same add handler',()=>{
 const clear=()=>{};
 for(const view of ['today','all','upcoming','completed']){
  const props={...emptyPhone,view};
  assert.match(render(PhoneRows,props),/aria-hidden="true".*role="status".*新建待办/);
  assert.equal(PhoneRows(props).props.children.at(-1).props.onClick,props.add);
 }
 const filtered={...emptyPhone,view:'completed',filtering:true,clear};
 assert.match(render(PhoneRows,filtered),/lucide-search.*没有匹配的任务.*清除筛选/);
 assert.equal(PhoneRows(filtered).props.children.at(-1).props.onClick,clear);
 assert.match(render(PhoneRows,{...filtered,disabled:true}),/disabled=""/);
 assert.doesNotMatch(render(PhoneRows,{...filtered,pages:[phonePage({})]}),/phone-empty|清除筛选|新建待办/);
 assert.match(mobile,/!search.waiting&&<PhoneRows add=\{add\}/);
 assert.match(mobile,/search.edit\(\{text:'',term:'',completed:false,priority:null,list:undefined,tag:undefined\}\)/);
});

const sheet=file=>postcss.parse(read(file+'.css'));
const tokens=sheet('design-system/tokens'),native=sheet('design-system/native-appearance');
const phone=sheet('features/mobile/v3/phone'),states=sheet('features/tasks/v3/styles/secondary-workspaces');
function rules(css,selector,media=''){
 const values={};
 css.walkRules(r=>{
  if(r.selectors.includes(selector)&&(r.parent.params??'')===media)r.walkDecls(d=>{values[d.prop]=d.value});
 });
 assert.ok(Object.keys(values).length,selector+' '+media);
 return values;
}
test('U8 soft icon surfaces and primary actions keep a 44px touch floor',()=>{
 const empty='.v3-shell .v3-workspace-state[data-kind=empty]';
 for(const icon of [rules(states,empty+'>svg'),rules(phone,'.phone-empty>svg')]){
  assert.equal(icon['border-radius'],'50%');
  assert.equal(icon.padding,'var(--space-4)');
  assert.equal(icon.color,'var(--accent-text)');
  assert.match(icon.background,/var\(--(accent|phone)-soft\)/);
 }
 assert.equal(rules(tokens,':root')['--control-touch-height'],'44px');
 assert.equal(rules(states,empty+'>.primary','(max-width:860px),(pointer:coarse)')['min-height'],'var(--control-touch-height)');
 assert.equal(rules(phone,'.phone-app .phone-empty>.primary')['min-height'],'var(--phone-touch)');
 assert.equal(rules(phone,'.phone-app')['--phone-touch'],'var(--control-touch-height)');
});

function palette(theme,accent){
 const dark=theme!=='light',media=theme==='system'?'(prefers-color-scheme:dark)':'';
 const values=rules(tokens,':root');
 if(dark)Object.assign(values,rules(tokens,':root[data-theme='+theme+']',media));
 if(accent==='amber'){
  for(const selector of [':root[data-design-theme=native]',':root[data-design-theme=native][data-accent=amber]']){
   Object.assign(values,rules(native,selector));
   if(dark)Object.assign(values,rules(native,selector.replace(':root',':root[data-theme='+theme+']'),media));
  }
 }else if(accent!=='coral'){
  const filter='[data-accent='+accent+']';
  if(dark)tokens.walkRules(r=>{
   if((r.parent.params??'')===media&&r.selector.startsWith(':root[data-theme='+theme+']:is(')&&r.selector.includes(filter)){
    r.walkDecls('--accent-contrast',d=>{values[d.prop]=d.value});
   }
  });
  Object.assign(values,rules(tokens,':root'+(dark?'[data-theme='+theme+']':'')+filter,media));
 }
 return values;
}
function rgb(hex){
 if(Array.isArray(hex))return hex;
 assert.match(hex,/^#([a-f\d]{3}|[a-f\d]{6})$/i);
 return (hex.length===4?hex.slice(1).replace(/./g,'$&$&'):hex.slice(1)).match(/../g).map(x=>parseInt(x,16));
}
function blend(fg,opacity,bg){return rgb(fg).map((v,i)=>opacity*v+(1-opacity)*rgb(bg)[i])}
function luminance(color){
 return rgb(color).reduce((sum,v,i)=>{
  const c=v/255;
  return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 },0);
}
function check(fg,bg,min,label){
 const a=luminance(fg),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 assert.ok(ratio>=min,label+' '+fg+' / '+bg+' '+ratio);
}
const accents=['coral','blue','teal','violet','rose','slate','amber'];
test('U8 text, selected and hovered controls meet WCAG on classic and native palettes, including system dark',()=>{
 for(const theme of ['light','dark','system'])for(const accent of accents){
  const t=palette(theme,accent),label=theme+' '+accent;
  if(theme==='system')assert.deepEqual(t,palette('dark',accent));
  for(const bg of ['--card','--detail','--hover','--active','--panel','--bg']){
   for(const fg of ['--text','--muted','--accent-text'])check(t[fg],t[bg],4.5,label+' '+fg+' on '+bg);
   check(t['--accent'],t[bg],3,label+' control on '+bg);
  }
  check(t['--accent-contrast'],t['--accent'],4.5,label+' primary');
  const thumb=t['--switch-thumb-color'];
  check(thumb==='var(--bg)'?t['--bg']:thumb,t['--muted'],3,label+' switch off');
  const selector=accent==='amber'?':root[data-design-theme=native][data-accent=amber] .phone-app':'.phone-app';
  const mix=rules(accent==='amber'?native:phone,selector)['--phone-pressed'].match(/^color-mix\(in srgb,var\(--accent\) (\d+)%,black\)$/);
  check(t['--accent-contrast'],blend(t['--accent'],Number(mix[1])/100,'#000'),4.5,label+' summary end');
 }
});

test('U8 destructive actions, success icons and settings explanations use readable surfaces in both appearances',()=>{
 for(const theme of ['light','dark','system'])for(const accent of ['coral','amber']){
  const t=palette(theme,accent);
  for(const key of ['--bg','--hover','--card'])check(t['--danger'],t[key],4.5,theme+' danger');
  check(blend(t['--danger'],.96,'#000'),blend(t['--bg'],.96,'#000'),4.5,theme+' destructive hover');
  check(t['--success'],blend(t['--success'],.1,t['--card']),3,theme+' receipt');
  if(theme!=='light'&&accent==='coral'){
   const alpha=Number(t['--overlay-scrim'].match(/^rgb\(0 0 0 \/ (\.\d+)\)$/)[1]);
   assert.ok(alpha>0&&alpha<1);
   // Worst-case white page behind the shared scrim and translucent dialog.
   const glass=rules(sheet('design-system/glisse-theme'),':root[data-material=glisse] .dialog:not([data-sheet=true])');
   const fill=glass.background.match(/^color-mix\(in srgb,var\(--bg\) (\d+)%,transparent\)$/);
   const surface=blend(t['--bg'],Number(fill[1])/100,blend('#000',alpha,'#fff'));
   check(t['--muted'],surface,4.5,theme+' dark dialog explanation');
   check(t['--danger'],surface,4.5,theme+' dark dialog danger');
  }
 }
 const layout=sheet('components/settings-layout');
 assert.equal(rules(layout,'.settings-section-heading p')['overflow-wrap'],'anywhere');
 assert.equal(rules(layout,'.settings-section-body .material-options small').color,'var(--muted)');
 assert.equal(rules(sheet('design-system/glisse-theme'),'.material-swatch i')['outline-offset'],'-1px');
});

test('U8 completion feedback follows a successful command and reuses version-checked phone undo',()=>{
 assert.match(workspace,/return run\(\(\)=>execute\(c\),\(\)=>\{[^}]*completedExit.current=t.id;setNotice\('任务已完成'\)/);
 assert.match(workspace,/role="status" className="v3-status-notice">\{notice\}/);
 assert.equal(rules(sheet('workbench-interactions'),'.task-list-exit-visual[data-exit-check="✓"]::before').background,'var(--accent)');
 assert.equal(rules(phone,'.phone-toast>svg').color,'var(--success)');
 assert.match(mobile,/className="phone-toast" onFocus=\{\(\)=>pause\(true\)\} onBlur=\{\(\)=>pause\(false\)\}/);
 assert.match(read('features/mobile/v3/usePhoneCompletion.ts'),/notice.receipt\?7000:2600/);
});

test('U8 reduced motion covers inline transitions, portals, pseudo-elements and every source stylesheet',()=>{
 const media='(prefers-reduced-motion:reduce)',guard=rules(tokens,'*',media);
 assert.equal(guard.animation,'none');
 assert.equal(guard['transition-duration'],'0s');
 assert.equal(guard['transition-delay'],'var(--layout-deferral,0s)');
 assert.equal(guard['scroll-behavior'],'auto');
 for(const selector of ['*::before','*::after','*::backdrop'])assert.deepEqual(rules(tokens,selector,media),guard);
 for(const key of ['fast','popup','layout','selection','exit','return'])assert.equal(rules(tokens,':root',media)['--motion-'+key],'0ms');
 const files=readdirSync(src,{recursive:true}).filter(file=>file.endsWith('.css'));
 let deferrals=0;
 for(const file of files){
  const css=postcss.parse(read(file));
  css.walkDecls('--layout-deferral',d=>{
   assert.equal(file,'features/tasks/v3/styles/planning.css');
   assert.equal(d.value,'1ms');
   assert.match(d.parent.selector,/\[data-calendar-view=month\].*\[role=list\]/);
   assert.equal(rules(css,d.parent.selector).transition,'min-height 0s var(--layout-deferral)');
   deferrals++;
  });
  css.walkDecls(/^(animation|transition|scroll-behavior)(-|$)/,d=>{
   if(!d.important||file==='design-system/tokens.css'&&d.prop==='transition-delay')return;
   assert.match(d.value,/^(none|0s|0ms|auto)$/,file+' '+d.toString());
  });
 }
 assert.equal(deferrals,1);
 tokens.walkRules(r=>{if(r.selectors.includes('*')&&r.parent.params===media)r.walkDecls(d=>assert.ok(d.important,d.prop))});
});

test('U8 scripted motion honors reduced motion and cancels running animations on preference changes',()=>{
 const scripts=readdirSync(src,{recursive:true}).filter(file=>/\.[jt]sx?$/.test(file));
 const animated=scripts.filter(file=>/\.animate\(/.test(read(file)));
 assert.ok(animated.length>=4);
 for(const file of [...animated,'design-system/GlisseNavigationLens.jsx','design-system/Disclosure.jsx']){
  const source=read(file);
  assert.match(source,/prefers-reduced-motion: reduce/,file);
  assert.match(source,/addEventListener\('change'/,file);
  assert.match(source,/\.cancel\(|cancelAnimationFrame|settle\(/,file);
 }
 for(const file of ['main.jsx','features/tasks/v3/useTaskInspector.ts','components/CalendarGrid.jsx']){
  assert.match(read(file),/prefers-reduced-motion: reduce/,file);
 }
});
