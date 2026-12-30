import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,search:'?ui=mobile',viewport:{width:390,height:844},timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const go=async p=>{
 await button(p,'更多').tap();await button(p,'设置').tap();
 await p.getByRole('heading',{name:'设置',exact:true}).waitFor();
};
const waitTheme=(p,theme)=>p.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);
const edit=p=>p.getByRole('dialog',{name:'默认专注时长'});
const stored=p=>p.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-focus-cycle-v1')))));

test('手机设置在独立页面切换主题，系统外观变化及重载生效，桌面设置由用户明确打开',()=>localWorkspace(async p=>{
 await p.emulateMedia({colorScheme:'light'});await go(p);
 assert.equal(await p.locator('.v3-workspace, dialog[open], .mobile-nav').count(),0);
 await button(p,'深色').tap();await waitTheme(p,'dark');
 await p.reload();await button(p,'更多').waitFor();await waitTheme(p,'dark');await go(p);
 assert.equal(await button(p,'深色').getAttribute('aria-pressed'),'true');
 const groups=p.locator('.phone-settings > .phone-menu');
 assert.deepEqual(await groups.evaluateAll(els=>els.map(el=>{
  const s=getComputedStyle(el);
  return [s.borderRadius,s.borderTopWidth,s.backgroundColor,el.scrollWidth<=el.clientWidth+1];
 })),Array(3).fill(['16px','1px','rgb(41, 39, 43)',true]));
 assert.deepEqual(await button(p,'深色').evaluate(el=>{
  const s=getComputedStyle(el);
  return [s.borderRadius,s.borderTopColor,s.backgroundColor,el.getBoundingClientRect().height>=44];
 }),['10px','rgb(216, 59, 33)','rgb(63, 38, 35)',true]);
 await button(p,'跟随系统').tap();await waitTheme(p,'light');
 await p.emulateMedia({colorScheme:'dark'});await waitTheme(p,'dark');
 await button(p,'浅色').tap();await waitTheme(p,'light');
 await p.goBack();await button(p,'设置').waitFor();
 await button(p,'设置').tap();
 const advanced=p.getByRole('link',{name:'打开桌面设置与数据管理',exact:true});
 await advanced.tap();
 const desktop=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 await desktop.getByRole('navigation',{name:'设置分类'}).waitFor();
 assert.equal(new URL(p.url()).searchParams.get('ui'),'desktop');assert.equal(new URL(p.url()).searchParams.has('panel'),false);
 assert.equal(await p.locator('.phone-app').count(),0);
 await button(desktop,'关闭').click();await desktop.waitFor({state:'hidden'});
 await p.reload();await p.locator('.task-body').first().waitFor();
 assert.equal(await desktop.count(),0);
},{...phone,search:'?ui=mobile&settings'}));

test('手机设置默认专注时长，返回保护输入且不覆盖另一个页面更新的休息时长',()=>localWorkspace(async p=>{
 await go(p);
 const setting=button(p,'默认专注时长');
 await setting.getByText('25 分钟').waitFor();await setting.tap();
 const dialog=edit(p),input=dialog.getByLabel('专注分钟数',{exact:true}),save=button(dialog,'保存');
 for(const value of ['0','181','1.5','']){
  await input.fill(value);assert.equal(await save.isDisabled(),true);
 }
 await button(dialog,'45 分钟').tap();await save.tap();await dialog.waitFor({state:'hidden'});
 await setting.getByText('45 分钟').waitFor();
 const previous=await stored(p);assert.equal(previous.focusMinutes,45);
 await setting.tap();await input.fill('35');
 p.once('dialog',d=>d.dismiss());await button(dialog,'取消').tap();assert.equal(await input.inputValue(),'35');
 const next={...previous,focusMinutes:40,rounds:7,longBreakMinutes:30};
 await p.evaluate(value=>{
  localStorage.setItem(Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-focus-cycle-v1')),JSON.stringify(value));
 },next);
 await save.tap();await dialog.getByText(/当前为 40 分钟/).waitFor();assert.equal(await input.inputValue(),'35');
 assert.deepEqual(await stored(p),next);
 await save.tap();await dialog.waitFor({state:'hidden'});await setting.getByText('35 分钟').waitFor();
 assert.deepEqual(await stored(p),{...next,focusMinutes:35});
 await button(p,'返回').tap();await button(p,'专注').tap();
 await p.getByRole('timer').filter({hasText:'35:00'}).waitFor();
 await button(p,'开始专注').tap();await button(p,'暂停专注').waitFor();
 await button(p,'返回').tap();await button(p,'设置').tap();await setting.tap();
 await button(dialog,'15 分钟').tap();await save.tap();await dialog.waitFor({state:'hidden'});
 assert.equal(await p.evaluate(async()=>{const {app}=window.fixture;return (await app.focusStatus(await app.catalogVersion())).timer.targetMinutes}),35);
},{...phone,viewport:{width:320,height:568}}));

test('手机存储写入失败时，主题及专注设置保持原值，重试保留输入',()=>localWorkspace(async p=>{
 await go(p);
 await p.evaluate(()=>{
  const raw=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k.includes('todo-v3-demo-theme:')||k.endsWith(':todo-v3-focus-cycle-v1'))throw Error('storage unavailable');
   return raw.call(this,k,v);
  };
  window.restore=()=>{Storage.prototype.setItem=raw};
 });
 await button(p,'深色').tap();await p.getByText(/外观未保存/).waitFor();await waitTheme(p,'light');
 await button(p,'默认专注时长').tap();const dialog=edit(p);
 await button(dialog,'45 分钟').tap();await button(dialog,'保存').tap();
 await dialog.getByText(/时长未保存/).waitFor();
 assert.equal(await dialog.getByLabel('专注分钟数').inputValue(),'45');
 await p.evaluate(()=>window.restore());await button(dialog,'保存').tap();
 await dialog.waitFor({state:'hidden'});assert.equal((await stored(p)).focusMinutes,45);
},phone));
