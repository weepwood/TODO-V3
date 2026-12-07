export const moduleNames={series:'重复规则',habit:'习惯',focus:'专注',reward:'奖励',redemption:'兑换记录',calendar:'日历事件',template:'模板',stats:'统计'} as const;
export type ModuleKind=keyof typeof moduleNames;
export function localDay(now=new Date()){
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
export const planningNames={month:'月历',week:'周历',day:'每日规划',timeline:'项目时间线',board:'看板',matrix:'四象限'} as const;
