// Independent envelope around the canonical backup byte stream. Web Crypto
// owns the non-extractable AES key; no password/key is stored in the archive.
import {BACKUP_BYTES_LIMIT} from './backup-codec.ts';
const magic=new TextEncoder().encode('TV3ENC1\n');
export const ENCRYPTED_SEGMENT_BYTES=256*1024;
export const ENCRYPTED_KDF_ITERATIONS=600_000;
const HEADER_BYTES=32,TAG_BYTES=16,LENGTH_BYTES=4;
export const ENCRYPTED_BACKUP_MIN_BYTES=HEADER_BYTES+2*(TAG_BYTES+LENGTH_BYTES)+1;
export const ENCRYPTED_BACKUP_BYTES_LIMIT=HEADER_BYTES+BACKUP_BYTES_LIMIT+(Math.ceil(BACKUP_BYTES_LIMIT/ENCRYPTED_SEGMENT_BYTES)+1)*(TAG_BYTES+LENGTH_BYTES);
const same=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const u32=(n:number)=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,n);return b};
const readU32=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(0);
const bytes=(...parts:Uint8Array[])=>{const out=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let i=0;for(const b of parts){out.set(b,i);i+=b.length}return out};
const abort=(signal?:AbortSignal)=>signal?.throwIfAborted();
const read=async(file:Blob,offset:number,n:number)=>{if(offset+n>file.size)throw Error('truncated encrypted backup');return new Uint8Array(await file.slice(offset,offset+n).arrayBuffer())};
async function derive(passphrase:string,header:Uint8Array<ArrayBuffer>){
 if(typeof passphrase!=='string'||passphrase.length>1024)throw Error('invalid backup passphrase');
 // TextEncoder silently replaces lone UTF-16 surrogates with U+FFFD.
 // Reject those aliases; do not trim or normalize valid Unicode passwords.
 for(let i=0;i<passphrase.length;i++){
  const n=passphrase.charCodeAt(i);
  if(n>=0xd800&&n<=0xdbff){const low=passphrase.charCodeAt(++i);if(!(low>=0xdc00&&low<=0xdfff))throw Error('invalid backup passphrase Unicode')}
  else if(n>=0xdc00&&n<=0xdfff)throw Error('invalid backup passphrase Unicode');
 }
 const raw=new TextEncoder().encode(passphrase);
 try{
  if(raw.length<12||raw.length>1024)throw Error('backup passphrase must contain 12–1024 UTF-8 bytes');
  const material=await crypto.subtle.importKey('raw',raw,'PBKDF2',false,['deriveKey']);
  return await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:header.slice(8,24),iterations:ENCRYPTED_KDF_ITERATIONS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }finally{raw.fill(0)}
}
function params(header:Uint8Array<ArrayBuffer>,seq:number,length:number){
 if(!Number.isInteger(seq)||seq<0||seq>Math.ceil(BACKUP_BYTES_LIMIT/ENCRYPTED_SEGMENT_BYTES))throw Error('encrypted backup segment limit');
 const counter=u32(seq);
 return {name:'AES-GCM',iv:bytes(header.subarray(24,32),counter),additionalData:bytes(header,counter,u32(length)),tagLength:128};
}
export async function encryptedBackupKind(file:Blob):Promise<'encrypted'|'other'>{
 return same(new Uint8Array(await file.slice(0,magic.length).arrayBuffer()),magic)?'encrypted':'other';
}
// Caller publishes/seals the destination only after this function succeeds;
// any failed or canceled producer must discard its partial output.
export async function encryptBackup<T>(produce:(write:(chunk:Uint8Array)=>Promise<void>)=>Promise<T>,sink:(chunk:Uint8Array)=>Promise<void>,passphrase:string,signal?:AbortSignal){
 abort(signal);
 const header=bytes(magic,crypto.getRandomValues(new Uint8Array(24))),key=await derive(passphrase,header);
 abort(signal);
 const buffer=new Uint8Array(ENCRYPTED_SEGMENT_BYTES);
 let used=0,total=0,seq=0,written=HEADER_BYTES,active=true,failed=false;
 let pending:Promise<void>|undefined;
 const check=()=>{abort(signal);if(failed)throw Error('encrypted backup writer failed')};
 const emit=async(length:number)=>{
  check();
  const sealed=new Uint8Array(await crypto.subtle.encrypt(params(header,seq,length),key,buffer.subarray(0,length)));
  check();
  await sink(bytes(u32(length),sealed));check();written+=LENGTH_BYTES+sealed.length;seq++;
 };
 try{
  await sink(header.slice());check();
  const result=await produce(chunk=>{
   if(!active||pending||failed){failed=true;const rejected=Promise.reject(Error('encrypted backup writer not sequential'));void rejected.catch(()=>{});return rejected}
   const task=(async()=>{
    check();if(!(chunk instanceof Uint8Array))throw Error('invalid backup chunk');
    total+=chunk.length;if(total>BACKUP_BYTES_LIMIT)throw Error('backup exceeds byte budget');
    for(let pos=0;pos<chunk.length;){check();const n=Math.min(buffer.length-used,chunk.length-pos);buffer.set(chunk.subarray(pos,pos+n),used);used+=n;pos+=n;
     if(used===buffer.length){await emit(used);buffer.fill(0);used=0}
    }
   })();
   pending=task;
   // Observe even a producer that forgets to await its write.
   void task.then(()=>{pending=undefined},()=>{failed=true;pending=undefined});
   return task;
  });
  active=false;if(pending||failed)throw Error('encrypted backup producer did not complete writes');
  if(total===0)throw Error('empty backup');
  if(used)await emit(used);
  // The authenticated zero-length terminator distinguishes a complete
  // stream from any truncated prefix (including whole-segment truncation).
  await emit(0);abort(signal);
  return {result,plaintextBytes:total,encryptedBytes:written,segments:seq-1};
 }finally{
  active=false;failed=true;
  // An already-started sink may finish, but never after our return/rejection.
  // The caller still must discard the incomplete destination.
  await pending?.catch(()=>{});buffer.fill(0);
 }
}
// Each yielded segment has already authenticated. The consumer MUST remain
// invisible until the final authenticated terminator and exact EOF pass.
export async function* decryptBackup(file:Blob,passphrase:string,signal?:AbortSignal):AsyncGenerator<Uint8Array<ArrayBuffer>>{
 abort(signal);
 if(!Number.isSafeInteger(file.size)||file.size<ENCRYPTED_BACKUP_MIN_BYTES||file.size>ENCRYPTED_BACKUP_BYTES_LIMIT)throw Error('invalid encrypted backup size');
 const header=await read(file,0,HEADER_BYTES);
 if(!same(header.subarray(0,8),magic))throw Error('unsupported encrypted backup header');
 const key=await derive(passphrase,header);abort(signal);
 let offset=HEADER_BYTES,seq=0,total=0,short=false;
 for(;;){
  abort(signal);
  const length=readU32(await read(file,offset,LENGTH_BYTES));offset+=LENGTH_BYTES;
  if(length>ENCRYPTED_SEGMENT_BYTES||short&&length!==0||total+length>BACKUP_BYTES_LIMIT)throw Error('invalid encrypted backup segment');
  const sealed=await read(file,offset,length+TAG_BYTES);offset+=sealed.length;
  let opened:Uint8Array<ArrayBuffer>;
  try{opened=new Uint8Array(await crypto.subtle.decrypt(params(header,seq,length),key,sealed))}
  catch{throw Error('backup authentication failed')}
  try{
   abort(signal);seq++;
   if(length===0){if(!total||offset!==file.size)throw Error('invalid encrypted backup ending');return}
   total+=length;short=length<ENCRYPTED_SEGMENT_BYTES;yield opened;
  }finally{opened.fill(0)}
 }
}
