import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {setImmediate as turn} from 'node:timers/promises';
import test from 'node:test';
import {createBackupDownloadSink} from '../src/services/v3/backup-download.ts';

function deferred(){
 let release;
 const ready=new Promise(resolve=>{release=resolve});
 return {ready,release};
}
const read=async url=>Array.from(new Uint8Array(await resolveObjectURL(url).arrayBuffer()));

function directory({write,close,abort,getFile}={}){
 const sequence=[],chunks=[];
 const writer={
  async write(bytes){sequence.push('write '+bytes[0]);await write?.(bytes);chunks.push(bytes)},
  async close(){sequence.push('close');await close?.()},
  async abort(){sequence.push('abort');await abort?.()}
 };
 return {sequence,open:async()=>({
  async getFileHandle(name,{create}){
   assert.ok(create);assert.match(name,/^todo-v3-export-/);
   return {
    async createWritable(){sequence.push('create');return writer},
    async getFile(){sequence.push('file');return getFile?getFile(chunks):new Blob(chunks)}
   };
  },
  async removeEntry(){sequence.push('remove')}
 })};
}

test('备份下载等待存储初始化，依次写入所有已提交片段再生成唯一文件',async()=>{
 const started=deferred(),gate=deferred();
 const sink=await createBackupDownloadSink(async()=>{
  started.release();await gate.ready;throw Error('synthetic storage unavailable');
 });
 try{
  const first=sink.write(Uint8Array.of(1,2));await started.ready;
  const later=sink.write(Uint8Array.of(3));
  const seal=sink.seal();
  const duplicate=assert.rejects(sink.seal(),/closed/);
  const late=assert.rejects(sink.write(Uint8Array.of(4)),/closed/);
  await turn();gate.release();
  const [,,file]=await Promise.all([first,later,seal,duplicate,late]);
  assert.equal(file.mode,'bounded-blob');assert.equal(file.size,3);
  assert.deepEqual(await read(file.url),[1,2,3]);
  await sink.dispose();assert.equal(resolveObjectURL(file.url),undefined);
 }finally{gate.release();await sink.dispose()}
});

test('文件存储的并发请求按提交顺序写入和封口，临时文件只删除一次',async()=>{
 const started=deferred(),gate=deferred();
 const store=directory({write:async b=>{if(b[0]===1){started.release();await gate.ready}}});
 const sink=await createBackupDownloadSink(store.open);
 try{
  const first=sink.write(Uint8Array.of(1));await started.ready;
  const second=sink.write(Uint8Array.of(2,3)),file=sink.seal();
  await turn();assert.deepEqual(store.sequence,['create','write 1']);
  gate.release();
  const [,,sealed]=await Promise.all([first,second,file]);
  assert.equal(sealed.mode,'opfs');assert.deepEqual(await read(sealed.url),[1,2,3]);
 }finally{gate.release();await Promise.all([sink.dispose(),sink.dispose()])}
 assert.deepEqual(store.sequence,['create','write 1','write 2','close','file','remove']);
});

test('中途取消会等待正在写入的操作并丢弃后续片段，不再发布下载文件',async()=>{
 const started=deferred(),gate=deferred();
 const store=directory({write:async()=>{started.release();await gate.ready}});
 const sink=await createBackupDownloadSink(store.open);
 const first=assert.rejects(sink.write(Uint8Array.of(5)),/closed/);await started.ready;
 const second=assert.rejects(sink.write(Uint8Array.of(6)),/closed/);
 const file=assert.rejects(sink.seal(),/closed/);
 const cleaned=sink.dispose();
 await turn();gate.release();
 await Promise.all([first,second,file,cleaned]);
 assert.deepEqual(store.sequence,['create','write 5','abort','remove']);
 await assert.rejects(sink.write(Uint8Array.of(7)),/closed/);
 await assert.rejects(sink.seal(),/closed/);
});

test('备份写入失败后禁止发布部分内容，写入器中止失败仍清理临时文件',async()=>{
 const store=directory({write:()=>{throw Error('synthetic write failure')},abort:()=>{throw Error('synthetic abort failure')}});
 const sink=await createBackupDownloadSink(store.open);
 try{
  await assert.rejects(sink.write(Uint8Array.of(8)),/synthetic write failure/);
  await assert.rejects(sink.write(Uint8Array.of(9)),/size mismatch/);
  await assert.rejects(sink.seal(),/size mismatch/);
 }finally{await sink.dispose()}
 assert.deepEqual(store.sequence,['create','write 8','abort','remove']);
});

