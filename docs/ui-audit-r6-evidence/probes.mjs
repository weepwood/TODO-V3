import {chromium} from '/Volumes/data/Project/TODO-V3/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const out='/Volumes/data/Project/TODO-V3/docs/ui-audit-r6-evidence';
const b=await chromium.launch(), results=[];
const record=(name,data)=>{results.push({name,...data});fs.writeFileSync(out+'/interaction-probes.json',JSON.stringify(results,null,2));console.log(name,JSON.stringify(data));};
for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
 p.setDefaultTimeout(7000);await p.goto('http://127.0.0.1:4198/');await p.waitForFunction(()=>window.fixture);await p.locator('.task-body').first().waitFor();
 const shot=name=>p.screenshot({path:out+'/'+width+'-probe-'+name+'.png'});
 const click=(x,y)=>width===390?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 const side=p.locator('.sidebar');
 const nav=async(name,section)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();if(section){const s=side.getByRole('button',{name:section,exact:true});if(await s.getAttribute('aria-expanded')==='false')await s.click()}await side.getByRole('button',{name,exact:true}).click();await p.waitForTimeout(350)};
 await nav('今天');
 const check=p.getByRole('button',{name:'完成 整理今天的任务',exact:true});await check.waitFor();
 const hit=async(loc)=>loc.evaluate(el=>{const r=el.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2;return {w:r.width,h:r.height,cx,cy,points:[0,8,12,20,24].map(d=>({d,hit:[[d,0],[-d,0],[0,d],[0,-d]].map(([x,y])=>{const n=document.elementFromPoint(cx+x,cy+y);return n===el||el.contains(n)})}))}});
 const geom=await hit(check);record('completion-hit-'+width,geom);
 const target=width===390?20:12;
 await click(geom.cx+target,geom.cy);await p.waitForTimeout(450);
 const outsideCompleted=await check.count()===0;record('completion-coordinate-'+width,{offset:target,completed:outsideCompleted});
 if(!outsideCompleted){await click(geom.cx,geom.cy);await p.waitForTimeout(450);}
 record('completion-center-'+width,{completed:await check.count()===0});
 await shot('completion');
 const summary=p.locator('summary').filter({hasText:'下一步行动'}).first();if(await summary.count()){
  const h=await hit(summary);record('summary-hit-'+width,h);
  const before=await summary.evaluate(el=>el.parentElement.open);
  await click(h.cx,h.cy+18);await p.waitForTimeout(150);record('summary-coordinate-'+width,{offset:18,before,after:await summary.evaluate(el=>el.parentElement.open)});
 }
 await nav('工作项目');
 record('list-title-'+width,{rows:await p.locator('.task-row .task-body').evaluateAll(els=>els.map(e=>({title:e.textContent,w:e.getBoundingClientRect().width,scroll:e.scrollWidth,child:e.querySelector('.task-title-text')?.getBoundingClientRect().width})))});
 const body=p.locator('.task-body').first();
 await body.focus();await p.keyboard.press('Tab');await p.keyboard.press('Shift+Tab');await p.waitForTimeout(100);
 record('keyboard-'+width,await p.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e);return {tag:e.tagName,text:e.textContent,cls:e.className,visible:e.matches(':focus-visible'),outline:s.outline,shadow:s.boxShadow}}));await shot('focus');
 if(width===1440){const row=p.locator('.task-row').first();const handle=row.locator('.drag-handle');await row.hover();const before=await row.boundingBox();await handle.hover();record('hover-'+width,{before,after:await row.boundingBox(),handle:await hit(handle)});await shot('hover');await handle.focus();await p.keyboard.press('Space');await p.waitForTimeout(200);record('drag-keyboard',{dragging:await row.getAttribute('data-dragging')});await shot('drag');await p.keyboard.press('Escape');}
 await nav('月历','规划视图');const event=p.getByRole('button',{name:'制定本周计划',exact:true}).first();if(await event.count()){const h=await hit(event);record('calendar-hit-'+width,h);await click(h.cx,h.cy);await p.waitForTimeout(350);record('calendar-coordinate-'+width,{detail:await p.locator('.details').isVisible()});if(await p.locator('.details').isVisible())await p.getByRole('button',{name:'关闭详情',exact:true}).click();}
 await nav('看板','规划视图');await p.getByText('暂无任务',{exact:true}).first().waitFor({state:'attached'});record('board-empty-'+width,{text:await p.getByText('暂无任务',{exact:true}).first().textContent()});await shot('empty-board');
 await nav('统计','业务模块');await p.locator('.stats').waitFor();await p.waitForTimeout(700);
 await p.evaluate(async()=>{const app=window.fixture.app,original=app.statisticsWorkspace;window.fixture.statsProbe={original,holds:[]};app.statisticsWorkspace=async(...args)=>{const data=await original(...args);return new Promise((resolve,reject)=>window.fixture.statsProbe.holds.push({resolve:()=>resolve(data),reject:()=>reject(Error('synthetic stats read failure'))}))};const list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'Synthetic refresh',notes:'',priority:0})});
 await p.waitForFunction(()=>window.fixture.statsProbe.holds.length>0);await shot('loading');
 record('loading-'+width,await p.evaluate(()=>({inert:document.querySelector('.stats')?.parentElement.inert,text:document.querySelector('.task-content').innerText.slice(0,400)})));
 await p.evaluate(()=>window.fixture.statsProbe.holds.at(-1).reject());const alert=p.getByRole('alert').filter({hasText:'synthetic stats read failure'});await alert.waitFor();await shot('error');
 record('error-'+width,{text:await alert.innerText()});
 await p.evaluate(()=>window.fixture.app.statisticsWorkspace=window.fixture.statsProbe.original);
 await p.getByRole('button',{name:'重新读取',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('.stats')?.parentElement.inert);record('retry-'+width,{inert:false});
 await p.close();
}
await b.close();console.log('DONE');
