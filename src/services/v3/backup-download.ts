// File-backed exports stream into a temporary OPFS file. The memory
// fallback has a separate bound from the backup format's overall limit.
const SMALL_DOWNLOAD_LIMIT=8*1024*1024;
const PAGE_BYTES=64*1024;

type OpenDirectory=()=>Promise<FileSystemDirectoryHandle>;

export async function createBackupDownloadSink(openDirectory:OpenDirectory=()=>navigator.storage.getDirectory()){
 let root:FileSystemDirectoryHandle|undefined,name:string|undefined;
 let handle:FileSystemFileHandle|undefined,writer:FileSystemWritableFileStream|undefined;
 let mode:'opfs'|'bounded-blob'='bounded-blob',initialized=false;
 let chunks:Uint8Array<ArrayBuffer>[]=[],size=0,url:string|undefined;
 let pending=Promise.resolve(),cleanup:Promise<void>|undefined;
 let closed=false,failed=false,disposed=false;

 async function removeTemporary(){
  if(!root||!name)return;
  try{await root.removeEntry(name);name=undefined}catch{ /* best effort, retry on disposal */ }
 }
 async function init(){
  try{
   root=await openDirectory();
   if(disposed)return;
   name='todo-v3-export-'+crypto.randomUUID();
   handle=await root.getFileHandle(name,{create:true});
   if(!disposed&&typeof handle.createWritable==='function')writer=await handle.createWritable();
  }catch{ /* unsupported or quota; only the bounded fallback is allowed */ }
  if(writer)mode='opfs';
  else await removeTemporary();
  initialized=true;
 }
 function check(){
  if(disposed)throw Error('backup sink closed');
  if(failed)throw Error('backup sink size mismatch');
 }

 // Queue initialization, writes and sealing together. Closing admission
 // must not cancel previously accepted writes. Only disposal cancels them.
 function enqueue<T>(action:()=>Promise<T>):Promise<T>{
  if(closed)return Promise.reject(Error('backup sink closed'));
  const result=pending.then(async()=>{
   check();
   if(!initialized){await init();check()}
   return action();
  });
  pending=result.then(()=>{},()=>{failed=true});
  return result;
 }

 // Keep at most 128 pages, even if the source emits very small records.
 function append(bytes:Uint8Array){
  if(size+bytes.byteLength>SMALL_DOWNLOAD_LIMIT)throw Error('browser cannot deliver large streamed backup');
  let offset=0;
  while(offset<bytes.byteLength){
   const used=(size+offset)%PAGE_BYTES;
   if(!used)chunks.push(new Uint8Array(PAGE_BYTES));
   const length=Math.min(PAGE_BYTES-used,bytes.byteLength-offset);
   chunks[chunks.length-1].set(bytes.subarray(offset,offset+length),used);
   offset+=length;
  }
 }
 // As with a stream, callers keep a chunk intact until its write resolves.
 // Check capacity before copying. Always take ownership of retained bytes.
 function write(bytes:Uint8Array){
  return enqueue(async()=>{
   const length=bytes.byteLength;
   if(!length)return;
   if(writer){await writer.write(new Uint8Array(bytes));check()}
   else append(bytes);
   size+=length;
  });
 }
 function seal(){
  const result=enqueue(async()=>{
   let file:Blob;
   if(writer){
    await writer.close();writer=undefined;check();
    file=await handle!.getFile();check();
   }else{
    const end=size%PAGE_BYTES;
    if(end)chunks[chunks.length-1]=chunks[chunks.length-1].subarray(0,end);
    file=new Blob(chunks,{type:'application/x-ndjson'});
   }
   chunks=[];
   if(file.size!==size)throw Error('backup sink size mismatch');
   url=URL.createObjectURL(file);
   return {url,size,mode};
  });
  closed=true;
  return result;
 }
 function dispose(){
  closed=true;disposed=true;
  return cleanup??=pending.then(async()=>{
   if(url){URL.revokeObjectURL(url);url=undefined}
   chunks=[];
   try{await writer?.abort()}catch{ /* removal must still run */ }
   await removeTemporary();
   writer=undefined;handle=undefined;root=undefined;
  });
 }
 return {get mode(){return mode},write,seal,dispose};
}
