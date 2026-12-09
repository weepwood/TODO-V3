import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const src=new URL('../src/',import.meta.url),read=f=>readFileSync(new URL(f,src),'utf8');
test('legacy sheets do not own common search and stepper geometry',()=>{
 const legacy=readdirSync(src).filter(f=>f.endsWith('.css')).map(read).join('\n');
 for(const old of [/\.palette-search\s*\{/,/\.ledger-search\s*\{[^}]*\bdisplay\s*:/,/\.number-control\s*\{[^}]*\bdisplay\s*:/,/\.time-control\s*\{[^}]*\bdisplay\s*:/,/\.calendar-agenda>input\s*\{/,/\.field input\s*[,{}]/,/\.detail-content label (?:input|select)\s*[,{}]/])assert.doesNotMatch(legacy,old);
 const controls=read('design-system/controls.css');
 assert.match(controls,/\.number-control,\.time-control\{display:flex/);
 assert.match(controls,/\.shared-search\{display:flex/);
});

test('popup surface and lifecycle have one shared owner',()=>{
 const legacy=readdirSync(src).filter(f=>f.endsWith('.css')).map(read).join('\n');
 assert.doesNotMatch(legacy,/@keyframes ui-pop-(?:in|out)/);
 assert.doesNotMatch(legacy,/animation:\s*ui-pop-(?:in|out)/);
 const controls=read('design-system/controls.css'),tokens=read('design-system/tokens.css');
 assert.match(controls,/\.smart-select-content,\.dropdown,\.date-popover,\.datetime-popover,\.time-picker-popover,\.color-picker-popover\{border:var\(--control-border\)/);
 assert.match(controls,/animation:ui-pop-in var\(--motion-popup\)/);
 assert.match(tokens,/--motion-exit:140ms/);
 assert.match(tokens,/data-preview-density=compact\]\{--control-height:32px\}/);
});

// Base geometry has a single owner. Contextual feature and material selectors
// remain allowed, but must not reintroduce the historical exact base selectors.
test('workbench heading, quick capture and inspector base rules have named owners',()=>{
 const base=':is(.v2,.v3-shell) ',mobile=':is(.v2,.v3-shell).compact-mobile ';
 const groups=[
  ['shell-design.css',[[base+'.heading',2],[base+'.heading h1',1],[mobile+'.heading',1]]],
  ['selection-detail.css',[[base+'.quick-add',2],[base+'.quick-add:focus-within',1],[mobile+'.quick-add',1]]],
  ['detail-sections.css',[[base+'.detail-content',1],[base+'.detail-content .field',1],[base+'.detail-group',1],[base+'.detail-title',1],[mobile+'.detail-content',1]]]
 ];
 const files=readdirSync(src).filter(f=>f.endsWith('.css'));
 for(const [owner,selectors] of groups)for(const [selector,count] of selectors){
  const escaped=[...selector].map(c=>'.()[]{}+?^$|*'.includes(c)?String.fromCharCode(92)+c:c).join('');
  for(const file of files){
   const matches=[...read(file).matchAll(new RegExp('(?:^|[{}])\\s*'+escaped+'\\s*\\{','gm'))].length;
   assert.equal(matches,file===owner?count:0,file+' / '+selector);
  }
 }
});
