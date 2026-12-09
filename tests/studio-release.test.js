import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {generateWorker} from '../scripts/pwa.mjs';
import {normalizeAppearance} from '../src/appearance.jsx';
import {accountAppearancePreferences} from '../src/platform/v3/ui-preferences.ts';

test('Studio appearance remains opt-in and preserves legacy and material choices',()=>{
 assert.equal(normalizeAppearance({}).visualProfile,'legacy');
 assert.equal(normalizeAppearance({visualProfile:'unknown'}).visualProfile,'legacy');
 assert.deepEqual(normalizeAppearance({visualProfile:'studio',material:'glisse',accent:'teal',density:'compact',font:'large',enhancedFocus:true}),{visualProfile:'studio',material:'glisse',accent:'teal',density:'compact',font:'large',enhancedFocus:true});
 assert.equal(normalizeAppearance({designTheme:'native'}).material,'native');
});

test('offline navigation serves only the exact cached gallery entry or the ordinary shell; child scopes remain isolated',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'todo-studio-worker-'));
 try{
  await writeFile(join(dir,'index.html'),'shell');await writeFile(join(dir,'components.html'),'gallery');
  await generateWorker(dir,'v3',['v3/']);
  const listeners=new Map(),scope='https://example.invalid/TODO-V3/';
  const sandbox={URL,Response,self:{registration:{scope},location:{origin:'https://example.invalid'},addEventListener:(name,fn)=>listeners.set(name,fn)},fetch:async()=>{throw Error('offline')},caches:{open:async()=>({match:async url=>url})}};
  vm.runInNewContext(await readFile(join(dir,'sw.js'),'utf8'),sandbox);
  const navigate=async path=>{let result;listeners.get('fetch')({request:{url:scope+path,method:'GET',mode:'navigate'},respondWith:p=>{result=p}});return result};
  assert.equal(await navigate('components.html'),scope+'components.html');
  assert.equal(await navigate('components.html?callback=synthetic'),scope+'index.html');
  assert.equal(await navigate('?code=synthetic'),scope+'index.html');
  assert.equal(await navigate('v3/components.html'),undefined);
 }finally{await rm(dir,{recursive:true,force:true})}
});

test('appearance preference persists separately for each account and rejects unrelated keys',()=>{
 const map=new Map(),store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const a=accountAppearancePreferences('30000000-0000-4000-8000-000000000001',store),b=accountAppearancePreferences('30000000-0000-4000-8000-000000000002',store);
 a.setItem('todo-appearance-v1',JSON.stringify({visualProfile:'studio'}));
 assert.equal(normalizeAppearance(JSON.parse(a.getItem('todo-appearance-v1'))).visualProfile,'studio');
 assert.equal(b.getItem('todo-appearance-v1'),null);
 assert.throws(()=>a.getItem('todo-review-goals-v1'));
});
