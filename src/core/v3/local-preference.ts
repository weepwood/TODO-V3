// Local UI values are compared as stored, including fields an older client
// does not understand. A null replacement removes the key.
export interface LocalPreference {
 getItem(key:string):string|null;
 setItem(key:string,value:string):void;
 removeItem(key:string):void;
 subscribe?(key:string,listener:()=>void):()=>void;
 compareAndSet?(key:string,expected:string|null,value:string|null):Promise<boolean>;
}

export function replaceIfCurrent(storage:LocalPreference,key:string,expected:string|null,value:string|null){
 if(storage.getItem(key)!==expected)return false;
 if(value===null)storage.removeItem(key);
 else storage.setItem(key,value);
 return true;
}

export async function replacePreference(storage:LocalPreference,key:string,expected:string|null,value:string|null){
 if(storage.compareAndSet)return storage.compareAndSet(key,expected,value);
 return replaceIfCurrent(storage,key,expected,value);
}
