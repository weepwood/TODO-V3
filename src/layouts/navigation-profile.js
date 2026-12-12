const shortNames={'planning:timeline':'时间线','planning:day':'日规划',activity:'活动',workflow:'自动化'};
export function moreCaption(module,label){
 return label?(shortNames[module]||label):'更多';
}
