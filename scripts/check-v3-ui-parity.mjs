import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from '@babel/parser';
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
// Page identity is a necessary condition, never sufficient proof of visual equivalence.
const inventory=readdirSync(resolve(root,'src/features/tasks/v3')).filter(f=>f.endsWith('.tsx'));
const unreviewed=inventory.filter(f=>!report.transitionRenderFiles.includes(f));
if(unreviewed.length)throw Error('Unreviewed V3 render entry: '+unreviewed.join(', ')+'. Adapt the original V2 page instead of adding another rendering tree.');
const mobileDir='src/features/mobile/v3';
if(!Array.isArray(report.mobileEntryFiles))throw Error('Expected a mobileEntryFiles array in docs/v3-ui-parity.json');
const mobileFiles=new Set(readdirSync(resolve(root,mobileDir),{withFileTypes:true})
 .filter(entry=>entry.isFile()&&entry.name.endsWith('.tsx'))
 .map(entry=>mobileDir+'/'+entry.name));
const registeredMobile=new Set();
for(const file of report.mobileEntryFiles){
 if(registeredMobile.has(file))throw Error('Duplicate V3 mobile entry in mobileEntryFiles: '+file);
 if(!mobileFiles.has(file))throw Error('Missing or invalid V3 mobile entry in mobileEntryFiles: '+JSON.stringify(file)+' (expected '+mobileDir+'/*.tsx)');
 registeredMobile.add(file);
}
const unregisteredMobile=[...mobileFiles].filter(file=>!registeredMobile.has(file));
if(unregisteredMobile.length)throw Error('Unregistered V3 mobile entry (add to mobileEntryFiles): '+unregisteredMobile.join(', '));
const rootMismatches=[];
function renderedOriginal(entry){
 const adapter=resolve(root,entry.adapter),original=resolve(root,entry.original);
 const ast=parse(readFileSync(adapter,'utf8'),{sourceType:'module',plugins:['typescript','jsx']});
 const bindings=new Set();
 for(const statement of ast.program.body){
  if(statement.type!=='ImportDeclaration'||!statement.source.value.startsWith('.')||resolve(dirname(adapter),statement.source.value)!==original)continue;
  for(const specifier of statement.specifiers){
   if(entry.export==='default'?specifier.type==='ImportDefaultSpecifier':specifier.type==='ImportSpecifier'&&specifier.imported.name===entry.export)bindings.add(specifier.local.name);
  }
 }
 // TS adapters often give the original component a typed alias.
 function unwrap(node){
  while(node&&['TSAsExpression','TSSatisfiesExpression','TSNonNullExpression','ParenthesizedExpression'].includes(node.type))node=node.expression;
  return node;
 }
 let changed=true;
 while(changed){
  changed=false;
  for(const statement of ast.program.body){
   if(statement.type!=='VariableDeclaration'||statement.kind!=='const')continue;
   for(const declaration of statement.declarations){
    const init=unwrap(declaration.init);
    if(declaration.id.type==='Identifier'&&init?.type==='Identifier'&&bindings.has(init.name)&&!bindings.has(declaration.id.name)){
     bindings.add(declaration.id.name);changed=true;
    }
   }
  }
 }
 let rendered=false;
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='JSXOpeningElement'&&node.name.type==='JSXIdentifier'&&bindings.has(node.name.name))rendered=true;
  for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
 }
 visit(ast.program);
 return rendered;
}
for(const page of report.pageRoots){
 if(!existsSync(resolve(root,page.original))||!existsSync(resolve(root,page.adapter)))throw Error('Missing V2 page root or adapter');
 const reused=renderedOriginal(page);
 console.log('V3_PAGE_ROOT '+(reused?(page.migrationStage==='shared-layout'?'SHARED_LAYOUT_ONLY':'REUSED'):'NOT_REUSED')+' '+page.original+'#'+page.export+' ← '+page.adapter);
 if(!reused||page.migrationStage==='shared-layout'){
  rootMismatches.push(page);
  if(report.modules.find(m=>m.id===page.module)?.status==='verified')throw Error('Page root is not fully migrated: '+page.original+'#'+page.export);
 }
}
if(process.argv.includes('--original-ui')&&rootMismatches.length)process.exitCode=1;
const outstanding=report.modules.filter(m=>m.status!=='verified');
console.log('V3_UI_PARITY '+(required.length-outstanding.length)+'/'+required.length+' complete modules; '+outstanding.filter(m=>m.status==='partial').length+' partial; '+outstanding.filter(m=>m.status==='blocked').length+' blocked');
if(process.argv.includes('--release')&&(outstanding.length||rootMismatches.length)){
 for(const m of outstanding)console.error(m.name+'：'+m.remaining.join('；'));
 process.exitCode=1;
}
