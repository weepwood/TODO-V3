import {sha256} from '@noble/hashes/sha2.js';
import {canonical,exact,instant,uuid,counter} from '../../core/v3/contracts.ts';
import {backupSections,legacyFullBackupSections,fullBackupSections,isolatedFullBackupSections,mergedFullBackupSections,validateBackupRecord} from '../../core/v3/backup-registry.ts';
import type {BackupRecord,BackupSection,BackupSource} from '../../core/v3/backup-registry.ts';

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
export const BACKUP_FRAME_LIMIT=32*1024*1024,BACKUP_BYTES_LIMIT=2*1024**3,BACKUP_RECORD_LIMIT=2_000_000;
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const line=(v:unknown)=>{const bytes=encoder.encode(canonical(v)+'\n');if(bytes.length>BACKUP_FRAME_LIMIT)throw Error('backup frame exceeds budget');return bytes};
const profileSections=(profile:BackupHeader['profile'])=>profile==='merged-local-v1'?mergedFullBackupSections:profile==='isolated-local-v1'?isolatedFullBackupSections:profile==='full-local-v2'?fullBackupSections:profile==='full-local-v1'?legacyFullBackupSections:backupSections;
const versionMap=(profile:BackupHeader['profile'])=>Object.fromEntries(profileSections(profile).map(s=>[s,1]));
export type BackupHeader={type:'header';format:'todo-v3-workspace-backup';version:1;profile:'logical-metadata-v1'|'full-local-v1'|'full-local-v2'|'isolated-local-v1'|'merged-local-v1';backupId:string;createdAt:string;source:BackupSource;sections:Record<string,number>;capture?:{writes:'excluded-by-exclusive-lease';preferences:'account-local'}};
export function backupHeader(source:BackupSource,backupId:string,createdAt:string,profile:BackupHeader['profile']='logical-metadata-v1'):BackupHeader{
 const h:BackupHeader={type:'header',format:'todo-v3-workspace-backup',version:1,profile,backupId,createdAt,source,sections:versionMap(profile),...(profile!=='logical-metadata-v1'?{capture:{writes:'excluded-by-exclusive-lease',preferences:'account-local'} as const}:{})};checkHeader(h);return h;
}
function checkHeader(v:unknown):asserts v is BackupHeader{
 const full=!!v&&typeof v==='object'&&['full-local-v1','full-local-v2','isolated-local-v1','merged-local-v1'].includes(String((v as {profile?:unknown}).profile));
 if(!exact(v,['type','format','version','profile','backupId','createdAt','source','sections',...(full?['capture']:[])])||v.type!=='header'||v.format!=='todo-v3-workspace-backup'||v.version!==1||(v.profile!=='logical-metadata-v1'&&v.profile!=='full-local-v1'&&v.profile!=='full-local-v2'&&v.profile!=='isolated-local-v1'&&v.profile!=='merged-local-v1')||!instant(v.createdAt)||canonical(v.sections)!==canonical(versionMap(v.profile))||!exact(v.source,['workspaceId','deviceId','generation']))throw Error('unsupported backup header');
 if(full&&canonical(v.capture)!==canonical({writes:'excluded-by-exclusive-lease',preferences:'account-local'}))throw Error('invalid capture policy');
 uuid(v.backupId,'backup');uuid(v.source.workspaceId,'workspace');uuid(v.source.deviceId,'device');counter(v.source.generation,'revision');
}
type SectionSummary={section:BackupSection;count:number;bytes:number;sha256:string;kinds:Record<string,number>};
const summary=(section:BackupSection):SectionSummary=>({section,count:0,bytes:0,sha256:'',kinds:Object.create(null)});
const countRecord=(s:SectionSummary,r:BackupRecord,b:Uint8Array)=>{s.count++;s.bytes+=b.length;s.kinds[r.kind]=(s.kinds[r.kind]??0)+1};
function order(last:string,r:BackupRecord){if(r.key<=last)throw Error('duplicate or unordered backup key')}
type Records=(section:BackupSection)=>AsyncIterable<BackupRecord>;
type Sink=(chunk:Uint8Array)=>Promise<void>;
export async function exportBackup(header:BackupHeader,records:Records,sink:Sink,finishSource:()=>Promise<void>,signal?:AbortSignal){
 checkHeader(header);const global=sha256.create(),sections:SectionSummary[]=[];let bytes=0,frames=0,count=0;
 async function emit(v:unknown,hashed=true){signal?.throwIfAborted();const b=line(v);bytes+=b.length;if(bytes>BACKUP_BYTES_LIMIT)throw Error('backup exceeds byte budget');if(hashed){global.update(b);frames++}await sink(b);return b}
 await emit(header);
 for(const section of profileSections(header.profile)){
  await emit({type:'section',section,version:1});const s=summary(section),hash=sha256.create();let last='';
  for await(const r of records(section)){
   validateBackupRecord(section,r,header.source);order(last,r);last=r.key;
   if(++count>BACKUP_RECORD_LIMIT)throw Error('backup exceeds record budget');
   const b=await emit({type:'record',section,sequence:s.count+1,...r});hash.update(b);countRecord(s,r,b);
  }
  s.sha256=hex(hash.digest());sections.push(s);await emit({type:'section-end',...s});
 }
 // Caller must verify capture consistency before any valid footer is emitted.
 await finishSource();signal?.throwIfAborted();
 const footer={type:'footer',backupId:header.backupId,sections,count,frames,bytes,sha256:hex(global.digest()),complete:true};
 await emit({...footer,footerSha256:hex(sha256(encoder.encode(canonical(footer))))},false);
 return {count,bytes,sections,sha256:footer.sha256};
}