test('文件封口失败后释放写入器，取消未启动的下载不创建临时文件',async()=>{
 const store=directory({close:()=>{throw Error('synthetic close failure')}});
 const unused=await createBackupDownloadSink(store.open);await unused.dispose();
 assert.deepEqual(store.sequence,[]);
 const sink=await createBackupDownloadSink(store.open);
 try{
  await sink.write(Uint8Array.of(3));
  await assert.rejects(sink.seal(),/synthetic close failure/);
 }finally{await sink.dispose()}
 assert.deepEqual(store.sequence,['create','write 3','close','abort','remove']);
});

test('内存回退按实际字节拼接跨页片段，写入完成后可复用原缓冲区',async()=>{
 const sink=await createBackupDownloadSink(async()=>{throw Error('unsupported')});
 try{
  const input=new Uint8Array(65539),expected=new Uint8Array(3*input.length+1);
  await sink.write(Uint8Array.of(19));expected[0]=19;
  for(let i=0;i<3;i++){
   for(let j=0;j<input.length;j++)input[j]=(i*11+j*23)%253;
   expected.set(input,1+i*input.length);
   await sink.write(input);input.fill(0);
  }
  const file=await sink.seal();
  assert.equal(file.mode,'bounded-blob');assert.equal(file.size,expected.length);
  assert.deepEqual(new Uint8Array(await resolveObjectURL(file.url).arrayBuffer()),expected);
 }finally{await sink.dispose()}
});

test('打开临时目录期间取消不会创建文件，重复释放等待同一次清理',async()=>{
 const store=directory(),started=deferred(),gate=deferred();
 const sink=await createBackupDownloadSink(async()=>{
  started.release();await gate.ready;return store.open();
 });
 const first=assert.rejects(sink.write(Uint8Array.of(3)),/closed/);
 await started.ready;
 const dispose=sink.dispose();assert.equal(sink.dispose(),dispose);
 gate.release();await Promise.all([first,dispose]);
 assert.deepEqual(store.sequence,[]);
});

test('浏览器不能创建文件写入器时先清理临时文件，越界后禁止继续或生成文件',async()=>{
 const events=[];
 const sink=await createBackupDownloadSink(async()=>({
  async getFileHandle(){return {async createWritable(){throw Error('unavailable')}}},
  async removeEntry(){events.push('removed')}
 }));
 try{
  const block=new Uint8Array(1024*1024);
  await sink.write(block);
  assert.equal(sink.mode,'bounded-blob');assert.deepEqual(events,['removed']);
  for(let i=1;i<8;i++)await sink.write(block);
  await assert.rejects(sink.write(Uint8Array.of(1)),/cannot deliver large streamed backup/);
  await assert.rejects(sink.write(Uint8Array.of(2)),/size mismatch/);
  await assert.rejects(sink.seal(),/size mismatch/);
 }finally{await sink.dispose()}
 assert.deepEqual(events,['removed']);
});

test('封口或读取文件期间取消会等待底层操作并阻止发布下载链接',async()=>{
 for(const phase of ['close','getFile']){
  const started=deferred(),gate=deferred();
  const store=directory({[phase]:async chunks=>{
   started.release();await gate.ready;
   if(chunks)return new Blob(chunks);
  }});
  const sink=await createBackupDownloadSink(store.open);
  await sink.write(Uint8Array.of(8));
  const seal=assert.rejects(sink.seal(),/closed/);await started.ready;
  const disposed=sink.dispose();
  await turn();assert.ok(!store.sequence.includes('remove'));
  gate.release();await Promise.all([seal,disposed]);
  assert.deepEqual(store.sequence,['create','write 8','close',...(phase==='getFile'?['file']:[]),'remove']);
 }
});

test('存储返回的文件长度与已写入长度不符时不提供下载链接',async()=>{
 const store=directory({getFile:async()=>new Blob([])});
 const sink=await createBackupDownloadSink(store.open);
 try{
  await sink.write(Uint8Array.of(17));
  await assert.rejects(sink.seal(),/size mismatch/);
  await assert.rejects(sink.seal(),/closed/);
 }finally{await sink.dispose()}
 assert.deepEqual(store.sequence,['create','write 17','close','file','remove']);
});
