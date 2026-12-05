import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const report=JSON.parse(readFileSync(resolve(root,'docs/v3-ui-parity.json'),'utf8'));
const required=['shell','organization','tasks','detail','notes','search','schedule','planning','habits','goals','automation','review','templates','settings','platform'];
const ids=report.modules.map(m=>m.id);
if(new Set(ids).size!==ids.length||ids.length!==required.length||required.some(id=>!ids.includes(id)))throw Error('V3 UI parity inventory is incomplete');
for(const m of report.modules){
 if(!['verified','partial','blocked'].includes(m.status)||!m.sources.length||m.sources.some(s=>!existsSync(resolve(root,s))))throw Error('Invalid UI parity entry: '+m.id);
 if(m.status==='verified'&&(m.remaining.length||!Array.isArray(m.evidence)||!m.evidence.length))throw Error('Verified module requires evidence and zero outstanding requirements: '+m.id);
 if(m.status!=='verified'&&!m.remaining.length)throw Error('Missing outstanding requirements: '+m.id);
}
const outstanding=report.modules.filter(m=>m.status!=='verified');
console.log('V3_UI_PARITY '+(required.length-outstanding.length)+'/'+required.length+' complete modules; '+outstanding.filter(m=>m.status==='partial').length+' partial; '+outstanding.filter(m=>m.status==='blocked').length+' blocked');
if(process.argv.includes('--release')&&outstanding.length){
 for(const m of outstanding)console.error(m.name+'：'+m.remaining.join('；'));
 process.exitCode=1;
}
