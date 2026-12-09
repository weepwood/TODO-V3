import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,symlink,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDemoResponse,DEMO_ORIGIN} from '../../scripts/v3-demo-server.mjs';
test('managed V3 demo serves only build artifacts and version metadata',async()=>{
 const base=await mkdtemp(join(tmpdir(),'todo-v3-server-test-'));
 try{
  const dir=await realpath(base);await mkdir(join(dir,'chunks'));
  await writeFile(join(dir,'index.html'),'demo');
  await writeFile(join(dir,'fixture.js'),'export {}');
  await writeFile(join(dir,'components.html'),'gallery');await writeFile(join(dir,'gallery.js'),'export {}');await writeFile(join(dir,'gallery.css'),'');
  await writeFile(join(dir,'chunks','test.js'),'chunk');
  await writeFile(join(dir,'private.txt'),'private');
  await symlink('/etc/hosts',join(dir,'chunks','escape.js'));
  const meta={kind:'todo-v3-local-demo',origin:DEMO_ORIGIN,commit:'test'};
  const get=(url,method='GET',host='127.0.0.1:4198')=>createDemoResponse(dir,meta,{url,method,headers:{host}});
  const index=await get('/?settings');assert.equal(index.status,200);assert.equal(index.body.toString(),'demo');assert.equal(index.headers['cache-control'],'no-store');
  assert.equal((await get('/fixture.js','HEAD')).body,'');
  assert.equal((await get('/components.html')).body.toString(),'gallery');
  assert.equal((await get('/gallery.js')).status,200);assert.equal((await get('/gallery.css')).status,200);
  assert.equal((await get('/chunks/test.js')).status,200);
  assert.deepEqual(JSON.parse((await get('/_todo_v3_demo.json')).body),meta);
  for(const url of ['/private.txt','/chunks/escape.js','/chunks/%2e%2e%2fprivate.txt','/missing.js'])assert.equal((await get(url)).status,404);
  assert.equal((await get('/','POST')).status,405);assert.equal((await get('/','GET','example.org')).status,403);
  assert.equal((await get('/%zz')).status,400);
  assert.equal((await createDemoResponse(undefined,meta,{url:'/',method:'GET',headers:{host:'127.0.0.1:4198'}})).status,503);
 }finally{await rm(base,{recursive:true,force:true})}
});
