import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const opened=(p,title)=>button(p,'查看「'+title+'」');
const settled=p=>p.locator('.phone-app main[aria-busy="false"]').waitFor();
const hideDialog=p=>p.locator('dialog[open]').waitFor({state:'hidden'});

test('独立手机工作区在横竖屏和宽窗口保持同一个入口，触控目标与文档宽度正确',()=>localWorkspace(async(p,engine)=>{
 const root=await p.locator('.phone-app').elementHandle();
 await opened(p,'整理今天的任务').waitFor();
 assert.equal(await p.locator('.v3-workspace,.task-body,.details,.sidebar').count(),0);
 assert.equal(await p.locator('.phone-task').count(),6);
 const summary=p.locator('.phone-summary[aria-label="今天概览"]');
 await summary.waitFor();
 assert.deepEqual(await summary.locator('dt').allTextContents(),['待办','预计时长','逾期']);
 assert.deepEqual(await summary.locator('dd').allTextContents(),['6','230 分钟','1']);
 await opened(p,'检查 V3 索引性能').getByText('1/3 检查项',{exact:true}).waitFor();
 assert.equal(await p.locator('.phone-edge .phone-late').count(),1);
 const dock=p.getByRole('navigation',{name:'手机导航'});
 assert.deepEqual(await dock.locator('button:has(svg)').allTextContents(),['今天','清单','日历','更多','']);
 assert.equal(await dock.locator('[aria-current=page]').textContent(),'今天');
 for(const [width,height] of [[320,568],[390,844],[844,390],[768,960],[1024,768],[1440,1000]]){
  await p.setViewportSize({width,height});
  const metrics=await root.evaluate(async node=>{
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const bad=[...node.querySelectorAll('button')].filter(el=>{
    const box=el.getBoundingClientRect();
    return box.width<44||box.height<44||box.left<0||box.right>innerWidth+1;
   }).map(el=>el.ariaLabel||el.textContent);
   const dock=node.querySelector('nav').getBoundingClientRect(),main=node.querySelector('.phone-scroll');
   const add=node.querySelector('.phone-add'),fab=add.getBoundingClientRect();
   if(Math.abs(fab.left+fab.width/2-dock.left-dock.width/2)>1||!add.contains(document.elementFromPoint(fab.x+fab.width/2,fab.y+fab.height/2)))bad.push('添加任务');
   return {bad,connected:node.isConnected,overflow:Math.max(document.documentElement.scrollWidth-innerWidth,main.scrollWidth-main.clientWidth),
    bottom:Math.round(innerHeight-dock.bottom),covered:main.getBoundingClientRect().bottom>dock.top+.5};
  });
  assert.deepEqual(metrics,{bad:[],connected:true,overflow:0,bottom:0,covered:false},engine+' '+width+' '+JSON.stringify(metrics));
 }
 await button(p,'清单').tap();await button(p,'工作项目').tap();
 await opened(p,'检查 V3 索引性能').waitFor();
 await button(p,'返回').tap();
 await button(p,'未安排').tap();
 await opened(p,'整理阅读资料').waitFor();
 await button(p,'返回').tap();
 await button(p,'日历').tap();await button(p,'近期').tap();
 await opened(p,'准备项目发布清单').waitFor();
 await button(p,'返回').tap();
 await button(p,'更多').tap();
 assert.equal(new URL(await p.getByRole('link',{name:'切换到桌面工作区'}).getAttribute('href')).searchParams.get('ui'),'desktop');
},phone));

test('独立手机三档字号密度、六强调色与双主题保留卡面、优先级和危险色',()=>localWorkspace(async p=>{
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.locator('.phone-summary').waitFor();
 for(const theme of ['light','dark']){
  const fills=new Set(),sizes=[],heights=[];
  for(const [i,accent] of ['coral','blue','teal','violet','rose','slate'].entries()){
   const style=await p.evaluate(async({i,theme,accent})=>{
    Object.assign(document.documentElement.dataset,{theme,accent,font:['small','normal','large'][i%3],
     density:['compact','regular','relaxed'][i%3],visualProfile:i<3?'studio':'legacy'});
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const root=document.querySelector('.phone-app'),get=s=>getComputedStyle(root.querySelector(s));
    const probe=document.createElement('i');root.append(probe);
    const color=name=>{probe.style.color='var(--'+name+')';return getComputedStyle(probe).color};
    const cards=[...root.querySelectorAll('.phone-group')].every(node=>{
     const s=getComputedStyle(node);
     return s.backgroundColor===color('card')&&s.borderTopColor===color('line')&&s.borderTopWidth==='1px'&&
      s.borderTopLeftRadius==='16px'&&node.scrollWidth<=node.clientWidth;
    });
    const ring=get('.phone-task[data-priority="3"] .phone-check span');
    const metrics={cards,size:parseFloat(get('.phone-title').fontSize),height:parseFloat(get('.phone-task').minHeight),
     ring:[ring.width,ring.height,ring.borderRadius,ring.borderTopColor,ring.transitionDuration],
     actual:[get('.phone-add').backgroundColor,get('.phone-add').color,get('.phone-dock [aria-current]').color,
      get('.phone-edge .phone-late').color,get('.phone-summary [data-late]').color],
     expected:['accent','accent-contrast','accent-text','danger','danger'].map(color),priority:color('priority-high'),
     overflow:root.querySelector('.phone-scroll').scrollWidth-root.querySelector('.phone-scroll').clientWidth};
    probe.remove();return metrics;
   },{i,theme,accent});
   assert.ok(style.cards);
   assert.equal(style.overflow,0);
   assert.deepEqual(style.ring,['22px','22px','50%',style.priority,'0s']);
   assert.deepEqual(style.actual,style.expected);
   assert.notEqual(style.actual[0],style.actual[3]);
   fills.add(style.actual[0]);sizes.push(style.size);heights.push(style.height);
  }
  assert.equal(fills.size,6);
  for(const start of [0,3])for(const series of [sizes,heights]){
   assert.ok(series[start]<series[start+1]&&series[start+1]<series[start+2],JSON.stringify(series));
  }
 }
},{...phone,viewport:{width:320,height:568}}));

