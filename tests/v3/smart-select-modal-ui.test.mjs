import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const fixedTime='2026-12-16T10:00:00+09:00';
const timezoneId='Asia/Tokyo';
const by=(root,role,name)=>root.getByRole(role,{name,exact:true});

async function openSettings(page){
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 const dialog=by(page,'dialog','设置与数据管理');
 await by(dialog,'combobox','控件密度').waitFor();
 return dialog;
}

async function openDensity(page,dialog,method){
 const combo=by(dialog,'combobox','控件密度');
 if(method==='keyboard'){
  await combo.focus();
  await combo.press('ArrowDown');
 }else{
  await combo.click();
 }
 const popup=page.locator('.smart-select-content[data-state=open]');
 await popup.waitFor();
 await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='option');
 const active=page.locator('.smart-select-option:focus');
 const highlighted=page.locator('.smart-select-option[data-highlighted]');
 await active.waitFor();
 await highlighted.waitFor();
 assert.equal(await active.getAttribute('data-option-value'),await highlighted.getAttribute('data-option-value'));
 return {combo,popup,active,highlighted};
}

test('V3 SmartSelect 在弹窗内保留键盘焦点并逐层关闭',async()=>{
 await localWorkspace(async page=>{
  const dialog=await openSettings(page),combo=by(dialog,'combobox','控件密度');

  const keyboard=await openDensity(page,dialog,'keyboard');
  assert.equal(await keyboard.highlighted.textContent(),'标准');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-option-value')==='relaxed');
  assert.equal(await page.locator('.smart-select-option[data-highlighted]').getAttribute('data-option-value'),'relaxed');
  await page.keyboard.press('Enter');
  await keyboard.popup.waitFor({state:'hidden'});
  assert.equal(await combo.textContent(),'舒展');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'控件密度');

  const pointer=await openDensity(page,dialog,'pointer');
  assert.equal(await pointer.highlighted.textContent(),'舒展');
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-option-value')==='regular');
  assert.equal(await page.locator('.smart-select-option[data-highlighted]').getAttribute('data-option-value'),'regular');
  await page.keyboard.press('Enter');
  await pointer.popup.waitFor({state:'hidden'});
  assert.equal(await combo.textContent(),'标准');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'控件密度');

  const escape=await openDensity(page,dialog,'pointer');
  // Escape cancels the IME natively. Neither Radix document listener should
  // receive it, or a repeat from a key that was already held on opening.
  assert.equal(await escape.active.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{
   key:'Escape',bubbles:true,cancelable:true,isComposing:true
  }))),true);
  await escape.active.dispatchEvent('keydown',{key:'Escape',repeat:true});
  assert.equal(await escape.active.getAttribute('data-option-value'),'regular');
  await page.keyboard.press('Escape');
  await escape.popup.waitFor({state:'hidden'});
  await page.locator('.smart-select-trigger[aria-label="控件密度"]:focus').waitFor();
  await combo.dispatchEvent('keydown',{key:'Escape',repeat:true});
  assert.equal(await dialog.isVisible(),true);
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'控件密度');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).pointerEvents),'none');
  await by(dialog,'button','关闭').click();
  await dialog.waitFor({state:'hidden'});
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).pointerEvents),'none');

  // Bypass pointerdown outside the listbox so the parent closes first.
  const reopened=await openSettings(page);
  const pending=await openDensity(page,reopened,'keyboard');
  await page.locator('.v3-settings-dialog .dialog-head button[aria-label="关闭"]').evaluate(button=>button.click());
  await pending.popup.waitFor({state:'detached'});
  await page.locator('.v3-settings-dialog').waitFor({state:'detached'});
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).pointerEvents),'none');
  // A stale window capture listener would swallow this fresh Escape.
  const next=await openSettings(page);
  await page.keyboard.press('Escape');
  await next.waitFor({state:'hidden'});

  const side=page.locator('.sidebar'),group=by(side,'button','业务模块');
  if(await group.getAttribute('aria-expanded')==='false')await group.click();
  await by(side,'button','习惯').click();
  const habit=by(page,'region','习惯');
  await habit.locator('.habit-row').first().waitFor();
  const outside=by(habit,'combobox','习惯状态筛选');
  await outside.focus();
  await outside.press('ArrowDown');
  const outsidePopup=page.locator('.smart-select-content[data-state=open]');
  await outsidePopup.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='option');
  assert.equal(await page.locator('.smart-select-option[data-highlighted]').count(),1);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-option-value')==='paused');
  assert.equal(await page.locator('.smart-select-option[data-highlighted]').getAttribute('data-option-value'),'paused');
  await page.keyboard.press('Enter');
  await outsidePopup.waitFor({state:'hidden'});
  assert.equal(await outside.textContent(),'已暂停');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'习惯状态筛选');
  await outside.press('ArrowDown');
  await outsidePopup.locator('[data-option-value="paused"]:focus').waitFor();
  await page.keyboard.press('ArrowUp');
  await outsidePopup.locator('[data-option-value="active"][data-highlighted]:focus').waitFor();
  await page.keyboard.press('Escape');
  await outsidePopup.waitFor({state:'detached'});
  await page.locator('.smart-select-trigger[aria-label="习惯状态筛选"]:focus').waitFor();
  assert.equal(await outside.textContent(),'已暂停');
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).pointerEvents),'none');
 },{scenarios:[{viewport:{width:1440,height:1000}}],fixedTime,timezoneId,reducedMotion:'reduce',locale:'zh-CN',deviceScaleFactor:1});
});

