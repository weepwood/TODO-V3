import type {RecordStore,RecordTransaction} from './record-store.ts';
const request=<T>(r:IDBRequest<T>,first?:()=>void)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>{first?.();resolve(r.result)};r.onerror=()=>reject(r.error??Error('IndexedDB request failed'))});
// Opt-in diagnostic only. First response is an upper bound on queue time;
// completion is an observable callback, not a physical fsync timestamp.
type RequestKind='get'|'getAll'|'put'|'delete';
type RequestTiming={count:number;ms:number;maxMs:number};
export type IndexedDBTiming={mode:'readonly'|'readwrite';firstResponseMs:number|null;executionMs:number|null;completionMs:number;totalMs:number;requests:Record<RequestKind,RequestTiming>;jsResidualMs:number|null;firstKind:RequestKind|null};
export function openV3IndexedDB(owner:string,factory:IDBFactory=globalThis.indexedDB,observe?: (timing:IndexedDBTiming)=>void):Promise<RecordStore&{close():void}>{
 if(owner!=='guest'&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner))return Promise.reject(Error('invalid account scope'));
 if(!factory)return Promise.reject(Error('IndexedDB unavailable'));
 return new Promise((resolve,reject)=>{
  const q=factory.open('todo-v3-records',1);let blocked=false;
  q.onupgradeneeded=()=>{q.result.createObjectStore('records',{keyPath:['scope','key']})};
  q.onblocked=()=>{blocked=true;reject(Error('V3 database upgrade blocked'))};
  q.onerror=()=>reject(q.error);
  q.onsuccess=()=>{
   const db=q.result;if(blocked){db.close();return}db.onversionchange=()=>db.close();
   const transact=async<T>(scope:string,mode:'readonly'|'readwrite',fn:(tx:RecordTransaction)=>Promise<T>):Promise<T>=>{
    scope=JSON.stringify([owner,scope]);
    const started=observe?performance.now():0;let firstAt:number|null=null,bodyAt=0,completedAt=0;
    const timings=observe?{get:{count:0,ms:0,maxMs:0},getAll:{count:0,ms:0,maxMs:0},put:{count:0,ms:0,maxMs:0},delete:{count:0,ms:0,maxMs:0}}:undefined;
    let firstKind:RequestKind|null=null;
    let t:IDBTransaction;
    try{t=db.transaction('records',mode,mode==='readwrite'?{durability:'strict'}:undefined)}catch(e){if(!(e instanceof TypeError))throw e;t=db.transaction('records',mode)}
    const end=new Promise<void>((res,rej)=>{t.oncomplete=()=>{if(observe)completedAt=performance.now();res()};t.onabort=()=>rej(t.error??Error('IndexedDB transaction aborted'));t.onerror=()=>{}});
    end.catch(()=>{});const store=t.objectStore('records');
    // Observe request turnaround, not storage-engine CPU time. Exclude the
    // first request from these sums because it is in firstResponseMs.
    const req=<T>(kind:RequestKind,r:IDBRequest<T>)=>{
     if(!timings)return request(r);
     const issued=performance.now();
     return request(r,()=>{
      const now=performance.now();
      if(firstAt===null){firstAt=now;firstKind=kind;return}
      const elapsed=now-issued,entry=timings[kind];entry.count++;entry.ms+=elapsed;entry.maxMs=Math.max(entry.maxMs,elapsed);
     });
    };
    const adapter:RecordTransaction={
     async get(key){return (await req('get',store.get([scope,key])))?.body},
     async put(key,body){await req('put',store.put({scope,key,body}))},
     async remove(key){await req('delete',store.delete([scope,key]))},
     async scan(prefix,limit,after){
      // All record keys are ASCII protocol keys; the upper sentinel is exclusive.
      if(after!==undefined&&!after.startsWith(prefix)||limit!==undefined&&(!Number.isSafeInteger(limit)||limit<1||limit>400000))throw Error('invalid range');
      const range=IDBKeyRange.bound([scope,after??prefix],[scope,prefix+'\uffff'],after!==undefined,true);
      return (await req('getAll',store.getAll(range,limit))).map(r=>[r.key,r.body] as const)
     }
    };
    try{const out=await fn(adapter);if(observe)bodyAt=performance.now();await end;if(observe&&timings){try{const executionMs=firstAt===null?null:bodyAt-firstAt;observe({mode,firstResponseMs:firstAt===null?null:firstAt-started,executionMs,completionMs:Math.max(0,completedAt-bodyAt),totalMs:completedAt-started,requests:timings,firstKind,jsResidualMs:executionMs===null?null:executionMs-Object.values(timings).reduce((sum,r)=>sum+r.ms,0)})}catch{/* diagnostics must not change transaction outcome */}}return out}catch(e){try{t.abort()}catch{}await end.catch(()=>{});throw e}
   };
   resolve({transact,close:()=>db.close()});
  }
 });
}
