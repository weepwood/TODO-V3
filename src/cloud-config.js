// No production fallback in the independent V3 repository.
const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured=!!url&&!!key&&!url.includes('YOUR_PROJECT_REF')&&!key.includes('YOUR_KEY');
if(configured&&new URL(url).hostname==='xepkhnatnpvopnlqnrrz.supabase.co')throw Error('TODO V3 must not use the original TODO production project');
export const CLOUD_CONFIGURED=configured;
export const CLOUD_URL=configured?url:'https://example.invalid';
export const CLOUD_KEY=configured?key:'unconfigured-v3-local-preview';
