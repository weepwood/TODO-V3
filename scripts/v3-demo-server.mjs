import {readFileSync} from 'node:fs';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
export const DEMO_ORIGIN='http://127.0.0.1:4198';
export function packageVersion(root){return JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).version}
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
function result(status,body='',type='text/plain; charset=utf-8'){return {status,body,headers:{...headers,'content-type':type}}}
export async function createDemoResponse(dir,metadata,req){
 if(req.method!=='GET'&&req.method!=='HEAD')return result(405);
 if(req.headers.host!=='127.0.0.1:4198'&&req.headers.host!=='localhost:4198')return result(403);
 let pathname;
 try{pathname=decodeURIComponent(new URL(req.url,DEMO_ORIGIN).pathname)}catch{return result(400)}
 if(pathname==='/_todo_v3_demo.json')return result(dir?200:503,JSON.stringify(metadata),'application/json; charset=utf-8');
 if(!dir)return result(503,'正在构建本地演示');
 const relative=pathname==='/'?'index.html':pathname.slice(1);
 if(!/^(?:(?:index|components)\.html|(?:fixture|gallery)\.(?:js|css)|chunks\/[a-zA-Z0-9_.-]+\.(?:js|css|svg|png))$/.test(relative))return result(404);
 try{
  const path=await realpath(resolve(dir,relative));
  if(!path.startsWith(dir+sep)||!(await stat(path)).isFile())return result(404);
  return result(200,req.method==='HEAD'?'':await readFile(path),mime[extname(path)]??'application/octet-stream');
 }catch{return result(404)}
}
