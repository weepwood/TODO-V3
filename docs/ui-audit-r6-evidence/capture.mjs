import {chromium} from '/Volumes/data/Project/TODO-V3/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const out='/Volumes/data/Project/TODO-V3/docs/ui-audit-r6-evidence';
const browser=await chromium.launch({headless:true});
const results=[];
for(const width of [1440,390]){
const p=await browser.newPage({viewport:{width,height:width===1440?1000:844},timezoneId:'Asia/Tokyo',hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
p.setDefaultTimeout(7000);
p.on('pageerror',e=>console.log('PAGE_ERROR',width,e.message));
await p.goto('http://127.0.0.1:4198/');
await p.waitForFunction(()=>window.fixture||window.fixtureError);
if(await p.evaluate(()=>window.fixtureError))throw Error(await p.evaluate(()=>window.fixtureError));
await p.locator('.heading h1').waitFor();
console.log('INITIAL',width,await p.locator('.heading h1').textContent());
const side=p.locator('.sidebar'), settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
const nav=async(name,section)=>{
 if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();
 if(section){const s=side.getByRole('button',{name:section,exact:true});if(await s.getAttribute('aria-expanded')==='false')await s.click();}
 await side.getByRole('button',{name,exact:true}).click();
 await p.waitForTimeout(450);
};
const capture=async(view,theme)=>{
 await p.waitForTimeout(400);
 const file=width+'-'+theme+'-'+view+'.png';
 await p.screenshot({path:out+'/'+file,animations:'disabled'});
 const data=await p.evaluate(()=>{
 const root=document.querySelector('[role=dialog][data-state=open]')||document.querySelector('.task-content')||document.body;
 const shown=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight&&!e.closest('[inert],[aria-hidden=true]')};
 const name=e=>e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText?.trim().slice(0,75)||'';
 const controls=[...document.querySelectorAll('button,[role=button],summary,input,select,[role=combobox]')].filter(shown).map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {name:name(e),tag:e.tagName,cls:typeof e.className==='string'?e.className.slice(0,100):'',w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.x),y:Math.round(r.y),disabled:!!e.disabled,tab:e.tabIndex,fg:s.color,bg:s.backgroundColor}});
 return {title:document.title,theme:document.documentElement.dataset.theme,docWidth:document.documentElement.scrollWidth,rootWidth:root.clientWidth,rootScrollWidth:root.scrollWidth,headings:[...root.querySelectorAll('h1,h2,h3')].filter(shown).map(e=>({text:e.innerText,font:getComputedStyle(e).fontSize})),text:root.innerText.slice(0,2400),controls,small:controls.filter(c=>!c.disabled&&(c.w<24||c.h<24)),unnamed:controls.filter(c=>!c.name&&c.tag==='BUTTON')};
 });
 results.push({width,theme,view,file,...data});
 fs.writeFileSync(out+'/measurements.json',JSON.stringify(results,null,2));
 console.log('CAPTURE',width,theme,view,JSON.stringify({headings:data.headings,small:data.small.map(c=>[c.name,c.w,c.h]),unnamed:data.unnamed.map(c=>c.cls),text:data.text.slice(0,450)}));
};
const setTheme=async(theme)=>{await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:theme==='dark'?'深色':'浅色',exact:true}).click();await p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});};
await capture('initial','light');
for(const theme of ['light','dark']){
 if(theme==='dark')await setTheme(theme);
 for(const [view,name,section] of [['today','今天',null],['list','工作项目',null],['calendar','月历','规划视图'],['board','看板','规划视图'],['stats','统计','业务模块'],['review','任务回顾','工作台工具'],['goals','目标管理','工作台工具']]){
 try{await nav(name,section);if(view==='stats'||view==='review')await p.waitForTimeout(1400);await capture(view,theme);}
 catch(e){console.log('NAV_FAIL',width,theme,view,e.message.slice(0,450));if(width===390&&await side.isVisible())await p.keyboard.press('Escape');}
 }
 await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await capture('settings',theme);await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
}
await p.close();
}
await browser.close();console.log('DONE',results.length);
