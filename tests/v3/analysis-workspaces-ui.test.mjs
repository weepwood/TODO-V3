import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));

test('V3 statistics and review use compact surfaces and retain the previous statistics while refreshing',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'analysis-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
    if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'统计',exact:true}).click();
    const stats=p.getByRole('region',{name:'统计',exact:true}),tabs=stats.getByRole('group',{name:'统计视图',exact:true});
    await tabs.waitFor();
    const indicator=tabs.locator('.continuous-segment-indicator');
    const aligned=()=>p.waitForFunction(()=>{const el=document.querySelector('.v3-analysis-tabs'),i=el?.querySelector('.continuous-segment-indicator'),b=el?.querySelector('button[aria-pressed=true]');if(!i||!b)return false;const a=i.getBoundingClientRect(),r=b.getBoundingClientRect();return Math.abs(a.x-r.x)<1&&Math.abs(a.y-r.y)<1&&Math.abs(a.width-r.width)<1&&Math.abs(a.height-r.height)<1});
    await aligned();assert.equal(await indicator.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    const checkTrack=async locator=>{const g=await locator.evaluate(el=>{const s=getComputedStyle(el),button=el.querySelector('button[aria-pressed=true]'),lens=el.querySelector('.continuous-segment-indicator'),b=getComputedStyle(button),i=getComputedStyle(lens);return {outer:parseFloat(s.borderTopLeftRadius),inset:parseFloat(s.paddingTop)+parseFloat(s.borderTopWidth),button:parseFloat(b.borderTopLeftRadius),lens:parseFloat(i.borderTopLeftRadius),height:button.getBoundingClientRect().height,selectedBackground:b.backgroundColor}});assert.ok(Math.abs(g.button-Math.max(0,g.outer-g.inset))<.5&&Math.abs(g.lens-g.button)<.5,JSON.stringify(g));assert.equal(g.selectedBackground,'rgba(0, 0, 0, 0)');if(viewport.width<860)assert.ok(g.height>=44);};
    await checkTrack(tabs);
    const itemPadding=await tabs.locator('button[aria-pressed=true]').evaluate(el=>parseFloat(getComputedStyle(el).paddingLeft));assert.equal(itemPadding,viewport.width<860?6:14);

    await p.emulateMedia({reducedMotion:'no-preference'});
    const initial=await indicator.boundingBox();
    await p.evaluate(()=>{const el=document.querySelector('.v3-analysis-tabs');window.segmentProbe={node:el.querySelector('.continuous-segment-indicator')};el.querySelectorAll('button')[2].click()});
    await p.waitForFunction(()=>{const el=document.querySelector('.v3-analysis-tabs'),i=el.querySelector('.continuous-segment-indicator'),b=el.querySelector('button[aria-pressed=true]');return i===window.segmentProbe.node&&Math.abs(i.getBoundingClientRect().x-b.getBoundingClientRect().x)>1});
    await p.evaluate(()=>document.querySelectorAll('.v3-analysis-tabs button')[1].click());
    await aligned();assert.ok((await indicator.boundingBox()).x>initial.x);
    await tabs.getByRole('button',{name:'任务概览',exact:true}).click();await aligned();
    await p.emulateMedia({reducedMotion:'reduce'});
    console.log('V3_SEGMENT_CONTINUITY_OK',engine.name(),viewport.width);

    const check=async name=>{const g=await p.evaluate(()=>{const c=document.querySelector('.task-content');return{width:innerWidth,doc:document.documentElement.scrollWidth,content:c.clientWidth,scroll:c.scrollWidth,height:c.scrollHeight}});assert.ok(g.doc<=g.width+1&&g.scroll<=g.content+1,JSON.stringify(g));console.log('V3_ANALYSIS_LAYOUT',engine.name(),viewport.width,name,JSON.stringify(g))};
    assert.equal(await stats.getByRole('button',{name:'回顾报告',exact:true}).count(),0);
    assert.equal(await stats.locator('.v3-forecast-disclosure').evaluate(e=>e.open),false);
    assert.equal(await stats.locator('.points-dashboard').isVisible(),false);
    const metricGeometry=async locator=>{const result=await locator.evaluate(el=>{const cards=[...el.children];return cards.map(card=>{const s=getComputedStyle(card),value=card.querySelector('.metric-value'),unit=card.querySelector('.metric-unit'),label=card.querySelector('small');return {pad:parseFloat(s.paddingTop),expectedPadding:parseFloat(s.getPropertyValue('--metric-padding')),radius:parseFloat(s.borderTopLeftRadius),expectedRadius:parseFloat(s.getPropertyValue('--radius-surface')),overflow:card.scrollWidth-card.clientWidth,valueSize:parseFloat(getComputedStyle(value).fontSize),unitSize:unit?parseFloat(getComputedStyle(unit).fontSize):null,labelOverflow:label.scrollWidth-label.clientWidth}})});for(const g of result){assert.ok(g.overflow<=1&&g.labelOverflow<=1&&g.radius===g.expectedRadius&&g.pad===g.expectedPadding,JSON.stringify(g));if(g.unitSize!==null)assert.ok(g.unitSize<g.valueSize,JSON.stringify(g))}};
    await metricGeometry(stats.locator('.stats-overview-metrics'));
    // Test layout only: temporary synthetic display strings, not persisted data or altered business calculations.
    const metric=stats.locator('.stats-overview-metrics .metric-value').first();
    const originalMetric=await metric.textContent();await metric.evaluate(el=>el.textContent='123456789012345678901234567890');
    await metricGeometry(stats.locator('.stats-overview-metrics'));await metric.evaluate((el,value)=>el.textContent=value,originalMetric);
    await check('overview');await p.screenshot({path:'/tmp/todo-v3-analysis-'+engine.name()+'-overview-'+viewport.width+'.png'});
    await stats.locator('.v3-forecast-disclosure summary').click();await stats.getByRole('heading',{name:'效率趋势与时长参考',exact:true}).waitFor();await stats.locator('.v3-forecast-disclosure summary').click();
    const visibility=async expected=>{const items=await stats.locator('.stats').evaluate(el=>[...el.children].filter(n=>n.hasAttribute('data-analysis-section')||n.matches('.stats-overview-metrics,.points-dashboard')).map(n=>({panel:n.dataset.analysisSection||(n.matches('.points-dashboard')?'points':'overview'),hidden:n.hidden,display:getComputedStyle(n).display})));assert.ok(items.length>2);for(const item of items){assert.equal(item.hidden,item.panel!==expected,JSON.stringify(item));assert.equal(item.display==='none',item.panel!==expected,JSON.stringify(item))}};
    await visibility('overview');
    await tabs.getByRole('button',{name:'活动分析',exact:true}).click();await visibility('activity');
    const heat=stats.getByRole('group',{name:'热力图指标',exact:true}).getByRole('button',{name:'专注时间',exact:true});await heat.click();
    await stats.locator('.activity-drill').waitFor();await check('activity');
    await tabs.getByRole('button',{name:'任务积分',exact:true}).click();await stats.getByRole('region',{name:'积分兑换',exact:true}).waitFor();await visibility('points');await check('points');
    const pointsSearch=stats.getByRole('textbox',{name:'搜索积分明细',exact:true});await pointsSearch.fill('retained-filter');
    await tabs.getByRole('button',{name:'活动分析',exact:true}).click();assert.equal(await heat.getAttribute('aria-pressed'),'true');await visibility('activity');
    await tabs.getByRole('button',{name:'任务积分',exact:true}).click();assert.equal(await pointsSearch.inputValue(),'retained-filter');await visibility('points');
    await tabs.getByRole('button',{name:'活动分析',exact:true}).click();await visibility('activity');
    // A synthetic write invalidates the statistic without unmounting its filters.
    await p.evaluate(async()=>{const app=window.fixture.app,original=app.statisticsWorkspace;window.fixture.statsProbe={original,holds:[],node:document.querySelector('.stats')};app.statisticsWorkspace=async(...args)=>{const data=await original(...args);return new Promise((resolve,reject)=>window.fixture.statsProbe.holds.push({resolve:()=>resolve(data),reject:()=>reject(Error('synthetic stats read failure'))}))};const list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'Synthetic refresh',notes:'',priority:0})});
    await p.waitForFunction(()=>window.fixture.statsProbe.holds.length>0);
    assert.equal(await p.evaluate(()=>document.querySelector('.stats')===window.fixture.statsProbe.node&&document.querySelector('.stats').parentElement.inert),true);
    assert.equal(await stats.locator('.stats').getAttribute('data-analysis-panel'),'activity');
    await p.evaluate(()=>window.fixture.statsProbe.holds.at(-1).reject());await stats.getByRole('alert').filter({hasText:'synthetic stats read failure'}).waitFor();
    assert.equal(await p.evaluate(()=>document.querySelector('.stats')===window.fixture.statsProbe.node&&document.querySelector('.stats').parentElement.inert),true);
    await p.evaluate(()=>window.fixture.app.statisticsWorkspace=window.fixture.statsProbe.original);
    await stats.getByRole('button',{name:'重新读取',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('.stats')?.parentElement.inert);
    assert.equal(await heat.getAttribute('aria-pressed'),'true');
    assert.equal(await p.evaluate(()=>document.querySelector('.stats')===window.fixture.statsProbe.node),true);
    await stats.getByRole('button',{name:'任务回顾',exact:true}).click();
    const review=p.getByRole('region',{name:'任务回顾',exact:true});await review.locator('.review-metrics').waitFor();await check('review');
    await metricGeometry(review.locator('.review-metrics'));
    await checkTrack(review.getByRole('group',{name:'回顾周期',exact:true}));
    await checkTrack(review.getByRole('group',{name:'报告展示模式',exact:true}));

    await p.screenshot({path:'/tmp/todo-v3-analysis-'+engine.name()+'-review-'+viewport.width+'.png'});
    assert.equal(await review.locator('.closeout-section').evaluate(e=>e.open),false);
    await review.locator('.closeout-section summary').click();await review.getByRole('button',{name:'选择全部可安排任务',exact:true}).waitFor();await review.locator('.closeout-section summary').click();
    await review.getByRole('button',{name:'保存快照',exact:true}).click();await review.getByText('已保存本机快照',{exact:true}).waitFor();
    await p.evaluate(()=>window.fixture.close());
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
