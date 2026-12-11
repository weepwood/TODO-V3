import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {uuid,canonical} from '../../../src/core/v3/contracts.ts';
import {owner,scope,seedDecision,at} from './conflict-decision.ts';
const main=document.querySelector('main')!,status=document.querySelector('#status')!;
const fields=['title','notes','priority','lifecycle'] as const;
const names={title:'标题',notes:'备注',priority:'优先级',lifecycle:'生命周期'};
const labels={unresolved:'未处理','adopted-local':'已采纳本机','adopted-remote':'已采纳远端',merged:'已合并',ignored:'已忽略'};
type Port=NonNullable<Awaited<ReturnType<ReturnType<typeof createIsolatedRecovery>['open']>>>;
type Detail=Awaited<ReturnType<Port['decisions']['detail']>>;
let selected:string|undefined,busy=false,port:Port;
const node=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
function value(row:Detail['local'],field:typeof fields[number]){
 if(!row)return '无可用快照';
 if(field==='lifecycle')return row.status==='deleted'?'已删除':row.status==='completed'?'已完成':'待办';
 return String(row[field]);
}
async function render(){
 const page=await port.decisions.list();main.replaceChildren();
 const aside=node('aside'),heading=node('h2','冲突列表');aside.append(heading);
 for(const item of page.items){const button=node('button',item.title+' · '+labels[item.status]);button.type='button';button.dataset.conflict=item.id;button.setAttribute('aria-pressed',String(selected===item.id));button.onclick=()=>{if(!busy){selected=item.id;void render().catch(fail)}};aside.append(button)}
 const panel=node('section');main.append(aside,panel);
 if(!selected){panel.append(node('p','选择一条冲突查看证据。'));return}
 const d=await port.decisions.detail(uuid(selected,'operation'));
 panel.append(node('h2','差异查看'),node('p',labels[d.status]),node('p','远端值为备份时的确认快照；当前值为独立恢复工作区。'));
 if(!d.supported){panel.append(node('p','此类型暂不支持执行，证据保留。'));return}
 const table=node('div');table.className='comparison';
 const headers=node('div');headers.className='compare-row compare-header';
 for(const text of ['字段','本机预测','远端确认','当前值','合并选择'])headers.append(node('span',text));table.append(headers);
 const choices={} as Record<typeof fields[number],HTMLSelectElement>;
 for(const f of fields){const row=node('div');row.className='compare-row';row.append(node('strong',names[f]));
  for(const [side,source] of [['本机预测',d.local],['远端确认',d.remote],['当前值',d.current]] as const){
   const cell=node('div');cell.className='compare-cell';cell.append(node('small',side),node('span',value(source,f)));row.append(cell);
  }
  const pick=node('select');pick.setAttribute('aria-label','合并 '+names[f]);pick.append(new Option('远端','remote'),new Option('本机','local'));pick.disabled=d.status!=='unresolved';choices[f]=pick;row.append(pick);table.append(row);
 }
 panel.append(table);
 if(d.status!=='unresolved'){if(d.audit)panel.append(node('p','本机决策 '+d.audit.eventId),node('p','执行后的版本 '+d.audit.after.revision));return}
 const basis=node('textarea');basis.placeholder='处理依据（必填）';basis.setAttribute('aria-label','处理依据');panel.append(basis);
 const actions=node('div');actions.className='actions';panel.append(actions);
 for(const [kind,text] of [['local','采纳本机'],['remote','采纳远端'],['merge','字段合并'],['ignore','忽略']] as const){
  const button=node('button',text);button.type='button';actions.append(button);button.onclick=async()=>{
   if(busy)return;if(!basis.value.trim()){status.textContent='请填写处理依据';basis.focus();return}
   busy=true;for(const b of actions.querySelectorAll('button'))b.disabled=true;
   try{const choice=kind==='merge'?{kind,fields:Object.fromEntries(fields.map(f=>[f,choices[f].value])) as Record<typeof fields[number],'local'|'remote'>}:{kind};
    await port.decisions.resolve({operationId:d.id,eventId:crypto.randomUUID(),expectedView:d.viewVersion,choice,basis:basis.value,at});status.textContent='已提交本机决策';await render();
   }catch(e){fail(e);for(const b of actions.querySelectorAll('button'))b.disabled=false}finally{busy=false}
  };
 }
}
function fail(e:unknown){status.textContent='错误：'+String(e)}
async function init(){
 const store=await openV3IndexedDB(owner);let key=localStorage.getItem('isolated-decision-demo');
 if(!key){const seeded=await seedDecision(store);key=seeded.key;localStorage.setItem('isolated-decision-demo',key)}
 const recovery=createIsolatedRecovery(store),p=await recovery.open(key);if(!p)throw Error('missing demo generation');port=p;
 const original=await store.transact(scope,'readonly',t=>t.scan('')),evidence=await store.transact('backup-restore-generation:'+key,'readonly',t=>t.scan('source:'));
 (window as unknown as {decisionFixture:unknown}).decisionFixture={async inspect(){
  return {items:(await port.decisions.list()).items,indexes:await port.indexMaintenanceStatus(),pending:(await port.syncState()).pendingCount,nextPush:await port.nextPush(),sourceUnchanged:canonical(original)===canonical(await store.transact(scope,'readonly',t=>t.scan(''))),evidenceUnchanged:canonical(evidence)===canonical(await store.transact('backup-restore-generation:'+key,'readonly',t=>t.scan('source:')))};
 }};
 await render();status.textContent='隔离演示已就绪';
}
void init().catch(fail);
