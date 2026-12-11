// Isolated next-epoch protocol. Never accepted by the existing V3 wire router.
import {canonical,counter,exact,instant,nextCounter,uuid,validateCommand,validateRow} from './contracts.ts';
import type {Command,Cursor,DeviceId,EntityId,EntityRow,OperationId,Revision,SeriesRow,TaskRow,WorkspaceId} from './contracts.ts';
import {occursOn,civilDay,nextCompletionDay} from './recurrence.ts';
import {businessKey,walletContribution} from './life-domain.ts';
import {decide,relationshipError} from './task-domain.ts';

export const SERIES_EPOCH=3 as const;
export const SERIES_PROTOCOL=2 as const;
export const SERIES_FORMAT=6 as const;
// Explicit small isolated prototype budget. No fallback/truncation.
export const SERIES_LIMIT=512;
export const SERIES_BYTES=4*1024*1024;
type CreateRule=Extract<Command,{type:'series.create'}>;
type Bind={type:'series.bindTask';id:EntityId;baseRevision:Revision;seriesId:EntityId;seriesRevision:Revision;day:string};
type CreateBind={type:'series.createAndBind';id:EntityId;baseRevision:Revision;rule:CreateRule;day:string};
type Legacy=Extract<Command,{type:'series.create'|'series.edit'|'series.materialize'|'series.advance'|'task.edit'|'task.patch'|'task.schedule'}>;
export type SeriesCommand=Bind|CreateBind|Legacy;
export type SeriesRequest={protocolVersion:2;syncEpoch:3;workspaceId:WorkspaceId;deviceId:DeviceId;generation:string;operationId:OperationId;expectedVersion:Cursor;at:string;command:SeriesCommand};
export type SeriesReceipt={operationId:OperationId;version:Cursor;changed:EntityId[]};
type UnknownRule={seriesId:EntityId;ruleRevision:Revision};
type Device={deviceId:DeviceId;generation:string};
export type SeriesImage={workspaceId:WorkspaceId;version:Cursor;devices:Device[];rows:EntityRow[];snapshots:SeriesRow[];unknown:UnknownRule[];receipts:{request:SeriesRequest;receipt:SeriesReceipt}[]};
const ruleKey=(id:EntityId,revision:Revision)=>id+':'+revision;
const keyOf=(r:SeriesRow)=>ruleKey(r.id,r.revision);
export function checkSeriesBytes(value:unknown){if(new TextEncoder().encode(canonical(value)).length>SERIES_BYTES)throw Error('series-isolation-byte-budget')}
export function validateSeriesRequest(v:unknown):asserts v is SeriesRequest{
 if(!exact(v,['protocolVersion','syncEpoch','workspaceId','deviceId','generation','operationId','expectedVersion','at','command'])||v.protocolVersion!==SERIES_PROTOCOL||v.syncEpoch!==SERIES_EPOCH)throw Error('client-upgrade-required');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');uuid(v.operationId,'operation');counter(v.generation,'revision');counter(v.expectedVersion,'cursor');
 if(!instant(v.at))throw Error('invalid clock');
 const c=v.command;
 if(exact(c,['type','id','baseRevision','seriesId','seriesRevision','day'])&&c.type==='series.bindTask'){
  uuid(c.id,'entity');uuid(c.seriesId,'entity');counter(c.baseRevision,'revision');counter(c.seriesRevision,'revision');if(!civilDay(c.day)||c.id===c.seriesId)throw Error('invalid bind');return;
 }
 if(exact(c,['type','id','baseRevision','rule','day'])&&c.type==='series.createAndBind'){
  uuid(c.id,'entity');counter(c.baseRevision,'revision');validateCommand(c.rule);
  if(c.rule.type!=='series.create'||c.id===c.rule.id||!civilDay(c.day))throw Error('invalid create bind');return;
 }
 validateCommand(c);
 if(!['series.create','series.edit','series.materialize','series.advance','task.edit','task.patch','task.schedule'].includes(c.type))throw Error('unsupported isolated series command');
}
export function validateSeriesImage(value:unknown,workspaceId:WorkspaceId):asserts value is SeriesImage{
 if(!exact(value,['workspaceId','version','devices','rows','snapshots','unknown','receipts'])||value.workspaceId!==workspaceId)throw Error('series image scope mismatch');
 counter(value.version,'cursor');checkSeriesBytes(value);
 for(const a of [value.devices,value.rows,value.snapshots,value.unknown,value.receipts])if(!Array.isArray(a)||a.length>SERIES_LIMIT)throw Error('series-isolation-count-budget');
 const image=value as SeriesImage,rows=new Map<EntityId,EntityRow>(),business=new Set<string>(),snapshots=new Map<string,SeriesRow>(),unknown=new Set<string>(),devices=new Map<string,string>();
 for(const d of image.devices){if(!exact(d,['deviceId','generation']))throw Error('invalid device');uuid(d.deviceId,'device');counter(d.generation,'revision');if(devices.has(d.deviceId))throw Error('duplicate device');devices.set(d.deviceId,d.generation)}
 if(!devices.size)throw Error('empty device scope');
 for(const r of image.rows){validateRow(r,workspaceId);if(rows.has(r.id))throw Error('duplicate identity');rows.set(r.id,r);const b=businessKey(r);if(b&&business.has(b))throw Error('duplicate business identity');if(b)business.add(b)}
 const seen=new Set<EntityId>();
 for(const r of rows.values()){
  const issue=relationshipError(r,id=>rows.get(id),seen);if(issue)throw Error(issue);
  if(r.kind==='task'&&r.occurrence?.mode==='completion'){
   const chain=new Set<EntityId>();let t:EntityRow|undefined=r;
   while(t?.kind==='task'&&t.occurrence?.mode==='completion'){if(chain.has(t.id))throw Error('occurrence chain cycle');chain.add(t.id);t=t.occurrence.previousId?rows.get(t.occurrence.previousId):undefined}
  }
 }
 for(const s of image.snapshots){validateRow(s,workspaceId);if(s.kind!=='series')throw Error('invalid historical rule');const r=rows.get(s.id),k=keyOf(s);
  if(snapshots.has(k)||r?.kind!=='series'||BigInt(s.revision)>BigInt(r.revision)||(s.frequency==='completion')!==(r.frequency==='completion')||rows.get(s.listId)?.kind!=='list')throw Error('invalid historical rule');
  snapshots.set(k,s);
 }
 for(const u of image.unknown){if(!exact(u,['seriesId','ruleRevision']))throw Error('invalid unknown history');uuid(u.seriesId,'entity');counter(u.ruleRevision,'revision');const r=rows.get(u.seriesId),k=ruleKey(u.seriesId,u.ruleRevision);if(r?.kind!=='series'||BigInt(u.ruleRevision)>=BigInt(r.revision)||unknown.has(k)||snapshots.has(k))throw Error('invalid unknown history');unknown.add(k)}
 for(const r of rows.values()){
  if(r.kind==='series'&&canonical(snapshots.get(keyOf(r))??null)!==canonical(r))throw Error('current rule snapshot missing or different');
  if(r.kind==='task'&&r.occurrence){const o=r.occurrence,k=ruleKey(o.seriesId,o.ruleRevision),s=snapshots.get(k);if(!s&&!unknown.has(k))throw Error('missing rule history');
   if(s){const prev=o.previousId?rows.get(o.previousId):undefined;
    const valid=o.mode==='completion'&&prev?.kind==='task'&&prev.occurrence?.completedOn?nextCompletionDay(s,prev.occurrence.completedOn)===o.day:occursOn(s,o.day);
    if(!valid||s.archived)throw Error('invalid historical occurrence');
   }
  }
 }
 const ids=new Set<string>();let version=0n;
 for(const e of image.receipts){
  if(!exact(e,['request','receipt']))throw Error('invalid series receipt entry');
  validateSeriesRequest(e.request);const {request:q,receipt:r}=e;
  if(!exact(r,['operationId','version','changed'])||q.workspaceId!==workspaceId||devices.get(q.deviceId)!==q.generation||r.operationId!==q.operationId||ids.has(q.operationId)||BigInt(q.expectedVersion)!==version||BigInt(counter(r.version,'cursor'))!==++version||!Array.isArray(r.changed)||new Set(r.changed).size!==r.changed.length||r.changed.some(id=>!rows.has(uuid(id,'entity'))))throw Error('invalid series receipt');
  ids.add(q.operationId);
 }
 if(version!==BigInt(image.version))throw Error('invalid series version');
}
export function migrateSeriesImage(workspaceId:WorkspaceId,devices:Device[],rows:EntityRow[]):SeriesImage{
 const copy=structuredClone(rows),snapshots=copy.filter((r):r is SeriesRow=>r.kind==='series'),unknown=new Map<string,UnknownRule>(),known=new Set(snapshots.map(keyOf));
 for(const r of copy)if(r.kind==='task'&&r.occurrence){const {seriesId,ruleRevision}=r.occurrence,k=ruleKey(seriesId,ruleRevision);if(!known.has(k))unknown.set(k,{seriesId,ruleRevision})}
 const image={workspaceId,version:counter('0','cursor'),devices:structuredClone(devices),rows:copy,snapshots:structuredClone(snapshots),unknown:[...unknown.values()],receipts:[]};
 validateSeriesImage(image,workspaceId);return image;
}
export function historyFor(image:SeriesImage,id:EntityId){
 const task=image.rows.find(r=>r.id===id);
 if(task?.kind!=='task'||!task.occurrence)return {status:'unbound' as const};
 const o=task.occurrence,rule=image.snapshots.find(r=>r.id===o.seriesId&&r.revision===o.ruleRevision);
 return rule?{status:'known' as const,rule:structuredClone(rule)}:{status:'unknown' as const,seriesId:o.seriesId,ruleRevision:o.ruleRevision};
}
export function applySeriesRequest(input:SeriesImage,request:SeriesRequest):{image:SeriesImage;receipt:SeriesReceipt}{
 validateSeriesRequest(request);validateSeriesImage(input,input.workspaceId);
 if(request.workspaceId!==input.workspaceId||!input.devices.some(d=>d.deviceId===request.deviceId&&d.generation===request.generation))throw Error('scope-or-generation-mismatch');
 const previous=input.receipts.find(e=>e.request.operationId===request.operationId);
 if(previous){if(canonical(previous.request)!==canonical(request))throw Error('operation identity already used');return {image:input,receipt:structuredClone(previous.receipt)}}
 if(request.expectedVersion!==input.version)throw Error('view-changed');
 const image=structuredClone(input),rows=new Map(image.rows.map(r=>[r.id,r])),changed=new Set<EntityId>();
 const put=(r:EntityRow)=>{validateRow(r,image.workspaceId);rows.set(r.id,r);changed.add(r.id);
  if(r.kind==='series'){const s=image.snapshots.find(x=>keyOf(x)===keyOf(r));if(s&&canonical(s)!==canonical(r))throw Error('immutable rule snapshot changed');if(!s)image.snapshots.push(structuredClone(r))}
 };
 const lookup=(id:EntityId)=>rows.get(id),business=(k:string)=>[...rows.values()].find(r=>businessKey(r)===k);
 const legacy=(c:Legacy)=>{const d=decide(c,image.workspaceId,lookup,request.at,request.deviceId,business,[...rows.values()].reduce((sum,r)=>sum+walletContribution(r),0));if(d.status!=='accepted')throw Error(d.reason);for(const r of d.rows)put(r)};
 const bind=(c:Bind)=>{
  const task=lookup(c.id),series=lookup(c.seriesId);
  if(task?.kind!=='task'||task.status!=='pending')throw Error('pending-task-required');
  if(task.revision!==c.baseRevision)throw Error('revision-conflict');
  if(task.occurrence)throw Error('already-bound');
  if(series?.kind!=='series'||series.archived)throw Error('series-not-active');
  if(series.revision!==c.seriesRevision)throw Error('series-revision-conflict');
  if(task.listId!==series.listId)throw Error('series-list-mismatch');
  if(!occursOn(series,c.day))throw Error('invalid-occurrence-date');
  const row:TaskRow={...task,revision:nextCounter(task.revision,'revision'),updatedAt:request.at<task.updatedAt?task.updatedAt:request.at,occurrence:{seriesId:series.id,day:c.day,ruleRevision:series.revision,mode:series.frequency==='completion'?'completion':'fixed',previousId:null,completedOn:null}};
  if(business(businessKey(row)!))throw Error('occurrence-exists');put(row);
 };
 const c=request.command;
 if(c.type==='series.bindTask')bind(c);
 else if(c.type==='series.createAndBind'){legacy(c.rule);bind({type:'series.bindTask',id:c.id,baseRevision:c.baseRevision,seriesId:c.rule.id,seriesRevision:counter('1','revision'),day:c.day})}
 else legacy(c);
 image.rows=[...rows.values()];image.version=nextCounter(image.version,'cursor');
 const receipt={operationId:request.operationId,version:image.version,changed:[...changed]};
 image.receipts.push({request:structuredClone(request),receipt});
 validateSeriesImage(image,image.workspaceId);
 return {image,receipt};
}
