import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AleCoreLocalBridge,
  ALECORE_LOCAL_ORIGIN,
  DEFAULT_ALECORE_LOCAL_MODEL,
  parseAleCoreLocalResponse
} from '../desktop/alecore-local.mjs';

const json = (value,status=200) => new Response(JSON.stringify(value),{
  status,
  headers:{'content-type':'application/json'}
});

test('AleCore Local status probes only loopback and recognizes the selected Ollama model',async()=>{
  const calls=[];
  const bridge=new AleCoreLocalBridge({
    fetchImpl:async(url,init)=>{calls.push({url,init});return json({models:[{name:DEFAULT_ALECORE_LOCAL_MODEL}]});}
  });
  const result=await bridge.status();
  assert.deepEqual(result,{
    configured:true,
    runtimeAvailable:true,
    modelAvailable:true,
    model:DEFAULT_ALECORE_LOCAL_MODEL,
    mode:'alecore-local'
  });
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,ALECORE_LOCAL_ORIGIN+'/api/tags');
  assert.equal(calls[0].init.method,'GET');
  assert.equal(calls[0].init.signal instanceof AbortSignal,true);
});

test('AleCore Local status distinguishes missing model from unavailable Ollama',async()=>{
  const missing=new AleCoreLocalBridge({fetchImpl:async()=>json({models:[{name:'another:model'}]})});
  assert.deepEqual(await missing.status(),{
    configured:false,
    runtimeAvailable:true,
    modelAvailable:false,
    model:DEFAULT_ALECORE_LOCAL_MODEL,
    mode:'alecore-local'
  });

  const offline=new AleCoreLocalBridge({fetchImpl:async()=>{throw new TypeError('fetch failed');}});
  const status=await offline.status();
  assert.equal(status.configured,false);
  assert.equal(status.runtimeAvailable,false);
  assert.equal(status.modelAvailable,false);
});

test('AleCore Local sends history and image only to its loopback Ollama endpoint',async()=>{
  const calls=[];
  const history=Array.from({length:12},(_,index)=>({role:index%2?'assistant':'user',content:'history-'+index}));
  const bridge=new AleCoreLocalBridge({
    fetchImpl:async(url,init)=>{calls.push({url,init});return json({message:{content:'  Balasan lokal yang valid.  '}});}
  });
  const result=await bridge.ask({
    message:'Jelaskan foto ini.',
    history,
    image:'data:image/jpeg;base64,QUJDRA==',
    memoryContext:null
  });
  assert.equal(result.text,'Balasan lokal yang valid.');
  assert.equal(result.provider,'alecore-local');
  assert.equal(result.model,DEFAULT_ALECORE_LOCAL_MODEL);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,ALECORE_LOCAL_ORIGIN+'/api/chat');
  const request=JSON.parse(calls[0].init.body);
  assert.equal(request.model,DEFAULT_ALECORE_LOCAL_MODEL);
  assert.equal(request.stream,false);
  assert.equal(request.options.num_ctx,4096);
  assert.equal(request.messages[0].role,'system');
  assert.match(request.messages[0].content,/AleCore AI/);
  assert.equal(request.messages.length,12);
  assert.equal(request.messages[1].content,'history-2');
  assert.equal(request.messages.at(-1).content,'Jelaskan foto ini.');
  assert.deepEqual(request.messages.at(-1).images,['QUJDRA==']);
  assert.equal(calls[0].init.signal instanceof AbortSignal,true);
});

test('AleCore Local maps missing model and runtime failures to actionable errors',async()=>{
  const missing=new AleCoreLocalBridge({fetchImpl:async()=>new Response('{}',{status:404})});
  await assert.rejects(missing.ask({message:'Uji model hilang.'}),/Model AleCore Local belum terpasang/);

  const failed=new AleCoreLocalBridge({fetchImpl:async()=>new Response('{}',{status:503})});
  await assert.rejects(failed.ask({message:'Uji runtime gagal.'}),/Runtime AleCore Local menolak permintaan \(503\)/);

  const blank=new AleCoreLocalBridge({fetchImpl:async()=>json({message:{content:'   '}})});
  await assert.rejects(blank.ask({message:'Uji jawaban kosong.'}),/belum memberikan balasan teks/);
});

test('AleCore Local permits only one active request and releases its pending state',async()=>{
  let start;
  let finish;
  const started=new Promise(resolve=>{start=resolve;});
  const bridge=new AleCoreLocalBridge({
    fetchImpl:()=>new Promise(resolve=>{finish=resolve;start();})
  });
  const first=bridge.ask({message:'Permintaan pertama.'});
  await started;
  await assert.rejects(bridge.ask({message:'Permintaan kedua.'}),/Tunggu balasan AleCore Local sebelumnya selesai/);
  finish(json({message:{content:'Selesai.'}}));
  assert.equal((await first).text,'Selesai.');
  assert.equal(bridge.pending,false);
});

test('AleCore Local stop aborts the active request and restores availability',async()=>{
  let start;
  const started=new Promise(resolve=>{start=resolve;});
  const bridge=new AleCoreLocalBridge({
    fetchImpl:(_url,init)=>new Promise((_resolve,reject)=>{
      start();
      init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
    })
  });
  const pending=bridge.ask({message:'Permintaan yang dihentikan.'});
  await started;
  bridge.stop();
  await assert.rejects(pending,/belum merespons dalam 120 detik/);
  assert.equal(bridge.pending,false);
  assert.equal(bridge.controller,null);
});

test('AleCore Local response parser rejects malformed or blank content',()=>{
  assert.equal(parseAleCoreLocalResponse({message:{content:'  valid  '}}),'valid');
  assert.equal(parseAleCoreLocalResponse({message:{content:' '}}),'');
  assert.equal(parseAleCoreLocalResponse({message:{content:42}}),'');
  assert.equal(parseAleCoreLocalResponse(null),'');
});
