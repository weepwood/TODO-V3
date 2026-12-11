import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {encryptBackup} from '../../src/services/v3/backup-encryption.ts';
import {inventoryEncryptedCopy,verifyEncryptedCopy,restoreDisasterCopy,LOST_BACKUP_PASSPHRASE_MESSAGE} from '../../src/services/v3/isolated-disaster-recovery.ts';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {richSource} from './fixtures/rich-backup.mjs';
import {sqliteFixture} from './sqlite-fixture.mjs';

test('disaster inventory streaming checksum, explicit lost-phrase refusal, damaged and wrong-phrase copies fail closed',async()=>{
 const source=sqliteFixture(),target=sqliteFixture();
 try{
  const rich=await richSource(source),phrase=randomBytes(32).toString('hex'),out=[];
  await encryptBackup(write=>write(rich.file),async b=>out.push(Buffer.from(b)),phrase);
  const bytes=Buffer.concat(out),file=new Blob([bytes]),inventory=await inventoryEncryptedCopy(file);
  assert.deepEqual(inventory,{format:'todo-v3-encrypted-copy-v1',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  assert.deepEqual(await verifyEncryptedCopy(file,inventory),inventory);
  const noStorage={async transact(){throw Error('unexpected storage access')}};
  await assert.rejects(restoreDisasterCopy(noStorage,file,inventory,{kind:'lost'}),e=>e.message===LOST_BACKUP_PASSPHRASE_MESSAGE);
  const recovery=createIsolatedRecovery(target),pristine=await recovery.list();
  const mode={kind:'passphrase',passphrase:phrase},bad=Buffer.from(bytes);bad[bad.length-1]^=1;
  const damaged=new Blob([bad]),badInventory=await inventoryEncryptedCopy(damaged);
  for(const [input,expected,credential,error] of [
   [file.slice(0,-1),inventory,mode,/size mismatch/],
   [damaged,inventory,mode,/checksum mismatch/],
   [damaged,badInventory,mode,/authentication/],
   [file,inventory,{kind:'passphrase',passphrase:randomBytes(32).toString('hex')},/authentication/],
   [file,{...inventory,bytes:-1},mode,/invalid encrypted copy inventory/],
   [file,{...inventory,sha256:'f'.repeat(64)},mode,/checksum mismatch/],
   [file,{...inventory,extra:true},mode,/invalid encrypted copy inventory/]
  ]){
   await assert.rejects(restoreDisasterCopy(target,input,expected,credential),error);
   assert.deepEqual(await recovery.list(),pristine);assert.equal((await recovery.listPending()).attempts.length,0);
  }
  const ctl=new AbortController();ctl.abort();await assert.rejects(verifyEncryptedCopy(file,inventory,ctl.signal),/abort/i);
  await assert.rejects(inventoryEncryptedCopy(new Blob([rich.file])),/invalid encrypted disaster copy/);
  for(const size of [52,72]){
   const tooShort=new Blob([Buffer.from('TV3ENC1\n'),Buffer.alloc(size-8)]);
   await assert.rejects(inventoryEncryptedCopy(tooShort),/invalid encrypted disaster copy/);
   await assert.rejects(verifyEncryptedCopy(tooShort,{...inventory,bytes:size}),/invalid encrypted copy inventory/);
  }
  const restored=await restoreDisasterCopy(target,file,inventory,mode),opened=await recovery.open(restored.root.id);
  assert.equal(restored.root.sha256,rich.info.sha256);assert.equal(restored.root.records,rich.info.count);
  assert.deepEqual(await opened.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await opened.nextPush(),null);
  const attachment=[];for await(const b of opened.attachment(rich.attachment.id))attachment.push(Buffer.from(b));
  assert.deepEqual(Buffer.concat(attachment),Buffer.from('proof'));
  assert.deepEqual(await inventoryEncryptedCopy(file),inventory);
 }finally{source.destroy();target.destroy()}
});
