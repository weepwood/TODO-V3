import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const src=new URL('../src/',import.meta.url),read=f=>readFileSync(new URL(f,src),'utf8');
test('legacy sheets do not own common search and stepper geometry',()=>{
 const legacy=readdirSync(src).filter(f=>f.endsWith('.css')).map(read).join('\n');
 for(const old of [/\.palette-search\s*\{/,/\.ledger-search\s*\{[^}]*\bdisplay\s*:/,/\.number-control\s*\{[^}]*\bdisplay\s*:/,/\.time-control\s*\{[^}]*\bdisplay\s*:/,/\.calendar-agenda>input\s*\{/,/\.field input\s*[,{}]/,/\.detail-content label (?:input|select)\s*[,{}]/])assert.doesNotMatch(legacy,old);
 const controls=read('design-system/controls.css');
 assert.match(controls,/\.number-control,\.time-control\{display:flex/);
 assert.match(controls,/\.shared-search\{display:flex/);
});

test('popup surface and lifecycle have one shared owner',()=>{
 const legacy=readdirSync(src).filter(f=>f.endsWith('.css')).map(read).join('\n');
 assert.doesNotMatch(legacy,/@keyframes ui-pop-(?:in|out)/);
 assert.doesNotMatch(legacy,/animation:\s*ui-pop-(?:in|out)/);
 const controls=read('design-system/controls.css'),tokens=read('design-system/tokens.css');
 assert.match(controls,/\.smart-select-content,\.dropdown,\.date-popover,\.datetime-popover,\.time-picker-popover,\.color-picker-popover\{border:var\(--control-border\)/);
 assert.match(controls,/animation:ui-pop-in var\(--motion-popup\)/);
 assert.match(tokens,/--motion-exit:140ms/);
 assert.match(tokens,/data-preview-density=compact\]\{--control-height:32px\}/);
});

// Base geometry has a single owner. Contextual feature and material selectors
// remain allowed, but must not reintroduce the historical exact base selectors.
test('workbench heading, quick capture and inspector base rules have named owners',()=>{
 const base=':is(.v2,.v3-shell) ',mobile=':is(.v2,.v3-shell).compact-mobile ';
 const groups=[
  ['shell-design.css',[[base+'.heading',2],[base+'.heading h1',1],[mobile+'.heading',1]]],
  ['selection-detail.css',[[base+'.quick-add',2],[base+'.quick-add:focus-within',1],[mobile+'.quick-add',1]]],
  ['detail-sections.css',[[base+'.detail-content',1],[base+'.detail-content .field',1],[base+'.detail-group',1],[base+'.detail-title',1],[mobile+'.detail-content',1]]]
 ];
 const files=readdirSync(src).filter(f=>f.endsWith('.css'));
 for(const [owner,selectors] of groups)for(const [selector,count] of selectors){
  const escaped=[...selector].map(c=>'.()[]{}+?^$|*'.includes(c)?String.fromCharCode(92)+c:c).join('');
  for(const file of files){
   const matches=[...read(file).matchAll(new RegExp('(?:^|[{}])\\s*'+escaped+'\\s*\\{','gm'))].length;
   assert.equal(matches,file===owner?count:0,file+' / '+selector);
  }
 }
});


test('V3 stylesheet manifest preserves a single ordered entry point and named feature owners',()=>{
 const dir='features/tasks/v3/',entry=read(dir+'task-workspace.css');
 const names=[...entry.matchAll(/@import "\.\/styles\/([^"]+)";/g)].map(m=>m[1]);
 assert.deepEqual(names,['foundation.css','inspector.css','task-shell.css','life-workspaces.css','planning.css','analysis.css','settings-workflows.css','template-cards.css','navigation-motion.css','secondary-workspaces.css','workspace-controls.css','planning-agenda.css','editorial-task-canvas.css']);
 assert.deepEqual([...names].sort(),readdirSync(new URL(dir+'styles/',src)).filter(f=>f.endsWith('.css')).sort());
 const sheets=Object.fromEntries(names.map(name=>[name,read(dir+'styles/'+name)]));
 const all=Object.values(sheets).join('\n');
 for(const s of Object.values(sheets))assert.doesNotMatch(s,/@import|@keyframes ui-pop-(?:in|out)|animation:\s*ui-pop-(?:in|out)/);
 const exclusive=[
  ['inspector.css','.v3-reminder-row{'],
  ['planning.css','.v3-calendar-surface{'],
  ['planning.css','.property-popover.v3-calendar-options{'],
  ['planning.css','.v3-calendar-options .v3-calendar-layer-options{'],
  ['planning-agenda.css','.v3-agenda-drag{'],
  ['planning-agenda.css','.v3-shell .planner .v3-today-overview{'],
  ['planning.css','.v3-shell .v3-planning .board-card-meta>span{'],
  ['task-shell.css','.v3-plan-row>.task-check::before,'],
  ['navigation-motion.css','.navigation-indicator{'],
  ['secondary-workspaces.css','.v3-workspace-state{'],
  ['life-workspaces.css','.v3-habit-toolbar{'],
  ['editorial-task-canvas.css','.v3-task-view-identity{']
 ];
 for(const [owner,selector] of exclusive)for(const [name,css] of Object.entries(sheets))assert.equal(css.includes(selector),name===owner,name+' / '+selector);
 assert.equal(all.split('.v3-shell .planner .v3-today-overview{').length-1,1);
 assert.doesNotMatch(all,/\.planner-overview\b/);
 assert.equal(all.split('.v3-calendar-options .v3-calendar-layer-options{').length-1,1);
 assert.match(sheets['planning.css'],/\.v3-calendar-options>:is\(\.ghost,div,p,\.calendar-display-trigger\)\{grid-column:1\/-1\}/);
 assert.match(sheets['planning.css'],/\.v3-calendar-options \.v3-calendar-layer-options\{\s*display:grid;\s*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('raw form rules explicitly exclude shared compound control interiors',()=>{
 const guard=':is(.date-control,.time-control,.number-control,.shared-search) input';
 for(const f of ['design-system/overlays.css','features/tasks/v3/styles/foundation.css']){
  const css=read(f);
  assert.ok(css.includes(guard),f);
 }
 const v3=read('features/tasks/v3/styles/foundation.css');
 assert.doesNotMatch(v3,/\.v3-form input:not\(\[type=checkbox\]\),/);
 const overlay=read('design-system/overlays.css');
 assert.match(overlay,/\[data-dialog-layout=structured\]/);
});

test('V3 feature dialogs use the typed facade and no private modal casts',()=>{
 const dir='features/tasks/v3/',files=readdirSync(new URL(dir,src)).filter(f=>f.endsWith('.tsx'));
 for(const file of files){
  const source=read(dir+file);
  assert.doesNotMatch(source,/import\s*\{[^}]*\bModal\b[^}]*\}\s*from ['"]\.\.\/\.\.\/\.\.\/ui\.jsx['"]/);
  assert.doesNotMatch(source,/Modal as unknown as ComponentType/);
 }
 assert.match(read('components/TypedDialog.ts'),/SharedDialog=Modal as unknown as ComponentType<DialogProps>/);
});


test('application and fixture entries share one ordered global style manifest',()=>{
 const entry=read('app-styles.js'),names=[...entry.matchAll(/import '\.\/([^']+\.css)';/g)].map(m=>m[1]);
 assert.equal(names.length,28);assert.equal(new Set(names).size,names.length);
 assert.deepEqual(names.slice(0,3),['design-system/tokens.css','styles.css','design-system/overlays.css']);
 assert.deepEqual(names.slice(-3),['design-system/controls.css','design-system/glisse-theme.css','design-system/native-appearance.css']);
 for(const name of names)assert.ok(read(name).length>0,name);
 for(const path of ['main.jsx','v3-entry.jsx','../tests/v3/ui-entry.tsx']){
  const source=read(path);assert.equal([...source.matchAll(/import '[^']*app-styles\.js';/g)].length,1,path);
  assert.doesNotMatch(source,/import ['"](?:\.\/|\.\.\/\.\.\/src\/)[^'"]+\.css['"]/);
 }
});

test('base breadcrumb, inspector field sizing and board select geometry do not regain redundant owners',()=>{
 assert.doesNotMatch(read('product-ui.css'),/\.compact-mobile \.breadcrumb\{display:none\}/);
 assert.match(read('shell-design.css'),/\.compact-mobile \.breadcrumb\{display:none\}/);
 assert.match(read('workbench-interactions.css'),/\.detail-content \.field>:last-child\{justify-self:stretch\}/);
 assert.match(read('business-views.css'),/\.board-task-card \.smart-select-trigger\{font-size:var\(--control-font\)\}/);
 assert.doesNotMatch(read('visual-system.css'),/\.board-task-card \.smart-select-trigger\{/);
});


test('picker and action primitive base styles live in the shared owners',()=>{
 const product=read('product-ui.css'),workspace=read('workspace-ui.css'),controls=read('design-system/controls.css'),overlays=read('design-system/overlays.css');
 assert.doesNotMatch(product,/\.smart-select-(?:option|content|viewport|check|scroll|chevron)\s*\{/);
 assert.doesNotMatch(product,/\.smart-select-trigger\s*\{min-height:/);
 assert.doesNotMatch(workspace,/\.datetime-trigger\s*\{min-height:/);
 assert.match(controls,/\.smart-select-chevron\{display:block;color:var\(--muted\);flex:none\}/);
 assert.match(overlays,/\.smart-select-option\[data-state=checked\]\{background:var\(--active\);color:var\(--accent-text\);font-weight:550\}/);
 assert.match(controls,/button\.primary,button\.secondary,button\.ghost,button\.outline-action\):not\(\.todo-glass-action\)>svg\{display:block;flex:none\}/);
 assert.doesNotMatch(read('features/tasks/v3/styles/workspace-controls.css'),/\.v3-shell :is\(button\.primary,button\.secondary/);
});

test('V3 date, time and search adapters use one typed primitive facade',()=>{
 const dir='features/tasks/v3/',files=readdirSync(new URL(dir,src)).filter(f=>f.endsWith('.tsx'));
 for(const file of files)assert.doesNotMatch(read(dir+file),/(?:DateControl|DateTimeControl|TimeControl|SearchField|DraftNumberField) as unknown as ComponentType/,file);
 const typed=read('components/TypedControls.ts');
 for(const primitive of ['SharedDateControl','SharedDateTimeControl','SharedTimeControl','SharedDraftNumber','SharedSearch','SharedSegment','SharedAction','SharedCheck'])assert.ok(typed.includes('export const '+primitive),primitive);
});

test('raw form rules do not style file, range, or hidden inputs as text fields',()=>{
 for(const f of ['design-system/overlays.css','features/tasks/v3/styles/foundation.css']){
  assert.match(read(f),/\[type=hidden\],\[type=range\],\[type=file\]/,f);
 }
});


test('stable field feedback has a persistent in-flow header and accessible description',()=>{
 const component=read('design-system/FieldFeedback.jsx'),css=read('design-system/controls.css');
 assert.match(component,/layout==='stable'/);
 assert.match(component,/className="field-stable-head"/);
 assert.match(component,/className="field-stable-message" aria-live=/);
 assert.match(component,/htmlFor=\{controlId\}/);
 assert.match(component,/'aria-describedby'/);
 assert.match(css,/\.field-stable-head\{[^}]*min-height:calc\(var\(--font-caption\)\*3\)/);
 assert.doesNotMatch(css,/\.field-stable(?:-head|-message)?\{[^}]*position:absolute/);
 assert.doesNotMatch(css,/\.field-stable-message[^{}]*\{[^}]*text-overflow:ellipsis/);
 assert.match(read('features/tasks/v3/BusinessWorkspace.tsx'),/numericError\|\|!name.trim\(\)/);
});


test('surface rhythm, metric scale and icon slots resolve through semantic tokens',()=>{
 const tokens=read('design-system/tokens.css'),analysis=read('features/tasks/v3/styles/analysis.css'),business=read('business-design.css');
 for(const name of ['card-padding','card-compact-padding','card-gap','metric-padding','metric-font','icon-control','icon-caption','nav-icon-slot','icon-tile','icon-tile-glyph','compound-touch-height'])assert.match(tokens,new RegExp('--'+name+':'));
 assert.match(analysis,/padding:var\(--metric-padding\)/);
 assert.doesNotMatch(analysis,/metric-cards>div>strong\{[^}]*font-size:/);
 assert.match(business,/\.metric-cards>div>strong\{font-size:var\(--metric-font\)/);
 assert.match(read('features/tasks/v3/styles/template-cards.css'),/padding:var\(--card-padding\);gap:var\(--card-gap\)/);
 assert.match(read('selection-detail.css'),/\.sidebar-row-icon\{[^}]*width:var\(--nav-icon-slot\)/);
 assert.doesNotMatch(read('features/tasks/v3/styles/workspace-controls.css'),/\.nav-row>\.sidebar-row-icon/);
 assert.doesNotMatch(read('features/tasks/v3/styles/task-shell.css'),/\.task-row\{[^}]*min-height:/);
 assert.doesNotMatch(business,/\.workspace-actions \.date-control>:is\(input,\.date-trigger\)/);
});


test('retired inspector and shortcut classes do not return as stylesheet branches',()=>{
 const retired=['detail-kicker','task-shortcut-hint','stat-note','points-hint','detail-tags-notes','task-shortcuts','detail-field-grid','batch-capture-trigger','detail-facts','detail-summary-stack','detail-note-summary','property-edit-hint','timeline-caption','pomodoro-segment-labels','markdown-bullet','note-url','detail-section-head','calendar-display-settings','smart-select-item'];
 const re=new RegExp('\\.(?:'+retired.join('|')+')(?![\\w-])');
 const sheets=readdirSync(src,{recursive:true}).filter(f=>f.endsWith('.css'));
 for(const file of sheets)assert.doesNotMatch(read(file),re,file);
});

test('statistic panel visibility is semantic, retains state and has a single hidden guard',()=>{
 const stats=read('features/workspaces/StatsView.jsx'),analysis=read('features/tasks/v3/styles/analysis.css');
 assert.match(stats,/const panelHidden=section=>!!source&&panel!==section/);
 for(const panel of ['overview','activity','points'])assert.ok(stats.includes("hidden={panelHidden('"+panel+"')}"));
 assert.doesNotMatch(analysis,/\[data-analysis-panel=/);
 assert.match(read('features/workspaces/WorkspaceMetrics.jsx'),/hidden=\{hidden\}/);
 assert.match(read('points-stats.jsx'),/hidden=\{hidden\}/);
 assert.match(read('business-design.css'),/\.stats>\[hidden\]\{display:none!important\}/);
 assert.match(read('components/settings-layout.css'),/\.settings-section\[hidden\]\{display:none!important\}/);
 assert.doesNotMatch(read('features/tasks/v3/styles/settings-workflows.css'),/\.settings-section\[hidden\]/);
});


test('habit calendar and agenda rows have one shared presentation owner',()=>{
 const month=read('components/HabitMonthGrid.jsx'),agenda=read('components/CalendarAgenda.jsx');
 assert.match(month,/export function HabitMonthNavigation/);
 assert.match(month,/className="quantity-month-grid"/);
 for(const file of ['components/CheckHabitMonth.jsx','components/QuantityHabit.jsx','features/tasks/v3/BusinessWorkspace.tsx']){
  const code=read(file);
  assert.match(code,/<HabitMonthNavigation\b/,file);
  assert.match(code,/<HabitMonthGrid\b/,file);
  assert.doesNotMatch(code,/className="quantity-month-(?:nav|grid)"/,file);
 }
 assert.match(agenda,/className="agenda-task"/);
 for(const file of ['calendar.jsx','features/tasks/v3/PlanningAgenda.tsx']){
  const code=read(file);
  assert.match(code,/<CalendarAgendaHeader\b/,file);
  assert.match(code,/<CalendarAgendaRow\b/,file);
  assert.doesNotMatch(code,/className="agenda-(?:task|title)"/,file);
 }
});