test('手机添加、编辑、完成、重开与桌面工作区共用同一份 IndexedDB 记录',()=>localWorkspace(async(p,engine)=>{
 const title='手机和桌面核对任务';
 await button(p,'添加任务').tap();
 const input=field(p,'任务名称');
 await input.fill('明天下午三点开会 !3');
 await p.getByText(/开会 · .*15:00 · 高优先级/).waitFor();
 await button(p,'保留原文').tap();
 assert.equal(await field(p,'计划日期').inputValue(),'today');
 await button(p,'恢复识别').tap();
 assert.equal(await field(p,'计划日期').inputValue(),'parsed');
 await input.fill(title);
 await input.evaluate(el=>{
  el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
  el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Enter',isComposing:true,cancelable:true}));
 });
 assert.equal(await input.isVisible(),true);
 await input.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
 await button(p,'确认添加').tap();
 const notes=field(p,'任务备注');
 await notes.fill('编辑内容在两端一致');
 await field(p,'优先级').selectOption('3');
 await button(p,'保存').tap();await hideDialog(p);
 await opened(p,title).waitFor();
 await button(p,'完成「'+title+'」').tap();await opened(p,title).waitFor({state:'hidden'});
 await button(p,'查看已完成').tap();
 const finished=opened(p,title);
 await finished.waitFor();
 assert.equal(await button(p,'重新打开「'+title+'」').getAttribute('aria-pressed'),'true');
 assert.equal(await finished.locator('.phone-title').evaluate(el=>getComputedStyle(el).textDecorationLine),'line-through');
 await button(p,'重新打开「'+title+'」').tap();await opened(p,title).waitFor({state:'hidden'});
 await button(p,'返回').tap();await opened(p,title).waitFor();
 await p.evaluate(()=>window.fixture.close());
 await p.goto(new URL('?ui=desktop',p.url()).href);
 await p.locator('.task-body').filter({hasText:title}).click();
 assert.equal(await p.locator('.phone-app').count(),0,engine);
 await field(p,'任务标题').waitFor();
 const value=await p.evaluate(async title=>{
  const app=window.fixture.app;
  const page=await app.taskWorkspace(null,50);
  return page.page.rows.filter(t=>t.title===title).map(t=>[t.notes,t.priority,t.status,t.start?.kind]);
 },title);
 assert.deepEqual(value,[['编辑内容在两端一致',3,'pending','date']]);
},phone));

test('详情子任务按需读取，展开和收起不丢备注也不影响检查清单',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await p.evaluate(async()=>{
  const {app}=window.fixture,read=app.taskChildrenPage;
  const {task,viewVersion}=await app.taskDetail('40000000-0000-4000-8000-000000000101');
  await app.executeFromView({type:'task.create',id:crypto.randomUUID(),title:'手机核对用子任务',notes:'',priority:0,
   listId:task.listId,parent:{id:task.id,revision:task.revision}},viewVersion);
  window.childReads=0;
  app.taskChildrenPage=(...args)=>{window.childReads++;return read(...args)};
 });
 await settled(p);
 await opened(p,title).tap();
 const notes=field(p,'任务备注'),children=p.getByRole('region',{name:'独立子任务'});
 await notes.fill('保留这份备注');
 await p.locator('.phone-save-state').getByText('有未保存的修改').waitFor();
 assert.equal(await p.evaluate(()=>window.childReads),0);
 await button(children,'子任务').tap();
 await children.getByText('手机核对用子任务',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>window.childReads),1);
 assert.equal(await children.getByRole('checkbox').count(),0);
 await button(children,'子任务').tap();
 assert.equal(await notes.inputValue(),'保留这份备注');
 await p.getByRole('region',{name:'检查清单'}).getByText('1 / 3',{exact:true}).waitFor();
 assert.equal(await button(p,'保存').isEnabled(),true);
 await button(p,'保存').tap();await hideDialog(p);
 await p.getByText('已保存到本机',{exact:true}).waitFor();
},phone));

