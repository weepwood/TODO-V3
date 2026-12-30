import {openSidebarGroup,revealMore} from './fixtures/sidebar.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import {shiftDay} from '../../src/core/civil-date.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {chromium,webkit} from 'playwright';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,sep} from 'node:path';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {createV3Transport,handshakeV3,connectV3Account} from '../../src/services/v3/transport.ts';
import {createSyncEngine} from '../../src/services/v3/sync-engine.ts';
import {collectRetiredAttachments} from '../../server/v3/attachment-gc.ts';
import {createAttachmentHandler} from '../../server/v3/attachment-handler.ts';
import {createV3AttachmentTransport} from '../../src/services/v3/attachment-transport.ts';
import {createSyncHandler,AccessDenied,InvalidDatabaseRequest,SyncResponseTooLarge} from '../../server/v3/handler.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const w='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const user=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const dev=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const op=n=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const iso='2026-12-05T12:00:00.000Z';
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
function sql(statement,backend=false){
 // Hard fence: the runner supplies only a newly-created private Unix socket.
 if(!/^\/tmp\/todo-v3-pg-fixture\.[A-Za-z0-9]+\/socket$/.test(process.env.PGHOST??'')||process.env.PGPORT!=='55439'||process.env.PGDATABASE!=='postgres')throw Error('private V3 database required');
 try{return execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-c',(backend?'SET ROLE todo_v3_backend; ':'')+statement],{encoding:'utf8',maxBuffer:12*1024*1024,stdio:['ignore','pipe','pipe']}).trim()}catch(e){if(/device or membership unauthorized|unknown workspace|permission denied|attachment unavailable/.test(String(e.stderr)))throw new AccessDenied('forbidden');if(/\bTV301\b/.test(String(e.stderr)))throw new SyncResponseTooLarge('sync response exceeds database budget');if(/\b22023\b/.test(String(e.stderr)))throw new InvalidDatabaseRequest(String(e.stderr));throw Error(String(e.stderr))}
}
const pgJson=(statement)=>JSON.parse(sql(statement,true));
const gateway=(actor,action,payload)=>JSON.parse(sql('SET ROLE service_role; SELECT public.todo_v3_sync_epoch2('+[actor,action,JSON.stringify(payload)].map(q).join(',')+'::jsonb)'));
const snapshotRPC=(actor,action,payload)=>JSON.parse(sql('SET ROLE service_role; SELECT public.todo_v3_snapshot_epoch2('+[actor,action,JSON.stringify(payload)].map(q).join(',')+'::jsonb)'));
const db={
 async devices(actor,s,afterId,limit){return gateway(actor,'devices',{...s,afterId,limit})},
 async schedule(actor,s){return gateway(actor,'schedule',s)},
 async connectAccount(actor,deviceId){return gateway(actor,'connect-account',{protocolVersion:1,deviceId})},
 async handshake(actor,input){return gateway(actor,'handshake',input)},
 async revoke(actor,s,targetDeviceId){gateway(actor,'revoke',{...s,targetDeviceId})},
 async bootstrapPage(actor,s,expected,afterId,limit){return gateway(actor,'bootstrap-page',{...s,expected,afterId,limit})},
 async bootstrap(actor,s){return gateway(actor,'bootstrap',s)},
 async push(actor,o){try{return gateway(actor,'push',o)}catch(e){if(!(e instanceof AccessDenied))console.error('synthetic command error',o.command.type,String(e.message));throw e}},
 async ack(actor,s,cursor){gateway(actor,'ack',{...s,cursor})},
 async pull(actor,s,cursor,limit){return gateway(actor,'pull',{...s,cursor,limit})},
 async snapshotOpen(actor,s){return snapshotRPC(actor,'snapshot-open',s)},
 async snapshotPage(actor,s,snapshotId,afterId){return snapshotRPC(actor,'snapshot-page',{...s,snapshotId,afterId})},
 async snapshotClose(actor,s,snapshotId){return snapshotRPC(actor,'snapshot-close',{...s,snapshotId})},
 async commitFragment(actor,s,cursor,offset){return JSON.parse(sql('SET ROLE service_role; SELECT public.todo_v3_commit_fragment_epoch2('+q(actor)+','+q(JSON.stringify({...s,cursor,offset}))+'::jsonb)'))}
};
const ident=(n,space=w)=>({workspaceId:space,deviceId:dev(n),generation:'1'});
// A previously rendered footer may still say zero before React observes a new
// local commit. Poll the authority, not that stale presentation snapshot.
async function waitForAuthority(transport,predicate){
 const until=Date.now()+15000;
 do{const image=await transport.bootstrap();if(predicate(image.rows))return image.rows;await new Promise(resolve=>setTimeout(resolve,100))}while(Date.now()<until);
 throw Error('Authoritative rows did not reach the expected committed state');
}

test('real PostgreSQL, HTTP transport and five persistent SQLite devices converge',async()=>{
 sql("INSERT INTO todo_v3.workspaces(id) VALUES("+q(w)+"),("+q(other)+"); INSERT INTO todo_v3.members VALUES("+q(w)+","+q(user(1))+",'owner'),("+q(other)+","+q(user(2))+",'owner'),("+q(w)+","+q(user(3))+",'reader'); INSERT INTO todo_v3.devices(workspace_id,device_id,user_id) VALUES "+[1,2,3,4,5,8,9].map(n=>'('+[w,dev(n),user(1)].map(q).join(',')+')').join(',')+',('+[other,dev(6),user(2)].map(q).join(',')+'),('+[w,dev(7),user(3)].map(q).join(',')+')');
 // Restrictive policy must block this bucket even if prior policies allow
 // all objects; ordinary buckets remain untouched.
 for(const role of ['anon','authenticated']){
  assert.equal(sql('SET ROLE '+role+'; SELECT name FROM storage.objects ORDER BY name'),'ordinary');
  assert.throws(()=>sql("SET ROLE "+role+"; INSERT INTO storage.objects VALUES('todo-v3-attachments','forbidden')"),/row-level security/);
  assert.throws(()=>sql("SET ROLE "+role+"; UPDATE storage.objects SET bucket_id='todo-v3-attachments' WHERE name='ordinary'"),/row-level security/);
 }
 console.log('V3_STORAGE_POLICY_FIXTURE_OK');
 const verify=async token=>({one:user(1),two:user(2),reader:user(3)})[token]??null;
 const handler=createSyncHandler(db,verify);
 // Private isolated binary provider. Deliberately no real Storage or network
 // credentials; real HTTP and real PostgreSQL authorize every transfer.
 const objectFixture=new Map();let afterObjectRead=null,afterObjectWrite=null;
 const binaryHandler=createAttachmentHandler({
  async get(key){const bytes=objectFixture.get(key)?.slice(0)??null;if(afterObjectRead){const hook=afterObjectRead;afterObjectRead=null;hook()}return bytes},
  async putIfAbsent(key,bytes){if(!objectFixture.has(key))objectFixture.set(key,bytes.slice(0));if(afterObjectWrite){const hook=afterObjectWrite;afterObjectWrite=null;await hook()}}
 },async(actor,scope,attachmentId,writing)=>gateway(actor,'attachment-authorize',{...scope,attachmentId,writing}),verify,{
  async begin(actor,s,attachmentId,reservation){return gateway(actor,'attachment-upload-begin',{...s,attachmentId,reservation})},
  async finish(actor,s,attachmentId,reservation){gateway(actor,'attachment-upload-finish',{...s,attachmentId,reservation})}
 });
 let appDist=null;
 const authUser={id:user(20),aud:'authenticated',role:'authenticated',email:'v3-fixture@example.invalid',app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:iso};
 const fakeJwt=()=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:authUser.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'fixture'].join('.');
 const actualVerify=async token=>{if(token===fixtureToken)return authUser.id;return verify(token)};
 const fixtureToken=fakeJwt(),fixtureHandler=createSyncHandler(db,actualVerify);
 const http=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url,'http://127.0.0.1').pathname;
   if(appDist&&path.startsWith('/v3-app/')&&req.method==='GET'){
    const name=path.slice('/v3-app/'.length)||'index.html',file=resolve(appDist,name);
    if(!file.startsWith(appDist+sep)){res.writeHead(403);res.end();return}
    const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.woff2':'font/woff2'}[extname(file)]??'application/octet-stream';
    try{res.writeHead(200,{'content-type':mime});res.end(readFileSync(file))}catch{res.end()}return
   }
   if(path==='/auth/v1/settings'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({external:{github:false,google:false,email:true}}));return}
   if(path==='/auth/v1/token'&&req.method==='POST'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=JSON.parse(Buffer.concat(chunks).toString());
    if(body.email!==authUser.email||body.password!=='isolated-fixture-password'){res.writeHead(400,{'content-type':'application/json'});res.end(JSON.stringify({error:'invalid_grant',error_description:'invalid test credentials'}));return}
    res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({access_token:fixtureToken,token_type:'bearer',refresh_token:'fixture-refresh-token',expires_in:3600,user:authUser}));return
   }
   if(path==='/auth/v1/user'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(authUser));return}
   if(path==='/auth/v1/logout'){res.writeHead(204);res.end();return}
   if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Isolated V3 test</title>');return}
   const body=Readable.toWeb(req),request=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,body,duplex:'half'});
   const reply=await (path.startsWith('/functions/v1/todo-v3-sync/')?fixtureHandler(request):new URL(request.url).pathname.split('/').at(-1).startsWith('epoch2-attachment-')?binaryHandler(request):handler(request));res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500);res.end()}
 });
 await new Promise(r=>http.listen(0,'127.0.0.1',r));
 const url=new URL('http://127.0.0.1:'+http.address().port+'/v3/sync');
 const stores=Array.from({length:5},()=>sqliteFixture()),browsers=[];
 try{
  const fresh='10000000-0000-4000-8000-000000000003',req={protocolVersion:1,workspaceId:fresh,deviceId:dev(80),createWorkspace:true};
  const registered=await handshakeV3(url,req,async()=>'one');
  assert.deepEqual(await handshakeV3(url,req,async()=>'one'),registered);
  await assert.rejects(handshakeV3(url,{...req,deviceId:dev(81)},async()=>'two'),/403/);
  const freshScope={workspaceId:fresh,deviceId:dev(80),generation:registered.generation};
  assert.equal((await createV3Transport(url,freshScope,async()=>'one').bootstrap()).rows[0].name,'Inbox');
  const repos=stores.map((s,i)=>createV3Repository(s,ident(i+1)));
  const transports=repos.map((_,i)=>createV3Transport(url,ident(i+1),async()=>'one'));
  const engines=repos.map((r,i)=>createSyncEngine(r,transports[i]));
  for(let i=0;i<5;i++)await repos[i].bootstrap(await transports[i].bootstrap());
  await repos[0].execute(op(1),{type:'list.create',id:id(1),name:'Inbox'},iso);
  await repos[0].execute(op(2),{type:'task.create',id:id(2),listId:id(1),title:'one',notes:'',priority:0},iso);
  await repos[0].execute(op(3),{type:'task.edit',id:id(2),baseRevision:'1',patch:{notes:'offline edit'}},iso);
  assert.equal((await repos[0].find(id(2))).notes,'offline edit');
  const first=await repos[0].nextPush(),receipt=await transports[0].push(first);
  stores[0].close();stores[0].reopen();assert.deepEqual(await repos[0].nextPush(),first);
  assert.deepEqual(await transports[0].push(first),receipt);await repos[0].receiveReceipt(receipt);
  await engines[0].sync();
  for(let i=1;i<5;i++)await engines[i].sync();
  for(let i=0;i<5;i++)assert.equal((await repos[i].find(id(2))).notes,'offline edit');
  // Distinct tasks edited offline on five devices; same-task stale edit is explicit conflict.
  for(let i=0;i<5;i++)await repos[i].execute(op(10+i),{type:'task.create',id:id(10+i),listId:id(1),title:'device '+i,notes:'',priority:0},iso);
  for(let i=0;i<5;i++)await engines[i].sync();
  for(let i=0;i<5;i++)await engines[i].sync();
  assert.equal((await repos[0].list()).length,7);
  await repos[0].execute(op(20),{type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'winner'}},iso);
  await repos[1].execute(op(21),{type:'task.edit',id:id(2),baseRevision:'2',patch:{title:'loser'}},iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.status,'conflict');
  await repos[1].discardRejected();assert.equal((await repos[1].conflicts())[0].operation.command.patch.title,'loser');
  await repos[0].execute(op(30),{type:'task.complete',id:id(2),baseRevision:'3'},iso);await engines[0].sync();
  await repos[0].execute(op(31),{type:'task.delete',id:id(2),baseRevision:'4'},iso);await engines[0].sync();
  await repos[0].execute(op(32),{type:'task.restore',id:id(2),baseRevision:'5'},iso);await engines[0].sync();
  for(let i=0;i<5;i++)await engines[i].sync();
  const authoritative=await transports[0].bootstrap();
  const sorted=rs=>rs.toSorted((a,b)=>a.id.localeCompare(b.id));
  for(let i=0;i<5;i++){assert.deepEqual(sorted(await repos[i].list()),sorted(authoritative.rows));assert.equal((await repos[i].status()).cursor,authoritative.cursor)}
  assert.equal((await repos[0].find(id(2))).status,'completed');
  // Concurrent disjoint fields merge; a dependent draft must not reinterpret
  // its predicted revision as the actual server result after a remote merge.
  const base=(await repos[0].find(id(2))).revision;
  await repos[0].execute(op(50),{type:'task.edit',id:id(2),baseRevision:base,patch:{notes:'remote notes'}},iso);
  await repos[1].execute(op(51),{type:'task.edit',id:id(2),baseRevision:base,patch:{title:'disjoint title'}},iso);
  const predicted=(await repos[1].find(id(2))).revision;
  await repos[1].execute(op(52),{type:'task.edit',id:id(2),baseRevision:predicted,patch:{notes:'dependent notes'}},iso);
  await engines[0].sync();await engines[1].sync();
  const held=(await repos[1].status()).pending;
  assert.equal(held.length,1);assert.equal(held[0].receipt.reason,'predecessor-conflict');
  assert.equal((await repos[1].find(id(2))).title,'disjoint title');assert.equal((await repos[1].find(id(2))).notes,'remote notes');
  await repos[1].discardRejected();for(let i=0;i<5;i++)await engines[i].sync();
  let final=await transports[0].bootstrap();for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  // Real V3 catalog, normalized relations and whole multi-entity commits.
  const stage=async(n,command)=>{const request=await repos[0].execute(op(n),command,iso);await engines[0].sync();return request};
  await stage(200,{type:'folder.create',id:id(200),name:'Projects'});
  await stage(201,{type:'list.organize',id:id(1),baseRevision:'1',folderId:id(200)});
  await stage(202,{type:'tag.create',id:id(202),name:'Focus'});
  await stage(203,{type:'section.create',id:id(203),listId:id(1),name:'Today'});
  await stage(204,{type:'catalog.rename',id:id(203),baseRevision:'1',name:'Next'});
  await stage(205,{type:'checklist.create',id:id(205),taskId:id(10),text:'First step',sortKey:'4000000000000000'});
  await stage(206,{type:'checklist.edit',id:id(205),baseRevision:'1',text:'First step',done:true,sortKey:'4000000000000000'});
  const organize=(target,base,patch={})=>({type:'task.organize',id:target,baseRevision:base,listId:id(1),sectionId:id(203),parentId:null,tagIds:[id(202)],dependsOn:[],sortKey:'2000000000000000',...patch});
  await stage(207,organize(id(10),'1',{parentId:id(11),dependsOn:[id(11)]}));
  assert.equal((await repos[0].find(id(10))).parentId,id(11));
  assert.deepEqual((await repos[0].listTasks(id(1),1)).map(t=>t.id),[id(10)]);
  assert.equal(sql('SELECT count(*) FROM todo_v3.task_tags WHERE workspace_id='+q(w)),'1');
  assert.equal(sql('SELECT count(*) FROM todo_v3.task_dependencies WHERE workspace_id='+q(w)),'1');
  const direct=(n,c)=>transports[0].push({protocolVersion:1,...ident(1),operationId:op(n),predecessor:null,command:c});
  const cycle=await direct(208,organize(id(11),'1',{dependsOn:[id(10)]}));
  assert.equal(cycle.reason,'relationship-cycle');assert.deepEqual(await direct(208,organize(id(11),'1',{dependsOn:[id(10)]})),cycle);
  const incomplete=await direct(209,{type:'task.complete',id:id(10),baseRevision:'2'});assert.equal(incomplete.reason,'dependency-blocked');
  await stage(210,{type:'list.create',id:id(210),name:'Other'});
  const badSection=await direct(211,organize(id(10),'2',{listId:id(210)}));assert.equal(badSection.reason,'section-not-found');
  const badTag=await direct(212,organize(id(10),'2',{tagIds:[id(999)]}));assert.equal(badTag.reason,'tag-not-found');
  assert.throws(()=>sql('UPDATE todo_v3.tasks SET list_id='+q(id(210))+' WHERE workspace_id='+q(w)+' AND id='+q(id(10))),/foreign key/);
  assert.throws(()=>sql('INSERT INTO todo_v3.task_dependencies VALUES('+[other,id(10),id(11)].map(q).join(',')+')'),/foreign key/);
  assert.throws(()=>sql('SET ROLE authenticated; SELECT * FROM todo_v3.task_dependencies'),/forbidden|permission denied/);
  const badBatch=await direct(213,{type:'task.completeBatch',id:id(10),baseRevision:'2',others:[{id:id(11),baseRevision:'99'}]});assert.equal(badBatch.status,'conflict');
  assert.equal((await transports[0].bootstrap()).rows.find(t=>t.id===id(10)).status,'pending');
  const before=(await repos[0].status()).cursor;
  const batch={type:'task.completeBatch',id:id(10),baseRevision:'2',others:[{id:id(11),baseRevision:'1'}]};
  const request=await repos[0].execute(op(214),batch,iso);
  assert.equal((await repos[0].find(id(11))).status,'completed');
  await assert.rejects(repos[0].execute(op(215),{type:'task.edit',id:id(11),baseRevision:'2',patch:{title:'locked'}},iso),/batch participant locked/);
  // A real database failure after row writes must roll back tasks, cursor,
  // changes and receipts together; retry the exact immutable operation.
  sql("CREATE FUNCTION todo_v3.inject_batch_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected batch transaction failure'; END $$; CREATE TRIGGER inject_batch_failure AFTER UPDATE ON todo_v3.tasks FOR EACH ROW WHEN (NEW.id="+q(id(11))+"::uuid AND NEW.status='completed') EXECUTE FUNCTION todo_v3.inject_batch_failure()");
  try{
   await assert.rejects(transports[0].push(request),/503/);
   const snapshot=await transports[0].bootstrap();assert.equal(snapshot.cursor,before);
   assert.ok(snapshot.rows.filter(r=>[id(10),id(11)].includes(r.id)).every(r=>r.status==='pending'));
   assert.equal(sql('SELECT count(*) FROM todo_v3.receipts WHERE operation_id='+q(request.operationId)),'0');
  }finally{sql("DROP TRIGGER inject_batch_failure ON todo_v3.tasks; DROP FUNCTION todo_v3.inject_batch_failure()")}
  const batchReceipt=await transports[0].push(request);assert.deepEqual(await transports[0].push(request),batchReceipt);
  const page=await transports[0].pull(before,1);
  assert.equal(page.commits.length,1);assert.equal(page.commits[0].changes.length,2);
  await repos[0].receiveReceipt(batchReceipt);
  stores[0].failNext();await assert.rejects(repos[0].receiveCommit(page.commits[0]),/injected/);
  assert.equal((await repos[0].status()).cursor,before);
  await repos[0].receiveCommit(page.commits[0]);assert.equal((await repos[0].status()).pending.length,0);
  await stage(216,{type:'task.reopen',id:id(11),baseRevision:'2'});
  // Move between lists clears old index and verifies section scope.
  await stage(217,organize(id(10),'3',{listId:id(210),sectionId:null,parentId:null,dependsOn:[]}));
  assert.equal((await repos[0].listTasks(id(210),10))[0].id,id(10));
  assert.ok(!(await repos[0].listTasks(id(1),100)).some(t=>t.id===id(10)));
  const fold={kind:'zoned',dateTime:'2026-11-01T01:30',timeZone:'America/New_York',timestamp:'2026-11-01T05:30:00.000Z'};
  await stage(219,{type:'task.schedule',id:id(10),baseRevision:'4',start:fold,deadline:{kind:'date',date:'2026-12-31'},durationMinutes:90});
  await stage(220,{type:'reminder.create',id:id(220),taskId:id(10),when:{...fold,timestamp:'2026-11-01T06:30:00.000Z'}});
  await stage(221,{type:'reminder.edit',id:id(220),baseRevision:'1',when:{kind:'floating',dateTime:'2026-12-05T09:00'},enabled:false});
  assert.equal((await repos[0].listChildren(id(10),'reminder'))[0].enabled,false);
  assert.equal((await repos[0].find(id(10))).start.timestamp,fold.timestamp);
  const invalid={...fold,dateTime:'2026-03-08T02:30',timestamp:'2026-03-08T07:30:00.000Z'};
  const raw=JSON.stringify({protocolVersion:1,...ident(1),operationId:op(222),predecessor:null,command:{type:'task.schedule',id:id(10),baseRevision:'5',start:invalid,deadline:null,durationMinutes:30}});
  assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(raw)+'::jsonb)',true),/invalid schedule/);
  assert.equal(sql('SELECT todo_v3.valid_temporal('+q(JSON.stringify(invalid))+'::jsonb)'),'f');
  for(let i=0;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  console.log('V3_ORGANIZATION_BATCH_OK cursor='+final.cursor+' rows='+final.rows.length);
  // Life domains: duplicate logical identities, offline overlay rebase,
  // timer ownership and wallet overspend are verified with the real server.
  const habit=id(300),quantity=id(301),series=id(310),focus=id(320),reward=id(330);
  await stage(300,{type:'habit.create',id:habit,name:'Read',mode:'binary',target:1,unit:''});
  await stage(301,{type:'habit.create',id:quantity,name:'Water',mode:'quantity',target:2000,unit:'ml'});
  await stage(302,{type:'habit.checkin',id:id(302),habitId:quantity,habitRevision:'1',day:'2026-12-05',amount:1500});
  await stage(303,{type:'habit.correct',id:id(302),baseRevision:'1',amount:2000});
  await stage(13800,{type:'habit.increment',id:id(302),baseRevision:'2',delta:250});
  assert.equal((await repos[0].find(id(302))).amount,2250);
  assert.equal((await direct(13801,{type:'habit.increment',id:id(302),baseRevision:'2',delta:250})).reason,'revision-conflict');

  for(let i=1;i<5;i++)await engines[i].sync();
  await repos[0].execute(op(304),{type:'habit.checkin',id:id(304),habitId:habit,day:'2026-12-05',amount:1},iso);
  await repos[1].execute(op(305),{type:'habit.checkin',id:id(305),habitId:habit,day:'2026-12-05',amount:1},iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'checkin-exists');
  assert.deepEqual((await repos[1].listCheckins(habit)).map(r=>r.id),[id(304)]);
  await repos[1].discardRejected();
  assert.equal((await direct(306,{type:'habit.checkin',id:id(306),habitId:habit,day:'2026-12-06',amount:2})).reason,'binary-amount');
  assert.throws(()=>sql('INSERT INTO todo_v3.checkins(workspace_id,id,habit_id,mode,day,amount) VALUES('+[w,id(999),habit,'binary','2026-12-05'].map(q).join(',')+',1)'),/foreign key|duplicate key/);
  await stage(307,{type:'habit.edit',id:quantity,baseRevision:'1',name:'Drink water',target:2500,archived:true});
  const snapshotCheckin=(await repos[0].find(id(302)));assert.equal(snapshotCheckin.targetAtRecord,2000);assert.equal(snapshotCheckin.targetRevision,'1');assert.equal(snapshotCheckin.amount,2250);
  assert.equal((await direct(13802,{type:'habit.increment',id:id(302),baseRevision:'3',delta:1})).reason,'habit-not-active-quantity');
  console.log('V3_HABIT_TARGET_SNAPSHOT_OK');

  assert.equal((await direct(308,{type:'habit.checkin',id:id(308),habitId:quantity,day:'2026-12-06',amount:1000})).reason,'habit-not-active');
  const lifecycleHabit=id(18100);
  await stage(18100,{type:'habit.create',id:lifecycleHabit,name:'Lifecycle habit',mode:'quantity',target:20,unit:'分钟'});
  await stage(18101,{type:'habit.checkin',id:id(18101),habitId:lifecycleHabit,habitRevision:'1',day:'2026-12-04',amount:10});
  await stage(18102,{type:'habit.lifecycle',id:lifecycleHabit,baseRevision:'1',day:'2026-12-05',status:'paused'});
  await engines[1].sync();assert.equal((await repos[1].find(lifecycleHabit)).lifecycle.changes[0].status,'paused');
  assert.equal((await direct(18103,{type:'habit.checkin',id:id(18103),habitId:lifecycleHabit,day:'2026-12-05',amount:1})).reason,'habit-not-active');
  assert.equal((await direct(18104,{type:'habit.increment',id:id(18101),baseRevision:'1',delta:1})).reason,'habit-not-active-quantity');
  assert.equal((await direct(18105,{type:'habit.lifecycle',id:lifecycleHabit,baseRevision:'1',day:'2026-12-06',status:'active'})).reason,'revision-conflict');
  await stage(18106,{type:'habit.correct',id:id(18101),baseRevision:'1',amount:12});
  await stage(18107,{type:'habit.lifecycle',id:lifecycleHabit,baseRevision:'2',day:'2026-12-06',status:'active'});
  assert.equal((await direct(18108,{type:'habit.checkin',id:id(18108),habitId:lifecycleHabit,day:'2026-12-05',amount:1})).reason,'habit-not-active');
  await stage(18109,{type:'habit.lifecycle',id:lifecycleHabit,baseRevision:'3',day:'2026-12-06',status:'archived'});
  const l=(await repos[0].find(lifecycleHabit));assert.equal(l.archived,true);assert.deepEqual(l.lifecycle.changes,[{from:'2026-12-05',status:'paused'},{from:'2026-12-06',status:'archived'}]);
  assert.equal((await repos[0].find(id(18101))).amount,12);
  console.log('V3_HABIT_LIFECYCLE_OK');
  const scheduledHabit=id(18200);
  await stage(18200,{type:'habit.create',id:scheduledHabit,name:'Scheduled habit',mode:'quantity',target:20,unit:'分钟'});
  await stage(18201,{type:'habit.rhythm',id:scheduledHabit,baseRevision:'1',day:'2026-12-04',days:[5,1,3],goal:2});
  await stage(18202,{type:'habit.rhythm',id:scheduledHabit,baseRevision:'2',day:'2026-12-05',days:[2,4],goal:2});
  await stage(18203,{type:'habit.plan',id:scheduledHabit,baseRevision:'3',day:'2026-12-05',days:[0,6],enabled:true});
  const scheduled=await repos[0].find(scheduledHabit);
  assert.deepEqual(scheduled.rhythm,[{from:'2026-12-04',days:[1,3,5],goal:2},{from:'2026-12-07',days:[2,4],goal:2}]);
  assert.deepEqual(scheduled.planning,[{from:'2026-12-05',days:[0,6],enabled:true}]);
  await stage(18204,{type:'habit.checkin',id:id(18204),habitId:scheduledHabit,day:'2026-12-05',habitRevision:'4',amount:10});
  await engines[1].sync();const planned=await repos[1].plannedHabits('2026-12-05',(await repos[1].contentImage()).viewVersion);
  assert.equal(planned.rows.find(r=>r.habit.id===scheduledHabit).checkin.amount,10);
  assert.equal((await direct(18205,{type:'habit.plan',id:scheduledHabit,baseRevision:'3',day:'2026-12-06',days:[0],enabled:false})).reason,'revision-conflict');
  await stage(18206,{type:'habit.lifecycle',id:scheduledHabit,baseRevision:'4',day:'2026-12-06',status:'paused'});
  assert.equal((await repos[0].plannedHabits('2026-12-06',(await repos[0].contentImage()).viewVersion)).rows.some(r=>r.habit.id===scheduledHabit),false);
  console.log('V3_HABIT_SCHEDULE_OK');
  const reminderHabit=id(18300);
  await stage(18300,{type:'habit.create',id:reminderHabit,name:'Daily reminder',mode:'quantity',target:20,unit:'分钟'});
  await stage(18301,{type:'habit.reminder',id:reminderHabit,baseRevision:'1',time:'09:30'});
  await engines[1].sync();assert.equal((await repos[1].find(reminderHabit)).reminderTime,'09:30');
  assert.equal((await direct(18302,{type:'habit.reminder',id:reminderHabit,baseRevision:'1',time:'10:30'})).reason,'revision-conflict');
  await stage(18303,{type:'habit.lifecycle',id:reminderHabit,baseRevision:'2',day:'2026-12-06',status:'paused'});
  assert.equal((await direct(18304,{type:'habit.reminder',id:reminderHabit,baseRevision:'3',time:'10:30'})).reason,'habit-not-active');
  await stage(18305,{type:'habit.reminder',id:reminderHabit,baseRevision:'3',time:null});
  assert.equal((await repos[0].find(reminderHabit)).reminderTime,undefined);
  console.log('V3_HABIT_REMINDER_OK');



  const rule={listId:id(1),frequency:'monthly',interval:1,startsOn:'2026-01-31',endsOn:null,title:'Monthly review',notes:'',priority:1,periodDays:3};
  await stage(310,{type:'series.create',id:series,...rule});
  for(let i=1;i<5;i++)await engines[i].sync();
  const materialize=(n,day='2026-02-28')=>({type:'series.materialize',id:id(n),seriesId:series,seriesRevision:'1',day});
  await repos[0].execute(op(311),materialize(311),iso);
  await repos[1].execute(op(312),materialize(312),iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'occurrence-exists');
  assert.equal((await repos[1].find(id(311))).occurrence.day,'2026-02-28');
  assert.deepEqual((await repos[1].find(id(311))).taskPeriod,{start:'2026-02-28',end:'2026-03-02'});
  assert.equal(await repos[1].find(id(312)),undefined);await repos[1].discardRejected();
  assert.equal((await direct(313,materialize(313,'2026-03-28'))).reason,'invalid-occurrence-date');
  await stage(314,materialize(314,'2026-03-31'));
  await stage(315,{type:'series.edit',id:series,baseRevision:'1',...rule,title:'New title',archived:false,periodDays:5});
  assert.equal((await repos[0].find(id(311))).title,'Monthly review');
  assert.equal((await direct(316,materialize(316,'2026-04-30'))).reason,'series-revision-conflict');
  await stage(317,{...materialize(317,'2026-04-30'),seriesRevision:'2'});
  assert.equal((await repos[0].find(id(317))).title,'New title');
  assert.deepEqual((await repos[0].find(id(317))).taskPeriod,{start:'2026-04-30',end:'2026-05-04'});
  assert.deepEqual((await repos[0].find(id(311))).taskPeriod,{start:'2026-02-28',end:'2026-03-02'});
  for(let i=1;i<5;i++)await engines[i].sync();
  // Completion-relative chain: completion and successor are indivisible.
  const completionSeries=id(350),completionRule={...rule,frequency:'completion',interval:2,startsOn:'2026-12-01',endsOn:'2026-12-07',title:'Follow up'};
  await stage(350,{type:'series.create',id:completionSeries,...completionRule});
  await stage(351,{type:'series.materialize',id:id(351),seriesId:completionSeries,seriesRevision:'1',day:'2026-12-01'});
  assert.equal((await direct(352,{type:'task.complete',id:id(351),baseRevision:'1'})).reason,'series-advance-required');
  assert.equal((await direct(353,{type:'series.materialize',id:id(353),seriesId:completionSeries,seriesRevision:'1',day:'2026-12-01'})).reason,'occurrence-exists');
  await stage(359,{type:'task.patch',id:id(351),baseRevision:'1',patch:{manualProgress:100}});
  assert.equal((await repos[0].find(id(351))).status,'pending');
  for(let i=1;i<5;i++)await engines[i].sync();
  const advance={type:'series.advance',id:id(351),baseRevision:'2',seriesRevision:'1',completedOn:'2026-12-05',nextId:id(354)};
  const prevCursor=(await repos[0].status()).cursor;
  const firstAdvance=await repos[0].execute(op(354),advance,iso);
  await repos[1].execute(op(355),{...advance,nextId:id(355)},iso);
  // Inject failure on insertion of the successor, after previous task update.
  sql("CREATE FUNCTION todo_v3.inject_advance_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected successor failure'; END $$; CREATE TRIGGER inject_advance_failure BEFORE INSERT ON todo_v3.tasks FOR EACH ROW WHEN (NEW.id="+q(id(354))+"::uuid) EXECUTE FUNCTION todo_v3.inject_advance_failure()");
  try{
   await assert.rejects(transports[0].push(firstAdvance),/503/);
   const snapshot=await transports[0].bootstrap();assert.equal(snapshot.cursor,prevCursor);assert.equal(snapshot.rows.find(t=>t.id===id(351)).status,'pending');assert.ok(!snapshot.rows.some(t=>t.id===id(354)));
  }finally{sql("DROP TRIGGER inject_advance_failure ON todo_v3.tasks; DROP FUNCTION todo_v3.inject_advance_failure()")}
  await engines[0].sync();await engines[1].sync();
  const advanceFrame=await transports[0].pull(prevCursor,1);assert.equal(advanceFrame.commits[0].changes.length,2);
  assert.deepEqual((await repos[0].find(id(354))).taskPeriod,{start:'2026-12-07',end:'2026-12-09'});
  assert.deepEqual((await repos[0].find(id(351))).taskPeriod,{start:'2026-12-01',end:'2026-12-03'});
  assert.equal((await repos[1].status()).pending[0].receipt.status,'conflict');await repos[1].discardRejected();
  assert.equal((await repos[1].find(id(354))).manualProgress,0);assert.equal((await repos[1].find(id(351))).manualProgress,100);assert.equal((await repos[1].find(id(354))).occurrence.previousId,id(351));assert.equal((await repos[1].find(id(354))).occurrence.day,'2026-12-07');
  assert.equal(await repos[1].find(id(355)),undefined);
  await stage(356,{type:'series.advance',id:id(354),baseRevision:'1',seriesRevision:'1',completedOn:'2026-12-07',nextId:null});
  assert.equal((await repos[0].find(id(354))).status,'completed');
  assert.equal((await direct(357,{type:'task.reopen',id:id(351),baseRevision:'3'})).reason,'series-advance-required');
  assert.equal((await direct(358,{type:'series.edit',id:completionSeries,baseRevision:'1',...completionRule,frequency:'daily',archived:false})).reason,'series-mode-immutable');
  for(let i=1;i<5;i++)await engines[i].sync();
  console.log('V3_COMPLETION_CHAIN_OK');
  const start={type:'focus.start',id:focus,taskId:id(311),startedAt:iso};
  await repos[0].execute(op(320),start,iso);
  await repos[1].execute(op(321),{...start,id:id(321)},iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'timer-already-running');await repos[1].discardRejected();
  const endedAt='2026-12-05T12:25:00.000Z';
  await assert.rejects(repos[1].execute(op(322),{type:'focus.finish',id:focus,baseRevision:'1',endedAt},iso),/timer-owner-conflict/);
  await repos[1].execute(op(323),{type:'focus.takeover',id:focus,baseRevision:'1'},iso);await engines[1].sync();
  assert.equal((await direct(324,{type:'focus.finish',id:focus,baseRevision:'2',endedAt})).reason,'timer-owner-conflict');
  await repos[1].execute(op(325),{type:'focus.finish',id:focus,baseRevision:'2',endedAt},iso);await engines[1].sync();await engines[0].sync();
  assert.equal((await repos[0].find(focus)).status,'finished');
  const pauseTimer=id(13700),pausedAt='2026-12-05T12:02:00.000Z',resumedAt='2026-12-05T12:12:00.000Z';
  await stage(13700,{type:'focus.start',id:pauseTimer,taskId:null,startedAt:iso,targetMinutes:15});
  await stage(13701,{type:'focus.pause',id:pauseTimer,baseRevision:'1',at:pausedAt});
  await engines[1].sync();
  assert.equal((await repos[1].find(pauseTimer)).clock.pausedAt,pausedAt);
  await assert.rejects(repos[1].execute(op(13702),{type:'focus.resume',id:pauseTimer,baseRevision:'2',at:resumedAt},iso),/timer-owner-conflict/);
  await repos[1].execute(op(13703),{type:'focus.takeover',id:pauseTimer,baseRevision:'2'},iso);await engines[1].sync();
  await repos[1].execute(op(13704),{type:'focus.resume',id:pauseTimer,baseRevision:'3',at:resumedAt},iso);await engines[1].sync();
  await repos[1].execute(op(13705),{type:'focus.finish',id:pauseTimer,baseRevision:'4',endedAt},iso);await engines[1].sync();await engines[0].sync();
  const pausedRecord=await repos[0].find(pauseTimer);assert.equal(pausedRecord.targetMinutes,15);assert.equal(pausedRecord.clock.pausedMs,600000);assert.equal(pausedRecord.status,'finished');
  console.log('V3_FOCUS_CLOCK_OK');
  const cycleConfig={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:3};
  const cycleTime=seconds=>new Date(Date.parse(iso)+seconds*1000).toISOString();
  await stage(14200,{type:'focus.start',id:id(14200),taskId:null,startedAt:iso,targetMinutes:1,cycle:cycleConfig});
  assert.equal((await direct(14209,{type:'focus.advance',id:id(14200),baseRevision:'1',at:cycleTime(59),nextId:id(14201)})).reason,'focus-transition-window');
  for(const [i,seconds,phase,round,target] of [[1,70,'break',1,1],[2,130,'focus',2,1],[3,190,'break',2,2],[4,310,'focus',3,1],[5,370,null,null,null]]){
   const prior=id(14200+i-1),next=id(14200+i),before=(await repos[0].status()).cursor;
   await stage(14200+i,{type:'focus.advance',id:prior,baseRevision:'1',at:cycleTime(seconds),nextId:phase?next:null});
   const frame=await transports[0].pull(before,1);assert.equal(frame.commits[0].changes.length,phase?2:1);
   const finished=await repos[0].find(prior);assert.equal(finished.status,'finished');assert.equal(finished.endedAt,i===1?cycleTime(60):cycleTime(seconds));
   if(phase){const successor=await repos[0].find(next);assert.equal(successor.cycle.phase,phase);assert.equal(successor.cycle.round,round);assert.equal(successor.targetMinutes,target)}
  }
  await engines[1].sync();assert.equal((await repos[1].find(id(14204))).status,'finished');
  console.log('V3_FOCUS_CYCLE_OK');
  // Reuse the existing transaction contract: one active timer across devices,
  // finish and start atomically; no new server schema or queue records.
  await stage(18000,{type:'task.create',id:id(18000),listId:id(1),title:'Queue first',notes:'',priority:0});
  await stage(18001,{type:'task.create',id:id(18001),listId:id(1),title:'Queue next',notes:'',priority:0});
  await stage(18002,{type:'focus.start',id:id(18002),taskId:id(18000),startedAt:iso,targetMinutes:25});
  const switchCommand={type:'transaction.apply',id:id(18002),commands:[{type:'focus.finish',id:id(18002),baseRevision:'1',endedAt},{type:'focus.start',id:id(18003),taskId:id(18001),startedAt:endedAt,targetMinutes:15}]};
  const invalidSwitch={...switchCommand,commands:[switchCommand.commands[0],{...switchCommand.commands[1],taskId:id(999999)}]};
  assert.equal((await direct(18004,invalidSwitch)).status,'rejected');
  assert.equal((await transports[0].bootstrap()).rows.find(r=>r.id===id(18002)).status,'running');
  const beforeSwitch=(await repos[0].status()).cursor;
  await stage(18003,switchCommand);
  const switchFrame=await transports[0].pull(beforeSwitch,1);
  assert.equal(switchFrame.commits[0].changes.length,2);
  await engines[1].sync();assert.equal((await repos[1].modulePage('focus','2026-12-05')).running.id,id(18003));
  assert.equal((await repos[1].find(id(18002))).status,'finished');
  assert.equal((await repos[0].find(id(18000))).status,'pending');
  await stage(18005,{type:'focus.cancel',id:id(18003),baseRevision:'1',endedAt});
  console.log('V3_FOCUS_QUEUE_SWITCH_OK');
  const autoConfig={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
  const autoStart={type:'focus.start',id:id(18800),taskId:id(18000),startedAt:iso,targetMinutes:1,cycle:autoConfig,queuePlan:{sessionId:id(18800),members:[{taskId:id(18000),revision:'1'},{taskId:id(18001),revision:'1'}]}};
  assert.equal((await direct(18800,{...autoStart,queuePlan:{...autoStart.queuePlan,members:[autoStart.queuePlan.members[0],{...autoStart.queuePlan.members[1],revision:'2'}]}})).reason,'focus-queue-task-conflict');
  await stage(18801,autoStart);
  await stage(18802,{type:'focus.advance',id:id(18800),baseRevision:'1',at:cycleTime(60),nextId:id(18801)});
  await stage(18803,{type:'focus.advance',id:id(18801),baseRevision:'1',at:cycleTime(120),nextId:id(18802)});
  await engines[1].sync();assert.equal((await repos[1].find(id(18802))).taskId,id(18001));assert.deepEqual((await repos[1].find(id(18802))).queuePlan,autoStart.queuePlan);
  await stage(18804,{type:'focus.advance',id:id(18802),baseRevision:'1',at:cycleTime(180),nextId:null});
  await stage(18805,{...autoStart,id:id(18803),queuePlan:{...autoStart.queuePlan,sessionId:id(18803)}});
  await stage(18806,{type:'focus.advance',id:id(18803),baseRevision:'1',at:cycleTime(60),nextId:id(18804)});
  await stage(18807,{type:'task.edit',id:id(18001),baseRevision:'1',patch:{title:'Queue next revised'}});
  assert.equal((await direct(18808,{type:'focus.advance',id:id(18804),baseRevision:'1',at:cycleTime(120),nextId:id(18805)})).reason,'focus-cycle-next-conflict');
  await stage(18809,{type:'focus.advance',id:id(18804),baseRevision:'1',at:cycleTime(120),nextId:null});
  assert.equal((await repos[0].modulePage('focus','2026-12-05')).running,null);
  assert.equal((await direct(18810,{type:'focus.start',id:id(18806),taskId:id(18001),taskRevision:'1',startedAt:iso,targetMinutes:1})).reason,'focus-queue-task-conflict');
  console.log('V3_FOCUS_QUEUE_AUTO_OK');

  const creditHabit=id(18400),creditTimer=id(18401),creditRecord=id(18402);
  await stage(18400,{type:'habit.create',id:creditHabit,name:'Focus reading',mode:'quantity',target:20,unit:'分钟'});
  await stage(18401,{type:'focus.start',id:creditTimer,taskId:null,startedAt:'2026-12-05T10:00:00.000Z'});
  const creditCommand={type:'focus.finishHabit',id:creditTimer,baseRevision:'1',endedAt:'2026-12-05T10:05:30.000Z',habitId:creditHabit,habitRevision:'1',day:'2026-12-05',checkinId:creditRecord,checkinRevision:null};
  assert.equal((await direct(18402,{...creditCommand,habitRevision:'2'})).reason,'habit-revision-conflict');
  assert.equal((await repos[0].find(creditTimer)).status,'running');
  const creditCursor=(await repos[0].status()).cursor;
  await stage(18403,creditCommand);
  assert.equal((await transports[0].pull(creditCursor,1)).commits[0].changes.length,2);
  await engines[1].sync();assert.equal((await repos[1].find(creditRecord)).amount,5);
  assert.equal((await repos[1].find(creditTimer)).habitCredit.minutes,5);
  assert.equal((await direct(18404,creditCommand)).reason,'timer-conflict');
  await stage(18405,{type:'focus.start',id:id(18405),taskId:null,startedAt:'2026-12-05T11:00:00.000Z'});
  const nextCredit={...creditCommand,id:id(18405),endedAt:'2026-12-05T11:03:59.000Z',checkinRevision:'1'};
  await stage(18406,nextCredit);
  assert.equal((await repos[0].find(creditRecord)).amount,8);
  assert.equal((await repos[0].find(creditRecord)).targetAtRecord,20);
  console.log('V3_FOCUS_HABIT_CREDIT_OK');
  const boundStart={type:'focus.start',id:id(19100),taskId:null,startedAt:'2026-12-05T12:00:00.000Z',habitBinding:{habitId:creditHabit,day:'2026-12-05'},habitRevision:'1'};
  assert.equal((await direct(19100,{...boundStart,habitRevision:'2'})).reason,'habit-revision-conflict');
  await stage(19101,boundStart);
  await engines[1].sync();assert.deepEqual((await repos[1].find(boundStart.id)).habitBinding,boundStart.habitBinding);
  const boundCredit={...creditCommand,id:boundStart.id,endedAt:'2026-12-05T12:04:00.000Z',checkinRevision:'2'};
  assert.equal((await direct(19102,{...boundCredit,day:'2026-12-06'})).reason,'focus-habit-binding-mismatch');
  await stage(19103,boundCredit);assert.equal((await repos[0].find(creditRecord)).amount,12);
  assert.deepEqual((await repos[0].find(boundStart.id)).habitBinding,boundStart.habitBinding);
  await stage(19104,{...boundStart,id:id(19101)});
  await stage(19105,{type:'focus.cancel',id:id(19101),baseRevision:'1',endedAt:'2026-12-05T12:04:00.000Z'});
  assert.equal((await repos[0].find(creditRecord)).amount,12);
  console.log('V3_FOCUS_HABIT_BINDING_OK');
  const cycleHabit=id(19200),cycleRoot=id(19201),cycleRest=id(19202),cycleLast=id(19203),cycleRecord=id(19204);
  await stage(19200,{type:'habit.create',id:cycleHabit,name:'Cycle reading',mode:'quantity',target:20,unit:'分钟'});
  const cycleBinding={habitId:cycleHabit,day:'2026-12-05'};
  await stage(19201,{type:'focus.start',id:cycleRoot,taskId:null,startedAt:'2026-12-05T10:00:00.000Z',targetMinutes:1,cycle:{focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2},habitBinding:cycleBinding,habitRevision:'1'});
  const cycleCredit={habitId:cycleHabit,habitRevision:'1',day:cycleBinding.day,checkinId:cycleRecord,checkinRevision:null};
  const firstCycle={type:'focus.advance',id:cycleRoot,baseRevision:'1',at:'2026-12-05T10:01:00.000Z',nextId:cycleRest,credit:cycleCredit};
  const {credit:ignoredCredit,...noCredit}=firstCycle;
  assert.equal((await direct(19202,noCredit)).reason,'focus-cycle-credit-required');
  assert.equal((await direct(19203,{...firstCycle,credit:{...cycleCredit,habitRevision:'2'}})).reason,'habit-revision-conflict');
  const beforeCycle=(await repos[0].status()).cursor;
  await stage(19204,firstCycle);
  assert.equal((await transports[0].pull(beforeCycle,1)).commits[0].changes.length,3);
  await engines[1].sync();assert.equal((await repos[1].find(cycleRecord)).amount,1);assert.deepEqual((await repos[1].find(cycleRest)).habitBinding,cycleBinding);
  const restCycle={type:'focus.advance',id:cycleRest,baseRevision:'1',at:'2026-12-05T10:02:00.000Z',nextId:cycleLast};
  assert.equal((await direct(19205,{...restCycle,credit:{...cycleCredit,checkinRevision:'1'}})).reason,'focus-cycle-credit-required');
  await stage(19206,restCycle);assert.equal((await repos[0].find(cycleRecord)).amount,1);
  await stage(19207,{...firstCycle,id:cycleLast,at:'2026-12-05T10:03:00.000Z',nextId:null,credit:{...cycleCredit,checkinRevision:'1'}});
  assert.equal((await repos[0].find(cycleRecord)).amount,2);
  assert.equal((await repos[0].find(cycleRecord)).journal.entries.length,2);
  assert.equal((await direct(19208,firstCycle)).reason,'timer-conflict');
  console.log('V3_FOCUS_CYCLE_HABIT_OK');
  const variableRoot=id(19302),variableRest=id(19303),variableLast=id(19304);
  const variableStart={type:'focus.start',id:variableRoot,taskId:id(18000),startedAt:'2026-12-05T13:00:00.000Z',targetMinutes:2,cycle:{focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2},queuePlan:{sessionId:variableRoot,members:[{taskId:id(18000),revision:'1',minutes:2},{taskId:id(18001),revision:'2',minutes:5}]},habitBinding:cycleBinding,habitRevision:'1'};
  await stage(19300,variableStart);
  await stage(19301,{type:'focus.advance',id:variableRoot,baseRevision:'1',at:'2026-12-05T13:02:00.000Z',nextId:variableRest,credit:{...cycleCredit,checkinRevision:'2'}});
  await stage(19302,{type:'focus.advance',id:variableRest,baseRevision:'1',at:'2026-12-05T13:03:00.000Z',nextId:variableLast});
  await engines[1].sync();assert.equal((await repos[1].find(variableLast)).targetMinutes,5);
  await stage(19303,{type:'focus.advance',id:variableLast,baseRevision:'1',at:'2026-12-05T13:08:00.000Z',nextId:null,credit:{...cycleCredit,checkinRevision:'3'}});
  assert.equal((await repos[0].find(cycleRecord)).amount,9);
  const variableHistory=await repos[0].focusSessionHistory((await repos[0].contentImage()).viewVersion);
  const variableSummary=variableHistory.rows.find(r=>r.id===variableRoot);assert.equal(variableSummary.focusMs,420000);assert.equal(variableSummary.goalMs,420000);assert.equal(variableSummary.completed,2);
  console.log('V3_FOCUS_QUEUE_VARIABLE_HABIT_OK');
  const splitRoot=id(19402),splitPlan={sessionId:splitRoot,split:true,members:[{taskId:id(18000),revision:'1',minutes:2},{taskId:id(18000),revision:'1',minutes:1},{taskId:id(18001),revision:'2',minutes:2}]};
  const splitStart={...variableStart,id:splitRoot,startedAt:'2026-12-05T14:00:00.000Z',cycle:{...variableStart.cycle,rounds:3},queuePlan:splitPlan};
  await stage(19400,splitStart);
  for(const [i,n] of [2,3,4,6,8].entries()){
   const focus=i%2===0,next=i===4?null:id(19403+i);
   await stage(19401+i,{type:'focus.advance',id:id(19402+i),baseRevision:'1',at:new Date(Date.parse(splitStart.startedAt)+n*60000).toISOString(),nextId:next,...(focus?{credit:{...cycleCredit,checkinRevision:String(4+Math.floor(i/2))}}:{})});
  }
  await engines[1].sync();assert.equal((await repos[1].find(cycleRecord)).amount,14);
  const splitSummary=(await repos[1].focusSessionHistory((await repos[1].contentImage()).viewVersion)).rows.find(r=>r.id===splitRoot);
  assert.equal(splitSummary.taskCount,2);assert.equal(splitSummary.roundCount,3);assert.equal(splitSummary.completed,2);assert.equal(splitSummary.focusMs,300000);assert.deepEqual(splitSummary.tasks.map(t=>t.focusMs),[180000,120000]);
  console.log('V3_FOCUS_QUEUE_SPLIT_OK');




  const datedHabit=id(18600);
  await stage(18600,{type:'habit.create',id:datedHabit,name:'Dated target',mode:'quantity',target:20,unit:'分钟'});
  await stage(18601,{type:'habit.checkin',id:id(18601),habitId:datedHabit,habitRevision:'1',day:'2026-12-05',amount:20});
  await stage(18602,{type:'habit.target',id:datedHabit,baseRevision:'1',day:'2026-12-05',target:30});
  await stage(18603,{type:'habit.target',id:datedHabit,baseRevision:'2',day:'2026-12-05',target:40});
  await stage(18604,{type:'habit.checkin',id:id(18604),habitId:datedHabit,habitRevision:'3',day:'2026-12-04',amount:20});
  await stage(18605,{type:'habit.checkin',id:id(18605),habitId:datedHabit,habitRevision:'3',day:'2026-12-06',amount:20});
  assert.equal((await direct(18606,{type:'habit.edit',id:datedHabit,baseRevision:'3',name:'Dated target',target:50,archived:false})).reason,'habit-target-version-required');
  assert.equal((await direct(18607,{type:'habit.checkin',id:id(18607),habitId:datedHabit,day:'2026-12-07',amount:20})).reason,'habit-revision-required');
  await engines[1].sync();
  assert.deepEqual((await repos[1].find(datedHabit)).targetVersions,[{from:'2026-12-06',target:40}]);
  assert.equal((await repos[1].find(id(18601))).targetAtRecord,20);
  assert.equal((await repos[1].find(id(18604))).targetAtRecord,20);
  assert.equal((await repos[1].find(id(18605))).targetAtRecord,40);
  console.log('V3_HABIT_TARGET_OK');
  const journalHabit=id(18700),journalCheckin=id(18701);
  await stage(18700,{type:'habit.create',id:journalHabit,name:'Journal habit',mode:'quantity',target:20,unit:'分钟'});
  await stage(18701,{type:'habit.checkin',id:journalCheckin,habitId:journalHabit,habitRevision:'1',day:'2026-12-05',amount:10});
  await stage(18702,{type:'habit.increment',id:journalCheckin,baseRevision:'1',delta:5});
  await stage(18703,{type:'habit.logAdjust',id:journalCheckin,baseRevision:'2',entryRevision:'2',amount:8});
  await stage(18704,{type:'habit.logAdjust',id:journalCheckin,baseRevision:'3',entryRevision:'2',amount:0});
  await stage(18705,{type:'habit.correct',id:journalCheckin,baseRevision:'4',amount:7});
  await engines[1].sync();const journalResult=await repos[1].find(journalCheckin);
  assert.equal(journalResult.amount,7);assert.deepEqual(journalResult.journal.entries.map(e=>e.delta),[10,5,3,-8,-3]);
  assert.equal((await direct(18706,{type:'habit.logAdjust',id:journalCheckin,baseRevision:'5',entryRevision:'2',amount:5})).reason,'habit-log-not-editable');
  console.log('V3_HABIT_JOURNAL_OK');






  await stage(326,{type:'focus.start',id:id(326),taskId:null,startedAt:iso});
  await stage(327,{type:'focus.cancel',id:id(326),baseRevision:'1',endedAt:iso});
  // One fact per completed task; redemption is serialized by workspace lock.
  await stage(330,{type:'reward.create',id:reward,name:'Break',cost:70});
  await stage(331,{type:'task.points',id:id(311),baseRevision:'1',points:100});
  await stage(332,{type:'task.complete',id:id(311),baseRevision:'2'});
  assert.equal(await repos[0].pointsBalance(),100);
  for(let i=1;i<5;i++)await engines[i].sync();
  await repos[0].execute(op(333),{type:'reward.redeem',id:id(333),rewardId:reward,rewardRevision:'1'},iso);
  await repos[1].execute(op(334),{type:'reward.redeem',id:id(334),rewardId:reward,rewardRevision:'1'},iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'insufficient-points');
  assert.equal(await repos[1].pointsBalance(),30);await repos[1].discardRejected();
  await stage(335,{type:'reward.refund',id:id(333),baseRevision:'1'});
  assert.equal(await repos[0].pointsBalance(),100);
  await stage(336,{type:'reward.refund',id:id(333),baseRevision:'2'});
  assert.equal(await repos[0].pointsBalance(),100);
  await stage(337,{type:'task.reopen',id:id(311),baseRevision:'3'});assert.equal(await repos[0].pointsBalance(),0);
  await stage(338,{type:'task.complete',id:id(311),baseRevision:'4'});assert.equal(await repos[0].pointsBalance(),100);
  for(let i=0;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();for(const r of repos){assert.deepEqual(sorted(await r.list()),sorted(final.rows));assert.equal(await r.pointsBalance(),100)}
  console.log('V3_LIFE_DOMAINS_OK cursor='+final.cursor+' rows='+final.rows.length);
  // Two PostgreSQL connections really overlap while the first holds the
  // workspace lock. This is separate from the serialized HTTP fixture.
  const secondFresh=await handshakeV3(url,{...req,deviceId:dev(82),createWorkspace:false},async()=>'one');
  const f2={workspaceId:fresh,deviceId:dev(82),generation:secondFresh.generation};
  const ftransport=createV3Transport(url,freshScope,async()=>'one');
  const inbox=(await ftransport.bootstrap()).rows[0].id;
  const rawOp=(scope,n,command)=>({protocolVersion:1,...scope,operationId:op(n),predecessor:null,command});
  const fpush=(n,command)=>ftransport.push(rawOp(freshScope,n,command));
  assert.equal((await fpush(400,{type:'task.create',id:id(400),listId:inbox,title:'credit',notes:'',priority:0})).status,'accepted');
  await fpush(401,{type:'task.points',id:id(400),baseRevision:'1',points:100});
  await fpush(402,{type:'task.complete',id:id(400),baseRevision:'2'});
  await fpush(403,{type:'reward.create',id:id(403),name:'reward',cost:70});
  const simultaneous=async(scope,n)=>{
   const request=rawOp(scope,n,{type:'reward.redeem',id:id(n),rewardId:id(403),rewardRevision:'1'});
   const statement='BEGIN; SET ROLE todo_v3_backend; SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(request))+'::jsonb); SELECT pg_sleep(0.15); COMMIT';
   const {stdout}=await promisify(execFile)('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8',timeout:10000});
   return JSON.parse(stdout.trim().split('\n')[0]);
  };
  const race=await Promise.all([simultaneous(freshScope,404),simultaneous(f2,405)]);
  assert.deepEqual(race.map(r=>r.status).sort(),['accepted','rejected']);
  assert.equal(race.find(r=>r.status==='rejected').reason,'insufficient-points');
  assert.equal((await ftransport.bootstrap()).rows.filter(r=>r.kind==='redemption').length,1);
  console.log('V3_CONCURRENT_REDEEM_OK');
  // Extensions share the same authoritative revision and receipt pipeline.
  const cal=id(500),template=id(502),field=id(505),fv=id(506),attachment=id(510);
  const day=date=>({kind:'date',date});
  await stage(500,{type:'calendar.create',id:cal,title:'Conference',start:day('2026-12-05'),end:day('2026-12-07')});
  await stage(501,{type:'calendar.edit',id:cal,baseRevision:'1',title:'Conference updated',start:day('2026-12-05'),end:day('2026-12-08'),archived:false});
  const badCalendar={type:'calendar.create',id:id(599),title:'invalid',start:day('2026-12-05'),end:day('2026-12-05')};
  assert.throws(()=>direct(599,badCalendar),/calendar end/);
  const rawCal={protocolVersion:1,...ident(1),operationId:op(599),predecessor:null,command:badCalendar};
  assert.equal((await fetch(url.href+'/epoch2-push',{method:'POST',headers:{authorization:'Bearer one','content-type':'application/json'},body:JSON.stringify(rawCal)})).status,400);
  assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(rawCal))+'::jsonb)',true),/invalid calendar range/);
  const templateFields={name:'Review',listId:id(1),title:'Draft review',notes:'Check details',priority:2,durationMinutes:45,points:0,periodDays:4};
  await stage(502,{type:'template.create',id:template,...templateFields});
  assert.equal((await direct(13500,{type:'template.instantiate',id:id(13500),templateId:template,templateRevision:'1'})).reason,'period-anchor-required');
  assert.equal((await direct(13501,{type:'template.instantiate',id:id(13501),templateId:template,templateRevision:'1',anchorDay:'9998-12-31'})).reason,'period-out-of-range');
  await stage(503,{type:'template.instantiate',id:id(503),templateId:template,templateRevision:'1',anchorDay:'2026-12-30'});
  await stage(504,{type:'template.edit',id:template,baseRevision:'1',...templateFields,title:'Updated template',archived:false});
  assert.equal((await repos[0].find(id(503))).title,'Draft review');
  assert.equal((await repos[0].find(id(503))).durationMinutes,45);
  assert.deepEqual((await repos[0].find(id(503))).taskPeriod,{start:'2026-12-30',end:'2027-01-02'});
  assert.equal((await repos[0].find(id(503))).start,null);
  assert.equal((await direct(505,{type:'template.instantiate',id:id(599),templateId:template,templateRevision:'1'})).reason,'template-revision-conflict');
  const rich=id(14000),richTag=id(14001),richTask=id(14002),richChild=id(14003),richChild2=id(14004);
  await stage(14000,{type:'tag.create',id:richTag,name:'Rich tag'});
  await stage(14001,{type:'template.create',id:rich,...templateFields,title:'Plan {{项目}}',notes:'{{清单}} / {{日期}}',content:{tagIds:[richTag],checklist:['Prepare {{项目}}','Review {{日期}}']}});
  const richCommand={type:'template.instantiate',id:richTask,templateId:rich,templateRevision:'1',anchorDay:'2026-12-31',instance:{listId:id(1),title:'Plan {{项目}}',start:{kind:'date',date:'2026-12-30'},durationMinutes:90,priority:3,project:'Alpha {{日期}}'},checklistIds:[richChild,richChild2]};
  assert.equal((await direct(14002,{...richCommand,checklistIds:[richChild]})).reason,'template-checklist-mismatch');
  assert.equal((await direct(14003,{...richCommand,instance:{...richCommand.instance,project:''}})).reason,'template-variable-required');
  await stage(14004,richCommand);
  const richRow=await repos[0].find(richTask);
  assert.equal(richRow.title,'Plan Alpha {{日期}}');assert.deepEqual(richRow.tagIds,[richTag]);assert.deepEqual(richRow.taskPeriod,{start:'2026-12-31',end:'2027-01-03'});
  assert.equal((await repos[0].find(richChild)).text,'Prepare Alpha {{日期}}');assert.equal((await repos[0].find(richChild2)).text,'Review 2026-12-30');
  const captureSection=id(14100),captureTask=id(14101),captureReminder=id(14102);
  await stage(14100,{type:'section.create',id:captureSection,listId:id(1),name:'Default group'});
  await stage(14101,{type:'transaction.apply',id:captureTask,commands:[{type:'task.create',id:captureTask,listId:id(1),title:'Capture default group',notes:'',priority:3,initial:{durationMinutes:90,points:8,startDate:'2026-12-30',sectionId:captureSection}},{type:'reminder.create',id:captureReminder,taskId:captureTask,when:{kind:'instant',timestamp:'2026-12-30T12:00:00.000Z'}}]});
  assert.equal((await repos[0].find(captureTask)).sectionId,captureSection);assert.equal((await repos[0].find(captureReminder)).taskId,captureTask);
  console.log('V3_RICH_TEMPLATE_CAPTURE_OK');
  const copied=id(14110),copyCheck=id(14111);
  const copyCreate={type:'task.create',id:copied,listId:id(1),title:'Rich copy',notes:'Copy notes',priority:2,initial:{durationMinutes:60,points:5,startDate:null,start:{kind:'floating',dateTime:'2026-12-30T14:30'},tagIds:[richTag],sectionId:captureSection}};
  const copyCmd={type:'transaction.apply',id:copied,commands:[copyCreate,{type:'checklist.create',id:copyCheck,taskId:copied,text:'Reset check',sortKey:'1000000000000000'}]};
  await stage(14110,copyCmd);
  const copyRow=await repos[0].find(copied);assert.deepEqual(copyRow.start,copyCreate.initial.start);assert.deepEqual(copyRow.tagIds,[richTag]);assert.equal(copyRow.sectionId,captureSection);assert.equal((await repos[0].find(copyCheck)).done,false);
  assert.equal((await direct(14112,{...copyCreate,id:id(14112),initial:{...copyCreate.initial,tagIds:[id(14999)]}})).reason,'tag-not-found');
  const badCopy={...copyCreate,id:id(14113),initial:{...copyCreate.initial,startDate:'2026-12-30'}};
  assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify({protocolVersion:1,...ident(1),operationId:op(14113),predecessor:null,command:badCopy}))+'::jsonb)',true),/invalid initial start/);
  console.log('V3_RICH_CREATE_ATOMIC_OK');
  // Use the actual UI command planner and verify strict revision and field
  // preservation on the authoritative store, not just the optimistic view.
  const {bulkPropertyPlan}=await import('../../src/features/tasks/v3/task-intents.ts');
  const bulkList=id(15100),bulkSection=id(15101),bulkA=id(15102),bulkB=id(15103);
  await stage(15100,{type:'list.create',id:bulkList,name:'Bulk property fixture'});
  await stage(15101,{type:'section.create',id:bulkSection,listId:bulkList,name:'Bulk destination'});
  await stage(15102,{type:'task.create',id:bulkA,listId:id(1),title:'Bulk A',notes:'Keep A',priority:1});
  await stage(15103,{type:'task.create',id:bulkB,listId:id(1),title:'Bulk B',notes:'Keep B',priority:3,initial:{durationMinutes:30,points:9,startDate:null,start:{kind:'floating',dateTime:'2026-12-30T10:00'},tagIds:[richTag]}});
  const block={minutes:45,segments:[],locked:true};
  await stage(15104,{type:'task.plan',id:bulkB,baseRevision:'1',plan:block});
  const currentBulk=()=>Promise.all([bulkA,bulkB].map(id=>repos[0].find(id)));
  const bulkLists=await Promise.all([id(1),bulkList].map(id=>repos[0].find(id))),bulkSections=[await repos[0].find(bulkSection)];
  const originalBulk=await currentBulk(),durationPlan=bulkPropertyPlan(originalBulk,{duration:90},bulkLists,bulkSections);
  await stage(15105,durationPlan.command);
  const updatedBulk=await currentBulk();assert.ok(updatedBulk.every(r=>r.durationMinutes===90));assert.deepEqual(updatedBulk[1].plan,block);assert.deepEqual(updatedBulk[1].start,originalBulk[1].start);
  // Stale strict batch has no partial commit even with a valid first member.
  const stale={...durationPlan.command,commands:[{...durationPlan.command.commands[0],baseRevision:updatedBulk[0].revision,patch:{durationMinutes:100}},{...durationPlan.command.commands[1],patch:{durationMinutes:100}}]};
  const staleReceipt=await direct(15106,stale);assert.equal(staleReceipt.status,'conflict');
  await engines[0].sync();assert.deepEqual(await currentBulk(),updatedBulk);
  await stage(15107,bulkPropertyPlan(updatedBulk,{deadline:'2027-01-15'},bulkLists,bulkSections).command);
  await stage(15108,bulkPropertyPlan(await currentBulk(),{listId:bulkList,sectionId:bulkSection},bulkLists,bulkSections).command);
  const movedBulk=await currentBulk();assert.ok(movedBulk.every(r=>r.listId===bulkList&&r.sectionId===bulkSection&&r.deadline.date==='2027-01-15'));
  assert.deepEqual(movedBulk[1].plan,block);assert.deepEqual(movedBulk[1].tagIds,[richTag]);assert.equal(movedBulk[1].points,9);assert.equal(movedBulk[1].notes,'Keep B');
  for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(bulkB),movedBulk[1])}
  console.log('V3_BULK_PROPERTY_FIVE_DEVICE_OK');
  const {sectionDropCommand}=await import('../../src/features/tasks/v3/row-presentation.ts');
  const secondSection=id(15200);
  await stage(15200,{type:'section.create',id:secondSection,listId:bulkList,name:'Empty destination'});
  const groupList=await repos[0].find(bulkList),groupSections=[...bulkSections,await repos[0].find(secondSection)];
  const groupRows=await currentBulk();
  await stage(15201,sectionDropCommand(groupList,groupRows,groupSections,true,bulkA,'section-drop:'+secondSection));
  const separated=await currentBulk();assert.equal(separated[0].sectionId,secondSection);
  const groupCommand=sectionDropCommand(groupList,separated,groupSections,true,bulkA,bulkB);
  assert.equal(groupCommand.type,'transaction.apply');
  await stage(15202,groupCommand);
  const regrouped=await currentBulk();assert.ok(regrouped.every(r=>r.sectionId===bulkSection));assert.ok(regrouped[0].sortKey<regrouped[1].sortKey);assert.deepEqual(regrouped[1].plan,block);
  for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(bulkA),regrouped[0]);assert.deepEqual(await repos[i].find(bulkB),regrouped[1])}
  console.log('V3_SECTION_DRAG_FIVE_DEVICE_OK');
  {
  const {LIST_SYMBOLS,LIST_EMOJIS}=await import('../../src/core/list-appearance.ts');
  const {validListAppearance}=await import('../../src/core/v3/contracts.ts');
  for(const icon of ['',...LIST_SYMBOLS.map(x=>'icon:'+x),...LIST_EMOJIS.map(x=>'emoji:'+x),'icon:nope','emoji:😀😀']){
   const value={color:'#4d9a79',icon};
   assert.equal(sql("SELECT todo_v3.valid_list_appearance("+q(JSON.stringify(value))+"::jsonb)")==='t',validListAppearance(value));
  }
  const styleList=id(15300),appearance={color:'#4d9a79',icon:'icon:leaf'};
  await stage(15300,{type:'list.create',id:styleList,name:'Styled list fixture',appearance});
  const style=await repos[0].find(styleList);assert.deepEqual({color:style.color,icon:style.icon},appearance);
  const modify={type:'list.appearance',id:styleList,baseRevision:'1',appearance:{color:'#6784da',icon:'emoji:📚'}};
  await stage(15301,modify);
  const styled=await repos[0].find(styleList);assert.equal(styled.icon,'emoji:📚');assert.equal(styled.color,'#6784da');assert.equal(styled.revision,'2');
  assert.equal((await direct(15302,modify)).status,'conflict');
  for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(styleList),styled)}
  await stage(15303,{type:'list.appearance',id:styleList,baseRevision:'2',appearance:null});
  const reset=await repos[0].find(styleList);assert.equal(Object.hasOwn(reset,'color'),false);assert.equal(Object.hasOwn(reset,'icon'),false);assert.equal(reset.name,style.name);
  for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(styleList),reset)}
  console.log('V3_LIST_APPEARANCE_FIVE_DEVICE_OK');
  {
   const folder=id(15401),tag=id(15402),color='#4d9a79';
   await stage(15401,{type:'folder.create',id:folder,name:'Color folder',color});
   await stage(15402,{type:'tag.create',id:tag,name:'Color tag',color});
   await stage(15403,{type:'catalog.color',id:folder,baseRevision:'1',color:'#6784da'});
   await stage(15404,{type:'catalog.color',id:tag,baseRevision:'1',color:null});
   const f=await repos[0].find(folder),t=await repos[0].find(tag);assert.equal(f.color,'#6784da');assert.equal(f.revision,'2');assert.equal(Object.hasOwn(t,'color'),false);assert.equal(t.revision,'2');
   assert.equal((await direct(15405,{type:'catalog.color',id:folder,baseRevision:'1',color:null})).status,'conflict');
   for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(folder),f);assert.deepEqual(await repos[i].find(tag),t)}
   console.log('V3_CATALOG_COLOR_FIVE_DEVICE_OK');
   const empty=id(15501),occupied=id(15502),member=id(15503);
   await stage(15501,{type:'section.create',id:empty,listId:id(1),name:'Retire empty'});
   await stage(15502,{type:'section.create',id:occupied,listId:id(1),name:'Occupied'});
   await stage(15503,{type:'task.create',id:member,listId:id(1),title:'Section reference',notes:'Preserve',priority:0,initial:{durationMinutes:30,points:0,startDate:null,sectionId:occupied}});
   const remove={type:'section.delete',id:empty,baseRevision:'1'};
   assert.equal((await direct(15504,{...remove,id:occupied})).reason,'section-not-empty');
   await stage(15505,{type:'task.delete',id:member,baseRevision:'1'});
   assert.equal((await direct(15506,{...remove,id:occupied})).reason,'section-not-empty');
   await stage(15507,remove);
   const tomb=await repos[0].find(empty);assert.equal(tomb.kind,'section-tombstone');assert.equal(tomb.revision,'2');
   for(let i=1;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(empty),tomb)}
   assert.equal((await direct(15508,{type:'section.create',id:empty,listId:id(1),name:'Reuse'})).reason,'identity-reserved');
   assert.equal((await direct(15509,{type:'task.create',id:id(15509),listId:id(1),title:'Invalid',notes:'',priority:0,initial:{durationMinutes:30,points:0,startDate:null,sectionId:empty}})).reason,'section-not-found');
   const image=await transports[0].bootstrap();assert.deepEqual(image.rows.filter(r=>r.id===empty),[tomb]);assert.equal(image.rows.find(r=>r.id===member).sectionId,occupied);
   console.log('V3_EMPTY_SECTION_RETIREMENT_FIVE_DEVICE_OK');
   const migration=id(15600),m1=id(15601),m2=id(15602),m3=id(15603),m4=id(15604);
   await stage(15600,{type:'section.create',id:migration,listId:id(1),name:'Migrate group'});
   const create=(target)=>({type:'task.create',id:target,listId:id(1),title:'Migration member',notes:'Preserve',priority:2,initial:{durationMinutes:30,points:5,startDate:null,sectionId:migration}});
   await stage(15601,{...create(m1)});
   await stage(15602,{...create(m2),initial:{...create(m2).initial,points:0}});
   await stage(15603,{...create(m3)});
   await stage(15605,{type:'task.complete',id:m2,baseRevision:'1'});
   await stage(15606,{type:'task.delete',id:m3,baseRevision:'1'});
   const preview=await repos[0].sectionMigration(migration,await repos[0].catalogVersion());
   assert.deepEqual(preview.counts,{pending:1,completed:1,deleted:1});
   await stage(15604,{...create(m4)});
   assert.equal((await direct(15607,preview.command)).reason,'section-membership-conflict');
   const before=await Promise.all([m1,m2,m3,m4].map(i=>repos[0].find(i)));
   const refreshed=await repos[0].sectionMigration(migration,await repos[0].catalogVersion());
   await stage(15608,refreshed.command);
   const retired=await repos[0].find(migration);assert.equal(retired.kind,'section-tombstone');
   for(let i=0;i<5;i++){await engines[i].sync();assert.deepEqual(await repos[i].find(migration),retired);
    for(const row of before){const actual=await repos[i].find(row.id);assert.deepEqual({...actual,updatedAt:row.updatedAt},{...row,sectionId:null,revision:String(BigInt(row.revision)+1n)});}
   }
   console.log('V3_SECTION_MIGRATION_FIVE_DEVICE_OK');


  }

  }




  // Stable option identities and order, including supplementary Unicode.
  await stage(506,{type:'field.create',id:field,listId:id(1),name:'Category',fieldType:'multi',options:['😀','中','A']});
  for(let i=1;i<5;i++)await engines[i].sync();
  const createValue=(n,value)=>({type:'field-value.create',id:id(n),taskId:id(503),fieldId:field,fieldRevision:'1',value});
  await repos[0].execute(op(507),createValue(506,['A','😀']),iso);
  await repos[1].execute(op(508),createValue(507,['中']),iso);
  await engines[0].sync();await engines[1].sync();
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'field-value-exists');
  assert.deepEqual((await repos[1].listChildren(id(503),'field-value'))[0].value,['😀','A']);
  await repos[1].discardRejected();
  assert.equal((await direct(509,{type:'field.edit',id:field,baseRevision:'1',name:'Changed',options:['A'],archived:false})).reason,'field-options-immutable');
  await stage(510,{type:'field.edit',id:field,baseRevision:'1',name:'Category',options:['😀','中','A','B'],archived:false});
  assert.equal((await direct(511,{type:'field-value.edit',id:fv,baseRevision:'1',fieldRevision:'1',value:['A']})).reason,'field-revision-conflict');
  assert.equal((await direct(512,{type:'field-value.edit',id:fv,baseRevision:'1',fieldRevision:'2',value:['Unknown']})).reason,'invalid-field-value');
  await stage(513,{type:'field-value.edit',id:fv,baseRevision:'1',fieldRevision:'2',value:null});
  await stage(514,{type:'field-value.edit',id:fv,baseRevision:'2',fieldRevision:'2',value:['B']});
  await stage(515,organize(id(503),'1',{listId:id(210),sectionId:null,parentId:null,tagIds:[],dependsOn:[]}));
  assert.equal((await direct(516,{type:'field-value.edit',id:fv,baseRevision:'3',fieldRevision:'2',value:null})).reason,'field-not-active');
  assert.deepEqual((await repos[0].listChildren(id(503),'field-value'))[0].value,['B']);
  const actualSha=(await import('node:crypto')).createHash('sha256').update('hello').digest('hex');
  await stage(517,{type:'attachment.create',id:attachment,taskId:id(503),name:'note.txt',size:5,sha256:actualSha});
  assert.equal((await repos[0].listChildren(id(503),'attachment'))[0].sha256,actualSha);
  await stage(518,{type:'attachment.archive',id:attachment,baseRevision:'1',archived:true});
  await stage(519,{type:'attachment.archive',id:attachment,baseRevision:'2',archived:false});
  assert.throws(()=>direct(520,{type:'attachment.create',id:id(599),taskId:id(503),name:'../escape',size:5,sha256:actualSha}),/invalid attachment/);
  assert.throws(()=>sql('SET ROLE authenticated; SELECT * FROM todo_v3.attachment_manifests'),/forbidden|permission denied/);
  assert.throws(()=>sql('SET ROLE authenticated; SELECT * FROM todo_v3.field_values'),/forbidden|permission denied/);
  for(let i=1;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  // Real HTTP binary round-trip, exact bytes, no key injection, authorization
  // verified through the same private PostgreSQL schema.
  const manifest=await repos[0].find(attachment);
  const files=createV3AttachmentTransport(url,ident(1),async()=>'one');
  const remoteFiles=createV3AttachmentTransport(url,ident(2),async()=>'one');
  await assert.rejects(files.download(manifest),/404/);
  await assert.rejects(files.upload(manifest,new Blob(['wrong'])),/integrity/);
  const uploadUrl=new URL(url.href+'/epoch2-attachment-upload');
  for(const [k,v] of Object.entries({...ident(1),attachmentId:attachment}))uploadUrl.searchParams.set(k,v);
  const rawUpload=(url,body)=>fetch(url,{method:'POST',headers:{authorization:'Bearer one','content-type':'application/octet-stream'},body});
  assert.equal((await rawUpload(uploadUrl,'wrong')).status,400);
  assert.equal((await rawUpload(uploadUrl,'hello!')).status,400);
  const injected=new URL(uploadUrl);injected.searchParams.set('key','other/private');
  assert.equal((await rawUpload(injected,'hello')).status,400);
  assert.equal(objectFixture.size,0);
  await Promise.all([files.upload(manifest,new Blob(['hello'])),remoteFiles.upload(manifest,new Blob(['hello']))]);
  assert.equal(objectFixture.size,1);
  assert.equal(await (await remoteFiles.download(manifest)).text(),'hello');
  const readerFiles=createV3AttachmentTransport(url,ident(7),async()=>'reader');
  assert.equal(await (await readerFiles.download(manifest)).text(),'hello');
  await assert.rejects(readerFiles.upload(manifest,new Blob(['hello'])),/403/);
  await assert.rejects(createV3AttachmentTransport(url,ident(1),async()=>'two').download(manifest),/403/);
  const objectKey=w+'/'+attachment+'/'+actualSha,stored=objectFixture.get(objectKey);
  objectFixture.set(objectKey,new TextEncoder().encode('wrong').buffer);
  await assert.rejects(remoteFiles.download(manifest),/503/);objectFixture.set(objectKey,stored);
  afterObjectRead=()=>sql("UPDATE todo_v3.devices SET revoked=true WHERE workspace_id="+q(w)+" AND device_id="+q(dev(2)));
  try{await assert.rejects(remoteFiles.download(manifest),/403/)}finally{sql("UPDATE todo_v3.devices SET revoked=false WHERE workspace_id="+q(w)+" AND device_id="+q(dev(2)))}
  await stage(521,{type:'attachment.archive',id:attachment,baseRevision:'3',archived:true});
  await assert.rejects(remoteFiles.download(manifest),/403/);
  await stage(522,{type:'attachment.archive',id:attachment,baseRevision:'4',archived:false});
  await stage(523,{type:'task.delete',id:id(503),baseRevision:'2'});
  await assert.rejects(remoteFiles.download(manifest),/403/);
  await stage(524,{type:'task.restore',id:id(503),baseRevision:'3'});
  assert.equal(await (await remoteFiles.download(await repos[0].find(attachment))).text(),'hello');
  // Authority caps retained manifests in a separate fixture workspace.
  const quota=(n)=>fpush(n,{type:'attachment.create',id:id(n),taskId:id(400),name:'synthetic.bin',size:10485760,sha256:actualSha});
  for(let n=530;n<535;n++)assert.equal((await quota(n)).status,'accepted');
  assert.equal((await quota(535)).reason,'attachment-quota');
  for(let i=1;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  console.log('V3_EXTENSIONS_OK cursor='+final.cursor+' rows='+final.rows.length);
  console.log('V3_ATTACHMENT_HTTP_OK');
  {
  // Governance: use dedicated list so existing lifecycle revisions remain valid.
  const orderedList=id(600),a=id(601),b=id(602),c=id(603);
  await stage(600,{type:'list.create',id:orderedList,name:'Ordered'});
  for(const [n,t] of [[601,a],[602,b],[603,c]])await stage(n,{type:'task.create',id:t,listId:orderedList,title:'Rank '+n,notes:'',priority:0});
  for(let i=1;i<5;i++)await engines[i].sync();
  const reorder={type:'list.reorder',id:orderedList,baseRevision:'1',members:[{id:c,baseRevision:'1'},{id:a,baseRevision:'1'},{id:b,baseRevision:'1'}]};
  const request=await repos[0].execute(op(604),reorder,iso);
  const stale=await repos[1].execute(op(605),{...reorder,members:[...reorder.members].reverse()},iso);
  const beforeOrder=(await repos[0].status()).cursor;
  const expectedRanks=(await repos[0].listActiveTasks(orderedList)).map(r=>[r.id,r.sortKey,r.revision]);
  await engines[0].sync();await engines[1].sync();
  assert.deepEqual((await repos[0].listActiveTasks(orderedList)).map(r=>[r.id,r.sortKey,r.revision]),expectedRanks);
  assert.equal((await repos[1].status()).pending[0].receipt.reason,'revision-conflict');
  await repos[1].discardRejected();
  const frame=await transports[0].pull(beforeOrder,1);
  assert.equal(frame.commits[0].changes.length,3);
  assert.deepEqual((await transports[0].push(request)).status,'accepted');
  assert.equal((await transports[1].push(stale)).status,'conflict');
  await stage(606,{type:'task.delete',id:b,baseRevision:'2'});
  const active=(await repos[0].listActiveTasks(orderedList));
  assert.deepEqual(active.map(r=>r.id),[c,a]);assert.ok((await repos[0].listTrash()).some(r=>r.id===b));
  await stage(607,{type:'list.reorder',id:orderedList,baseRevision:'1',members:active.map(r=>({id:r.id,baseRevision:r.revision}))});
  const settled=(await repos[0].listActiveTasks(orderedList));
  const noop={type:'list.reorder',id:orderedList,baseRevision:'1',members:settled.map(r=>({id:r.id,baseRevision:r.revision}))};
  const head=(await repos[0].status()).cursor;
  await stage(608,noop);assert.equal((await repos[0].status()).cursor,head);
  assert.equal((await direct(609,{...noop,members:noop.members.slice(0,1)})).reason,'list-membership-conflict');
  // Participant locks must also clear for no-op and for the unchanged list row.
  await stage(610,{type:'catalog.rename',id:orderedList,baseRevision:'1',name:'Ordered renamed'});
  assert.equal((await repos[0].history(500)).find(h=>h.operation.operationId===op(608)).outcome,'confirmed');
  assert.equal((await repos[1].history(500)).find(h=>h.operation.operationId===op(605)).outcome,'conflict');
  for(let i=1;i<5;i++)await engines[i].sync();
  // Compensation is authoritative and cannot be forged or silently rebased.
  const editBefore=await repos[0].find(a);
  await stage(611,{type:'task.edit',id:a,baseRevision:editBefore.revision,patch:{title:'undo me',priority:editBefore.priority}});
  const h=(await repos[0].history(500)).find(h=>h.operation.operationId===op(611));
  assert.deepEqual(h.beforeEdit,{title:editBefore.title});
  const undo=await repos[0].prepareUndoEdit(h.sequence);
  assert.equal((await direct(612,{...undo,patch:{title:'forged'}})).reason,'undo-evidence-conflict');
  assert.equal((await transports[1].push({protocolVersion:1,...ident(2),operationId:op(613),predecessor:null,command:undo})).reason,'undo-evidence-conflict');
  const undoRequest=await stage(614,undo);
  assert.equal((await repos[0].find(a)).title,editBefore.title);
  assert.equal((await transports[0].push(undoRequest)).status,'accepted');
  assert.equal((await direct(615,undo)).reason,'revision-conflict');
  await assert.rejects(repos[0].prepareUndoEdit(h.sequence),/unchanged confirmed/);
  const now=await repos[0].find(a);
  await stage(616,{type:'task.edit',id:a,baseRevision:now.revision,patch:{notes:'edit after undo'}});
  const another=(await repos[0].history(500)).find(h=>h.operation.operationId===op(616)),laterUndo=await repos[0].prepareUndoEdit(another.sequence);
  const now2=await repos[0].find(a);
  await stage(617,{type:'task.edit',id:a,baseRevision:now2.revision,patch:{priority:1}});
  assert.equal((await direct(618,laterUndo)).reason,'revision-conflict');
  await assert.rejects(repos[0].prepareUndoEdit(another.sequence),/unchanged confirmed/);
  for(let i=1;i<5;i++)await engines[i].sync();
  console.log('V3_COMPENSATION_OK');
  console.log('V3_REORDER_HISTORY_OK');

  // A real multipage bootstrap must restart rather than combine two heads.
  const pageSpace='10000000-0000-4000-8000-000000000004',pageDevice=dev(83);
  const pageScope=await handshakeV3(url,{protocolVersion:1,workspaceId:pageSpace,deviceId:pageDevice,createWorkspace:true},async()=>'one');
  const pageIdentity={workspaceId:pageSpace,deviceId:pageDevice,generation:pageScope.generation};
  const pageTransport=createV3Transport(url,pageIdentity,async()=>'one');
  const pageList=(await pageTransport.bootstrap()).rows[0].id;
  const values=Array.from({length:103},(_,n)=>id(700+n));
  sql('INSERT INTO todo_v3.entity_ids(workspace_id,id,kind) VALUES '+values.map(x=>'('+[pageSpace,x,'task'].map(q).join(',')+')').join(','));
  sql('INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at) VALUES '+values.map(x=>'('+[pageSpace,x,pageList,'fixture','','0','pending',iso,iso].map(q).join(',')+')').join(','));
  let pages=0,restarts=0,changed=false;
  const paged=createV3Transport(url,pageIdentity,async()=>'one',async(input,init)=>{
   const r=await fetch(input,init);
   if(new URL(input).pathname.endsWith('/epoch2-bootstrap-page')){
    pages++;const body=await r.clone().json();if(body.status==='restart')restarts++;
    if(!changed&&body.status==='ok'&&body.next!==null){
     changed=true;
     const result=await pageTransport.push({protocolVersion:1,...pageIdentity,operationId:op(700),predecessor:null,command:{type:'task.edit',id:values[0],baseRevision:'1',patch:{title:'updated during pagination'}}});
     assert.equal(result.status,'accepted');
    }
   }
   return r;
  },undefined,{fixedSnapshot:false});
  const image=await paged.bootstrap();
  assert.equal(image.rows.length,104);assert.equal(image.cursor,'1');
  assert.equal(image.rows.find(r=>r.id===values[0]).title,'updated during pagination');
  assert.equal(restarts,1);assert.equal(pages,4);
  const pageStore=sqliteFixture();
  try{const pageRepo=createV3Repository(pageStore,pageIdentity);await pageRepo.bootstrap(image);assert.equal((await pageRepo.list()).length,104)}finally{pageStore.destroy()}
  console.log('V3_PAGED_BOOTSTRAP_OK pages='+pages+' restarts='+restarts+' rows='+image.rows.length);
  }
  // Actual React task UI, real HTTP/Postgres authority and persistent browser
  // records. Separate fixture workspaces; never touch the V2 application data.
  const uiBundle=await build({entryPoints:[fileURLToPath(new URL('./ui-entry.tsx',import.meta.url))],bundle:true,write:false,outdir:'ui-fixture',format:'iife',globalName:'TodoV3UI',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'}});
  const uiJs=uiBundle.outputFiles.find(f=>f.path.endsWith('.js')).text,uiCss=uiBundle.outputFiles.find(f=>f.path.endsWith('.css')).text;
  for(const [n,engine] of [[90,chromium],[91,webkit]]){
   const uiSpace='10000000-0000-4000-8000-'+String(n).padStart(12,'0');
   const register=async deviceId=>handshakeV3(url,{protocolVersion:1,workspaceId:uiSpace,deviceId,createWorkspace:true},async()=>'one');
   await register(dev(n));await register(dev(n+10));
   const uiScope=ident(n,uiSpace),remoteScope=ident(n+10,uiSpace);
   const remote=createV3Transport(url,remoteScope,async()=>'one');
   const browser=await engine.launch({headless:true});
   try{
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:800}});let offline=false;
    await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin!==url.origin||offline&&u.pathname.startsWith('/v3/sync/')?route.abort():route.continue()});
    const page=await context.newPage();page.setDefaultTimeout(10000);
    const init=async p=>{
     await p.goto(url.origin+'/');
     await p.evaluate(()=>{const node=document.createElement('div');node.id='root';document.body.append(node)});
     await p.addStyleTag({content:uiCss});await p.addScriptTag({content:uiJs});
    };
    const mount=p=>p.evaluate(async ({owner,scope})=>{window.ui=await TodoV3UI.mount(owner,scope,'one')},{owner:user(1),scope:uiScope});
    await init(page);await mount(page);
    await page.getByRole('button',{name:'Inbox',exact:true}).waitFor();
    // A second real tab shares the same account/device workspace.
    const second=await context.newPage();await init(second);
    await mount(second);await second.getByRole('button',{name:'Inbox',exact:true}).waitFor();await second.evaluate(()=>window.ui.close());await second.close();
    offline=true;
    await page.getByRole('button',{name:'新建分类',exact:true}).click();await page.getByRole('menuitem',{name:'新建清单',exact:true}).click();await page.getByLabel('新清单名称').fill('UI Project');await page.getByRole('button',{name:'创建清单',exact:true}).click();
    await page.getByRole('heading',{name:'UI Project',exact:true}).waitFor();
    await page.getByLabel('新任务名称').fill('Offline original');await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByLabel('任务标题').waitFor();
    // ui-entry explicitly selects manual mode: this scenario asserts one atomic save.
    await page.getByRole('button',{name:'自动保存：关',exact:true}).waitFor();
    await page.getByLabel('任务标题').fill('Offline edited');await page.getByLabel('备注',{exact:true}).fill('Persistent notes');
    await page.getByRole('combobox',{name:'优先级',exact:true}).click();await page.getByRole('option',{name:'中优先级',exact:true}).click();
    await page.getByRole('button',{name:'计划日期',exact:true}).click();const startPicker=page.getByRole('dialog',{name:'计划日期选择器',exact:true});await startPicker.getByText('手动输入日期',{exact:true}).click();await startPicker.getByLabel('计划日期直接输入').fill('2026-12-06');await startPicker.getByRole('button',{name:'应用',exact:true}).click();await startPicker.getByRole('button',{name:'确定',exact:true}).click();
    await revealDetailPlan(page);if(!await page.locator('.detail-advanced-plan').evaluate(el=>el.open))await page.locator('.detail-advanced-plan > summary').click();await page.getByRole('spinbutton',{name:'任务积分',exact:true}).fill('20');await page.getByRole('spinbutton',{name:'任务积分',exact:true}).press('Enter');
    await revealDetailSection(page,'organization');
    await page.getByRole('button',{name:'任务进度',exact:true}).click();
    await page.getByRole('button',{name:'手动 · 百分比',exact:true}).click();
    await page.getByLabel('手动任务进度',{exact:true}).fill('100');
    await page.getByLabel('手动任务进度',{exact:true}).press('Enter');
    await page.getByRole('button',{name:'完成设置',exact:true}).click();
    await page.getByRole('button',{name:'保存任务',exact:true}).click();
    await page.getByRole('button',{name:'Offline edited',exact:true}).waitFor();
    const atomicDraft=await page.evaluate(async()=>{const app=window.ui.app,l=(await app.listCatalog('list')).find(l=>l.name==='UI Project');return (await app.listActiveTasks(l.id))[0]});
    assert.equal(atomicDraft.revision,'2');assert.equal(atomicDraft.manualProgress,100);assert.equal(atomicDraft.status,'pending');assert.equal(atomicDraft.priority,2);assert.equal(atomicDraft.points,20);assert.equal(atomicDraft.start.date,'2026-12-06');
    await page.getByLabel('新检查项').fill('Review');await page.getByRole('button',{name:'添加',exact:true}).click();
    await page.getByRole('checkbox',{name:'检查项 Review',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="检查项 Review"]')?.checked===true);
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 5 项'));
    const localId=await page.evaluate(async()=>{const app=window.ui.app;const lists=await app.listCatalog('list');const l=lists.find(l=>l.name==='UI Project');return (await app.listActiveTasks(l.id))[0].id});
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'sync network failure'}).waitFor();
    await page.evaluate(()=>window.ui.close());await init(page);await mount(page);
    await page.getByRole('button',{name:'UI Project',exact:true}).click();await page.locator('.task-body').filter({hasText:'Offline edited'}).press('Enter');
    assert.equal(await page.getByLabel('备注',{exact:true}).inputValue(),'Persistent notes');
    // React can mount the detail before the entering panel is visible.
    // Require the persisted date and a visible matching value, not a transient
    // innerText measurement during WebKit's entrance animation.
    assert.equal(await page.evaluate(async id=>(await window.ui.app.find(id)).start.date,localId),'2026-12-06');
    const restoredDate=page.getByRole('button',{name:'计划日期',exact:true}).locator('span').filter({hasText:'2026-12-06'});
    await restoredDate.waitFor({state:'visible'});
    assert.match(await restoredDate.innerText(),/2026-12-06/);
    await revealDetailPlan(page);if(!await page.locator('.detail-advanced-plan').evaluate(el=>el.open))await page.locator('.detail-advanced-plan > summary').click();assert.equal(await page.getByRole('spinbutton',{name:'任务积分',exact:true}).inputValue(),'20');assert.ok(await page.getByRole('checkbox',{name:'检查项 Review',exact:true}).isChecked());
    offline=false;
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    let authority=(await remote.bootstrap()).rows.find(r=>r.id===localId);
    assert.equal(authority.manualProgress,100);assert.equal(authority.status,'pending');assert.equal(authority.title,'Offline edited');assert.equal(authority.notes,'Persistent notes');assert.equal(authority.points,20);
    // Keep unsaved editor content while applying a remote commit.
    await page.getByLabel('任务标题').fill('Unsaved draft');
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100),predecessor:null,command:{type:'task.edit',id:localId,baseRevision:authority.revision,patch:{title:'Remote title'}}})).status,'accepted');
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'任务已更新'}).waitFor();
    assert.equal(await page.getByLabel('任务标题').inputValue(),'Unsaved draft');
    assert.ok(await page.getByRole('button',{name:'保存任务',exact:true}).isDisabled());
    page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'关闭详情',exact:true}).click();assert.equal(await page.getByLabel('任务标题').inputValue(),'Unsaved draft');
    page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'载入新版本',exact:true}).click();
    assert.equal(await page.getByLabel('任务标题').inputValue(),'Remote title');
    // Competing confirmed remote edit versus queued same-field local edit.
    authority=(await remote.bootstrap()).rows.find(r=>r.id===localId);
    await page.getByLabel('任务标题').fill('Conflict draft');await page.getByRole('button',{name:'保存任务',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Conflict draft'}).waitFor();
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+1),predecessor:null,command:{type:'task.edit',id:localId,baseRevision:authority.revision,patch:{title:'Authority winner'}}})).status,'accepted');
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'同步冲突'}).waitFor();
    page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'保留冲突并恢复权威数据',exact:true}).click();
    await page.getByRole('region',{name:'冲突记录'}).waitFor();await page.keyboard.press('Escape');
    await page.locator('.task-body').filter({hasText:'Authority winner'}).waitFor();
    await page.waitForFunction(()=>document.querySelector('[aria-label="任务标题"]')?.value==='Authority winner');
    // Movement preserves task identity and points. Move out and back using
    // real UI commands before the lifecycle test.
    const lists=await page.evaluate(()=>window.ui.app.listCatalog('list'));
    const inbox=lists.find(l=>l.name==='Inbox'),project=lists.find(l=>l.name==='UI Project');
    await selectV3Option(page,page,'移动任务',inbox.id);
    await page.waitForFunction(id=>document.querySelector('[role=combobox][aria-label="移动任务"]')?.getAttribute('data-value')===id,inbox.id);
    await page.getByRole('button',{name:'Inbox',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Authority winner'}).waitFor();
    await selectV3Option(page,page,'移动任务',project.id);
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Authority winner'}).waitFor();
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.getByRole('button',{name:'完成 Authority winner',exact:true}).click();
    await page.getByRole('button',{name:'取消完成 Authority winner',exact:true}).waitFor();
    await page.getByRole('button',{name:'任务操作 Authority winner',exact:true}).click();
    await page.getByRole('menuitem',{name:'移入回收站',exact:true}).click();
    await revealSidebar(page,'历史记录');await page.getByRole('button',{name:'回收站',exact:true}).click();
    await page.getByRole('button',{name:'任务操作 Authority winner',exact:true}).click();
    await page.getByRole('menuitem',{name:'恢复任务',exact:true}).click();
    await page.getByRole('heading',{name:'回收站为空',exact:true}).waitFor();
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    authority=(await remote.bootstrap()).rows.find(r=>r.id===localId);assert.equal(authority.title,'Authority winner');assert.equal(authority.status,'completed');
    assert.equal(await page.evaluate(()=>window.ui.app.pointsBalance()),20);
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Authority winner'}).press('Enter');
    assert.equal(await page.getByLabel('备注',{exact:true}).isEditable(),false);
    await page.locator('aside.details').getByRole('button',{name:'取消完成任务',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="备注"]')?.readOnly===false);
    await page.getByLabel('备注',{exact:true}).fill('Temporary note');await page.getByRole('button',{name:'保存任务',exact:true}).click();
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    await revealSidebar(page,'历史记录');await page.getByRole('button',{name:'操作历史',exact:true}).click();
    // Pick the terminal confirmed edit with the intended sequence, not a
    // visually ordered earlier edit that can no longer be undone.
    await page.getByRole('region',{name:'操作历史'}).getByRole('button',{name:'撤销编辑',exact:true}).last().click();await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="备注"]')?.value==='Persistent notes');
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===localId).notes,'Persistent notes');
    await page.locator('aside.details').getByRole('button',{name:'完成任务',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('textarea[aria-label="备注"]')?.readOnly===true);
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===localId).status,'completed');
    assert.equal(await page.evaluate(()=>window.ui.app.pointsBalance()),20);

    // Search views and bounded organization, then atomic batch from actual UI.
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await revealSidebar(page,'更多筛选');await page.getByRole('button',{name:'已完成',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Authority winner'}).waitFor();
    await revealFilter(page);await page.getByLabel('搜索任务',{exact:true}).fill('Persistent notes');
    await page.getByRole('button',{name:'搜索',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Authority winner'}).waitFor();
    await selectV3Option(page,page,'优先级筛选','3');
    await page.getByRole('button',{name:'搜索',exact:true}).click();
    await page.getByRole('heading',{name:'本页暂无匹配任务',exact:true}).waitFor();
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.getByLabel('新任务名称').fill('Batch alpha');
    await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByLabel('任务标题').waitFor();
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.getByLabel('新任务名称').fill('Batch beta');
    await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByLabel('任务标题').waitFor();
    await revealDetailSection(page,'relations');
    await openDetailAction(page,'组织关系');
    await page.getByLabel('新标签名称').fill('Important');
    await page.getByRole('button',{name:'创建标签',exact:true}).click();
    await page.getByLabel('标签 Important').click();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="标签 Important"]')?.checked);
    await revealDetailSection(page,'organization');
    await page.locator('[data-detail-section=organization]').getByRole('button',{name:'新建分组',exact:true}).click();
    const groupDialog=page.getByRole('dialog',{name:'新建分组',exact:true});
    await groupDialog.getByLabel('新分组名称').fill('Phase 1');
    await groupDialog.getByRole('button',{name:'创建分组',exact:true}).click();
    await groupDialog.waitFor({state:'hidden'});
    await selectV3Option(page,page,'任务分组',{label:'Phase 1'});
    await page.getByRole('combobox',{name:'任务分组',exact:true}).filter({hasText:'Phase 1'}).waitFor();
    await waitForState(page,async()=>{const app=window.ui.app,lists=await app.listCatalog('list'),list=lists.find(l=>l.name==='UI Project');if(!list)return false;const row=(await app.listActiveTasks(list.id)).find(r=>r.title==='Batch beta');return !!row?.sectionId&&(await app.find(row.sectionId))?.name==='Phase 1'});
    await page.getByLabel('搜索关联任务').fill('Batch alpha');
    await page.getByRole('button',{name:'查找关联任务',exact:true}).click();
    await page.getByRole('button',{name:'Batch alpha · 待办',exact:true}).click();
    await page.getByRole('button',{name:'移除父任务',exact:true}).waitFor();
    await selectV3Option(page,page,'关系类型','dependency');
    await page.getByRole('button',{name:'查找关联任务',exact:true}).click();
    await page.getByRole('button',{name:'Batch alpha · 待办',exact:true}).click();
    await page.getByRole('button',{name:'移除前置任务',exact:true}).waitFor();
    await page.getByRole('button',{name:'查看标签 Important 的待办',exact:true}).click();
    await page.getByText('已按标签筛选',{exact:true}).waitFor();
    await page.locator('.task-body').filter({hasText:'Batch beta'}).waitFor();
    assert.equal(await page.locator('.task-body').filter({hasText:'Batch alpha'}).count(),0);
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    let rows=(await remote.bootstrap()).rows;
    const alpha=rows.find(r=>r.kind==='task'&&r.title==='Batch alpha'),beta=rows.find(r=>r.kind==='task'&&r.title==='Batch beta');
    assert.equal(beta.parentId,alpha.id);assert.deepEqual(beta.dependsOn,[alpha.id]);assert.equal(rows.find(r=>r.id===beta.sectionId).name,'Phase 1');assert.equal(rows.find(r=>r.id===beta.tagIds[0]).name,'Important');
    // A task that depends on alpha cannot complete alone; a batch may
    // complete both together, using one authoritative transaction.
    await page.getByRole('button',{name:'完成 Batch beta',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'前置任务未完成'}).waitFor();
    await page.getByRole('button',{name:'清单管理',exact:true}).click();await page.getByRole('menuitem',{name:'清单排序',exact:true}).click();
    await page.getByRole('region',{name:'清单排序'}).waitFor();
    const reorderRegion=page.getByRole('region',{name:'清单排序'});
    const firstOrder=await reorderRegion.locator('.v3-history-row span').allTextContents();
    await reorderRegion.getByRole('button',{name:'下移 '+firstOrder[0],exact:true}).click();
    await page.getByRole('button',{name:'保存排序',exact:true}).click();
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    const order=await page.evaluate(async()=>{const lists=await window.ui.app.listCatalog('list');return (await window.ui.app.listActiveTasks(lists.find(l=>l.name==='UI Project').id)).map(r=>r.title)});
    assert.deepEqual(order,[firstOrder[1],firstOrder[0],...firstOrder.slice(2)]);
    if(!await page.getByRole('button',{name:'选择本页待办',exact:true}).isVisible()){
     await page.getByRole('button',{name:'清单管理',exact:true}).click();
     await page.getByRole('menuitem',{name:'选择任务',exact:true}).click();
    }
    await page.getByRole('button',{name:'选择本页待办',exact:true}).click();
    await page.getByRole('button',{name:'批量完成（2）',exact:true}).click();
    await page.getByRole('button',{name:'取消完成 Batch beta',exact:true}).waitFor();
    await page.getByRole('button',{name:'同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    rows=(await remote.bootstrap()).rows;assert.equal(rows.find(r=>r.id===alpha.id).status,'completed');assert.equal(rows.find(r=>r.id===beta.id).status,'completed');
    console.log('V3_REACT_VIEWS_ORGANIZATION_BATCH_OK '+engine.name());
    // Business panels are real React clients of the same durable V3 port.
    const syncUi=async()=>{
     await page.getByRole('button',{name:'同步',exact:true}).click();
     await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    };
    const selectModule=async name=>{if(name==='模板')await revealMore(page.locator('.sidebar'));else await revealSidebar(page,['月历','周历','每日规划','项目时间线','四象限','看板'].includes(name)?'规划视图':'业务模块');await page.locator('.sidebar').getByRole('button',{name:name==='模板'?'任务模板':name==='月历'?'日历':name,exact:true}).click();return page.getByRole('region',{name,exact:true})};
    const seriesPanel=await selectModule('重复规则');
    await seriesPanel.getByRole('button',{name:'新建重复规则',exact:true}).click();const seriesPanelCreate=page.getByRole('dialog',{name:'新建重复规则',exact:true});
    await seriesPanelCreate.getByLabel('业务名称').fill('Completion chain UI');
    await selectV3Option(page,seriesPanelCreate,'业务目标清单',{label:'UI Project'});
    await selectV3Option(page,seriesPanelCreate,'重复频率','completion');
    await seriesPanelCreate.getByLabel('重复间隔').fill('2');
    await seriesPanelCreate.getByLabel('业务开始日期').fill('2026-12-05');
    await seriesPanelCreate.getByLabel('业务结束日期').fill('2026-12-09');
    await seriesPanelCreate.getByRole('button',{name:'创建重复规则',exact:true}).click();
    await seriesPanel.getByRole('button',{name:'生成实例 Completion chain UI',exact:true}).click();
    await syncUi();
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Completion chain UI'}).press('Enter');
    await revealDetailPlan(page);
    await page.locator('[data-detail-section=plan]').getByRole('button',{name:'重复',exact:true}).click();
    const repeatEditor=page.getByRole('dialog',{name:'重复设置',exact:true});
    await repeatEditor.getByLabel('重复完成日期',{exact:true}).fill('2026-12-06');
    await repeatEditor.getByText('下个实例：2026-12-08',{exact:true}).waitFor();
    await repeatEditor.getByRole('button',{name:'完成并推进重复任务',exact:true}).click();
    await repeatEditor.waitFor({state:'hidden'});
    await syncUi();
    let authoritative=(await remote.bootstrap()).rows;
    const chain=authoritative.filter(r=>r.kind==='task'&&r.title==='Completion chain UI');
    assert.equal(chain.length,2);const finishedChain=chain.find(r=>r.status==='completed'),nextChain=chain.find(r=>r.status==='pending');
    assert.equal(finishedChain.occurrence.completedOn,'2026-12-06');assert.equal(nextChain.occurrence.day,'2026-12-08');assert.equal(nextChain.occurrence.previousId,finishedChain.id);
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();

    const habitPanel=await selectModule('习惯');
    await habitPanel.getByLabel('打卡日期').fill('2026-12-05');
    await habitPanel.getByRole('button',{name:'新建习惯',exact:true}).click();const habitCreate=page.getByRole('dialog',{name:'新建习惯',exact:true});await habitCreate.getByLabel('业务名称').fill('Drink water UI');
    await selectV3Option(page,habitCreate,'习惯模式','quantity');
    await habitCreate.getByLabel('业务数量').fill('8');await habitCreate.getByLabel('习惯单位').fill('cup');
    await habitCreate.getByRole('button',{name:'创建习惯',exact:true}).click();await habitPanel.locator('summary').filter({hasText:'更正当日总量'}).click();
    await habitPanel.getByLabel('数量 Drink water UI',{exact:true}).fill('3');
    await habitPanel.getByRole('button',{name:'保存数量 Drink water UI',exact:true}).click();
    await syncUi();
    await habitPanel.getByLabel('数量 Drink water UI',{exact:true}).fill('5');
    await habitPanel.getByRole('button',{name:'保存数量 Drink water UI',exact:true}).click();
    await syncUi();
    authoritative=(await remote.bootstrap()).rows;
    const habit=authoritative.find(r=>r.kind==='habit'&&r.name==='Drink water UI');
    assert.equal(authoritative.find(r=>r.kind==='checkin'&&r.habitId===habit.id&&r.day==='2026-12-05').amount,5);
    // Remote correction while editing quantity: retain unsubmitted value,
    // require explicit reload, never silently overwrite authority.
    const currentCheckin=authoritative.find(r=>r.kind==='checkin'&&r.habitId===habit.id);
    await habitPanel.getByLabel('数量 Drink water UI',{exact:true}).fill('6');
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+21),predecessor:null,command:{type:'habit.correct',id:currentCheckin.id,baseRevision:currentCheckin.revision,amount:4}})).status,'accepted');
    await syncUi();
    await habitPanel.getByRole('button',{name:'载入数量 Drink water UI',exact:true}).waitFor();
    assert.equal(await habitPanel.getByLabel('数量 Drink water UI',{exact:true}).inputValue(),'6');
    assert.ok(await habitPanel.getByRole('button',{name:'保存数量 Drink water UI',exact:true}).isDisabled());
    page.once('dialog',d=>d.accept());await habitPanel.getByRole('button',{name:'载入数量 Drink water UI',exact:true}).click();
    assert.equal(await habitPanel.getByLabel('数量 Drink water UI',{exact:true}).inputValue(),'4');
    await habitPanel.getByLabel('打卡日期').fill('2026-12-06');
    await page.waitForFunction(()=>document.querySelector('input[aria-label="数量 Drink water UI"]')?.value==='0');
    await habitPanel.getByRole('button',{name:'月度记录',exact:true}).click();
    const monthHabit=page.getByRole('dialog',{name:'Drink water UI · 月度记录',exact:true});
    await monthHabit.getByRole('button',{name:'2026-12-05 4 cup',exact:true}).waitFor();
    assert.equal(await monthHabit.getByRole('button',{name:'2026-12-05 4 cup',exact:true}).getAttribute('data-level'),'partial');
    await monthHabit.getByRole('button',{name:'2026-12-05 4 cup',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('input[aria-label="数量 Drink water UI"]')?.value==='4');
    await habitPanel.getByLabel('增加数量 Drink water UI',{exact:true}).fill('2');
    await habitPanel.getByRole('button',{name:'增加数量 Drink water UI',exact:true}).click();
    await syncUi();
    const added=(await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id);
    assert.equal(added.amount,6);assert.equal(added.targetAtRecord,8);assert.equal(added.targetRevision,'1');
    console.log('V3_HABIT_INCREMENT_UI_OK '+engine.name());
    await habitPanel.locator('summary').filter({hasText:'当日逐笔记录'}).click();
    await habitPanel.getByRole('button',{name:'修改单笔',exact:true}).first().click();
    const logDialog=page.getByRole('dialog',{name:'Drink water UI · 修改单笔记录',exact:true});
    await logDialog.getByLabel('单笔新数量',{exact:true}).fill('3');
    await logDialog.getByRole('button',{name:'保存单笔',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id).amount,7);
    page.once('dialog',d=>d.accept());await habitPanel.getByRole('button',{name:'删除单笔',exact:true}).first().click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id).amount,4);
    await habitPanel.getByLabel('增加数量 Drink water UI',{exact:true}).fill('2');
    await habitPanel.getByRole('button',{name:'增加数量 Drink water UI',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id).amount,6);
    console.log('V3_HABIT_JOURNAL_UI_OK '+engine.name());

    await habitPanel.getByRole('combobox',{name:'习惯状态筛选',exact:true}).click();
    await page.getByRole('option',{name:'全部习惯',exact:true}).click();
    await habitPanel.getByText('习惯设置与历史',{exact:true}).click();
    await habitPanel.getByRole('button',{name:'暂停习惯',exact:true}).click();
    await syncUi();
    await habitPanel.getByRole('button',{name:'恢复习惯',exact:true}).waitFor();
    assert.equal(await habitPanel.getByLabel('增加数量 Drink water UI',{exact:true}).isDisabled(),true);
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===habit.id).lifecycle.changes.at(-1).status,'paused');
    await habitPanel.getByRole('button',{name:'恢复习惯',exact:true}).click();
    await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===habit.id).lifecycle.changes.at(-1).status,'active');
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id).amount,6);
    console.log('V3_HABIT_LIFECYCLE_UI_OK '+engine.name());
    await habitPanel.getByRole('button',{name:'调整习惯目标',exact:true}).click();
    const targetDialog=page.getByRole('dialog',{name:'Drink water UI · 调整习惯目标',exact:true});
    await targetDialog.getByLabel('新习惯目标',{exact:true}).fill('12');
    await targetDialog.getByRole('button',{name:'保存新目标',exact:true}).click();await syncUi();
    const revisedHabit=(await remote.bootstrap()).rows.find(r=>r.id===habit.id);
    assert.equal(revisedHabit.target,8);assert.equal(revisedHabit.targetVersions.at(-1).target,12);
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===currentCheckin.id).targetAtRecord,8);
    console.log('V3_HABIT_TARGET_UI_OK '+engine.name());
    await habitPanel.getByRole('button',{name:'习惯周期',exact:true}).click();
    const rhythmDialog=page.getByRole('dialog',{name:'Drink water UI · 习惯周期',exact:true});
    await rhythmDialog.getByRole('button',{name:'习惯星期日',exact:true}).click();
    await rhythmDialog.getByRole('button',{name:'保存周期',exact:true}).click();await syncUi();
    assert.deepEqual((await remote.bootstrap()).rows.find(r=>r.id===habit.id).rhythm[0].days,[1,2,3,4,5,6]);
    await habitPanel.getByRole('button',{name:'每日规划设置',exact:true}).click();
    const planDialog=page.getByRole('dialog',{name:'Drink water UI · 每日规划设置',exact:true});
    await planDialog.getByRole('checkbox',{name:'加入每日规划',exact:true}).check();
    await planDialog.getByRole('button',{name:'保存规划设置',exact:true}).click();await syncUi();
    const planHabit=(await remote.bootstrap()).rows.find(r=>r.id===habit.id);
    assert.equal(planHabit.planning[0].enabled,true);
    await habitPanel.getByRole('button',{name:'习惯提醒',exact:true}).click();
    const reminderDialog=page.getByRole('dialog',{name:'Drink water UI · 习惯提醒',exact:true});
    await reminderDialog.getByLabel('习惯提醒时间',{exact:true}).fill('09:30');
    await reminderDialog.getByRole('button',{name:'保存提醒',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===habit.id).reminderTime,'09:30');
    await habitPanel.getByRole('button',{name:'查看周期统计',exact:true}).click();
    await habitPanel.getByText('个计划日 · 连续达标',{exact:false}).waitFor();
    await habitPanel.getByRole('button',{name:'习惯提醒',exact:true}).click();
    await reminderDialog.getByRole('button',{name:'清除提醒时间',exact:true}).click();
    await reminderDialog.getByRole('button',{name:'保存提醒',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===habit.id).reminderTime,undefined);
    console.log('V3_HABIT_REMINDER_STATS_UI_OK '+engine.name());
    const dailyHabitPanel=await selectModule('每日规划');
    await dailyHabitPanel.getByLabel('规划日期',{exact:true}).fill(planHabit.planning[0].from);
    const plannedHabit=page.getByRole('region',{name:'规划习惯',exact:true});
    await plannedHabit.getByText('Drink water UI',{exact:true}).waitFor();
    await plannedHabit.getByLabel('增加数量 Drink water UI',{exact:true}).fill('2');
    await plannedHabit.getByRole('button',{name:'增加数量 Drink water UI',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.kind==='checkin'&&r.habitId===habit.id&&r.day===planHabit.planning[0].from).amount,2);
    console.log('V3_HABIT_SCHEDULE_UI_OK '+engine.name());





    const rewardPanel=await selectModule('奖励');
    await rewardPanel.getByRole('button',{name:'新建奖励',exact:true}).click();const rewardPanelCreate=page.getByRole('dialog',{name:'新建奖励',exact:true});
    await rewardPanelCreate.getByLabel('业务名称').fill('Tea UI');
    await rewardPanelCreate.getByLabel('业务数量').fill('7');
    await rewardPanelCreate.getByRole('button',{name:'创建奖励',exact:true}).click();
    await rewardPanel.getByRole('button',{name:'兑换 Tea UI',exact:true}).click();
    await syncUi();
    assert.equal(await page.evaluate(()=>window.ui.app.pointsBalance()),13);
    const redemptionPanel=await selectModule('兑换记录');
    await redemptionPanel.getByRole('button',{name:'退回积分 Tea UI',exact:true}).click();
    await syncUi();assert.equal(await page.evaluate(()=>window.ui.app.pointsBalance()),20);

    const calendarPanel=await selectModule('日历事件');
    await calendarPanel.getByLabel('业务名称').fill('Calendar UI');
    await calendarPanel.getByLabel('业务开始日期').fill('2026-12-05');
    await calendarPanel.getByLabel('业务结束日期').fill('2026-12-06');
    await calendarPanel.getByRole('button',{name:'创建日历事件',exact:true}).click();
    await calendarPanel.getByRole('button',{name:'归档 Calendar UI',exact:true}).click();
    await syncUi();
    authoritative=(await remote.bootstrap()).rows;assert.equal(authoritative.find(r=>r.kind==='calendar'&&r.title==='Calendar UI').archived,true);

    const templatePanel=await selectModule('模板');
    await templatePanel.getByRole('button',{name:'新建模板',exact:true}).click();const newTemplate=page.getByRole('dialog',{name:'新建任务模板',exact:true});
    await newTemplate.getByLabel('业务名称').fill('Template UI');
    await selectV3Option(page,newTemplate,'业务目标清单',{label:'UI Project'});
    await newTemplate.getByLabel('模板任务标题').fill('Task from template UI');
    await newTemplate.getByLabel('模板时长').fill('45');
    await newTemplate.getByLabel('模板积分').fill('9');
    await newTemplate.getByLabel('执行周期天数',{exact:true}).fill('3');
    await newTemplate.getByRole('button',{name:'创建模板',exact:true}).click();
    await templatePanel.getByRole('button',{name:'编辑模板周期 Template UI',exact:true}).click();
    await templatePanel.getByLabel('编辑模板执行周期天数',{exact:true}).fill('4');
    await templatePanel.getByLabel('编辑模板备注',{exact:true}).fill('Edited template note');
    await templatePanel.getByRole('button',{name:'保存模板周期',exact:true}).click();
    await templatePanel.getByLabel('模板周期基准日 Template UI',{exact:true}).fill('2026-12-30');
    await templatePanel.getByRole('button',{name:'从模板创建 Template UI',exact:true}).click();
    await syncUi();
    const periodTemplateRows=(await remote.bootstrap()).rows;
    assert.equal(periodTemplateRows.find(r=>r.kind==='template'&&r.name==='Template UI').periodDays,4);
    assert.equal(periodTemplateRows.find(r=>r.kind==='task'&&r.title==='Task from template UI').notes,'Edited template note');
    await templatePanel.getByRole('button',{name:'编辑模板周期 Template UI',exact:true}).click();
    await templatePanel.getByRole('article').filter({hasText:'Template UI'}).getByLabel('模板检查项',{exact:true}).fill('Prepare {{项目}}\nReview {{日期}}');
    await templatePanel.getByRole('button',{name:'保存模板周期',exact:true}).click();
    await templatePanel.getByRole('button',{name:'配置实例 Template UI',exact:true}).click();
    const createTemplateDialog=page.getByRole('dialog',{name:'从模板创建任务',exact:true});
    await createTemplateDialog.getByLabel('模板任务标题',{exact:true}).fill('Configured {{项目}}');
    await createTemplateDialog.getByLabel('模板项目变量',{exact:true}).fill('Alpha');
    await createTemplateDialog.getByRole('button',{name:'今天',exact:true}).click();
    await createTemplateDialog.getByRole('button',{name:'创建任务',exact:true}).click();
    await createTemplateDialog.waitFor({state:'hidden'});await syncUi();
    const configuredRows=(await remote.bootstrap()).rows,configuredTask=configuredRows.find(r=>r.kind==='task'&&r.title==='Configured Alpha');
    assert.ok(configuredTask);assert.equal(configuredRows.filter(r=>r.kind==='checklist'&&r.taskId===configuredTask.id).length,2);
    console.log('V3_RICH_TEMPLATE_UI_OK '+engine.name());

    assert.deepEqual(periodTemplateRows.find(r=>r.kind==='task'&&r.title==='Task from template UI').taskPeriod,{start:'2026-12-30',end:'2027-01-02'});
    console.log('V3_TEMPLATE_PERIOD_UI_OK '+engine.name());
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Task from template UI'}).press('Enter');
    await revealDetailPlan(page);
    await page.locator('[data-detail-section=plan]').getByRole('button',{name:'提醒',exact:true}).click();
    const reminderEditor=page.getByRole('dialog',{name:'提醒设置',exact:true});
    await reminderEditor.getByRole('button',{name:'新提醒时间',exact:true}).click();
    const dateTime=page.getByRole('dialog',{name:'新提醒时间编辑',exact:true});
    await dateTime.getByRole('button',{name:'新提醒时间日期',exact:true}).click();
    const date=page.getByRole('dialog',{name:'新提醒时间日期选择器',exact:true});
    await date.getByLabel('新提醒时间日期直接输入',{exact:true}).fill('2026-12-06');
    await date.getByRole('button',{name:'应用',exact:true}).click();
    await date.waitFor({state:'hidden'});
    await dateTime.getByLabel('新提醒时间时间',{exact:true}).fill('10:30');
    await dateTime.getByRole('button',{name:'应用提醒',exact:true}).click();
    await dateTime.waitFor({state:'hidden'});
    await reminderEditor.getByRole('button',{name:'添加提醒',exact:true}).click();
    await reminderEditor.getByRole('button',{name:'停用提醒 2026-12-06 10:30',exact:true}).click();
    await reminderEditor.getByRole('button',{name:'启用提醒 2026-12-06 10:30',exact:true}).waitFor();
    await reminderEditor.getByRole('button',{name:'关闭',exact:true}).click();
    await reminderEditor.waitFor({state:'hidden'});
    await revealDetailSection(page,'resources');
    await openDetailAction(page,'高级任务属性');
    const ext=page.getByRole('region',{name:'高级任务属性',exact:true});
    await ext.getByLabel('新属性名称').fill('Estimate UI');
    await selectV3Option(page,ext,'新属性类型','number');
    await ext.getByRole('button',{name:'创建属性',exact:true}).click();
    await ext.getByLabel('属性 Estimate UI',{exact:true}).fill('3.5');
    await ext.getByRole('button',{name:'保存属性 Estimate UI',exact:true}).click();
    await syncUi();
    authoritative=(await remote.bootstrap()).rows;
    const fromTemplate=authoritative.find(r=>r.kind==='task'&&r.title==='Task from template UI');
    assert.equal(fromTemplate.durationMinutes,45);assert.equal(fromTemplate.points,9);
    assert.equal(authoritative.find(r=>r.kind==='reminder'&&r.taskId===fromTemplate.id).enabled,false);
    assert.equal(authoritative.find(r=>r.kind==='field-value'&&r.taskId===fromTemplate.id).value,3.5);
    const fieldValue=authoritative.find(r=>r.kind==='field-value'&&r.taskId===fromTemplate.id),fieldDef=authoritative.find(r=>r.id===fieldValue.fieldId);
    await ext.getByLabel('属性 Estimate UI',{exact:true}).fill('6.5');
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+22),predecessor:null,command:{type:'field-value.edit',id:fieldValue.id,baseRevision:fieldValue.revision,fieldRevision:fieldDef.revision,value:4.5}})).status,'accepted');
    await syncUi();
    await ext.getByRole('button',{name:'载入属性 Estimate UI',exact:true}).waitFor();
    assert.equal(await ext.getByLabel('属性 Estimate UI',{exact:true}).inputValue(),'6.5');
    assert.ok(await ext.getByRole('button',{name:'保存属性 Estimate UI',exact:true}).isDisabled());
    page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    assert.equal(await ext.getByLabel('属性 Estimate UI',{exact:true}).inputValue(),'6.5');
    page.once('dialog',d=>d.accept());await ext.getByRole('button',{name:'载入属性 Estimate UI',exact:true}).click();
    assert.equal(await ext.getByLabel('属性 Estimate UI',{exact:true}).inputValue(),'4.5');
    // Existing task-bound focus should use selected task, not last viewed list.
    const focusPanel=await selectModule('专注');
    await focusPanel.locator('.focus-card .shared-segment').getByText('番茄倒计时',{exact:true}).click();
    await focusPanel.getByLabel('专注目标分钟',{exact:true}).fill('15');
    await focusPanel.getByRole('button',{name:'开始任务专注',exact:true}).click();
    await focusPanel.getByRole('button',{name:'暂停专注',exact:true}).click();
    await focusPanel.getByRole('button',{name:'恢复专注',exact:true}).waitFor();
    await syncUi();
    const pausedTimer=(await remote.bootstrap()).rows.find(r=>r.kind==='focus'&&r.status==='running'&&r.taskId===fromTemplate.id);
    assert.equal(pausedTimer.targetMinutes,15);assert.ok(pausedTimer.clock.pausedAt);
    await focusPanel.getByRole('button',{name:'恢复专注',exact:true}).click();
    await focusPanel.getByRole('button',{name:'暂停专注',exact:true}).waitFor();
    console.log('V3_FOCUS_CLOCK_UI_OK '+engine.name());
    const priorAuthority=(await remote.bootstrap()).rows.find(r=>r.id===fromTemplate.id);
    const noteEdit=await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+98),predecessor:null,command:{type:'task.patch',id:priorAuthority.id,baseRevision:priorAuthority.revision,patch:{notes:'Remote observed note'}}});
    assert.equal(noteEdit.status,'accepted');await syncUi();
    const observed=await page.evaluate(async taskId=>{const view=await window.ui.app.taskDetail(taskId);return window.ui.app.taskActivityPage(taskId,view.viewVersion)},fromTemplate.id);
    assert.deepEqual(observed.observed[0].fields,['notes']);
    console.log('V3_OBSERVED_TASK_ACTIVITY_OK '+engine.name());


    await focusPanel.getByRole('button',{name:'取消专注',exact:true}).click();
    await syncUi();
    authoritative=(await remote.bootstrap()).rows;
    assert.equal(authoritative.find(r=>r.kind==='focus'&&r.taskId===fromTemplate.id).status,'cancelled');
    // Remote ownership cannot be bypassed by client clocks or UI state.
    const readingId=id(18500+n);
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(18500+n),predecessor:null,command:{type:'habit.create',id:readingId,name:'Reading minutes UI',mode:'quantity',target:20,unit:'分钟'}})).status,'accepted');

    const remoteFocus=await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+20),predecessor:null,command:{type:'focus.start',id:id(n*100+20),taskId:fromTemplate.id,startedAt:new Date(Date.now()-120000).toISOString()}});
    assert.equal(remoteFocus.status,'accepted');await syncUi();
    await focusPanel.getByRole('button',{name:'接管专注',exact:true}).waitFor();
    assert.equal(await focusPanel.getByRole('button',{name:'结束并保存专注',exact:true}).count(),0);
    page.once('dialog',d=>d.accept());await focusPanel.getByRole('button',{name:'接管专注',exact:true}).click();
    await syncUi();
    await focusPanel.getByRole('button',{name:'保存专注并计入习惯',exact:true}).click();
    const creditDialog=page.getByRole('dialog',{name:'专注计入习惯',exact:true});
    await creditDialog.getByRole('combobox',{name:'选择计时习惯',exact:true}).click();
    await page.getByRole('option',{name:'Reading minutes UI',exact:true}).click();
    await creditDialog.getByRole('button',{name:'确认保存并打卡',exact:true}).click();await syncUi();
    authoritative=(await remote.bootstrap()).rows;
    const linked=authoritative.find(r=>r.id===id(n*100+20));assert.equal(linked.status,'finished');assert.equal(linked.habitCredit.habitId,readingId);
    const credited=authoritative.find(r=>r.id===linked.habitCredit.checkinId);assert.equal(credited.amount,linked.habitCredit.minutes);assert.ok(credited.amount>=2);assert.equal(credited.targetAtRecord,20);
    console.log('V3_FOCUS_HABIT_UI_OK '+engine.name());
    await focusPanel.getByRole('button',{name:'绑定习惯后开始',exact:true}).click();
    const bindDialog=page.getByRole('dialog',{name:'绑定习惯并开始专注',exact:true});
    await bindDialog.getByRole('combobox',{name:'选择绑定习惯',exact:true}).click();
    await page.getByRole('option',{name:'Reading minutes UI',exact:true}).click();
    await bindDialog.getByRole('button',{name:'确认绑定并开始',exact:true}).click();await syncUi();
    const boundTimer=(await remote.bootstrap()).rows.find(r=>r.kind==='focus'&&r.status==='running');
    assert.equal(boundTimer.habitBinding.habitId,readingId);assert.equal(boundTimer.habitCredit,undefined);
    await focusPanel.getByText('已绑定习惯',{exact:false}).waitFor();
    await focusPanel.getByRole('button',{name:'取消专注',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===boundTimer.id).status,'cancelled');
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===credited.id).amount,credited.amount);
    const boundRemoteId=id(19150+n);
    const boundRemote={type:'focus.start',id:boundRemoteId,taskId:null,startedAt:linked.startedAt,habitBinding:{habitId:readingId,day:linked.habitCredit.day},habitRevision:'1'};
    assert.equal((await remote.push({protocolVersion:1,...remoteScope,operationId:op(19150+n),predecessor:null,command:boundRemote})).status,'accepted');
    await syncUi();await focusPanel.getByRole('button',{name:'接管专注',exact:true}).waitFor();
    page.once('dialog',d=>d.accept());await focusPanel.getByRole('button',{name:'接管专注',exact:true}).click();await syncUi();
    await focusPanel.getByRole('button',{name:'结束并计入绑定习惯',exact:true}).click();
    await creditDialog.getByRole('button',{name:'确认保存并打卡',exact:true}).waitFor();
    assert.equal(await creditDialog.getByRole('combobox',{name:'选择计时习惯',exact:true}).isDisabled(),true);
    await creditDialog.getByRole('button',{name:'确认保存并打卡',exact:true}).click();await syncUi();
    const finalBound=(await remote.bootstrap()).rows;
    const savedBound=finalBound.find(r=>r.id===boundRemoteId);
    assert.equal(savedBound.habitCredit.habitId,readingId);assert.equal(savedBound.habitCredit.day,linked.habitCredit.day);
    assert.equal(finalBound.find(r=>r.id===credited.id).amount,credited.amount+savedBound.habitCredit.minutes);
    console.log('V3_FOCUS_HABIT_BINDING_UI_OK '+engine.name());

    await focusPanel.locator('.focus-history-day .focus-record').first().waitFor();
    assert.ok(await focusPanel.locator('.timer-ring').count());

    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    const stats=await selectModule('统计');
    await stats.getByRole('heading',{name:'任务概览',exact:true}).waitFor();
    await stats.locator('.v3-forecast-disclosure summary').click();await stats.getByRole('heading',{name:'效率趋势与时长参考',exact:true}).waitFor();
    await stats.getByText('当前数据层没有完整的历史属性前后值',{exact:false}).waitFor();
    await stats.getByRole('group',{name:'统计视图',exact:true}).getByRole('button',{name:'任务积分',exact:true}).click();await stats.getByRole('region',{name:'积分统计',exact:true}).waitFor();
    const wallet=stats.getByRole('region',{name:'积分兑换',exact:true});
    assert.equal(await wallet.locator('.wallet-grid strong').textContent(),String(await page.evaluate(()=>window.ui.app.pointsBalance())));
    await stats.getByRole('group',{name:'统计视图',exact:true}).getByRole('button',{name:'活动分析',exact:true}).click();await stats.getByRole('group',{name:'热力图指标',exact:true}).getByRole('button',{name:'专注时间',exact:true}).click();
    await stats.getByRole('region',{name:'最近52周专注热力图，可横向滚动',exact:true}).waitFor();
    assert.equal((await page.evaluate(()=>window.ui.app.syncState())).pendingCount,0);
    console.log('V3_REACT_ORIGINAL_LIFE_STATS_OK '+engine.name());
    console.log('V3_REACT_BUSINESS_MODULES_OK '+engine.name());
    // Maintenance retirement while another device holds a dirty editor:
    // the list must converge, but the memory draft must not be silently lost.
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.getByLabel('新任务名称').fill('Retire UI leaf');
    await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByLabel('任务标题').waitFor();await syncUi();
    const leaf=(await remote.bootstrap()).rows.find(r=>r.kind==='task'&&r.title==='Retire UI leaf');
    assert.ok(leaf);
    await page.getByLabel('任务标题').fill('Unsaved before retirement');
    const removed=await remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+23),predecessor:null,command:{type:'task.delete',id:leaf.id,baseRevision:leaf.revision}});
    assert.equal(removed.status,'accepted');
    const retired=JSON.parse(sql('SELECT todo_v3.purge_task('+[uiSpace,leaf.id].map(q).join(',')+','+removed.entityRevision+')'));
    assert.equal(retired.kind,'task-tombstone');
    await syncUi();
    await page.getByRole('alert').filter({hasText:'所选任务已不可用'}).waitFor();
    assert.equal(await page.getByLabel('任务标题').inputValue(),'Unsaved before retirement');
    assert.ok(await page.getByRole('button',{name:'保存任务',exact:true}).isDisabled());
    // Detail invalidation can render before the separately refreshed list.
    await page.locator('.task-body').filter({hasText:'Retire UI leaf'}).waitFor({state:'detached'});
    assert.equal(await page.locator('.task-body').filter({hasText:'Retire UI leaf'}).count(),0);
    page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    assert.equal(await page.getByLabel('任务标题').inputValue(),'Unsaved before retirement');
    page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.getByLabel('任务标题').waitFor({state:'detached'});
    console.log('V3_REACT_RETIREMENT_DRAFT_OK '+engine.name());
    offline=true;
    await page.getByRole('button',{name:'新建分类',exact:true}).click();await page.getByRole('menuitem',{name:'新建清单',exact:true}).click();await page.getByLabel('新清单名称').fill('Atomic UI project');
    await page.getByLabel('清单首个任务（可选）').fill('Atomic UI first');
    await page.getByRole('button',{name:'创建清单',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Atomic UI first'}).waitFor();
    assert.equal(await page.getByLabel('任务标题').inputValue(),'Atomic UI first');
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 1 项'));
    await page.evaluate(()=>window.ui.close());await init(page);await mount(page);
    await page.getByRole('button',{name:'Atomic UI project',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'Atomic UI first'}).waitFor();
    offline=false;await syncUi();
    const mixed=(await remote.bootstrap()).rows;
    const mixedProject=mixed.find(r=>r.kind==='list'&&r.name==='Atomic UI project');
    assert.equal(mixed.find(r=>r.kind==='task'&&r.title==='Atomic UI first').listId,mixedProject.id);
    console.log('V3_REACT_MIXED_TRANSACTION_OK '+engine.name());
    // Planning views read the same synchronized task, not separate copies.
    const planned=mixed.find(r=>r.kind==='task'&&r.title==='Atomic UI first');
    const sendPlan=(i,command)=>remote.push({protocolVersion:1,...remoteScope,operationId:op(n*100+50+i),predecessor:null,command});
    const civil=date=>({kind:'date',date});
    assert.equal((await sendPlan(0,{type:'task.schedule',id:planned.id,baseRevision:planned.revision,start:civil('2026-12-06'),deadline:civil('2026-12-08'),durationMinutes:30})).status,'accepted');
    await syncUi();
    const month=await selectModule('月历');
    await month.getByLabel('规划日期').fill('2026-12-06');
    await month.locator('[data-planning-event="task:'+planned.id+'"]').waitFor();
    await month.locator('[data-planning-event="deadline:'+planned.id+'"]').waitFor();
    await month.getByRole('button',{name:'新建事件',exact:true}).click();const createCalendarEvent=page.getByRole('dialog',{name:'新建全天事件',exact:true});await createCalendarEvent.getByLabel('规划事件标题').fill('Planning UI event');
    await createCalendarEvent.getByLabel('规划事件开始').fill('2026-12-06');
    await createCalendarEvent.getByLabel('规划事件结束').fill('2026-12-08');
    await createCalendarEvent.getByRole('button',{name:'创建规划事件',exact:true}).click();
    try{await month.locator('[data-planning-event^="event:"]').filter({hasText:'Planning UI event'}).first().waitFor()}catch(e){console.error('CALENDAR_EVENT_DIAGNOSTIC',await page.evaluate(async()=>({footer:document.querySelector('footer')?.textContent,alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent),shown:[...document.querySelectorAll('[data-planning-event]')].map(e=>[e.dataset.planningEvent,e.textContent]),facts:await window.ui.app.planningPage({mode:'month',day:'2026-12-06',timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,listId:null})})));throw e}
    await syncUi();
    const event=(await remote.bootstrap()).rows.find(r=>r.kind==='calendar'&&r.title==='Planning UI event');assert.ok(event);
    await month.locator('[data-planning-event="event:'+event.id+'"]').first().click();
    await page.getByRole('dialog',{name:'编辑日历事件',exact:true}).getByLabel('编辑事件标题').fill('Unsaved event draft');
    assert.equal((await sendPlan(1,{type:'calendar.edit',id:event.id,baseRevision:event.revision,title:'Remote event',start:event.start,end:event.end,archived:false})).status,'accepted');
    // Real background synchronization while the modal owns focus. The
    // backdrop intentionally makes the manual toolbar action inaccessible.
    await page.evaluate(()=>window.ui.app.sync());
    await page.getByRole('dialog',{name:'编辑日历事件',exact:true}).getByRole('alert').filter({hasText:'事件已变化'}).waitFor();
    assert.equal(await page.getByRole('dialog',{name:'编辑日历事件',exact:true}).getByLabel('编辑事件标题').inputValue(),'Unsaved event draft');
    assert.ok(await page.getByRole('dialog',{name:'编辑日历事件',exact:true}).getByRole('button',{name:'保存事件标题',exact:true}).isDisabled());
    await page.getByRole('dialog',{name:'编辑日历事件',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    const week=await selectModule('周历');
    await week.getByLabel('规划日期').fill('2026-12-06');
    await week.locator('[data-planning-event="event:'+event.id+'"]').filter({hasText:'Remote event'}).first().waitFor();
    const daily=await selectModule('每日规划');
    await daily.getByLabel('规划日期').fill('2026-12-07');
    await daily.getByRole('button',{name:'Atomic UI first · 计划区间',exact:true}).waitFor();
    const timeline=await selectModule('项目时间线');
    const timelineBar=timeline.locator('[data-timeline-bar="'+planned.id+'"]');
    await timeline.getByRole('textbox',{name:'时间线开始日期'}).fill('2026-12-06');
    await timelineBar.waitFor();
    assert.equal(await timelineBar.evaluate(el=>el.style.gridColumnEnd),'span 1');
    await timeline.getByRole('button',{name:'周',exact:true}).click();
    await timeline.locator('.timeline-scroll[data-scale=week]').waitFor();
    await timelineBar.waitFor();
    await timeline.getByRole('button',{name:'月',exact:true}).click();
    await timeline.locator('.timeline-scroll[data-scale=month]').waitFor();
    await timelineBar.waitFor();
    const board=await selectModule('看板');
    await selectV3Option(page,board,'规划清单',mixedProject.id);
    await board.getByRole('combobox',{name:'状态 Atomic UI first',exact:true}).waitFor();
    const matrix=await selectModule('四象限');
    await matrix.getByLabel('规划日期').fill('2026-12-08');
    await selectV3Option(page,matrix,'规划清单',mixedProject.id);
    await matrix.locator('[data-lane-key=urgent-low] [data-board-task="'+planned.id+'"]').waitFor();
    await revealSidebar(page,'智能清单');
    await page.locator('.sidebar').getByRole('button',{name:'管理智能清单',exact:true}).click();
    const smart=page.getByRole('region',{name:'智能清单',exact:true});
    await smart.getByRole('button',{name:'新建智能清单',exact:true}).click();const smartCreate=page.getByRole('dialog',{name:'新建智能清单',exact:true});
    await smartCreate.getByLabel('智能清单名称').fill('Atomic filter');
    await smartCreate.getByLabel('智能关键词').fill('Atomic UI first');
    await selectV3Option(page,smartCreate,'智能所属清单',mixedProject.id);
    await smartCreate.getByRole('button',{name:'保存智能清单',exact:true}).click();
    await smart.getByRole('button',{name:'Atomic filter',exact:true}).waitFor();
    await syncUi();
    const definition=(await remote.bootstrap()).rows.find(r=>r.kind==='smart-list'&&r.name==='Atomic filter');
    assert.ok(definition);assert.equal(definition.filter.listId,mixedProject.id);
    await smart.getByRole('button',{name:'Atomic filter',exact:true}).click();
    await page.getByRole('heading',{name:'Atomic filter',exact:true}).waitFor();
    await page.locator('.task-body').filter({hasText:'Atomic UI first'}).waitFor();
    const edit={type:'smart-list.edit',id:definition.id,baseRevision:definition.revision,name:definition.name,filter:{...definition.filter,text:'No match'},archived:false};
    const accepted=await sendPlan(2,edit);assert.equal(accepted.status,'accepted');
    assert.equal((await sendPlan(2,edit)).entityRevision,accepted.entityRevision);
    assert.equal((await sendPlan(3,{...edit,name:'Stale edit'})).status,'conflict');
    assert.equal((await sendPlan(4,{type:'smart-list.create',id:id(n*100+55),name:'Invalid',filter:{...definition.filter,tagId:id(999999)}})).reason,'tag-not-found');
    await syncUi();
    await page.locator('.task-body').filter({hasText:'Atomic UI first'}).waitFor({state:'detached'});
    assert.equal(await page.getByRole('heading',{name:'Atomic filter',exact:true}).count(),1);
    console.log('V3_REACT_PLANNING_SMART_LIST_OK '+engine.name());
    // Exercise the real advanced recurrence editor, then turn a manual
    // rule into an automatic one without rewriting existing instances.
    const recurrencePanel=await selectModule('重复规则');
    await recurrencePanel.getByRole('button',{name:'新建重复规则',exact:true}).click();const recurrencePanelCreate=page.getByRole('dialog',{name:'新建重复规则',exact:true});
    await recurrencePanelCreate.getByLabel('业务名称').fill('Advanced repeat UI');
    await selectV3Option(page,recurrencePanelCreate,'业务目标清单',{label:'UI Project'});
    await selectV3Option(page,recurrencePanelCreate,'重复频率','monthly-rule');
    await recurrencePanelCreate.getByLabel('业务开始日期').fill('2024-01-01');
    await selectV3Option(page,recurrencePanelCreate,'月度规则','weekday');
    await recurrencePanelCreate.getByLabel('月度序号').fill('5');
    await selectV3Option(page,recurrencePanelCreate,'月度星期','1');
    await recurrencePanelCreate.getByLabel('执行周期天数',{exact:true}).fill('3');
    await recurrencePanelCreate.getByRole('button',{name:'创建重复规则',exact:true}).click();
    await recurrencePanel.getByLabel('实例日期 Advanced repeat UI').fill('2024-02-26');
    assert.ok(await recurrencePanel.getByRole('button',{name:'生成实例 Advanced repeat UI',exact:true}).isDisabled());
    await recurrencePanel.getByLabel('实例日期 Advanced repeat UI').fill('2024-01-29');
    await recurrencePanel.getByRole('button',{name:'生成实例 Advanced repeat UI',exact:true}).click();await syncUi();
    let recurrenceRows=(await remote.bootstrap()).rows;
    const rule=recurrenceRows.find(r=>r.kind==='series'&&r.title==='Advanced repeat UI');
    const original=recurrenceRows.find(r=>r.kind==='task'&&r.occurrence?.seriesId===rule.id);
    assert.equal(original.occurrence.day,'2024-01-29');assert.deepEqual(original.taskPeriod,{start:'2024-01-29',end:'2024-01-31'});
    const today=sql("SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date");
    await recurrencePanel.getByRole('button',{name:'编辑规则 Advanced repeat UI',exact:true}).click();
    await selectV3Option(page,recurrencePanel,'编辑重复频率','daily');
    await recurrencePanel.getByLabel('编辑重复开始日期').fill(today);
    // The page also contains the create form. Scope to the active edit form.
    const editForm=recurrencePanel.locator('form').filter({has:page.getByLabel('编辑规则标题')});
    await editForm.getByLabel('编辑规则执行周期天数',{exact:true}).fill('5');
    await editForm.getByLabel('自动生成重复实例').check();
    await editForm.getByLabel('重复时区').fill('UTC');
    await selectV3Option(page,editForm,'重复漏执行策略','skip');
    await editForm.getByRole('button',{name:'保存重复规则',exact:true}).click();
    await recurrencePanel.getByRole('button',{name:'编辑规则 Advanced repeat UI',exact:true}).waitFor();
    await syncUi();
    recurrenceRows=(await remote.bootstrap()).rows;
    const advanced=recurrenceRows.find(r=>r.id===rule.id);
    assert.equal(advanced.frequency,'daily');assert.equal(advanced.options.automatic,true);assert.equal(advanced.options.miss,'skip');
    const instances=recurrenceRows.filter(r=>r.kind==='task'&&r.occurrence?.seriesId===rule.id);
    assert.equal(instances.length,2);assert.deepEqual(instances.find(r=>r.id===original.id),original);
    assert.ok(instances.some(r=>r.occurrence.day===today&&r.occurrence.ruleRevision===advanced.revision));
    assert.equal(advanced.periodDays,5);assert.deepEqual(instances.find(r=>r.occurrence.day===today).taskPeriod,{start:today,end:shiftDay(today,4)});
    await syncUi();assert.equal((await remote.bootstrap()).rows.filter(r=>r.kind==='task'&&r.occurrence?.seriesId===rule.id).length,2);
    console.log('V3_REACT_ADVANCED_RECURRENCE_OK '+engine.name());


    // Shared original shell and editing components use the real V3 port.
    await page.locator('.app.v3-shell').waitFor();
    const side=page.getByRole('button',{name:'隐藏清单栏',exact:true});
    await side.click();assert.equal(await page.locator('.app.v3-shell').getAttribute('data-sidebar-hidden'),'true');
    await page.getByRole('button',{name:'显示清单栏',exact:true}).click();
    const inspectorClose=page.getByRole('button',{name:'关闭详情',exact:true});
    if(await inspectorClose.isVisible())await inspectorClose.click();
    await page.locator('.sidebar').getByRole('button',{name:'Inbox',exact:true}).click();
    await page.getByLabel('新任务名称').fill('Integrated attachment UI');
    await page.getByRole('button',{name:'创建任务',exact:true}).click();
    await page.getByLabel('任务标题').waitFor();
    await page.getByRole('button',{name:'展开编辑',exact:true}).click();
    await page.getByLabel('工作台备注源码',{exact:true}).fill('# Shared editor');
    await page.getByRole('button',{name:'应用备注',exact:true}).click();
    await page.getByRole('button',{name:'保存任务',exact:true}).click();
    await revealDetailSection(page,'resources');
    await openDetailAction(page,'高级任务属性');
    const attach=page.getByRole('region',{name:'附件管理',exact:true});
    const bytes=Buffer.from('Verified attachment bytes from the integrated editor');
    await attach.getByLabel('选择附件文件',{exact:true}).setInputFiles({name:'fixture.bin',mimeType:'application/octet-stream',buffer:bytes});
    await attach.getByText('清单及文件已保存本机，请同步附件上传文件。',{exact:true}).waitFor();
    await attach.getByRole('button',{name:'同步附件 fixture.bin',exact:true}).click();
    await attach.getByText('文件已由云端确认',{exact:true}).waitFor();
    const integratedRows=(await remote.bootstrap()).rows;
    const integratedTask=integratedRows.find(r=>r.kind==='task'&&r.title==='Integrated attachment UI');
    assert.equal(integratedTask.notes,'# Shared editor');
    const integratedFile=integratedRows.find(r=>r.kind==='attachment'&&r.taskId===integratedTask.id);
    assert.ok(integratedFile);
    const downloaded=await createV3AttachmentTransport(url,remoteScope,async()=>'one').download(integratedFile);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),bytes);
    await attach.getByRole('button',{name:'归档附件 fixture.bin',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===integratedFile.id).archived,true);
    await attach.getByRole('button',{name:'恢复附件 fixture.bin',exact:true}).click();await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===integratedFile.id).archived,false);
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.getByRole('button',{name:'新建分类',exact:true}).click();
    await page.getByRole('menuitem',{name:'新建文件夹',exact:true}).click();
    await page.getByLabel('分类名称',{exact:true}).fill('Integrated folder');
    await page.getByRole('button',{name:'保存分类',exact:true}).click();
    await page.locator('.sidebar').getByRole('button',{name:'Integrated folder',exact:true}).waitFor();
    await page.locator('.sidebar').getByRole('button',{name:'UI Project',exact:true}).hover();await page.getByRole('button',{name:'清单操作 UI Project',exact:true}).click();
    await page.getByRole('menuitem',{name:'移动到文件夹',exact:true}).click();
    await page.getByRole('combobox',{name:'所属文件夹',exact:true}).click();
    await page.getByRole('option',{name:'Integrated folder',exact:true}).click();
    await page.getByRole('button',{name:'保存分类',exact:true}).click();await syncUi();
    const folderRows=(await remote.bootstrap()).rows;
    assert.equal(folderRows.find(r=>r.kind==='list'&&r.name==='UI Project').folderId,folderRows.find(r=>r.kind==='folder'&&r.name==='Integrated folder').id);
    console.log('V3_REACT_SHARED_SHELL_EDITOR_ATTACHMENTS_CATALOG_OK '+engine.name());

    // Original goal and report workspaces, fed by real V3 facts instead of
    // a legacy workspace snapshot. Verify local-only goal and snapshot
    // storage, current authority counts and fenced rescheduling.
    const reviewFixture=await page.evaluate(async()=>{
     const app=window.ui.app,lists=await app.listCatalog('list'),inbox=lists.find(r=>r.name==='Inbox'),id=crypto.randomUUID();
     const now=new Date(),day=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
     now.setDate(now.getDate()+1);const tomorrow=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
     await app.execute({type:'task.create',id,listId:inbox.id,title:'Original review UI schedule',notes:'',priority:0});
     await app.execute({type:'task.schedule',id,baseRevision:'1',start:{kind:'date',date:day},deadline:{kind:'date',date:tomorrow},durationMinutes:25});
     return {id,day,tomorrow};
    });
    await syncUi();
    await revealSidebar(page,'工作台工具');
    await page.locator('.sidebar').getByRole('button',{name:'目标管理',exact:true}).click();
    const goalPanel=page.getByRole('region',{name:'目标管理',exact:true});
    await goalPanel.getByRole('button',{name:'设置月度目标与年度目标',exact:true}).click();
    await goalPanel.getByLabel('月度完成目标',{exact:true}).fill('42');
    await goalPanel.getByLabel('月度完成目标',{exact:true}).press('Enter');
    await goalPanel.getByRole('button',{name:'保存目标',exact:true}).click();
    const goalProgress=goalPanel.getByRole('progressbar',{name:'完成任务目标进度',exact:true});
    assert.equal(await goalProgress.getAttribute('max'),'42');
    const progress=await page.evaluate(async day=>{const app=window.ui.app;const view=await app.taskWorkspace(null);return (await app.goalProgress([day],Intl.DateTimeFormat().resolvedOptions().timeZone,view.viewVersion))[day]},reviewFixture.day);
    assert.equal(Number(await goalProgress.getAttribute('value')),Math.min(progress.monthlyCompleted,42));
    await goalPanel.getByRole('button',{name:'设置月度目标与年度目标',exact:true}).click();
    await goalPanel.getByLabel('月度完成目标',{exact:true}).fill('73');
    page.once('dialog',d=>d.dismiss());await page.locator('.sidebar').getByRole('button',{name:'任务回顾',exact:true}).click();
    assert.equal(await goalPanel.getByLabel('月度完成目标',{exact:true}).inputValue(),'73');
    await goalPanel.getByRole('button',{name:'取消',exact:true}).click();
    await goalPanel.getByRole('button',{name:'目标查询日期',exact:true}).click();
    await page.getByLabel('目标查询日期直接输入',{exact:true}).fill('2024-02-12');
    await page.getByLabel('目标查询日期直接输入',{exact:true}).press('Enter');
    const periodGoal=goalPanel.locator('.review-section').filter({hasText:'独立周期目标'});
    await periodGoal.getByRole('button',{name:'设置本周期',exact:true}).click();
    await periodGoal.getByLabel('周期任务目标',{exact:true}).fill('18');await periodGoal.getByLabel('周期任务目标',{exact:true}).press('Enter');
    await periodGoal.getByRole('button',{name:'保存周期目标',exact:true}).click();
    await periodGoal.getByText('历史目标与实际成果',{exact:true}).click();
    await periodGoal.getByRole('button',{name:'冻结周期',exact:true}).click();
    await periodGoal.getByText(/冻结于 /).waitFor();
    const frozen=await page.evaluate(owner=>JSON.parse(localStorage.getItem('todo-v3-ui:'+owner+':todo-period-snapshots-v1'))['2024-02'],user(1));
    assert.equal(frozen.end,'2024-02-29');assert.equal(frozen.target.completed,18);
    await goalPanel.getByRole('button',{name:'查看对应日期回顾',exact:true}).click();
    const report=page.getByRole('region',{name:'任务回顾',exact:true});
    await report.getByRole('button',{name:'今天',exact:true}).click();
    await report.locator('.review-task-row').filter({hasText:'Original review UI schedule'}).getByRole('button',{name:'安排明天',exact:true}).click();
    await syncUi();
    const rescheduled=(await remote.bootstrap()).rows.find(r=>r.id===reviewFixture.id);
    assert.deepEqual(rescheduled.start,{kind:'date',date:reviewFixture.tomorrow});assert.deepEqual(rescheduled.deadline,{kind:'date',date:reviewFixture.tomorrow});assert.equal(rescheduled.durationMinutes,25);
    await report.getByRole('button',{name:'保存快照',exact:true}).click();
    await report.getByText('已保存本机快照',{exact:true}).waitFor();
    const savedReview=await page.evaluate(owner=>JSON.parse(localStorage.getItem('todo-v3-ui:'+owner+':todo-review-snapshots-v1'))[0],user(1));
    assert.equal(savedReview.since,reviewFixture.day);assert.match(savedReview.markdown,/冻结于/);assert.ok(savedReview.visual.insights);
    await revealSidebar(page,'工作台工具');
    await page.locator('.sidebar').getByRole('button',{name:'目标管理',exact:true}).click();
    await goalPanel.getByRole('progressbar',{name:'完成任务目标进度',exact:true}).waitFor();
    assert.equal(await goalPanel.getByRole('progressbar',{name:'完成任务目标进度',exact:true}).getAttribute('max'),'42');
    console.log('V3_REACT_ORIGINAL_GOAL_REPORT_OK '+engine.name());

    // The real original palette must search all task states and open exact
    // identities, rather than limiting results to the current task page.
    const paletteFixture=await page.evaluate(async()=>{
     const app=window.ui.app,lists=await app.listCatalog('list'),inbox=lists.find(r=>r.name==='Inbox'),id=crypto.randomUUID();
     await app.execute({type:'task.create',id,listId:inbox.id,title:'Palette completed Alpha',notes:'unique palette needle',priority:0});
     await app.execute({type:'task.complete',id,baseRevision:'1'});
     return id;
    });
    await syncUi();
    await page.getByRole('button',{name:'全局搜索',exact:true}).click();
    const palette=page.getByRole('dialog',{name:'命令面板',exact:true}),input=palette.getByRole('combobox',{name:'搜索命令与任务'});
    await input.fill('unique palette needle');
    await palette.getByRole('option').filter({hasText:'Palette completed Alpha'}).waitFor();
    await input.press('Enter');
    await palette.waitFor({state:'hidden'});
    await page.getByLabel('任务标题',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('任务标题',{exact:true}).inputValue(),'Palette completed Alpha');
    assert.equal(await page.evaluate(async id=>(await window.ui.app.find(id)).status,paletteFixture),'completed');
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.keyboard.press('Control+k');await input.fill('Original review UI schedule');
    await palette.getByRole('option').filter({hasText:'Original review UI schedule'}).click();
    await palette.waitFor({state:'hidden'});
    await page.getByLabel('任务标题',{exact:true}).fill('Palette draft not saved');
    await page.getByRole('button',{name:'全局搜索',exact:true}).click();await input.fill('unique palette needle');
    await palette.getByRole('option').filter({hasText:'Palette completed Alpha'}).waitFor();
    page.once('dialog',d=>d.dismiss());
    await palette.getByRole('option').filter({hasText:'Palette completed Alpha'}).click();
    await palette.getByRole('alert').filter({hasText:'现有编辑已保留'}).waitFor();
    await input.press('Escape');await palette.waitFor({state:'hidden'});
    assert.equal(await page.getByLabel('任务标题',{exact:true}).inputValue(),'Palette draft not saved');
    page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    await page.keyboard.press('Control+f');await input.fill('unique palette needle');
    await palette.getByRole('option').filter({hasText:'Palette completed Alpha'}).waitFor();
    await palette.getByRole('button',{name:'查看全部任务结果'}).click();
    await palette.waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'全局搜索',exact:true}).waitFor();
    await page.locator('.task-body').filter({hasText:'Palette completed Alpha'}).waitFor();
    await page.getByRole('button',{name:'全局搜索',exact:true}).click();
    await input.fill('打开 目标');await palette.getByRole('option').filter({hasText:'打开 目标'}).first().click();
    await palette.waitFor({state:'hidden'});await goalPanel.getByRole('progressbar',{name:'完成任务目标进度',exact:true}).waitFor();
    console.log('V3_REACT_ORIGINAL_COMMAND_PALETTE_OK '+engine.name());

    // Reuse original workflow editor; the local journal tracks one atomic
    // mixed transaction through a real PostgreSQL receipt and inverse.
    const workflowFixture=await page.evaluate(async()=>{
     const app=window.ui.app,listId=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID();
     const now=new Date(),date=d=>String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
     const today=date(now),y=new Date(now),t=new Date(now);y.setDate(y.getDate()-1);t.setDate(t.getDate()+1);
     await app.execute({type:'list.create',id:listId,name:'Workflow isolated fixture'});
     await app.execute({type:'task.create',id:a,listId,title:'Workflow date fixture',notes:'preserve notes',priority:0});
     await app.execute({type:'task.create',id:b,listId,title:'Workflow priority fixture',notes:'keep',priority:0});
     await app.execute({type:'task.schedule',id:a,baseRevision:'1',start:{kind:'date',date:date(y)},deadline:{kind:'date',date:today},durationMinutes:45});
     return {a,b,listId,today,yesterday:date(y),tomorrow:date(t)};
    });
    await syncUi();
    await page.locator('.sidebar').getByRole('button',{name:'自动化工作台',exact:true}).click();
    const workflow=page.getByRole('region',{name:'任务工作流自动化',exact:true});
    await workflow.getByRole('button',{name:'添加规则',exact:true}).click();
    await workflow.getByLabel('规则名称 1',{exact:true}).fill('Move fixture overdue');
    const pick=async(label,option)=>{await workflow.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:option,exact:true}).click()};
    await pick('规则清单 1','Workflow isolated fixture');
    await workflow.getByRole('button',{name:'添加规则',exact:true}).click();
    await workflow.getByLabel('规则名称 2',{exact:true}).fill('Priority fixture');
    await pick('规则清单 2','Workflow isolated fixture');
    await pick('触发条件 2','不限日期');await pick('规则操作 2','设置高优先级');
    await workflow.getByRole('button',{name:'保存规则',exact:true}).click();
    await workflow.getByText('规则已保存',{exact:true}).waitFor();
    await workflow.getByRole('button',{name:'执行预览',exact:true}).click();
    await workflow.getByRole('heading',{name:'执行预览 · 2 项',exact:true}).waitFor();
    assert.ok(await workflow.getByText('Workflow date fixture',{exact:true}).isVisible());
    assert.ok(await workflow.getByText('Workflow priority fixture',{exact:true}).isVisible());
    page.once('dialog',d=>d.accept());await workflow.getByRole('button',{name:'执行规则',exact:true}).click();
    await workflow.getByRole('button',{name:'执行记录',exact:true}).click();
    await workflow.getByText(/ · 待同步确认/).waitFor();
    assert.ok(await workflow.getByRole('button',{name:'撤销',exact:true}).isDisabled());
    await syncUi();
    await workflow.getByText(/ · 已确认/).waitFor();
    let authorityRows=(await remote.bootstrap()).rows;
    assert.deepEqual(authorityRows.find(r=>r.id===workflowFixture.a).start,{kind:'date',date:workflowFixture.tomorrow});
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.a).durationMinutes,45);
    assert.deepEqual(authorityRows.find(r=>r.id===workflowFixture.a).deadline,{kind:'date',date:workflowFixture.today});
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.b).priority,3);
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.a).priority,3);
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.a).revision,'3');
    page.once('dialog',d=>d.accept());await workflow.getByRole('button',{name:'撤销',exact:true}).click();
    await workflow.getByText(/撤销待确认/).waitFor();
    await syncUi();
    await workflow.getByText(/ · 已撤销/).waitFor();
    authorityRows=(await remote.bootstrap()).rows;
    assert.deepEqual(authorityRows.find(r=>r.id===workflowFixture.a).start,{kind:'date',date:workflowFixture.yesterday});
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.b).priority,0);
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.a).priority,0);
    assert.equal(authorityRows.find(r=>r.id===workflowFixture.a).revision,'4');
    await workflow.getByRole('button',{name:'规则编排',exact:true}).click();
    await workflow.getByLabel('规则名称 1',{exact:true}).fill('Unsaved workflow name');
    page.once('dialog',d=>d.dismiss());await page.locator('.sidebar').getByRole('button',{name:'目标管理',exact:true}).click();
    assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).inputValue(),'Unsaved workflow name');
    page.once('dialog',d=>d.accept());await page.locator('.sidebar').getByRole('button',{name:'目标管理',exact:true}).click();
    await page.locator('.sidebar').getByRole('button',{name:'自动化工作台',exact:true}).click();
    await workflow.getByRole('button',{name:'展开规则 1',exact:true}).click();
    assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).inputValue(),'Move fixture overdue');
    await workflow.getByRole('button',{name:'执行记录',exact:true}).click();
    await workflow.getByText(/ · 已撤销/).waitFor();
    console.log('V3_REACT_ORIGINAL_WORKFLOW_OK '+engine.name());

    // Original status configuration and detail selector against authority.
    await page.getByRole('button',{name:'UI Project',exact:true}).click();
    await page.getByRole('button',{name:'清单管理',exact:true}).click();await page.getByRole('menuitem',{name:'编辑清单状态',exact:true}).click();
    const statusDialog=page.getByRole('dialog',{name:'UI Project · 自定义状态',exact:true});
    await statusDialog.getByRole('button',{name:'添加状态',exact:true}).click();
    await statusDialog.getByLabel('状态名称 1',{exact:true}).fill('V3 reviewing');
    await statusDialog.getByRole('button',{name:'保存状态配置',exact:true}).click();
    await statusDialog.waitFor({state:'hidden'});
    await syncUi();
    const statusFixture=await page.evaluate(async()=>{
     const app=window.ui.app,list=(await app.listCatalog('list')).find(l=>l.name==='UI Project'),taskId=crypto.randomUUID();
     await app.execute({type:'task.create',id:taskId,listId:list.id,title:'V3 custom status fixture',notes:'',priority:0});
     return {taskId,listId:list.id,id:list.statusConfig.rows[0].id};
    });
    await syncUi();
    await page.locator('.task-body').filter({hasText:'V3 custom status fixture'}).press('Enter');
    await page.getByRole('combobox',{name:'状态',exact:true}).click();
    await page.getByRole('option',{name:'V3 reviewing',exact:true}).click();
    await syncUi();
    let statusRow=(await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId);
    assert.equal(statusRow.status,'pending');assert.equal(statusRow.customStage.id,statusFixture.id);
    await page.getByRole('button',{name:'清单管理',exact:true}).click();await page.getByRole('menuitem',{name:'编辑清单状态',exact:true}).click();
    await statusDialog.getByRole('button',{name:'删除状态 1',exact:true}).click();
    page.once('dialog',d=>d.accept());await statusDialog.getByRole('button',{name:'保存状态配置',exact:true}).click();
    await statusDialog.waitFor({state:'hidden'});
    await syncUi();
    statusRow=(await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId);
    assert.equal(statusRow.stage,'doing');assert.equal(statusRow.customStage,undefined);assert.equal(statusRow.status,'pending');
    assert.match(await page.getByRole('combobox',{name:'状态',exact:true}).innerText(),/进行中/);
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    console.log('V3_REACT_ORIGINAL_CUSTOM_STATUS_OK '+engine.name());
    {
    await page.locator('.task-body').filter({hasText:'V3 custom status fixture'}).press('Enter');
    await revealDetailPlan(page);if(!await page.locator('.detail-advanced-plan').evaluate(el=>el.open))await page.locator('.detail-advanced-plan > summary').click();
    await page.getByRole('button',{name:'编辑规划时间块',exact:true}).click();
    const planDialog=page.getByRole('dialog',{name:'规划时间块',exact:true});
    await planDialog.getByLabel('主时间块长度',{exact:true}).fill('75');
    await planDialog.getByRole('button',{name:'添加补充时间段',exact:true}).click();
    await planDialog.getByLabel('补充时间 1',{exact:true}).fill('2026-12-06T10:00');
    await planDialog.getByLabel('补充时长 1',{exact:true}).fill('45');
    await planDialog.getByRole('button',{name:'保存时间块',exact:true}).click();
    await planDialog.waitFor({state:'hidden'});
    await syncUi();
    let blockRow=(await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId);assert.equal(blockRow.plan.minutes,75);assert.equal(blockRow.plan.segments[0].minutes,45);assert.equal(blockRow.durationMinutes,30);
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    const daily=await selectModule('每日规划');
    await daily.getByLabel('规划日期').fill('2026-12-06');
    await selectV3Option(page,daily,'规划清单',statusFixture.listId);
    const timeline=daily.getByRole('region',{name:'每日时间块',exact:true});
    const resize=timeline.getByRole('button',{name:'调整时长 V3 custom status fixture · 补充段 10:00',exact:true});
    await resize.waitFor();await resize.press('ArrowDown');
    await syncUi();
    blockRow=(await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId);assert.equal(blockRow.plan.segments[0].minutes,60);assert.equal(blockRow.plan.minutes,75);
    await timeline.getByRole('button',{name:'移动时间 V3 custom status fixture · 补充段 10:00',exact:true}).press('ArrowDown');
    await syncUi();
    blockRow=(await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId);assert.equal(blockRow.plan.segments[0].dateTime,'2026-12-06T10:15');
    await timeline.getByRole('button',{name:'V3 custom status fixture 10:15–11:15',exact:true}).click();
    await revealDetailPlan(page);if(!await page.locator('.detail-advanced-plan').evaluate(el=>el.open))await page.locator('.detail-advanced-plan > summary').click();
    await page.getByRole('button',{name:'编辑规划时间块',exact:true}).click();
    await planDialog.getByLabel('锁定计划',{exact:true}).check();
    await planDialog.getByRole('button',{name:'保存时间块',exact:true}).click();await planDialog.waitFor({state:'hidden'});
    await syncUi();
    assert.equal((await remote.bootstrap()).rows.find(r=>r.id===statusFixture.taskId).plan.locked,true);
    assert.equal(await timeline.getByRole('button',{name:'移动时间 V3 custom status fixture · 补充段 10:15',exact:true}).count(),0);
    await page.getByRole('button',{name:'关闭详情',exact:true}).click();
    console.log('V3_REACT_ORIGINAL_TIME_BLOCKS_OK '+engine.name());
    // The full planner ignores the selected list filter for occupancy.
    // Use a future Friday far outside all other synthetic fixtures.
    const weeklyFixture=await page.evaluate(async()=>{
     const app=window.ui.app,d=new Date('2090-01-01T12:00');while(d.getDay()!==5)d.setDate(d.getDate()+1);
     const civil=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
     const friday=civil(d);d.setDate(d.getDate()+3);const monday=civil(d);
     const listId=crypto.randomUUID(),other=crypto.randomUUID(),fixed=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID(),event=crypto.randomUUID();
     await app.execute({type:'list.create',id:listId,name:'Weekly candidates'});
     await app.execute({type:'list.create',id:other,name:'Weekly blockers'});
     for(const [id,l,title,priority] of [[fixed,other,'Weekly fixed',0],[a,listId,'Weekly priority',3],[b,listId,'Weekly normal',0]]){
      await app.execute({type:'task.create',id,listId:l,title,notes:'',priority});
      await app.execute({type:'task.schedule',id,baseRevision:'1',start:{kind:'floating',dateTime:friday+'T09:00'},deadline:null,durationMinutes:30});
     }
     await app.execute({type:'task.plan',id:fixed,baseRevision:'2',plan:{minutes:540,segments:[],locked:true}});
     await app.execute({type:'calendar.create',id:event,title:'Weekly appointment',start:{kind:'instant',timestamp:new Date(monday+'T09:00').toISOString()},end:{kind:'instant',timestamp:new Date(monday+'T10:00').toISOString()}});
     return {friday,monday,listId,fixed,a,b};
    });
    await syncUi();
    await daily.getByLabel('规划日期').fill(weeklyFixture.friday);
    await selectV3Option(page,daily,'规划清单',weeklyFixture.listId);
    await daily.getByRole('button',{name:'工作周与多日重排',exact:true}).click();
    const weekDialog=page.getByRole('dialog',{name:'工作周与多日重排',exact:true});
    const capacity=weekDialog.getByLabel('多日容量',{exact:true});
    await capacity.getByText('全日空闲 0 / 540 分钟',{exact:false}).waitFor();
    assert.ok(await capacity.getByText('全日空闲 480 / 540 分钟',{exact:false}).isVisible());
    assert.equal(await capacity.getByText('休息日',{exact:true}).count(),2);
    await weekDialog.getByRole('button',{name:'保存工作周',exact:true}).click();
    await weekDialog.getByText('工作周已保存',{exact:true}).waitFor();
    await weekDialog.getByRole('button',{name:'预览多日重排',exact:true}).click();
    const proposal=weekDialog.getByLabel('多日重排预览',{exact:true});
    await proposal.getByText('Weekly priority',{exact:true}).waitFor();
    assert.match(await proposal.innerText(),new RegExp(weeklyFixture.monday+' 10:00'));
    assert.match(await proposal.innerText(),new RegExp(weeklyFixture.monday+' 10:30'));
    await weekDialog.getByRole('button',{name:'确认多日重排',exact:true}).click();await weekDialog.waitFor({state:'hidden'});
    await syncUi();
    const weeklyAuthority=(await remote.bootstrap()).rows;
    assert.equal(weeklyAuthority.find(r=>r.id===weeklyFixture.a).start.dateTime,weeklyFixture.monday+'T10:00');
    assert.equal(weeklyAuthority.find(r=>r.id===weeklyFixture.b).start.dateTime,weeklyFixture.monday+'T10:30');
    assert.equal(weeklyAuthority.find(r=>r.id===weeklyFixture.fixed).start.dateTime,weeklyFixture.friday+'T09:00');
    assert.equal(weeklyAuthority.find(r=>r.id===weeklyFixture.fixed).plan.minutes,540);
    console.log('V3_REACT_ORIGINAL_WEEKLY_PLANNING_OK '+engine.name());
    // A different future week, with an all-list fixed interval. Smart
    // placement must split across a deadline, and exclude a deselected task.
    const smartFixture=await page.evaluate(async()=>{
     const app=window.ui.app,d=new Date('2091-01-01T12:00');while(d.getDay()!==1)d.setDate(d.getDate()+1);
     const civil=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
     const monday=civil(d);d.setDate(d.getDate()+1);const tuesday=civil(d);
     const listId=crypto.randomUUID(),other=crypto.randomUUID(),fixed=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID();
     await app.execute({type:'list.create',id:listId,name:'Smart candidates'});await app.execute({type:'list.create',id:other,name:'Smart blockers'});
     for(const [id,l,title,priority] of [[a,listId,'Smart split',3],[b,listId,'Smart optional',0],[fixed,other,'Smart fixed',0]])await app.execute({type:'task.create',id,listId:l,title,notes:'',priority});
     await app.execute({type:'task.schedule',id:a,baseRevision:'1',start:null,deadline:{kind:'date',date:tuesday},durationMinutes:600});
     await app.execute({type:'task.schedule',id:fixed,baseRevision:'1',start:{kind:'floating',dateTime:monday+'T09:00'},deadline:null,durationMinutes:240});
     return {listId,monday,tuesday,a,b,fixed};
    });
    await syncUi();
    await daily.getByLabel('规划日期').fill(smartFixture.monday);
    await selectV3Option(page,daily,'规划清单',smartFixture.listId);
    await daily.getByRole('button',{name:'智能时间安排',exact:true}).click();
    const smartDialog=page.getByRole('dialog',{name:'智能时间安排',exact:true});
    await smartDialog.getByRole('combobox',{name:'安排范围',exact:true}).click();await page.getByRole('option',{name:'3 日',exact:true}).click();
    const smartPreview=smartDialog.getByRole('region',{name:'智能安排预览',exact:true});
    await smartPreview.getByRole('checkbox',{name:'安排 Smart split',exact:true}).waitFor();
    await smartPreview.getByRole('checkbox',{name:'安排 Smart optional',exact:true}).uncheck();
    assert.match(await smartPreview.innerText(),/600 分钟 · 2 段/);
    assert.match(await smartPreview.innerText(),new RegExp(smartFixture.monday+' 13:00 / 270'));
    assert.match(await smartPreview.innerText(),new RegExp(smartFixture.tuesday+' 09:00 / 330'));
    await smartDialog.getByRole('button',{name:'应用安排',exact:true}).click();await smartDialog.waitFor({state:'hidden'});
    await syncUi();
    const smartAuthority=(await remote.bootstrap()).rows;
    const smartRow=smartAuthority.find(r=>r.id===smartFixture.a);
    assert.equal(smartRow.revision,'3');assert.equal(smartRow.durationMinutes,600);assert.equal(smartRow.start.dateTime,smartFixture.monday+'T13:00');assert.equal(smartRow.plan.minutes,270);
    assert.equal(smartRow.plan.segments[0].dateTime,smartFixture.tuesday+'T09:00');assert.equal(smartRow.plan.segments[0].minutes,330);
    assert.equal(smartAuthority.find(r=>r.id===smartFixture.b).start,null);
    assert.equal(smartAuthority.find(r=>r.id===smartFixture.fixed).start.dateTime,smartFixture.monday+'T09:00');
    console.log('V3_REACT_SMART_PLANNING_OK '+engine.name());
    const boardFixture=await page.evaluate(async()=>{
     const app=window.ui.app,listId=crypto.randomUUID(),other=crypto.randomUUID(),taskId=crypto.randomUUID(),tag=crypto.randomUUID(),status='custom:'+crypto.randomUUID();
     await app.execute({type:'list.create',id:listId,name:'Board source'});
     await app.execute({type:'list.create',id:other,name:'Board target'});
     await app.execute({type:'tag.create',id:tag,name:'Board tag'});
     await app.execute({type:'task.create',id:taskId,listId,title:'Board move fixture',notes:'',priority:0});
     return {listId,other,taskId,status,tag};
    });
    await syncUi();
    await page.evaluate(async({listId,taskId,status,tag})=>{
     const app=window.ui.app;
     await app.execute({type:'list.statusConfig',id:listId,baseRevision:'1',config:{rows:[{id:status,name:'Board review',stage:'doing',color:'#6784da'}],defaultId:null},members:[]});
     const t=(await app.listActiveTasks(listId)).find(t=>t.id===taskId);
     await app.execute({type:'task.organize',id:taskId,baseRevision:'1',listId,sectionId:null,parentId:null,tagIds:[tag],dependsOn:[],sortKey:t.sortKey});
    },boardFixture);
    await syncUi();
    const kanban=await selectModule('看板');
    await selectV3Option(page,kanban,'规划清单',boardFixture.listId);
    const boardCard=kanban.locator('[data-board-task="'+boardFixture.taskId+'"]');
    const reviewLane=kanban.locator('[data-lane-key="'+boardFixture.status+'"]');
    await boardCard.waitFor();await reviewLane.waitFor();
    await boardCard.dragTo(reviewLane);
    await reviewLane.locator('[data-board-task="'+boardFixture.taskId+'"]').waitFor();
    await syncUi();
    let boardRow=(await remote.bootstrap()).rows.find(r=>r.id===boardFixture.taskId);
    assert.equal(boardRow.customStage.id,boardFixture.status);assert.equal(boardRow.stage,'doing');assert.equal(boardRow.status,'pending');
    const grouping=kanban.getByRole('combobox',{name:'看板分组',exact:true});
    await grouping.click();await page.getByRole('option',{name:'优先级',exact:true}).click();
    await boardCard.getByRole('combobox',{name:'分组 Board move fixture',exact:true}).click();await page.getByRole('option',{name:'高优先级',exact:true}).click();
    await kanban.locator('[data-lane-key="priority:3"]').locator('[data-board-task="'+boardFixture.taskId+'"]').waitFor();
    await syncUi();assert.equal((await remote.bootstrap()).rows.find(r=>r.id===boardFixture.taskId).priority,3);
    await selectV3Option(page,kanban,'规划清单','');
    await grouping.click();await page.getByRole('option',{name:'所属清单',exact:true}).click();
    await boardCard.getByRole('combobox',{name:'分组 Board move fixture',exact:true}).click();await page.getByRole('option',{name:'Board target',exact:true}).click();
    await kanban.locator('[data-lane-key="list:'+boardFixture.other+'"]').locator('[data-board-task="'+boardFixture.taskId+'"]').waitFor();
    await syncUi();boardRow=(await remote.bootstrap()).rows.find(r=>r.id===boardFixture.taskId);
    assert.equal(boardRow.listId,boardFixture.other);assert.equal(boardRow.customStage,undefined);assert.deepEqual(boardRow.tagIds,[boardFixture.tag]);
    await grouping.click();await page.getByRole('option',{name:'标签',exact:true}).click();
    await kanban.locator('[data-lane-key="tag:'+boardFixture.tag+'"]').locator('[data-board-task="'+boardFixture.taskId+'"]').waitFor();
    assert.equal(await boardCard.getAttribute('draggable'),'false');
    await grouping.click();await page.getByRole('option',{name:'任务状态',exact:true}).click();
    await boardCard.getByRole('combobox',{name:'状态 Board move fixture',exact:true}).click();await page.getByRole('option',{name:'完成',exact:true}).click();
    await kanban.locator('[data-lane-key="done"]').locator('[data-board-task="'+boardFixture.taskId+'"]').waitFor();
    await syncUi();assert.equal((await remote.bootstrap()).rows.find(r=>r.id===boardFixture.taskId).status,'completed');
    console.log('V3_REACT_ORIGINAL_BOARD_OK '+engine.name());
    const rowFixture=await page.evaluate(async()=>{
     const app=window.ui.app,listId=crypto.randomUUID(),first=crypto.randomUUID(),second=crypto.randomUUID(),check=crypto.randomUUID();
     await app.execute({type:'list.create',id:listId,name:'Original row fixture'});
     await app.execute({type:'task.create',id:first,listId,title:'Original row first',notes:'',priority:0});
     await app.execute({type:'task.create',id:second,listId,title:'Original row second',notes:'',priority:0});
     await app.execute({type:'checklist.create',id:check,taskId:first,text:'Row checklist',sortKey:'7fffffffffffffff'});
     return {listId,first,second};
    });
    await syncUi();
    await page.getByRole('button',{name:'Original row fixture',exact:true}).click();
    const firstRow=page.locator('[data-row-id="'+rowFixture.first+'"]'),secondRow=page.locator('[data-row-id="'+rowFixture.second+'"]');
    await firstRow.locator('.task-row-meta').getByText('0/1 检查项',{exact:true}).waitFor();
    assert.equal(await firstRow.getByText(/子任务/).count(),0);
    await firstRow.locator('.task-body').press('F2');
    const inline=page.getByRole('textbox',{name:'行内任务标题',exact:true});
    await inline.fill('Original row edited');await inline.press('Enter');
    await firstRow.getByText('Original row edited',{exact:true}).waitFor();
    await firstRow.locator('.task-body').press('t');
    await waitForState(page,async id=>(await window.ui.app.find(id)).start?.kind==='date',rowFixture.first);
    await syncUi();
    await firstRow.getByRole('button',{name:'拖动 Original row edited',exact:true}).waitFor();
    const before=await page.evaluate(async id=>(await window.ui.app.listActiveTasks(id)).map(r=>r.id),rowFixture.listId);
    assert.equal(before.length,2);
    const from=page.locator('[data-row-id="'+before[0]+'"] .drag-handle'),to=page.locator('[data-row-id="'+before[1]+'"]');
    const fb=await from.boundingBox(),tb=await to.boundingBox();assert.ok(fb&&tb);
    await page.mouse.move(fb.x+fb.width/2,fb.y+fb.height/2);await page.mouse.down();
    await page.mouse.move(fb.x+fb.width/2+8,fb.y+fb.height/2,{steps:4});
    await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2,{steps:12});await page.mouse.up();
    await waitForState(page,async ({listId,expected})=>(await window.ui.app.listActiveTasks(listId)).map(r=>r.id).join(',')===expected,{listId:rowFixture.listId,expected:before.slice().reverse().join(',')});
    // dnd-kit deliberately suppresses the release click for 50ms. Wait for
    // the persisted pending state and allow that documented cleanup window.
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 1 项')&&!document.querySelector('footer')?.textContent.includes('正在处理'));
    await page.waitForTimeout(80);
    try{await syncUi()}catch(error){console.error('ROW_REORDER_SYNC_DIAGNOSTIC',await page.evaluate(async()=>({footer:document.querySelector('footer')?.textContent,alerts:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent),state:await window.ui.app.syncState()})));throw error}
    const verifiedRows=(await remote.bootstrap()).rows.filter(r=>r.kind==='task'&&r.listId===rowFixture.listId).sort((a,b)=>a.sortKey.localeCompare(b.sortKey));
    assert.deepEqual(verifiedRows.map(r=>r.id),before.slice().reverse());
    assert.equal(verifiedRows.find(r=>r.id===rowFixture.first).title,'Original row edited');
    assert.equal(verifiedRows.find(r=>r.id===rowFixture.first).start.kind,'date');
    console.log('V3_REACT_ORIGINAL_TASK_ROW_OK '+engine.name());
    const layoutTrigger=page.getByRole('button',{name:'分组、排序与顺序',exact:true});
    await layoutTrigger.click();await page.getByRole('menuitem',{name:/^排序/}).press('ArrowRight');await page.getByRole('menuitemradio',{name:'标题',exact:true}).press('Enter');
    const waitOrder=async ids=>page.waitForFunction(expected=>[...document.querySelectorAll('.task-group .task-row[data-row-id]')].map(x=>x.dataset.rowId).join(',')===expected,ids.join(','));
    await waitOrder([rowFixture.first,rowFixture.second]);
    await secondRow.getByRole('button',{name:'任务操作 Original row second',exact:true}).click();await page.getByRole('menuitem',{name:'置顶任务',exact:true}).click();
    await waitOrder([rowFixture.second,rowFixture.first]);
    await page.getByRole('button',{name:'折叠分组 未分组',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('.task-group .task-row[data-row-id]'));
    await page.getByRole('button',{name:'展开分组 未分组',exact:true}).click();await waitOrder([rowFixture.second,rowFixture.first]);
    await page.locator('.sidebar').getByRole('button',{name:'Original row fixture',exact:true}).hover();await page.getByRole('button',{name:'清单操作 Original row fixture',exact:true}).click();await page.getByRole('menuitem',{name:'收藏清单',exact:true}).click();
    await page.locator('#sidebar-section-favorites').getByRole('button',{name:'Original row fixture',exact:true}).waitFor();
    await firstRow.locator('.task-body').press('Enter');
    const notesSection=page.locator('[data-detail-section=notes]');await notesSection.waitFor();
    await notesSection.getByRole('button',{name:'折叠备注与标签',exact:true}).click();
    assert.equal(await notesSection.getByRole('button',{name:'展开备注与标签',exact:true}).getAttribute('aria-expanded'),'false');
    await notesSection.getByRole('button',{name:'展开备注与标签',exact:true}).click();
    await notesSection.getByRole('button',{name:'拖动 备注与标签',exact:true}).press('ArrowDown');
    await page.waitForFunction(()=>{const ids=[...document.querySelectorAll('.detail-section-stack [data-detail-section]')].map(x=>x.dataset.detailSection);return ids.indexOf('notes')===1&&ids[0]==='checklist'});
    assert.equal((await page.evaluate(()=>window.ui.app.syncState())).pendingCount,0);
    console.log('V3_REACT_SHARED_SIDEBAR_LIST_DETAIL_OK '+engine.name());
    const checklist=page.locator('[data-detail-section=checklist]');
    await checklist.getByLabel('新检查项').fill('Extra checklist');await checklist.getByRole('button',{name:'添加',exact:true}).click();
    const editor=checklist.getByRole('textbox',{name:'编辑检查项 Extra checklist',exact:true});await editor.waitFor();
    await editor.fill('Renamed checklist');await editor.press('Enter');
    await checklist.getByRole('textbox',{name:'编辑检查项 Renamed checklist',exact:true}).waitFor();
    const orderBefore=await checklist.locator('.property-text-input').evaluateAll(els=>els.map(e=>e.value));
    assert.equal(orderBefore.length,2);
    const up=checklist.getByRole('button',{name:'上移检查项 '+orderBefore[1],exact:true});
    assert.equal(await up.isDisabled(),true);
    await syncUi();
    await up.click();

    await page.waitForFunction(expected=>[...document.querySelectorAll('[data-detail-section=checklist] .property-text-input')].map(e=>e.value).join(',')===expected,orderBefore.slice().reverse().join(','));
    await syncUi();
    const persistedChecks=(await remote.bootstrap()).rows.filter(r=>r.kind==='checklist'&&r.taskId===rowFixture.first).sort((a,b)=>a.sortKey.localeCompare(b.sortKey));
    assert.deepEqual(persistedChecks.map(r=>r.text),orderBefore.slice().reverse());
    await page.getByLabel('新检查项',{exact:true}).fill('Strict append UI');await checklist.getByRole('button',{name:'添加',exact:true}).click();
    await checklist.getByRole('textbox',{name:'编辑检查项 Strict append UI',exact:true}).waitFor();
    assert.equal((await checklist.locator('.property-text-input').evaluateAll(els=>els.map(e=>e.value))).at(-1),'Strict append UI');
    await syncUi();
    const appended=(await remote.bootstrap()).rows.find(r=>r.kind==='checklist'&&r.taskId===rowFixture.first&&r.text==='Strict append UI');
    assert.ok(appended.sortKey>persistedChecks.at(-1).sortKey);
    page.once('dialog',d=>d.accept());
    await checklist.getByRole('button',{name:'删除检查项 Strict append UI',exact:true}).click();
    await checklist.getByRole('textbox',{name:'编辑检查项 Strict append UI',exact:true}).waitFor({state:'detached'});
    await syncUi();
    const retiredCheck=(await remote.bootstrap()).rows.find(r=>r.id===appended.id);
    assert.equal(retiredCheck.kind,'checklist-tombstone');assert.equal(retiredCheck.revision,'2');
    assert.equal(Object.hasOwn(retiredCheck,'text'),false);
    console.log('V3_REACT_CHECKLIST_APPEND_DELETE_OK '+engine.name());

    await page.evaluate(async ({first,second})=>{const app=window.ui.app,r=await app.find(second);await app.execute({type:'task.organize',id:second,baseRevision:r.revision,listId:r.listId,sectionId:r.sectionId,parentId:first,tagIds:r.tagIds,dependsOn:r.dependsOn,sortKey:r.sortKey})},rowFixture);
    await syncUi();
    const childrenSection=page.locator('[data-detail-section=children]');
    await revealDetailSection(page,'children');
    const childLink=childrenSection.getByRole('button',{name:/Original row second/});await childLink.waitFor();
    const planSection=page.locator('[data-detail-section=plan]');
    await revealDetailPlan(page);if(!await page.locator('.detail-advanced-plan').evaluate(el=>el.open))await page.locator('.detail-advanced-plan > summary').click();
    await planSection.getByRole('button',{name:'任务周期',exact:true}).click();
    const periodDialog=page.getByRole('dialog',{name:'任务周期',exact:true});
    await periodDialog.getByLabel('周期开始日期',{exact:true}).fill('2026-12-06');
    await periodDialog.getByLabel('周期结束日期',{exact:true}).fill('2026-12-09');
    await periodDialog.getByRole('button',{name:'保存周期',exact:true}).click();
    await waitForState(page,async id=>(await window.ui.app.find(id)).taskPeriod?.end==='2026-12-09',rowFixture.first);
    await syncUi();
    const parentFact=(await remote.bootstrap()).rows.find(r=>r.id===rowFixture.first);
    assert.deepEqual(parentFact.taskPeriod,{start:'2026-12-06',end:'2026-12-09'});
    const childInput=childrenSection.getByRole('textbox',{name:'新建子任务',exact:true});
    await childInput.fill('Atomic UI child');await childInput.press('Enter');
    await childrenSection.getByRole('button',{name:/Atomic UI child/}).waitFor();
    await syncUi();
    const childFact=(await remote.bootstrap()).rows.find(r=>r.kind==='task'&&r.title==='Atomic UI child'&&r.parentId===rowFixture.first);
    assert.ok(childFact);assert.equal(childFact.listId,parentFact.listId);assert.equal(childFact.sectionId,parentFact.sectionId);
    const activity=page.locator('[data-detail-section=activity]');
    await revealDetailSection(page,'activity');
    await activity.getByRole('group',{name:'任务已知时间',exact:true}).getByText('创建时间',{exact:true}).waitFor();
    await revealDetailSection(page,'children');
    await childLink.click();await page.locator('[data-detail-task-id="'+rowFixture.second+'"]').waitFor();
    assert.equal((await page.evaluate(()=>window.ui.app.syncState())).pendingCount,0);
    console.log('V3_REACT_SHARED_CHECKLIST_CHILD_ACTIVITY_OK '+engine.name());






    }


    // Once the first application closes, another tab can acquire its lease.
    await page.evaluate(()=>window.ui.close());const replacement=await context.newPage();await init(replacement);await mount(replacement);
    await replacement.getByRole('button',{name:'UI Project',exact:true}).waitFor();
    const savedWorkflow=await replacement.evaluate(()=>window.ui.app.workflowWorkspace());
    assert.equal(savedWorkflow.state.rules.length,2);assert.equal(savedWorkflow.logs.length,1);assert.equal(savedWorkflow.logs[0].undone,true);
    await replacement.evaluate(()=>window.ui.close());await context.close();
    console.log('V3_REACT_UI_OK '+engine.name()+' offline-reload-draft-conflict-lease');
   }finally{await browser.close()}
  }
  const bundle=(await build({entryPoints:[fileURLToPath(new URL('./browser-entry.ts',import.meta.url))],bundle:true,write:false,format:'iife',globalName:'TodoV3',platform:'browser',target:'es2022'})).outputFiles[0].text;
  for(const [n,engine] of [[8,chromium],[9,webkit]]){
   const browser=await engine.launch({headless:true});browsers.push({browser});
   {
    const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
    await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
    await page.goto(url.origin+'/');
    const init=async()=>{await page.addScriptTag({content:bundle});await page.evaluate(async scope=>{
     const store=await TodoV3.openV3IndexedDB('20000000-0000-4000-8000-000000000001');window.store=store;window.fail=false;
     const wrapped={transact:(scope,mode,fn)=>store.transact(scope,mode,async tx=>{const result=await fn(tx);if(mode==='readwrite'&&window.fail){window.fail=false;throw Error('injected browser abort')}return result})};
     window.repo=TodoV3.createV3Repository(wrapped,scope);
     window.transport=TodoV3.createV3Transport(new URL(location.origin+'/v3/sync'),scope,async()=>'one');
     window.engine=TodoV3.createSyncEngine(window.repo,window.transport);
     window.files=TodoV3.createV3AttachmentTransport(new URL(location.origin+'/v3/sync'),scope,async()=>'one');
    },ident(n))};
    await init();await page.evaluate(async()=>window.repo.bootstrap(await window.transport.bootstrap()));
    const call=(method,...args)=>page.evaluate(({method,args})=>window.repo[method](...args),{method,args});
    // Actual IDB binary cache, separate from metadata. Other account and
    // workspace caches cannot read this file even with the same attachment ID.
    const blobCheck=await page.evaluate(async ({workspace,attachment})=>{
     const row=await window.repo.find(attachment),cache=await TodoV3.openV3AttachmentCache('20000000-0000-4000-8000-000000000001',workspace);
     const wrongAccount=await TodoV3.openV3AttachmentCache('20000000-0000-4000-8000-000000000002',workspace);
     const wrongSpace=await TodoV3.openV3AttachmentCache('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000099');
     try{
      const initial=await cache.availability(row);
      let mismatch=false,scopeDenied=false,archiveDenied=false;
      try{await cache.put(row,new Blob(['wrong']))}catch{mismatch=true}
      await cache.put(row,await window.files.download(row));
      await cache.put(row,new Blob(['hello']));
      const text=await (await cache.read(row)).text();
      const accountMissing=await wrongAccount.availability(row);
      try{await wrongSpace.read(row)}catch{scopeDenied=true}
      try{await cache.read({...row,archived:true})}catch{archiveDenied=true}
      // 20 per task: real cache quota check using independent synthetic IDs.
      for(let i=1;i<20;i++)await cache.put({...row,id:'60000000-0000-4000-8000-'+String(i).padStart(12,'0')},new Blob(['hello']));
      let quotaDenied=false;
      try{await cache.put({...row,id:'60000000-0000-4000-8000-000000000020'},new Blob(['hello']))}catch(e){quotaDenied=String(e).includes('quota')}
      return {initial,mismatch,text,accountMissing,scopeDenied,archiveDenied,quotaDenied};
     }finally{cache.close();wrongAccount.close();wrongSpace.close()}
    },{workspace:w,attachment});
    assert.deepEqual(blobCheck,{initial:'missing',mismatch:true,text:'hello',accountMissing:'missing',scopeDenied:true,archiveDenied:true,quotaDenied:true});
    const create={type:'task.create',id:id(100+n),listId:id(1),title:'browser '+n,notes:'',priority:0};
    await page.evaluate(()=>{window.fail=true});
    await assert.rejects(call('execute',op(100+n),create,iso),/injected browser abort/);
    assert.equal(await call('find',create.id),undefined);
    const request=await call('execute',op(100+n),create,iso);
    await page.evaluate(()=>window.store.close());await page.reload();await init();
    assert.deepEqual(await call('nextPush'),request);
    assert.equal(await page.evaluate(async ({workspace,attachment})=>{
     const cache=await TodoV3.openV3AttachmentCache('20000000-0000-4000-8000-000000000001',workspace);
     try{const row=await window.repo.find(attachment);return await (await cache.read(row)).text()}finally{cache.close()}
    },{workspace:w,attachment}),'hello');
    await page.evaluate(()=>window.engine.sync());assert.equal((await call('status')).pending.length,0);
    final=await transports[0].bootstrap();assert.deepEqual(sorted(await call('list')),sorted(final.rows));
    Object.assign(browsers.at(-1),{page,call});
    console.log('V3_BROWSER_OK '+engine.name()+' binary-cache-ok');
   }
  }
  // Both browser engines apply a new multi-entity frame after initial bootstrap.
  await stage(218,{type:'task.completeBatch',id:id(12),baseRevision:'1',others:[{id:id(13),baseRevision:'1'}]});
  for(let i=0;i<5;i++)await engines[i].sync();
  final=await transports[0].bootstrap();
  for(const r of repos)assert.deepEqual(sorted(await r.list()),sorted(final.rows));
  for(const b of browsers){await b.page.evaluate(()=>window.engine.sync());assert.deepEqual(sorted(await b.call('list')),sorted(final.rows));assert.equal((await b.call('status')).cursor,final.cursor);assert.equal(await b.call('pointsBalance'),100)}

  const noAccess=createV3Transport(url,ident(1),async()=>'two');
  await assert.rejects(noAccess.bootstrap(),/403/);
  const reader=createV3Transport(url,ident(7),async()=>'reader');
  await reader.bootstrap();
  await assert.rejects(reader.push({protocolVersion:1,...ident(7),operationId:op(40),predecessor:null,command:{type:'list.create',id:id(40),name:'forbidden'}}),/403/);
  await assert.rejects(createV3Transport(url,ident(1),async()=>'bad').bootstrap(),/401/);
  assert.throws(()=>sql("SET ROLE v3_untrusted; SELECT * FROM todo_v3.tasks"),/forbidden|permission denied/);
  const legacyGateway='SELECT public.todo_v3_sync('+q(user(1))+",'bootstrap',"+q(JSON.stringify(ident(1)))+'::jsonb)';
  const epochGateway=legacyGateway.replace('todo_v3_sync(','todo_v3_sync_epoch2(');
  for(const role of ['anon','authenticated'])assert.throws(()=>sql('SET ROLE '+role+'; '+epochGateway),/forbidden|permission denied/);
  assert.throws(()=>sql('SET ROLE service_role; '+legacyGateway),/forbidden|permission denied/);
  // Unpaged diagnostic RPC is now deliberately bounded. Preserve the
  // direct service-role equality check by traversing the real paged RPC.
  assert.ok(final.rows.length>100);
  assert.throws(()=>sql('SET ROLE service_role; '+epochGateway),SyncResponseTooLarge);
  let directAfter=null,directExpected=null;const directRows=[];
  do{
   const p=gateway(user(1),'bootstrap-page',{...ident(1),expected:directExpected,afterId:directAfter,limit:100});
   assert.equal(p.status,'ok');assert.equal(p.cursor,final.cursor);
   directRows.push(...p.rows);directExpected=p.cursor;directAfter=p.next;
   if(directAfter!==null)assert.equal(directAfter,p.rows.at(-1).id);
  }while(directAfter!==null);
  assert.deepEqual({workspaceId:w,cursor:directExpected,rows:directRows},final);
  for(const route of ['connect-account','handshake','devices','revoke','push','schedule','bootstrap','bootstrap-page','pull','ack','attachment-upload','attachment-download','epoch3-push']){
   const response=await fetch(url.href+'/'+route,{method:'POST',headers:{authorization:'Bearer one','content-type':'application/json'},body:JSON.stringify({...ident(1),cursor:final.cursor})});
   assert.equal(response.status,426,route);assert.deepEqual(await response.json(),{error:'client-upgrade-required'});
  }
  assert.deepEqual(await transports[0].bootstrap(),final);
  console.log('V3_EPOCH2_LEGACY_FENCE_OK');
  // Rollback and old-generation fence. Admin changes here are isolated fixture setup.
  sql("BEGIN; UPDATE todo_v3.devices SET revoked=true WHERE workspace_id="+q(w)+" AND device_id="+q(dev(5))+"; ROLLBACK");
  await transports[4].bootstrap();
  await transports[0].revoke(dev(5));
  await assert.rejects(transports[4].bootstrap(),/403/);
  await assert.rejects(createV3AttachmentTransport(url,ident(5),async()=>'one').download(await repos[0].find(attachment)),/403/);
  // Expired pull history resets confirmed data without erasing pending intent.
  assert.equal(sql('SELECT todo_v3.compact('+q(w)+','+final.cursor+')'),'0'); // unread reader pins the log
  sql('SELECT todo_v3.revoke_device('+[user(1),w,dev(1)].map(q).join(',')+',1,'+q(dev(7))+')',true);
  assert.equal(sql('SELECT todo_v3.compact('+q(w)+','+final.cursor+')'),final.cursor);
  const reset=await transports[0].pull('0',1);assert.equal(reset.status,'reset-required');
  // Dedicated retention fixture. The SQL maintenance role is deliberately
  // not the API-serving backend, and cannot be reached via the gateway.
  {
   const space='10000000-0000-4000-8000-000000000099';
   const ids=[dev(101),dev(102),dev(103)],scopes=ids.map(deviceId=>({workspaceId:space,deviceId,generation:'1'}));
   for(const deviceId of ids)await handshakeV3(url,{protocolVersion:1,workspaceId:space,deviceId,createWorkspace:true},async()=>'one');
   const ts=scopes.map(s=>createV3Transport(url,s,async()=>'one'));
   const listId=(await ts[0].bootstrap()).rows[0].id,leaf=id(10001),blocked=id(10002),child=id(10003),attach=id(10004),attachTask=id(10005);
   const send=(n,command,i=0)=>ts[i].push({protocolVersion:1,...scopes[i],operationId:op(n),predecessor:null,command});
   const create=(n,target,title)=>send(n,{type:'task.create',id:target,listId,title,notes:'sensitive fixture '+title,priority:0});
   const purge=(target,revision,backend=false)=>JSON.parse(sql('SELECT todo_v3.purge_task('+[space,target].map(q).join(',')+','+revision+')',backend));
   const redact=(target,limit,backend=false)=>Number(sql('SELECT todo_v3.redact_revoked_receipts('+[space,target].map(q).join(',')+','+limit+')',backend));
   await create(10001,leaf,'Leaf');await create(10002,blocked,'With child');await create(10005,attachTask,'With attachment');
   assert.throws(()=>purge(leaf,1),/invalid task retirement/);
   assert.equal((await send(10003,{type:'checklist.create',id:child,taskId:blocked,text:'retained',sortKey:'7fffffffffffffff'})).status,'accepted');
   assert.equal((await send(10004,{type:'attachment.create',id:attach,taskId:attachTask,name:'fixture.txt',size:1,sha256:'a'.repeat(64)})).status,'accepted');
   await send(10006,{type:'task.delete',id:blocked,baseRevision:'1'});
   await send(10007,{type:'task.delete',id:attachTask,baseRevision:'1'});
   assert.equal(purge(blocked,2).kind,'task-tombstone');
   assert.equal((await ts[0].bootstrap()).rows.find(r=>r.id===child).kind,'checklist-tombstone');
   assert.throws(()=>purge(attachTask,2),/blocked by references/);
   const original=await ts[0].bootstrap();
   const localStores=scopes.map(()=>sqliteFixture()),localRepos=localStores.map((s,i)=>createV3Repository(s,scopes[i]));
   const localEngines=localRepos.map((r,i)=>createSyncEngine(r,ts[i]));
   const backupStore=sqliteFixture(),backupRepo=createV3Repository(backupStore,scopes[0]);
   try{
    for(const r of localRepos)await r.bootstrap(original);
    await backupRepo.bootstrap(original);
    // One request reaches the server but the local device loses its reply.
    const edit=await localRepos[1].execute(op(10008),{type:'task.edit',id:leaf,baseRevision:'1',patch:{title:'accepted before purge'}},iso);
    const lost=await ts[1].push(edit);assert.equal(lost.status,'accepted');
    // Another offline device retains unsent intent referencing the same ID.
    const stale=await localRepos[2].execute(op(10009),{type:'task.edit',id:leaf,baseRevision:'1',patch:{notes:'offline intent'}},iso);
    const del=await send(10010,{type:'task.delete',id:leaf,baseRevision:'2'});assert.equal(del.status,'accepted');assert.equal(del.entityRevision,'3');
    assert.throws(()=>purge(leaf,2),/exact revision/);
    assert.throws(()=>purge(leaf,3,true),/forbidden|permission denied/);
    const headBefore=(await ts[0].bootstrap()).cursor;
    // Fault before final publication rolls the physical deletion and tombstone back.
    sql("CREATE FUNCTION todo_v3.fail_purge_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected purge failure'; END $$; CREATE TRIGGER fail_purge_fixture BEFORE INSERT ON todo_v3.task_tombstones FOR EACH ROW EXECUTE FUNCTION todo_v3.fail_purge_fixture()");
    assert.throws(()=>purge(leaf,3),/injected purge failure/);
    assert.equal((await ts[0].bootstrap()).cursor,headBefore);
    assert.equal((await ts[0].bootstrap()).rows.find(r=>r.id===leaf).status,'deleted');
    sql('DROP TRIGGER fail_purge_fixture ON todo_v3.task_tombstones; DROP FUNCTION todo_v3.fail_purge_fixture()');
    const retired=purge(leaf,3),head=(await ts[0].bootstrap()).cursor;
    assert.deepEqual(retired,{kind:'task-tombstone',id:leaf,workspaceId:space,revision:'4'});
    assert.deepEqual(purge(leaf,3),retired);assert.equal((await ts[0].bootstrap()).cursor,head);
    assert.equal(sql('SELECT count(*) FROM todo_v3.tasks WHERE workspace_id='+q(space)+' AND id='+q(leaf)),'0');
    assert.equal(sql('SELECT count(*) FROM todo_v3.entity_ids WHERE workspace_id='+q(space)+' AND id='+q(leaf)),'1');
    const frame=await ts[0].pull(headBefore,1);assert.deepEqual(frame.commits[0].changes,[retired]);
    const directImage=await db.bootstrap(user(1),scopes[0]);assert.deepEqual(directImage.rows.find(r=>r.id===leaf),retired);
    assert.equal((await send(10011,{type:'task.create',id:leaf,listId,title:'resurrection',notes:'',priority:0})).reason,'identity-reserved');
    assert.equal((await send(10012,{type:'task.restore',id:leaf,baseRevision:'3'})).reason,'task-not-found');
    // Lost receipt still valid after purge, and stale queued write is preserved
    // in conflict history, never used to resurrect the content.
    assert.deepEqual(await ts[1].push(edit),lost);
    for(const e of localEngines)await e.sync();
    assert.equal((await localRepos[1].status()).pending.length,0);
    assert.equal((await localRepos[2].status()).pending[0].receipt.reason,'task-not-found');
    await localRepos[2].discardRejected();
    assert.equal((await localRepos[2].conflicts())[0].operation.operationId,stale.operationId);
    for(const r of localRepos){assert.deepEqual(await r.find(leaf),retired);assert.ok(!(await r.listTrash()).some(t=>t.id===leaf))}
    // A restored old local database receives a compacted-history bootstrap.
    assert.equal(sql('SELECT todo_v3.compact('+q(space)+','+head+')'),head);
    assert.equal((await ts[0].pull(original.cursor,1)).status,'reset-required');
    await createSyncEngine(backupRepo,ts[0]).sync();assert.deepEqual(await backupRepo.find(leaf),retired);
    // Receipt content is removed only after explicit irreversible retirement.
    assert.throws(()=>redact(ids[1],10),/requires revoked device/);
    assert.throws(()=>redact(ids[1],10,true),/forbidden|permission denied/);
    await ts[0].revoke(ids[1]);assert.equal(redact(ids[1],1),1);assert.equal(redact(ids[1],1),0);
    assert.equal(sql("SELECT request::text||receipt::text||coalesce(undo_patch::text,'NULL') FROM todo_v3.receipts WHERE workspace_id="+q(space)+' AND operation_id='+q(edit.operationId)),'{}{}NULL');
    assert.equal(sql('SELECT receipts_redacted FROM todo_v3.devices WHERE workspace_id='+q(space)+' AND device_id='+q(ids[1])),'t');
    assert.throws(()=>sql('UPDATE todo_v3.devices SET revoked=false WHERE workspace_id='+q(space)+' AND device_id='+q(ids[1])),/check constraint/);
    await assert.rejects(ts[1].push(edit),/403/);
    await assert.rejects(ts[2].push({...edit,...scopes[2]}),e=>e.status===400&&e.retryable===false);
    const activeReceipt=await ts[0].push({protocolVersion:1,...scopes[0],operationId:op(10010),predecessor:null,command:{type:'task.delete',id:leaf,baseRevision:'2'}});
    assert.deepEqual(activeReceipt,del);
    assert.ok((await ts[0].bootstrap()).rows.some(r=>r.id===leaf&&r.kind==='task-tombstone'));
    console.log('V3_RETENTION_TOMBSTONE_OK cursor='+head+' active receipts preserved');
   }finally{for(const store of localStores)store.destroy();backupStore.destroy()}
  }
  {
   const space='10000000-0000-4000-8000-000000000098',scope=ident(104,space),second=ident(105,space);
   await handshakeV3(url,{protocolVersion:1,workspaceId:space,deviceId:scope.deviceId,createWorkspace:true},async()=>'one');
   await handshakeV3(url,{protocolVersion:1,workspaceId:space,deviceId:second.deviceId,createWorkspace:true},async()=>'one');
   const t=createV3Transport(url,scope,async()=>'one'),listId=(await t.bootstrap()).rows[0].id;
   const parent=id(11001),check=id(11002),rem=id(11003),field=id(11004),value=id(11005),file=id(11006),uncertain=id(11007);
   const send=(n,command)=>t.push({protocolVersion:1,...scope,operationId:op(n),predecessor:null,command});
   const accepted=async(n,c)=>{const r=await send(n,c);assert.equal(r.status,'accepted',JSON.stringify(r));return r};
   const retire=(target,revision,backend=false)=>JSON.parse(sql('SELECT todo_v3.retire_attachment('+[space,target].map(q).join(',')+','+revision+')',backend));
   const purge=(target,revision)=>JSON.parse(sql('SELECT todo_v3.purge_task('+[space,target].map(q).join(',')+','+revision+')'));
   const pending=()=>JSON.parse(sql('SELECT todo_v3.pending_attachment_gc('+q(space)+',100)'));
   const complete=(job)=>sql('SELECT todo_v3.complete_attachment_gc('+[space,job.id,job.sha256].map(q).join(',')+')');
   const hash=actualSha;
   await accepted(11001,{type:'task.create',id:parent,listId,title:'Children',notes:'',priority:0});
   await accepted(11002,{type:'checklist.create',id:check,taskId:parent,text:'check',sortKey:'7fffffffffffffff'});
   const aCheck=id(11980),bCheck=id(11981),rank='80000000ffffffff';
   const appended=await accepted(11980,{type:'checklist.append',id:aCheck,taskId:parent,text:'append',sortKey:rank});
   const t2=createV3Transport(url,second,async()=>'one');
   const raced=await t2.push({protocolVersion:1,...second,operationId:op(11981),predecessor:null,command:{type:'checklist.append',id:bCheck,taskId:parent,text:'raced',sortKey:rank}});
   assert.equal(raced.reason,'checklist-append-conflict');assert.ok(!(await t.bootstrap()).rows.some(r=>r.id===bCheck));
   const wrong=await send(11982,{type:'checklist.delete',id:aCheck,taskId:parent,baseRevision:'2'});assert.equal(wrong.reason,'revision-conflict');
   const delCommand={type:'checklist.delete',id:aCheck,taskId:parent,baseRevision:'1'};
   const deletedCheck=await accepted(11983,delCommand);assert.deepEqual(await send(11983,delCommand),deletedCheck);
   const tomb=(await t.bootstrap()).rows.find(r=>r.id===aCheck);
   assert.deepEqual(tomb,{kind:'checklist-tombstone',id:aCheck,workspaceId:space,revision:'2'});
   assert.equal((await send(11984,{type:'checklist.create',id:aCheck,taskId:parent,text:'resurrect',sortKey:rank})).reason,'identity-reserved');
   console.log('V3_CHECKLIST_LIFECYCLE_OK');
   const orderA=id(12401),orderB=id(12402),orderC=id(12403);
   await accepted(12401,{type:'checklist.create',id:orderA,taskId:parent,text:'A',sortKey:'8000000100000000'});
   await accepted(12402,{type:'checklist.create',id:orderB,taskId:parent,text:'B',sortKey:'8000000200000000'});
   const window={type:'checklist.reorderWindow',id:parent,baseRevision:'1',left:{id:check,baseRevision:'1',sortKey:'7fffffffffffffff'},right:null,members:[{id:orderB,baseRevision:'1',sortKey:'9000000000000000'},{id:orderA,baseRevision:'1',sortKey:'a000000000000000'}]};
   await accepted(12403,{type:'checklist.create',id:orderC,taskId:parent,text:'C',sortKey:'8000000300000000'});
   assert.equal((await send(12404,window)).reason,'checklist-window-conflict');
   const validWindow={...window,right:{id:orderC,baseRevision:'1',sortKey:'8000000300000000'},members:[{id:orderB,baseRevision:'1',sortKey:'8000000000000000'},{id:orderA,baseRevision:'1',sortKey:'8000000100000001'}]};
   const windowReceipt=await accepted(12405,validWindow);
   assert.deepEqual(await send(12405,validWindow),windowReceipt);
   const reordered=(await t.bootstrap()).rows.filter(r=>r.kind==='checklist'&&r.taskId===parent).sort((a,b)=>a.sortKey.localeCompare(b.sortKey));
   assert.deepEqual(reordered.map(r=>r.id),[check,orderB,orderA,orderC]);
   for(const [n,target,revision] of [[12406,orderA,'2'],[12407,orderB,'2'],[12408,orderC,'1']])await accepted(n,{type:'checklist.delete',id:target,taskId:parent,baseRevision:revision});
   console.log('V3_CHECKLIST_WINDOW_OK');


   await accepted(11003,{type:'reminder.create',id:rem,taskId:parent,when:{kind:'floating',dateTime:'2026-12-06T09:00'}});
   await accepted(11004,{type:'field.create',id:field,listId,name:'Field',fieldType:'text',options:[]});
   await accepted(11005,{type:'field-value.create',id:value,taskId:parent,fieldId:field,fieldRevision:'1',value:'retained'});
   await accepted(11006,{type:'attachment.create',id:file,taskId:parent,name:'hello.txt',size:5,sha256:hash});
   await accepted(11007,{type:'attachment.create',id:uncertain,taskId:parent,name:'uncertain.txt',size:5,sha256:hash});
   const local=sqliteFixture(),repo=createV3Repository(local,scope),oldImage=await t.bootstrap();
   try{
    await repo.bootstrap(oldImage);
    const ft=createV3AttachmentTransport(url,scope,async()=>'one');
    const a=oldImage.rows.find(r=>r.id===file),u=oldImage.rows.find(r=>r.id===uncertain);
    // A provider write pauses after writing bytes, while archive + retirement
    // races with it. The reservation is visible in PostgreSQL and blocks GC.
    afterObjectWrite=async()=>{
     await accepted(11008,{type:'attachment.archive',id:file,baseRevision:'1',archived:true});
     assert.throws(()=>retire(file,2),/blocked by upload reservation/);
     assert.deepEqual(pending(),[]);
    };
    await assert.rejects(ft.upload(a,new Blob(['hello'])),/403/);
    assert.equal(sql('SELECT count(*) FROM todo_v3.attachment_uploads WHERE workspace_id='+q(space)),'0');
    assert.throws(()=>retire(file,2,true),/forbidden|permission denied/);
    // Ambiguous storage failure retains the fence instead of expiring it.
    afterObjectWrite=()=>{throw Error('ambiguous provider reply')};
    await assert.rejects(ft.upload(u,new Blob(['hello'])),/503/);
    await accepted(11009,{type:'attachment.archive',id:uncertain,baseRevision:'1',archived:true});
    assert.throws(()=>retire(uncertain,2),/blocked by upload reservation/);
    assert.equal(sql('SELECT count(*) FROM todo_v3.attachment_uploads WHERE workspace_id='+q(space)),'1');
    assert.deepEqual(pending(),[]);
    // Reconciliation is a fixture-only operator action after confirming the
    // synthetic provider has no in-flight write. Never time-expire this fence.
    sql('DELETE FROM todo_v3.attachment_uploads WHERE workspace_id='+q(space)+' AND attachment_id='+q(uncertain));
    const aMark=retire(file,2),uMark=retire(uncertain,2);
    assert.equal(aMark.kind,'attachment-tombstone');assert.deepEqual(retire(file,2),aMark);
    assert.equal(pending().length,2);
    await assert.rejects(ft.upload(a,new Blob(['hello'])),/403/);
    assert.equal((await send(11010,{type:'attachment.archive',id:file,baseRevision:'2',archived:false})).reason,'attachment-not-found');
    await accepted(11011,{type:'task.delete',id:parent,baseRevision:'1'});
    const pre=(await t.bootstrap()).cursor;
    // Fault after child marker insertion must roll back parent and children.
    sql("CREATE FUNCTION todo_v3.fail_child_purge_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected child purge failure'; END $$; CREATE TRIGGER fail_child_purge_fixture BEFORE INSERT ON todo_v3.task_tombstones FOR EACH ROW EXECUTE FUNCTION todo_v3.fail_child_purge_fixture()");
    assert.throws(()=>purge(parent,2),/injected child purge failure/);
    assert.equal((await t.bootstrap()).cursor,pre);
    assert.equal((await t.bootstrap()).rows.find(r=>r.id===check).kind,'checklist');
    sql('DROP TRIGGER fail_child_purge_fixture ON todo_v3.task_tombstones; DROP FUNCTION todo_v3.fail_child_purge_fixture()');
    const pMark=purge(parent,2),frame=(await t.pull(pre,1)).commits[0];
    assert.equal(frame.changes.length,4);assert.deepEqual(frame.changes[0],pMark);
    assert.deepEqual(new Set(frame.changes.map(r=>r.kind)),new Set(['task-tombstone','checklist-tombstone','reminder-tombstone','field-value-tombstone']));
    await createSyncEngine(repo,t).sync();assert.equal((await repo.find(check)).kind,'checklist-tombstone');assert.equal((await repo.find(rem)).kind,'reminder-tombstone');assert.equal((await repo.find(value)).kind,'field-value-tombstone');
    assert.equal((await repo.listChildren(parent,'checklist')).length,0);assert.equal((await repo.find(field)).kind,'field');
    assert.deepEqual(sorted(await repo.list()),sorted((await t.bootstrap()).rows));
    // Archived/retired objects still consume their reservation until
    // deletion is acknowledged; a retired manifest cannot create free quota.
    const quotaTask=id(11008),quotaFile=id(11009);
    await accepted(11012,{type:'task.create',id:quotaTask,listId,title:'Quota',notes:'',priority:0});
    for(let i=0;i<4;i++)await accepted(11020+i,{type:'attachment.create',id:id(11100+i),taskId:quotaTask,name:'quota.bin',size:10485760,sha256:hash});
    const quotaCommand={type:'attachment.create',id:quotaFile,taskId:quotaTask,name:'quota.bin',size:10485760,sha256:hash};
    assert.equal((await send(11024,quotaCommand)).reason,'attachment-quota');
    assert.throws(()=>sql('SELECT todo_v3.pending_attachment_gc('+q(space)+',20)',true),/forbidden|permission denied/);
    assert.throws(()=>sql('SELECT todo_v3.complete_attachment_gc('+[space,file,hash].map(q).join(',')+')',true),/forbidden|permission denied/);
    // Run the exact immutable GC job through the isolated object provider.
    // A crash between deletion and acknowledgement is safely retryable.
    const job=pending()[0],key=space+'/'+job.id+'/'+job.sha256;
    assert.ok(objectFixture.has(key));objectFixture.delete(key);assert.equal(pending().length,2);
    const queue={async pending(){return pending()},async complete(j){complete(j)}},objects={async removeIfPresent(k){objectFixture.delete(k)},async exists(k){return objectFixture.has(k)}};
    assert.deepEqual(await collectRetiredAttachments(space,queue,objects),{examined:2,completed:2,failed:0});
    assert.deepEqual(pending(),[]);complete(job);
    await accepted(11025,quotaCommand);
    await createSyncEngine(repo,t).sync();
    assert.throws(()=>sql('SELECT todo_v3.complete_attachment_gc('+[space,job.id,'0'.repeat(64)].map(q).join(',')+')'),/unknown gc identity/);
    assert.deepEqual(sorted(await repo.list()),sorted((await db.bootstrap(user(1),scope)).rows));
    const tokens=Array.from({length:17},(_,i)=>op(12000+i));
    const begin=token=>pgJson('SELECT todo_v3.begin_attachment_upload('+[user(1),space,scope.deviceId].map(q).join(',')+',1,'+[quotaFile,token].map(q).join(',')+')');
    const finish=(device,token)=>sql('SELECT todo_v3.finish_attachment_upload('+[user(1),space,device].map(q).join(',')+',1,'+[quotaFile,token].map(q).join(',')+')',true);
    for(const token of tokens.slice(0,16))assert.equal(begin(token).id,quotaFile);
    assert.throws(()=>begin(tokens[16]),/reservations exhausted/);
    finish(second.deviceId,tokens[0]);assert.throws(()=>begin(tokens[16]),/reservations exhausted/);
    finish(scope.deviceId,tokens[0]);assert.equal(begin(tokens[16]).id,quotaFile);
    for(const token of tokens)finish(scope.deviceId,token);
    assert.equal(sql('SELECT count(*) FROM todo_v3.attachment_uploads WHERE workspace_id='+q(space)),'0');
    console.log('V3_CHILD_RETIREMENT_ATTACHMENT_GC_OK');
   }finally{local.destroy()}
  }
  // Generic mixed transactions, using the same existing public push route.
  {
   const space='10000000-0000-4000-8000-000000000097',a=ident(106,space),b=ident(107,space);
   for(const s of [a,b])await handshakeV3(url,{protocolVersion:1,workspaceId:space,deviceId:s.deviceId,createWorkspace:true},async()=>'one');
   const t=createV3Transport(url,a,async()=>'one'),remote=createV3Transport(url,b,async()=>'one');
   const ls=id(13001),task=id(13002),check=id(13003),habit=id(13004),checkin=id(13005);
   const members=[{type:'list.create',id:ls,name:'Atomic project'},{type:'task.create',id:task,listId:ls,title:'Atomic task',notes:'',priority:0},{type:'checklist.create',id:check,taskId:task,text:'Check',sortKey:'7fffffffffffffff'},{type:'habit.create',id:habit,name:'Habit',mode:'binary',target:1,unit:''},{type:'habit.checkin',id:checkin,habitId:habit,day:'2026-12-06',amount:1}];
   const command={type:'transaction.apply',id:ls,commands:members};
   const request=(n,command,scope=a)=>({protocolVersion:1,...scope,operationId:op(n),predecessor:null,command});
   const store=sqliteFixture(),repo=createV3Repository(store,a);
   try{
    await repo.bootstrap(await t.bootstrap());
    const initialHead=(await t.bootstrap()).cursor,staged=await repo.execute(op(13001),command,iso);
    // Failed member after preceding successful SQL writes must roll back every
    // entity, the operation receipt and the head (transient failure).
    sql("CREATE FUNCTION todo_v3.fail_mixed_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected mixed failure'; END $$; CREATE TRIGGER fail_mixed_fixture BEFORE INSERT ON todo_v3.checkins FOR EACH ROW EXECUTE FUNCTION todo_v3.fail_mixed_fixture()");
    await assert.rejects(t.push(staged),/503/);
    assert.equal((await t.bootstrap()).cursor,initialHead);
    assert.equal((await t.bootstrap()).rows.some(r=>r.id===ls),false);
    assert.equal(sql('SELECT count(*) FROM todo_v3.receipts WHERE workspace_id='+q(space)),'0');
    sql('DROP TRIGGER fail_mixed_fixture ON todo_v3.checkins; DROP FUNCTION todo_v3.fail_mixed_fixture()');
    // Lost reply: server committed exactly once, local persisted outbox retries.
    const receipt=await t.push(staged);
    assert.equal(receipt.status,'accepted');assert.equal(BigInt(receipt.cursor),BigInt(initialHead)+1n);
    assert.deepEqual(await t.push(staged),receipt);
    const page=await t.pull(initialHead,1);
    assert.equal(page.commits.length,1);assert.equal(page.commits[0].changes.length,5);
    assert.equal(sql('SELECT count(*) FROM todo_v3.receipts WHERE workspace_id='+q(space)),'1');
    await assert.rejects(t.push({...staged,command:{...command,commands:[{...members[0],name:'Changed'},...members.slice(1)]}}),e=>e.status===400);
    store.close();store.reopen();await createSyncEngine(repo,t).sync();
    assert.equal((await repo.status()).pending.length,0);
    assert.deepEqual(sorted(await repo.list()),sorted((await t.bootstrap()).rows));
    // Remote conflict late in the batch must persist exactly one terminal
    // receipt while rolling back earlier writes.
    const tag=id(13006),bad={type:'transaction.apply',id:tag,commands:[{type:'tag.create',id:tag,name:'Rollback'},{type:'task.edit',id:task,baseRevision:'1',patch:{title:'Mine'}}]};
    const pending=await repo.execute(op(13002),bad,iso);
    assert.equal((await remote.push(request(13003,{type:'task.edit',id:task,baseRevision:'1',patch:{title:'Theirs'}},b))).status,'accepted');
    const head=(await t.bootstrap()).cursor;
    const rejected=await t.push(pending);assert.equal(rejected.status,'conflict');assert.equal(rejected.cursor,head);
    assert.equal((await t.bootstrap()).rows.some(r=>r.id===tag),false);
    assert.equal((await t.bootstrap()).cursor,head);assert.deepEqual(await t.push(pending),rejected);
    await createSyncEngine(repo,t).sync();assert.equal((await repo.status()).pending[0].receipt.status,'conflict');
    await repo.discardRejected();assert.equal((await repo.conflicts())[0].operation.operationId,pending.operationId);
    // All-no-op mixed transaction records a receipt without allocating a frame.
    const noop=request(13004,{type:'transaction.apply',id:ls,commands:[{type:'catalog.rename',id:ls,baseRevision:'1',name:'Atomic project'},{type:'task.edit',id:task,baseRevision:'2',patch:{title:'Theirs'}}]});
    assert.equal((await t.push(noop)).cursor,head);assert.equal((await t.bootstrap()).cursor,head);
    // Malformed/nested payload fails closed at HTTP and database boundaries.
    const malformed=request(13005,{type:'transaction.apply',id:ls,commands:[members[0],members[0]]});
    assert.throws(()=>t.push(malformed),/duplicate transaction target/);
    const raw=await fetch(url.href+'/epoch2-push',{method:'POST',headers:{authorization:'Bearer one','content-type':'application/json'},body:JSON.stringify(malformed)});
    assert.equal(raw.status,400);
    assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(malformed))+'::jsonb)',true),/invalid transaction member/);
    assert.equal((await t.bootstrap()).cursor,head);
    const unauthorized=createV3Transport(url,a,async()=>'two');
    await assert.rejects(unauthorized.push(request(13006,command)),/403/);
    // One-row strict composite patch: stale unrelated remote notes must
    // conflict, instead of field-merging part of the user's transaction.
    const exactPatch=request(13007,{type:'task.patch',id:task,baseRevision:'2',patch:{title:'Composite',priority:3,start:{kind:'date',date:'2026-12-07'},deadline:{kind:'date',date:'2026-12-08'},durationMinutes:80,points:11}});
    const patchReceipt=await t.push(exactPatch);assert.equal(patchReceipt.status,'accepted');assert.equal(patchReceipt.entityRevision,'3');
    assert.deepEqual(await t.push(exactPatch),patchReceipt);
    const patchFrame=(await t.pull(head,1)).commits[0];assert.equal(patchFrame.changes.length,1);const row=patchFrame.changes[0];
    assert.deepEqual(row.start,exactPatch.command.patch.start);assert.equal(row.points,11);assert.equal(row.priority,3);assert.equal(row.durationMinutes,80);
    const afterRemote=await remote.push(request(13008,{type:'task.edit',id:task,baseRevision:'3',patch:{notes:'Remote note'}},b));assert.equal(afterRemote.entityRevision,'4');
    const stale=await t.push(request(13009,{type:'task.patch',id:task,baseRevision:'3',patch:{priority:1,start:null}}));assert.equal(stale.status,'conflict');assert.equal(stale.cursor,afterRemote.cursor);
    const unchanged=(await t.bootstrap()).rows.find(r=>r.id===task);assert.equal(unchanged.priority,3);assert.deepEqual(unchanged.start,row.start);assert.equal(unchanged.notes,'Remote note');
    const clear=await t.push(request(13010,{type:'task.patch',id:task,baseRevision:'4',patch:{start:null,deadline:null}}));assert.equal(clear.entityRevision,'5');
    const cleared=(await t.bootstrap()).rows.find(r=>r.id===task);assert.equal(cleared.start,null);assert.equal(cleared.deadline,null);assert.equal(cleared.notes,'Remote note');
    const noChange=await t.push(request(13011,{type:'task.patch',id:task,baseRevision:'5',patch:{start:null,priority:3}}));assert.equal(noChange.cursor,clear.cursor);assert.equal(noChange.entityRevision,'5');
    // Field-level edit remains supported, but stamps must reflect the
    // earlier composite update.
    const oldPriority=await t.push(request(13012,{type:'task.edit',id:task,baseRevision:'2',patch:{priority:1}}));assert.equal(oldPriority.status,'conflict');
    const malformedPatch=request(13013,{type:'task.patch',id:task,baseRevision:'5',patch:{status:'completed'}});
    assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(malformedPatch))+'::jsonb)',true),/invalid task patch/);
    assert.equal((await t.bootstrap()).cursor,clear.cursor);
    const progress=await t.push(request(13014,{type:'task.patch',id:task,baseRevision:'5',patch:{manualProgress:100}}));
    assert.equal(progress.status,'accepted');assert.equal(progress.entityRevision,'6');
    const work=(await t.bootstrap()).rows.find(r=>r.id===task);
    assert.equal(work.manualProgress,100);assert.equal(work.status,'pending');assert.equal(work.completedAt,null);
    const invalidProgress=request(13015,{type:'task.patch',id:task,baseRevision:'6',patch:{manualProgress:101}});
    assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(invalidProgress))+'::jsonb)',true),/integer out of range/);
    const complete=await t.push(request(13016,{type:'task.complete',id:task,baseRevision:'6'}));assert.equal(complete.entityRevision,'7');
    const blocked=await t.push(request(13017,{type:'task.patch',id:task,baseRevision:'7',patch:{manualProgress:null}}));assert.equal(blocked.status,'conflict');assert.equal(blocked.cursor,complete.cursor);
    assert.equal((await t.push(request(13018,{type:'task.reopen',id:task,baseRevision:'7'}))).entityRevision,'8');
    const clearedProgress=await t.push(request(13019,{type:'task.patch',id:task,baseRevision:'8',patch:{manualProgress:null}}));assert.equal(clearedProgress.entityRevision,'9');
    assert.equal(Object.hasOwn((await t.bootstrap()).rows.find(r=>r.id===task),'manualProgress'),false);
    {
    const custom={id:'custom:'+id(13020),name:'Reviewing',stage:'doing',color:'#6784da'},config={rows:[custom],defaultId:null};
    const configure=await t.push(request(13020,{type:'list.statusConfig',id:ls,baseRevision:'1',config,members:[]}));assert.equal(configure.entityRevision,'2');
    const bind=await t.push(request(13021,{type:'task.stage',id:task,baseRevision:'9',listRevision:'2',value:custom.id}));assert.equal(bind.entityRevision,'10');
    const bound=(await t.bootstrap()).rows.find(r=>r.id===task);assert.equal(bound.status,'pending');assert.equal(bound.stage,'doing');assert.equal(bound.customStage.id,custom.id);
    const rejected=await t.push(request(13022,{type:'list.statusConfig',id:ls,baseRevision:'2',config:{rows:[],defaultId:null},members:[]}));assert.equal(rejected.status,'conflict');assert.equal(rejected.cursor,bind.cursor);
    const migration=request(13023,{type:'list.statusConfig',id:ls,baseRevision:'2',config:{rows:[],defaultId:null},members:[{id:task,baseRevision:'10'}]});
    const migrated=await t.push(migration);assert.equal(migrated.entityRevision,'3');
    const frame=(await t.pull(bind.cursor,1)).commits[0];assert.equal(frame.changes.length,2);
    const reverted=frame.changes.find(r=>r.id===task);assert.equal(reverted.customStage,undefined);assert.equal(reverted.stage,'doing');assert.equal(reverted.revision,'11');assert.equal(reverted.status,'pending');
    assert.deepEqual(await t.push(migration),migrated);
    console.log('V3_CUSTOM_STATUS_MIGRATION_OK');
    const plan={minutes:75,segments:[{id:id(13024),dateTime:'2026-12-06T23:30',minutes:90}],locked:true};
    const planned=await t.push(request(13024,{type:'task.plan',id:task,baseRevision:'11',plan}));assert.equal(planned.entityRevision,'12');
    const stalePlan=await remote.push(request(13025,{type:'task.patch',id:task,baseRevision:'12',patch:{start:{kind:'date',date:'2026-12-07'},title:'Must not change'}},b));assert.equal(stalePlan.reason,'plan-locked');assert.equal(stalePlan.cursor,planned.cursor);
    const lockedEdit=await t.push(request(13026,{type:'task.plan',id:task,baseRevision:'12',plan:{...plan,locked:false,minutes:80}}));assert.equal(lockedEdit.reason,'plan-locked');
    const estimate=await t.push(request(13027,{type:'task.patch',id:task,baseRevision:'12',patch:{durationMinutes:120}}));assert.equal(estimate.entityRevision,'13');
    let planRow=(await t.bootstrap()).rows.find(r=>r.id===task);assert.equal(planRow.durationMinutes,120);assert.deepEqual(planRow.plan,plan);assert.equal(planRow.title,'Composite');
    const unlock=await t.push(request(13028,{type:'task.plan',id:task,baseRevision:'13',plan:{...plan,locked:false}}));assert.equal(unlock.entityRevision,'14');
    const clearPlan=await t.push(request(13029,{type:'task.plan',id:task,baseRevision:'14',plan:null}));assert.equal(clearPlan.entityRevision,'15');
    planRow=(await t.bootstrap()).rows.find(r=>r.id===task);assert.equal(planRow.plan,undefined);assert.equal(planRow.durationMinutes,120);
    console.log('V3_PLAN_LOCK_OK');
    const splitPlan={minutes:45,segments:[{id:id(13030),dateTime:'2026-12-08T09:00',minutes:75}],locked:false};
    const composite=request(13030,{type:'task.plan',id:task,baseRevision:'15',start:{kind:'floating',dateTime:'2026-12-07T09:00'},plan:splitPlan});
    const compound=await t.push(composite);assert.equal(compound.entityRevision,'16');assert.deepEqual(await t.push(composite),compound);
    const compoundFrame=(await t.pull(clearPlan.cursor,1)).commits[0];assert.equal(compoundFrame.changes.length,1);
    assert.deepEqual(compoundFrame.changes[0].start,composite.command.start);assert.deepEqual(compoundFrame.changes[0].plan,splitPlan);assert.equal(compoundFrame.changes[0].durationMinutes,120);
    const compoundLock=await t.push(request(13031,{type:'task.plan',id:task,baseRevision:'16',plan:{...splitPlan,locked:true}}));assert.equal(compoundLock.entityRevision,'17');
    const bypass=await remote.push(request(13032,{type:'task.plan',id:task,baseRevision:'17',plan:splitPlan,start:{kind:'floating',dateTime:'2026-12-07T10:00'}},b));assert.equal(bypass.reason,'plan-locked');assert.equal(bypass.cursor,compoundLock.cursor);
    const malformed=request(13033,{type:'task.plan',id:task,baseRevision:'17',plan:splitPlan,start:{kind:'date',date:'2026-12-07'}});
    assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(malformed))+'::jsonb)',true),/invalid task plan/);
    console.log('V3_COMPOUND_PLAN_OK');


    }
    console.log('V3_MANUAL_PROGRESS_OK');
    console.log('V3_STRICT_TASK_PATCH_OK');
    console.log('V3_MIXED_TRANSACTION_OK');
   }finally{store.destroy()}
  }
  // Automatic rules are server-owned maintenance, not local speculative
  // commands. Compare both date implementations and run isolated devices.
  {
   const {occursOn,defaultRecurrenceOptions,effectiveRecurrenceDay}=await import('../../src/core/v3/recurrence.ts');
   const {shiftDay}=await import('../../src/core/civil-date.ts');
   const defaults=defaultRecurrenceOptions('UTC'),rules=[
    {frequency:'daily',interval:3,startsOn:'2024-01-31',endsOn:'2024-04-10',options:{...defaults,excludedDays:['2024-02-03']}},
    {frequency:'weekly',interval:2,startsOn:'2024-01-31',endsOn:null},
    {frequency:'monthly',interval:1,startsOn:'2024-01-31',endsOn:null},
    {frequency:'workdays',interval:2,startsOn:'2024-01-31',endsOn:null},
    {frequency:'weekdays',interval:2,startsOn:'2024-01-31',endsOn:null,options:{...defaults,weekdays:[0,3,5]}},
    {frequency:'monthly-rule',interval:1,startsOn:'2024-01-01',endsOn:null,options:{...defaults,monthlyRule:{mode:'weekday',ordinal:5,weekday:1}}},
    {frequency:'monthly-rule',interval:1,startsOn:'2024-01-01',endsOn:null,options:{...defaults,monthlyRule:{mode:'last-day',ordinal:2}}},
    {frequency:'completion',interval:3,startsOn:'2024-01-31',endsOn:null}
   ];
   const candidates=rules.flatMap(rule=>Array.from({length:150},(_,i)=>({rule,day:shiftDay('2024-01-01',i)})));
   // Avoid ARG_MAX: send compact per-rule date series, then compare booleans.
   for(const rule of rules){
    const dates=candidates.filter(c=>c.rule===rule);
    const opts=rule.options?q(JSON.stringify(rule.options))+'::jsonb':'NULL';
    const matches=JSON.parse(sql("SELECT jsonb_agg(todo_v3.occurs_on("+[q(rule.frequency),rule.interval,q(rule.startsOn)+'::date',rule.endsOn?q(rule.endsOn)+'::date':'NULL',"day::date",opts].join(',')+") ORDER BY day) FROM generate_series(DATE '2024-01-01',DATE '2024-05-29',interval '1 day') day"));
    assert.deepEqual(matches,dates.map(c=>occursOn(rule,c.day)));
   }
   const {inheritedPeriod}=await import('../../src/core/v3/period-inheritance.ts');
   for(const [length,anchor] of [[3,'2024-02-28'],[3660,'2026-01-01'],[1,'9998-12-31'],[2,'9998-12-31'],[4,'2026-12-30']]){
    const actual=sql(`SELECT coalesce(todo_v3.inherited_period(${length},${q(anchor)}::date),'null'::jsonb)`);
    assert.deepEqual(JSON.parse(actual),inheritedPeriod(length,anchor)??null);
   }
   for(const [stamp,zone,reset] of [['2026-12-05T18:59:00Z','Asia/Tokyo','04:00'],['2026-12-05T19:00:00Z','Asia/Tokyo','04:00'],['2026-03-08T06:59:00Z','America/New_York','02:30'],['2026-03-08T07:00:00Z','America/New_York','02:30'],['2026-11-01T06:45:00Z','America/New_York','02:30']]){
    const options={timeZone:zone,reset};
    assert.equal(sql('SELECT todo_v3.effective_series_day('+q(stamp)+'::timestamptz,'+q(JSON.stringify(options))+'::jsonb)'),effectiveRecurrenceDay(new Date(stamp),options));
   }
   const space='10000000-0000-4000-8000-000000000150',a=ident(150,space),b=ident(151,space);
   for(const s of [a,b])await handshakeV3(url,{protocolVersion:1,workspaceId:space,deviceId:s.deviceId,createWorkspace:true},async()=>'one');
   const t=createV3Transport(url,a,async()=>'one'),otherDevice=createV3Transport(url,b,async()=>'one');
   const store=sqliteFixture();try{
    const repo=createV3Repository(store,a);await repo.bootstrap(await t.bootstrap());
    const ls=(await repo.listCatalog('list'))[0].id,day=sql("SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date");
    const start=shiftDay(day,-32),last=shiftDay(day,-1),exclude=shiftDay(start,1);
    const base={type:'series.create',listId:ls,frequency:'daily',interval:1,startsOn:start,endsOn:last,title:'Backlog fixture',notes:'',priority:0};
    const keep={...base,id:id(15001),periodDays:3,options:{...defaults,automatic:true,excludedDays:[exclude]}};
    const skip={...base,id:id(15002),periodDays:1,title:'Skip fixture',endsOn:shiftDay(day,3),options:{...defaults,automatic:true,miss:'skip'}};
    const chain={...base,id:id(15003),periodDays:4,title:'Completion initial fixture',frequency:'completion',startsOn:shiftDay(day,-3),endsOn:shiftDay(day,3),options:{...defaults,automatic:true}};
    for(const [i,c] of [keep,skip,chain].entries())assert.equal((await t.push({protocolVersion:1,...a,operationId:op(15000+i),predecessor:null,command:c})).status,'accepted');
    const invalid={...keep,id:id(15004),options:{...keep.options,weekdays:[1]}};
    const malformed={protocolVersion:1,...a,operationId:op(15004),predecessor:null,command:invalid};
    assert.throws(()=>sql('SELECT todo_v3.push('+q(user(1))+','+q(JSON.stringify(malformed))+'::jsonb)',true),/invalid series rule/);
    const head=(await t.bootstrap()).cursor;
    // Failure after a generated task insert must roll back both task rows
    // and the internal schedule cursor, leaving the visible head unchanged.
    sql("CREATE FUNCTION todo_v3.fail_schedule_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.series_id="+q(keep.id)+"::uuid THEN RAISE EXCEPTION 'injected auto failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_schedule_fixture AFTER INSERT ON todo_v3.tasks FOR EACH ROW EXECUTE FUNCTION todo_v3.fail_schedule_fixture()");
    await assert.rejects(t.schedule(),/503/);
    assert.equal((await t.bootstrap()).cursor,head);
    assert.equal(sql('SELECT auto_next_day FROM todo_v3.series WHERE workspace_id='+q(space)+' AND id='+q(keep.id)),start);
    sql('DROP TRIGGER fail_schedule_fixture ON todo_v3.tasks; DROP FUNCTION todo_v3.fail_schedule_fixture()');
    // True independent PostgreSQL connections contend on the workspace lock.
    const runSchedule=async s=>{
     const statement='BEGIN; SET ROLE todo_v3_backend; SELECT todo_v3.schedule_due('+[user(1),space,s.deviceId].map(q).join(',')+',1); SELECT pg_sleep(0.05); COMMIT';
     const {stdout}=await promisify(execFile)('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8',timeout:10000});
     return JSON.parse(stdout.split('\n').find(line=>line.startsWith('{')));
    };
    const results=await Promise.all([runSchedule(a),runSchedule(b)]);assert.ok(results.every(r=>r.created<=20&&r.examined<=140));
    // Drain remaining bounded backlog and receive actual authoritative rows.
    const engine=createSyncEngine(repo,t);
    for(let i=0;i<5;i++)await engine.sync();
    const image=await t.bootstrap(),tasks=image.rows.filter(r=>r.kind==='task');
    assert.equal(tasks.filter(r=>r.occurrence?.seriesId===keep.id).length,31);
    assert.deepEqual(tasks.filter(r=>r.occurrence?.seriesId===keep.id).map(r=>r.occurrence.day).sort(),Array.from({length:32},(_,i)=>shiftDay(start,i)).filter(d=>d!==exclude));
    assert.deepEqual(tasks.filter(r=>r.occurrence?.seriesId===skip.id).map(r=>r.occurrence.day),[day]);
    assert.deepEqual(tasks.filter(r=>r.occurrence?.seriesId===chain.id).map(r=>r.occurrence.day),[chain.startsOn]);
    for(const r of tasks){const length=r.occurrence.seriesId===keep.id?3:r.occurrence.seriesId===skip.id?1:4;assert.deepEqual(r.taskPeriod,{start:r.occurrence.day,end:shiftDay(r.occurrence.day,length-1)})}
    assert.equal(new Set(tasks.map(r=>r.id)).size,tasks.length);
    assert.deepEqual(sorted(await repo.list()),sorted(image.rows));
    const quiet=await t.schedule();assert.deepEqual(quiet,{created:0,examined:0});assert.equal((await t.bootstrap()).cursor,image.cursor);
    // Deleting an instance is not permission to re-create it. Reset the
    // rule's schedule position by editing its exceptions; identity wins.
    const removed=tasks.find(r=>r.occurrence?.seriesId===keep.id);
    assert.equal((await t.push({protocolVersion:1,...a,operationId:op(15010),predecessor:null,command:{type:'task.delete',id:removed.id,baseRevision:removed.revision}})).status,'accepted');
    const {type:_type,id:keepId,...fields}=keep;
    const edit={type:'series.edit',id:keepId,baseRevision:'1',...fields,archived:false,options:{...keep.options,excludedDays:[]}};
    assert.equal((await t.push({protocolVersion:1,...a,operationId:op(15011),predecessor:null,command:edit})).status,'accepted');
    for(let i=0;i<4;i++)await engine.sync();
    const updated=(await t.bootstrap()).rows.filter(r=>r.kind==='task'&&r.occurrence?.seriesId===keep.id);
    assert.equal(updated.length,32);assert.equal(updated.find(r=>r.id===removed.id).status,'deleted');assert.equal(updated.filter(r=>r.occurrence.day===exclude).length,1);
    // Scheduler uses verified member/device scope; no client clock or target.
    await assert.rejects(createV3Transport(url,a,async()=>'two').schedule(),/403/);
    const raw=await fetch(url.href+'/epoch2-schedule',{method:'POST',headers:{authorization:'Bearer one','content-type':'application/json'},body:JSON.stringify({...a,day:'2099-01-01'})});assert.equal(raw.status,400);
    assert.throws(()=>sql('SET ROLE authenticated; SELECT * FROM todo_v3.series'),/forbidden|permission denied/);
    await t.revoke(b.deviceId);await assert.rejects(otherDevice.schedule(),/403/);
    console.log('V3_AUTOMATIC_RECURRENCE_OK parity=1200 created='+tasks.length+' bounded-retry-rollback-concurrency');
   }finally{store.destroy()}
  }
  // Default personal workspace provisioning is serialized even when
  // two independent SQL connections register simultaneously.
  {
   const provision=async device=>{
    const statement='BEGIN; SET ROLE todo_v3_backend; SELECT todo_v3.connect_account('+[user(1),device].map(q).join(',')+'); SELECT pg_sleep(0.1); COMMIT';
    const {stdout}=await promisify(execFile)('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8',timeout:10000});
    return JSON.parse(stdout.split('\n').find(line=>line.startsWith('{')));
   };
   const [a,b]=await Promise.all([provision(dev(108)),provision(dev(109))]);
   assert.equal(a.workspaceId,b.workspaceId);assert.notEqual(a.deviceId,b.deviceId);assert.equal(a.owner,user(1));assert.equal(b.owner,user(1));
   const otherAccount=await connectV3Account(url,user(2),dev(110),async()=>'two');
   assert.notEqual(otherAccount.workspaceId,a.workspaceId);
   assert.equal(sql('SELECT count(*) FROM todo_v3.personal_workspaces'),'2');
   const scope={workspaceId:a.workspaceId,deviceId:a.deviceId,generation:a.generation},remote=createV3Transport(url,scope,async()=>'one');
   assert.equal((await remote.bootstrap()).rows.length,1);
   assert.deepEqual(await connectV3Account(url,user(1),dev(108),async()=>'one'),scope);
   const roster=await remote.devices(null,1);assert.equal(roster.rows.length,1);assert.ok(roster.next);assert.equal(roster.canRevoke,true);
   const rosterNext=await remote.devices(roster.next,1);assert.equal(rosterNext.rows.length,1);assert.equal(rosterNext.next,null);assert.notEqual(roster.rows[0].deviceId,rosterNext.rows[0].deviceId);
   await assert.rejects(createV3Transport(url,scope,async()=>'two').devices(),/403/);
   await remote.revoke(b.deviceId);
   assert.deepEqual(await createV3Transport(url,{workspaceId:b.workspaceId,deviceId:b.deviceId,generation:b.generation},async()=>'one').devices(),{currentRevoked:true,canRevoke:false,rows:[],next:null});
   await assert.rejects(connectV3Account(url,user(1),b.deviceId,async()=>'one'),/403/);
   assert.throws(()=>sql('SET ROLE authenticated; SELECT * FROM todo_v3.personal_workspaces'),/permission denied|forbidden/);
   await assert.rejects(connectV3Account(url,user(1),dev(111),async()=>'two'),/invalid account connection/);
   console.log('V3_ACCOUNT_DISCOVERY_OK');
   for(const [i,engine] of [[0,chromium],[1,webkit]]){
    const browser=await engine.launch({headless:true});
    try{
     const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:800}});let offline=false,networkCalls=0;
     await context.route('**/*',route=>{
      const u=new URL(route.request().url());if(u.origin!==url.origin)return route.abort();
      if(u.pathname.startsWith('/v3/sync/')){networkCalls++;if(offline)return route.abort()}
      return route.continue();
     });
     const init=async page=>{await page.goto(url.origin+'/');await page.evaluate(()=>{const node=document.createElement('div');node.id='root';document.body.append(node)});await page.addStyleTag({content:uiCss});await page.addScriptTag({content:uiJs})};
     const page=await context.newPage();page.setDefaultTimeout(10000);await init(page);
     const mount=(page,owner,token,online)=>page.evaluate(async ({owner,token,online})=>{window.account=await TodoV3UI.mountAccount(owner,token,online);return window.account.scope},{owner,token,online});
     const first=await mount(page,user(1),'one',true);
     assert.equal(first.workspaceId,scope.workspaceId);assert.notEqual(first.deviceId,scope.deviceId);
     await page.getByRole('button',{name:'Inbox',exact:true}).waitFor();
     await page.waitForFunction(()=>window.account.state()==='idle');
     const second=await context.newPage();await init(second);
     assert.deepEqual(await mount(second,user(1),'one',true),first);await second.getByRole('button',{name:'Inbox',exact:true}).waitFor();await second.evaluate(()=>window.account.close());await second.close();
     // Persist offline task and reopen without any server call, after
     // independently clearing localStorage. Device identity lives in IDB.
     offline=true;await page.evaluate(()=>window.account.setOnline(false));await page.waitForFunction(()=>window.account.state()==='offline');
     const title='Account host offline '+i;
     await page.getByLabel('新任务名称').fill(title);await page.getByRole('button',{name:'创建任务',exact:true}).click();
     await page.locator('.task-body').filter({hasText:title}).waitFor();
     await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 1 项'));
     assert.equal(await page.evaluate(async()=> (await window.account.app.syncState()).pendingCount),1);
     await page.evaluate(async()=>{await window.account.close();localStorage.clear()});
     const before=networkCalls;await init(page);assert.deepEqual(await mount(page,user(1),'one',false),first);assert.equal(networkCalls,before);
     await page.locator('.task-body').filter({hasText:title}).waitFor();
     offline=false;await page.evaluate(()=>window.account.setOnline(true));
     await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项'));
     assert.equal(await page.evaluate(async()=> (await window.account.app.syncState()).pendingCount),0);
     assert.ok((await remote.bootstrap()).rows.some(r=>r.kind==='task'&&r.title===title));
     // A different account token must not reach the network or change the
     // old local session. Automatic sync stops on the scope fence.
     await page.evaluate(async ({owner})=>{window.account.setCredentials(owner,'two');window.account.retry()},{owner:user(2)});
     await page.waitForFunction(()=>window.account.state()==='blocked');
     await assert.rejects(page.evaluate(()=>window.account.app.sync()),/account session changed/);
     await page.evaluate(()=>window.account.close());
     await init(page);const secondScope=await mount(page,user(2),'two',true);
     assert.equal(secondScope.workspaceId,otherAccount.workspaceId);
     await page.getByRole('button',{name:'Inbox',exact:true}).waitFor();assert.equal(await page.locator('.task-body').filter({hasText:title}).count(),0);
     await page.evaluate(()=>window.account.close());await init(page);
     assert.deepEqual(await mount(page,user(1),'one',true),first);await page.locator('.task-body').filter({hasText:title}).waitFor();
     // Revocation never silently creates a new device or clears local records.
     await remote.revoke(first.deviceId);await page.evaluate(()=>window.account.retry());
     await page.waitForFunction(()=>window.account.state()==='blocked');
     assert.equal(await page.locator('.task-body').filter({hasText:title}).count(),1);
     assert.equal(await page.evaluate(async()=> (await window.account.devices()).currentRevoked),true);
     // Explicit rotation retains the old namespace and registers a new device.
     await page.evaluate(()=>window.account.rebind());await init(page);
     const rebound=await mount(page,user(1),'one',true);assert.equal(rebound.workspaceId,first.workspaceId);assert.notEqual(rebound.deviceId,first.deviceId);
     await page.locator('.task-body').filter({hasText:title}).waitFor();
     await page.evaluate(()=>window.account.close());await context.close();
     console.log('V3_DEVICE_REBIND_OK '+engine.name());
     console.log('V3_ACCOUNT_HOST_OK '+engine.name()+' offline-auto-sync-account-fence-revocation');
    }finally{await browser.close()}
   }
  }
  // Exercise the compiled application entry, real Supabase JS login flow,
  // generated worker, and offline static-shell navigation. Auth provider is
  // an isolated fixture, not a live Supabase account.
  appDist=mkdtempSync(resolve(tmpdir(),'todo-v3-real-entry-'));
  execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',appDist,'--emptyOutDir'],{env:{...process.env,VITE_TODO_V3_HOST:'1',VITE_SUPABASE_URL:url.origin,VITE_SUPABASE_PUBLISHABLE_KEY:'synthetic-publishable-key'},stdio:'pipe',timeout:120000});
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch({headless:true});
   try{
    const context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'allow'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('dialog',d=>d.accept());
    await page.goto(url.origin+'/v3-app/');
    await page.getByLabel('邮箱',{exact:true}).fill(authUser.email);await page.getByLabel('密码',{exact:true}).fill('isolated-fixture-password');
    await page.getByRole('button',{name:'登录',exact:true}).click();
    await page.getByRole('button',{name:'账号与同步',exact:true}).waitFor();
    await page.getByRole('button',{name:'Inbox',exact:true}).waitFor();
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    const protocol=await page.evaluate(()=>new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=e=>resolve(e.data);navigator.serviceWorker.controller.postMessage({type:'TODO_STORAGE_PROTOCOL'},[channel.port2])}));
    assert.equal(protocol.mode,'v3');assert.equal(protocol.version,3);
    const title='Real PWA entry '+engine.name();
    await page.getByRole('button',{name:'账号与同步',exact:true}).click();await page.getByRole('menuitem',{name:'快捷录入',exact:true}).click();await page.getByLabel('快捷任务标题').fill(title);
    await page.getByRole('button',{name:'保存快捷任务',exact:true}).click();
    await page.locator('.task-body').filter({hasText:title}).waitFor();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项'));
    const actualScope=await connectV3Account(url,authUser.id,dev(200),async()=>fixtureToken,async(input,init)=>fetch(new URL(String(input).replace('/v3/sync/','/functions/v1/todo-v3-sync/')),init));
    const authoritative=createV3Transport(new URL(url.origin+'/functions/v1/todo-v3-sync'),actualScope,async()=>fixtureToken);
    assert.ok((await authoritative.bootstrap()).rows.some(r=>r.kind==='task'&&r.title===title));
    await page.getByRole('button',{name:'账号与同步',exact:true}).click();await page.getByRole('menuitem',{name:'设备管理',exact:true}).click();await page.getByRole('region',{name:'设备管理'}).getByText('本机',{exact:true}).waitFor();
    await page.getByRole('region',{name:'设备管理'}).getByRole('button',{name:'关闭',exact:true}).click();
    const {inspectContentArchive}=await import('../../src/core/v3/content-archive.ts');
    await page.getByRole('button',{name:'设置',exact:true}).click();
    const settings=page.getByRole('dialog',{name:'设置与数据管理',exact:true});
    const settingsNav=settings.getByRole('navigation',{name:'设置分类'});
    await settingsNav.getByRole('button',{name:'外观与布局',exact:true}).click();
    await settings.getByRole('button',{name:'深色',exact:true}).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await settingsNav.getByRole('button',{name:'快捷键',exact:true}).click();
    const rename=settings.getByRole('button',{name:'编辑快捷键 编辑任务标题',exact:true});
    await rename.click();await rename.press('F3');
    await settingsNav.getByRole('button',{name:'任务默认属性',exact:true}).click();
    await settings.getByRole('combobox',{name:'默认优先级',exact:true}).click();
    await page.getByRole('option',{name:'高优先级',exact:true}).click();
    await settings.getByRole('combobox',{name:'默认计划日期',exact:true}).click();
    await page.getByRole('option',{name:'今天',exact:true}).click();
    await settings.getByLabel('默认预计分钟',{exact:true}).fill('60');
    await settings.getByLabel('默认预计分钟',{exact:true}).press('Enter');
    await settings.getByLabel('默认积分',{exact:true}).fill('7');
    await settings.getByLabel('默认积分',{exact:true}).press('Enter');

    await settingsNav.getByRole('button',{name:'本地数据',exact:true}).click();
    const downloadPromise=page.waitForEvent('download');
    await settings.getByRole('button',{name:'导出 V3 内容归档',exact:true}).click();
    const downloaded=await downloadPromise,archiveBytes=readFileSync(await downloaded.path());
    const archive=await inspectContentArchive(archiveBytes.toString());
    assert.ok(archive.image.rows.some(r=>r.kind==='task'&&r.title===title));assert.equal(archive.image.pendingCount,0);
    const input=settings.getByLabel('V3 内容归档文件',{exact:true});
    await input.setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:archiveBytes});
    await settings.getByText('归档内容与 SHA-256 校验通过',{exact:true}).waitFor();
    const comparison=settings.getByRole('region',{name:'V3 归档差异预览',exact:true});await comparison.waitFor();
    assert.ok((await comparison.locator('.record-row small').allTextContents()).every(t=>t.includes('新增 0 · 移除 0 · 变化 0')));
    const {createContentArchive}=await import('../../src/core/v3/content-archive.ts');
    const selectedTask=archive.image.rows.find(r=>r.kind==='task'&&r.title===title);
    const incoming={...archive.image,rows:archive.image.rows.map(r=>r.id===selectedTask.id?{...r,notes:'Archive restored note',priority:3}:r)};
    const restoreText=await createContentArchive(incoming,archive.createdAt);
    await input.setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(restoreText)});
    const restorePanel=settings.getByRole('region',{name:'选择性恢复任务属性',exact:true});
    const row=restorePanel.locator('details.archive-restore-task').filter({hasText:title});
    await row.locator('summary').click();
    const submit=restorePanel.getByRole('button',{name:'恢复所选属性',exact:true});
    assert.equal(await submit.isDisabled(),true);
    await row.getByRole('checkbox',{name:'恢复备注 '+title,exact:true}).check();
    const idlePull=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/epoch2-pull')&&r.ok());
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await idlePull;
    await settings.getByText('同步：idle',{exact:true}).waitFor();
    assert.equal(await row.getByRole('checkbox',{name:'恢复备注 '+title,exact:true}).isChecked(),true);

    assert.equal(await row.getByRole('checkbox',{name:'恢复优先级 '+title,exact:true}).isChecked(),false);
    assert.equal(await submit.isDisabled(),true);
    await restorePanel.getByRole('checkbox',{name:'确认仅覆盖所选属性',exact:true}).check();
    await submit.click();
    await settings.getByText('所选属性已作为单个事务保存到本机；远端仍需同步确认。请重新比较查看结果。',{exact:true}).waitFor();
    const restored=(await waitForAuthority(authoritative,rows=>rows.some(r=>r.id===selectedTask.id&&r.notes==='Archive restored note'))).find(r=>r.id===selectedTask.id);
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项'));
    assert.equal(restored.notes,'Archive restored note');assert.equal(restored.title,title);assert.equal(restored.priority,selectedTask.priority);
    assert.deepEqual(restored.start,selectedTask.start);assert.equal(restored.points,selectedTask.points);
    console.log('V3_ARCHIVE_SELECTIVE_RESTORE_OK '+engine.name());
    const {archiveImportId}=await import('../../src/core/v3/content-archive.ts');
    const targetList=archive.image.rows.find(r=>r.kind==='list'&&r.id===selectedTask.listId);
    const sourceWorkspace=id(engine.name()==='webkit'?13202:13200),sourceList={...targetList,workspaceId:sourceWorkspace,name:'External archive list',folderId:null};
    const copy1={...selectedTask,workspaceId:sourceWorkspace,title:'Imported task A '+engine.name(),notes:'Imported source note',priority:3,start:{kind:'date',date:'2026-12-07'},durationMinutes:90,points:20};
    const copy2={...copy1,id:id(13201),title:'Imported task B '+engine.name(),parentId:copy1.id};
    const importText=await createContentArchive({...archive.image,workspaceId:sourceWorkspace,rows:[sourceList,copy1,copy2]},archive.createdAt);
    await input.setInputFiles({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(importText)});
    const importPanel=settings.getByRole('region',{name:'导入为新任务',exact:true});
    const importButton=importPanel.getByRole('button',{name:'导入所选任务',exact:true});
    const pick1=importPanel.getByRole('checkbox',{name:'导入任务 '+copy1.title,exact:true}),pick2=importPanel.getByRole('checkbox',{name:'导入任务 '+copy2.title,exact:true});
    await pick1.waitFor();assert.equal(await pick1.isChecked(),false);assert.equal(await importButton.isDisabled(),true);
    await pick1.check();await pick2.check();assert.equal(await importButton.isDisabled(),true);
    await importPanel.getByRole('combobox',{name:'导入目标清单',exact:true}).click();
    await page.getByRole('option',{name:targetList.name+' · '+targetList.id.slice(-8),exact:true}).click();
    assert.equal(await importButton.isDisabled(),true);
    await importPanel.getByRole('checkbox',{name:'确认创建所选新任务',exact:true}).check();await importButton.click();
    await settings.getByText('所选 2 个任务已作为新记录保存到本机；远端仍需同步确认。请重新比较查看结果。',{exact:true}).waitFor();
    const expectedIds=await Promise.all([copy1,copy2].map(r=>archiveImportId(actualScope.workspaceId,sourceWorkspace,r.id)));
    const importedRows=await waitForAuthority(authoritative,rows=>expectedIds.every(id=>rows.some(r=>r.id===id)));
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项'));
    for(const [i,source] of [copy1,copy2].entries()){
     const row=importedRows.find(r=>r.id===expectedIds[i]);assert.ok(row);assert.equal(row.title,source.title);assert.equal(row.notes,source.notes);assert.equal(row.priority,source.priority);assert.equal(row.listId,targetList.id);assert.equal(row.parentId,null);assert.equal(row.start,null);assert.equal(row.points,0);assert.equal(row.durationMinutes,30);
    }
    assert.deepEqual(importedRows.find(r=>r.id===selectedTask.id),restored);
    const extraId=id(engine.name()==='webkit'?13204:13203),extra={type:'task.create',id:extraId,listId:targetList.id,title:'Must roll back',notes:'',priority:0};
    const duplicate={type:'task.create',id:expectedIds[0],listId:targetList.id,title:copy1.title,notes:copy1.notes,priority:copy1.priority};
    const race=await authoritative.push({protocolVersion:1,...actualScope,operationId:op(engine.name()==='webkit'?13204:13203),predecessor:null,command:{type:'transaction.apply',id:extraId,commands:[extra,duplicate]}});
    assert.equal(race.reason,'identity-reserved');assert.ok(!(await authoritative.bootstrap()).rows.some(r=>r.id===extraId));

    await settings.getByRole('button',{name:'重新比较',exact:true}).click();
    await importPanel.getByText('可导入 0 个 · 已存在或身份占用 2 个 · 不支持 0 个 · 已选 0/50',{exact:true}).waitFor();
    console.log('V3_ARCHIVE_IMPORT_TASKS_OK '+engine.name());

    const damaged=JSON.stringify({...archive,sha256:'0'.repeat(64)});
    await input.setInputFiles({name:'tampered.json',mimeType:'application/json',buffer:Buffer.from(damaged)});
    await settings.getByText('归档 SHA-256 校验失败',{exact:true}).waitFor();
    assert.equal(await comparison.count(),0);
    await settings.getByRole('button',{name:'关闭',exact:true}).click();
    await settings.waitFor({state:'hidden'});
    const originalRow=page.locator('.task-body').filter({hasText:title});
    await originalRow.press('F3');
    await page.getByRole('textbox',{name:'行内任务标题',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'行内任务标题',exact:true}).press('Escape');
    console.log('V3_REAL_SETTINGS_ARCHIVE_OK '+engine.name());
    // Use the installed worker and cached build while offline.
    await context.setOffline(true);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('.task-body').filter({hasText:title}).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.locator('.task-body').filter({hasText:title}).press('F3');
    await page.getByRole('textbox',{name:'行内任务标题',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'行内任务标题',exact:true}).press('Escape');

    await page.getByRole('button',{name:'账号与同步',exact:true}).click();await page.getByRole('menuitem',{name:'快捷录入',exact:true}).click();await page.getByLabel('快捷任务标题').fill(title+' offline');
    await page.getByRole('button',{name:'保存快捷任务',exact:true}).click();
    await page.locator('.task-body').filter({hasText:title+' offline'}).waitFor();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 1 项'));

    await context.setOffline(false);
    await page.getByRole('button',{name:'账号与同步',exact:true}).click();await page.getByRole('menuitem',{name:'重试同步',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent.includes('待同步 0 项'));
    assert.ok((await authoritative.bootstrap()).rows.some(r=>r.kind==='task'&&r.title===title+' offline'));
    await page.getByRole('button',{name:'账号与同步',exact:true}).click();await page.getByRole('menuitem',{name:'退出登录',exact:true}).click();await page.getByLabel('邮箱',{exact:true}).waitFor();
    const defaultCreated=(await authoritative.bootstrap()).rows.find(r=>r.kind==='task'&&r.title===title+' offline');
    assert.equal(defaultCreated.priority,3);assert.equal(defaultCreated.durationMinutes,60);assert.equal(defaultCreated.points,7);assert.equal(defaultCreated.start?.kind,'date');
    console.log('V3_CAPTURE_DEFAULTS_OK '+engine.name());
    console.log('V3_REAL_PWA_ENTRY_OK '+engine.name()+' login-fixture-sw-offline-capture-sync');
    await context.close();
   }finally{await browser.close()}
  }
  console.log('V3_PG_FIVE_DEVICE_OK cursor='+final.cursor+' rows='+final.rows.length);
 }finally{if(appDist)rmSync(appDist,{recursive:true,force:true});for(const b of browsers)await b.browser.close();for(const s of stores)s.destroy();await new Promise(r=>http.close(r))}
});

