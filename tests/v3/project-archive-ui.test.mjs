import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {localWorkspace} from './fixtures/local-workspace.mjs';

async function open(p,beforeDisclosure){
 await p.waitForFunction(()=>window.fixture||window.fixtureError);
 assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 if(p.viewportSize().width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 const side=p.locator('.sidebar');await revealMore(side);const group=side.getByRole('button',{name:'规划视图',exact:true});
 if(await group.getAttribute('aria-expanded')==='false')await group.click();
 await side.getByRole('button',{name:'项目时间线',exact:true}).click();
 const timeline=p.getByRole('region',{name:'项目时间线',exact:true});
 const panel=timeline.locator('details.timeline-unscheduled').filter({has:p.locator('summary').filter({hasText:'项目历史归档与复盘'})});
 if(beforeDisclosure)await beforeDisclosure(timeline,panel);
 await panel.locator('summary').first().click();
 await panel.getByText('选择单个项目清单后可冻结或保存。',{exact:true}).waitFor();
 const choose=async name=>{
  await timeline.getByRole('combobox',{name:'时间线清单',exact:true}).click();
  await p.getByRole('option',{name,exact:true}).click();
 };
 return {panel,choose};
}

test('R4 project archive capture, export, immutable reload and sync guard in real IndexedDB',async()=>{
 for(const viewport of [{width:1440,height:1000},{width:390,height:844}])await localWorkspace(async(p,engine)=>{
  let {panel,choose}=await open(p);
  await choose('工作项目');
  const baseline=panel.getByRole('button',{name:'冻结项目基线',exact:true});
  await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='冻结项目基线'&&!b.disabled));
  p.once('dialog',d=>d.accept());await baseline.click();
  await panel.getByText(/基线已冻结：/).waitFor();
  await panel.getByText('工作项目 · 项目基线',{exact:true}).waitFor();
  await panel.getByRole('textbox',{name:'项目复盘总结',exact:true}).fill('需要减少任务切换。');
  p.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'保存项目复盘',exact:true}).click();
  await panel.locator('.review-section').getByText('需要减少任务切换。',{exact:true}).waitFor();
  const [download]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'导出归档 JSON',exact:true}).click()]);
  const review=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(review.kind,'review');assert.equal(review.name,'工作项目');assert.equal(review.notes,'需要减少任务切换。');assert.equal(review.baseline.kind,'baseline');assert.equal(review.tasks.length,5);
  assert.equal(await p.evaluate(async()=> (await window.fixture.app.syncState()).pendingCount),0);
  await panel.locator('summary').filter({hasText:'原计划与结束状态对照'}).click();
  await panel.getByText(/原：计划/).first().waitFor();
  const geo=await p.evaluate(()=>{const el=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:el.clientWidth,scroll:el.scrollWidth}});
  assert.ok(geo.doc<=geo.width+1&&geo.scroll<=geo.client+1,JSON.stringify(geo));
  await p.evaluate(()=>window.fixture.close());await p.reload();({panel,choose}=await open(p));
  await panel.locator('summary').filter({hasText:'全部归档目录'}).click();
  await panel.getByRole('button',{name:'工作项目 · 复盘',exact:true}).click();
  await panel.locator('.review-section').getByText('需要减少任务切换。',{exact:true}).waitFor();
  const [again]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'导出归档 JSON',exact:true}).click()]);
  assert.deepEqual(JSON.parse(await readFile(await again.path(),'utf8')),review);
  await choose('工作项目');
  await p.evaluate(async()=>{const app=window.fixture.app,r=await app.find('40000000-0000-4000-8000-000000000100');await app.execute({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{durationMinutes:90}})});
  await panel.getByText(/请先同步 1 项待确认操作后保存/).waitFor();
  assert.equal(await panel.getByRole('button',{name:'保存项目复盘',exact:true}).isEnabled(),false);
  console.log('V3_PROJECT_ARCHIVE_UI_OK',engine,viewport.width);
 },{viewport});
});

