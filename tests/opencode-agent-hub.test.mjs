import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  buildOpenCodeReadOnlyArgs,
  buildOpenCodeReadOnlyPrompt,
  hasSafeOpenCodeProfile,
  DeveloperAgentHub
} from '../desktop/agent-hub.mjs';

test('OpenCode bridge always selects the HumanALE read-only primary profile in standalone mode',()=>{
  const args=buildOpenCodeReadOnlyArgs('Audit the current project for auth boundary regressions.');
  assert.deepEqual(args.slice(0,4),['run','--standalone','--agent','humanale-readonly']);
  assert.match(args[4],/read-only analysis/i);
  assert.match(args[4],/Do not edit, write, patch, run shell commands/);
  assert.match(args[4],/auth boundary regressions/);
  assert.ok(args[4].includes('User task:\n\nAudit the current project'));
  assert.equal(args[4].includes('User task:\\nAudit the current project'),false);
  assert.doesNotMatch(args.join(' '),/--auto|--yolo|dangerously-bypass-approvals-and-sandbox/);
});

test('OpenCode prompt builder rejects empty or oversized prompts',()=>{
  assert.throws(()=>buildOpenCodeReadOnlyPrompt(''),/1–4000 karakter/);
  assert.throws(()=>buildOpenCodeReadOnlyPrompt('x'.repeat(4001)),/1–4000 karakter/);
});

test('HumanALE OpenCode profile is primary, read-only, bounded and denies tool execution by default',async()=>{
  const profile=await readFile(new URL('../.opencode/agents/humanale-readonly.md',import.meta.url),'utf8');
  assert.match(profile,/^mode: primary$/m);
  assert.match(profile,/^steps: 8$/m);
  const permissionLines=profile.split(/\r?\n/);
  const denyAll=permissionLines.findIndex(line=>line.trim()==='- action: "*"');
  assert.ok(denyAll>=0);
  assert.equal(permissionLines[denyAll+1].trim(),'resource: "*"');
  assert.equal(permissionLines[denyAll+2].trim(),'effect: deny');
  const allowRead=permissionLines.findIndex(line=>line.trim()==='- action: read');
  const allowGlob=permissionLines.findIndex(line=>line.trim()==='- action: glob');
  const allowGrep=permissionLines.findIndex(line=>line.trim()==='- action: grep');
  assert.ok(allowRead>denyAll&&allowGlob>denyAll&&allowGrep>denyAll);
  // No later rule overrides the default deny for execution-capable actions.
  for(const action of ['edit','shell','external_directory','subagent','execute','webfetch','websearch']){
    assert.equal(permissionLines.some(line=>line.trim()==='- action: '+action),false,action+' must not be allowlisted');
  }
  const envRule=permissionLines.findIndex(line=>line.trim()==='resource: "*.env"');
  const envWildcardRule=permissionLines.findIndex(line=>line.trim()==='resource: "*.env.*"');
  assert.ok(envRule>0&&envWildcardRule>0);
  assert.equal(permissionLines[envRule+1].trim(),'effect: deny');
  assert.equal(permissionLines[envWildcardRule+1].trim(),'effect: deny');
});

test('OpenCode requests fail closed without one-request consent and cannot enter Work mode',async()=>{
  let spawned=0;
  const hub=new DeveloperAgentHub({beforeExecutorSpawn:()=>{spawned+=1;}});
  await assert.rejects(
    hub.run({id:'opencode',mode:'analyze',prompt:'Review the app',allowExternalAI:false}),
    error=>error.code==='OPENCODE_EXTERNAL_CONSENT_REQUIRED'
  );
  await assert.rejects(
    hub.run({id:'opencode',mode:'work',prompt:'Edit the app',allowExternalAI:true}),
    error=>error.code==='OPENCODE_READ_ONLY_ONLY'
  );
  assert.equal(spawned,0);
});

test('Agent Hub status keeps OpenCode outside the structured Work executor allowlist',async()=>{
  const source=await readFile(new URL('../desktop/agent-hub.mjs',import.meta.url),'utf8');
  assert.match(source,/id:'opencode',name:'OpenCode · Read-only'/);
  assert.match(source,/const structuredExecutors=rows\.filter\(row=>\['github-copilot','codex','cursor','claude'\]/);
  assert.match(source,/agent\.id!=='opencode'\|\|opencodeReady/);
});

test('OpenCode profile path rejects symlinked profile files',async t=>{
  const fs=await import('node:fs/promises');
  const os=await import('node:os');
  const path=await import('node:path');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'humanale-opencode-profile-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const directory=path.join(root,'.opencode','agents');
  await fs.mkdir(directory,{recursive:true});
  const profile=path.join(directory,'humanale-readonly.md');
  await fs.writeFile(profile,'safe profile\\n');
  assert.equal(await hasSafeOpenCodeProfile(root),true);
  if(process.platform==='win32')return;
  const outside=path.join(root,'outside.md');
  await fs.writeFile(outside,'not the approved profile\\n');
  await fs.rm(profile);
  await fs.symlink(outside,profile);
  assert.equal(await hasSafeOpenCodeProfile(root),false);
});
