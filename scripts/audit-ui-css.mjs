// Static cascade inventory, not an automatic dead-CSS detector.
// Use Vite's already locked PostCSS parser; no extra runtime dependency.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const postcss=createRequire(require.resolve('vite/package.json'))('postcss');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const files=[...read('src/app-styles.js').matchAll(/import '\.\/(.+\.css)'/g)].map(m=>'src/'+m[1]);
files.push(...[...read('src/features/tasks/v3/task-workspace.css').matchAll(/@import "(.+\.css)"/g)].map(m=>'src/features/tasks/v3/'+m[1].replace(/^\.\//,'')));
// Include the standalone phone surface even though its stylesheet is lazy.
files.push(...fs.readdirSync(path.join(root,'src/features/mobile/v3')).filter(f=>f.endsWith('.css')).map(f=>'src/features/mobile/v3/'+f));
const declarations=new Map(),rules=new Map();
let declarationCount=0,ruleCount=0;
for(const file of files){
 postcss.parse(read(file),{from:file}).walkRules(rule=>{
  const context=[];for(let p=rule.parent;p&&p.type!=='root';p=p.parent)context.unshift(p.type+':'+p.name+' '+p.params);
  const ds=rule.nodes.filter(n=>n.type==='decl');ruleCount++;declarationCount+=ds.length;
  const location=file+':'+rule.source.start.line;
  const key=JSON.stringify([context,rule.selector,ds.map(d=>[d.prop,d.value,!!d.important])]);
  const locations=rules.get(key)??[];locations.push(location);rules.set(key,locations);
  // Report exact selectors only. Different specificity, shorthand, responsive
  // scopes and inherited tokens still need human review.
  if(context.length||rule.selector.startsWith(':root'))return;
  for(const d of ds.filter(d=>!d.prop.startsWith('--'))){
   const k=rule.selector+' | '+d.prop,a=declarations.get(k)??[];
   a.push({location,value:d.value,important:!!d.important});declarations.set(k,a);
  }
 });
}
const repeated=[...declarations].filter(([,v])=>v.length>1);
const same=repeated.filter(([,v])=>new Set(v.map(x=>x.value+'|'+x.important)).size===1);
const conflicting=repeated.filter(([,v])=>new Set(v.map(x=>x.value+'|'+x.important)).size>1);
const exact=[...rules.values()].filter(a=>a.length>1);
const summary={files:files.length,bytes:files.reduce((n,f)=>n+Buffer.byteLength(read(f)),0),ruleCount,declarationCount,exactRepeatedGroups:exact.length,sameValueGroups:same.length,conflictingValueGroups:conflicting.length};
console.log(JSON.stringify(summary,null,2));
if(process.argv.includes('--details'))console.log(JSON.stringify({same,conflicting,exact},null,2));
if(process.argv.includes('--check')){
 const limit=JSON.parse(read('docs/ui-css-audit-baseline.json'));
 for(const k of ['exactRepeatedGroups','sameValueGroups','conflictingValueGroups'])if(summary[k]>limit[k]){console.error(k+' grew: '+summary[k]+' > '+limit[k]);process.exitCode=1}
}
