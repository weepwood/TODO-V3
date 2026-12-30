import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {accents,normalizeAppearance} from '../src/appearance.jsx';
import {clampPanel} from '../src/panel-layout.jsx';
import {sidebarColor,listColor} from '../src/core/list-appearance.ts';
import {moveDesktopFocus} from '../src/layouts/desktop-nav-focus.js';
import {sidebarCounts} from '../src/features/tasks/v3/sidebar-counts.ts';

const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const css=file=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
const tokens=postcss.parse(css('design-system/tokens.css'));
function values(selector){
 const result={};
 tokens.walkRules(selector,rule=>rule.walkDecls(d=>{result[d.prop]=d.value}));
 return result;
}
function luminance(hex){
 assert.match(hex,/^#(?:[\da-f]{3}|[\da-f]{6})$/i);
 const digits=hex.length===4?hex.slice(1).replace(/./g,'$&$&'):hex.slice(1);
 return digits.match(/../g).reduce((sum,v,i)=>{
  const x=parseInt(v,16)/255;
  return sum+(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];
 },0);
}
function readable(theme,a,b,min){
 const x=luminance(theme['--'+a]),y=luminance(theme['--'+b]);
 const ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
 assert.ok(ratio>=min,a+' on '+b+' = '+ratio);
}

test('C is the default and all five existing accents survive profile and material changes',()=>{
 assert.equal(normalizeAppearance({}).accent,'coral');
 assert.deepEqual(accents.map(([id])=>id),['coral','blue','teal','violet','rose','slate']);
 for(const [accent] of accents)for(const material of ['classic','glisse','native']){
  const prefs={accent,material,visualProfile:'studio',font:'large',density:'compact',enhancedFocus:true};
  assert.deepEqual(normalizeAppearance(prefs),prefs);
 }
});

test('C preserves contrast of button, ink, statuses and rings on both palettes',()=>{
 const base=values(':root'),dark=values(':root[data-theme=dark]');
 assert.equal(base['--bg'],'#fff');
 assert.equal(base['--accent'],accents[0][2]);
 for(const name of ['bg','panel','card','accent','accent-text','active','danger','success','warning','priority-high','priority-medium','priority-low']){
  assert.equal(values(':root[data-theme=system]')['--'+name],dark['--'+name],name);
 }
 for(const t of [base,{...base,...dark}]){
  readable(t,'accent-contrast','accent',4.5);
  readable(t,'accent-text','active',4.5);
  readable(t,'accent','bg',3);
  for(const ink of ['accent-text','danger','success','warning','muted'])for(const surface of ['bg','panel','card'])readable(t,ink,surface,4.5);
  for(const priority of ['priority-high','priority-medium','priority-low']){
   for(const surface of ['bg','card','active'])readable(t,priority,surface,3);
  }
  assert.equal(new Set(['accent','danger','priority-high','priority-medium','priority-low'].map(k=>t['--'+k])).size,5);
 }
});

test('desktop, narrow drawer and phone bind every priority to the shared palette',()=>{
 const task=css('features/tasks/v3/styles/task-shell.css'),phone=css('features/mobile/v3/phone.css');
 for(const [i,key] of ['low','medium','high'].entries()){
  const token='var(--priority-'+key+')',p=i+1;
  assert.ok(task.includes('.task-check.p'+p+'{--task-check-ring:'+token+'}'));
  assert.ok(css('product-ui.css').includes('.task-check.p'+p+'::before{border-color:'+token+'}'));
  assert.ok(phone.includes('.phone-task[data-priority="'+p+'"]{--check-ink:'+token+'}'));
 }
 const base=values(':root');
 assert.deepEqual(['page-title','section','task-title','body','caption','badge'].map(k=>base['--font-'+k]),['27px','13px','14.5px','13.5px','12px','11.5px']);
 assert.deepEqual(['control','surface','large','badge'].map(k=>base['--radius-'+k]),['10px','16px','16px','999px']);
});

test('sidebar dots preserve stored colors and follow IDs through rename and reorder',()=>{
 const list={id:'list1',name:'A'};
 const color=sidebarColor(list);
 assert.match(color,/^#[0-9a-f]{6}$/);
 assert.equal(sidebarColor({...list,name:'B'}),color);
 assert.notEqual(sidebarColor({id:'list2'}),color);
 assert.equal(sidebarColor({...list,color:'invalid'}),color);
 assert.equal(sidebarColor({...list,color:'#778396'}),'#778396');
 assert.equal(sidebarColor({...list,color:'#56CdBA'}),'#56CdBA');
 assert.equal(listColor(list),'#778396');
 assert.equal(list.color,undefined);
});

test('navigation badges use pending browse dates and never report incomplete totals',()=>{
 const today={kind:'browse',day:'2026-12-16',timeZone:'Asia/Tokyo',view:'today',listId:null,priority:null,tagId:null,text:''};
 const rows=['2026-12-15','2026-12-16','2026-12-17',null].map((date,i)=>({
  status:'pending',listId:i?'B':'A',start:date?{kind:'date',date}:null,occurrence:null
 }));
 const counts=sidebarCounts(rows,today,false),partial=sidebarCounts(rows,today,true);
 assert.deepEqual(['all','today','A','B','C'].map(counts),['4','2','1','3','0']);
 assert.deepEqual(['all','today','A','B','C'].map(partial),['≥4','≥2','≥1','≥3',undefined]);
 assert.equal(sidebarCounts([],today,true)('all'),undefined);
});

test('three desktop tracks reserve the center once and honor saved widths',()=>{
 assert.equal(clampPanel('sidebar',undefined),252);
 assert.equal(clampPanel('sidebar',228),228);
 assert.equal(clampPanel('sidebar',340,1152,540),292);
 assert.equal(clampPanel('detail',540,1152,340),492);
 assert.equal(clampPanel('sidebar',340,1152,0),340);
 assert.equal(clampPanel('detail',540,1152,0),540);
});

test('one desktop focus order skips hidden, disabled and inert items and leaves Alt to sorting',()=>{
 let focused,handled;
 const row=(key,options={})=>({focus:()=>focused=key,closest:()=>options.inert,getClientRects:()=>options.hidden?[]:[{}],disabled:options.disabled});
 const rows=[row('brand'),row('search'),row('disabled',{disabled:true}),row('today'),row('closed',{inert:true}),row('off',{hidden:true}),row('settings')];
 const host={contains:target=>rows.includes(target),closest:()=>true,querySelectorAll:()=>rows};
 const key=(target,key,altKey=false)=>{
  focused=undefined;handled=false;
  moveDesktopFocus({key,altKey,currentTarget:host,target:rows[target],preventDefault:()=>handled=true});
  return [focused,handled];
 };
 assert.deepEqual(key(1,'ArrowDown'),['today',true]);
 assert.deepEqual(key(3,'ArrowDown'),['settings',true]);
 assert.deepEqual(key(6,'Home'),['brand',true]);
 assert.deepEqual(key(0,'End'),['settings',true]);
 assert.deepEqual(key(3,'ArrowUp',true),[undefined,false]);
 assert.deepEqual(key(3,'Enter'),[undefined,false]);
});
