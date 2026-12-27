import {counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,WorkspaceId} from '../../core/v3/contracts.ts';
import {checkFragmentContent} from './fragment-content.ts';
import {checkSnapshotContent} from './snapshot-content.ts';
import {activeImageKey,retiredImageKey,imageTransaction} from './image-generation.ts';
import {checkFragmentProgress,fragmentMeta,fragmentRows,fragmentIds} from './fragment-stage.ts';
import type {FragmentProgress} from './fragment-stage.ts';
import {checkSnapshotProgress,snapshotMeta,snapshotRows} from './snapshot-stage.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import type {RecordTransaction} from './record-store.ts';

type State='absent'|'partial'|'complete'|'legacy'|'invalid'|'stale';
type StageReport={state:State;checked:number;expected:number|null;issues:string[]};
const report=(state:State,checked=0,expected:number|null=null,issues:string[]=[]):StageReport=>({state,checked,expected,issues});
const invalid=(code:string,checked=0,expected:number|null=null)=>report('invalid',checked,expected,[code]);
function pointer(raw:string|undefined,allowNull:boolean){
 if(raw===undefined)return {valid:true,id:null,present:false};
 try{const value:unknown=JSON.parse(raw);return {valid:true,id:value===null&&allowNull?null:uuid(value,'image'),present:true}}catch{return {valid:false,id:null,present:true}}
}
async function fragment(t:RecordTransaction,space:WorkspaceId,cursor:Cursor|null):Promise<StageReport>{
 const raw=await t.get(fragmentMeta);
 if(raw===undefined)return (await t.scan(fragmentRows,1)).length||(await t.scan(fragmentIds,1)).length?invalid('orphan-fragment-records'):report('absent');
 let p:FragmentProgress;
 try{const value:unknown=JSON.parse(raw);checkFragmentProgress(value,space);p=value}catch{return invalid('fragment-checkpoint-invalid')}
 if(cursor===null)return invalid('fragment-without-live-header',0,p.offset);
 if(p.from!==cursor)return report('stale',0,p.offset,['fragment-cursor-mismatch']);
 const {checked,issue}=await checkFragmentContent(t,p);
 if(issue)return invalid(issue,checked,p.offset);
 return report(p.offset===p.total?'complete':'partial',checked,p.offset);
}
async function snapshot(t:RecordTransaction,space:WorkspaceId,cursor:Cursor|null,active:ReturnType<typeof pointer>,retired:ReturnType<typeof pointer>):Promise<StageReport>{
 const raw=await t.get(snapshotMeta),legacy=(await t.scan(snapshotRows,1)).length>0;
 if(raw===undefined)return legacy?invalid('orphan-legacy-snapshot'):report('absent');
 let p:SnapshotProgress;
 try{const value:unknown=JSON.parse(raw);checkSnapshotProgress(value,space);p=value}catch{return invalid('snapshot-checkpoint-invalid')}
 if(!active.valid||!retired.valid||active.id===p.snapshotId||retired.present&&retired.id===p.snapshotId)return invalid('snapshot-pointer-conflict',0,p.count);
 if(cursor!==null&&BigInt(p.cursor)<BigInt(cursor))return report('stale',0,p.count,['snapshot-cursor-behind-live']);
 const candidate=imageTransaction(t,p.snapshotId),wallet=await candidate.get('wallet:balance');
 if(wallet===undefined)return report(legacy?'legacy':'invalid',0,p.count,[legacy?'legacy-snapshot-layout':'snapshot-wallet-missing']);
 let balance:number;
 try{balance=JSON.parse(wallet)}catch{return invalid('snapshot-wallet-invalid',0,p.count)}
 if(!Number.isSafeInteger(balance))return invalid('snapshot-wallet-invalid',0,p.count);
 if(legacy)return invalid('mixed-snapshot-layout',0,p.count);
 const {checked,issue}=await checkSnapshotContent(candidate,p,balance);
 if(issue)return invalid(issue,checked,p.count);
 return report(p.complete?'complete':'partial',checked,p.count);
}
// A consistent local read only. No network authorization, hash authenticity,
// full projection-index verification, repair, or guarantee of publishability.
export async function inspectStaging(t:RecordTransaction,space:WorkspaceId){
 const active=pointer(await t.get(activeImageKey),false),retired=pointer(await t.get(retiredImageKey),true);
 let cursor:Cursor|null=null,headerValid=true;
 const raw=await t.get('meta');
 if(raw!==undefined){try{const m=JSON.parse(raw);cursor=counter(m.cursor,'cursor')}catch{headerValid=false}}
 const issues:string[]=[];
 if(!headerValid)issues.push('live-cursor-invalid');
 if(!active.valid)issues.push('active-pointer-invalid');
 if(!retired.valid)issues.push('retired-pointer-invalid');
 if(retired.present&&retired.valid&&active.valid&&retired.id===active.id)issues.push('retired-pointer-aliases-live');
 if(active.present&&raw===undefined)issues.push('active-pointer-without-header');
 return {issues,fragment:await fragment(t,space,cursor),snapshot:await snapshot(t,space,cursor,active,retired)};
}
