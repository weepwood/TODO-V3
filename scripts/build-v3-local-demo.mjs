import {build} from 'esbuild';
import {writeFileSync,mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const hosted=process.argv[2]==='--pages';
if(process.argv.length>(hosted?3:2))throw Error('unexpected demo build argument');
const root=fileURLToPath(new URL('../',import.meta.url)),dir=mkdtempSync(hosted?'/tmp/todo-v3-pages-demo-':'/tmp/todo-v3-ui-demo-');
await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:true,outdir:dir,format:'esm',splitting:true,minify:true,chunkNames:'chunks/[name]-[hash]',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','__TODO_V3_PAGES_DEMO__':JSON.stringify(hosted)},loader:{'.svg':'dataurl'},logLevel:'error'});
writeFileSync(dir+'/index.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TODO V3 · ${hosted?'在线演示（本机数据）':'本地 UI 演示'}</title><meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><link rel="stylesheet" href="./fixture.css"><div id="root"></div><script type="module" src="./fixture.js"></script></html>`);
console.log(dir);
