import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {realpath,rm} from 'node:fs/promises';
import {sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {packageVersion,createDemoResponse,DEMO_ORIGIN} from './v3-demo-server.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(args.length>1||args.some(a=>a!=='--status'))throw Error('仅支持 --status；演示固定监听 127.0.0.1:4198');
if(args[0]==='--status'){
 try{
  const r=await fetch(DEMO_ORIGIN+'/_todo_v3_demo.json',{signal:AbortSignal.timeout(2000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=await r.json();
  if(data.kind!=='todo-v3-local-demo')throw Error('端口服务不是受管 V3 演示');
  console.log(JSON.stringify(data,null,2));
 }catch(e){console.error('V3 演示未运行或端口被其他服务占用：'+e.message);process.exitCode=1}
}else{
 const git=(...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8'}).trim();
 const metadata={kind:'todo-v3-local-demo',version:packageVersion(root),commit:git('rev-parse','--short','HEAD'),dirty:!!git('status','--porcelain'),builtAt:null,origin:DEMO_ORIGIN};
 let dir,closing=false;
 const server=createServer(async(req,res)=>{
  const result=await createDemoResponse(dir,metadata,req);
  res.writeHead(result.status,result.headers);res.end(result.body);
 });
 const shutdown=async()=>{
  if(closing)return;closing=true;
  await new Promise(resolve=>server.close(resolve));
  if(dir)await rm(dir,{recursive:true,force:true});
 };
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4198,'127.0.0.1',resolve)});
  process.once('SIGINT',()=>void shutdown());process.once('SIGTERM',()=>void shutdown());
  const built=await realpath(execFileSync(process.execPath,['scripts/build-v3-local-demo.mjs'],{cwd:root,encoding:'utf8',timeout:120000}).trim());
  if(!built.startsWith(await realpath('/tmp')+sep+'todo-v3-ui-demo-'))throw Error('unexpected build path');
  dir=built;
  metadata.builtAt=new Date().toISOString();
  console.log('TODO V3 '+metadata.version+' · '+metadata.commit+(metadata.dirty?' (dirty)':'')+' · '+DEMO_ORIGIN+'/');
 }catch(e){
  console.error(e.code==='EADDRINUSE'?'4198 已被占用；不会停止其他服务。':e.message);
  await shutdown();process.exitCode=1;
 }
}
