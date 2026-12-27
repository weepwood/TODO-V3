import {searchPrefix,searchReady,searchProgress} from './search-prefilter.ts';
import {browsePrefix,browseReady,browseProgress} from './browse-index.ts';
import {planningPrefix,planningReady,planningProgress} from './planning-index.ts';
import {reviewPartitionState} from './review-partitions.ts';
import {evidenceState} from './statistics-evidence.ts';
// Derived indexes are disposable. Older writers advance the authoritative
// view version but do not advance this per-image maintenance fence.
import type {RecordTransaction} from './record-store.ts';
import {partitionState} from './statistics-partitions.ts';
import {listAggregateState} from './list-statistics-aggregate.ts';
import {aggregateState,guardAggregateWrite} from './statistics-aggregate.ts';
import {statisticsPrefix,statisticsReady,statisticsProgress} from './statistics-index.ts';
import {reviewPrefix,reviewReady,reviewProgress} from './review-index.ts';
import {taskFocusPrefix,taskFocusReady,taskFocusProgress,sessionRootPrefix,sessionPhasePrefix,sessionReady,sessionProgress} from './view-projection.ts';
export const derivedVersion='view-derived-version',derivedStageCount='view-derived-stage-count';
const indexes=[
 {ready:statisticsReady,progress:statisticsProgress,prefixes:[statisticsPrefix]},
 {ready:reviewReady,progress:reviewProgress,prefixes:[reviewPrefix]},
 {ready:taskFocusReady,progress:taskFocusProgress,prefixes:[taskFocusPrefix]},
 {ready:sessionReady,progress:sessionProgress,prefixes:[sessionRootPrefix,sessionPhasePrefix]}
];
const imageIndexes=[
 {ready:searchReady,progress:searchProgress,prefixes:[searchPrefix]},
 {ready:browseReady,progress:browseProgress,prefixes:[browsePrefix]},
 {ready:planningReady,progress:planningProgress,prefixes:[planningPrefix]},
 ...indexes,
];
export const imageIndexPrefixes:readonly string[]=imageIndexes.flatMap(index=>index.prefixes);

// A full import replaces the index contents, so no cleanup from an earlier
// repair should run against the new records. Markers are exact keys.
export async function resetImageIndexState(t:RecordTransaction){
 for(const {ready,progress} of imageIndexes){
  await t.remove(ready);
  await t.remove(progress);
 }
 for(const {ready} of indexes)await t.remove(ready+'-cleanup');
 for(const k of [derivedVersion,derivedStageCount,aggregateState,listAggregateState,partitionState,evidenceState,reviewPartitionState]){
  await t.remove(k);
 }
}

export async function markImageIndexesReady(t:RecordTransaction){
 for(const {ready} of imageIndexes)await t.put(ready,'1');
}
const version=(raw:string)=>JSON.stringify(JSON.parse(raw).viewVersion);
export async function invalidateDerived(t:RecordTransaction){
 await t.remove(aggregateState);await t.remove(listAggregateState);await t.remove(partitionState);await t.remove(evidenceState);await t.remove(reviewPartitionState);
 for(const {ready,progress} of indexes){
  await t.remove(ready);await t.remove(progress);await t.put(ready+'-cleanup','1');
 }
}
// Never trust old readiness on a read-only transaction. A mismatch is
// immediately safe even if no repair transaction has yet been scheduled.
export function guardDerivedRead(t:RecordTransaction):RecordTransaction{
 let valid:Promise<boolean>|undefined;
 return {...t,async get(k){
  if(indexes.some(i=>i.ready===k)){
   valid??=(async()=>{const m=await t.get('meta');return m!==undefined&&await t.get(derivedVersion)===version(m)})();
   if(!await valid)return undefined;
  }
  return t.get(k);
 }};
}
// Reset stale readiness/progress before any new writer can bless the version.
// Maintenance and authoritative writes remain in the caller's transaction.
export async function guardDerivedWrite(t:RecordTransaction):Promise<RecordTransaction>{
 let m=await t.get('meta');
 if(m!==undefined&&await t.get(derivedVersion)!==version(m)){
  await invalidateDerived(t);await t.put(derivedVersion,version(m));
 }
 return guardAggregateWrite(guardAggregateWrite(guardAggregateWrite(guardAggregateWrite(guardAggregateWrite({...t,get:k=>k==='meta'?Promise.resolve(m):t.get(k),async put(k,body){
  await t.put(k,body);
  if(k==='meta'){m=body;await t.put(derivedVersion,version(body))}
 }}),listAggregateState),partitionState),evidenceState),reviewPartitionState);
}
// Clear stale keys in bounded batches before starting a new scan. Writes
// during cleanup are safe: the subsequent full backfill includes their rows.
export async function cleanDerived(t:RecordTransaction,ready:string,batch=100){
 if(await t.get(ready+'-cleanup')===undefined)return true;
 const index=indexes.find(i=>i.ready===ready)!;
 let remaining=batch;
 for(const prefix of index.prefixes){
  const page=await t.scan(prefix,remaining+1);
  for(const [k] of page.slice(0,remaining))await t.remove(k);
  if(page.length>remaining)return false;
  remaining-=page.length;
 }
 await t.remove(ready+'-cleanup');
 // Do not combine a nonempty final cleanup batch with a full backfill.
 // The next transaction can resume with no cleanup marker.
 return remaining===batch;
}
