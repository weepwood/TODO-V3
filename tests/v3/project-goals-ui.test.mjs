import {revealMore} from './fixtures/sidebar.mjs';
import {localWorkspace} from './fixtures/local-workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R4 project goal create, association, version fence and reopen in real IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'project-goal-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
   try{
    const url='http://127.0.0.1:'+server.address().port+'/';
    const open=async()=>{
     await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
     const side=p.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'工作台工具',exact:true});
     if(await section.getAttribute('aria-expanded')==='false')await section.click();
     await side.getByRole('button',{name:'目标管理',exact:true}).click();
     const panel=p.locator('details.review-section').filter({has:p.locator('summary').filter({hasText:'项目关联目标'})});
     await panel.locator('summary').click();
     await panel.getByRole('button',{name:'新建项目目标',exact:true}).waitFor();
     await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='新建项目目标'&&!b.disabled));
     return panel;
    };
    await p.goto(url);let panel=await open();
    await panel.getByRole('button',{name:'新建项目目标',exact:true}).click();
    await panel.getByRole('textbox',{name:'项目目标名称',exact:true}).fill('本月开发目标');
    await panel.getByRole('spinbutton',{name:'项目完成任务目标',exact:true}).fill('5');
    await panel.getByRole('spinbutton',{name:'项目专注分钟目标',exact:true}).fill('120');
    await panel.getByRole('combobox',{name:'关联项目清单',exact:true}).click();
    await p.getByRole('option',{name:'工作项目',exact:true}).click();
    await panel.getByRole('button',{name:'关联清单',exact:true}).click();
    await panel.getByRole('textbox',{name:'搜索关联任务',exact:true}).fill('检查 V3 索引性能');
    await panel.getByRole('button',{name:'搜索任务',exact:true}).click();
    await panel.getByRole('button',{name:'关联任务',exact:true}).click();
    await panel.getByText('已关联 2/30 项',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'保存项目目标',exact:true}).click();
    await panel.getByText('本月开发目标',{exact:true}).waitFor();
    const model=await p.evaluate(async()=>{const app=window.fixture.app,d=new Date(),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');return app.projectGoalModel(date.slice(0,7),date,'Asia/Tokyo',await app.catalogVersion())});
    assert.equal(model.rows.length,1);assert.equal(model.rows[0].active,5);assert.equal(model.rows[0].goal.taskIds.length,1);
    assert.equal(await panel.getByRole('progressbar',{name:'本月开发目标 完成任务'}).getAttribute('value'),String(Math.min(model.rows[0].completed,5)));
    const contribution=panel.locator('details').filter({has:p.locator('summary').filter({hasText:'贡献明细'})});
    await contribution.locator('summary').click();
    await contribution.getByText('工作项目',{exact:true}).waitFor();
    assert.ok((await contribution.locator('.record-row').count())>=1);
    // Keep the exact card and its expanded sources on a version refresh.
    await p.evaluate(()=>{const app=window.fixture.app,original=app.projectGoalModel;let release;const gate=new Promise(r=>release=r);window.goalProbe={entered:false,release,original};app.projectGoalModel=async(...args)=>{window.goalProbe.entered=true;await gate;return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Goal refresh fixture'}));
    await p.waitForFunction(()=>window.goalProbe.entered);
    assert.equal(await contribution.getAttribute('open'),'');assert.equal(await panel.getByRole('button',{name:'编辑项目目标',exact:true}).isDisabled(),true);
    assert.equal(await panel.getByRole('button',{name:'导出项目目标',exact:true}).isDisabled(),true);
    await p.evaluate(()=>{window.fixture.app.projectGoalModel=window.goalProbe.original;window.goalProbe.release()});
    await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='编辑项目目标'&&!b.disabled));
    assert.equal(await contribution.getAttribute('open'),'');
    await p.evaluate(()=>{const app=window.fixture.app,original=app.projectGoalModel;let fail=true;app.projectGoalModel=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture project goal read failure'))}return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Goal retry fixture'}));
    await panel.getByRole('alert').filter({hasText:'fixture project goal read failure'}).waitFor();
    assert.equal(await contribution.getAttribute('open'),'');assert.equal(await panel.getByRole('button',{name:'编辑项目目标',exact:true}).isDisabled(),true);
    await panel.getByRole('button',{name:'重试',exact:true}).click();
    await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='编辑项目目标'&&!b.disabled));
    assert.equal(await contribution.getAttribute('open'),'');
    // Existing explicit task link opens the original inspector, not a duplicate route.
    await panel.getByRole('button',{name:'检查 V3 索引性能',exact:true}).first().click();
    const inspector=p.locator('.details');await inspector.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
    assert.equal(await inspector.getByRole('textbox',{name:'任务标题',exact:true}).inputValue(),'检查 V3 索引性能');
    await inspector.getByRole('button',{name:'关闭详情',exact:true}).click();await inspector.waitFor({state:'hidden'});
    assert.equal(await contribution.getAttribute('open'),'');
    await contribution.locator('summary').click();
    console.log('V3_PROJECT_GOAL_REFRESH_SOURCE_OK',engine.name(),viewport.width);
    const geometry=await p.evaluate(()=>{const el=document.querySelector('.task-content');return {width:innerWidth,document:document.documentElement.scrollWidth,client:el.clientWidth,scroll:el.scrollWidth}});
    assert.ok(geometry.document<=geometry.width+1&&geometry.scroll<=geometry.client+1,JSON.stringify(geometry));
    await panel.getByRole('button',{name:'编辑项目目标',exact:true}).click();
    await panel.getByRole('textbox',{name:'项目目标名称',exact:true}).fill('未保存变更');
    if(viewport.width<860)await p.evaluate(()=>{
     const {app}=window.fixture,read=app.projectGoalModel;
     const state=window.goalCancel={ready:false,read};
     const gate=new Promise(resolve=>state.release=resolve);
     app.projectGoalModel=async(...args)=>{
      const model=await read(...args);
      if(!args[4]?.aborted){state.ready=true;await gate}
      return model;
     };
    });
    await p.evaluate(async()=>{const app=window.fixture.app,r=await app.find('40000000-0000-4000-8000-000000000100');await app.execute({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{durationMinutes:90}})});
    await panel.getByText(/数据版本已变化，请取消后重新编辑/).waitFor();
    assert.equal(await panel.getByRole('button',{name:'保存项目目标',exact:true}).isEnabled(),false);
    const cancel=panel.getByRole('button',{name:'取消',exact:true});
    if(viewport.width<860){
     // Finish a refresh after pointer-down. A layout jump would direct
     // pointer-up to a different control and silently leave the draft open.
     await p.waitForFunction(()=>window.goalCancel.ready);
     const updating=panel.getByText(/正在更新项目目标/);
     await updating.waitFor();
     await cancel.scrollIntoViewIfNeeded();
     const rect=await cancel.boundingBox(),point={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
     const hit=()=>cancel.evaluate((el,{x,y})=>el.contains(document.elementFromPoint(x,y)),point);
     assert.equal(await hit(),true);
     await p.mouse.move(point.x,point.y);
     await p.mouse.down();
     try{
      await p.evaluate(()=>{window.fixture.app.projectGoalModel=window.goalCancel.read;window.goalCancel.release()});
      await updating.waitFor({state:'detached'});
      assert.equal(await hit(),true,'项目目标刷新后取消按钮离开指针');
     }finally{await p.mouse.up()}
    }else await cancel.click();
    await cancel.waitFor({state:'detached'});
    await panel.getByRole('combobox',{name:'项目目标周期',exact:true}).click();await p.getByRole('option',{name:'年度',exact:true}).click();
    await panel.getByText('该周期没有项目关联目标。',{exact:true}).waitFor();
    await p.evaluate(()=>window.fixture.close());await p.reload();panel=await open();
    await panel.getByText('本月开发目标',{exact:true}).waitFor();
    assert.equal(await panel.getByText('未保存变更',{exact:true}).count(),0);
    p.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'删除',exact:true}).click();
    await panel.getByText('该周期没有项目关联目标。',{exact:true}).waitFor();
    const original=model.rows[0].goal;
    const history=panel.locator('details').filter({has:p.locator('summary').filter({hasText:'项目目标历史版本'})});
    await history.getByText('项目目标历史版本 · 2 条',{exact:true}).click();
    const entries=history.locator('.record-row');
    assert.equal(await entries.count(),2);
    const deleted=entries.first(),stamp=await deleted.locator('time').getAttribute('datetime');
    assert.equal(new Date(stamp).toISOString(),stamp);
    assert.ok((await deleted.innerText()).includes('删除 · '+original.period+' · 本月开发目标 · 完成 5 项 · 专注 120 分钟'));
    assert.match(await entries.last().innerText(),/创建/);
    p.once('dialog',d=>d.accept());await deleted.getByRole('button',{name:'恢复此版本',exact:true}).click();
    await panel.getByText('本月开发目标',{exact:true}).waitFor();
    await history.getByText('项目目标历史版本 · 3 条',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'编辑项目目标',exact:true}).click();
    assert.equal(await entries.first().getByRole('button',{name:'恢复此版本'}).isDisabled(),true);
    await panel.getByRole('textbox',{name:'项目目标名称',exact:true}).fill('本月调整');
    await panel.getByRole('button',{name:'保存项目目标',exact:true}).click();
    await panel.getByText('本月调整',{exact:true}).waitFor();
    await history.getByText('项目目标历史版本 · 4 条',{exact:true}).waitFor();
    assert.match(await entries.first().innerText(),/更新 .*本月调整/);
    const annual=await p.evaluate(async goal=>{
     const {app}=window.fixture,year={...goal,id:crypto.randomUUID(),period:goal.period.slice(0,4),title:'年度目标'};
     await app.saveProjectGoal(year.id,year,await app.catalogVersion());return year;
    },original);
    await history.getByText('项目目标历史版本 · 5 条',{exact:true}).waitFor();
    const [download]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'导出项目目标',exact:true}).click()]);
    assert.equal(download.suggestedFilename(),'todo-v3-project-goals.json');
    const file=JSON.parse(await readFile(await download.path(),'utf8')),updated={...original,title:'本月调整'};
    assert.equal(file.format,'todo-v3-project-goals');assert.equal(file.version,1);
    assert.equal(new Date(file.exportedAt).toISOString(),file.exportedAt);
    assert.deepEqual(file.goals,[updated,annual]);
    assert.deepEqual(file.history.map(v=>v.action),['create','delete','create','update','create']);
    assert.deepEqual(file.history.map(v=>v.goal),[original,original,original,updated,annual]);
    assert.equal(file.history[1].at,stamp);
    assert.deepEqual(await entries.locator('time').evaluateAll(nodes=>nodes.map(n=>n.dateTime)),file.history.map(v=>v.at).reverse());
    await p.evaluate(async taskId=>{
     const {app}=window.fixture,task=await app.find(taskId);
     await app.execute({type:'task.delete',id:task.id,baseRevision:task.revision});
    },original.taskIds[0]);
    await panel.getByText('不可用任务',{exact:true}).waitFor();
    p.once('dialog',d=>d.accept());await entries.last().getByRole('button',{name:'恢复此版本'}).click();
    await panel.getByRole('alert').filter({hasText:'目标关联已不可用'}).waitFor();
    assert.equal(await entries.count(),5);
    await panel.getByText('本月调整',{exact:true}).waitFor();
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_PROJECT_GOAL_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('项目目标按原词重试任务搜索，输入变化与关闭草稿均中止旧请求',()=>localWorkspace(async(p,engine)=>{
 const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
 async function open(p){
  const side=p.locator('.sidebar');await revealMore(side);const section=button(side,'工作台工具');
  if(await section.getAttribute('aria-expanded')==='false')await section.click();
  await button(side,'目标管理').click();
  const panel=p.locator('details.review-section').filter({has:p.locator('summary').filter({hasText:'项目关联目标'})});
  await panel.locator('summary').click();
  await button(panel,'新建项目目标').click();
  await panel.getByRole('textbox',{name:'项目目标名称',exact:true}).fill('本月开发目标');
  await panel.getByRole('textbox',{name:'搜索关联任务',exact:true}).fill('检查 V3 索引性能');
  return panel;
 }
 const panel=await open(p),input=panel.getByRole('textbox',{name:'搜索关联任务',exact:true});
 const search=button(panel,'搜索任务'),link=button(panel,'关联任务'),next=button(panel,'下一页任务');
 const task='检查 V3 索引性能',result=title=>panel.locator('.review-rows').getByText(title,{exact:true});
 await p.evaluate(()=>{
  const {app}=window.fixture,prior=app.taskPage;
  const state=window.searchState={attempts:[],submitted:0,retryNext:false};
  document.querySelector('[aria-label="搜索关联任务"]').form.addEventListener('submit',e=>{state.submitted++;e.preventDefault()});
  app.taskPage=async(query,limit,token,signal)=>{
   state.attempts.push({text:query.text,next:!!token});
   if(state.attempts.length===1)throw Error('模拟任务搜索读取失败');
   if(token&&!state.retryNext){state.retryNext=true;throw Error('模拟翻页失败')}
   const page=await prior(query,query.text==='整理'?1:limit,token,signal);
   if(state.wrongVersion)return {...page,viewVersion:'999999999'};
   if(state.delay){
    state.delay=false;state.signal=signal;
    await new Promise(resolve=>state.release=resolve);
    state.release=null;
    throw Error('过期的搜索失败');
   }
   return page;
  };
 });
 await search.click();
 await panel.getByText(/模拟任务搜索读取失败/).waitFor();
 await search.click();
 await result(task).waitFor();
 assert.equal(await link.count(),1);
 assert.deepEqual(await p.evaluate(()=>window.searchState.attempts.map(a=>a.text)),[task,task]);

 const name=panel.getByRole('textbox',{name:'项目目标名称',exact:true});
 const long='🧠'.repeat(100);
 await name.fill(long+'超');
 assert.equal(await name.inputValue(),long+'超');
 await panel.getByText(/目标名称最多 100/).waitFor();
 await name.fill(long);
 assert.equal(await name.inputValue(),long);
 assert.equal(await panel.getByText(/目标名称最多 100/).count(),0);

 await input.fill(long+long+'超');
 assert.equal(await input.inputValue(),long+long+'超');
 assert.equal(await search.isDisabled(),true);
 await input.press('Enter');
 assert.equal(await p.evaluate(()=>window.searchState.attempts.length),2);
 await input.fill(long+long);
 assert.equal(await input.inputValue(),long+long);
 assert.equal(await search.isEnabled(),true);
 await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
 assert.equal(await p.evaluate(()=>window.searchState.attempts.length),2);
 await input.fill('整理');
 assert.equal(await link.count(),0);
 await input.press('Enter');
 await next.waitFor();
 assert.equal(await p.evaluate(()=>window.searchState.submitted),0);
 const first=await panel.locator('.review-rows .record-row span').first().innerText();
 await next.click();
 await panel.getByText(/模拟翻页失败/).waitFor();
 await result(first).waitFor();
 await next.click();
 await result(first).waitFor({state:'detached'});
 await link.first().waitFor();
 assert.equal(await panel.getByText(/模拟翻页失败/).count(),0);

 await p.evaluate(()=>{window.searchState.wrongVersion=true});
 await search.click();
 await panel.getByText(/任务搜索版本已变化/).waitFor();
 assert.equal(await link.count(),0);
 await p.evaluate(()=>{window.searchState.wrongVersion=false;window.searchState.delay=true});
 await search.click();
 await p.waitForFunction(()=>typeof window.searchState.release==='function');
 await input.fill(task);
 assert(await p.evaluate(()=>window.searchState.signal?.aborted));
 await search.click();
 await result(task).waitFor();
 await p.evaluate(()=>window.searchState.release());
 await p.waitForFunction(()=>!window.searchState.release);
 await link.click();
 await panel.getByText('已关联 1/30 项',{exact:true}).waitFor();
 assert.equal(await panel.getByText(/过期的搜索失败/).count(),0);

 await p.evaluate(()=>{window.searchState.delay=true});
 await search.click();
 await p.waitForFunction(()=>typeof window.searchState.release==='function');
 await button(panel,'取消').click();
 assert(await p.evaluate(()=>window.searchState.signal?.aborted));
 await p.evaluate(()=>window.searchState.release());
 await button(panel,'新建项目目标').click();
 assert.equal(await input.inputValue(),'');
 assert.equal(await link.count(),0);
 assert.equal(await panel.getByText(/过期的搜索失败/).count(),0);
 console.log('V3_PROJECT_SEARCH_RETRY_OK',engine);
}));
