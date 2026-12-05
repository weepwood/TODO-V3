import {commandScore,commandTokens} from './core/command-ranking.ts';
// Bounded subsequence matching; exact and contiguous matches always rank first.
export function rankCommands(entries,query,limit=60,recent=[]){
 const tokens=commandTokens(query);
 const recency=new Map(recent.map((id,i)=>[id,i]));
 // Empty search is the common opening path: no normalization or full sort needed.
 if(!tokens.length){
  if(!recent.length)return entries.slice(0,limit);
  const preferred=[],rest=[];
  for(const entry of entries){const rank=recency.get(entry.id||entry.name);if(rank!==undefined)preferred.push({entry,rank});else if(rest.length<limit)rest.push(entry)}
  return [...preferred.sort((a,b)=>a.rank-b.rank).map(x=>x.entry),...rest].slice(0,limit);
 }
 return entries.map((entry,index)=>{const score=commandScore(entry,tokens);return score===null?null:{entry,index,score,recency:recency.get(entry.id||entry.name)??Infinity}})
 .filter(Boolean).sort((a,b)=>b.score-a.score||a.recency-b.recency||a.index-b.index).slice(0,limit).map(x=>x.entry);
}

export function readRecentCommands(storage){try{const v=JSON.parse(storage?.getItem('todo-command-recent-v1')||'[]');return Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'&&x.length<=256))].slice(0,12):[]}catch{return []}}
export function rememberCommand(storage,entry,recent){const id=entry.id||entry.name;const next=[id,...recent.filter(x=>x!==id)].slice(0,12);try{storage?.setItem('todo-command-recent-v1',JSON.stringify(next))}catch{}return next}

export function commandKind(entry){return entry.kind==='task'?'task':entry.kind==='list'||entry.id?.startsWith('list:')||entry.id?.startsWith('smart:')||entry.id?.startsWith('view:')?'list':'command'}
export function scopeCommands(entries,scope){return scope==='all'?entries:entries.filter(entry=>commandKind(entry)===scope)}