test('large immutable commit crosses PostgreSQL RPC, HTTP handler and atomic SQLite application',async()=>{
 const {SYNC_RESPONSE_BYTES}=await import('../../src/core/v3/sync-budget.ts');
 const space='10000000-0000-4000-8000-000000099003',actor=user(1),device=dev(99);
 const scope={workspaceId:space,deviceId:device,generation:'1'};
 gateway(actor,'handshake',{protocolVersion:1,workspaceId:space,deviceId:device,createWorkspace:true});
 const handler=createSyncHandler(db,async()=>actor);
 const store=sqliteFixture();
 try{
  let repo=createV3Repository(store,scope);const pages=[],attempts=[];let interrupt=true;
  const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
   if(String(input).endsWith('commit-fragment')){const offset=JSON.parse(init.body).offset;attempts.push(offset);if(interrupt&&offset>0)return new Response('{}',{status:503})}
   const response=await handler(new Request(input,init));
   const size=(await response.clone().arrayBuffer()).byteLength;
   assert.ok(size<=SYNC_RESPONSE_BYTES);
   if(String(input).endsWith('commit-fragment')){
    const part=await response.clone().json();pages.push({offset:part.offset,next:part.next,size});
    assert.equal((await repo.syncState()).cursor,'0');
    assert.equal((await repo.list()).length,1);
   }
   return response;
  });
  const initial=await transport.bootstrap();assert.equal(initial.rows.length,1);await repo.bootstrap(initial);
  const listId=initial.rows[0].id;
  // Direct synthetic frame generation avoids sending huge SQL arguments.
  sql("INSERT INTO todo_v3.entity_ids SELECT "+q(space)+",('40000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'task' FROM generate_series(99001,99030) i; "+
   "INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at) SELECT "+q(space)+",id,"+q(listId)+",'large fragment fixture',repeat('汉',100000),0,'pending',date_trunc('milliseconds',now()),date_trunc('milliseconds',now()) FROM todo_v3.entity_ids WHERE workspace_id="+q(space)+" AND kind='task'; "+
   "INSERT INTO todo_v3.commits SELECT "+q(space)+",1,jsonb_agg(todo_v3.task_json(t) ORDER BY id) FROM todo_v3.tasks t WHERE workspace_id="+q(space)+"; UPDATE todo_v3.workspaces SET head=1 WHERE id="+q(space));
  await assert.rejects(createSyncEngine(repo,transport,{sleep:async()=>{}}).sync(),/503/);
  assert.equal(pages.length,1);assert.equal((await repo.syncState()).cursor,'0');
  const checkpoint=pages[0].next;assert.ok(checkpoint>0);
  store.close();store.reopen();repo=createV3Repository(store,scope);interrupt=false;attempts.length=0;
  await createSyncEngine(repo,transport).sync();
  assert.equal(attempts[0],checkpoint);assert.ok(attempts.every(n=>n>0));
  assert.equal(await store.transact(JSON.stringify([scope.workspaceId,scope.deviceId,scope.generation]),'readonly',t=>t.get('fragment-stage:meta')),undefined);
  assert.ok(pages.length>1);assert.equal(pages[0].offset,0);assert.equal(pages.at(-1).next,null);
  for(let i=1;i<pages.length;i++)assert.equal(pages[i].offset,pages[i-1].next);
  assert.equal((await repo.syncState()).cursor,'1');
  const local=await repo.list(),remote=await transport.bootstrap();assert.equal(local.length,31);assert.deepEqual([...local].sort((a,b)=>a.id.localeCompare(b.id)),[...remote.rows].sort((a,b)=>a.id.localeCompare(b.id)));
  console.log('V3_LARGE_COMMIT_RPC_HTTP_SQLITE_OK '+JSON.stringify(pages));
 }finally{store.destroy()}
});

