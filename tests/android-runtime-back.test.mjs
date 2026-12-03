import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root=new URL('../',import.meta.url);

test('Android 13+ NARA RuntimeActivity registers and unregisters the system back callback',async()=>{
  const activity=await readFile(new URL('scripts/android/RuntimeActivity.java',root),'utf8');
  assert.match(activity,/import android\.window\.OnBackInvokedCallback;/);
  assert.match(activity,/import android\.window\.OnBackInvokedDispatcher;/);
  assert.match(activity,/Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU/);
  assert.match(activity,/getOnBackInvokedDispatcher\(\)\.registerOnBackInvokedCallback\(\s*OnBackInvokedDispatcher\.PRIORITY_OVERLAY, backCallback\)/);
  assert.match(activity,/getOnBackInvokedDispatcher\(\)\.unregisterOnBackInvokedCallback\(backCallback\)/);
  assert.match(activity,/backCallback = this::goBack/);
  assert.match(activity,/Native back callback invoked/);
  assert.match(activity,/Finishing isolated NARA runtime viewer/);
});

test('Android manifest enables OnBackInvokedCallback and preserves legacy back handling',async()=>{
  const prepare=await readFile(new URL('scripts/prepare-android.mjs',root),'utf8');
  const activity=await readFile(new URL('scripts/android/RuntimeActivity.java',root),'utf8');
  assert.match(prepare,/android:enableOnBackInvokedCallback="true"/);
  assert.match(prepare,/if\(!updated\.includes\('android:enableOnBackInvokedCallback='\)\)/);
  assert.match(activity,/@Override public void onBackPressed\(\) \{ goBack\(\); \}/);
  assert.match(activity,/if \(failed \|\| webView == null \|\| !webView\.canGoBack\(\)\) \{ finish\(\); return; \}/);
});