// Fixed-size bounded scratch buffer, no concatenation of full input/chunks.
// Consumers MUST stage records invisibly; only successful return certifies EOF.
async function* lines(chunks:AsyncIterable<Uint8Array>,signal?:AbortSignal){
 let buffer=new Uint8Array(4096),used=0,total=0;
 for await(const chunk of chunks){
  signal?.throwIfAborted();total+=chunk.length;if(total>BACKUP_BYTES_LIMIT)throw Error('backup exceeds byte budget');
  let start=0;
  while(start<chunk.length){
   const end=chunk.indexOf(10,start),stop=end<0?chunk.length:end+1,part=chunk.subarray(start,stop);
   if(used+part.length>BACKUP_FRAME_LIMIT)throw Error('backup frame exceeds budget');
   if(used+part.length>buffer.length){const next=new Uint8Array(Math.min(BACKUP_FRAME_LIMIT,Math.max(buffer.length*2,used+part.length)));next.set(buffer.subarray(0,used));buffer=next}
   buffer.set(part,used);used+=part.length;start=stop;
   if(end>=0){yield buffer.subarray(0,used);used=0}
  }
 }
 if(used)throw Error('truncated backup frame');
}
function decode(bytes:Uint8Array):unknown{
 const text=decoder.decode(bytes),v:unknown=JSON.parse(text);
 // Canonical byte comparison rejects duplicate keys, BOM, whitespace,
 // noncanonical numeric encodings and alternate escapes.
 if(canonical(v)+'\n'!==text)throw Error('noncanonical backup frame');
 return v;
}
export async function inspectBackup(chunks:AsyncIterable<Uint8Array>,stage:(section:BackupSection,record:BackupRecord)=>Promise<void>,signal?:AbortSignal,verifyFull?:(header:BackupHeader)=>Promise<void>){
 const iterator=lines(chunks,signal)[Symbol.asyncIterator](),global=sha256.create();let bytes=0,frames=0,count=0;
 async function next(hashed=true){signal?.throwIfAborted();const n=await iterator.next();if(n.done)throw Error('truncated backup');if(hashed){global.update(n.value);bytes+=n.value.length;frames++}return {v:decode(n.value),raw:n.value}}
 try{
  const {v:header}=await next();checkHeader(header);const sections:SectionSummary[]=[];
  for(const section of profileSections(header.profile)){
   const {v:start}=await next();if(canonical(start)!==canonical({type:'section',section,version:1}))throw Error('backup section mismatch');
   const s=summary(section),hash=sha256.create();let last='';
   for(;;){
    const {v,raw}=await next();
    if(exact(v,['type','section','sequence','key','kind','payload'])&&v.type==='record'){
     if(v.section!==section||v.sequence!==s.count+1)throw Error('backup sequence mismatch');
     const r={key:v.key,kind:v.kind,payload:v.payload} as BackupRecord;
     validateBackupRecord(section,r,header.source);order(last,r);last=r.key;
     if(++count>BACKUP_RECORD_LIMIT)throw Error('backup exceeds record budget');
     hash.update(raw);countRecord(s,r,raw);await stage(section,r);continue;
    }
    s.sha256=hex(hash.digest());
    if(canonical(v)!==canonical({type:'section-end',...s}))throw Error('backup section checksum or count mismatch');
    sections.push(s);break;
   }
  }
  const footer={type:'footer',backupId:header.backupId,sections,count,frames,bytes,sha256:hex(global.digest()),complete:true};
  const {v}=await next(false);
  if(canonical(v)!==canonical({...footer,footerSha256:hex(sha256(encoder.encode(canonical(footer))))}))throw Error('backup footer checksum or count mismatch');
  if(!(await iterator.next()).done)throw Error('trailing backup data');
  if(header.profile!=='logical-metadata-v1'){if(!verifyFull)throw Error('full backup requires isolated validation stage');await verifyFull(header)}
  return {header,count,bytes,sections,sha256:footer.sha256};
 }finally{await iterator.return?.(undefined)}
}
