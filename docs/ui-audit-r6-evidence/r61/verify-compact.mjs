import {chromium,webkit} from 'playwright';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const out=fileURLToPath(new URL('./',import.meta.url));
const results=[];
for(const engine of [chromium,webkit]){
 const b=await engine.launch();try{
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'Asia/Tokyo'});
 await p.goto('http://127.0.0.1:4198/');await p.waitForFunction(()=>window.fixture);await p.locator('.task-body').first().waitFor();
 const nav=async()=>{await p.getByRole('button',{name:'打开导航',exact:true}).click();await p.locator('.sidebar').getByRole('button',{name:'个人学习',exact:true}).click();await p.getByRole('heading',{name:'个人学习',exact:true}).waitFor();};
 await nav();
 for(const theme of ['light','dark']){
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 const simple=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'整理阅读资料'})});
 const rich=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'练习 TypeScript 类型设计'})});
 await simple.waitFor();await rich.waitFor();await p.waitForTimeout(300);
 const measure=async row=>row.evaluate(el=>{const r=e=>e.getBoundingClientRect(),b=el.querySelector('.task-body'),m=el.querySelector('.task-row-meta');return {height:r(el).height,body:r(b).width,meta:getComputedStyle(m).display,overflow:b.scrollWidth>b.clientWidth+1}});
 const a=await measure(simple),c=await measure(rich);if(a.height>64||c.height<=a.height||a.overflow||c.overflow)throw Error(JSON.stringify({a,c}));
 const file=engine.name()+'-390-'+theme+'-compact.png';await p.screenshot({path:out+'/'+file,animations:'disabled'});results.push({engine:engine.name(),theme,simple:a,rich:c,file});console.log(JSON.stringify(results.at(-1)));
 }
 await p.close();}finally{await b.close();}
}
fs.writeFileSync(out+'/compact-geometry.json',JSON.stringify(results,null,2)+'\n');
