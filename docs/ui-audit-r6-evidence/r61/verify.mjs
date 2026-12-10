import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const out=process.env.R61_OUTPUT||fileURLToPath(new URL('./',import.meta.url));
fs.mkdirSync(out,{recursive:true});
const results=[];
for(const engine of [chromium,webkit]){
 const b=await engine.launch();
 try{for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},timezoneId:'Asia/Tokyo',hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
 p.setDefaultTimeout(10000);await p.goto('http://127.0.0.1:4198/');await p.waitForFunction(()=>window.fixture);await p.locator('.task-body').first().waitFor();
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
 console.log(engine.name(),width,theme,view,JSON.stringify(data));
 assert.ok(data.length>=4);
 for(const d of data){assert.ok(d.body>=(width===390?200:350),JSON.stringify(d));assert.ok(d.bodyScroll<=d.bodyClient+1,JSON.stringify(d));assert.equal(d.docWidth,width);assert.deepEqual(d.check,width===390?[44,44]:[32,32]);assert.ok(d.bodyDisjoint);if(width===390)assert.ok(d.metaBelow);else assert.equal(d.indicator[2],'8px');if(d.visible)assert.ok(d.hit.every(Boolean),JSON.stringify(d));}
 const file=engine.name()+'-'+width+'-'+theme+'-'+view+'.png';await p.screenshot({path:out+'/'+file,animations:'disabled'});results.push({engine:engine.name(),width,theme,view,file,data});fs.writeFileSync(out+'/geometry.json',JSON.stringify(results,null,2));
 }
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
console.log('DONE',results.length);
