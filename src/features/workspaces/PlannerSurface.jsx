import React from 'react';
import {Segmented} from '../../design-system/Controls.jsx';
export function PlannerPanes({compactLayout,pane,onPane,timeline,backlog,timelineCount,backlogCount,gridRef}){
 return <>{compactLayout&&<Segmented as="nav" className="planner-pane-nav workspace-segment" label="规划工作区" options={[{value:'timeline',label:<>日程时间轴 {timelineCount!==undefined&&<small>{timelineCount}</small>}</>},{value:'backlog',label:<>待安排任务 {backlogCount!==undefined&&<small>{backlogCount}</small>}</>}]} value={pane} onValueChange={onPane}/>}
 <div className="planner-grid" ref={gridRef} data-mobile-pane={pane}><section className="timeline" hidden={compactLayout&&pane!=='timeline'}>{timeline}</section><section className="unscheduled" hidden={compactLayout&&pane!=='backlog'}>{backlog}</section></div></>;
}
export function PlannerSurface({embedded,children,label}){return <section className={'planner'+(label?' v3-planning':'')} data-embedded={embedded||undefined} aria-label={label}>{children}</section>}
export function PlannerPage({source,embedded=false}){
 return <PlannerSurface embedded={embedded} label={source.label}>{source.heading}{source.toolbar}{source.notice}{source.overview}{source.habits}{source.panes}{source.footer}{source.dialogs}</PlannerSurface>;
}
