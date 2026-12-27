import type {LocalPreference} from '../../../core/v3/local-preference.ts';
export type UiPreferences=LocalPreference;
export function memoryPreferences():UiPreferences {
 const values=new Map<string,string>();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)}};
}
