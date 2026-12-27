import {parse} from '@babel/parser';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,resolve,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const core=resolve(root,'src/core');
const v3UI=resolve(root,'src/features/tasks/v3');
const mobileUI=resolve(root,'src/features/mobile/v3');
const v3Core=resolve(core,'v3');
const v3Services=resolve(root,'src/services/v3');
const sharedV3UI=new Set(['src/ui.jsx','src/components/TypedDialog.ts','src/components/TypedControls.ts','src/design-system/Controls.jsx','src/design-system/useDialogPresence.js','src/design-system/useStudioProfile.js','src/components/SidebarRow.jsx','src/components/TaskTitle.jsx','src/components/DetailSurface.jsx','src/components/useTaskListMotion.js','src/components/useCompactLayout.js','src/features/tasks/TaskRowParts.jsx','src/features/tasks/TaskRow.jsx','src/features/tasks/TaskDetail.jsx','src/core/task-list-interaction.js','src/core/shortcuts.js','src/layouts/DesktopNav.jsx','src/layouts/WorkspaceFrame.tsx','src/task-list.jsx','src/components/TaskViewMenu.jsx','src/layouts/mobile/MobileNav.jsx','src/layouts/WorkspaceSidebar.jsx','src/layouts/SidebarSortable.jsx','src/panel-layout.jsx','src/detail-tools.jsx','src/components/DetailSection.jsx','src/components/ActivityTimeline.jsx','src/components/ChildTasks.jsx','src/components/ChecklistRow.jsx','src/features/tasks/TaskPeriod.jsx','src/components/EditableProperty.jsx','src/components/DetailNavigation.jsx','src/components/useDetailDensity.js','src/components/useDetailMotion.js','src/components/SmartSelect.jsx','src/components/TypedSelect.ts','src/components/EditableProperty.jsx','src/components/DatePicker.jsx','src/components/DateTimeControl.jsx','src/components/TimeControl.jsx','src/core/civil-reminder.ts','src/design-system/Disclosure.jsx','src/features/workspaces/GoalWorkspace.jsx','src/features/workspaces/TaskReview.jsx','src/command-palette.jsx','src/components/WorkflowRules.jsx','src/features/tasks/TaskProgress.jsx','src/components/TaskStatusSettings.jsx','src/time-blocks.jsx','src/components/WeeklyPlanner.jsx','src/core/board-settings.js','src/components/BoardParts.jsx','src/components/BoardView.jsx','src/components/CalendarGrid.jsx','src/components/CalendarYear.jsx','src/components/CalendarAgendaDrag.js','src/components/CalendarAgenda.jsx','src/core/planner-preferences.js','src/core/civil-date.ts','src/components/ProjectTimeline.jsx','src/components/SettingsLayout.jsx','src/components/ShortcutSettings.jsx','src/components/ThemeSettings.jsx','src/components/TemplateCreate.jsx','src/components/ProfessionalCapture.jsx','src/components/OrganizationWorkbench.jsx','src/components/ListIconPicker.jsx','src/components/ColorControl.jsx','src/features/workspaces/LifeSurfaces.jsx','src/features/workspaces/PlannerSurface.jsx','src/features/workspaces/CalendarSurface.jsx','src/features/workspaces/FocusQueueRows.jsx','src/components/AnimatedDetails.jsx','src/features/workspaces/StatsView.jsx','src/features/workspaces/ActivityWatchView.jsx','src/features/workspaces/WorkspaceMetrics.jsx','src/features/workspaces/ActivityHeatmap.jsx','src/components/HabitMonthGrid.jsx','src/components/HabitLifecycle.jsx','src/components/HabitRhythm.jsx','src/components/useFocusClock.js','src/core/workspace-visual.js','src/components/CalendarDisplaySettings.jsx','src/core/calendar-display.js','src/core/calendar-layer-preferences.js','src/components/BoardPresetControls.jsx','src/components/useBoardMotion.js'].map(p=>resolve(root,p)));
const approvedPureServices=new Set(['src/services/cloud-core.js','src/services/sync-durability.js'].map(p=>resolve(root,p)));
const inside=(dir,path)=>path.startsWith(dir+sep);
function walk(node,fn){
 if(!node||typeof node!=='object')return;
 if(Array.isArray(node)){for(const x of node)walk(x,fn);return}
 if(node.type)fn(node);
 for(const [k,v] of Object.entries(node))if(!['loc','start','end','comments','leadingComments','trailingComments','innerComments','tokens'].includes(k))walk(v,fn);
}
export function inspectCoreImports(source,file){
 const violations=[];
 const fail=(node,reason)=>violations.push({file:relative(root,file),line:node.loc?.start.line??1,reason});
 const ast=parse(source,{sourceType:'module',plugins:/\.[cm]?tsx?$/.test(file)?(file.endsWith('.tsx')?['typescript','jsx']:['typescript']):['jsx'],createImportExpressions:true});
 const check=(node,spec)=>{
  if(spec?.type!=='StringLiteral'){fail(node,'nonliteral module dependency');return}
  const value=spec.value;
  if(!value.startsWith('.')){fail(node,'domain code must not import external UI/runtime dependencies');return}
  const target=resolve(dirname(file),value);
  if(!inside(core,target)&&!approvedPureServices.has(target))fail(node,'domain dependency outside approved core/pure services: '+value);
 };
 walk(ast,node=>{
  if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(node.type)&&node.source)check(node,node.source);
  if(node.type==='ImportExpression')check(node,node.source);
  if(node.type==='TSImportType')check(node,node.argument??node.source);
  if(node.type==='TSImportEqualsDeclaration'&&node.moduleReference.type==='TSExternalModuleReference')check(node,node.moduleReference.expression);
  if(node.type==='CallExpression'&&(node.callee.type==='Import'||node.callee.type==='Identifier'&&node.callee.name==='require'))check(node,node.arguments[0]);
 });
 return violations;
}
// The V3 task UI is a consumer of the application port, not a second
// persistence adapter. This is a static architecture guard, not a sandbox.
export function inspectV3UIImports(source,file){
 const failures=[];
 const fail=(node,reason)=>failures.push({file:relative(root,file),line:node.loc?.start.line??1,reason});
 const ast=parse(source,{sourceType:'module',plugins:['typescript','jsx'],createImportExpressions:true});
 const check=(node,spec)=>{
  if(spec?.type!=='StringLiteral'){fail(node,'nonliteral V3 UI dependency');return}
  const value=spec.value;
  if(!value.startsWith('.')){
   if(!['react','react-dom','react-dom/client','lucide-react','@dnd-kit/core','@dnd-kit/sortable','@dnd-kit/utilities'].includes(value))fail(node,'unapproved V3 UI dependency: '+value);
   return;
  }
  const target=resolve(dirname(file),value);
  if(inside(mobileUI,file)){
   // Phone screens consume typed ports and headless task logic only.
   if(inside(mobileUI,target)||inside(v3Core,target)||target===resolve(core,'civil-date.ts'))return;
   if(inside(v3UI,target)&&target.endsWith('.ts'))return;
  }else if(inside(v3UI,target)||inside(v3Core,target)||sharedV3UI.has(target))return;
  if(target===resolve(core,'workflow.types.ts')&&node.importKind==='type')return;
  if(inside(v3Services,target)&&(node.importKind==='type'||node.exportKind==='type'||node.type==='TSImportType'))return;
  fail(node,'V3 UI must use the injected application port, not persistence or legacy data: '+value);
 };
 walk(ast,node=>{
  if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration'].includes(node.type)&&node.source)check(node,node.source);
  if(node.type==='ImportExpression')check(node,node.source);
  if(node.type==='TSImportType')check(node,node.argument??node.source);
  if(node.type==='TSImportEqualsDeclaration'&&node.moduleReference.type==='TSExternalModuleReference')check(node,node.moduleReference.expression);
  if(node.type==='CallExpression'&&(node.callee.type==='Import'||node.callee.type==='Identifier'&&node.callee.name==='require'))check(node,node.arguments[0]);
  if(node.type==='Identifier'&&['localStorage','sessionStorage','indexedDB','fetch','invoke','setData','rawEdit','setSystemData'].includes(node.name))fail(node,'direct V3 UI storage or legacy write path: '+node.name);
 });
 return failures;
}
// A migrated feature must render the original presentation, not a parallel
// V3 DOM. Keep the restriction specific until each remaining feature migrates.
export function inspectSharedBoardAdapter(source,file){
 const failures=[],ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']});
 let renders=0;
 walk(ast,node=>{
  if(node.type==='JSXOpeningElement'){
   if(node.name.type==='JSXIdentifier'&&node.name.name==='OriginalBoard')renders++;
   else failures.push({file:relative(root,file),line:node.loc?.start.line??1,reason:'migrated V3 board must render only the original BoardView'});
  }
 });
 const importsOriginal=ast.program.body.some(n=>n.type==='ImportDeclaration'&&n.source.value==='../../../components/BoardView.jsx'&&n.specifiers.some(s=>s.type==='ImportSpecifier'&&s.imported.name==='BoardView'));
 if(!importsOriginal||renders!==1)failures.push({file:relative(root,file),line:1,reason:'migrated V3 board must import and render exactly one original BoardView'});
 return failures;
}
export function checkAgentContracts(){
 const violations=[];
 const scan=(dir,inspect)=>{for(const ent of readdirSync(dir,{withFileTypes:true})){
  const path=resolve(dir,ent.name);
  if(ent.isSymbolicLink()){violations.push({file:relative(root,path),line:1,reason:'symlink not allowed in core'});continue}
  if(ent.isDirectory())scan(path,inspect);
  else if(/\.[cm]?[jt]sx?$/.test(ent.name)){violations.push(...inspect(readFileSync(path,'utf8'),path))}
 }};
 scan(core,inspectCoreImports);scan(v3UI,inspectV3UIImports);scan(mobileUI,inspectV3UIImports);
 const board=resolve(v3UI,'BoardWorkspace.tsx');violations.push(...inspectSharedBoardAdapter(readFileSync(board,'utf8'),board));
 return violations;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const failures=checkAgentContracts();
 for(const f of failures)console.error(f.file+':'+f.line+' '+f.reason);
 if(failures.length)process.exitCode=1;else console.log('Domain import boundaries passed');
}
