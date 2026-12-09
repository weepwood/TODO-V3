import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,newTask} from '../src/core/domain.js';
import {normalizeCalendarLayers,readCalendarLayers,calendarLayerKind,calendarHistoryEvents} from '../src/core/calendar-layers.js';
import {CALENDAR_LAYERS_KEY,saveCalendarLayers} from '../src/core/calendar-layer-preferences.js';
import {calendarEventMatches,calendarDensity} from '../src/core/calendar-projection.js';
const bounds={start:'2028-02-01',end:'2028-03-01'},at=new Date(2028,1,29,12).toISOString();
function seed(){
 const data=initialState();
 data.tasks=[{...newTask('完成任务','work','2028-02-01','a'),status:'completed',completedAt:at,tags:['tag']},{...newTask('删除任务','work','2028-02-01','b'),status:'completed',completedAt:at,deletedAt:at},newTask('待办','personal','2028-02-29','c')];
 data.habits=[{id:'h',name:'阅读',days:['2028-02-29','2028-02-29','2028-03-01'],weeklyGoal:7}];
 data.sessions=[{id:'s1',taskId:'a',startedAt:at,seconds:1500,mode:'focus'},{id:'s2',taskId:null,startedAt:at,seconds:32,mode:'stopwatch'},{id:'s3',taskId:'a',startedAt:at,seconds:300,mode:'break'},{id:'s4',taskId:'a',startedAt:'bad',seconds:60,mode:'focus'}];
 return data;
}
test('旧默认保留计划图层，历史默认关闭，独立开关及坏配置安全',()=>{
 const defaults=normalizeCalendarLayers(null);
 assert.deepEqual(defaults,{task:true,period:true,deadline:true,external:true,forecast:false,completed:false,habit:false,focus:false});
 assert.deepEqual(readCalendarLayers({getItem:()=>'{bad'}),defaults);
 assert.equal(normalizeCalendarLayers({task:false,focus:true,habit:'true'}).habit,false);
 assert.equal(calendarHistoryEvents(seed(),bounds,defaults).events.length,0);
});
test('完成日期、达标日和开始日累计专注，历史标记只读且不制造时段',()=>{
 const data=seed(),before=JSON.stringify(data),layers=normalizeCalendarLayers({completed:true,habit:true,focus:true});
 const {events,truncated}=calendarHistoryEvents(data,bounds,layers);
 assert.deepEqual(events.map(calendarLayerKind),['completed','habit','focus','focus']);
 assert.equal(events.every(e=>e.start==='2028-02-29'&&e.allDay&&!e.editable&&!e.startEditable&&!e.durationEditable&&!e.end),true);
 assert.equal(events[2].extendedProps.seconds,1500);assert.match(events[3].title,/32 秒/);
 assert.equal(calendarDensity(events,2028).get('2028-02-29'),4);assert.deepEqual(truncated,[]);
 assert.equal(JSON.stringify(data),before);
});
test('清单标签筛选只含关联任务，单层选择与容量提示不丢失其他层',()=>{
 const data=seed(),layers=normalizeCalendarLayers({completed:true,habit:true,focus:true});
 const owners=new Map(data.tasks.map(t=>[t.id,t])),filter={kind:'all',listId:'work',tagId:'tag'};
 const {events}=calendarHistoryEvents(data,bounds,layers,{filter,owners});
 assert.deepEqual(events.map(calendarLayerKind),['completed','focus']);
 assert.ok(events.every(e=>calendarEventMatches(e,filter,owners)));
 const limited=calendarHistoryEvents(data,bounds,layers,{maxRows:1});
 assert.deepEqual(limited.truncated,['focus']);assert.equal(limited.events.length,3);
 assert.equal(calendarHistoryEvents(data,bounds,layers,{filter:{kind:'habit'}}).events.length,1);
 assert.equal(calendarHistoryEvents(data,null,layers).events.length,0);
});

test('图层选择持久化、失败保留原配置且拒绝无效开关',()=>{
 const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const original=normalizeCalendarLayers({forecast:true});
 const next=saveCalendarLayers(storage,original,'period',false);
 assert.equal(next.period,false);assert.equal(next.forecast,true);assert.equal(original.period,true);
 assert.deepEqual(readCalendarLayers(storage),next);
 assert.equal(saveCalendarLayers(storage,next,'unknown',true),null);
 assert.equal(saveCalendarLayers(storage,next,'period','true'),null);
 assert.equal(saveCalendarLayers({...storage,setItem(){throw Error('quota')}},next,'period',true),null);
 assert.deepEqual(JSON.parse(values.get(CALENDAR_LAYERS_KEY)),next);
});
