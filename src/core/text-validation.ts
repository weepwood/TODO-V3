// HTML maxLength counts UTF-16 units. V3 counts Unicode scalar values.
// Keep malformed input editable, but reject it before saving.
function count(text:string,strict:boolean){
 if(!/[\0\uD800-\uDFFF]/.test(text))return text.length;
 let size=text.length;
 for(let i=0;i<text.length;i++){
  const code=text.charCodeAt(i);
  if(code>=0xd800&&code<=0xdbff){
   const next=text.charCodeAt(i+1);
   if(next>=0xdc00&&next<=0xdfff){size--;i++;continue}
  }
  if(strict&&(code===0||code>=0xd800&&code<=0xdfff))return NaN;
 }
 return size;
}

export const unicodeLength=(text:string)=>count(text,false);

export function validText(value:unknown,max:number,nonblank=false):value is string{
 return typeof value==='string'&&value.length<=2*max&&count(value,true)<=max&&(!nonblank||value.trim().length>0);
}
