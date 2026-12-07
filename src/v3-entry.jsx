// Standalone V3 entry: the recovery/legacy workbench is not imported here.
import {lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {native} from './platform/runtime.js';
import 'react-day-picker/style.css';
import './design-system/tokens.css';
import './styles.css';
import './design-system/overlays.css';
import './workbench.css';
import './workbench-interactions.css';
import './layouts/mobile/android.css';
import './product-ui.css';
import './refined-ui.css';
import './polished-ui.css';
import './controls-ui.css';
import './workspace-ui.css';
import './business-views.css';
import './visual-system.css';
import './mobile-capture.css';
import './planner-layout.css';
import './command-points.css';
import './shell-design.css';
import './selection-detail.css';
import './business-design.css';
import './clean-rows.css';
import './desktop-list-interaction.css';
import './detail-sections.css';
import './focus-appearance.css';
import './components/quantity-habit.css';
import './components/settings-layout.css';
import './design-system/controls.css';
import './design-system/glisse-theme.css';
import './design-system/native-appearance.css';

const AccountRoot=lazy(()=>import('./platform/v3/AccountRoot.tsx'));
createRoot(document.getElementById('root')).render(<Suspense fallback={<div className="account-gate" role="status">正在加载 V3 工作空间…</div>}><AccountRoot/></Suspense>);
if(import.meta.env.PROD&&!native&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}),{once:true});
}
