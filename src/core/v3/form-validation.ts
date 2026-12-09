// UI feedback and submit gates use the same strict integer grammar.
export function integerFeedback(value:string,min:number,max:number,optional=false):string{
 if(optional&&value==='')return '';
 return /^-?[0-9]+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>=min&&Number(value)<=max?'':'请输入 '+min+' 至 '+max+' 的整数';
}
export function formInteger(value:string,min:number,max:number):number{
 const error=integerFeedback(value,min,max);if(error)throw Error(error);
 return Number(value);
}