test('手机浏览器默认走独立界面，返回可取消，详情冲突核对后才能重基保存',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await opened(p,title).tap();
 const notes=field(p,'任务备注');
 await notes.fill('保留这份手机草稿');
 const question=p.waitForEvent('dialog');
 await p.evaluate(()=>{history.back()});
 const prompt=await question;assert.match(prompt.message(),/放弃/);await prompt.dismiss();
 assert.equal(await notes.inputValue(),'保留这份手机草稿');
 await p.evaluate(async target=>{
  const app=window.fixture.app;
  const ws=await app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null});
  const task=ws.page.rows.find(t=>t.title===target);
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{notes:'另一处已保存的版本'}},ws.viewVersion);
 },title);
 await button(p,'保存').tap();
 await p.getByText(/这项任务已在其他地方修改/).waitFor();
 assert.equal(await notes.inputValue(),'保留这份手机草稿');
 assert.equal(await button(p,'保存').isDisabled(),true);
 assert.equal(await button(p,'编辑标签').isDisabled(),true);
 assert.equal(await button(p,'管理提醒').isDisabled(),true);
 const guarded=p.waitForEvent('dialog');await p.evaluate(()=>history.back());
 const guardDialog=await guarded;assert.match(guardDialog.message(),/放弃/);await guardDialog.dismiss();
 await button(p,'读取新版').tap();
 await p.getByText('我的备注',{exact:true}).waitFor();
 await p.getByText('另一处已保存的版本',{exact:true}).waitFor();
 assert.equal(await notes.inputValue(),'保留这份手机草稿');
 assert.equal(await button(p,'保存').isDisabled(),true);
 await button(p,'保留我的修改').tap();
 assert.equal(await notes.inputValue(),'保留这份手机草稿');
 assert.equal(await button(p,'保存').isDisabled(),false);
 await button(p,'保存').tap();await hideDialog(p);
 const saved=await p.evaluate(async target=>{
  const result=await window.fixture.app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null});
  return result.page.rows.find(row=>row.title===target);
 },title);
 assert.equal(saved.notes,'保留这份手机草稿');
},{...phone,search:'',userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'}));

test('手机详情冲突读取失败保留标题备注，重试成功后可选择最新版或保留本机',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await opened(p,title).tap();
 const detail=p.getByRole('dialog',{name:'任务详情'}),notes=field(p,'任务备注'),titleField=field(p,'任务标题');
 await titleField.fill('手机上的标题');await notes.fill('手机上的备注');
 await p.evaluate(async target=>{
  const {app}=window.fixture,ws=await app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null}),task=ws.page.rows.find(row=>row.title===target);
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{title:'其他地方的标题',notes:'其他地方的备注'}},ws.viewVersion);
 },title);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskDetail;let count=0;
  app.taskDetail=async(...args)=>{count++;if(count===2)throw Error('synthetic latest read failure');return read(...args)};
 });
 await button(detail,'保存').tap();await p.getByText(/这项任务已在其他地方修改/).waitFor();
 assert.equal(await titleField.inputValue(),'手机上的标题');assert.equal(await notes.inputValue(),'手机上的备注');
 await button(detail,'读取新版').tap();await p.getByText(/读取最新版失败/).waitFor();
 assert.equal(await titleField.inputValue(),'手机上的标题');assert.equal(await notes.inputValue(),'手机上的备注');
 assert.equal(await button(detail,'保存').isDisabled(),true);
 await button(detail,'读取新版').tap();
 await detail.getByText('其他地方的标题',{exact:true}).waitFor();
 await detail.getByText('其他地方的备注',{exact:true}).waitFor();
 await button(detail,'使用最新版').tap();
 assert.equal(await titleField.inputValue(),'其他地方的标题');assert.equal(await notes.inputValue(),'其他地方的备注');
 assert.equal(await button(detail,'保存').isDisabled(),true);
},phone));

test('手机详情读取空结果或发现任务已删除时保留草稿且禁止写回',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await opened(p,title).tap();
 const detail=p.getByRole('dialog',{name:'任务详情'}),notes=field(p,'任务备注');
 await notes.fill('删除前仍要保留');
 await p.evaluate(async target=>{
  const {app}=window.fixture,ws=await app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null}),task=ws.page.rows.find(row=>row.title===target);
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{notes:'远端内容'}},ws.viewVersion);
 },title);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskDetail;let count=0;
  app.taskDetail=async(...args)=>{
   count++;const result=await read(...args);
   if(count===2)return null;
   if(count===3&&result)return {...result,task:{...result.task,status:'deleted'}};
   return result;
  };
 });
 await button(detail,'保存').tap();await p.getByText(/这项任务已在其他地方修改/).waitFor();
 await button(detail,'读取新版').tap();await p.getByText(/未读取到最新版/).waitFor();
 assert.equal(await notes.inputValue(),'删除前仍要保留');assert.equal(await button(detail,'保存').isDisabled(),true);
 await button(detail,'读取新版').tap();await p.getByText(/任务已删除/).waitFor();
 assert.equal(await notes.inputValue(),'删除前仍要保留');assert.equal(await button(detail,'保存').isDisabled(),true);
},phone));

test('手机详情发现其他字段并发修改时明确阻止覆盖，标题备注仍可核对',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await opened(p,title).tap();
 const detail=p.getByRole('dialog',{name:'任务详情'}),notes=field(p,'任务备注');
 await notes.fill('本机备注');
 await p.evaluate(async target=>{
  const {app}=window.fixture,ws=await app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null}),task=ws.page.rows.find(row=>row.title===target);
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{priority:2,notes:'远端备注'}},ws.viewVersion);
 },title);
 await button(detail,'保存').tap();await p.getByText(/这项任务已在其他地方修改/).waitFor();
 await button(detail,'读取新版').tap();
 await p.getByText(/最新版还修改了优先级/).waitFor();
 await detail.getByText('远端备注',{exact:true}).waitFor();
 assert.equal(await notes.inputValue(),'本机备注');
 assert.equal(await button(detail,'保存').isDisabled(),true);
},phone));

