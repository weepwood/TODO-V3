import React from 'react';
// Presentational only: all values and scope come from the business view.
export function WorkspaceMetrics({items,variant='cards',className='',label,children=null,hidden=false}){
 if(variant==='summary')return <div className={'module-summary workspace-metrics '+className} aria-label={label} hidden={hidden}>{items.map(({label,value})=><span key={label}><strong>{value}</strong> {label}</span>)}{children}</div>;
 return <div className={className+' workspace-metrics metric-cards'} aria-label={label} hidden={hidden}>{items.map(({label,value,unit,icon:Icon,tone})=><div key={label} data-tone={tone||undefined}><small>{Icon&&<Icon size={14} aria-hidden="true"/>}<span>{label}</span></small><strong className={tone==='warning'?'task-warning':undefined}><span className="metric-value">{value}</span>{unit&&<span className="metric-unit"> {unit}</span>}</strong></div>)}</div>;
}
