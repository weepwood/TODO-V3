import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {generateWorker} from './scripts/pwa.mjs';
import {v3PreviewAlias} from './scripts/v3-preview-alias.mjs';
// Standalone V3 is the normal application. V2 is available only for explicit regression builds.
process.env.VITE_TODO_V3_HOST ??= '1';
process.env.VITE_TODO_V3_PREVIEW ??= '0';
// Radix modal primitives must share focus and dismissal registries even
// when the locked Select transitives differ from the other components.
const useV3Preview=process.env.VITE_TODO_V3_HOST==='1'&&process.env.VITE_TODO_UI_RECOVERY!=='1';
export default defineConfig({server:{host:'127.0.0.1',port:4198,strictPort:true},preview:{host:'127.0.0.1',port:4198,strictPort:true},resolve:{alias:useV3Preview?v3PreviewAlias:{},dedupe:['@radix-ui/react-dismissable-layer','@radix-ui/react-focus-scope','@radix-ui/react-focus-guards']},plugins:[{name:'todo-v3-standalone-entry',transformIndexHtml:{order:'pre',handler(html,ctx){
 if(process.env.VITE_TODO_V3_HOST!=='1'||process.env.VITE_TODO_UI_RECOVERY==='1'||!ctx.path.endsWith('/index.html')&&ctx.path!=='/')return html;
 const entry='src="/src/main.jsx"';
 if(!html.includes(entry))throw Error('V3 HTML entry contract changed');
 return html.replace(entry,'src="/src/v3-entry.jsx"');
}}},react(),{name:'todo-isolated-audit-fixtures',apply:'serve',configureServer(server){
 if(process.env.VITE_TODO_IDB_PILOT!=='1')return;
 server.middlewares.use('/audit-legacy-sw.js',(_req,res)=>{res.setHeader('Content-Type','application/javascript');res.setHeader('Cache-Control','no-store');res.end(readFileSync(new URL('./e2e/fixtures/audit-legacy-sw.js',import.meta.url)))});
 server.middlewares.use('/final-audit-probe',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Audit</title>')});
}},(()=>{let output='dist';return {name:'todo-pwa',apply:'build',configResolved(config){output=config.build.outDir},closeBundle:()=>generateWorker(output,process.env.VITE_TODO_V3_HOST==='1'?'v3':'legacy',process.env.VITE_TODO_UI_RECOVERY==='1'?['v3/']:[])}})()],base:'./',build:{rollupOptions:{input:process.env.VITE_TODO_V3_HOST==='1'?{main:'index.html',components:'components.html'}:{main:'index.html',capture:'capture.html',components:'components.html'},output:{onlyExplicitManualChunks:true,manualChunks(id){if(process.env.VITE_TODO_V3_HOST==='1'){if(id.includes('/src/services/v3/'))return 'v3-storage';}if(id.includes('/node_modules/glisse/'))return 'glisse';if(/\/node_modules\/(react|react-dom|scheduler)\//.test(id))return 'react-core';if(id.includes('/node_modules/@tiptap/')||/\/node_modules\/prosemirror-[^/]+\//.test(id)||id.includes('/node_modules/orderedmap/')){if(/prosemirror-|orderedmap|@tiptap\/pm\//.test(id))return 'editor-model';return 'editor-extensions'}if(id.includes('/node_modules/@supabase/'))return 'supabase';if(id.includes('/node_modules/react-day-picker/')||id.includes('/node_modules/date-fns/'))return 'date-picker';}}}}});
