import {transactionCommand,validateCommand} from './contracts.ts';
import type {ChecklistRow,Command,EntityId,TransactionMember,TaskRow,ChecklistWindowCommand,ChecklistOrderMember} from './contracts.ts';
import {initialRanks} from '../data/record-order.ts';
export function checklistReorder(rows:readonly ChecklistRow[],from:EntityId,to:EntityId,complete:boolean):Command|null{
 if(!complete||rows.length>50||rows.length<2||new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>r.taskId!==rows[0].taskId))throw Error('仅支持完整且不超过50项的检查清单排序');
 const a=rows.findIndex(r=>r.id===from),b=rows.findIndex(r=>r.id===to);
 if(a<0||b<0)throw Error('检查项已变化');if(a===b)return null;
 const ordered=[...rows],item=ordered.splice(a,1)[0];ordered.splice(b,0,item);
 const ranks=initialRanks(ordered.length),commands:TransactionMember[]=ordered.flatMap((r,i)=>r.sortKey===ranks[i]?[]:[{type:'checklist.edit' as const,id:r.id,baseRevision:r.revision,text:r.text,done:r.done,sortKey:ranks[i]}]);
 if(!commands.length)return null;
 if(commands.length===1){validateCommand(commands[0]);return commands[0]}
 return transactionCommand(commands);
}

// Fixed increment instead of halving the remaining interval on every append.
// With the ordinary initial midpoint, this leaves billions of append slots.
export function checklistAppendRank(tail:string|null):string|null{
 const max=(1n<<64n)-2n;
 if(tail===null)return '7fffffffffffffff';
 if(!/^[0-9a-f]{16}$/.test(tail))throw Error('invalid checklist rank');
 const n=BigInt('0x'+tail);if(n<1n||n>max)throw Error('invalid checklist rank');
 if(n===max)return null;
 const step=1n<<32n;
 return (n+(max-n<step?max-n:step)).toString(16).padStart(16,'0');
}

const limit=(1n<<64n)-1n;
const member=(r:ChecklistRow):ChecklistOrderMember=>({id:r.id,baseRevision:r.revision,sortKey:r.sortKey});
type WindowEntry=Pick<ChecklistRow,'id'|'sortKey'>;
type RankWindow<T extends WindowEntry>={left:T|null;right:T|null;members:{row:T;sortKey:string}[]};

// Select the entire crossed interval using only the ordered ranks. Read the
// revisions of affected rows and both neighbours when binding the command.
export function checklistRankWindow<T extends WindowEntry>(task:TaskRow,rows:readonly T[],from:EntityId|null,to:EntityId|null):RankWindow<T>|null{
 if(!rows.length)return null;
 if(rows.length>10000||task.status==='deleted'||rows.some((r,i)=>i>0&&(rows[i-1].sortKey>r.sortKey||rows[i-1].sortKey===r.sortKey&&rows[i-1].id>=r.id)))throw Error('invalid checklist ordering input');
 const tail=from===null&&to===null;
 const a=tail?rows.length-1:rows.findIndex(r=>r.id===from),b=tail?a:rows.findIndex(r=>r.id===to);
 if(a<0||b<0)throw Error('检查项已变化');if(!tail&&a===b)return null;
 const first=Math.min(a,b),last=Math.max(a,b);
 // Expand only when necessary. The window contains the complete crossed
 // range; no unrelated row changes order, including ties outside the window.
 if(last-first+1>50)throw Error('单次移动跨越超过50项，请分段移动');
 for(let count=last-first+1;count<=Math.min(50,rows.length);count++){
  const lo=Math.max(0,last-count+1),hi=Math.min(first,rows.length-count);
  for(let start=hi;start>=lo;start--){
   const end=start+count,left=start?rows[start-1]:null,right=end<rows.length?rows[end]:null;
   const low=left?BigInt('0x'+left.sortKey):0n,high=right?BigInt('0x'+right.sortKey):limit;
   const step=(high-low)/BigInt(count+1);
   if(step<(tail?2n:1n))continue;
   const ordered=rows.slice(start,end);
   if(!tail){
    const moved=ordered.splice(a-start,1)[0];
    ordered.splice(b-start,0,moved);
   }
   const members=ordered.map((row,i)=>({row,sortKey:(low+step*BigInt(i+1)).toString(16).padStart(16,'0')}));
   if(members.every(({row,sortKey},i)=>row.id===rows[start+i].id&&sortKey===rows[start+i].sortKey))return null;
   return {left,right,members};
  }
 }
 throw Error('局部排序空间不足，超过50项安全重排预算');
}

export function checklistWindowCommand(task:TaskRow,{left,right,members}:RankWindow<ChecklistRow>):ChecklistWindowCommand{
 if(task.status==='deleted'||left&&left.taskId!==task.id||right&&right.taskId!==task.id||members.some(m=>m.row.taskId!==task.id))throw Error('invalid checklist ordering input');
 const command:ChecklistWindowCommand={
  type:'checklist.reorderWindow',id:task.id,baseRevision:task.revision,
  left:left?member(left):null,right:right?member(right):null,
  members:members.map(({row,sortKey})=>({...member(row),sortKey})),
 };
 validateCommand(command);
 return command;
}

export function checklistWindowPlan(task:TaskRow,rows:readonly ChecklistRow[],from:EntityId|null,to:EntityId|null):ChecklistWindowCommand|null{
 if(rows.some(r=>r.taskId!==task.id))throw Error('invalid checklist ordering input');
 const window=checklistRankWindow(task,rows,from,to);
 return window?checklistWindowCommand(task,window):null;
}
