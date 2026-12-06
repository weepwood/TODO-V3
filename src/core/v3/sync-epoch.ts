// Epoch 2 requires the complete task/checklist schema upgrade. The persisted
// operation envelope remains protocolVersion 1; never rewrite the outbox.
export const SYNC_EPOCH=2;
const prefix='epoch'+SYNC_EPOCH+'-';
export function syncEpochRoute(action:string){return prefix+action}
export function readSyncEpochRoute(pathname:string){
 const leaf=pathname.split('/').at(-1)??'';
 return leaf.startsWith(prefix)&&leaf.length>prefix.length?leaf.slice(prefix.length):null;
}
export const SYNC_UPGRADE_REQUIRED='client-upgrade-required';
