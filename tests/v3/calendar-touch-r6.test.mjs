import {openSidebarGroup} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
import fs from 'node:fs';
test('R6 dense calendar coordinate audit',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));



 const output=process.env.R64_OUTPUT,baseline=process.env.R64_BASELINE==='1',results=[];
 try{for(const engine of baseline?[chromium]:[chromium,webkit]){
 const b=await engine.launch();try{for(const width of baseline?[390]:[390,1440]){for(const theme of baseline?['light']:['light','dark']){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},hasTouch:width===390,isMobile:width===390,timezoneId:'Asia/Tokyo',deviceScaleFactor:1,reducedMotion:'reduce'});
 p.setDefaultTimeout(10000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?r64');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const side=p.locator('.sidebar'),settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const nav=async(name)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();if(width===390||name==='周历')await openSidebarGroup(side,'规划视图');await side.getByRole('button',{name:name==='月历'&&width>860?'日历':name,exact:true}).click();};
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 const targetDate=await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+3);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
 const tap=async(x,y)=>width===390?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 const detail=p.locator('aside.details [data-inspector=true]'),title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 const closeDetail=async()=>{if(await detail.isVisible()){await p.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'hidden'});}};
 const shot=async(label)=>{if(output)await p.screenshot({path:output+'/'+engine.name()+'-'+width+'-'+theme+'-'+label+'.png',animations:'disabled'})};
 for(const mode of ['月历','周历']){
 await nav(mode);const region=p.getByRole('region',{name:mode,exact:true});
 await region.getByLabel('规划日期').fill(targetDate);
 const event=i=>region.locator('[data-planning-event="task:40000000-0000-4000-8000-'+String(8000+i).padStart(12,'0')+'"]').first();
 await event(0).waitFor();await event(0).scrollIntoViewIfNeeded();await shot(mode+'-grid');
 const probes=[];
 for(const i of [0,1,2]){for(const [dx,dy] of baseline?[[0,0],[0,-12],[0,12],[-12,0],[12,0]]:[[0,0]]){
 const e=event(i);await e.scrollIntoViewIfNeeded();const box=await e.boundingBox();assert.ok(box);
 const x=Math.round(box.x+box.width/2+dx),y=Math.round(box.y+box.height/2+dy);
 const hit=await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-planning-event]')?.getAttribute('data-planning-event')??null,[x,y]);
 await tap(x,y);
 if(baseline)await p.waitForTimeout(450);else await title.waitFor();
 const actual=await detail.isVisible()?await title.inputValue():null;
 const create=await p.getByRole('dialog',{name:'新建全天事件'}).isVisible();
 probes.push({i,dx,dy,width:box.width,height:box.height,hit,actual,create});
 assert.equal(create,false);if(!baseline)assert.equal(actual,'R64 short '+i);
 await closeDetail();
 if(!actual)await region.getByLabel('规划日期').fill(targetDate);
 }}
 const listProbes=[];
 if(!baseline){
 const trigger=region.getByRole('button',{name:/查看当日日程/});await trigger.scrollIntoViewIfNeeded();const tb=await trigger.boundingBox();assert.ok(tb.height>=44,JSON.stringify({engine:engine.name(),width,theme,mode,trigger:tb,computed:await trigger.evaluate(e=>({height:getComputedStyle(e).height,minHeight:getComputedStyle(e).minHeight,transform:getComputedStyle(e).transform}))}));
 await tap(tb.x+tb.width/2,tb.y+tb.height/2);
 const list=region.getByRole('region',{name:'当日日程',exact:true});await list.waitFor();await shot(mode+'-list');
 for(const i of [0,1,2])for(const [dx,dy] of [[0,0],[0,-12],[0,12],[-12,0],[12,0]]){
 const row=list.locator('[data-day-event="task:40000000-0000-4000-8000-'+String(8000+i).padStart(12,'0')+'"]');
 await row.scrollIntoViewIfNeeded();const box=await row.boundingBox();assert.ok(box.width>=44&&box.height>=44,JSON.stringify({engine:engine.name(),width,theme,mode,box}));
 const x=Math.round(box.x+box.width/2+dx),y=Math.round(box.y+box.height/2+dy);
 const hit=await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-day-event]')?.getAttribute('data-day-event')??null,[x,y]);
 assert.equal(hit,await row.getAttribute('data-day-event'));await tap(x,y);await title.waitFor();const actual=await title.inputValue();assert.equal(actual,'R64 short '+i);
 assert.equal(await p.getByRole('dialog',{name:'新建全天事件'}).isVisible(),false);
 listProbes.push({i,dx,dy,width:box.width,height:box.height,hit,actual});await closeDetail();
 }
 const collapse=region.getByRole('button',{name:/收起当日日程/});await collapse.click();await list.waitFor({state:'hidden'});
 // Blank grid selection must not create an event or open an adjacent task.
 // Pick a genuinely empty coordinate away from event targets, not a narrow
 // gap within the browser's touch adjustment radius.
 const grid=region.locator('.v3-calendar-surface');
 const cells=grid.locator('.v3-calendar-day[data-date]');
 const dates=await cells.evaluateAll(es=>es.map(e=>e.dataset.date));
 const candidates=dates.filter(d=>d!==targetDate).sort((a,b)=>Math.abs(Date.parse(a)-Date.parse(targetDate))-Math.abs(Date.parse(b)-Date.parse(targetDate)));
 let point=null,emptyDate=null;
 for(const date of candidates){
 const cell=grid.locator('.v3-calendar-day[data-date="'+date+'"]').first();
 await cell.scrollIntoViewIfNeeded();
 const candidate=await cell.evaluate(e=>{
 const r=e.getBoundingClientRect(),events=[...document.querySelectorAll('[data-planning-event],.v3-calendar-more')].map(n=>n.getBoundingClientRect());
 let best=null;
 for(let y=Math.min(r.bottom-8,innerHeight-8);y>Math.max(r.top+8,8);y-=4)for(let x=r.left+8;x<r.right-8;x+=4){
 const h=document.elementFromPoint(x,y);
 if(!h||!e.contains(h)||h.closest('[data-planning-event],button,a,.v3-calendar-more'))continue;
 const clearance=Math.min(...events.map(b=>Math.hypot(Math.max(b.left-x,0,x-b.right),Math.max(b.top-y,0,y-b.bottom))));
 if(!best||clearance>best.clearance)best={x,y,clearance};
 }
 return best;
 });
 if(candidate&&candidate.clearance>=24){point=candidate;emptyDate=date;break;}
 }
 assert.ok(point,'blank day coordinate with >=24px clearance');
 console.log('R64_BLANK',engine.name(),width,theme,mode,emptyDate,JSON.stringify(point));await tap(point.x,point.y);await p.waitForTimeout(400);assert.equal(await detail.isVisible(),false,await detail.isVisible()?await title.inputValue():'');assert.equal(await p.getByRole('dialog',{name:'新建全天事件'}).isVisible(),false);
 await region.getByRole('button',{name:new RegExp('查看当日日程 · '+emptyDate.slice(5))}).waitFor();
 }
 const result={engine:engine.name(),width,theme,mode,probes,listProbes};results.push(result);console.log('R64_GRID',JSON.stringify(result));if(output)fs.writeFileSync(output+'/measurements.json',JSON.stringify(results,null,2)+'\n');
 }
 }finally{await p.close()}
 }}}finally{await b.close()}}
 }finally{await new Promise(resolve=>server.close(resolve))}
});
