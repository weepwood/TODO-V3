import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const fixedTime='2026-12-16T10:00:00+09:00',timezoneId='Asia/Tokyo';
const task='检查 V3 索引性能';
const by=(root,role,name)=>root.getByRole(role,{name,exact:true});
const button=(root,name)=>by(root,'button',name);
const field=(root,name)=>root.getByLabel(name,{exact:true});
const heading=(root,name)=>by(root,'heading',name);
const row=(page,title)=>page.locator('.task-body').filter({hasText:title});
const settings=page=>by(page,'dialog','设置与数据管理');
const phoneTask=page=>button(page,'查看「'+task+'」');
const phoneReady=page=>page.locator('.phone-app main[aria-busy=false]').waitFor();

async function chooseTheme(page,{theme,phone}){
 // Use the same preference controls as a user, including on the phone.
 const label=theme==='dark'?'深色':'浅色';
 if(phone){
  await phoneReady(page);
  await button(page,'更多').tap();
  await button(page,'设置').tap();
  await button(page,label).tap();
 }else{
  await button(page,'设置').click();
  await button(settings(page),label).click();
 }
 await page.waitForFunction(value=>document.documentElement.dataset.theme===value,theme);
 if(phone){
  await button(page,'返回').tap();
  await button(page,'今天').tap();
  await phoneReady(page);
  await phoneTask(page).waitFor();
 }else{
  await button(settings(page),'关闭').click();
  await settings(page).waitFor({state:'hidden'});
 }
}

async function navigate(page,name,group){
 const side=page.locator('.sidebar');
 if(page.viewportSize().width===390)await button(page,'打开导航').click();
 if(group&&await button(side,group).getAttribute('aria-expanded')==='false')await button(side,group).click();
 await button(side,name==='月历'&&page.viewportSize().width>860?'日历':name).click();
 await heading(page,name).waitFor();
}

async function openList(page){
 await navigate(page,'工作项目');
 const target=row(page,task);
 await target.waitFor();
 return target;
}

