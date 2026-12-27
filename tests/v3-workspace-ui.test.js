import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceUI} from '../src/platform/v3/workspace-ui.ts';
test('Web phone presentation honors an explicit URL first and never changes native entry',()=>{
 const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile';
 assert.equal(workspaceUI('',phone),'mobile');
 assert.equal(workspaceUI('','Android 13; Pixel) Mobile Safari'),'mobile');
 assert.equal(workspaceUI('','Android 13; Tablet) Safari'),'desktop');
 assert.equal(workspaceUI('','iPad Safari'),'desktop');
 assert.equal(workspaceUI('','Macintosh'), 'desktop');
 assert.equal(workspaceUI('?ui=other','Test',true),'mobile');
 assert.equal(workspaceUI('?ui=desktop',phone,true),'desktop');
 assert.equal(workspaceUI('?x=1&ui=mobile','Desktop',false),'mobile');
 assert.equal(workspaceUI('?ui=mobile',phone,true,true),'desktop');
});
