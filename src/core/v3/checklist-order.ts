import {transactionCommand,validateCommand} from './contracts.ts';
import type {ChecklistRow,Command,EntityId,TransactionMember} from './contracts.ts';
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