async function openDetail(page){
 const target=await openList(page);
 await target.click();
 const detail=page.locator('.details');
 assert.equal(await by(detail,'textbox','任务标题').inputValue(),task);
 await by(detail,'textbox','备注').waitFor();
 await page.waitForFunction(()=>document.querySelector('.v3-detail-quick [aria-label="提醒"]:enabled'));
 assert.equal(await detail.locator('.detail-header [role=status]').textContent(),'已保存到本机');
 const checklist=by(detail,'region','检查项');
 await heading(checklist,'1/3 检查项').waitFor();
 const progress=by(checklist,'progressbar','检查项进度');
 assert.deepEqual(await progress.evaluate(el=>[el.value,el.max,el.getAttribute('aria-valuetext')]),[1,3,'1/3 检查项']);
 await by(detail,'region','独立子任务').waitFor();
 await by(detail,'region','任务专注').waitFor();
 const cards=await detail.evaluate(el=>{
  const probe=document.createElement('span');
  probe.style.cssText='color:var(--line);background-color:var(--card)';
  el.append(probe);
  const {color:edge,backgroundColor:fill}=getComputedStyle(probe);
  probe.remove();
  const items=[...el.querySelectorAll('.v3-document-home .v3-inspector-card')].map(card=>{
   const s=getComputedStyle(card);
   return {id:card.dataset.detailSection||'footer',edge:s.borderTopColor,fill:s.backgroundColor,radius:s.borderRadius,
    width:s.borderTopWidth,style:s.borderTopStyle,shadow:s.boxShadow,overflow:card.scrollWidth-card.clientWidth};
  });
  const luminance=color=>color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number)
   .map(v=>v/255<=.04045?v/255/12.92:((v/255+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const contrast=(selector,background)=>{
   const a=luminance(getComputedStyle(el.querySelector(selector)).color),b=luminance(background);
   return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  };
  return {items,edge,fill,contrast:[contrast('.property-label',fill),contrast('.v3-card-heading',fill),
   contrast('.v3-focus-heading button',fill),contrast('.v3-save-message [role=status]',getComputedStyle(el).backgroundColor)]};
 });
 assert.ok(cards.contrast.every(value=>value>=4.5),JSON.stringify(cards.contrast));
 assert.deepEqual(cards.items.map(i=>i.id),['properties','notes','checklist','children','focus','footer']);
 for(const card of cards.items){
  assert.deepEqual([card.radius,card.width,card.style,card.shadow,card.edge,card.fill],['16px','1px','solid','none',cards.edge,cards.fill],card.id);
  assert.ok(card.overflow<=1,JSON.stringify(card));
 }
 return detail;
}

async function calendar(page){
 await navigate(page,'月历',page.viewportSize().width===390?'规划视图':undefined);
 const month=by(page,'region','月历');
 const today=month.locator('.v3-calendar-day[data-date="2026-12-16"][aria-current=date]');
 await today.waitFor();
 const options=button(month,'日历选项');
 assert.equal(await options.getAttribute('aria-expanded'),'false');
 assert.equal(await options.getAttribute('aria-haspopup'),'dialog');
 assert.equal(await month.locator('.v3-calendar-actions button').count(),2);
 // Use a named task outside today's overflow stack, even at the smallest width.
 const event=month.locator('.workspace-event-task').filter({hasText:'整理统计模块测试结果'});
 await event.waitFor();
 const paint=await event.evaluate(el=>{
  // Resolve color-mix() through a canvas so rgb() and color(srgb ...) use
  // identical sRGB units in both engines.
  const ctx=document.createElement('canvas').getContext('2d');
  const luminance=color=>{
   ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
   const pixel=ctx.getImageData(0,0,1,1).data;
   if(pixel[3]!==255)throw Error('Expected an opaque event color');
   return [...pixel].slice(0,3).map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
    .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
  };
  const s=getComputedStyle(el),day=getComputedStyle(el.closest('.v3-calendar-surface').querySelector('.v3-calendar-day[aria-current=date]'));
  const probe=document.createElement('span');probe.style.cssText='color:var(--accent);background:var(--fc-event-color)';
  el.append(probe);
  const {color:accent,backgroundColor:stripe}=getComputedStyle(probe);
  probe.remove();
  const a=luminance(getComputedStyle(el.querySelector('.calendar-all-day-title')).color),b=luminance(s.backgroundColor);
  return {accent,stripe,outline:[day.outlineWidth,day.outlineStyle,day.outlineColor],
   edge:[s.borderInlineStartWidth,s.borderInlineStartStyle,s.borderInlineStartColor],opacity:s.opacity,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
 });
 assert.deepEqual(paint.outline,['2px','solid',paint.accent]);
 assert.deepEqual(paint.edge,['3px','solid',paint.stripe]);
 assert.ok(paint.contrast>=4.5&&paint.opacity==='1',JSON.stringify(paint));
 if(page.viewportSize().width>860){
  const dot=button(page.locator('.sidebar'),'工作项目').locator('.sidebar-color-dot');
  assert.equal(paint.stripe,await dot.evaluate(el=>getComputedStyle(el).backgroundColor));
 }
 return {content:heading(month,'月历'),control:button(month,'新建事件')};
}

async function openSettings(page){
 await button(page,'设置').click();
 const dialog=settings(page);
 await by(dialog,'combobox','控件密度').waitFor();
 const geometry=await dialog.evaluate(el=>{
  const pane=el.querySelector('.settings-sections'),section=el.querySelector('#settings-appearance');
  const cards=[...section.querySelectorAll('.settings-section-body > :is(.appearance-settings,.settings-group)')];
  const style=getComputedStyle(el),color=name=>{
   const probe=document.createElement('span');
   probe.style.color=style.getPropertyValue(name).trim();
   return probe.style.color;
  };
  const current=getComputedStyle(el.querySelector('.settings-navigation button[aria-current=location]'));
  return {
   radius:style.borderRadius,desktop:innerWidth>860,overflow:pane.scrollWidth-pane.clientWidth,
   nav:[current.borderRadius,current.borderTopColor,current.backgroundColor],
   card:color('--card'),edge:color('--line'),accent:color('--accent'),active:color('--accent-soft'),
   cards:cards.map(card=>{
    const s=getComputedStyle(card);
    return [s.borderRadius,s.borderTopStyle,s.borderTopWidth,s.borderTopColor,s.backgroundColor,s.boxShadow];
   })
  };
 });
 assert.equal(geometry.radius,geometry.desktop?'16px':'0px');
 assert.ok(geometry.overflow<=1,JSON.stringify(geometry));
 assert.deepEqual(geometry.nav,['10px',geometry.accent,geometry.active]);
 assert.equal(geometry.cards.length,2);
 for(const card of geometry.cards)assert.deepEqual(card,['16px','solid','1px',geometry.edge,geometry.card,'none']);
 return dialog;
}

// Each entry returns a visible content anchor and a keyboard sample. On the
// phone the same control must also be a reachable 44 × 44 CSS pixel target.
const desktop={
 async today(page){
  await navigate(page,'今天');
  const summary=page.locator('dl[aria-label="今天概览"]');
  await summary.waitFor();
  assert.deepEqual(await summary.locator('dt').allTextContents(),['待办','预计时长','逾期']);
  assert.deepEqual(await summary.locator('dd').allTextContents(),['6','230 分钟','1']);
  const target=row(page,'整理今天的任务');
  return {content:target.locator('.task-title-text'),control:target};
 },
 async 'list-selected'(page){
  const detail=await openDetail(page);
  const selected=page.locator('.task-row.selected .task-title-text').filter({hasText:task});
  await page.locator('.task-row.selected .task-row-meta').getByText('1/3 检查项',{exact:true}).waitFor();
  assert.equal(await page.locator('.task-row.selected').getByText(/子任务/).count(),0);
  return {content:selected,control:button(detail,'关闭详情')};
 },
 async 'detail-long-notes'(page){
  const detail=await openDetail(page),notes=by(detail,'textbox','备注');
  const text=Array.from({length:12},(_,i)=>(i+1)+'．核对任务索引的读取结果，记录列表排序、分页边界和长标题换行。').join('\n');
  await notes.fill(text);
  await detail.getByText('已保存到本机',{exact:true}).waitFor();
  assert.equal(await notes.inputValue(),text);
  await notes.press('Control+Home');
  return {content:notes,control:button(detail,'关闭详情')};
 },
 async 'capture-preview'(page){
  const input=field(page,'新任务名称');
  await input.fill('明天下午3点整理项目文档 !3 积分2');
  const preview=page.locator('#v3-capture-preview');
  await preview.getByText('2026-12-17 15:00',{exact:true}).waitFor();
  await preview.getByText('高优先级',{exact:true}).waitFor();
  return {content:preview.getByText('整理项目文档',{exact:true}),control:input};
 },
 calendar,
 async 'daily-plan'(page){
  await navigate(page,'每日规划','视图');
  const daily=by(page,'region','每日规划');
  await daily.locator('.v3-day[aria-label="2026-12-16"]').waitFor();
  const strip=daily.locator('dl[aria-label="每日规划概览"]');
  await strip.waitFor();
  assert.deepEqual(await strip.locator('dt').allTextContents(),['待办','预计时长','逾期']);
  assert.deepEqual(await strip.locator('dd').allTextContents(),['6','230 分钟','1']);
  assert.equal(await strip.evaluate(el=>getComputedStyle(el).borderRadius),'16px');
  assert.equal(await daily.locator('.metric-cards,.v3-calendar-surface,.workspace-event').count(),0);
  await daily.locator('.v3-agenda-content .agenda-task').first().waitFor();
  await button(daily,'完成 检查 V3 索引性能').waitFor();
  return {content:heading(daily,'每日规划'),control:button(daily,'智能时间安排')};
 },
 async habits(page){
  await button(page.locator('.sidebar'),'习惯').click();
  const habit=page.locator('.habit-row').filter({hasText:'每日阅读'});
  return {content:habit,control:button(page,'新建习惯')};
 },
 async 'settings-overlay'(page){
  const dialog=await openSettings(page),combo=by(dialog,'combobox','控件密度');
  await page.keyboard.press('Tab');
  await combo.focus();
  await page.keyboard.press('ArrowDown');
  const popup=page.locator('.smart-select-content[data-state=open]');
  await popup.waitFor();
  const highlighted=popup.locator('.smart-select-option[data-highlighted]');
  await highlighted.waitFor();
  const select=await highlighted.evaluate(el=>{
   const item=getComputedStyle(el),menu=getComputedStyle(el.closest('.smart-select-content'));
   return [menu.borderRadius,menu.paddingTop,item.borderRadius,item.outlineWidth,menu.boxShadow!=='none'];
  });
  assert.deepEqual(select,['16px','5px','10px','2px',true]);
  return {content:highlighted,control:highlighted,autoFocus:true};
 }
};

const narrow={
 async list(page){
  const target=await openList(page);
  return {content:target.locator('.task-title-text'),control:target};
 },
 async detail(page){
  const detail=await openDetail(page);
  return {content:by(detail,'textbox','任务标题'),control:button(detail,'关闭详情')};
 },
 calendar,
 async settings(page){
  const dialog=await openSettings(page);
  return {content:heading(dialog,'工作台外观'),control:button(dialog,'关闭')};
 }
};

const mobile={
 async today(page){
  await heading(page,'今天').waitFor();
  const summary=page.locator('.phone-summary[aria-label="今天概览"]');
  await summary.waitFor();
  assert.deepEqual(await summary.locator('dt').allTextContents(),['待办','预计时长','逾期']);
  assert.deepEqual(await summary.locator('dd').allTextContents(),['6','230 分钟','1']);
  await phoneTask(page).getByText('1/3 检查项',{exact:true}).waitFor();
  return {content:phoneTask(page).locator('.phone-title'),control:button(page,'添加任务')};
 },
 async add(page){
  await button(page,'添加任务').tap();
  const input=field(page,'任务名称');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='任务名称');
  await input.fill('明天下午三点开会 !3');
  return {content:page.getByRole('status').filter({hasText:'开会 · 2026-12-17 · 15:00 · 高优先级'}),control:button(page,'确认添加')};
 },
 async 'search-filter'(page){
  await button(page,'搜索待办').tap();
  await field(page,'搜索待办').fill('索引');
  await button(page,'搜索').tap();
  await field(page,'按优先级筛选').selectOption('3');
  await page.getByRole('status').filter({hasText:'找到 1 项'}).waitFor();
  assert.equal(await field(page,'按优先级筛选').inputValue(),'3');
  return {content:phoneTask(page).locator('.phone-title'),control:button(page,'筛选清单和标签')};
 },
 async 'detail-checklist'(page){
  await phoneTask(page).tap();
  assert.equal(await field(page,'任务标题').inputValue(),task);
  const panel=by(page,'region','检查清单');
  await panel.getByText('1 / 3',{exact:true}).waitFor();
  assert.equal(await button(page,'子任务').getAttribute('aria-expanded'),'false');
  await page.locator('.phone-save-state').getByText('已存于本机',{exact:true}).waitFor();
  const step=by(panel,'checkbox','验证索引一致性');
  await step.scrollIntoViewIfNeeded();
  return {content:step.getByText('验证索引一致性',{exact:true}),control:step};
 },
 async 'reminder-edit'(page){
  await phoneTask(page).tap();
  await button(page,'管理提醒').tap();
  await button(page,'添加提醒').tap();
  await field(page,'提醒日期').fill('2026-12-17');
  await field(page,'提醒时间').fill('15:45');
  await button(page,'保存').tap();
  await button(page,'编辑2026-12-17 15:45 提醒').tap();
  await field(page,'提醒时间').fill('16:00');
  assert.equal(await field(page,'提醒日期').inputValue(),'2026-12-17');
  return {content:heading(page,'编辑提醒'),control:button(page,'保存')};
 },
 async calendar(page){
  await button(page,'打开今日日历').tap();
  await page.locator('.phone-agenda[aria-busy=false]').waitFor();
  const day=page.locator('.phone-month [aria-current=date][aria-pressed=true]');
  assert.equal(await day.getAttribute('data-date'),'2026-12-16');
  return {content:heading(page,'2026年12月'),control:day};
 },
 async focus(page){
  await phoneTask(page).tap();
  await button(page,'前往专注').tap();
  const panel=by(page,'region','专注计时');
  await panel.getByText(task,{exact:true}).waitFor();
  await button(page,'15 分钟').tap();
  assert.equal(await panel.getByRole('timer').textContent(),'15:00');
  return {content:panel.getByRole('timer'),control:button(panel,'开始任务专注')};
 },
 async 'save-conflict'(page){
  await phoneTask(page).tap();
  const notes=field(page,'任务备注'),draft='核对索引时保留这份手机草稿';
  await notes.fill(draft);
  // A second writer advances the real fixture row. Keep the old editor open.
  await page.evaluate(async({task,timezoneId})=>{
   const {app}=window.fixture;
   const view=await app.taskWorkspace({kind:'browse',view:'all',day:'2026-12-16',timeZone:timezoneId,
    text:'',priority:null,listId:null,tagId:null});
   const current=view.page.rows.find(item=>item.title===task);
   await app.executeFromView({type:'task.edit',id:current.id,baseRevision:current.revision,
    patch:{notes:'另一处已保存的版本'}},view.viewVersion);
  },{task,timezoneId});
  await button(page,'保存').tap();
  const error=page.getByRole('alert').filter({hasText:'这项任务已在其他地方修改'});
  await page.locator('.phone-save-state').getByText('请核对修改',{exact:true}).waitFor();
  await error.scrollIntoViewIfNeeded();
  assert.equal(await notes.inputValue(),draft);
  return {content:error,control:button(error,'读取新版')};
 }
};

const scenarios=[];
for(const [surface,scenes,width,height] of [
 ['desktop',desktop,1440,1000],['narrow',narrow,390,844],['mobile',mobile,390,844]
]){
 const phone=surface==='mobile';
 for(const [scene,open] of Object.entries(scenes)){
  for(const theme of ['light','dark']){
   scenarios.push({surface,scene,open,theme,viewport:{width,height},phone,search:phone?'?ui=mobile':'?ui=desktop'});
  }
 }
}

async function settle(page){
 await page.locator('[aria-busy=true]:visible').first().waitFor({state:'hidden'});
 await page.evaluate(async()=>{
  await document.fonts.ready;
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  await frame();
  await frame();
 });
}

// IntersectionObserver also accounts for clipping by ancestor scroll ports.
function measure(locator){
 return locator.evaluate(el=>new Promise(resolve=>{
  const observer=new IntersectionObserver(([entry])=>{
   observer.disconnect();
   const {width,height}=entry.boundingClientRect;
   const {x,y,width:visibleWidth,height:visibleHeight}=entry.intersectionRect;
   const style=getComputedStyle(el);
   resolve({x,y,width,height,visibleWidth,visibleHeight,opacity:style.opacity});
  });
  observer.observe(el);
 }));
}

async function inspect(page,{surface,theme,phone,viewport},{content,control,autoFocus}){
 await content.waitFor();
 await control.waitFor();
 await settle(page);
 if(!autoFocus){
  // Establish keyboard modality through a real Tab, then sample the named
  // control instead of relying on platform-dependent tab ordering.
  await page.keyboard.press('Tab');
  await control.focus();
 }
 await settle(page);
 const metrics=await page.evaluate(()=>{
  const root=document.documentElement,style=getComputedStyle(document.querySelector('.phone-app,.v3-workspace'));
  return {
   palette:['--bg','--panel','--accent','--accent-soft','--priority-medium'].map(k=>style.getPropertyValue(k).trim()),
   viewport:{width:innerWidth,height:innerHeight},scrollWidth:root.scrollWidth,overflow:root.scrollWidth-innerWidth,
   theme:root.dataset.theme,profile:root.dataset.visualProfile,material:root.dataset.material,
   accent:root.dataset.accent,density:root.dataset.density,font:root.dataset.font,
   surface:document.querySelector('.phone-app')?'mobile':document.querySelector('.v3-workspace')?'desktop':null,
   reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,dpr:devicePixelRatio,
   time:Date.now(),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone
  };
 });
 assert.deepEqual(metrics.viewport,viewport);
 assert.equal(metrics.surface,phone?'mobile':'desktop',surface);
 assert.equal(metrics.theme,theme);
 assert.equal(metrics.profile,'studio');
 assert.equal(metrics.material,'classic');
 assert.equal(metrics.accent,'coral');
 assert.deepEqual(metrics.palette,theme==='dark'?['#1c1b1e','#232124','#d83b21','#3f2623','#f6b94b']:['#fff','#faf9f7','#ce341c','#fff0eb','#996000']);
 assert.equal(metrics.density,'regular');
 assert.equal(metrics.font,'normal');
 assert.equal(metrics.reducedMotion,true);
 assert.equal(metrics.dpr,1);
 assert.equal(metrics.time,Date.parse(fixedTime));
 assert.equal(metrics.timeZone,timezoneId);
 assert.ok(metrics.scrollWidth<=viewport.width+1,'document overflow '+JSON.stringify(metrics));

 const anchor=await measure(content),target=await measure(control);
 for(const box of [anchor,target]){
  assert.ok(box.visibleWidth>0&&box.visibleHeight>0&&Number(box.opacity)>0,'not in view '+JSON.stringify(box));
 }
 const focus=await control.evaluate(el=>{
  // The shared quick-add field draws its ring around the containing form.
  const ring=el.closest('.quick-add')??el,s=getComputedStyle(ring);
  const r=el.getBoundingClientRect();
  const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return {active:el===document.activeElement,visible:el.matches(':focus-visible'),hit:el.contains(hit),
   name:el.getAttribute('aria-label')||el.textContent.trim(),outline:s.outlineStyle,
   width:parseFloat(s.outlineWidth),color:s.outlineColor};
 });
 assert.ok(focus.active&&focus.visible&&focus.width>0&&!['none','hidden'].includes(focus.outline)
  &&focus.color!=='rgba(0, 0, 0, 0)','keyboard focus '+JSON.stringify(focus));
 assert.ok(focus.hit,'obscured control '+JSON.stringify({target,focus}));
 if(phone)assert.ok(target.width>=44&&target.height>=44,'phone target '+JSON.stringify({target,focus}));
 return {scrollWidth:metrics.scrollWidth,overflow:metrics.overflow,anchor,target,focus};
}

const filename=(engine,{surface,scene,theme})=>engine+'/'+surface+'-'+scene+'-'+theme+'.png';

test('V3 Studio 视觉基线 · 桌面、窄屏兼容及独立手机 Web',async()=>{
 assert.deepEqual([desktop,narrow,mobile].map(views=>Object.keys(views).length),[8,4,8]);
 const expected=['chromium','webkit'].flatMap(engine=>scenarios.map(item=>filename(engine,item)));
 assert.equal(new Set(expected).size,80);
 console.log('V3_VISUAL_MATRIX_PLAN',expected.length);
 const output=process.env.TODO_VISUAL_BASELINE_DIR
  ?resolve(process.env.TODO_VISUAL_BASELINE_DIR):await mkdtemp(join(tmpdir(),'todo-v3-visual-'));
 await mkdir(output,{recursive:true});
 console.log('V3_VISUAL_MATRIX_DIR',output);
 const captures=[],failures=[];
 await localWorkspace(async(page,engine,variant)=>{
  const {surface,scene,theme,viewport,open}=variant;
  const file=filename(engine,variant),path=join(output,file);
  try{
   await chooseTheme(page,variant);
   await page.mouse.move(1,1);
   const sample=await open(page);
   const measurements=await inspect(page,variant,sample);
   const png=await page.screenshot({type:'png',animations:'disabled',caret:'hide'});
   assert.equal(png.readUInt32BE(16),viewport.width);
   assert.equal(png.readUInt32BE(20),viewport.height);
   await mkdir(join(output,engine),{recursive:true});
   await writeFile(path,png,{flag:'wx'});
   captures.push({surface,scene,engine,version:page.context().browser().version(),theme,viewport,
    file,bytes:png.length,...measurements});
   console.log('V3_VISUAL_SHOT',captures.length,path,png.length);
  }catch(cause){
   // Continue with fresh contexts so one broken scene cannot hide another.
   if(cause.code==='EEXIST')throw cause;
   console.error('V3_VISUAL_SHOT_FAILED',file,cause.message);
   failures.push(new Error(file+' · '+cause.message,{cause}));
  }
 },{scenarios,fixedTime,timezoneId,reducedMotion:'reduce',locale:'zh-CN',deviceScaleFactor:1});
 if(failures.length)throw new AggregateError(failures,'Visual baseline failed · '+failures.length+' / '+expected.length);
 assert.deepEqual(captures.map(item=>item.file),expected);
 const manifest={schema:1,fixedTime,timezoneId,locale:'zh-CN',deviceScaleFactor:1,reducedMotion:'reduce',count:captures.length,captures};
 await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log('V3_VISUAL_MATRIX_OK',captures.length,output);
});