test('项目归档在保存期间隔离旧导出，重选保留明细，失败可重试',()=>localWorkspace(async(p,engine)=>{
 await p.evaluate(()=>{
  const app=window.fixture.app,read=app.timelineWorkspace;
  const pending=new Promise(resolve=>window.releaseTimeline=resolve);
  app.timelineWorkspace=async(...args)=>{
   const model=await read(...args);window.timelinePending=true;
   await pending;return model;
  };
 });
 const {panel,choose}=await open(p,async(timeline,panel)=>{
  await p.waitForFunction(()=>window.timelinePending);
  assert.ok(await timeline.getByText('正在读取本机任务…',{exact:true}).isVisible());
  assert.equal(await panel.locator('summary').first().isVisible(),false);
  assert.equal(await timeline.locator('.timeline-summary').count(),0);
  await p.evaluate(()=>window.releaseTimeline());
 });
 await choose('工作项目');
 const button=name=>panel.getByRole('button',{name,exact:true});
 const accept=async name=>{p.once('dialog',d=>d.accept());await button(name).click()};
 const notes=panel.getByRole('textbox',{name:'项目复盘总结',exact:true});
 const note='基线之前就已经填写的草稿';
 await notes.fill(note);await accept('冻结项目基线');
 const output=button('导出归档 JSON'),base=button('工作项目 · 基线'),review=button('工作项目 · 复盘');
 await output.waitFor();
 assert.equal(await notes.inputValue(),note,engine);
 await p.evaluate(()=>{
  const app=window.fixture.app,capture=app.captureProjectArchive,read=app.readProjectArchive,catalog=app.projectArchiveCatalog;
  const probe=window.fixture.archiveProbe={writes:0,reads:0,catalogs:0,mode:'pause'};
  app.captureProjectArchive=async(...args)=>{
   probe.writes++;
   if(probe.mode==='pause')await new Promise(resolve=>probe.release=resolve);
   if(probe.mode==='fail')throw Error('模拟保存失败');
   return capture(...args);
  };
  app.projectArchiveCatalog=async(...args)=>{
   probe.catalogs++;
   const data=await catalog(...args);
   if(probe.mode==='stale'){probe.mode='ok';return {...data,viewVersion:'0'}}
   return data;
  };
  app.readProjectArchive=async(...args)=>{
   probe.reads++;
   if(probe.mode==='broken'){probe.mode='ok';throw Error('模拟明细失败')}
   const value=await read(...args);
   if(probe.mode==='wrong'){probe.mode='ok';return {...value,id:crypto.randomUUID()}}
   if(probe.mode==='late')return new Promise(resolve=>probe.finish=()=>resolve(value));
   return value;
  };
 });
 const setMode=mode=>p.evaluate(m=>{window.fixture.archiveProbe.mode=m},mode);
 await accept('保存项目复盘');
 await p.waitForFunction(()=>window.fixture.archiveProbe.release);
 for(const control of [output,base,notes,button('保存项目复盘')])assert.ok(await control.isDisabled(),engine);
 await p.evaluate(()=>{const probe=window.fixture.archiveProbe;probe.mode='ok';probe.release()});
 const committed=panel.locator('.review-section').getByText(note,{exact:true});
 await committed.waitFor();
 assert.equal(await notes.inputValue(),'');
 assert.equal(await p.evaluate(()=>window.fixture.archiveProbe.writes),1);
 const counts=()=>p.evaluate(()=>{const {reads,catalogs}=window.fixture.archiveProbe;return {reads,catalogs}});
 const initial=await counts();
 await review.click();
 assert.ok(await committed.isVisible());
 assert.deepEqual(await counts(),initial);
 const [download]=await Promise.all([p.waitForEvent('download'),output.click()]);
 const saved=JSON.parse(await readFile(await download.path(),'utf8'));
 assert.equal(saved.kind,'review');assert.equal(saved.notes,note);
 assert.equal(saved.baseline.kind,'baseline');assert.equal(download.suggestedFilename(),'TODO-项目复盘-'+saved.id+'.json');
 await setMode('broken');await base.click();
 await panel.getByRole('alert').filter({hasText:'模拟明细失败'}).waitFor();
 assert.equal(await output.count(),0);
 await button('重试').click();await panel.getByText('工作项目 · 项目基线',{exact:true}).waitFor();
 assert.equal((await counts()).catalogs,initial.catalogs);
 await setMode('late');await review.click();
 await p.waitForFunction(()=>window.fixture.archiveProbe.finish);
 await setMode('ok');await base.click();
 const baseline=panel.getByText('工作项目 · 项目基线',{exact:true});
 await baseline.waitFor();
 await p.evaluate(async()=>{
  window.fixture.archiveProbe.finish();
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
 });
 assert.ok(await baseline.isVisible());assert.equal(await committed.count(),0);
 await setMode('wrong');await review.click();
 await panel.getByRole('alert').filter({hasText:'归档与目录不一致'}).waitFor();
 assert.equal(await output.count(),0);
 await button('重试').click();await committed.waitFor();
 await base.click();await baseline.waitFor();
 await setMode('fail');await notes.fill('保存失败后需要保留');await accept('保存项目复盘');
 await p.getByText(/模拟保存失败/).first().waitFor();
 assert.equal(await notes.inputValue(),'保存失败后需要保留');
 assert.ok(await baseline.isVisible());assert.ok(await output.isEnabled());
 assert.equal(await p.evaluate(()=>window.fixture.archiveProbe.writes),2);
 const disclosure=panel.locator('summary').first();
 await disclosure.click();await output.waitFor({state:'detached'});
 await setMode('stale');await disclosure.click();
 await panel.getByRole('alert').filter({hasText:'归档目录版本已变化'}).waitFor();
 assert.equal(await output.count(),0);
 await button('重试').click();await baseline.waitFor();
 assert.equal(await notes.inputValue(),'保存失败后需要保留');
 await choose('全部清单');await notes.waitFor({state:'detached'});
 await choose('工作项目');await notes.waitFor();
 assert.equal(await notes.inputValue(),'');
 assert.equal(await output.count(),0);
}));

test('首次时间线读取失败时仍可读取本机归档目录，重试成功后保持展开',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const app=window.fixture.app,read=app.timelineWorkspace;
  app.timelineWorkspace=async()=>{app.timelineWorkspace=read;throw Error('模拟时间线失败')};
 });
 const {panel}=await open(p);
 const error=p.getByRole('alert').filter({hasText:'模拟时间线失败'});
 await error.getByRole('button',{name:'重新读取',exact:true}).click();
 await p.getByText(/本机任务已完整读取/).waitFor();
 assert.ok(await panel.getByText('选择单个项目清单后可冻结或保存。',{exact:true}).isVisible());
},{viewport:{width:390,height:844}}));
