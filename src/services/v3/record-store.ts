/** A transaction is scoped to one account/device/workspace namespace.
 * Reads and writes must be committed together, or not at all.
 */
export interface RecordTransaction{
 get(key:string):Promise<string|undefined>;
 put(key:string,body:string):Promise<void>;
 remove(key:string):Promise<void>;
 scan(prefix:string,limit?:number,after?:string):Promise<readonly (readonly [string,string])[]>;
}
// The repository supplies the namespace, access mode and read/write guards.
export type ScopedTransaction=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>Promise<T>;
export interface RecordStore{
 transact<T>(scope:string,mode:'readonly'|'readwrite',fn:(tx:RecordTransaction)=>Promise<T>):Promise<T>;
}
export const parseJson=(raw:string|undefined):unknown=>raw===undefined?undefined:JSON.parse(raw);
