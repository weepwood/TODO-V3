import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleNames,planningNames} from '../src/features/tasks/v3/workspace-metadata.ts';
import {resolveWorkspaceRoute} from '../src/features/tasks/v3/workspace-route.ts';

test('each standalone surface resolves to the right title, loader and visual identity',()=>{
 for(const [key,title,loader] of [['tasks','任务',null],['report','任务回顾',null],['goals','目标管理',null],['smart','智能清单','smart'],['workflow','自动化工作台','workflow'],['activity','活动分析','activity']]){
  assert.deepEqual(resolveWorkspaceRoute(key),{key,title,loader,visualModule:key,planning:null,module:null,quiet:true});
 }
});

test('planning and business keys retain split loaders, toolbar density and visual aliases',()=>{
 const aliases={month:'calendar',week:'calendar',day:'planner',habit:'habits'};
 for(const [planning,title] of Object.entries(planningNames)){
  const key='planning:'+planning;
  assert.deepEqual(resolveWorkspaceRoute(key),{key,title,planning,module:null,visualModule:aliases[planning as keyof typeof aliases]??planning,loader:planning==='timeline'?'timeline':'planning',quiet:planning!=='timeline'});
 }
 for(const [module,title] of Object.entries(moduleNames)){
  const key='module:'+module;
  assert.deepEqual(resolveWorkspaceRoute(key),{key,title,module,planning:null,visualModule:aliases[module as keyof typeof aliases]??module,loader:module==='stats'?'statistics':'business',quiet:!['calendar','redemption'].includes(module)});
 }
});

test('unknown keys cannot navigate by prefix or prototype inheritance',()=>{
 for(const key of ['','module:','planning:','stats','planning:stats','module:day','planning:toString','__proto__','module:constructor','activity:foo'])assert.equal(resolveWorkspaceRoute(key),null);
});
