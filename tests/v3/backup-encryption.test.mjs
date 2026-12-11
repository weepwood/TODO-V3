import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync,createDecipheriv,randomBytes} from 'node:crypto';
import {encryptBackup,decryptBackup,ENCRYPTED_SEGMENT_BYTES as N,ENCRYPTED_KDF_ITERATIONS} from '../../src/services/v3/backup-encryption.ts';
import {exportIsolatedBackupEnvelope,restoreIsolatedBackupEnvelope} from '../../src/services/v3/isolated-encrypted-backup.ts';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {inspectBackup} from '../../src/services/v3/backup-codec.ts';
import {fullBackupSections} from '../../src/core/v3/backup-registry.ts';
import {richSource} from './fixtures/rich-backup.mjs';
import {sqliteFixture} from './sqlite-fixture.mjs';
const pass=()=>randomBytes(24).toString('hex'),mode=p=>({kind:'encrypted',passphrase:p}),plain={kind:'plaintext',acknowledgeUnencrypted:true};
const blob=b=>new Blob([b]),flip=(b,i)=>{const a=Buffer.from(b);a[i]^=1;return a};
const seal=async(data,p)=>{const out=[];const result=await encryptBackup(async write=>{for(let i=0;i<data.length;i+=17319)await write(data.subarray(i,i+17319));return 'done'},async b=>out.push(Buffer.from(b)),p);return {data:Buffer.concat(out),result}};
const decode=async(b,p)=>{const out=[];for await(const v of decryptBackup(blob(b),p))out.push(Buffer.from(v));return Buffer.concat(out)};
test('encrypted envelope independent Node crypto interoperability, random salt/nonce, full and short segments',async()=>{
 const p=pass(),source=randomBytes(N*2+37),a=await seal(source,p),b=await seal(source,p);
 assert.equal(a.result.segments,3);assert.equal(a.result.encryptedBytes,a.data.length);assert.equal(a.result.plaintextBytes,source.length);assert.equal(a.result.result,'done');
 assert.notDeepEqual(a.data.subarray(8,24),b.data.subarray(8,24));assert.notDeepEqual(a.data.subarray(24,32),b.data.subarray(24,32));assert.deepEqual(await decode(a.data,p),source);
 const header=a.data.subarray(0,32),key=pbkdf2Sync(p,header.subarray(8,24),ENCRYPTED_KDF_ITERATIONS,32,'sha256');let pos=32,seq=0;const output=[];
 try{for(;;){const size=a.data.readUInt32BE(pos),len=a.data.subarray(pos,pos+4),counter=Buffer.alloc(4);counter.writeUInt32BE(seq++);pos+=4;
 const d=createDecipheriv('aes-256-gcm',key,Buffer.concat([header.subarray(24,32),counter]));d.setAAD(Buffer.concat([header,counter,len]));d.setAuthTag(a.data.subarray(pos+size,pos+size+16));
 output.push(Buffer.concat([d.update(a.data.subarray(pos,pos+size)),d.final()]));pos+=size+16;if(!size)break;
 }assert.equal(pos,a.data.length);assert.deepEqual(Buffer.concat(output),source)}finally{key.fill(0)}
});
test('encrypted envelope rejects wrong password, header/ciphertext/tag tampering, reordering, replay, truncation, trailing bytes, invalid length',async()=>{
 const p=pass(),{data:b}=await seal(randomBytes(N*2+7),p),block=N+20,first=b.subarray(32,32+block),second=b.subarray(32+block,32+2*block),rest=b.subarray(32+2*block);
 const len=Buffer.from(b);len.writeUInt32BE(N+1,32);
 const cases=[['wrong',b,pass(),/authentication/],['magic',flip(b,0),p,/header/],['salt',flip(b,8),p,/authentication/],['nonce',flip(b,24),p,/authentication/],['ciphertext',flip(b,50),p,/authentication/],['tag',flip(b,32+4+N),p,/authentication/],['swap',Buffer.concat([b.subarray(0,32),second,first,rest]),p,/authentication/],['duplicate',Buffer.concat([b.subarray(0,32),first,first,rest]),p,/authentication/],['drop',Buffer.concat([b.subarray(0,32),second,rest]),p,/authentication/],['missing terminator',b.subarray(0,-20),p,/truncated/],['truncated tag',b.subarray(0,-1),p,/truncated/],['terminator',flip(b,b.length-1),p,/authentication/],['trailing',Buffer.concat([b,Buffer.of(0)]),p,/ending/],['oversize',len,p,/segment/]];
 for(const [name,input,password,error] of cases)await assert.rejects(decode(input,password),error,name);
 console.log('ENCRYPTION_NEGATIVE',cases.length);
});
test('encrypted rich backup isolated restore exact registered sections, attachment, no replay; legacy explicit plaintext fence',async()=>{
 const store=sqliteFixture();try{
 const src=await richSource(store),p=pass(),{data}=await seal(src.file,p),r=createIsolatedRecovery(store);
 const original=await store.transact(src.scope,'readonly',t=>t.scan(''));
 const wrong=pass();await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(data),mode(wrong)),/authentication/);
 assert.equal((await r.list()).roots.length,0);assert.equal((await r.listPending()).attempts.length,0);
 await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(src.file),mode(p)),/no plaintext fallback/);
 await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(data),plain),/requires passphrase/);
 await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(src.file),{kind:'plaintext'}),/acknowledgement/);
 await assert.rejects(inspectBackup((async function*(){yield data})(),async()=>{}),/JSON|backup|Unexpected|position/i);
 const encrypted=await restoreIsolatedBackupEnvelope(store,blob(data),mode(p)),legacy=await restoreIsolatedBackupEnvelope(store,blob(src.file),plain);
 assert.equal(encrypted.root.sha256,src.info.sha256);assert.equal(legacy.root.sha256,src.info.sha256);
 const a=await r.open(encrypted.root.id),b=await r.open(legacy.root.id);
 const all=async it=>{const v=[];for await(const x of it)v.push(x);return v};
 let count=0;for(const section of fullBackupSections){const records=await all(a.records(section));assert.deepEqual(records,await all(b.records(section)));count+=records.length}
 assert.equal(count,src.info.count);assert.deepEqual(await a.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await a.nextPush(),null);
 assert.deepEqual(Buffer.concat((await all(a.attachment(src.attachment.id))).map(Buffer.from)),Buffer.from('proof'));
 assert.deepEqual(await store.transact(src.scope,'readonly',t=>t.scan('')),original);
 const exported=[];await exportIsolatedBackupEnvelope(mode(p),async write=>{await write(src.file);return 1},async b=>exported.push(Buffer.from(b)));
 assert.deepEqual(await decode(Buffer.concat(exported),p),src.file);
 let writes=0;await assert.rejects(exportIsolatedBackupEnvelope({kind:'plaintext'},async()=>{writes++;},async()=>{}),/acknowledgement/);assert.equal(writes,0);
 const visible=[];await exportIsolatedBackupEnvelope(plain,async write=>write(src.file),async b=>visible.push(Buffer.from(b)));assert.deepEqual(Buffer.concat(visible),src.file);
 // No passphrase or raw derived key is present in the archive or logical store.
 const key=pbkdf2Sync(p,data.subarray(8,24),ENCRYPTED_KDF_ITERATIONS,32,'sha256');
 try{assert.equal(data.includes(Buffer.from(p)),false);assert.equal(data.includes(key),false);const dump=JSON.stringify(await store.transact('backup-restore-generation:'+encrypted.root.id,'readonly',t=>t.scan('')));assert.equal(dump.includes(p),false);assert.equal(dump.includes(key.toString('hex')),false)}finally{key.fill(0)}
 }finally{store.destroy()}
});
test('encrypted late authentication failure cleans staged candidate, preserves prior published root; cancellation and capacity fail closed',async()=>{
 const store=sqliteFixture();try{
 const src=await richSource(store),p=pass(),{data}=await seal(src.file,p),r=createIsolatedRecovery(store),prior=await restoreIsolatedBackupEnvelope(store,blob(data),mode(p));
 const published=await r.list(),source=await store.transact(src.scope,'readonly',t=>t.scan(''));
 for(const b of [flip(data,data.length-1),data.subarray(0,-20),Buffer.concat([data,Buffer.of(1)])]){
 await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(b),mode(p)),/authentication|truncated|ending/);
 assert.deepEqual(await r.list(),published);assert.equal((await r.listPending()).attempts.length,0);
 }
 await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(data),mode(p),async()=>({usage:0,quota:1})),/capacity insufficient/);
 const controller=new AbortController();await assert.rejects(restoreIsolatedBackupEnvelope(store,blob(data),mode(p),undefined,{signal:controller.signal,checkpoint(phase){if(phase==='batch')controller.abort()}}),/abort/i);
 assert.deepEqual(await r.list(),published);assert.equal((await r.listPending()).attempts.length,0);
 assert.equal((await r.open(prior.root.id)).root.sha256,src.info.sha256);assert.deepEqual(await store.transact(src.scope,'readonly',t=>t.scan('')),source);
 }finally{store.destroy()}
});
test('producer error, sink error and cancellation never emit authenticated terminator; empty/invalid passphrase rejected',async()=>{
 const p=pass(),b=randomBytes(N),chunks=[];
 await assert.rejects(encryptBackup(async write=>{await write(b);throw Error('producer failed')},async x=>chunks.push(Buffer.from(x)),p),/producer failed/);
 await assert.rejects(decode(Buffer.concat(chunks),p),/truncated/);
 await assert.rejects(encryptBackup(async write=>write(b),async()=>{throw Error('sink failed')},p),/sink failed/);
 await assert.rejects(encryptBackup(async()=>{},async()=>{},p),/empty/);
 let calls=0;await assert.rejects(encryptBackup(async()=>{},async()=>{calls++},'short'),/passphrase/);assert.equal(calls,0);
 const controller=new AbortController();controller.abort();await assert.rejects(encryptBackup(async()=>{},async()=>{},p,controller.signal),/abort/i);
});
