import React from 'react';
import {Sun,Moon,Monitor} from 'lucide-react';
import {SettingsGroup} from './SettingsLayout.jsx';
export function ThemeSettings({theme,onChange}){
 return <SettingsGroup title="外观主题"><div className="theme-options">{[['system','跟随系统',Monitor],['light','浅色',Sun],['dark','深色',Moon]].map(([v,n,Icon])=><button key={v} aria-pressed={theme===v} className={theme===v?'chosen':''} onClick={()=>onChange(v)}><Icon size={18}/>{n}</button>)}</div></SettingsGroup>;
}
