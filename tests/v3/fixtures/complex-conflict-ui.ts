import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {canonical,uuid} from '../../../src/core/v3/contracts.ts';
import {owner,scope,seedComplex,at} from './complex-conflict.ts';
if(location.hostname!=='127.0.0.1')throw Error('loopback only');
const main=document.querySelector('main')!,status=document.querySelector('#status')!;
const names={'multi-entity':'多实体冲突','hard-tombstone':'硬删除墓碑','cross-list-move':'跨清单移动','attachment-reference':'附件引用'};
const node=<K extends keyof HTMLElementTagNameMap>(tag:K,content?:string)=>{const e=document.createElement(tag);if(content!==undefined)e.textContent=content;return e};
(async()=>{
 const store=await openV3IndexedDB(owner),r=createIsolatedRecovery(store);
 let key=localStorage.getItem('complex-review-fixture');
 if(!key){key=(await seedComplex(store)).key;localStorage.setItem('complex-review-fixture',key)}
 const port=await r.open(key);if(!port)throw Error('missing isolated root');
 const physical='backup-restore-generation:'+key;
 const inspect=async()=>({items:(await port.decisions.list()).items,source:await store.transact(scope,'readonly',t=>t.scan('')),evidence:await store.transact(physical,'readonly',t=>t.scan('source:')),rows:await store.transact(physical,'readonly',async t=>[...await t.scan('runtime:confirmed:'),...await t.scan('runtime:view:')]),indexes:await port.indexMaintenanceStatus(),pending:(await port.syncState()).pendingCount,nextPush:await port.nextPush()});
 Object.assign(window,{complexFixture:{inspect,close:()=>store.close()}});
 let selected:string|undefined,busy=false;
 async function render(){
  main.replaceChildren();const aside=node('aside'),panel=node('section');main.append(aside,panel);
  for(const i of (await port!.decisions.list()).items){const b=node('button',i.categories.map(c=>names[c]).join(' / ')+' · '+(i.status==='unresolved'?'未处理':'已审查保留基线'));b.type='button';b.onclick=()=>{if(!busy){selected=i.id;void render().catch(fail)}};aside.append(b)}
  if(!selected)return;
  const d=await port!.decisions.detail(uuid(selected,'operation'));if(!d.review)throw Error('expected complex review');
  panel.append(node('h2','复杂冲突证据'),node('p',d.review.categories.map(c=>names[c]).join(' / ')),node('p','仅保留当前隔离基线并归档原始意图，不重放、不复活、不移动、不重新绑定。'),node('p','证据摘要 '+d.digest));
  for(const row of d.review.rows){const card=node('article');card.append(node('h3','目标 '+row.id));
   for(const [label,value] of [['本机预测',row.local],['远端确认',row.remote],['当前基线',row.current]] as const){card.append(node('h4',label),node('pre',value?JSON.stringify(value,null,2):'无记录'))}panel.append(card)}
  for(const row of d.review.context){const card=node('article');card.append(node('h3','引用 '+row.id),node('pre',JSON.stringify(row,null,2)));panel.append(card)}
  if(d.status!=='unresolved'){panel.append(node('p','已审查保留基线'),node('p','人工审计 '+d.audit?.eventId));return}
  const basis=node('textarea');basis.setAttribute('aria-label','处理依据');panel.append(basis);
  const b=node('button','确认保留基线并归档');panel.append(b);
  b.onclick=async()=>{if(busy)return;if(!basis.value.trim()){status.textContent='请填写处理依据';basis.focus();return}
   busy=true;b.disabled=true;try{await port!.decisions.resolve({eventId:crypto.randomUUID(),operationId:d.id,expectedView:d.viewVersion,choice:{kind:'retain-baseline'},basis:basis.value,at});status.textContent='人工决策已保存';await render()}catch(e){fail(e);b.disabled=false}finally{busy=false}
  };
 }
 function fail(e:unknown){status.textContent='错误：'+String(e)}
 await render();status.textContent='隔离演示已就绪';
})().catch(e=>{status.textContent='错误：'+String(e)});