test('手机快速添加在本地保存后丢失回执时保留请求，重试只创建一次',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,capture=app.capture;
  window.mobileWrites=[];
  app.capture=async(...args)=>{
   window.mobileWrites.push(args[1]);
   const outcome=await capture(...args);
   if(window.mobileWrites.length===1)throw Error('simulated lost acknowledgement');
   return outcome;
  };
 });
 await button(p,'添加任务').tap();
 await field(p,'任务名称').fill('明天下午三点半核对数据 !3');
 await button(p,'确认添加').tap();
 await p.getByText(/还没有确认添加结果/).waitFor();
 assert.equal(await field(p,'任务名称').isDisabled(),true);
 await button(p,'重试添加').tap();
 await field(p,'任务标题').waitFor();
 assert.equal(await field(p,'任务标题').inputValue(),'核对数据');
 const check=await p.evaluate(async()=>{
  const result=await window.fixture.app.taskWorkspace(null);
  const rows=result.page.rows.filter(row=>row.title==='核对数据');
  return {writes:window.mobileWrites.length,unique:new Set(window.mobileWrites).size,tasks:rows.length,time:rows[0]?.start.dateTime.slice(11),priority:rows[0]?.priority};
 });
 assert.deepEqual(check,{writes:2,unique:1,tasks:1,time:'15:30',priority:3});
 await button(p,'返回').tap();await hideDialog(p);
 await button(p,'日历').tap();await button(p,'近期').tap();await opened(p,'核对数据').waitFor();
},phone));

test('手机查询取消过期读取，翻页失败保留已加载内容并按原游标重试',()=>localWorkspace(async p=>{
 await button(p,'清单').tap();await button(p,'分页测试清单').tap();await settled(p);
 assert.equal(await p.locator('.phone-task').count(),50);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskFeed;
  let failed=false;
  app.taskFeed=async(...args)=>{
   if(args[2]&&!failed){failed=true;throw Error('temporary failure')}
   if(args[0].text==='等待旧请求'){
    window.oldRead=args[4];
    await new Promise(resolve=>{window.releaseOldRead=resolve});
    throw Error('late failure');
   }
   return read(...args);
  };
 });
 await button(p,'加载更多任务').tap();await p.getByText(/下一页读取失败/).waitFor();
 assert.equal(await p.locator('.phone-task').count(),50);
 await button(p,'重试').tap();await opened(p,'分页任务 100').waitFor();
 assert.equal(await p.locator('.phone-task').count(),100);
 await button(p,'加载更多任务').tap();await opened(p,'分页任务 125').waitFor();
 const names=await p.locator('.phone-title').allTextContents();
 assert.equal(names.length,125);assert.equal(new Set(names).size,125);
 await button(p,'搜索待办').tap();
 const input=p.getByRole('searchbox',{name:'搜索待办'});
 await input.fill('等待旧请求');await input.press('Enter');
 await p.waitForFunction(()=>!!window.oldRead);
 await input.fill('网络编程');await input.press('Enter');
 await opened(p,'阅读网络编程笔记').waitFor();
 assert.equal(await p.evaluate(()=>window.oldRead.aborted),true);
 await p.evaluate(()=>window.releaseOldRead());await settled(p);
 assert.equal(await p.locator('.phone-task').count(),1);
 assert.equal(await p.locator('.phone-app [role=alert]').count(),0);
},{...phone,search:'?ui=mobile&multipage'}));

test('手机完成可撤销，其他页面已修改该任务时拒绝旧撤销请求',()=>localWorkspace(async p=>{
 const title='阅读网络编程笔记';
 await button(p,'完成「'+title+'」').tap();
 const undo=button(p,'撤销完成');
 await undo.waitFor();
 assert.deepEqual(await undo.evaluate(el=>{
  const toast=el.closest('.phone-toast'),s=getComputedStyle(toast),button=el.getBoundingClientRect();
  return [s.borderRadius,s.borderTopWidth,s.boxShadow!=='none',toast.querySelector('[role=status]')!==null,button.width>=44,button.height>=44];
 }),['16px','1px',true,true,true,true]);
 await undo.tap();await opened(p,title).waitFor();
 await p.getByText('已撤销完成',{exact:true}).waitFor();
 await button(p,'完成「'+title+'」').tap();
 await opened(p,title).waitFor({state:'hidden'});await button(p,'撤销完成').waitFor();
 const id=await p.evaluate(async title=>{
  const app=window.fixture.app;
  const ws=await app.taskWorkspace({kind:'browse',view:'completed',day:'2026-12-27',timeZone:'Asia/Shanghai',text:'',priority:null,listId:null,tagId:null});
  const task=ws.page.rows.find(t=>t.title===title);
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{notes:'别处更改了已完成任务'}},ws.viewVersion);
  return task.id;
 },title);
 await button(p,'撤销完成').tap();
 await p.getByText(/任务已有其他修改/).waitFor();
 const state=await p.evaluate(async id=>{
  const task=(await window.fixture.app.taskDetail(id)).task;
  return [task.status,task.notes];
 },id);
 assert.deepEqual(state,['completed','别处更改了已完成任务']);
},phone));

