import {uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,SeriesRow} from '../../../src/core/v3/contracts.ts';
import type {SeriesCommand,SeriesRequest} from '../../../src/core/v3/series-epoch3.ts';
export const id=(n:number)=>uuid('40000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity');
export const w=uuid(id(50000),'workspace'),d=uuid(id(50001),'device'),d2=uuid(id(50002),'device'),scope={workspaceId:w,deviceId:d,generation:'1'},devices=[{deviceId:d,generation:'1'},{deviceId:d2,generation:'1'}],at='2026-12-11T00:00:00.000Z';
const base=(n:number)=>({id:id(n),workspaceId:w,revision:counter('1','revision')});
export const task=(n:number,listId=id(1)):TaskRow=>({...base(n),kind:'task',listId,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(n)).toString(16),start:{kind:'date',date:'2026-12-20'},deadline:{kind:'date',date:'2026-12-21'},durationMinutes:45,points:3,occurrence:null,title:'original '+n,notes:'notes',priority:2,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
export const rule=(n=10):SeriesRow=>({...base(n),kind:'series',listId:id(1),frequency:'daily',interval:1,startsOn:'2026-12-10',endsOn:null,title:'Series',notes:'rule notes',priority:1,periodDays:2,archived:false,options:{weekdays:[],monthlyRule:null,automatic:false,miss:'keep',timeZone:'America/New_York',reset:'04:00',excludedDays:[]}});
export const seed=():EntityRow[]=>[
 {...base(1),kind:'list',name:'Inbox',folderId:null},{...base(2),kind:'list',name:'Other',folderId:null},
 {...base(3),kind:'tag',name:'Tag'}, {...base(4),kind:'section',name:'Section',listId:id(1)},
 task(20),{...task(21),sectionId:id(4),parentId:id(20),tagIds:[id(3)],dependsOn:[id(22)]},
 {...task(22),status:'completed',completedAt:at},task(23),task(24,id(2)),task(25),
 {...base(30),kind:'checklist',taskId:id(21),text:'check',done:false,sortKey:'7000000000000000'},
 {...base(31),kind:'reminder',taskId:id(21),when:{kind:'relative',anchor:'start',beforeMinutes:15},enabled:true},
 {...base(32),kind:'attachment',taskId:id(21),name:'file.txt',size:3,sha256:'a'.repeat(64),archived:false},
 rule(),{...rule(11),frequency:'completion'},
 {...rule(12),revision:counter('2','revision')},
 {...task(26),occurrence:{seriesId:id(12),day:'2026-12-10',ruleRevision:counter('1','revision'),mode:'fixed',previousId:null,completedOn:null}},
];
export const bind=(n=21,s=10,day='2026-12-11'):SeriesCommand=>({type:'series.bindTask',id:id(n),baseRevision:counter('1','revision'),seriesId:id(s),seriesRevision:counter('1','revision'),day});
export const req=(n:number,version:number,command:SeriesCommand,deviceId=d):SeriesRequest=>({protocolVersion:2,syncEpoch:3,workspaceId:w,deviceId,generation:'1',operationId:uuid(id(80000+n),'operation'),expectedVersion:counter(String(version),'cursor'),at,command});
export const edit=(r:SeriesRow,title:string):SeriesCommand=>{const {kind,workspaceId,revision,...fields}=r;return {...fields,type:'series.edit',baseRevision:revision,title}};
