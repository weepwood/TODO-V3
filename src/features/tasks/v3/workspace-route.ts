import type {PlanningMode} from '../../../core/v3/planning.ts';
import {moduleNames,planningNames,type ModuleKind} from './workspace-metadata.ts';

const standalone={
 tasks:'任务',smart:'智能清单',goals:'目标管理',report:'任务回顾',workflow:'自动化工作台',activity:'活动分析'
} as const;
const planningVisual={
 month:'calendar',week:'calendar',day:'planner',timeline:'timeline',board:'board',matrix:'matrix'
} as const satisfies Record<PlanningMode,string>;

export type WorkspaceKey=keyof typeof standalone | `planning:${PlanningMode}` | `module:${ModuleKind}`;
type WorkspaceLoader='smart'|'activity'|'workflow'|'statistics'|'business'|'timeline'|'planning';
type WorkspaceRoute=Readonly<{
 key:WorkspaceKey;title:string;visualModule:string;quiet:boolean;loader:WorkspaceLoader|null;
 module:ModuleKind|null;planning:PlanningMode|null;
}>;

// Keep this table free of UI imports: navigation must not pull lazy pages into the shell.
const routes=new Map<string,WorkspaceRoute>();
for(const key of Object.keys(standalone) as (keyof typeof standalone)[]){
 routes.set(key,{key,title:standalone[key],visualModule:key,quiet:true,module:null,planning:null,
  loader:key==='activity'||key==='workflow'||key==='smart'?key:null});
}
for(const planning of Object.keys(planningNames) as PlanningMode[]){
 const key=`planning:${planning}` as const;
 routes.set(key,{key,planning,module:null,title:planningNames[planning],visualModule:planningVisual[planning],
  quiet:planning!=='timeline',loader:planning==='timeline'?'timeline':'planning'});
}
for(const module of Object.keys(moduleNames) as ModuleKind[]){
 const key=`module:${module}` as const;
 routes.set(key,{key,module,planning:null,title:moduleNames[module],visualModule:module==='habit'?'habits':module,
  quiet:module!=='calendar'&&module!=='redemption',loader:module==='stats'?'statistics':'business'});
}

export function resolveWorkspaceRoute(key:string):WorkspaceRoute|null{
 return routes.get(key)??null;
}
export const tasksRoute=routes.get('tasks')!;
