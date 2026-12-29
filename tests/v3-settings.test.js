import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {normalizeAppearance} from '../src/appearance.jsx';
import {SHORTCUTS,defaults} from '../src/core/shortcuts.js';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {WorkspaceSettingsContent} from '../src/platform/v3/WorkspaceSettings.tsx';

// Render the actual V3 categories without starting a session or running effects.
function settings(initialSection){
 return renderToStaticMarkup(createElement(WorkspaceSettingsContent,{
  initialSection,appearance:{value:normalizeAppearance({visualProfile:'studio'})},
  theme:'light',shortcuts:defaults(),preferences:memoryPreferences(),
  account:'合成账号状态',platform:'合成平台入口'
 }));
}

test('V3 设置按分类展示，快捷键编辑排除通用撤销和重做',()=>{
 const html=settings('shortcuts');
 const sections=[...html.matchAll(/<section id="settings-([^"]+)"([^>]*)>/g)];
 assert.deepEqual(sections.map(([,id])=>id),['account','appearance','components','shortcuts','tasks','focus','data','notifications']);
 assert.deepEqual(sections.filter(([,,attrs])=>!attrs.includes('hidden')).map(([,id])=>id),['shortcuts']);
 const editors=[...html.matchAll(/aria-label="编辑快捷键 ([^"]+)"/g)].map(([,label])=>label);
 assert.deepEqual(editors,SHORTCUTS.filter(([id])=>id!=='undo'&&id!=='redo').map(([,label])=>label));
 assert.match(html,/导出 V3 内容归档/);
 assert.match(html,/检查 V3 内容归档/);
});

test('V3 分类说明与本机偏好、录入默认值、专注周期和内容归档范围一致',()=>{
 const headings=new Map([...settings('account').matchAll(/<h2>([^<]+)<\/h2><p>([^<]+)<\/p>/g)].map(([,title,text])=>[title,text]));
 assert.match(headings.get('账号与同步'),/本机偏好/);
 assert.match(headings.get('外观与布局'),/主题.*密度/);
 assert.match(headings.get('任务默认属性'),/新建任务/);
 assert.match(headings.get('专注设置'),/专注.*休息/);
 assert.match(headings.get('本地数据'),/内容归档.*任务.*恢复/);
});
