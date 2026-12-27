import assert from 'node:assert/strict';

// Both production bundles must keep the real editor, split preview and
// reading mode available. Restore the original before leaving the fixture.
export async function verifyNoteWorkbench(page){
 const expand=page.getByRole('button',{name:'展开编辑',exact:true});
 await expand.click();
 const editor=page.getByRole('dialog',{name:'备注编辑工作台',exact:true});
 const input=editor.getByLabel('工作台备注源码',{exact:true});
 await input.waitFor();
 const initial=await input.inputValue();
 const source=['# 本周计划','','- [x] 整理记录','- [ ] 复核数据','','| 环节 | 分钟 |','|---|---|','| 阅读 | 25 |','','**预览内容**','','![示意图](./example-image.png)'].join('\n');
 const images=[];
 const record=r=>{if(r.url().endsWith('/example-image.png'))images.push(r.url())};
 page.on('request',record);
 try{
  await input.fill(source);
  const split=editor.locator('.note-live-preview');
  await split.getByRole('heading',{name:'本周计划',exact:true}).waitFor();
  assert.equal(await split.locator('table').count(),1);
  assert.equal(await split.getByRole('checkbox',{checked:true}).count(),1);
  assert.equal(await split.getByRole('checkbox',{checked:false}).count(),1);
  assert.equal(await split.locator('strong').textContent(),'预览内容');
  assert.equal(await split.locator('img').count(),0);
  await split.getByText('[图片：示意图]',{exact:true}).waitFor();
  await editor.getByRole('button',{name:'阅读模式',exact:true}).click();
  const reading=editor.getByRole('article',{name:'备注阅读预览'});
  await reading.getByRole('heading',{name:'本周计划'}).waitFor();
  assert.equal(await reading.locator('td').last().textContent(),'25');
  assert.equal(await reading.locator('img').count(),0);
  await editor.getByRole('button',{name:'返回编辑',exact:true}).click();
  await input.waitFor();
  assert.equal(await input.inputValue(),source);
  assert.deepEqual(images,[]);
  await input.fill(initial);
  await editor.getByRole('button',{name:'取消',exact:true}).click();
  await editor.waitFor({state:'hidden'});
 }finally{page.off('request',record)}
}
