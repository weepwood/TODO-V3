import {validText} from '../text-validation.ts';

// UI feedback and submit gates use the same strict integer grammar.
export function integerFeedback(value:string,min:number,max:number,optional=false):string{
 if(optional&&value==='')return '';
 return /^-?[0-9]+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>=min&&Number(value)<=max?'':'请输入 '+min+' 至 '+max+' 的整数';
}
export function formInteger(value:string,min:number,max:number):number{
 const error=integerFeedback(value,min,max);if(error)throw Error(error);
 return Number(value);
}

// HTML maxLength counts surrogate pairs twice. Keep the draft intact and
// use the same character limit as the command that will be submitted.
export function textFeedback(label:string,value:string,max:number):string{
 return validText(value,max)?'':label+'最多 '+max+' 个字符，请检查长度或无效字符';
}

export function checklistFeedback(checklist:string[]):string{
 if(checklist.length>40)return '检查项最多 40 项';
 for(const [index,text] of checklist.entries()){
  const error=textFeedback('第 '+(index+1)+' 项检查内容',text,1000);
  if(error)return error;
 }
 return '';
}
