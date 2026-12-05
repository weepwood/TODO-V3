export interface UiPreferences {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
export function memoryPreferences():UiPreferences {
 const values=new Map<string,string>();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)}};
}
