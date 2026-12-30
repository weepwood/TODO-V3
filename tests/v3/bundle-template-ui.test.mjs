import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
async function verifyExchange(p,panel){
 const button=name=>panel.getByRole('button',{name,exact:true});
 const snapshot=()=>p.evaluate(async()=>{
  const {app}=window.fixture,version=await app.catalogVersion();
  return {version,rows:(await app.bundleTemplateModel(version)).rows,pending:(await app.syncState()).pendingCount};
 });
 const before=await snapshot();
 assert.equal(before.rows.length,1);assert.equal(before.pending,0);
 const [download]=await Promise.all([p.waitForEvent('download'),button('导出组合模板').click()]);
 assert.equal(download.suggestedFilename(),'todo-v3-bundle-template.json');
 const buffer=await readFile(await download.path()),data=JSON.parse(buffer.toString('utf8'));
 assert.deepEqual(data,{format:'todo-v3-bundle-template',version:1,tagWorkspaceId:null,template:before.rows[0]});
 const choose=async content=>{
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),button('导入组合模板').click()]);
  await chooser.setFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:content});
 };
 const name=panel.getByRole('textbox',{name:'组合模板名称',exact:true});
 await choose(Buffer.from(JSON.stringify({...data,version:2})));
 await panel.getByRole('alert').filter({hasText:'文件格式或版本无效'}).waitFor();
 assert.equal(await name.count(),0);assert.deepEqual(await snapshot(),before);
 await choose(buffer);await name.waitFor();
 assert.equal(await name.inputValue(),data.template.name);
 assert.equal(await button('导入组合模板').isDisabled(),true);
 assert.equal(await button('导出组合模板').isDisabled(),true);
 await button('取消编辑组合').click();await name.waitFor({state:'hidden'});
 assert.deepEqual(await snapshot(),before);
 await choose(buffer);await name.fill('导入副本');
 await button('保存组合模板').click();
 const copy=panel.locator('.record-row').filter({hasText:'导入副本'});
 await copy.waitFor();
 const saved=await snapshot();
 assert.equal(saved.rows.length,2);assert.equal(saved.pending,0);
 assert.notEqual(saved.rows[1].id,data.template.id);
 assert.deepEqual(saved.rows,[data.template,{...data.template,id:saved.rows[1].id,name:'导入副本'}]);
 p.once('dialog',d=>d.accept());
 await copy.getByRole('button',{name:'删除组合',exact:true}).click();
 await copy.waitFor({state:'hidden'});
 assert.deepEqual((await snapshot()).rows,before.rows);
}