test('V3 SmartSelect 随弹窗整树卸载时只释放自己的指针锁',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {Modal} from './src/ui.jsx';
  import {SmartSelect,SelectOption} from './src/components/SmartSelect.jsx';
  const root=createRoot(document.querySelector('main'));
  const picker=<SmartSelect aria-label="测试选项" value="a"><SelectOption value="a">甲</SelectOption></SmartSelect>;
  window.renderDialogs=nested=>root.render(
   <Modal open title="外层" onClose={()=>root.render(null)}>
    {picker}
    {nested&&<Modal open title="内层" onClose={()=>window.renderDialogs(false)}>{picker}</Modal>}
   </Modal>
  );
  window.dropAll=()=>root.unmount();
  window.renderDialogs(false);
 `},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage();
   page.setDefaultTimeout(10000);
   await page.setContent('<body style="pointer-events:auto"><main></main></body>');
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   const outer=by(page,'dialog','外层'),inner=by(page,'dialog','内层');
   const popup=page.locator('.smart-select-content[data-state=open]');
   const open=async dialog=>{
    await by(dialog,'combobox','测试选项').press('ArrowDown');
    await popup.locator('[role=option][data-highlighted]:focus').waitFor();
    assert.equal(await page.evaluate(()=>document.body.style.pointerEvents),'none');
   };
   await outer.waitFor();
   await page.evaluate(()=>window.renderDialogs(true));
   await open(inner);
   await page.keyboard.press('Escape');
   await popup.waitFor({state:'detached'});
   await inner.locator('.smart-select-trigger:focus').waitFor();
   await open(inner);
   // Neither removal renders the departing Dialog with open=false.
   await page.evaluate(()=>window.renderDialogs(false));
   await popup.waitFor({state:'detached'});
   await outer.waitFor();
   assert.equal(await page.locator('.dialog').count(),1);
   assert.equal(await page.evaluate(()=>document.body.style.pointerEvents),'none');
   await open(outer);
   await page.evaluate(()=>window.dropAll());
   await popup.waitFor({state:'detached'});
   assert.equal(await page.locator('.dialog').count(),0);
   assert.equal(await page.evaluate(()=>document.body.style.pointerEvents),'auto');
   assert.equal(await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}))),true);
  }finally{await browser.close()}
 }
});