test('fixed snapshot survives concurrent writes between pages and catches up atomically',async()=>{
 const space='10000000-0000-4000-8000-000000099014',actor=user(1),device=dev(97),writer=dev(98);
 const scope={workspaceId:space,deviceId:device,generation:'1'},writerScope={...scope,deviceId:writer};
 gateway(actor,'handshake',{protocolVersion:1,workspaceId:space,deviceId:device,createWorkspace:true});
 gateway(actor,'handshake',{protocolVersion:1,workspaceId:space,deviceId:writer,createWorkspace:false});
 const l=(await db.bootstrap(actor,scope)).rows[0].id;
 sql("INSERT INTO todo_v3.entity_ids SELECT "+q(space)+",('40000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'task' FROM generate_series(99100,99204) i; "+
 "INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at) SELECT "+q(space)+",id,"+q(l)+",'before','',0,'pending',date_trunc('milliseconds',now()),date_trunc('milliseconds',now()) FROM todo_v3.entity_ids WHERE workspace_id="+q(space)+" AND kind='task'");
 const store=sqliteFixture(),handler=createSyncHandler(db,async()=>actor);
 let pages=0,opens=0,closes=0,interrupt=true;const anchors=[];
 const transport=createV3Transport(new URL('https://fixture.invalid/v3/sync'),scope,async()=>'fixture',async(input,init)=>{
  if(String(input).endsWith('snapshot-page')){const anchor=JSON.parse(init.body).afterId;anchors.push(anchor);if(interrupt&&anchor!==null)return new Response('{}',{status:503})}
  const response=await handler(new Request(input,init));
  assert.equal(response.status,200);
  if(String(input).endsWith('snapshot-open'))opens++;
  if(String(input).endsWith('snapshot-close'))closes++;
  if(String(input).endsWith('snapshot-page')){
   const part=await response.clone().json();assert.equal(part.cursor,'0');pages++;
   // An actual committed write after the first page, including a row in a later page.
   if(pages===1){
    const receipt=await db.push(actor,{protocolVersion:1,...writerScope,operationId:op(99204),predecessor:null,command:{type:'task.edit',id:id(99204),baseRevision:'1',patch:{title:'after snapshot'}}});
    assert.equal(receipt.status,'accepted');
   }
  }
  return response;
 });
 try{
  const firstRepo=createV3Repository(store,scope);
  await assert.rejects(transport.bootstrapInto(firstRepo,'0'),/503/);
  assert.equal(await firstRepo.isInitialized(),false);assert.equal((await firstRepo.snapshotProgress()).count,100);
  const checkpoint=(await firstRepo.snapshotProgress()).afterId;
  store.close();store.reopen();interrupt=false;
  const repo=createV3Repository(store,scope);
  await transport.bootstrapInto(repo,'0');
  assert.deepEqual(anchors,[null,checkpoint,checkpoint]);
  assert.equal(opens,1);assert.equal(pages,2);assert.equal(closes,1);
  assert.equal((await repo.syncState()).cursor,'0');assert.equal((await repo.list()).length,106);
  assert.equal((await repo.find(id(99204))).title,'before');
  assert.equal(await repo.snapshotProgress(),null);
  await createSyncEngine(repo,transport).sync();
  assert.equal((await repo.syncState()).cursor,'1');
  assert.equal((await repo.find(id(99204))).title,'after snapshot');
  assert.equal(sql("SELECT count(*) FROM todo_v3.sync_snapshots WHERE workspace_id="+q(space)),'0');
  assert.equal(sql("SELECT count(*) FROM todo_v3.sync_snapshot_rows WHERE workspace_id="+q(space)),'0');
  console.log('V3_FIXED_SNAPSHOT_CONCURRENT_WRITE_OK pages='+pages+' cursor=1 rows=106');
 }finally{store.destroy()}
});

