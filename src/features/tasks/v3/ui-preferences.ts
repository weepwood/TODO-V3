export interface UiPreferences {
 getItem(key:string):string|null;
 setItem(key:string,value:string):void;
 removeItem(key:string):void;
 subscribe?(key:string,listener:()=>void):()=>void;
 compareAndSet?(key:string,expected:string|null,value:string):Promise<boolean>;
}
export function memoryPreferences():UiPreferences {
 const values=new Map<string,string>();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)},removeItem:key=>{values.delete(key)}};
}
