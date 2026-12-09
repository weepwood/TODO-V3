import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const url='http://127.0.0.1:4201/comparison.html';
const names=['TODO V3 原版','Radix Themes','shadcn/ui','Mantine'];
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  for(const theme of ['浅色','深色']){
   await page.getByRole('button',{name:theme,exact:true}).click();
   for(const name of names){
    const frame=page.frameLocator('iframe[title="'+name+'"]');
    const add=frame.getByRole('button',{name:'新建任务',exact:true});
    await add.click({timeout:20000});
    await frame.getByRole('status').filter({hasText:'已新建示例任务'}).waitFor();
    await frame.getByRole('textbox',{name:'搜索任务'}).fill('示例');
    await frame.getByRole('switch',{name:'自动提醒'}).click();
    await frame.getByRole('button',{name:'打开弹窗',exact:true}).click();
    await frame.getByRole('dialog').waitFor();
    await frame.getByRole('button',{name:'确认',exact:true}).click();
    await frame.getByRole('dialog').waitFor({state:'hidden'});
    console.log('PASS',engine.name(),theme,name,await add.evaluate(el=>({height:el.getBoundingClientRect().height,background:getComputedStyle(el).backgroundColor,borderRadius:getComputedStyle(el).borderRadius})));
   }
  }
  await page.getByRole('button',{name:'重置全部',exact:true}).click();
  for(const name of names)await page.frameLocator('iframe[title="'+name+'"]').getByRole('status').filter({hasText:'尚未执行操作'}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
