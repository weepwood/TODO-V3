// A conservative character signature, NOT a substring or ranking oracle.
// Only ASCII letters/digits and BMP Han are indexed: unsupported characters
// never cause a rejection (including contextual Unicode casing).
import type {TaskRow,EntityId} from '../../core/v3/contracts.ts';
import {exact,uuid} from '../../core/v3/contracts.ts';
export const searchPrefix='view-search:',searchReady='view-search-ready',searchProgress='view-search-progress';
export type Signature=number[];
export type SearchDocument={bits:Signature;tagIds:EntityId[]};
function normalizedSignature(text:string):Signature{
 const bits=Array<number>(8).fill(0);
 for(const c of text){
  const n=c.charCodeAt(0);
  if(!(n>=48&&n<=57||n>=97&&n<=122||n>=0x3400&&n<=0x9fff))continue;
  const h=n<128?n-48:80+((Math.imul(n,2654435761)>>>0)%176);
  bits[h>>>5]|=1<<(h&31);
 }
 return bits;
}
export const searchSignature=(text:string)=>normalizedSignature(text.normalize('NFKC').toLowerCase());
export function combineSignature(a:Signature,b:Signature):Signature{return a.map((x,i)=>x|b[i])}
export function signatureIncludes(a:Signature,b:Signature){return b.every((x,i)=>(a[i]&x)===x)}
export const querySignature=(tokens:readonly string[])=>tokens.reduce((a,t)=>combineSignature(a,normalizedSignature(t)),Array<number>(8).fill(0));
export function searchDocument(row:TaskRow):SearchDocument{
 const day=row.start===null?'':row.start.kind==='date'?row.start.date:row.start.kind==='instant'?row.start.timestamp.slice(0,10):row.start.dateTime.slice(0,10);
 const name=row.title.normalize('NFKC').toLowerCase();
 return {bits:combineSignature(normalizedSignature(name),searchSignature([name,'任务',day,row.notes].join(' '))),tagIds:row.tagIds};
}
export function searchKey(row:TaskRow){return row.status==='deleted'?null:searchPrefix+row.listId+':'+row.sortKey+':'+row.id}
export function readSearchDocument(raw:string):SearchDocument{
 const v:unknown=JSON.parse(raw);
 if(!exact(v,['bits','tagIds'])||!Array.isArray(v.bits)||v.bits.length!==8||v.bits.some(x=>!Number.isInteger(x)||x< -2147483648||x>2147483647)||!Array.isArray(v.tagIds))throw Error('invalid search signature');
 for(const id of v.tagIds)uuid(id,'entity');
 return v as SearchDocument;
}
