import test from 'node:test';
import assert from 'node:assert/strict';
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
     const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'工作台工具',exact:true});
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
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_PROJECT_GOAL_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
