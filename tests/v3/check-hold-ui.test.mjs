import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

test('task check: hold selects once, ordinary click and keyboard complete',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
  import {useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import {TaskCompletionButton,TaskSelectionButton} from './src/features/tasks/TaskRowParts.jsx';
  function Row(){
   const [picking,pick]=useState(false),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
   window.setBusy=setBusy;window.setBlocked=setBlocked;
   return <div data-row-id="test">
    {picking?<TaskSelectionButton phone title="test" checked toggle={()=>{window.events.push('toggle');pick(false)}}/>:
     <TaskCompletionButton status="pending" priority={1} taskTitle="test" disabled={busy||blocked}
      onClick={()=>window.events.push('done')} onLongPress={busy?undefined:()=>{window.events.push('select');pick(true)}}/>}
   </div>
  }
  window.events=[];createRoot(document.querySelector('main')).render(<Row/>);
 `},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
   p.setDefaultTimeout(3000);
   await p.setContent('<main></main><style>button{width:44px;height:44px}</style>');
   await p.addScriptTag({content:bundle.outputFiles[0].text});
   const check=p.locator('.task-check'),selection=p.locator('.multi-toggle');
   const events=()=>p.evaluate(()=>window.events.splice(0));
   await check.tap();await check.press('Space');await check.press('Enter');
   assert.deepEqual(await events(),['done','done','done']);
   const point=await check.boundingBox();
   await p.mouse.move(point.x+15,point.y+15);
   await p.mouse.down();await p.mouse.move(point.x+24,point.y+15);await p.mouse.up();
   assert.deepEqual(await events(),[]);
   const pointer=(type,id=1)=>check.dispatchEvent(type,{pointerType:'touch',pointerId:id,isPrimary:id===1,button:0,clientX:20,clientY:20});
   const ghost=target=>target.dispatchEvent('click',{detail:1,button:0});
   await pointer('pointerdown');await pointer('pointercancel');await ghost(check);
   await pointer('pointerdown');await pointer('pointerdown',2);await pointer('pointerup',2);await pointer('pointerup');await ghost(check);
   assert.deepEqual(await events(),[]);
   await pointer('pointerdown');await p.evaluate(()=>window.setBusy(true));
   await p.locator('.task-check:disabled').waitFor();
   await p.evaluate(()=>window.setBusy(false));await p.locator('.task-check:enabled').waitFor();
   await pointer('pointerup');await ghost(check);assert.deepEqual(await events(),[]);
   // Touch-only fallback, including release beyond slop with no prior move.
   const touch=async(type,x=15)=>check.evaluate((node,{type,x})=>{
    const event=new Event(type,{bubbles:true,cancelable:true});
    const contacts=[{identifier:3,clientX:x,clientY:15}];
    Object.defineProperties(event,{touches:{value:type==='touchend'?[]:contacts},changedTouches:{value:contacts}});
    node.dispatchEvent(event);
   },{type,x});
   await touch('touchstart');await touch('touchend',24);await ghost(check);
   assert.deepEqual(await events(),[]);
   await touch('touchstart');await p.waitForTimeout(520);await touch('touchend');
   await selection.waitFor();await ghost(selection);
   assert.deepEqual(await events(),['select']);
   await selection.tap();assert.deepEqual(await events(),['toggle']);
   await p.evaluate(()=>window.setBlocked(true));
   await check.tap({force:true});assert.deepEqual(await events(),[]);
   await p.mouse.down();await p.waitForTimeout(540);
   assert.deepEqual(await events(),[]);await p.mouse.up();
   await selection.waitFor();await ghost(selection);
   assert.deepEqual(await events(),['select']);
   await selection.tap();assert.deepEqual(await events(),['toggle']);
   await p.evaluate(()=>window.setBlocked(false));
   if(engine===chromium){
    const cdp=await p.context().newCDPSession(p);
    const dispatch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await dispatch('touchStart',[{x:20,y:20}]);await p.waitForTimeout(550);await dispatch('touchEnd',[]);
    await selection.waitFor();assert.deepEqual(await events(),['select']);
    await selection.tap();assert.deepEqual(await events(),['toggle']);
   }
   await check.tap();assert.deepEqual(await events(),['done']);
  }finally{await browser.close()}
 }
});
