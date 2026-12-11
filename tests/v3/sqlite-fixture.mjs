// Synthetic local SQLite adapter for protocol tests, independent of native IPC.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export function sqliteFixture(){
 const dir=mkdtempSync(join(tmpdir(),'todo-v3-local-')),file=join(dir,'db.sqlite');let db,fail=false;
 const reopen=()=>{if(db)throw Error('already open');db=new DatabaseSync(file);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS records(scope TEXT NOT NULL,key TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(scope,key)) STRICT')};
 const close=()=>{if(db){db.close();db=null}};
 let tail=Promise.resolve();
 function transact(scope,mode,fn){
  const work=tail.then(async()=>{
   db.exec(mode==='readwrite'?'BEGIN IMMEDIATE':'BEGIN');
   const adapter={
    async get(k){return db.prepare('SELECT body FROM records WHERE scope=? AND key=?').get(scope,k)?.body},
    async put(k,v){if(mode!=='readwrite')throw Error('readonly');db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(scope,key) DO UPDATE SET body=excluded.body').run(scope,k,v)},
    async remove(k){if(mode!=='readwrite')throw Error('readonly');db.prepare('DELETE FROM records WHERE scope=? AND key=?').run(scope,k)},
    async scan(p,limit,after){return db.prepare(after===undefined?'SELECT key,body FROM records WHERE scope=? AND key>=? AND key<? ORDER BY key LIMIT ?':'SELECT key,body FROM records WHERE scope=? AND key>? AND key<? ORDER BY key LIMIT ?').all(scope,after??p,p+'~',limit??-1).map(r=>[r.key,r.body])}
   };
   try{const result=await fn(adapter);if(fail&&mode==='readwrite'){fail=false;throw Error('injected local failure')}db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}
  });
  tail=work.catch(()=>{});return work;
 }
 reopen();return {transact,close,reopen,failNext:()=>{fail=true},diskBytes(){return [file,file+'-wal',file+'-shm'].reduce((n,f)=>{try{return n+statSync(f).size}catch(e){if(e.code==='ENOENT')return n;throw e}},0)},storageStats(scope){return db.prepare('SELECT count(*) AS records,coalesce(sum(length(CAST(key AS BLOB))+length(CAST(body AS BLOB))),0) AS bytes FROM records WHERE scope=?').get(scope)},destroy(){close();rmSync(dir,{recursive:true,force:true})}};
}
