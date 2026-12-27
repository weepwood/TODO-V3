// V3 stores effective time in whole milliseconds. Facts expose seconds to
// legacy consumers, so convert each fact back before adding it to any total.
// Older reports can carry sub-millisecond seconds and keep their own scale.
export const v3ReviewTime={
 units:(seconds:number)=>Math.round(seconds*1000),
 perMinute:60000,
};
const legacyTime={units:(seconds:number)=>seconds,perMinute:60};
export function reviewTimeScale(evidence:unknown){
 return evidence==='v3'?v3ReviewTime:legacyTime;
}

// The caller decides which sessions belong to a completed task. A partial
// session crossing completion is never inferred from its active duration.
export function reviewDeviation(perMinute:number){
 let estimated=0,actual=0;
 const errors:number[]=[];
 return {
  add(estimateMinutes:number,elapsedUnits:number){
   if(elapsedUnits<=0)return;
   estimated+=estimateMinutes;
   actual+=elapsedUnits;
   errors.push(Math.abs(elapsedUnits-estimateMinutes*perMinute));
  },
  result(){
   errors.sort((a,b)=>a-b);
   const count=errors.length;
   const middle=count?errors[Math.floor(count/2)]+errors[Math.floor((count-1)/2)]:0;
   return {
    matched:count,
    estimated:Math.round(estimated),
    actual:Math.round(actual/perMinute),
    bias:Math.round((actual-estimated*perMinute)/perMinute),
    medianError:count?Math.round(middle*5/perMinute)/10:null,
   };
  }
 };
}
