import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createNaraConversationRuntime} from '../desktop/nara-conversation-runtime.mjs';

const call=(name,args,id='call-1')=>({
  tool_calls:[{id,type:'function',function:{name,arguments:JSON.stringify(args)}}]
});

async function fixture(t,options={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'humanale-nara-conversation-'));
  const runtime=createNaraConversationRuntime({workspaceRoot:root,...options});
  t.after(async()=>{
    await runtime.close();
    assert.equal(path.dirname(root),os.tmpdir());
    assert.ok(path.basename(root).startsWith('humanale-nara-conversation-'));
    await fs.rm(root,{recursive:true,force:true});
  });
  return {root,runtime};
}

async function waitFor(runtime,id,predicate){
  const deadline=Date.now()+5000;
  let snapshot;
  do{
    snapshot=await runtime.job(id);
    if(predicate(snapshot))return snapshot;
    await new Promise(resolve=>setTimeout(resolve,10));
  }while(Date.now()<deadline);
  assert.fail('Job did not reach the expected state: '+JSON.stringify(snapshot));
}

const waiting=s=>Boolean(s.pending);
const terminal=s=>['done','error','failed','completed'].includes(s.state);
const approvalId=p=>p.id||p.approvalId;

test('NARA reads a project file and returns the provider response',async t=>{
  const requests=[];
  const provider=async request=>{
    requests.push(request);
    return requests.length===1?call('project_read',{path:'note.txt'}):{content:'Berkas telah dibaca.'};
  };
  const {root,runtime}=await fixture(t,{provider});
  await fs.writeFile(path.join(root,'note.txt'),'Isi proyek','utf8');
  const initial=await runtime.start({text:'Baca note.txt',mode:'work'});
  const result=await waitFor(runtime,initial.id,terminal);
  assert.equal(result.state,'done');
  assert.equal(result.result,'Berkas telah dibaca.');
  assert.equal(requests.length,2);
  assert.ok(JSON.stringify(requests[1].messages).includes('Isi proyek'));
});

for(const allowed of [true,false]){
  test('project write '+(allowed?'runs after approval':'does not run after denial'),async t=>{
    let turn=0;
    const provider=async()=>++turn===1
      ?call('project_write',{path:'output.txt',content:'Hasil kerja'})
      :{content:'Tindakan selesai ditangani.'};
    const {root,runtime}=await fixture(t,{provider});
    const initial=await runtime.start({text:'Tulis output.txt',mode:'work'});
    const pending=await waitFor(runtime,initial.id,waiting);
    await assert.rejects(fs.access(path.join(root,'output.txt')));
    await runtime.approve({id:initial.id,approvalId:approvalId(pending.pending),allowed});
    const result=await waitFor(runtime,initial.id,terminal);
    assert.equal(result.state,'done');
    if(allowed)assert.equal(await fs.readFile(path.join(root,'output.txt'),'utf8'),'Hasil kerja');
    else await assert.rejects(fs.access(path.join(root,'output.txt')));
  });
}

test('registered desktop action executes only after approval',async t=>{
  const calls=[];
  const desktopTools=[{
    name:'desktop_click',description:'Click a point',
    parameters:{type:'object',properties:{x:{type:'number'},y:{type:'number'}},required:['x','y']},
    approval:true,run:async args=>{calls.push(args);return {ok:true};}
  }];
  let turn=0;
  const provider=async()=>++turn===1?call('desktop_click',{x:10,y:20}):{content:'Selesai.'};
  const {runtime}=await fixture(t,{provider,desktopTools});
  const initial=await runtime.start({text:'Klik titik yang diminta',mode:'work'});
  const pending=await waitFor(runtime,initial.id,waiting);
  assert.deepEqual(calls,[]);
  await runtime.approve({id:initial.id,approvalId:approvalId(pending.pending),allowed:true});
  const result=await waitFor(runtime,initial.id,terminal);
  assert.equal(result.state,'done');
  assert.deepEqual(calls,[{x:10,y:20}]);
});

test('unknown tool is handled without executing an unregistered action',async t=>{
  let turn=0;
  const provider=async()=>++turn===1?call('missing_tool',{}):{content:'Alat tidak tersedia.'};
  const {runtime}=await fixture(t,{provider});
  const initial=await runtime.start({text:'Jalankan alat',mode:'work'});
  const result=await waitFor(runtime,initial.id,terminal);
  assert.ok(['done','error','failed','completed'].includes(result.state));
  assert.ok(result.result||result.error);
});
