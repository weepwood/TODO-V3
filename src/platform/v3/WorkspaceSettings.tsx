import {FocusCyclePreferences} from '../../features/tasks/v3/FocusCyclePreferences.tsx';
import {CaptureDefaultsPanel} from './CaptureDefaultsPanel.tsx';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import type {ComponentType,ReactNode} from 'react';
import {SettingsLayout,SettingsSection,SettingsGroup} from '../../components/SettingsLayout.jsx';
import {ThemeSettings} from '../../components/ThemeSettings.jsx';
import {AppearanceSettings} from '../../components/AppearanceSettings.jsx';
import {ShortcutSettings} from '../../components/ShortcutSettings.jsx';
import {SHORTCUTS,defaults} from '../../core/shortcuts.js';
import {ContentArchivePanel} from './ContentArchivePanel.tsx';
import type {V3Application} from '../../services/v3/web-session.ts';
import type {useAppearance} from '../../appearance.jsx';
const Layout=SettingsLayout as unknown as ComponentType<Record<string,unknown>>,Section=SettingsSection as unknown as ComponentType<Record<string,unknown>>,Group=SettingsGroup as unknown as ComponentType<Record<string,unknown>>,Theme=ThemeSettings as unknown as ComponentType<Record<string,unknown>>,Shortcuts=ShortcutSettings as unknown as ComponentType<Record<string,unknown>>;
export type WorkspaceSettingsProps={open:boolean;initialSection:string;onClose:()=>void;app:V3Application;appearance:ReturnType<typeof useAppearance>;theme:string;onTheme:(v:string)=>void;shortcuts:ReturnType<typeof defaults>;onShortcuts:(v:ReturnType<typeof defaults>)=>boolean;account:ReactNode;platform:ReactNode;preferences:UiPreferences};
export function WorkspaceSettingsContent({initialSection,app,appearance,theme,onTheme,shortcuts,onShortcuts,account,platform,preferences}:WorkspaceSettingsProps){
 return <Layout categoryMode initialSection={initialSection}>
 <Section id="account" title="账号与同步" description="账号、同步状态和本机偏好"><Group title="当前工作空间">{account}<p className="muted small">当前外观和快捷键仅保存在此账号的本机空间，不同步到其他设备。</p></Group></Section>
 <Section id="appearance" title="外观与布局"><Theme theme={theme} onChange={onTheme}/><AppearanceSettings appearance={appearance}/></Section>
 <Section id="components" title="组件展厅"><Group title="独立组件展示"><p className="muted small">查看真实公共控件、主题令牌、交互与任务组件。示例不修改工作空间数据。</p><a className="text-link" href="./components.html" target="_blank" rel="noopener noreferrer">打开组件展厅 ↗</a></Group></Section>
 <Section id="shortcuts" title="快捷键"><Shortcuts bindings={shortcuts} onChange={onShortcuts} enabled={SHORTCUTS.map(x=>x[0]).filter(id=>id!=='undo'&&id!=='redo')}/><p className="muted small">通用撤销与重做暂未迁移；保留默认系统组合，不提供无效操作。</p></Section>
 <Section id="tasks" title="任务默认属性" description="按清单设置新建任务的默认值"><Group title="新建任务"><CaptureDefaultsPanel app={app} storage={preferences}/></Group></Section>
 <Section id="focus" title="专注设置" description="专注时长、休息时间和轮次"><Group title="计时周期"><FocusCyclePreferences storage={preferences}/></Group></Section>
 <Section id="data" title="本地数据" description="内容归档、任务复制与属性恢复"><Group title="数据归档与检查"><ContentArchivePanel app={app}/></Group></Section>
 <Section id="notifications" title="提醒与平台"><Group title="本机平台功能">{platform}</Group></Section>
 </Layout>;
}
