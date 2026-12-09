import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newTask} from '../src/core/domain.js';
import {normalizeTimelinePreferences} from '../src/core/project-timeline.js';
import {normalizeTimelineView,normalizeTimelinePresets,saveTimelinePreset,matchesTimelineView,BUILTIN_TIMELINE_VIEWS,MAX_TIMELINE_PRESETS} from '../src/core/timeline-view-presets.js';
import {projectOverview} from '../src/core/timeline-overview.js';
test('预设只保存显示配置，旧配置兼容，标记及当前数据不被覆盖',()=>{
 const marks=[{taskId:'a',date:'2028-02-29'}],base=normalizeTimelinePreferences({milestones:marks,scale:'week',zoom:130,completed:true});
 const rows=saveTimelinePreset([],{id:'x',name:' 项目 ',view:base});assert.equal(rows[0].name,'项目');
 assert.equal('milestones' in rows[0].view,false);assert.equal('presets' in rows[0].view,false);
 assert.deepEqual(normalizeTimelinePreferences({...base,...BUILTIN_TIMELINE_VIEWS[0].view,presets:rows}).milestones,marks);
 assert.equal(matchesTimelineView(base,rows[0].view),true);
 assert.equal(saveTimelinePreset(rows,{id:'y',name:'项目',view:base}),rows);
 const rename=saveTimelinePreset(rows,{...rows[0],name:'新名称'});assert.deepEqual(rename[0].view,rows[0].view);
 const updated=saveTimelinePreset(rename,{...rename[0],view:{scale:'month',zoom:200}});assert.equal(updated[0].view.zoom,160);
 assert.equal(normalizeTimelinePresets([rows[0],rows[0],{id:'z',name:'坏',view:[]}]).length,1);
 const full=Array.from({length:MAX_TIMELINE_PRESETS},(_,i)=>({id:String(i),name:String(i),view:normalizeTimelineView(null)}));
 assert.equal(saveTimelinePreset(full,{id:'new',name:'new',view:{}}),full);
});
test('完成率与工时加权进度分开，明确覆盖率，排除跳过与删除',()=>{
 const t=(id,p)=>({...newTask(id,'work','',id),...p});
 const tasks=[t('a',{status:'completed',duration:60}),t('b',{stage:'doing',duration:120,manualProgress:25}),t('c',{duration:30}),t('d',{duration:0,manualProgress:100}),t('s',{status:'skipped'}),t('x',{deletedAt:'2028-02-29T00:00:00Z'}),t('o',{listId:'personal',status:'completed'})];
 const r=projectOverview(tasks,{scope:'work'});assert.deepEqual(r,{total:4,completed:1,doing:1,todo:2,estimated:3,estimatedMinutes:210,covered:2,coveredMinutes:180,weightedProgress:50,completion:25,progressLow:null,progressHigh:null});
 assert.equal(projectOverview(tasks,{scope:'work',progress:false}).weightedProgress,null);
 assert.equal(projectOverview([]).completion,null);assert.equal(projectOverview(tasks,{scope:'work'}).total,4);
});

test('完整预计工时的进度上下界保留未知，不把未知作为实际零进度',()=>{
 const tasks=[{id:'a',listId:'work',status:'completed',duration:30},{id:'b',listId:'work',status:'pending',duration:60,manualProgress:50},{id:'c',listId:'work',status:'pending',duration:30}];
 const r=projectOverview(tasks,{scope:'work'});
 assert.equal(r.weightedProgress,66);assert.equal(r.progressLow,50);assert.equal(r.progressHigh,75);
 assert.equal(projectOverview(tasks,{progress:false}).progressLow,null);
 assert.equal(projectOverview([...tasks,{id:'d',status:'pending',duration:0}]).progressHigh,null);
});
