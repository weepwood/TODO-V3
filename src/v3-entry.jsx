// Standalone V3 entry: the recovery/legacy workbench is not imported here.
import {lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {native} from './platform/runtime.js';
import 'react-day-picker/style.css';
import './app-styles.js';

const AccountRoot=lazy(()=>import('./platform/v3/AccountRoot.tsx'));
createRoot(document.getElementById('root')).render(<Suspense fallback={<div className="account-gate" role="status">正在加载 V3 工作空间…</div>}><AccountRoot/></Suspense>);
if(import.meta.env.PROD&&!native&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}),{once:true});
}
