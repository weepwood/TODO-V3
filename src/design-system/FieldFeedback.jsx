import React,{createContext,useContext,useId} from 'react';
import {AlertCircle,Info,CheckCircle2} from 'lucide-react';
const FieldContext=createContext(null);
export function useFieldControl(){
 const f=useContext(FieldContext);
 return f?{id:f.controlId,'aria-describedby':f.descriptionId,'aria-invalid':f.error||undefined,'aria-required':f.required||undefined}:{};
}
// Nested editors own their own input IDs, not the outer trigger label.
export function FieldControlBoundary({children}){return <FieldContext.Provider value={null}>{children}</FieldContext.Provider>}
export function FieldMessage({id,error,help,success,announce=true}){
 const Icon=error?AlertCircle:success?CheckCircle2:Info;
 return error||help||success?<small id={id} className="field-feedback" data-tone={error?'error':success?'success':'help'} role={error&&announce?'alert':undefined}><Icon size={13} aria-hidden="true"/><span>{error||success||help}</span></small>:null;
}
export function FeedbackField({label,children,error,help,success,required=false,announce=true,layout='default'}){
 const id=useId(),controlId=id+'-control',descriptionId=error||help||success?id+'-message':undefined;
 // Only the control receives the label ID; no wrapping label around multiple buttons.
 const child=React.isValidElement(children)&&typeof children.type==='string'?React.cloneElement(children,{id:controlId,'aria-describedby':[children.props['aria-describedby'],descriptionId].filter(Boolean).join(' ')||undefined,'aria-invalid':!!error||children.props['aria-invalid']||undefined,'aria-required':required||children.props['aria-required']||undefined}):children;
 const control=<FieldContext.Provider value={{controlId,descriptionId,error:!!error,required}}>{child}</FieldContext.Provider>;
 // Reserve a two-line header, not an absolute overlay on the input. Long
 // translations may wrap beyond that minimum rather than hiding a message.
 if(layout==='stable')return <div className="field-stable field-with-feedback" data-invalid={!!error||undefined}>
  <div className="field-stable-head"><label htmlFor={controlId}>{label}{required&&<span aria-hidden="true" className="field-required"> *</span>}</label><div className="field-stable-message" aria-live={announce?'polite':undefined} aria-atomic="true"><FieldMessage id={descriptionId} error={error} help={help} success={success} announce={false}/></div></div>
  <div className="field-control">{control}</div>
 </div>;
 return <div className="field field-with-feedback" data-invalid={!!error||undefined}><span><label htmlFor={controlId}>{label}</label>{required&&<span aria-hidden="true" className="field-required"> *</span>}</span><div className="field-control">{control}<FieldMessage id={descriptionId} error={error} help={help} success={success} announce={announce}/></div></div>
}
export function numberError(value,min,max){const raw=String(value??'').trim();if(!raw)return '请输入数值';if(!Number.isInteger(Number(raw)))return '请输入整数';if(Number(raw)<min||Number(raw)>max)return '请输入 '+min+' 至 '+max+' 之间的整数';return ''}
