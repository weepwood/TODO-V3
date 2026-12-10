import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 task title geometry and independent completion targets',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const results=[];
 try{
for(const engine of [chromium,webkit]){
 const b=await engine.launch();
 try{for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},timezoneId:'Asia/Tokyo',hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
 p.setDefaultTimeout(10000);await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);await p.locator('.task-body').first().waitFor();
 const side=p.locator('.sidebar'),settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const nav=async(name)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();await side.getByRole('button',{name,exact:true}).click();await p.getByRole('heading',{name,exact:true}).waitFor();await p.waitForTimeout(450)};
 for(const theme of ['light','dark']){
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 for(const [view,label] of [['today','今天'],['list','工作项目']]){
 await nav(label);
 const data=await p.locator('.task-row[data-row-id]').evaluateAll(els=>els.map(el=>{
 const r=e=>e.getBoundingClientRect(),body=el.querySelector('.task-body'),check=el.querySelector('.task-check'),meta=el.querySelector('.task-row-meta'),more=el.querySelector('.task-more'),title=body?.querySelector('.task-title-text');
 if(!body)return null;
 const a=r(body),c=r(check),m=r(meta),t=r(title),o=r(more);
 const s=getComputedStyle(check,'::before'),hit=(x,y)=>{const n=document.elementFromPoint(x,y);return n===check||check.contains(n)};
 return {title:title.textContent,body:a.width,titleWidth:t.width,bodyHeight:a.height,titleHeight:t.height,bodyScroll:body.scrollWidth,bodyClient:body.clientWidth,metaBelow:m.height===0||m.top>=a.bottom-1,check:[c.width,c.height],indicator:[parseFloat(s.width),parseFloat(s.height),s.inset],hit:[[-1,-1],[-1,1],[1,-1],[1,1],[0,0]].map(([x,y])=>hit(c.x+c.width/2+x*(c.width/2-2),c.y+c.height/2+y*(c.height/2-2))),visible:c.bottom<=el.closest('.task-content').getBoundingClientRect().bottom&&c.top>=el.closest('.task-content').getBoundingClientRect().top,bodyDisjoint:a.left>=c.right-.1&&a.right<=o.left+.1,bodyHit:(()=>{const n=document.elementFromPoint(a.x+a.width/2,a.y+a.height/2);return n===body||body.contains(n)})(),rowHeight:r(el).height,docWidth:document.documentElement.scrollWidth};
 })).then(x=>x.filter(Boolean));
 console.log('V3_ROW_GEOMETRY_OK',engine.name(),width,theme,view);
 assert.ok(data.length>=4);
 for(const d of data){assert.ok(d.body>=(width===390?200:350),JSON.stringify(d));assert.ok(d.bodyScroll<=d.bodyClient+1,JSON.stringify(d));assert.equal(d.docWidth,width);assert.deepEqual(d.check,width===390?[44,44]:[32,32]);assert.ok(d.bodyDisjoint);if(width===390)assert.ok(d.metaBelow);else {assert.equal(d.indicator[2],'8px');assert.equal(d.indicator[0],14);assert.equal(d.indicator[1],14);}if(d.visible)assert.ok(d.hit.every(Boolean),JSON.stringify(d));}
 results.push({engine:engine.name(),width,theme,view,data});
 }
 }
 if(width===390){
 await nav('个人学习');
 const simple=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'整理阅读资料'})});
 const rich=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'练习 TypeScript 类型设计'})});
 const measure=async row=>row.evaluate(el=>{const r=e=>e.getBoundingClientRect(),b=el.querySelector('.task-body'),m=el.querySelector('.task-row-meta'),t=el.querySelector('.task-title-text');return {height:r(el).height,body:r(b).width,title:r(t).width,meta:getComputedStyle(m).display,controls:[...el.querySelectorAll(':scope > button:not(.task-body)')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({w:r(e).width,h:r(e).height})),overflow:b.scrollWidth>b.clientWidth+1}});
 const a=await measure(simple),b=await measure(rich);
 assert.ok(a.height<=64&&a.body>=140&&a.meta==='none'&&!a.overflow,JSON.stringify(a));
 assert.ok(b.height>a.height&&b.body>=200&&b.meta!=='none'&&!b.overflow,JSON.stringify(b));
 assert.ok(a.controls.every(c=>c.w>=44&&c.h>=44),JSON.stringify(a));
 console.log('V3_COMPACT_ROW_OK',engine.name(),JSON.stringify({simple:a,rich:b}));
 }
 await nav('今天');
 const body=p.locator('.task-body').filter({hasText:'整理今天的任务'});const check=p.getByRole('button',{name:'完成 整理今天的任务',exact:true});const r=await check.boundingBox();
 const click=(x,y)=>width===390?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 await click(r.x+r.width-2,r.y+r.height-2);await check.waitFor({state:'detached'});assert.equal(await p.locator('.details').isVisible(),false);
 const done=p.getByRole('button',{name:'取消完成 整理今天的任务',exact:true});if(await done.isVisible()){const rr=await done.boundingBox();await click(rr.x+2,rr.y+2);await check.waitFor();}
 else {await nav('收集箱');const rr=await done.boundingBox();await click(rr.x+2,rr.y+2);await check.waitFor();}
 const br=await body.boundingBox();await click(br.x+br.width-4,br.y+br.height/2);await p.locator('.details').waitFor();assert.equal(await check.count(),1);
 console.log('COORDINATE_PASS',engine.name(),width);
 await p.close();
 }}finally{await b.close()}
}
assert.equal(results.length,16);

 }finally{await new Promise(resolve=>server.close(resolve))}
});
