import type {RecordStore,RecordTransaction} from './record-store.ts';
type Invoke=<T>(cmd:string,args:Record<string,unknown>)=>Promise<T>;
type Reply={version:string;rows:[string,string][]};
// Bound read caching independently of the transaction's staged write set.
export const NATIVE_READ_CACHE_BYTES=4*1024*1024,NATIVE_READ_CACHE_ROWS=512;
// IPC reads use a version fence, and a single Rust transaction commits every
// staged record or rejects all writes. No client callback can hold an open SQL
// transaction across the bridge.
export function createV3NativeStore(owner:string,invoke:Invoke,lease:string):RecordStore{
 return {
  async transact<T>(scope:string,mode:'readonly'|'readwrite',fn:(tx:RecordTransaction)=>Promise<T>):Promise<T>{
   const {version}=await invoke<Reply>('native_v3_read',{owner,scope,lease,expected:null,exact:null,prefix:null,after:null,limit:null});
   const staged=new Map<string,string|null>(),cached=new Map<string,string|undefined>();let cacheBytes=0;
   const cacheSize=(k:string,v:string|undefined)=>2*(k.length+(v?.length??0));
   const forget=(k:string)=>{if(cached.has(k)){cacheBytes-=cacheSize(k,cached.get(k));cached.delete(k)}};
   const remember=(k:string,v:string|undefined)=>{
    forget(k);const bytes=cacheSize(k,v);if(bytes>NATIVE_READ_CACHE_BYTES)return;
    while(cached.size>=NATIVE_READ_CACHE_ROWS||cacheBytes+bytes>NATIVE_READ_CACHE_BYTES)forget(cached.keys().next().value!);
    cached.set(k,v);cacheBytes+=bytes;
   };
   const read=(exact:string|null,prefix:string|null,after:string|null=null,limit:number|null=null)=>invoke<Reply>('native_v3_read',{owner,scope,lease,expected:version,exact,prefix,after,limit});
   const tx:RecordTransaction={
    async get(k){
     if(staged.has(k))return staged.get(k)??undefined;
     if(cached.has(k)){const v=cached.get(k);remember(k,v);return v}
     const reply=await read(k,null);if(reply.rows.length>1||reply.rows[0]&&reply.rows[0][0]!==k)throw Error('invalid V3 exact reply');
     const body=reply.rows[0]?.[1];remember(k,body);return body;
    },
    async put(k,v){if(mode!=='readwrite')throw Error('readonly transaction');staged.set(k,v)},
    async remove(k){if(mode!=='readwrite')throw Error('readonly transaction');staged.set(k,null)},
    async scan(prefix,limit,after){
     const removed=limit===undefined?0:[...staged].filter(([k,v])=>v===null&&k.startsWith(prefix)&&(after===undefined||k>after)).length;
     const requested=limit===undefined||limit+removed>400000?null:limit+removed;
     const reply=await read(null,prefix,after??null,requested),rows=new Map(reply.rows);
     for(const [k,v] of reply.rows){if(!k.startsWith(prefix)||after!==undefined&&k<=after)throw Error('invalid V3 range reply');remember(k,v)}
     for(const [k,v] of staged)if(k.startsWith(prefix)&&(after===undefined||k>after)){if(v===null)rows.delete(k);else rows.set(k,v)}
     const result=[...rows].sort(([a],[b])=>a<b?-1:a>b?1:0);return limit===undefined?result:result.slice(0,limit)
    }
   };
   const result=await fn(tx);
   const writes=[...staged].map(([key,body])=>({key,body})),encoder=new TextEncoder();
   const chunks:typeof writes[]=[];let part:typeof writes=[],size=0;
   for(const w of writes){
    const bytes=encoder.encode(w.key).byteLength+(w.body===null?0:encoder.encode(w.body).byteLength);
    if(bytes>2_100_000)throw Error('V3 record too large');
    if(part.length&&(part.length>=1000||size+bytes>4_000_000)){chunks.push(part);part=[];size=0}
    part.push(w);size+=bytes;
   }
   if(part.length)chunks.push(part);
   const args={owner,scope,lease,expected:version};
   if(chunks.length<=1)await invoke('native_v3_commit',{...args,writes,batch:null});
   else{
    const id=crypto.randomUUID();let offset=0;
    try{
     for(const chunk of chunks){
      const reply=await invoke<string>('native_v3_commit',{...args,writes:chunk,batch:{action:'append',id,offset,total:writes.length}});
      if(reply!=='staged')throw Error('invalid V3 staging reply');offset+=chunk.length;
     }
     await invoke('native_v3_commit',{...args,writes:[],batch:{action:'finish',id}});
    }catch(e){
     try{await invoke('native_v3_commit',{...args,writes:[],batch:{action:'abort',id}})}catch{/* connection or account lease may have ended */}
     throw e;
    }
   }
   return result;
  }
 }
}
