import type {ReactNode} from 'react';
import type {Command} from '../../../core/v3/contracts.ts';

export type Execute=(fn:()=>Command,done?:()=>void)=>void;

export function BusinessForm({children,submit,disabled,label,className='',onCancel,cancelDisabled=false}:{
 children:ReactNode;submit:()=>void;disabled:boolean;label:string;className?:string;onCancel?:()=>void;cancelDisabled?:boolean;
}){
 const action=<button className="primary" disabled={disabled} type="submit">{label}</button>;
 return <form className={'v3-form '+className} onSubmit={e=>{e.preventDefault();if(!disabled)submit()}}>
  {onCancel?<><div className="dialog-body">{children}</div>
   <div className="dialog-actions">
    <button type="button" className="secondary" disabled={cancelDisabled} onClick={onCancel}>取消</button>
    {action}
   </div>
  </>:<>{children}{action}</>}
 </form>;
}
