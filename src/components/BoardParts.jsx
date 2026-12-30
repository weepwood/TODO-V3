import React,{useEffect,useState} from 'react';
// Shared presentation only; persistence and interaction decisions belong
// to each caller. Keep the original board DOM and CSS selectors.
export function BoardCardContent({id,title,priority,onOpen,children,disabled=false,check=null}){
 const content=<button className="view-task board-card-content" key={id} onClick={onOpen} disabled={disabled}>{!check&&<span className={'priority-dot p'+priority}/>}<span><strong>{title}</strong><small className="board-card-meta">{children}</small></span></button>;
 return check?<div className="v3-plan-row">{check}{content}</div>:content;
}
export function BoardColumn({laneKey,title,color,visible,dragOver,onDragOver,onDragLeave,onDrop,count,children}){
 return <section className="board-column" data-lane-key={laneKey} data-lane-visible={visible} data-drag-over={dragOver||undefined} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}><h3><span className="lane-heading"><i className="lane-dot" style={color?{background:color}:undefined} aria-hidden="true"/>{title}</span>{count}</h3>{children}</section>;
}

export function writeBoardDrag(event,id){event.dataTransfer.setData("text/todo",id)}

export const BOARD_PAGE_SIZE=60;
export function BoardLanePage({list,title,render}){
 const [page,setPage]=useState(0),[draft,setDraft]=useState(null);
 const total=Math.max(1,Math.ceil(list.length/BOARD_PAGE_SIZE)),current=Math.min(page,total-1);
 useEffect(()=>{if(page!==current)setPage(current)},[page,current]);
 const change=next=>{setPage(Math.max(0,Math.min(total-1,next)));setDraft(null)};
 const rows=list.slice(current*BOARD_PAGE_SIZE,(current+1)*BOARD_PAGE_SIZE);
 return <>{total>1&&<nav className="board-pagination" aria-label={title+'分页'}><span className="muted small" aria-live="polite">{current*BOARD_PAGE_SIZE+1}–{Math.min(list.length,(current+1)*BOARD_PAGE_SIZE)} / {list.length}</span><div className="board-pagination-controls"><button type="button" className="secondary compact" aria-label={title+'上一页'} disabled={current===0} onClick={()=>change(current-1)}>上一页</button><form onSubmit={e=>{e.preventDefault();const n=Number(draft??current+1);if(Number.isInteger(n)&&n>=1&&n<=total)change(n-1)}}><input type="text" inputMode="numeric" aria-label={title+'前往页码'} value={draft??String(current+1)} onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value.replace(/[^0-9]/g,''))}/><span className="muted small">/ {total}</span><button type="submit" className="secondary compact" aria-label={title+'跳转'}>前往</button></form><button type="button" className="secondary compact" aria-label={title+'下一页'} disabled={current===total-1} onClick={()=>change(current+1)}>下一页</button></div></nav>}<div className="board-page-cards">{rows.map(render)}</div></>;
}
