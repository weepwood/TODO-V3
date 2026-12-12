// Move focus without routing. Enter/Space still activate the native button;
// modified arrows belong to the reorder and platform shortcuts.
export function moveDesktopFocus(event){
 const {currentTarget:host,target,key}=event;
 if(event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||
    !['ArrowUp','ArrowDown','Home','End'].includes(key)||!host.contains(target)||
    !host.closest('.v3-shell:not(.compact-mobile)'))return;
 const selector=host.classList.contains('rail')?':scope > button':'.nav-row,.sidebar-section-toggle';
 const buttons=Array.from(host.querySelectorAll(selector)).filter(button=>
  !button.disabled&&!button.closest('[inert],[aria-hidden="true"]')&&button.getClientRects().length);
 const index=buttons.indexOf(target);
 if(index<0)return;
 const next=key==='Home'?0:key==='End'?buttons.length-1:index+(key==='ArrowDown'?1:-1);
 event.preventDefault();
 buttons[Math.max(0,Math.min(next,buttons.length-1))].focus();
}
