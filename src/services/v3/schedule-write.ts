import {canonical} from '../../core/v3/contracts.ts';
import type {Command,EntityRow} from '../../core/v3/contracts.ts';
import {key} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {localZone} from './statistics-aggregate.ts';

// A schedule contains at most TRANSACTION_LIMIT tasks, but their notes can be
// long. Limit retained task bodies separately from the small lock keys.
const maxUnits=1024*1024;
export async function stageConfirmedSchedule<T>(
 t:RecordTransaction,command:Command,zone:string,stage:(tx:RecordTransaction)=>Promise<T>
){
 const checkZone=()=>{if(localZone()!==zone)throw Error('view-changed')};
 checkZone();
 const checked=new Map<string,string|undefined>();
 let units=0;
 // Check exactly the members of the recomputed command, including partial
 // selections. The full preview can include tasks that will not be written.
 for(const member of command.type==='transaction.apply'?command.commands:[command]){
  if(member.type!=='task.patch'&&member.type!=='task.plan')throw Error('invalid schedule command');
  const {id,baseRevision}=member;
  const view=key('view:',id),tail=key('tail:',id),lock=key('batch-lock:',id);
  const confirmed=await t.get(key('confirmed:',id)),raw=await t.get(view);
  const row:EntityRow|undefined=raw===undefined?undefined:JSON.parse(raw);
  if(confirmed===undefined||raw===undefined||row?.kind!=='task'||row.id!==id||row.status!=='pending'||
     row.revision!==baseRevision||raw!==confirmed&&canonical(row)!==canonical(JSON.parse(confirmed))||
     await t.get(tail)!==undefined||await t.get(lock)!==undefined)throw Error('任务未确认或已经变化');
  if(units+raw.length<=maxUnits){checked.set(view,raw);units+=raw.length}
  checked.set(tail,undefined);checked.set(lock,undefined);
 }
 checkZone();
 // The store supplies one atomic transaction. Reuse only its checked values
 // until the first write to each key. Scans always see the transaction itself.
 const result=await stage({...t,
  async get(k){return checked.has(k)?checked.get(k):t.get(k)},
  async put(k,value){checked.delete(k);await t.put(k,value)},
  async remove(k){checked.delete(k);await t.remove(k)}
 });
 // Throw inside the callback so a device-zone change also rolls back the
 // staged projection, pending operation, identity and version together.
 checkZone();
 return result;
}
