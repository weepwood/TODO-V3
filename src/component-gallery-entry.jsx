import React,{useState,useMemo,useLayoutEffect,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft,Boxes} from 'lucide-react';
import 'react-day-picker/style.css';
import './app-styles.js';
import './design-system/gallery-page.css';
import {ComponentGallery,gallerySections} from './design-system/ComponentGallery.jsx';
import {Segmented} from './design-system/Controls.jsx';
import {GlisseContext,useGlisseRuntime} from './design-system/glisse-runtime.jsx';
import {GlisseBackdrop} from './design-system/GlisseBackdrop.jsx';
import {useCompactLayout} from './components/useCompactLayout.js';
import {useAppearance} from './appearance.jsx';
import {SmartSelect,SelectOption} from './components/SmartSelect.jsx';

const options=rows=>rows.map(([value,label])=>({value,label}));
function GalleryPage(){
 const storage=useMemo(()=>({getItem:()=>JSON.stringify({visualProfile:'studio'}),setItem:()=>{}}),[]);
 const appearance=useAppearance(storage);
 const [theme,setTheme]=useState('light');
 const [activeSection,setActiveSection]=useState(gallerySections[0][0]);
 // Follow the actual document scroll, including deep links and browser history.
 // Scrolling never changes the URL or transfers keyboard focus.
 useEffect(()=>{
  let frame=0;
  const update=()=>{
   frame=0;
   const bar=document.querySelector('.gallery-page-bar');
   const boundary=(bar?.getBoundingClientRect().bottom??0)+32;
   let next=gallerySections[0][0];
   for(const [id] of gallerySections){
    const section=document.getElementById(id);
    if(section&&section.getBoundingClientRect().top<=boundary)next=id;
   }
   const scrolling=document.scrollingElement;
   if(scrolling&&scrolling.scrollHeight>scrolling.clientHeight&&scrolling.scrollHeight-scrolling.scrollTop-scrolling.clientHeight<=2)next=gallerySections.at(-1)[0];
   setActiveSection(next);
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};
  update();
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  window.addEventListener('hashchange',schedule);
  const observer=new ResizeObserver(schedule);
  const main=document.querySelector('.gallery-page-main');
  if(main)observer.observe(main);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);window.removeEventListener('hashchange',schedule)};
 },[]);
 const compact=useCompactLayout();
 const runtime=useGlisseRuntime(appearance.value.material,compact,appearance.value.density);
 useLayoutEffect(()=>{document.documentElement.dataset.theme=theme},[theme]);
 return <GlisseContext.Provider value={runtime}>
 {appearance.value.material==='glisse'&&<GlisseBackdrop theme={theme}/>}
 <div className="gallery-page">
  <header className="gallery-page-bar"><div className="gallery-page-brand"><Boxes size={20}/><strong>TODO V3</strong><span>组件展厅</span></div><a className="gallery-back" href="./"><ArrowLeft size={15}/>返回工作台</a></header>
  <div className="gallery-page-layout">
   <aside className="gallery-page-sidebar"><nav aria-label="组件目录"><p>组件目录</p>{gallerySections.map(([id,title])=><a key={id} href={'#'+id} aria-current={activeSection===id?'location':undefined}>{title}</a>)}</nav></aside>
   <main className="gallery-page-main">
    <div className="gallery-intro"><h1>组件展厅</h1><p>查看 TODO V3 中实际使用的组件、交互状态与设计令牌。所有示例仅在本页生效。</p>{import.meta.env?.DEV&&<p><a className="text-link" href="./comparison.html">打开四套 UI 组件对比实验 →</a></p>}</div>
    <div className="gallery-page-preferences">
     <div><span>视觉规范</span><Segmented label="展厅视觉规范" value={appearance.value.visualProfile} onValueChange={visualProfile=>appearance.change({visualProfile})} options={options([['studio','TODO Studio'],['legacy','原版']]).map(option=>({...option,disabled:appearance.value.material!=='classic'}))}/>{appearance.value.material!=='classic'&&<small className="muted">仅经典材质应用此规范；切回经典后恢复选择。</small>}</div>
     <div><span>主题</span><Segmented label="展厅主题" value={theme} onValueChange={setTheme} options={options([['light','浅色'],['dark','深色'],['system','系统']])}/></div>
     <div><span>材质</span><Segmented label="展厅材质" value={appearance.value.material} onValueChange={material=>appearance.change({material})} options={options([['classic','经典'],['native','原生'],['glisse','玻璃']])}/></div>
     <div><span>强调色</span><SmartSelect aria-label="展厅强调色" value={appearance.value.accent} onValueChange={accent=>appearance.change({accent})} disabled={appearance.value.material==='native'}>{[['blue','晴空'],['teal','松石'],['violet','鸢尾'],['rose','蔷薇'],['slate','石墨']].map(([v,n])=><SelectOption key={v} value={v}>{n}</SelectOption>)}</SmartSelect></div>
    </div>
    <ComponentGallery/>
   </main>
  </div>
 </div>
 </GlisseContext.Provider>
}
createRoot(document.getElementById('root')).render(<GalleryPage/>);
