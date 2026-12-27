import {usePhoneCatalog} from './usePhoneCatalog.ts';
import {ChevronLeft} from 'lucide-react';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readCaptureLists} from '../../tasks/v3/move-catalog.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {PhoneListChoices} from './PhoneListChoices.tsx';

type Props={
 app:V3Application;version:Cursor;selected:EntityId;
 choose:(list:ListRow)=>void;back:()=>void;refresh:()=>void;
};

export function PhoneCaptureList({app,version,selected,choose,back,refresh}:Props){
 const {data:lists,issue,loading,reload}=usePhoneCatalog(app,version,readCaptureLists,'清单',refresh);
 return <PhoneDialog title="选择清单" back={back}>
  <section className="phone-detail">
   <header className="phone-bar">
    <button type="button" onClick={back} aria-label="返回"><ChevronLeft size={24}/>返回</button>
    <h2 data-initial-focus tabIndex={-1}>选择清单</h2>
   </header>
   <div className="phone-editor">
    {loading&&<p className="phone-wait" role="status">正在读取清单…</p>}
    {issue&&<div role="alert">{issue}
     <button type="button" onClick={reload}>重新读取</button>
    </div>}
    {lists&&<PhoneListChoices lists={lists} selected={selected} disabled={false} choose={choose}/>}
   </div>
  </section>
 </PhoneDialog>;
}
