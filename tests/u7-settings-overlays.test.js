import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkspaceSettingsContent} from '../src/platform/v3/WorkspaceSettings.tsx';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {defaults} from '../src/core/shortcuts.js';
import {accents,normalizeAppearance} from '../src/appearance.jsx';
import {ListDefaults} from '../src/components/ListDefaults.jsx';
import {ModuleSettings} from '../src/components/ModuleSettings.jsx';
import {normalizeModulePreferences} from '../src/core/module-preferences.js';
import {TaskStatusSettings} from '../src/components/TaskStatusSettings.jsx';

const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const read=file=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
const render=(Component,props)=>renderToStaticMarkup(createElement(Component,props));
function settings(initialSection,saved={}){
 return render(WorkspaceSettingsContent,{
  initialSection,theme:'dark',appearance:{value:normalizeAppearance({visualProfile:'studio',...saved})},
  preferences:memoryPreferences(),shortcuts:defaults(),account:'合成工作区',platform:'合成平台'
 });
}
function rules(file){
 const source=postcss.parse(read(file+'.css')),rows=[];
 source.walkRules(r=>rows.push(r));
 return (selector,media='')=>{
  const matches=rows.filter(r=>r.selectors.includes(selector)&&(r.parent.params||'')===media);
  assert.ok(matches.length,file+' / '+selector+' / '+media);
  return Object.fromEntries(matches.flatMap(r=>r.nodes.map(d=>[d.prop,d.value])));
 };
}
const tokens=rules('design-system/tokens'),controls=rules('design-system/controls');
const overlays=rules('design-system/overlays'),layout=rules('components/settings-layout');
const phone=rules('features/mobile/v3/phone');

test('U7 renders every V3 category with its own group, preserving nav order and the mounted inactive panes',()=>{
 const categories=['account','appearance','components','shortcuts','tasks','focus','data','notifications'];
 const groups=['settings-group','appearance-settings','settings-group','shortcut-settings','settings-group','settings-group','settings-group','settings-group'];
 for(const [index,id] of categories.entries()){
  const html=settings(id),sections=html.split('<section id="settings-').slice(1);
  assert.deepEqual(sections.map(s=>s.split('"')[0]),categories);
  assert.deepEqual(sections.filter(s=>!s.split('>')[0].includes('hidden')),[sections[index]]);
  const nav=html.match(/<nav .*?<\/nav>/s)[0];
  assert.equal([...nav.matchAll(/<button /g)].findIndex(m=>nav.slice(m.index).split('>')[0].includes('aria-current="location"')),index);
  assert.equal(nav.match(/aria-current="location"/g).length,1);
  assert.ok(sections[index].includes('class="'+groups[index]+'"'));
  assert.match(html,/role="region" aria-label="设置内容" tabindex="0"/i);
 }
});

