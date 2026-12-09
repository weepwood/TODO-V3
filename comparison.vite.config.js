import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
// Lab-only configuration: eagerly optimize shared React and all candidate libraries
// so opening four frames in parallel cannot trigger competing optimizer reloads.
export default defineConfig({
 plugins:[react()],
 cacheDir:'node_modules/.vite-comparison',
 server:{host:'127.0.0.1',port:4201,strictPort:true},
 resolve:{dedupe:['react','react-dom','@radix-ui/react-dismissable-layer','@radix-ui/react-focus-scope','@radix-ui/react-focus-guards']},
 optimizeDeps:{entries:['comparison.html','comparison-frame.html','components.html'],include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','lucide-react']}
});
