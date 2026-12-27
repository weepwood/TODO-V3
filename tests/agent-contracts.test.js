import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {inspectCoreImports,inspectV3UIImports,inspectSharedBoardAdapter,checkAgentContracts} from '../scripts/check-agent-contracts.mjs';
const path=fileURLToPath(new URL('../src/core/fixture.js',import.meta.url));
test('domain core has no dependencies on UI, native, or external adapters',()=>assert.deepEqual(checkAgentContracts(),[]));
test('import policy parses syntax, not comments, and guards reexports and dynamic imports',()=>{
 assert.deepEqual(inspectCoreImports("// import x from 'react'\nimport './domain.js'; export {digest} from '../services/cloud-core.js';",path),[]);
 for(const source of ["import 'react'","import {invoke} from '@tauri-apps/api/core'","export * from '../components/TaskDetail.jsx'","import('../ui.jsx')","import(path)","require('../native.js')"])assert.equal(inspectCoreImports(source,path).length,1,source);
});

test('TypeScript imports, reexports and import types cannot bypass domain boundaries',()=>{
 const ts=fileURLToPath(new URL('../src/core/fixture.ts',import.meta.url));
 assert.deepEqual(inspectCoreImports("import type {Task} from './task.types.ts'; type T = import('./task.types.ts').Task;",ts),[]);
 for(const source of ["import type {ComponentProps} from 'react'","export type {T} from '../components/props.ts'","type T = import('../platform/types.ts').T","import X = require('../native.js')"])assert.equal(inspectCoreImports(source,ts).length,1,source);
});

test('V3 UI imports only shared presentation and typed application ports, never legacy storage',()=>{
 const path=fileURLToPath(new URL('../src/features/tasks/v3/fixture.tsx',import.meta.url));
 assert.deepEqual(inspectV3UIImports("import {useState} from 'react'; import type {V3Application} from '../../../services/v3/web-session.ts'; import {ActionButton} from '../../../ui.jsx';",path),[]);
 for(const source of ["import {openV3IndexedDB} from '../../../services/v3/indexeddb.ts';","import {useWorkspaceEdit} from '../../../core/workspace-edit.ts';","window.localStorage.setItem('snapshot','{}')","fetch('/sync')","setData(d=>d)","import(path)","require('../../../native.js')"])assert.ok(inspectV3UIImports(source,path).length>0,source);
});

test('migrated V3 board has one original view, not a second UI tree',()=>{
 const file=fileURLToPath(new URL('../src/features/tasks/v3/BoardWorkspace.tsx',import.meta.url));
 const prefix="import {BoardView} from '../../../components/BoardView.jsx'; const OriginalBoard=BoardView;";
 assert.deepEqual(inspectSharedBoardAdapter(prefix+'export const View=()=> <OriginalBoard/>;',file),[]);
 assert.ok(inspectSharedBoardAdapter(prefix+'export const View=()=> <div><OriginalBoard/></div>;',file).length);
 assert.ok(inspectSharedBoardAdapter('export const View=()=> <OriginalBoard/>;',file).length);
});

test('phone UI shares task logic but never imports desktop screens or reads data directly',()=>{
 const file=fileURLToPath(new URL('../src/features/mobile/v3/fixture.tsx',import.meta.url));
 assert.deepEqual(inspectV3UIImports("import {persistDraft} from '../../tasks/v3/task-draft.ts'; import './phone.css'; import type {V3Application} from '../../../services/v3/web-session.ts';",file),[]);
 for(const source of ["import '../../tasks/v3/TaskWorkspace.tsx'", "import('../../tasks/v3/TaskEditor.tsx')","import '../../../components/TaskRow.jsx'","import '../../../services/v3/indexeddb.ts'","window.localStorage.getItem('x')","indexedDB.open('x')"]){
  assert.ok(inspectV3UIImports(source,file).length,source);
 }
});
