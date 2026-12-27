import {useLayoutEffect,useRef} from 'react';

// Keep the complete short draft visible on phones. Longer text scrolls
// inside the CSS height cap. Observe width only so height changes settle.
export function useGrowingInput(value:string|undefined){
 const ref=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>{
  const field=ref.current;
  if(!field)return;
  const size=()=>{
   field.style.height='auto';
   field.style.height=field.scrollHeight+'px';
  };
  size();
  let width=field.clientWidth;
  const observer=new ResizeObserver(()=>{
   if(width===field.clientWidth)return;
   width=field.clientWidth;size();
  });
  observer.observe(field);
  return ()=>observer.disconnect();
 },[value]);
 return ref;
}
