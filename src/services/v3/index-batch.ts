// Conservative AIMD controller. Timing includes transaction commit/queue cost.
// A slow sample shrinks immediately; growth needs a run of fast samples.
export const INDEX_BATCH_MIN=16,INDEX_BATCH_MAX=200;
export function checkedIndexBatch(n:number){
 if(!Number.isSafeInteger(n)||n<INDEX_BATCH_MIN||n>INDEX_BATCH_MAX)throw Error('invalid index maintenance batch');
 return n;
}
export function adaptiveIndexBatch(initial=64){
 let size=checkedIndexBatch(initial),fast=0;
 return {
  size:()=>size,
  observe(ms:number){
   if(!Number.isFinite(ms)||ms<0)return;
   if(ms>35){size=Math.max(INDEX_BATCH_MIN,Math.floor(size*Math.min(.75,20/ms)));fast=0}
   else if(ms<12){if(++fast>=8){size=Math.min(INDEX_BATCH_MAX,size+8);fast=0}}
   else fast=0;
  }
 };
}
