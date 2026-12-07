import {ActivityWatchView} from '../../workspaces/ActivityWatchView.jsx';
import type {ComponentType} from 'react';
const Original=ActivityWatchView as unknown as ComponentType<Record<string,unknown>>;
const empty=Object.freeze({tasks:[],sessions:[]});
export type ActivityPort={connect:()=>Promise<unknown>;load:(args:Record<string,unknown>)=>Promise<unknown>};
// Separate V3 account namespace; never persist reports or read websites.
export function ActivityWorkspace({scope,port,today,onOpenReview}:{scope?:string;port?:ActivityPort;today:string;onOpenReview:(date:string)=>boolean}){
 const supported=!!port&&!!scope;
 return <section aria-label="活动分析" className="v3-activity-workspace"><header className="v3-life-heading"><h2>活动分析</h2></header><Original key={scope??'demo'} data={empty} today={today} scope={'v3:'+ (scope??'demo-only')} supported={supported} appsOnly taskComparisonAvailable={false} onOpenReview={onOpenReview}
 connect={()=>{if(!supported||!port)throw Error('当前平台不允许读取本机活动');return port.connect()}}
 load={async(args:Record<string,unknown>)=>{if(!supported||!port||args.consent!==true||args.includeWeb!==false)throw Error('活动读取未授权或范围不允许');const result=await port.load({...args,includeWeb:false});const r=result as {websites?:unknown[];website_timeline?:unknown[];website_available?:boolean;website_ms?:number;days?:{websites?:unknown[];website_available?:boolean;website_ms?:number}[]};
 if(r?.website_available||r?.website_ms||r?.websites?.length||r?.website_timeline?.length||r?.days?.some(d=>d.website_available||d.website_ms||d.websites?.length))throw Error('数据源返回了禁止的网站记录，已拒绝整个结果');return result}}/></section>;
}
