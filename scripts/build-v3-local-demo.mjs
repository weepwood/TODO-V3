import {build} from 'esbuild';
import {v3PreviewAlias} from './v3-preview-alias.mjs';
import {writeFileSync,mkdtempSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {minify} from 'terser';
import {fileURLToPath} from 'node:url';
const hosted=process.argv[2]==='--pages';
if(process.argv.length>(hosted?3:2))throw Error('unexpected demo build argument');
const root=fileURLToPath(new URL('../',import.meta.url)),dir=mkdtempSync(hosted?'/tmp/todo-v3-pages-demo-':'/tmp/todo-v3-ui-demo-');
const result=await build({absWorkingDir:root,alias:v3PreviewAlias,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx',gallery:'src/component-gallery-entry.jsx'},bundle:true,write:false,outdir:dir,format:'esm',splitting:true,minify:true,chunkNames:'chunks/[name]-[hash]-t5514',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','__TODO_V3_PAGES_DEMO__':JSON.stringify(hosted)},loader:{'.svg':'dataurl'},logLevel:'error'});
// A deterministic, conservative second compression pass on demo JS only.
// The chunk-name suffix versions this post-processing step for browser caches.
for(const file of result.outputFiles){
 mkdirSync(dirname(file.path),{recursive:true});
 if(file.path.endsWith('.js')){
  const compressed=await minify(file.text,{ecma:2022,module:true,compress:{passes:1},mangle:false,format:{comments:'some'}});
  if(typeof compressed.code!=='string')throw Error('Demo JS compression produced no output: '+file.path);
  writeFileSync(file.path,compressed.code);
 }else writeFileSync(file.path,file.contents);
}
writeFileSync(dir+'/index.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>TODO V3 · ${hosted?'在线演示（本机数据）':'本地 UI 演示'}</title><meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><link rel="stylesheet" href="./fixture.css"><div id="root"></div><script type="module" src="./fixture.js"></script></html>`);
writeFileSync(dir+'/components.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TODO V3 · 组件展厅</title><meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><link rel="stylesheet" href="./gallery.css"><div id="root"></div><script type="module" src="./gallery.js"></script></html>`);
console.log(dir);
