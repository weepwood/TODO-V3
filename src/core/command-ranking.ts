export const commandTokens=(query:string)=>query.trim().normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
export type CommandDocument={name:string;keywords?:string};
const subsequence=(text:string,token:string)=>{let at=0,gaps=0,last=-1;for(const c of token){const next=text.indexOf(c,at);if(next<0)return null;if(last>=0)gaps+=next-last-1;last=next;at=next+1}return gaps};
export function commandScore(entry:CommandDocument,tokens:readonly string[]):number|null{
 if(!tokens.length)return 0;
 const name=entry.name.normalize('NFKC').toLowerCase(),hay=(name+' '+(entry.keywords||'')).normalize('NFKC').toLowerCase();
 let score=0;for(const t of tokens){
  if(name===t)score+=100;else if(name.startsWith(t))score+=70;else if(name.includes(t))score+=50;else if(hay.includes(t))score+=30;
  else{const gap=subsequence(name,t);if(t.length<2||gap===null)return null;score+=Math.max(1,15-gap)}
 }
 return score;
}
export type RankedHit={id:string;score:number};
export function searchRank(recent:readonly string[]){const ranks=new Map(recent.map((id,i)=>[id,i]));return (a:RankedHit,b:RankedHit)=>b.score-a.score||(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity)||0}