test('U7 theme, accent and profile selections reflect saved choices without resetting other controls',()=>{
 for(const [accent,label] of accents){
  const html=settings('appearance',{accent,visualProfile:'legacy',density:'relaxed',font:'large',enhancedFocus:true});
  const buttons=html.match(/<button [^>]*aria-label="[^"]+主题色"[^>]*>/g);
  assert.equal(buttons.length,6);
  assert.deepEqual(buttons.filter(b=>b.includes('aria-pressed="true"')).map(b=>b.match(/aria-label="([^"]+)"/)[1]),[label+'主题色']);
  for(const [name,value] of [['经典视觉规范','legacy'],['控件密度','relaxed'],['文字大小','large']]){
   assert.match(html,new RegExp('aria-label="'+name+'" data-value="'+value+'"'));
  }
  assert.match(html,/role="switch"[^>]*aria-checked="true"/);
  assert.match(html,/<button aria-pressed="true" class="chosen"><svg[^<]*.*?深色<\/button>/s);
 }
});

test('U7 reuses the settings rows for list defaults, module pins, status editing and five focus intervals',()=>{
 const lists=[{id:'inbox',name:'合成清单',sections:[]}];
 const capture=render(ListDefaults,{lists,captureOnly:true,viewPrefs:{taskDefaults:{}}});
 assert.equal(capture.match(/<label class="field">/g).length,7);
 for(const name of ['配置清单','默认预计分钟','默认优先级','默认积分','默认计划日期','默认提醒时间','默认分组'])assert.ok(capture.includes('<span>'+name+'</span>'));
 const modules=render(ModuleSettings,{value:normalizeModulePreferences({})});
 assert.equal(modules.match(/class="module-pin-row"/g).length,12);
 assert.equal(modules.match(/class="module-pin-actions"/g).length,12);
 assert.equal(modules.match(/class="secondary module-preset"/g).length,4);
 assert.match(render(TaskStatusSettings,{data:{lists}}),/class="settings-group"><h3>清单自定义状态<\/h3>.*编辑清单状态/);
 const cycle=settings('focus').split('id="settings-focus"')[1].split('id="settings-data"')[0];
 assert.deepEqual([...cycle.matchAll(/class="task-preference-row"><strong>([^<]+)/g)].map(m=>m[1]),['专注时长','短休息','长休息','长休息间隔','连续专注轮数']);
});

test('U7 the category layout cannot flatten shared cards or replace their responsive field grid',()=>{
 const groups='.settings-section-body>:is(.settings-group,.account-panel,.settings-preference-sync,.appearance-settings,.list-defaults,.pomodoro-preferences,.shortcut-settings,.update-panel)';
 const card=layout(groups);
 assert.deepEqual([card.background,card.border,card['border-radius'],card.padding],['var(--card)','var(--control-border)','var(--radius-surface)','var(--card-padding)']);
 assert.equal(layout(groups,'(max-width:480px)').padding,'var(--space-3)');
 for(const row of ['.settings-section-body :is(.appearance-settings,.list-defaults) .field','.pomodoro-preferences .task-preference-row:has(>.number-control)']){
  assert.equal(layout(row)['grid-template-columns'],'minmax(110px,1fr) minmax(0,1.35fr)');
  assert.equal(layout(row,'(max-width:480px)')['grid-template-columns'],'minmax(0,1fr)');
 }
 assert.equal(layout('.settings-navigation button.active')['border-color'],'var(--accent)');
 assert.equal(layout('.settings-sections:focus-visible').outline,'2px solid var(--accent-text)');
 assert.doesNotMatch(read('features/tasks/v3/styles/settings-workflows.css'),/\.v3-settings-dialog [^{]*\.(settings-section-body|settings-navigation|appearance-settings)/);
 assert.equal(rules('business-views')('.custom-status-row')['border-radius'],'var(--radius-surface)');
 assert.equal(rules('calendar-productivity')('.calendar-display-field').background,'var(--panel)');
});

test('U7 dialog and menu surfaces share corners and separate elevation, with an exact concentric inset',()=>{
 const t=tokens(':root');
 assert.deepEqual([t['--radius-large'],t['--radius-surface'],t['--radius-control']],['16px','16px','10px']);
 assert.equal(t['--popup-inset'],'calc(var(--popup-radius) - var(--radius-control) - 1px)');
 assert.equal(t['--control-border'],'1px solid var(--line)');
 assert.equal(t['--tooltip-padding'],'var(--space-2) var(--space-3)');
 assert.equal(controls('.info-tip-content').padding,'var(--tooltip-padding)');
 assert.equal(overlays('.overlay').background,'var(--overlay-scrim)');
 assert.equal(overlays('.dialog')['box-shadow'],'var(--dialog-shadow)');
 for(const s of ['.dropdown','.smart-select-content','.date-popover','.datetime-popover','.time-picker-popover','.color-picker-popover']){
  const popup=controls(s);
  assert.deepEqual([popup.background,popup['box-shadow'],popup['border-radius']],['var(--card)','var(--menu-shadow)','var(--popup-radius)']);
 }
 assert.equal(overlays('.smart-select-content')['--popup-item-radius'],'var(--radius-control)');
 assert.equal(overlays('.dropdown').padding,'var(--popup-inset)');
 assert.equal(overlays('.smart-select-option')['min-height'],'var(--popup-item-height)');
 assert.equal(overlays('.dropdown-item','(max-width:860px),(pointer:coarse)')['min-height'],'var(--control-touch-height)');
});

test('U7 keyboard highlight stays distinct from selection, including nested Radix portals and forced colors',()=>{
 const item=':is(.smart-select-option,.dropdown-item)[data-highlighted]:not([data-disabled])';
 assert.equal(overlays(':root[data-input-modality=keyboard] '+item).outline,'2px solid var(--accent-text)');
 assert.equal(overlays(':root[data-input-modality] '+item,'(forced-colors:active)').outline,'2px solid Highlight');
 assert.equal(overlays('.smart-select-option[data-state=checked]').background,'var(--active)');
 assert.equal(overlays('.dropdown-item[data-checked=true]:not([data-disabled])').color,'var(--accent-text)');
 assert.equal(controls('.shared-switch[aria-checked=true]::before').background,'var(--accent)');
 assert.equal(controls('.shared-switch[aria-checked=true]>span').background,'var(--accent-contrast)');
 const select=read('components/SmartSelect.jsx');
 assert.match(select,/useFocusScopeBranch\(node\)/);
 assert.match(select,/openSelects\.at\(-1\)!==entry[^]*?stopImmediatePropagation\(\)[^]*?isComposing[^]*?if\(!e\.repeat\)entry\.close\(\)/);
 assert.match(select,/onCloseAutoFocus=[^]*?!canRestoreFocus\.current[^]*?active\.matches/);
});

test('U7 command search maintains a scrollable result area, visible selection and a fixed footer',()=>{
 const palette=rules('command-points');
 assert.equal(palette('.command-palette>:not(.palette-results)').flex,'none');
 assert.equal(palette('.palette-results').overflow,'auto');
 assert.equal(palette('.palette-option[data-active=true]').background,'var(--accent-soft)');
 assert.equal(palette('.palette-option[data-active=true]','(forced-colors:active)').outline,'2px solid Highlight');
 assert.equal(palette('.palette-option')['border-radius'],'var(--radius-control)');
 assert.equal(palette('.command-palette .palette-option','(max-width:860px)')['min-height'],'48px');
});

function luminance(hex){
 const rgb=(hex.length===4?hex.slice(1).replace(/./g,'$&$&'):hex.slice(1)).match(/../g);
 return rgb.reduce((sum,v,i)=>{
  const n=parseInt(v,16)/255;
  return sum+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
 },0);
}
function contrast(a,b){
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

test('U7 destructive confirmations and menu labels use distinct, legible colors in both themes',()=>{
 const action=controls('button:is(.primary,.secondary).danger');
 assert.equal(action.background,'var(--danger)');
 assert.equal(action.color,'var(--bg)');
 assert.equal(overlays('.dropdown-item.danger:not([data-disabled])').color,'var(--danger)');
 for(const theme of [tokens(':root'),tokens(':root[data-theme=dark]'),tokens(':root[data-theme=system]','(prefers-color-scheme:dark)')]){
  const danger=theme['--danger'];
  assert.notEqual(danger,theme['--accent']);
  for(const key of ['--bg','--card'])assert.ok(contrast(danger,theme[key])>=4.5,key+' '+danger);
  assert.ok(contrast(theme['--text'],theme['--card'])>=4.5);
  assert.ok(contrast(theme['--accent-text'],theme['--card'])>=4.5);
 }
 assert.match(read('features/tasks/v3/TaskWorkspace.tsx'),/variant="primary" className="danger" disabled=\{busy\|\|reading\|\|!!readError\|\|snapshot\?\.viewVersion!==migrationViewPayload\.version\} onClick=\{submitSectionMigration\}>确认迁移并删除/);
 assert.match(read('platform/v3/ArchiveRestoreFields.tsx'),/className="primary danger" disabled=\{disabled\|\|!selected.length\|\|!confirm\}/);
});

test('U7 desktop and phone notifications keep their position, safe areas and undo cues',()=>{
 for(const toast of [overlays('.toast'),phone('.phone-toast')]){
  assert.deepEqual([toast.background,toast.color,toast['border-radius'],toast['box-shadow']],['var(--card)','var(--text)','var(--radius-surface)','var(--menu-shadow)']);
 }
 assert.equal(overlays('.toast').bottom,'42px');
 assert.equal(overlays('.toast')['z-index'],'80');
 assert.equal(phone('.phone-toast').bottom,'calc(84px + env(safe-area-inset-bottom))');
 assert.equal(phone('.phone-window[data-nested=true] .phone-toast').bottom,'calc(var(--space-4) + env(safe-area-inset-bottom))');
 assert.equal(phone('.phone-toast button').color,'var(--accent-text)');
 assert.equal(phone('.phone-dialog::backdrop').background,'var(--overlay-scrim)');
 const mobile=rules('features/mobile/v3/phone-settings');
 assert.equal(mobile('.phone-settings .phone-menu')['border-radius'],'var(--radius-surface)');
 assert.equal(mobile('.phone-settings .phone-menu>button[aria-pressed=true]')['border-color'],'var(--accent)');
});
