// Run only via check-postgres.sh --capacity-only in its private fresh database.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
if(!/^\/tmp\/todo-v3-pg-fixture\.[A-Za-z0-9]+\/socket$/.test(process.env.PGHOST??'')||process.env.PGPORT!=='55439'||process.env.PGDATABASE!=='v3_fresh')throw Error('private fresh V3 fixture required');
const sql=(statement)=>execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8'}).trim();
const root=new URL('../../scripts/',import.meta.url);
const w='10000000-0000-4000-8000-000000099040',a='20000000-0000-4000-8000-000000099040',d='30000000-0000-4000-8000-000000099040',task='40000000-0000-4000-8000-000000099040';
const q=v=>"'"+v+"'";
const readReport=(file,workspace=w)=>{const raw=execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-v','workspace_id='+workspace,'-f',fileURLToPath(new URL(file,root))],{encoding:'utf8'}).trim();return raw?JSON.parse(raw):null};
sql('SELECT todo_v3.handshake('+[a,w,d].map(q).join(',')+',true)');
const list=sql("SELECT id FROM todo_v3.lists WHERE workspace_id="+q(w));
const seed={protocolVersion:1,workspaceId:w,deviceId:d,generation:'1',operationId:'50000000-0000-4000-8000-000000099040',predecessor:null,command:{type:'task.create',id:task,listId:list,title:'Capacity fixture',notes:'',priority:0}};
assert.equal(JSON.parse(sql('SELECT todo_v3.push('+q(a)+','+q(JSON.stringify(seed))+'::jsonb)')).status,'accepted');
const snapshot=JSON.parse(sql('SELECT todo_v3.snapshot_open('+[a,w,d].map(q).join(',')+',1)'));
assert.equal(snapshot.total,2);
const initial=readReport('v3-workspace-history-capacity.sql');
assert.equal(initial.receipts.rows,1);assert.equal(initial.commits.rows,1);assert.equal(initial.snapshots.rows,1);assert.equal(initial.snapshotRows.rows,2);
assert.equal(initial.snapshots.declared_bytes,initial.snapshotRows.payload_bytes+2*initial.snapshotRows.rows);
assert.equal(initial.entityIds,2);assert.equal(initial.taskTombstones,0);assert.equal(initial.commitRangeMatches,true);
const empty='10000000-0000-4000-8000-000000099041',missing='10000000-0000-4000-8000-000000099042';
sql('SELECT todo_v3.handshake('+[a,empty,d].map(q).join(',')+',true)');
const emptyReport=()=>readReport('v3-workspace-history-capacity.sql',empty);
assert.equal(emptyReport().receipts.rows,0);assert.equal(emptyReport().commits.rows,0);assert.equal(emptyReport().commitRangeMatches,true);
assert.equal(readReport('v3-workspace-history-capacity.sql',missing),null);
const results=[];
for(const [from,to] of [[2,50000],[50001,500000]]){
 const start=performance.now();
 // Capacity-only synthetic history. These rows have realistic envelope shape,
 // varied note content and distinct operation ids, but are NOT replayable
 // business history. No production data, gateway writes or throughput claim.
 sql(`INSERT INTO todo_v3.receipts(workspace_id,operation_id,device_id,generation,request,receipt,undo_patch)
 SELECT ${q(w)}::uuid,o,${q(d)}::uuid,1,
 jsonb_build_object('protocolVersion',1,'workspaceId',${q(w)},'deviceId',${q(d)},'generation','1','operationId',o,'predecessor',NULL,
 'command',jsonb_build_object('type','task.edit','id',${q(task)},'baseRevision',(i-1)::text,'patch',jsonb_build_object('notes',md5(i::text)||md5('a'||i)||md5('b'||i)||md5('c'||i)))),
 jsonb_build_object('workspaceId',${q(w)},'deviceId',${q(d)},'generation','1','operationId',o,'status','accepted','cursor',i::text,'entityRevision',i::text,'reason',NULL),
 jsonb_build_object('notes',md5((i-1)::text))
 FROM (SELECT i,md5('capacity:'||i)::uuid AS o FROM generate_series(${from},${to}) i) s;
 INSERT INTO todo_v3.commits(workspace_id,cursor,changes)
 SELECT ${q(w)}::uuid,i,jsonb_build_array(todo_v3.task_json(t)||jsonb_build_object('revision',i::text,'notes',md5(i::text)||md5('a'||i)||md5('b'||i)||md5('c'||i)))
 FROM generate_series(${from},${to}) i CROSS JOIN todo_v3.tasks t WHERE t.workspace_id=${q(w)} AND t.id=${q(task)};
 UPDATE todo_v3.workspaces SET head=${to} WHERE id=${q(w)};
 ANALYZE todo_v3.receipts; ANALYZE todo_v3.commits;`);
 const populateMs=performance.now()-start,reportStart=performance.now(),report=readReport('v3-workspace-history-capacity.sql'),reportMs=performance.now()-reportStart;
 const footprintStart=performance.now(),footprint=readReport('v3-storage-footprint.sql'),footprintMs=performance.now()-footprintStart;
 assert.equal(report.receipts.rows,to);assert.equal(report.commits.rows,to);assert.equal(report.commitCountMatches,true);assert.equal(report.commitRangeMatches,true);
 assert.equal(report.receipts.undo_rows,to-1);assert.equal(report.snapshotRows.rows,2);assert.equal(report.snapshots.invalid_images,0);
 const relevant=footprint.filter(r=>['receipts','commits'].includes(r.table));
 assert.equal(relevant.length,2);
 for(const r of relevant){assert.equal(r.totalBytes,r.tableBytes+r.indexBytes);assert.ok(r.estimateAvailable);assert.ok(r.totalBytes>0)}
 const result={totalHistoryRows:to*2,receipts:report.receipts,commits:report.commits,physical:relevant.map(({table,estimatedRows,heapMainBytes,tableBytes,indexBytes,totalBytes})=>({table,estimatedRows,heapMainBytes,tableBytes,indexBytes,totalBytes})),populateMs:Math.round(populateMs),exactReportMs:Math.round(reportMs),footprintMs:Math.round(footprintMs)};
 results.push(result);console.log('V3_STORAGE_CAPACITY '+JSON.stringify(result));
}
assert.ok(results[1].physical.every(r=>r.totalBytes>results[0].physical.find(p=>p.table===r.table).totalBytes));
const isolated=emptyReport();assert.equal(isolated.receipts.rows,0);assert.equal(isolated.commits.rows,0);assert.equal(isolated.snapshotRows.rows,0);assert.equal(isolated.entityIds,1);
console.log('V3_STORAGE_CAPACITY_OK');