test('dormant device recovers retained history without losing accepted or unsent operations',async()=>{
 const space='10000000-0000-4000-8000-000000099025',actor=user(1);
 const a={workspaceId:space,deviceId:dev(201),generation:'1'},b={...a,deviceId:dev(202)};
 for(const s of [a,b])gateway(actor,'handshake',{protocolVersion:1,workspaceId:space,deviceId:s.deviceId,createWorkspace:true});
 const handler=createSyncHandler(db,async()=>actor);
 const ts=s=>createV3Transport(new URL('https://fixture.invalid/v3/sync'),s,async()=>'fixture',(input,init)=>handler(new Request(input,init)));
 const ta=ts(a),tb=ts(b),store=sqliteFixture();
 try{
  const repo=createV3Repository(store,b),image=await tb.bootstrap();
  await repo.bootstrap(image);
  const listId=image.rows[0].id,target=id(99301),second=id(99302);
  const first=await repo.execute(op(99301),{type:'task.create',id:target,listId,title:'accepted before offline',notes:'',priority:0},iso);
  const receipt=await tb.push(first);assert.equal(receipt.status,'accepted');await repo.receiveReceipt(receipt);
  const next=await repo.execute(op(99302),{type:'task.create',id:second,listId,title:'unsent while offline',notes:'',priority:0},iso);
  // Synthetic contiguous history after the genuine accepted write; no state
  // changes are represented by these padding frames beyond the initial list.
  sql("INSERT INTO todo_v3.commits SELECT "+q(space)+",i,jsonb_build_array(todo_v3.entity_json("+q(space)+","+q(listId)+",'list')) FROM generate_series(2,2001) i; UPDATE todo_v3.workspaces SET head=2001 WHERE id="+q(space));
  await ta.ack('2001');
  sql("UPDATE todo_v3.devices SET last_ack_at=statement_timestamp()-interval '31 days' WHERE workspace_id="+q(space)+" AND device_id="+q(b.deviceId));
  const compact=()=>JSON.parse(sql('SELECT todo_v3.compact_retained('+q(space)+',1000)'));
  assert.equal(compact().floor,'1000');assert.equal(compact().floor,'1001');
  assert.equal((await tb.pull('0',1)).status,'reset-required');
  assert.deepEqual(await tb.push(first),receipt); // exact idempotent retry after compaction
  store.close();store.reopen();
  const resumed=createV3Repository(store,b);
  await createSyncEngine(resumed,tb).sync();
  assert.equal((await resumed.syncState()).pendingCount,0);
  assert.equal((await resumed.syncState()).cursor,'2002');
  assert.equal((await resumed.find(target)).title,'accepted before offline');
  assert.equal((await resumed.find(second)).title,'unsent while offline');
  assert.deepEqual(await tb.push(next),(await resumed.history()).find(h=>h.operation.operationId===next.operationId).receipt);
  assert.equal(sql("SELECT (NOT revoked AND ack_cursor=2002 AND last_ack_at>statement_timestamp()-interval '1 minute') FROM todo_v3.devices WHERE workspace_id="+q(space)+" AND device_id="+q(b.deviceId)),'t');
  assert.equal(sql("SELECT count(*) FROM todo_v3.receipts WHERE workspace_id="+q(space)),'2');
  console.log('V3_DORMANT_DEVICE_RETENTION_OK floor=1001 cursor=2002 receipts=2');
 }finally{store.destroy()}
});

