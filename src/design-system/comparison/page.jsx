import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import './page.css';
const candidates=[['original','TODO V3 原版','当前项目共享控件'],['radix','Radix Themes','3.3.0 · Indigo / Medium'],['shadcn','shadcn/ui','New York v4 · Neutral'],['mantine','Mantine','9.9.0 · Indigo / Medium']];
function App(){
 const [dark,setDark]=useState(false),[generation,reset]=useState(0);
 return <main className={dark?'dark':''}><header><a href="./components.html">← 组件展厅</a><span>TODO V3 / 设计系统</span></header><section className="intro"><div><h1>UI 组件选型实验</h1><p>四套真实组件 · 相同任务场景 · 样式与状态隔离</p></div><div className="tools"><button aria-pressed={!dark} onClick={()=>setDark(false)}>浅色</button><button aria-pressed={dark} onClick={()=>setDark(true)}>深色</button><button onClick={()=>reset(n=>n+1)}>重置全部</button></div></section><div className="compare-grid">{candidates.map(([id,name,detail])=><article key={id}><div className="candidate-heading"><h2>{name}</h2><p>{detail}</p></div><iframe key={generation+':'+dark} title={name} src={'./comparison-frame.html?library='+id+'&theme='+(dark?'dark':'light')}/></article>)}</div><p className="footnote">独立样式文档，所有操作仅为演示，不连接任务数据。保留各组件库默认控件比例，便于真实比较。</p></main>
}
createRoot(document.getElementById('root')).render(<App/>);
