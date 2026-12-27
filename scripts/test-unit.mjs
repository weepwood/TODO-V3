import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(new URL('../tests/',import.meta.url)).filter(name=>/\.test\.(?:js|ts)$/.test(name)).sort().map(name=>'tests/'+name);
if(!files.length)throw Error('No unit tests found');
// Inherit the TS loader in subprocess-based timezone and compatibility tests.
const env={...process.env,NODE_OPTIONS:[process.env.NODE_OPTIONS,'--import=tsx'].filter(Boolean).join(' ')};
const workers=process.env.TODO_WEB_FREEZE_SERIAL==='1'?['--test-concurrency=1']:[];
const result=spawnSync(process.execPath,['--test',...workers,...files],{cwd,env,stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
