import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Android pull requests retain KVM runtime evidence and publish only verified debug APKs as artifacts',async()=>{
 const workflow=await readFile(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
 const runtime=workflow.indexOf('- name: Validate actual Android WebView runtime with KVM');
 const evidence=workflow.indexOf('- name: Upload Android runtime evidence');
 const apk=workflow.indexOf('- name: Upload verified debug APK artifact');
 assert.ok(runtime>=0&&evidence>runtime&&apk>evidence,'artifact steps must follow KVM validation');
 assert.ok(workflow.includes("github.event_name == 'pull_request'"),'PR evidence and APK artifact path must be enabled');
 assert.ok(workflow.includes("success() && ((github.event_name == 'pull_request')"),'debug APK upload must require all prior checks to succeed');
 assert.ok(workflow.includes('sha256sum "release/HumanALE-Android-$SHORT_SHA-debug.apk"'),'debug APK checksum must be recorded');
 assert.ok(workflow.includes('path: release/*-debug.apk*'),'checksum must ship with the APK');
});