async function selectV3Option(page,root,label,value){
 await root.getByRole('combobox',{name:label,exact:true}).click();
 if(typeof value==='object'){await page.getByRole('option',{name:value.label,exact:true}).click();return}
 await page.locator('.smart-select-content[data-state=open] [data-option-value='+JSON.stringify(String(value))+']').click();
}

async function revealSidebar(page,name){
 await openSidebarGroup(page.locator('.sidebar'),name);
}
async function revealFilter(page){const button=page.getByRole('button',{name:'筛选任务',exact:true});if(await button.getAttribute('aria-expanded')==='false')await button.click()}
async function openDetailAction(page,name){
 const action=page.getByRole('button',{name,exact:true});
 await action.waitFor();
 if(await action.getAttribute('aria-expanded')!=='true')await action.click();
}
async function revealDetailSection(page,id){
 const section=page.locator('.details [data-detail-section='+id+']');
 const button=section.locator('.detail-section-toggle');
 await button.waitFor();
 if(await button.getAttribute('aria-expanded')==='false')await button.click();
 await page.waitForFunction(id=>document.querySelector('.details [data-detail-section='+id+'] .detail-section-toggle')?.getAttribute('aria-expanded')==='true',id);
}
async function revealDetailPlan(page){await revealDetailSection(page,'plan')}
