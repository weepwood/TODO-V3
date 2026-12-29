import {createContext,useContext,useEffect,useState} from 'react';

const fallback={library:null,compactLayout:false,density:'regular',flat:false};
export const GlisseContext=createContext(fallback);
export function useGlisse(){return useContext(GlisseContext)}

let cached=null;
let pending=null;
function loadGlisse(){
 if(cached)return Promise.resolve(cached);
 // Keep the dynamic import statically traceable so unused controls can be removed.
 if(!pending)pending=import('glisse')
  .then(({Button,Glass,SegmentedControl,Switch})=>(cached={Button,Glass,SegmentedControl,Switch}))
  .finally(()=>{pending=null});
 return pending;
}

const queries=['(forced-colors: active)','(prefers-contrast: more)','(prefers-reduced-transparency: reduce)'];
function needsFlat(){return typeof matchMedia==='function'&&queries.some(q=>matchMedia(q).matches)}

export function useGlisseRuntime(material,compactLayout,density){
 const [library,setLibrary]=useState(()=>material==='glisse'?cached:null);
 const [flat,setFlat]=useState(needsFlat);
 useEffect(()=>{
  const media=queries.map(q=>matchMedia(q));
  const update=()=>setFlat(media.some(q=>q.matches));
  update();media.forEach(m=>m.addEventListener('change',update));
  return()=>media.forEach(m=>m.removeEventListener('change',update));
 },[]);
 useEffect(()=>{
  if(material!=='glisse')return;
  let current=true;
  loadGlisse().then(module=>{if(current)setLibrary(module)}).catch(error=>{
   // CSS/native fallback remains functional even if a lazy chunk is unavailable.
   if(current)console.warn('Glisse material unavailable; using native controls',error);
  });
  return()=>{current=false};
 },[material]);
 return {library:material==='glisse'?library:null,compactLayout,density,flat};
}
