import React from 'react';
import {X} from 'lucide-react';
import {useTouchGesture} from './useTouchGesture.js';
// The gesture state stays inside the inspector, not the application root.
export function DetailSurface({compact,closing,onClose,onMotionTouch=/** @type {((panel:HTMLElement)=>void)|undefined} */(undefined),resizeHandle=/** @type {import("react").ReactNode} */(undefined),children,title="任务详情",headerActions=/** @type {import("react").ReactNode} */(undefined),className=""}){
 const gesture=useTouchGesture({enabled:compact&&!closing,kind:'detail',onAction:onClose,onStart:onMotionTouch});
 return <aside aria-label="任务详情" className={'details '+(closing?'detail-exit':'detail-enter')+' '+className} inert={closing||undefined} data-detail-dragging={gesture.phase==='dragging'||undefined} style={compact?{'--detail-drag':gesture.offset+'px','--gesture-release':gesture.release+'px'}:undefined}>
 {resizeHandle}<div className="detail-header" {...gesture.handlers}><span>{title}</span>{headerActions}<button className="icon-button" aria-label="关闭详情" onClick={onClose}><X size={17}/></button></div>{children}
 </aside>
}

// Keep a geometry-only title target available during the lazy detail chunk.
// This is not a second editor: the real TaskDetail replaces it on mount.
export function LoadingTaskDetail({task}){
 return <div className="detail-content detail-loading-content"><div className="detail-title" data-detail-task-id={task.id} aria-hidden="true"><span className={'task-check p'+task.priority} data-detail-shared="check">{task.status==='completed'?'✓':task.status==='skipped'?'–':''}</span><span className="task-title-editor detail-loading-title" data-detail-shared="title">{task.title||'未命名任务'}</span></div><p className="muted detail-loading" role="status">加载任务详情…</p></div>
}