test('独立手机详情与录入面板触控高度、字号、深色和键盘焦点',()=>localWorkspace(async p=>{
 const check=async()=>{
  const bad=await p.locator('dialog[open]').evaluate(dialog=>{
   const failures=[];
   for(const el of dialog.querySelectorAll('button,input,textarea,select')){
    const r=el.getBoundingClientRect();
    if(r.width<44||r.height<44||r.left<0||r.right>innerWidth+1||
      el.matches('input,select,textarea')&&parseFloat(getComputedStyle(el).fontSize)<16)failures.push([el.outerHTML.slice(0,70),r.width,r.height]);
   }
   if(dialog.scrollWidth>dialog.clientWidth+1)failures.push(['dialog overflow']);
   return failures;
  });
  assert.deepEqual(bad,[]);
 };
 for(const theme of ['light','dark']){
  await p.evaluate(value=>document.documentElement.dataset.theme=value,theme);
  assert.deepEqual(await p.locator('.phone-group').evaluateAll(groups=>groups.map(g=>g.scrollWidth-g.clientWidth)),[0,0]);
  const opener=opened(p,'检查 V3 索引性能');
  await opener.focus();await opener.press('Enter');
  await field(p,'任务备注').waitFor();
  assert.equal(await p.locator('.phone-task-editor>.phone-card').count(),4);
  await check();
  await p.keyboard.press('Escape');await hideDialog(p);
  await p.waitForFunction(()=>document.activeElement?.ariaLabel==='查看「检查 V3 索引性能」');
  await button(p,'添加任务').tap();
  await p.waitForFunction(()=>document.activeElement?.ariaLabel==='任务名称');
  const input=field(p,'任务名称');
  assert.equal(await p.locator('.phone-compose>.phone-card').count(),2);
  await input.fill('明天下午三点核对项目排期 !3 积分2');
  assert.equal(await input.evaluate(el=>el.clientHeight>52&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),true);
  await check();await input.fill('');await button(p,'取消').tap();await hideDialog(p);
 }
},{...phone,viewport:{width:320,height:568}}));

test('手机检查清单独立保存、中文输入、备注保留和列表进度更新',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能',note='进行到第二项，稍后继续';
 await opened(p,title).tap();
 const notes=field(p,'任务备注');await notes.fill(note);
 const panel=p.getByRole('region',{name:'检查清单'});
 const check=panel.getByRole('checkbox',{name:'验证索引一致性'});
 await check.tap();
 await panel.getByText('2 / 3',{exact:true}).waitFor();
 assert.ok(await check.isChecked());
 assert.equal(await notes.inputValue(),note);
 const input=panel.getByLabel('新检查项');
 await input.fill('核对计时');
 await input.dispatchEvent('compositionstart');await input.press('Enter');await input.dispatchEvent('compositionend');
 assert.equal(await panel.getByRole('checkbox').count(),3);
 assert.equal(await button(p,'保存').isDisabled(),true);
 await input.press('Enter');
 await panel.getByRole('checkbox',{name:'核对计时'}).waitFor();
 assert.equal(await input.inputValue(),'');
 await panel.getByText('2 / 4',{exact:true}).waitFor();
 await button(p,'保存').tap();await hideDialog(p);
 await opened(p,title).getByText('2/4 检查项',{exact:true}).waitFor();
 await opened(p,title).tap();await notes.waitFor();
 assert.equal(await notes.inputValue(),note);
 assert.equal(await panel.getByRole('checkbox').count(),4);
 assert.equal(await check.isChecked(),true);
},phone));

test('手机检查项保存后读取失败不能重复追加，重读保留输入，冲突不会覆盖新版',()=>localWorkspace(async p=>{
 const title='检查 V3 索引性能';
 await opened(p,title).tap();
 const panel=p.getByRole('region',{name:'检查清单'}),input=panel.getByLabel('新检查项');
 await input.fill('不重复追加');
 await p.evaluate(()=>{
  const {app}=window.fixture,detail=app.taskDetail;
  let fail=true;app.taskDetail=async(...args)=>{if(fail){fail=false;throw Error('readback failed')}return detail(...args)};
 });
 await button(panel,'添加检查项').tap();
 await panel.getByText(/检查项已保存/).waitFor();
 assert.equal(await input.inputValue(),'');
 assert.equal(await button(panel,'添加检查项').isDisabled(),true);
 await button(panel,'重新读取').tap();
 await panel.getByRole('checkbox',{name:'不重复追加'}).waitFor();
 assert.equal(await panel.getByRole('checkbox').count(),4);
 await input.fill('冲突时不清空');
 await p.evaluate(async()=>{
  const {app}=window.fixture;
  const view=await app.taskWorkspace(null);
  const task=view.page.rows[0];
  await app.executeFromView({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{notes:'在其他页面更新版本'}},view.viewVersion);
 });
 await button(panel,'添加检查项').tap();
 await panel.getByText(/检查清单可能已变化/).waitFor();
 await button(panel,'重新读取').tap();
 assert.equal(await input.inputValue(),'冲突时不清空');
 await button(panel,'添加检查项').tap();
 await panel.getByRole('checkbox',{name:'冲突时不清空'}).waitFor();
 assert.equal(await panel.getByRole('checkbox').count(),5);
 await button(p,'返回').tap();await hideDialog(p);
},{...phone,viewport:{width:320,height:568}}));

