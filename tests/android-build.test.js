import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('Android ARM64 APK 构建命令不重复传递单值参数',()=>{
 const script=JSON.parse(read('package.json')).scripts['android:build'];
 const workflow=read('.github/legacy-workflows/android.yml');
 const call=workflow.match(/^\s*run: npm run android:build -- (.+)$/m);
 assert.ok(call,'missing Android build invocation');
 const args=(script+' '+call[1].split('--config')[0]).split(/\s+/);
 for(const flag of ['--apk','--target','--ci','--debug'])assert.equal(args.filter(a=>a===flag).length,1,flag);
 assert.equal(args[args.indexOf('--target')+1],'aarch64');
 const release=read('.github/legacy-workflows/signed-release.yml').match(/^\s*- run: npm run android:build -- (.+)$/m);
 assert.ok(release,'missing signed Android build invocation');
 const signed=(script+' '+release[1]).split(/\s+/);
 for(const flag of ['--apk','--target','--ci'])assert.equal(signed.filter(a=>a===flag).length,1,flag);
 assert.equal(signed[signed.indexOf('--target')+1],'aarch64');
 assert.ok(!signed.includes('--debug'));
});

test('Tauri 生成的 Gradle Rust 构建任务可使用通用 npm CLI 入口',()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.scripts.tauri,'tauri');
 assert.ok(pkg.devDependencies['@tauri-apps/cli']);
 const workflow=read('.github/legacy-workflows/android.yml');
 assert.match(workflow,/^\s*- run: npm ci\s*$/m);
 assert.match(workflow,/^\s*run: npm run android:build -- /m);
});
