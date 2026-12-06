import React from 'react';
// Shared presentation only; persistence and interaction decisions belong
// to each caller. Keep the original board DOM and CSS selectors.
export function BoardCardContent({id,title,priority,onOpen,children,disabled=false}){
 return <button className="view-task board-card-content" key={id} onClick={onOpen} disabled={disabled}><span className={'priority-dot p'+priority}/><span><strong>{title}</strong><small className="board-card-meta">{children}</small></span></button>;
}
export function BoardColumn({laneKey,title,color,visible,dragOver,onDragOver,onDragLeave,onDrop,count,children}){
 return <section className="board-column" data-lane-key={laneKey} data-lane-visible={visible} data-drag-over={dragOver||undefined} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}><h3><span className="lane-heading"><i className="lane-dot" style={color?{background:color}:undefined} aria-hidden="true"/>{title}</span>{count}</h3>{children}</section>;
}

export function writeBoardDrag(event,id){event.dataTransfer.setData("text/todo",id)}
