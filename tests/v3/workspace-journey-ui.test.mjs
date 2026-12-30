import {localWorkspace} from './fixtures/local-workspace.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 capture, navigation, inspector and completion remain one continuous workflow',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'journey-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const byType=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents;
 const files={
  '/fixture.js':['application/javascript',byType('.js')],
  '/fixture.css':['text/css',byType('.css')],
  '/':['text/html; charset=utf-8','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>']
 };
 const server=createServer((req,res)=>{
  const file=files[new URL(req.url,'http://127.0.0.1').pathname];
  if(!file){res.writeHead(404).end();return}
  res.writeHead(200,{'Content-Type':file[0],'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'"}).end(file[1]);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{for(const width of [1440,390,320]){
   const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',timezoneId:'Asia/Shanghai'});
   try{
    p.setDefaultTimeout(12000);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const ready=async()=>{await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined)};
    const title='界面验收任务';
    await p.goto('http://127.0.0.1:'+server.address().port+'/');await ready();
    if(width<860){
     const mobile=p.locator('header.toolbar[data-surface="mobile"]');
     await mobile.getByRole('button',{name:'全局搜索',exact:true}).waitFor();
     assert.equal(await mobile.getByRole('button',{name:'工作台操作',exact:true}).count(),0);
     assert.equal(await mobile.getByRole('button',{name:'切换详情面板',exact:true}).count(),0);
    }else{
     assert.equal(await p.locator('header.toolbar[data-surface="mobile"]').count(),0);
     await p.getByRole('button',{name:'隐藏清单栏',exact:true}).waitFor();
    }
    const workbench=p.locator('[data-task-canvas="editorial"]');
    await workbench.getByRole('heading',{name:'收集箱',exact:true}).waitFor();
    await workbench.getByRole('group',{name:'任务列表操作',exact:true}).waitFor();
    await workbench.getByRole('region',{name:'快速录入',exact:true}).waitFor();
    const filter=p.getByRole('button',{name:'筛选任务',exact:true});
    await p.waitForFunction(()=>document.querySelector('.v3-filter-trigger')!==null);
    assert.equal(await filter.locator('span').textContent(),'筛选');
    const capture=p.getByLabel('新任务名称',{exact:true});
    await capture.waitFor();
    const geometry=await workbench.evaluate(host=>{
     const group=host.querySelector('.task-group'),section=group?.querySelector('.list-caption'),row=group?.querySelector('.task-row'),h=host.querySelector('h1');
     const style=node=>getComputedStyle(node);
     const capture=host.querySelector('.v3-editorial-capture'),probe=document.createElement('span');
     probe.style.position='absolute';host.append(probe);
     const color=name=>{probe.style.color='var(--'+name+')';return style(probe).color};
     const card=color('card'),line=color('line');probe.remove();
     return {group:style(group).boxShadow,groupFill:style(group).backgroundColor,headerFill:style(section).backgroundColor,
      card,line,groupBorder:[style(group).borderLeftWidth,style(group).borderLeftStyle,style(group).borderLeftColor,style(group).borderRadius],
      captureFill:style(capture).backgroundColor,captureShadow:style(capture).boxShadow,
      radius:style(section).borderTopLeftRadius,firstRowY:row.getBoundingClientRect().top,titleY:h.getBoundingClientRect().top,
      groupLabelX:section.querySelector('.group-collapse>span').getBoundingClientRect().left,
      titleX:row.querySelector('.task-title-text').getBoundingClientRect().left,
      captureX:host.querySelector('.quick-add input').getBoundingClientRect().left,
      captureBorder:[style(capture).borderInlineStartWidth,style(capture).borderInlineStartStyle,style(capture).borderInlineStartColor,style(capture).borderRadius]};
    });
    assert.equal(geometry.group,'none',JSON.stringify(geometry));
    assert.equal(geometry.groupFill,geometry.card,JSON.stringify(geometry));
    assert.deepEqual(geometry.groupBorder,['1px','solid',geometry.line,'16px']);
    assert.equal(geometry.headerFill,'rgba(0, 0, 0, 0)',JSON.stringify(geometry));
    assert.equal(geometry.radius,'0px');
    assert.ok(Math.abs(geometry.groupLabelX-geometry.titleX)<=8,JSON.stringify({width,geometry}));
    assert.deepEqual(geometry.captureBorder,['1px','dashed',geometry.line,'16px']);
    assert.equal(geometry.captureFill,geometry.card);
    assert.equal(geometry.captureShadow,'none');
    if(width>860)assert.equal(await workbench.locator('.quick-add kbd').innerText(),'Enter');
    assert.ok(Math.abs(geometry.captureX-geometry.titleX)<=2,JSON.stringify({width,geometry}));
    assert.ok(geometry.firstRowY-geometry.titleY<190,JSON.stringify({width,geometry}));
    if(width<860){
     const controls=await p.locator('.heading[data-task-heading=true] .view-toolbar > button').evaluateAll(buttons=>buttons.map(el=>{const box=el.getBoundingClientRect();return {y:box.y,height:box.height,left:box.left,right:box.right}}));
     assert.ok(controls.length>=3&&controls.every(x=>Math.abs(x.y-controls[0].y)<1&&x.height>=44&&x.left>=0&&x.right<=width),JSON.stringify({width,controls}));
     assert.ok(await filter.locator('span').isVisible(),'compact filter has a readable label');
    }
    if(width===1440){
     const side=p.locator('.sidebar'), common=side.getByRole('button',{name:'常用',exact:true}),inbox=side.getByRole('button',{name:'收集箱',exact:true});
     await common.focus();await p.keyboard.press('ArrowDown');
     assert.equal(await inbox.evaluate(el=>document.activeElement===el),true);
     await p.keyboard.press('End');
     assert.equal(await side.getByRole('button',{name:'设置',exact:true}).evaluate(el=>document.activeElement===el),true);
     await p.keyboard.press('Home');
     assert.equal(await side.getByRole('button',{name:'任务',exact:true}).evaluate(el=>document.activeElement===el),true);
     await p.keyboard.press('ArrowDown');
     assert.equal(await side.getByRole('button',{name:'全局搜索',exact:true}).evaluate(el=>document.activeElement===el),true);
     await p.keyboard.press('ArrowDown');
     assert.equal(await common.evaluate(el=>document.activeElement===el),true);
     await p.keyboard.press('Enter');
     await inbox.waitFor({state:'hidden'});
     await workbench.getByRole('heading',{name:'收集箱',exact:true}).waitFor();
     await p.keyboard.press('ArrowDown');
     assert.equal(await side.getByRole('button',{name:'我的清单',exact:true}).evaluate(el=>document.activeElement===el),true);
     await common.click();
    }
    const initialRow=workbench.locator('.task-row').first();
    const directDate=initialRow.getByRole('button',{name:'改期 整理今天的任务',exact:true});
    await directDate.press('Enter');
    const directDialog=p.getByRole('dialog',{name:'选择日期',exact:true});
    await directDialog.waitFor();await p.keyboard.press('Escape');await directDialog.waitFor({state:'hidden'});
    assert.equal(await p.locator('.details').count(),0,'edit date without entering task detail');
    const pick=workbench.getByRole('button',{name:'清单管理',exact:true});
    assert.equal(await workbench.getByRole('button',{name:'选择任务',exact:true}).count(),0,'no duplicate toolbar entry');
    assert.equal(await initialRow.locator('.multi-toggle').count(),0,'normal rows must not show two checkboxes');
    await pick.press('Enter');
    await p.getByRole('menuitem',{name:'选择任务',exact:true}).click();
    const bar=workbench.getByRole('group',{name:'任务选择',exact:true});
    await bar.getByText('未选择任务',{exact:true}).waitFor();
    const toggle=initialRow.locator('.multi-toggle');
    await toggle.waitFor();
    const sameTrack=await initialRow.evaluate(row=>{
     const check=row.querySelector('.multi-toggle').getBoundingClientRect(),more=row.querySelector('.task-more').getBoundingClientRect();
     return {drift:Math.abs((check.top+check.bottom-more.top-more.bottom)/2),w:check.width,h:check.height};
    });
    assert.ok(sameTrack.drift<1&&sameTrack.w>=(width<860?44:32)&&sameTrack.h>=(width<860?44:32),JSON.stringify({width,sameTrack}));
    assert.equal(await initialRow.locator('.task-check').count(),0,'selection mode cannot accidentally complete the task');
    await toggle.click();
    await bar.getByText('已选 1 项',{exact:true}).waitFor();
    if(width<860){
     const fold=bar.locator('summary').filter({hasText:'改优先级'});
     await fold.click();await bar.getByRole('combobox',{name:'批量优先级',exact:true}).waitFor();await fold.click();
    }
    assert.equal(await p.locator('.details').count(),0);
    await toggle.click();await bar.getByText('未选择任务',{exact:true}).waitFor();
    await bar.getByRole('button',{name:'选择本页待办',exact:true}).click();
    await bar.getByText('已选 2 项',{exact:true}).waitFor();
    await bar.getByRole('button',{name:'退出选择',exact:true}).press('Escape');
    await bar.waitFor({state:'hidden'});
    assert.equal(await initialRow.locator('.multi-toggle').count(),0);
    await p.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='清单管理');
    await capture.fill(title+' 今天 !2');
    await capture.press('Enter');
    const task=p.locator('.task-body').filter({hasText:title});await task.waitFor();
    const rows=()=>p.evaluate(async target=>(await window.fixture.app.contentImage()).rows.filter(row=>row.kind==='task'&&row.title===target),title);
    const [created]=await rows();assert.equal((await rows()).length,1);assert.equal(created.priority,2);
    assert.notEqual(created.start,null);
    if(width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    await p.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
    await p.getByRole('heading',{name:'今天',exact:true}).waitFor();
    await task.click();
    const detail=p.locator('.details');
    await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
    assert.equal(await detail.getByText('检查项尚有待确认修改，或超过排序预算。',{exact:true}).count(),0,'an empty checklist must not show a reorder warning');
    const visibleSections=()=>detail.locator('[data-detail-section]').evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>n.dataset.detailSection));
    assert.deepEqual(await visibleSections(),['properties','notes','checklist','children','focus']);
    assert.equal(await detail.getByRole('button',{name:'更多详情',exact:true}).count(),0);
    assert.equal(await detail.getByRole('button',{name:'分区导航',exact:true}).count(),0);
    const manage=detail.getByRole('button',{name:/^任务设置：/});
    const back=detail.getByRole('button',{name:'返回任务',exact:true});
    const quick=detail.getByRole('group',{name:'任务快捷属性'});
    const date=quick.getByRole('button',{name:'计划日期',exact:true});
    await date.click();
    const picker=p.getByRole('dialog',{name:'计划日期选择器',exact:true});await picker.waitFor();
    await p.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
    await quick.getByRole('button',{name:'时间设置',exact:true}).click();
    await detail.getByRole('heading',{name:'安排任务',exact:true}).waitFor();
    assert.deepEqual(await visibleSections(),['plan']);
    assert.equal(await detail.getByRole('button',{name:'计划日期',exact:true}).count(),1);
    await back.click();
    await manage.click();
    await detail.getByRole('combobox',{name:'移动任务',exact:true}).waitFor();
    await detail.getByRole('button',{name:'关联任务',exact:true}).click();
    await detail.getByRole('region',{name:'组织关系',exact:true}).waitFor();
    await detail.getByRole('button',{name:'活动与系列历史',exact:true}).click();
    await detail.getByRole('group',{name:'任务已知时间',exact:true}).waitFor();
    await back.click();
    await detail.getByRole('button',{name:'附件',exact:true}).click();
    await detail.getByRole('region',{name:'高级任务属性',exact:true}).waitFor();
    await back.click();
    assert.deepEqual(await visibleSections(),['properties','notes','checklist','children','focus']);
    if(width===1440){
     const editor=detail.getByRole('textbox',{name:'任务标题',exact:true});
     await manage.click();await detail.getByRole('button',{name:'自动保存：开',exact:true}).click();await back.click();
     await editor.fill(title+' 草稿');
     await detail.getByText('有未保存的修改',{exact:true}).waitFor();
     // A breakpoint must not remount the editing session or persist its draft.
     await p.setViewportSize({width:390,height:844});
     await p.locator('.compact-mobile .detail-header').waitFor();
     assert.equal(await editor.inputValue(),title+' 草稿');
     assert.equal((await rows())[0].title,title);
     assert.equal((await rows()).length,1);
     await p.setViewportSize({width:1440,height:900});
     await p.locator('.v3-shell:not(.compact-mobile) .detail-header').waitFor();
     assert.equal(await editor.inputValue(),title+' 草稿');
     await editor.fill(title);
     await detail.getByText('已保存到本机',{exact:true}).waitFor();
    }
    await detail.getByRole('button',{name:'关闭详情',exact:true}).click();
    await detail.waitFor({state:'hidden'});
    const complete=p.getByRole('button',{name:'完成 '+title,exact:true});
    await complete.press('Space');
    await waitForState(p,async id=>(await window.fixture.app.find(id))?.status==='completed',created.id,{timeout:12000});
    await p.reload();await ready();
    const persisted=await rows();assert.equal(persisted.length,1);
    assert.equal(persisted[0].status,'completed');assert.equal(persisted[0].id,created.id);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.deepEqual(errors,[]);
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_WORKSPACE_JOURNEY_OK',engine.name(),width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('刷新替代工作台旧请求时取消旧的分页读取，迟到结果不影响新页面',()=>localWorkspace(async(page,engine)=>{
 await page.evaluate(()=>{
  const {app}=window.fixture,read=app.taskWorkspace;
  let unblock;
  const gate=new Promise(resolve=>{unblock=resolve});
  const p=window.pageProbe={calls:0,release:unblock,ready:false,late:'',restore:()=>{app.taskWorkspace=read}};
  app.taskWorkspace=async(...args)=>{
   p.calls++;
   if(p.calls===1){
    p.signal=args[6];
    await gate;
    try{
     const data=await read(...args);
     p.late='unexpected success';
     return data;
    }catch(error){p.late=error.name;throw error}
   }
   const data=await read(...args);
   p.ready=true;
   return data;
  };
  app.refreshFromPeer();
 });
 try{
  await page.waitForFunction(()=>window.pageProbe.calls>=1);
  await page.evaluate(()=>window.fixture.app.refreshFromPeer());
  await page.waitForFunction(()=>window.pageProbe.ready);
  assert.equal(await page.evaluate(()=>window.pageProbe.signal?.aborted),true);
  await page.evaluate(()=>window.pageProbe.release());
  await page.waitForFunction(()=>!!window.pageProbe.late);
  assert.equal(await page.evaluate(()=>window.pageProbe.late),'AbortError');
  const target=page.locator('.task-body').filter({hasText:'整理今天的任务'});
  await target.click();
  await page.locator('.details').getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
  console.log('V3_WORKSPACE_PAGE_ABORT_OK',engine);
 }finally{await page.evaluate(()=>{window.pageProbe.release();window.pageProbe.restore()})}
}));
