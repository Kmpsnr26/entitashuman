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
  assert.ok(args[4].includes('User task:\nAudit the current project'));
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
  const denyAll=profile.indexOf('action: "*"');
  const allowRead=profile.indexOf('action: read');
  const allowGlob=profile.indexOf('action: glob');
  const allowGrep=profile.indexOf('action: grep');
  assert.ok(denyAll>=0&&allowRead>denyAll&&allowGlob>denyAll&&allowGrep>denyAll);
  // A global deny is the default. Only repository read, glob, and grep are allowlisted.
  for(const action of ['edit','shell','external_directory','subagent','execute','webfetch','websearch']){
    assert.equal(profile.includes('  - action: '+action+'\\n'),false,action+' must not have a specific allow rule');
  }
  assert.match(profile,/action: "\\*"\\n\\s+resource: "\\*"\\n\\s+effect: deny/);
  assert.match(profile,/action: read[\s\S]*resource: "\*\.env"[\s\S]*effect: deny/);
  assert.match(profile,/action: read[\s\S]*resource: "\*\.env\.\*"[\s\S]*effect: deny/);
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
