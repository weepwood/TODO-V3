import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ListDefaults} from '../src/components/ListDefaults.jsx';
import {ListIconPicker} from '../src/components/ListIconPicker.jsx';
import {validListIcon} from '../src/core/list-appearance.ts';
import {validListAppearance,validateCommand} from '../src/core/v3/contracts.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {readCaptureDefaults,saveCaptureDefaults,TASK_DEFAULTS_KEY} from '../src/features/tasks/v3/task-defaults.ts';

const id=n=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const list={id:id(1),name:'合成清单',sections:[{id:id(2),name:'阅读'}]};
const defaults={duration:85,priority:2,points:-9,date:'tomorrow',reminderTime:'13:45',sectionId:id(2)};
function panel(sectionId,captureOnly=true){
 const viewPrefs={taskDefaults:{[list.id]:{...defaults,sectionId}}};
 return renderToStaticMarkup(createElement(ListDefaults,{lists:[list],viewPrefs,captureOnly}));
}

test('清单默认属性展示六个字段，失效分组不能伪装成已选择未分组',()=>{
 const valid=panel(id(2)),missing=panel(id(3)),none=panel(null);
 for(const label of ['默认预计分钟','默认优先级','默认积分','默认计划日期','默认提醒时间','默认分组']){
  assert.ok(valid.includes('aria-label="'+label+'"'),label);
 }
 assert.ok(valid.includes('data-value="'+id(2)+'"'));
 assert.match(none,/aria-label="默认分组"[^>]*data-value="none"/);
 assert.match(missing,/aria-label="默认分组"[^>]*data-value=""/);
 assert.match(missing,/role="alert"[^>]*>默认分组已失效/);
 assert.ok(!missing.includes(id(3)));
 for(const html of [valid,none,panel(id(3),false)])assert.doesNotMatch(html,/默认分组已失效/);
});

test('仅清除失效分组，保留其他默认值、旧清单原文和扩展字段，整项重置仅影响目标清单',()=>{
 const prefs=memoryPreferences(),other={priority:1,legacy:'keep'};
 prefs.setItem(TASK_DEFAULTS_KEY,JSON.stringify({[list.id]:{...defaults,extra:1},[id(4)]:other}));
 const current=readCaptureDefaults(prefs);
 const next=saveCaptureDefaults(prefs,list.id,{...current[list.id],sectionId:null},current);
 const {sectionId,...rest}=defaults;
 assert.deepEqual(next[list.id],rest);
 assert.deepEqual(JSON.parse(prefs.getItem(TASK_DEFAULTS_KEY)),{[list.id]:{...rest,extra:1},[id(4)]:other});
 saveCaptureDefaults(prefs,list.id,null,next);
 assert.deepEqual(JSON.parse(prefs.getItem(TASK_DEFAULTS_KEY)),{[id(4)]:other});
 assert.equal(readCaptureDefaults(prefs)[id(4)].duration,30);
});

test('目录重读前拒绝用旧表单覆盖另一页修改的同一清单，其他清单的更新可保留',()=>{
 const prefs=memoryPreferences();
 const opened=saveCaptureDefaults(prefs,list.id,defaults);
 saveCaptureDefaults(prefs,id(4),{priority:3});
 const changed=saveCaptureDefaults(prefs,list.id,{...defaults,priority:1},opened);
 assert.equal(changed[id(4)].priority,3);
 const raw=prefs.getItem(TASK_DEFAULTS_KEY);
 for(const patch of [null,{...defaults,sectionId:null}]){
  assert.throws(()=>saveCaptureDefaults(prefs,list.id,patch,opened),/默认属性已变化/);
  assert.equal(prefs.getItem(TASK_DEFAULTS_KEY),raw);
 }
});

test('默认属性容错读取不授权覆盖损坏数据、超额目录或读取失败的偏好',()=>{
 const prefs=memoryPreferences();
 for(const raw of ['{','null','[]','false',JSON.stringify(Object.fromEntries(Array.from({length:10001},(_,n)=>[id(n),{priority:1}])))]){
  prefs.setItem(TASK_DEFAULTS_KEY,raw);
  assert.doesNotThrow(()=>readCaptureDefaults(prefs));
  assert.throws(()=>saveCaptureDefaults(prefs,list.id,defaults));
  assert.equal(prefs.getItem(TASK_DEFAULTS_KEY),raw);
 }
 let writes=0;
 assert.throws(()=>saveCaptureDefaults({getItem(){throw Error('unavailable')},setItem(){writes++}},list.id,null),/unavailable/);
 assert.equal(writes,0);
});

test('原版允许组合 Emoji，V3 选择器与写命令只接受预设 Emoji',()=>{
 const custom='emoji:👩‍💻',color='#6784da';
 const picker=allowCustom=>renderToStaticMarkup(createElement(ListIconPicker,{value:'emoji:📚',allowCustom,color}));
 assert.ok(validListIcon(custom));
 assert.match(picker(true),/自定义 Emoji/);
 assert.doesNotMatch(picker(false),/自定义 Emoji/);
 const command=icon=>({type:'list.appearance',id:list.id,baseRevision:'1',appearance:{color,icon}});
 validateCommand(command('emoji:📚'));
 for(const icon of [custom,'emoji:📚📚','icon:unknown']){
  assert.equal(validListAppearance({color,icon}),false);
  assert.throws(()=>validateCommand(command(icon)),/invalid list appearance/);
 }
});