test('R4 bundle template editor, preview, atomic instantiation and stale protection in IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'bundle-template-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(15000);
   try{
    const url='http://127.0.0.1:'+server.address().port+'/';
    const open=async()=>{
     await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
     await revealMore(p.locator('.sidebar'));
     await p.locator('.sidebar').getByRole('button',{name:'任务模板',exact:true}).click();
     const panel=p.locator('details.review-section').filter({has:p.locator('summary').filter({hasText:'多任务组合模板'})});
     await panel.locator('summary').click();
     await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='新建组合模板'&&!b.disabled));return panel;
    };
    await p.goto(url);let panel=await open();
    await panel.getByRole('button',{name:'新建组合模板',exact:true}).click();
    await panel.getByRole('textbox',{name:'组合模板名称',exact:true}).fill('版本发布组合');
    await panel.getByRole('textbox',{name:'组合任务标题',exact:true}).fill('准备 {{项目}}');
    await panel.getByRole('combobox',{name:'编辑组合任务',exact:true}).click();
    await p.getByRole('option',{name:'2. 未命名任务',exact:true}).click();
    await panel.getByRole('textbox',{name:'组合任务标题',exact:true}).fill('测试 {{项目}}');
    await panel.getByRole('spinbutton',{name:'组合计划日偏移',exact:true}).fill('1');
    await panel.getByRole('spinbutton',{name:'组合截止日偏移',exact:true}).fill('2');
    await panel.getByRole('combobox',{name:'组合父任务',exact:true}).click();
    await p.getByRole('option',{name:'准备 {{项目}}',exact:true}).click();
    await panel.getByRole('checkbox',{name:'依赖 准备 {{项目}}',exact:true}).check();
    await panel.getByRole('textbox',{name:'组合任务检查项',exact:true}).fill('检查 {{日期}}');
    await panel.getByRole('button',{name:'保存组合模板',exact:true}).click();
    await panel.getByText('版本发布组合',{exact:true}).waitFor();
    await verifyExchange(p,panel);
    await panel.getByRole('button',{name:'配置组合实例',exact:true}).click();
    await panel.getByRole('combobox',{name:'组合目标清单',exact:true}).click();await p.getByRole('option',{name:'工作项目',exact:true}).click();
    await panel.getByRole('textbox',{name:'组合项目变量',exact:true}).fill('V3');
    await panel.locator('input[aria-label="组合基准日期"]').fill('2028-02-29');
    await panel.getByRole('button',{name:'预览组合实例',exact:true}).click();
    await panel.getByText('测试 V3',{exact:true}).waitFor();
    await panel.getByText('检查 2028-03-01',{exact:true}).waitFor();
    assert.equal(await panel.getByRole('button',{name:'确认创建整组任务',exact:true}).isEnabled(),true);
    const geo=await p.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,client:document.querySelector('.task-content').clientWidth,scroll:document.querySelector('.task-content').scrollWidth}));
    assert.ok(geo.document<=geo.width+1&&geo.scroll<=geo.client+1,JSON.stringify(geo));
    await panel.getByRole('button',{name:'确认创建整组任务',exact:true}).click();
    await panel.getByRole('button',{name:'配置组合实例',exact:true}).waitFor();
    const state=await p.evaluate(async()=>{const app=window.fixture.app,lists=await app.listCatalog('list'),l=lists.find(r=>r.name==='工作项目'),rows=await app.listTasks(l.id),a=rows.find(r=>r.title==='准备 V3'),b=rows.find(r=>r.title==='测试 V3');return {a,b,checks:b?await app.listChildren(b.id,'checklist'):[],pending:(await app.syncState()).pendingCount}});
    assert.ok(state.a&&state.b);assert.deepEqual(state.b.dependsOn,[state.a.id]);assert.equal(state.b.parentId,state.a.id);assert.deepEqual(state.b.deadline,{kind:'date',date:'2028-03-02'});assert.equal(state.checks[0].text,'检查 2028-03-01');assert.equal(state.pending,1);
    await panel.getByRole('button',{name:'配置组合实例',exact:true}).click();
    await panel.getByRole('textbox',{name:'组合项目变量',exact:true}).fill('Second');
    await panel.getByRole('button',{name:'预览组合实例',exact:true}).click();await panel.getByText('测试 Second',{exact:true}).waitFor();
    await p.evaluate(async()=>{const app=window.fixture.app,r=await app.find('40000000-0000-4000-8000-000000000100');await app.execute({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{durationMinutes:95}})});
    await panel.getByText('数据版本已变化，请取消后重新配置。',{exact:true}).waitFor();
    assert.equal(await panel.getByRole('button',{name:'确认创建整组任务',exact:true}).isEnabled(),false);
    await panel.getByRole('button',{name:'取消组合实例',exact:true}).click();
    await p.evaluate(()=>window.fixture.close());await p.reload();panel=await open();await panel.getByText('版本发布组合',{exact:true}).waitFor();
    p.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'删除组合',exact:true}).click();await panel.getByText('暂无组合模板。',{exact:true}).waitFor();
    assert.equal(await p.evaluate(async id=>(await window.fixture.app.find(id)).title,state.a.id),'准备 V3');
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_BUNDLE_TEMPLATE_UI_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
