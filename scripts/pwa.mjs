import {readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
export async function generateWorker(root='dist',mode='legacy',childScopes=[]){
 if(!Array.isArray(childScopes)||childScopes.some(s=>!/^[-a-z0-9]+\/$/.test(s)))throw Error('invalid child scopes');
 if(!['legacy','v3'].includes(mode))throw Error('invalid PWA storage mode');
 async function walk(dir){const out=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,entry.name);if(entry.isDirectory())out.push(...await walk(path));else out.push(path)}return out}
 const dir=resolve(root),files=(await walk(dir)).filter(p=>/\.(?:js|css|html|png|svg|webmanifest|woff2?)$/.test(p)&&!p.endsWith('/sw.js')&&!childScopes.some(s=>relative(dir,p).replaceAll('\\','/').startsWith(s))).sort();
 const hash=createHash('sha256');hash.update(await readFile(new URL(import.meta.url)));hash.update(mode);hash.update(JSON.stringify(childScopes));for(const path of files){hash.update(relative(dir,path));hash.update(await readFile(path))}
 const version=hash.digest('hex').slice(0,16),assets=files.map(p=>'./'+relative(dir,p).replaceAll('\\','/'));
 await writeFile(resolve(dir,'sw.js'),`const VERSION=${JSON.stringify(version)};
const FILES=${JSON.stringify(assets)};
const CHILD_SCOPES=${JSON.stringify(childScopes)};
const PREFIX='todo-static:'+self.registration.scope+':';
const CACHE=PREFIX+VERSION;
// Declare the storage protocol of this exact static build.
self.addEventListener('message',event=>{if(event.data?.type==='TODO_STORAGE_PROTOCOL')event.ports[0]?.postMessage({mode:${JSON.stringify(mode)},version:${mode==='v3'?3:1},build:VERSION})});
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;
 if(CHILD_SCOPES.some(path=>u.href.startsWith(new URL(path,self.registration.scope).href)))return;
 if(req.mode==='navigate'){
  // Never cache arbitrary navigation URLs or auth callbacks. The isolated
  // component gallery is a known static entry, not an authenticated shell.
  const galleryURL=new URL('./components.html',self.registration.scope).href;
  const fallback=u.href===galleryURL&&FILES.includes('./components.html')?galleryURL:new URL('./index.html',self.registration.scope).href;
  event.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(c=>c.match(fallback,{ignoreVary:true})).then(r=>r||Response.error())));return;
 }
 if(u.search||!FILES.some(path=>new URL(path,self.registration.scope).href===u.href))return;
 event.respondWith(caches.open(CACHE).then(async c=>await c.match(u.href,{ignoreVary:true})||fetch(req)));
});`);
}