test('手机长检查清单按游标前后翻页，第二页更新仍保留焦点位置',()=>localWorkspace(async p=>{
 await p.evaluate(async()=>{
  const {app}=window.fixture;
  const ws=await app.taskWorkspace(null),task=ws.page.rows.find(t=>t.title==='整理今天的任务');
  for(let offset=0;offset<103;offset+=40){
   const rows=Array.from({length:Math.min(40,103-offset)},(_,i)=>({
    type:'checklist.create',id:crypto.randomUUID(),taskId:task.id,text:'步骤 '+(offset+i+1),
    sortKey:(0x1000000000000000n+BigInt(offset+i)*100n).toString(16)
   }));
   await app.executeTransaction(rows,await app.catalogVersion());
  }
  // Keep the final row outside the unconfirmed batch. Its own revision
  // allows a normal edit, while a neighboring row must remain locked.
  await app.execute({type:'checklist.create',id:crypto.randomUUID(),taskId:task.id,text:'步骤 104',sortKey:'2000000000000000'});
 });
 await settled(p);
 await opened(p,'整理今天的任务').tap();
 const panel=p.getByRole('region',{name:'检查清单'}),check=n=>panel.getByRole('checkbox',{name:'步骤 '+n,exact:true});
 await panel.getByText('0 / 104').waitFor();
 assert.equal(await panel.getByRole('checkbox').count(),100);
 await button(panel,'下一页检查项').tap();
 await check(104).waitFor();
 assert.equal(await panel.getByRole('checkbox').count(),4);
 await check(104).tap();
 await panel.getByText('1 / 104').waitFor();
 assert.equal(await check(104).isChecked(),true);
 for(let round=0;round<3;round++){
  await button(panel,'上一页检查项').tap();
  await check(1).waitFor();
  await p.waitForFunction(()=>document.activeElement?.classList.contains('phone-section-title'));
  const rect=await check(1).boundingBox();
  assert.ok(rect.y>=0&&rect.y+rect.height<=568,JSON.stringify(rect));
  await button(panel,'下一页检查项').tap();
  await check(104).waitFor();assert.equal(await check(104).isChecked(),true);
  await p.waitForFunction(()=>document.activeElement?.classList.contains('phone-section-title'));
 }
 await check(103).tap();
 await panel.getByText(/尚未同步确认的批量操作/).waitFor();
 assert.equal(await check(103).isChecked(),false);
 await button(panel,'重新读取').tap();
 await check(1).waitFor();await panel.getByText('1 / 104').waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('手机详情调整计划、截止与时长，原子保存后重开一致，非法时长禁止写入',()=>localWorkspace(async p=>{
 const title='整理今天的任务';
 await opened(p,title).tap();
 const detail=p.getByRole('dialog',{name:'任务详情'});
 await button(detail,'调整计划开始').tap();
 const day=await field(detail,'计划日期').inputValue();
 await field(detail,'计划时间').fill('09:30');
 await button(detail,'调整截止时间').tap();
 const tomorrow=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 await field(detail,'截止日期').fill(tomorrow);
 await field(detail,'截止时间').fill('13:45');
 await button(detail,'调整预计时长').tap();
 const minutes=field(detail,'预计分钟数');
 for(const bad of ['','0','30.5','10081']){
  await minutes.fill(bad);
  await detail.getByText(/请输入 1 至 10080/).waitFor();
  assert.equal(await button(detail,'保存').isDisabled(),true);
 }
 await button(detail,'45').tap();
 await field(detail,'任务备注').fill('一起保存日期、截止和备注');
 await button(detail,'保存').tap();await hideDialog(p);await settled(p);
 const [start,deadline,duration,notes,revision]=await p.evaluate(async target=>{
  const result=await window.fixture.app.taskWorkspace(null);
  const task=result.page.rows.find(row=>row.title===target);
  return [task.start,task.deadline,task.durationMinutes,task.notes,task.revision];
 },title);
 assert.deepEqual(start,{kind:'floating',dateTime:day+'T09:30'});
 assert.deepEqual(deadline,{kind:'floating',dateTime:tomorrow+'T13:45'});
 assert.equal(duration,45);assert.equal(notes,'一起保存日期、截止和备注');assert.equal(revision,'2');
 await opened(p,title).tap();await button(detail,'调整计划开始').tap();
 assert.equal(await field(detail,'计划时间').inputValue(),'09:30');
 await button(detail,'全天').tap();assert.equal(await field(detail,'计划时间').inputValue(),'');
 await button(detail,'调整截止时间').tap();await button(detail,'清除').tap();
 await button(detail,'保存').tap();await hideDialog(p);
 await opened(p,title).tap();await button(detail,'调整截止时间').tap();
 assert.equal(await field(detail,'截止日期').inputValue(),'');
 await button(detail,'调整计划开始').tap();
 assert.equal(await field(detail,'计划日期').inputValue(),day);
 assert.equal(await field(detail,'计划时间').inputValue(),'');
},{...phone,viewport:{width:320,height:568}}));

test('手机编辑绝对时刻的任务时保留原时间信息，不转换成本地日期',()=>localWorkspace(async p=>{
 const absolute={kind:'instant',timestamp:'2026-01-01T16:30:00.000Z'};
 const id=await p.evaluate(async start=>{
  const {app}=window.fixture,ws=await app.taskWorkspace(null),task=ws.page.rows[0];
  await app.executeFromView({type:'task.schedule',id:task.id,baseRevision:task.revision,start,deadline:start,durationMinutes:25},ws.viewVersion);
  return task.id;
 },absolute);
 await button(p,'清单').tap();await button(p,'全部待办').tap();
 await opened(p,'整理今天的任务').tap();
 const detail=p.getByRole('dialog',{name:'任务详情'});
 await field(detail,'任务标题').waitFor();
 assert.equal(await detail.getByText(/2026-01-01T16:30:00/).count(),2);
 assert.equal(await detail.getByRole('button',{name:/调整计划开始|调整截止时间/}).count(),0);
 await button(detail,'调整预计时长').tap();await button(detail,'60').tap();
 await button(detail,'保存').tap();await hideDialog(p);
 const task=await p.evaluate(async id=>(await window.fixture.app.taskDetail(id)).task,id);
 assert.deepEqual(task.start,absolute);assert.deepEqual(task.deadline,absolute);assert.equal(task.durationMinutes,60);
},phone));

const paged={...phone,search:'?ui=mobile&multipage'};
async function loadLongList(p){
 await button(p,'清单').tap();await button(p,'分页测试清单').tap();await settled(p);
 for(const n of ['100','125']){
  await button(p,'加载更多任务').tap();await opened(p,'分页任务 '+n).waitFor();
 }
 const row=opened(p,'分页任务 107');
 await row.evaluate(button=>button.scrollIntoView({block:'center'}));
 await p.waitForFunction(()=>document.querySelector('.phone-scroll').scrollTop>6500);
 return row;
}

test('长清单完成、撤销及详情保存后，仍在原来的段落，翻页失败不会混合版本',()=>localWorkspace(async p=>{
 const row=await loadLongList(p);
 const scroll=p.locator('.phone-scroll');
 const top=()=>scroll.evaluate(el=>el.scrollTop);
 const start=await top();
 await button(p,'完成「分页任务 107」').tap();
 await row.waitFor({state:'hidden'});await settled(p);
 assert.equal(await p.locator('.phone-task').count(),124);
 assert.ok(Math.abs(await top()-start)<100);
 await button(p,'撤销完成').tap();await row.waitFor();await settled(p);
 assert.equal(await p.locator('.phone-task').count(),125);
 assert.ok(Math.abs(await top()-start)<100);
 await row.tap();
 await field(p,'任务标题').fill('分页标题已改');
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskFeed;
  let failed=false;
  app.taskFeed=async(...args)=>{
   if(args[2]&&!failed){failed=true;throw Error('second page failed')}
   return read(...args);
  };
 });
 await button(p,'保存').tap();await hideDialog(p);
 await p.getByText(/刷新未完成/).waitFor();
 assert.equal(await row.count(),1);assert.equal(await opened(p,'分页标题已改').count(),0);
 assert.equal(await button(p,'完成「分页任务 107」').isDisabled(),true);
 await button(p,'重试').tap();
 await opened(p,'分页标题已改').waitFor();await settled(p);
 assert.equal(await p.locator('.phone-task').count(),125);
 assert.equal(await row.count(),0);
 const names=await p.locator('.phone-title').allTextContents();
 assert.equal(new Set(names).size,names.length);
 assert.ok(Math.abs(await top()-start)<100);
},paged));

test('手机长清单可直接使用顶栏，搜索返回后恢复页数和滚动位置',()=>localWorkspace(async p=>{
 const row=await loadLongList(p);
 const buttonVisible=await button(p,'搜索待办').evaluate(node=>{
  const b=node.getBoundingClientRect();
  return b.top>=0&&b.bottom<=100&&node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
 });
 assert.equal(buttonVisible,true);
 const y=await row.evaluate(e=>e.getBoundingClientRect().top);
 await button(p,'搜索待办').tap();
 const input=p.getByRole('searchbox',{name:'搜索待办'});
 await input.fill('网络编程');await input.press('Enter');
 await opened(p,'阅读网络编程笔记').waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 await button(p,'返回').tap();await row.waitFor();await settled(p);
 assert.equal(await p.locator('.phone-task').count(),125);
 assert.ok(Math.abs(await row.evaluate(e=>e.getBoundingClientRect().top)-y)<2);
 await button(p,'返回').tap();
 await button(p,'工作项目').tap();await opened(p,'检查 V3 索引性能').waitFor();
 assert.equal(await row.count(),0);
 assert.equal(await p.locator('.phone-scroll').evaluate(el=>el.scrollTop),0);
 assert.equal(await p.evaluate(()=>JSON.stringify(history.state).includes('分页任务')),false);
},paged));

test('手机从空工作区新建清单，改名后添加的任务保留清单归属',()=>localWorkspace(async p=>{
 await button(p,'添加任务').tap();
 const dialog=p.getByRole('dialog',{name:'新建清单'}),name=field(dialog,'清单名称');
 await name.waitFor();
 await name.fill('    ');assert.equal(await button(dialog,'创建').isDisabled(),true);
 await name.fill('测'.repeat(201));assert.equal(await button(dialog,'创建').isDisabled(),true);
 await name.fill('新书计划');await button(dialog,'创建').tap();await hideDialog(p);
 await p.getByRole('heading',{name:'新书计划',exact:true}).waitFor();
 await button(p,'重命名清单').tap();await field(p,'清单名称').fill('阅读计划');
 await button(p,'保存').tap();await hideDialog(p);
 await p.getByRole('heading',{name:'阅读计划',exact:true}).waitFor();
 await button(p,'添加任务').tap();assert.equal(await field(p,'所在清单').locator('option:checked').textContent(),'阅读计划');
 await field(p,'任务名称').fill('二月读书单');await button(p,'确认添加').tap();
 await field(p,'任务标题').waitFor();
 assert.equal(await p.locator('.phone-window').evaluate(n=>n.inert),true);
 await button(p.getByRole('dialog',{name:'任务详情'}),'返回').tap();await hideDialog(p);
 await opened(p,'二月读书单').waitFor();
 const saved=await p.evaluate(async()=>{
  const ws=await window.fixture.app.taskWorkspace(null);
  return [ws.lists.map(list=>list.name),ws.page.rows.map(r=>r.title),ws.lists[0].id===ws.page.rows[0].listId];
 });
 assert.deepEqual(saved,[['阅读计划'],['二月读书单'],true]);
 await button(p,'返回').tap();await button(p,'清单').tap();
 await button(p,'阅读计划').waitFor();
},{...phone,search:'?ui=mobile&empty-phone',viewport:{width:320,height:568}}));

test('手机清单及首条任务一起写入，丢失回执或核对失败时不重复创建',()=>localWorkspace(async p=>{
 await button(p,'清单').tap();assert.equal(await button(p,'新建清单').count(),1);
 await button(p,'新建清单').tap();await field(p,'清单名称').fill('资料准备');await field(p,'第一条任务').fill('列出证据来源');
 await p.evaluate(()=>{
  const {app}=window.fixture,execute=app.executeTransaction,read=app.find;
  window.listWrites=0;
  let fail=true;
  app.executeTransaction=async(...args)=>{
   window.listWrites++;await execute(...args);throw Error('lost acknowledgement');
  };
  app.find=async(...args)=>{
   if(fail){fail=false;throw Error('unavailable read')}
   return read(...args);
  };
 });
 await button(p,'创建').tap();
 await p.getByText(/重新核对不会再写入/).waitFor();
 assert.equal(await field(p,'清单名称').isDisabled(),true);
 await button(p,'重新核对').tap();await hideDialog(p);
 await opened(p,'列出证据来源').waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 assert.equal(await p.evaluate(()=>window.listWrites),1);
 await button(p,'重命名清单').tap();await field(p,'清单名称').fill('准备阶段');await button(p,'保存').tap();
 await p.getByText(/尚未同步确认的批量操作/).waitFor();
 p.once('dialog',d=>d.accept());await button(p,'取消').tap();await hideDialog(p);
 await button(p,'返回').tap();await button(p,'资料准备').waitFor();
 assert.equal(await button(p,'资料准备').count(),1);
},phone));

test('手机清单改名遇到其他页面修改，保留输入并要求核对',()=>localWorkspace(async p=>{
 await button(p,'清单').tap();await button(p,'工作项目').tap();
 await button(p,'重命名清单').tap();await field(p,'清单名称').fill('本机修改');
 await p.evaluate(async()=>{
  const {app}=window.fixture,workspace=await app.taskWorkspace(null);
  const row=workspace.lists.find(r=>r.name==='工作项目');
  await app.execute({type:'catalog.rename',id:row.id,baseRevision:row.revision,name:'其他页面的名称'});
 });
 await button(p,'保存').tap();await p.getByText(/当前名称已变为「其他页面的名称」/).waitFor();
 assert.equal(await field(p,'清单名称').inputValue(),'本机修改');
 assert.equal(await p.evaluate(async()=>(await window.fixture.app.taskWorkspace(null)).lists.some(l=>l.name==='其他页面的名称')),true);
 await button(p,'保存').tap();await hideDialog(p);
 await p.getByRole('heading',{name:'本机修改',exact:true}).waitFor();
 await button(p,'返回').tap();await button(p,'本机修改').waitFor();
 assert.equal(await button(p,'工作项目').count(),0);
},phone));

test('手机切换到桌面优先收集箱，不会打开排序更早的空清单，归档后按可用清单回退',()=>localWorkspace(async p=>{
 const another='00000000-0000-4000-8000-000000000079';
 const inbox=await p.evaluate(async id=>{
  const {app}=window.fixture;
  await app.execute({type:'list.create',id,name:'新建空清单'});
  return (await app.taskWorkspace(null)).lists.find(row=>row.name==='收集箱').id;
 },another);
 await button(p,'添加任务').tap();
 assert.equal(await field(p,'所在清单').inputValue(),inbox);
 await button(p,'取消').tap();await hideDialog(p);
 await button(p,'更多').tap();await p.getByRole('link',{name:'切换到桌面工作区'}).tap();
 await p.locator('.v3-workspace').waitFor();
 await p.locator('.task-body').filter({hasText:'整理今天的任务'}).first().waitFor();
 const key=await p.evaluate(()=>Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-sidebar-v1')));
 assert.ok(key);
 await p.evaluate(({key,inbox})=>{
  const value=JSON.parse(localStorage.getItem(key));
  localStorage.setItem(key,JSON.stringify({...value,archived:[inbox]}));
 },{key,inbox});
 await p.reload();
 const empty=p.locator('.v3-workspace-state[data-kind=empty]').filter({hasText:'清单里还没有待办'});
 await empty.getByRole('heading',{name:'清单里还没有待办',exact:true}).waitFor();
 await button(empty,'添加任务').tap();
 await p.waitForFunction(()=>document.activeElement?.matches('.task-capture-toolbar input'));
 assert.ok((await p.locator('body').innerText()).includes('新建空清单'));
 await p.goto(new URL('?ui=mobile',p.url()).href);
 await button(p,'添加任务').tap();
 assert.equal(await field(p,'所在清单').inputValue(),another);
 await button(p,'取消').tap();await hideDialog(p);
 await button(p,'清单').tap();await button(p,'新建空清单').tap();
 await button(p,'新建待办').tap();assert.equal(await field(p,'所在清单').inputValue(),another);
 await button(p,'取消').tap();await hideDialog(p);await button(p,'返回').tap();
 await button(p,'个人学习').tap();await button(p,'添加任务').tap();
 const current=field(p,'所在清单');
 assert.equal(await current.locator('option:checked').textContent(),'个人学习');
},phone));
