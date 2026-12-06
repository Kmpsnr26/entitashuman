import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root=new URL('../',import.meta.url);

test('Windows real-test runner remains operator-driven and fail-closed',async()=>{
  const [ps1,doc]=await Promise.all([
    readFile(new URL('scripts/humanale-real-test.ps1',root),'utf8'),
    readFile(new URL('docs/humanale-visual-studio-real-test.md',root),'utf8')
  ]);
  assert.match(ps1,/REAL_TEST_INCOMPLETE/);
  assert.match(ps1,/operator-windows-real-test/);
  assert.match(ps1,/visual-motion/);
  assert.match(ps1,/voice-id/);
  assert.match(ps1,/display-scaling/);
  assert.match(ps1,/panel-interaction/);
  assert.match(ps1,/desktop-install/);
  assert.doesNotMatch(ps1,/NARA.*dispatch|naraDispatch|integrationUnlocked/);
  assert.match(doc,/FINAL REAL-TEST PREFLIGHT/);
  assert.match(doc,/git rev-parse HEAD/);
  assert.match(doc,/head_sha/);
  assert.match(doc,/Get-FileHash .* -Algorithm SHA256/);
  assert.doesNotMatch(doc,/Candidate: `d71733f8c22f67475ff289ebfd6d0d8ee9ba4eda`/);
  assert.match(doc,/100%/);
  assert.match(doc,/125%/);
  assert.match(doc,/150%/);
  assert.match(doc,/persetujuan eksplisit pencipta/);
});

test('Phase 1 candidate uploads Windows test artifacts without enabling release publication',async()=>{
  const workflow=await readFile(new URL('.github/workflows/verify.yml',root),'utf8');
  assert.ok(workflow.includes('github.event.pull_request.number == 309'));
  assert.ok(workflow.includes('name: Upload verified Windows artifacts'));
  assert.ok(workflow.includes('HumanALE-Windows-${{ github.sha }}'));
  assert.ok(workflow.includes("if: github.event_name == 'workflow_dispatch' && inputs.publish_release"));
});
