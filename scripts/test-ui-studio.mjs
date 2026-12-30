// Offline synthetic demo only. Captures reference screenshots and verifies
// geometry, keyboard focus, semantic contrast and reduced-motion behavior.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
const origin='http://127.0.0.1:4198';
const status=await fetch(origin+'/_todo_v3_demo.json').then(r=>r.json());
assert.equal(status.kind,'todo-v3-local-demo');
const out=resolve('test-results/studio-visual');mkdirSync(out,{recursive:true});
const results=[],contrastResults=[];
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const choose=async(name,label)=>{const control=p.locator('[aria-label='+JSON.stringify(name)+']');await control.getByRole('button',{name:label,exact:true}).or(control.getByRole('radio',{name:label,exact:true})).click()};
  const capture=async name=>{await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:resolve(out,engine.name()+'-'+name+'.png'),animations:'disabled'});};
  await p.goto(origin+'/components.html');await p.getByRole('heading',{name:'组件展厅',exact:true}).waitFor();
  await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
  const primary=p.getByRole('button',{name:'主要操作',exact:true});
  for(const theme of ['浅色','深色']){
   await choose('展厅主题',theme);
   for(const accent of ['晴空','松石','鸢尾','蔷薇','石墨']){
    await p.getByRole('combobox',{name:'展厅强调色'}).click();
    await p.getByRole('option',{name:accent,exact:true}).click();
    for(const [density,height] of [['紧凑',28],['标准',32],['舒展',36]]){
     await choose('展厅密度',density);
     for(const [font,size] of [['较小',12],['标准',13],['较大',14]]){
      await choose('展厅文字大小',font);
      const measured=await primary.evaluate(el=>({h:el.getBoundingClientRect().height,font:getComputedStyle(el).fontSize,overflow:document.documentElement.scrollWidth-innerWidth}));
      assert.ok(measured.h>=height&&measured.h<=height+2,JSON.stringify({theme,accent,density,font,measured}));assert.equal(measured.font,size+'px');assert.ok(measured.overflow<=1);
      results.push({engine:engine.name(),theme,accent,density,font, ...measured});
     }
    }
    const contrast=await p.evaluate(()=>{
     const s=getComputedStyle(document.documentElement);
     const color=n=>s.getPropertyValue(n).trim();
     const lum=c=>{const raw=c.slice(1),h=raw.length===3?[...raw].map(v=>v+v).join(''):raw;const a=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722};
     return [['--text','--bg'],['--muted','--bg'],['--muted','--panel'],['--accent-text','--active'],['--accent-contrast','--accent']].map(([fg,bg])=>{const a=color(fg),b=color(bg),x=lum(a),y=lum(b);return {fg,bg,a,b,ratio:(Math.max(x,y)+.05)/(Math.min(x,y)+.05)}});
    });
    for(const c of contrast){assert.ok(c.ratio>=4.5,JSON.stringify({theme,accent,...c}));contrastResults.push({engine:engine.name(),theme,accent,...c});}
   }
   await choose('展厅密度','标准');await choose('展厅文字大小','标准');
   await p.getByRole('combobox',{name:'展厅强调色'}).click();await p.getByRole('option',{name:'晴空',exact:true}).click();
   await p.evaluate(()=>scrollTo(0,0));await capture(theme==='浅色'?'gallery-light':'gallery-dark');
  }
  await choose('展厅主题','浅色');
  await primary.focus();await p.keyboard.press('Tab');await p.keyboard.press('Shift+Tab');
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.inputModality),'keyboard');
  assert.equal(await primary.evaluate(e=>document.activeElement===e),true);
  assert.ok(await primary.evaluate(e=>getComputedStyle(e).outlineStyle!=='none'&&parseFloat(getComputedStyle(e).outlineWidth)>=1));
  const trigger=p.getByRole('button',{name:'组合操作菜单'});
  await trigger.focus();await p.keyboard.press('Enter');await p.getByRole('menuitem',{name:'编辑任务'}).waitFor();
  assert.equal(await p.getByRole('menu').evaluate(e=>getComputedStyle(e).animationName),'none');
  await p.keyboard.press('ArrowDown');await p.keyboard.press('Escape');await p.getByRole('menu').waitFor({state:'hidden'});
  // Radix restores focus in its asynchronous unmount callback, after the menu is hidden.
  await p.waitForFunction(()=>document.activeElement?.textContent?.trim()==='组合操作菜单',null,{timeout:3000});
  assert.equal(await trigger.evaluate(e=>document.activeElement===e),true);
  const modalTrigger=p.getByRole('button',{name:'打开组合弹窗'});await modalTrigger.focus();await p.keyboard.press('Enter');
  const dialog=p.getByRole('dialog',{name:'组合控件示例'});await dialog.waitFor();
  for(let i=0;i<10;i++){await p.keyboard.press('Tab');assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)))}
  await capture('dialog');await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.activeElement?.textContent?.trim()==='打开组合弹窗',null,{timeout:3000});
  for(const [material,profile] of [['原生','legacy'],['玻璃','legacy'],['经典','studio']]){
   await choose('展厅材质',material);await p.waitForFunction(v=>document.documentElement.dataset.visualProfile===v,profile);
   assert.ok(await primary.isVisible());
   if(material!=='经典'){assert.equal(await p.getByRole('group',{name:'展厅视觉规范'}).getByRole('button',{name:'TODO Studio',exact:true}).isDisabled(),true)}
   await p.evaluate(()=>scrollTo(0,0));await capture('material-'+material);
  }
  await p.setViewportSize({width:390,height:844});await p.evaluate(()=>scrollTo(0,0));
  assert.ok(await primary.evaluate(e=>e.getBoundingClientRect().height>=44));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);await capture('gallery-mobile');
  await p.setViewportSize({width:1440,height:1000});
  await p.goto(origin+'/?settings');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
  const settings=p.getByRole('dialog',{name:'设置与数据管理'});await settings.waitFor();
  await settings.getByRole('button',{name:'外观与布局',exact:true}).click();await settings.getByRole('combobox',{name:'经典视觉规范'}).click();await p.getByRole('option',{name:'TODO Studio（新版）'}).click();await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
  await capture('settings');await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
  const side=p.locator('.sidebar');
  await side.getByRole('button',{name:'今天',exact:true}).click();await p.locator('.task-body').filter({hasText:'整理今天的任务'}).first().waitFor();await capture('tasks');
  for(const section of ['更多','业务模块']){const b=side.getByRole('button',{name:section,exact:true});if(await b.getAttribute('aria-expanded')==='false')await b.click()}
  for(const [name,key,selector] of [['月历','calendar','.v3-calendar-header'],['看板','board','.board-task-card'],['四象限','matrix','.board-column'],['统计','statistics','.stat-card'],['专注','focus','.timer-ring'],['习惯','habit','.habit-row']]){
   await side.getByRole('button',{name:name==='月历'?'日历':name,exact:true}).click();await p.getByRole('region',{name,exact:true}).locator(selector).first().waitFor();await capture(key);
  }
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close()}
}
writeFileSync(resolve(out,'matrix.json'),JSON.stringify({status,results,contrastResults},null,2));
console.log('STUDIO_UI_OK',results.length,'matrix cases; screenshots:',out);
