import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLiveUrl,setupAndroidLive} from '../public/android-live.js';

function makeElement({value='',hidden=true}={}) {
  const listeners=new Map();
  return {
    value,hidden,disabled:false,open:false,textContent:'',
    listeners,
    addEventListener(type,handler){listeners.set(type,handler);},
    async emit(type,event={preventDefault(){}}){
      const handler=listeners.get(type);
      if(!handler)throw new Error('Missing '+type+' handler');
      return await handler(event);
    },
    showModal(){this.open=true;},
    close(){this.open=false;}
  };
}

function fixture({plugin=true,stored=null}={}) {
  const elements={
    '#androidLiveOpen':makeElement(),
    '#androidLiveDialog':makeElement(),
    '#androidLiveForm':makeElement(),
    '#androidLiveUrl':makeElement({value:'http://127.0.0.1:4178'}),
    '#androidLiveAuth':makeElement(),
    '#androidLiveStatus':makeElement(),
    '#androidLiveConnect':makeElement(),
    '#androidLiveClose':makeElement()
  };
  const values=new Map(stored? [['humanale.android.live-endpoint.v1',JSON.stringify(stored)]]:[]);
  const storage={
    getItem(key){return values.get(key)||null;},
    setItem(key,value){values.set(key,value);}
  };
  const calls=[];
  const capacitor={
    getPlatform:()=> 'android',
    Plugins:plugin?{HumanALERuntime:{async open(value){calls.push(value);return {opened:true};}}}:{}
  };
  const doc={querySelector(selector){return elements[selector]||null;}};
  return {elements,storage,calls,capacitor,doc};
}

test('NARA Live accepts HTTPS and loopback HTTP only',()=>{
  assert.equal(normalizeLiveUrl('https://nara.example.test/runtime'),'https://nara.example.test/runtime');
  assert.equal(normalizeLiveUrl('http://127.0.0.1:4178'),'http://127.0.0.1:4178/');
  assert.equal(normalizeLiveUrl('http://localhost:4178'),'http://localhost:4178/');
  assert.throws(()=>normalizeLiveUrl('http://example.com'),'HTTPS');
  assert.throws(()=>normalizeLiveUrl('http://192.168.1.20:4178'),'localhost');
  assert.throws(()=>normalizeLiveUrl('https://owner:secret@nara.example.test'),'password');
  assert.throws(()=>normalizeLiveUrl('https://nara.example.test/?token=secret'),'parameter');
  assert.throws(()=>normalizeLiveUrl('https://nara.example.test/#session'),'parameter');
});

test('Android live launcher opens a native viewer after rejecting insecure public HTTP',async()=>{
  const f=fixture();
  assert.equal(setupAndroidLive({document:f.doc,capacitor:f.capacitor,storage:f.storage}),true);
  assert.equal(f.elements['#androidLiveOpen'].hidden,false);
  await f.elements['#androidLiveOpen'].emit('click');
  assert.equal(f.elements['#androidLiveDialog'].open,true);
  assert.equal(f.elements['#androidLiveConnect'].disabled,false);

  f.elements['#androidLiveUrl'].value='http://example.com';
  await f.elements['#androidLiveForm'].emit('submit');
  assert.match(f.elements['#androidLiveStatus'].textContent,/HTTPS/);
  assert.equal(f.calls.length,0);

  f.elements['#androidLiveUrl'].value='https://nara.example.test/runtime';
  f.elements['#androidLiveAuth'].value='https://auth.example.test/ownernara/login';
  await f.elements['#androidLiveForm'].emit('submit');
  assert.deepEqual(f.calls,[{
    url:'https://nara.example.test/runtime',
    authOrigin:'https://auth.example.test'
  }]);
  assert.match(f.elements['#androidLiveStatus'].textContent,/Halaman runtime dibuka/);
  assert.deepEqual(JSON.parse(f.storage.getItem('humanale.android.live-endpoint.v1')),{
    url:'https://nara.example.test/runtime',
    authOrigin:'https://auth.example.test'
  });
});

test('Android launcher reports a missing native module instead of claiming the server opened',async()=>{
  const f=fixture({plugin:false});
  assert.equal(setupAndroidLive({document:f.doc,capacitor:f.capacitor,storage:f.storage}),true);
  await f.elements['#androidLiveOpen'].emit('click');
  assert.equal(f.elements['#androidLiveConnect'].disabled,true);
  assert.match(f.elements['#androidLiveStatus'].textContent,/belum memiliki modul NARA Live/);
  assert.equal(f.calls.length,0);
});

test('non-Android browser does not expose the native NARA Live launcher',()=>{
  const f=fixture();
  const browser={getPlatform:()=> 'web',Plugins:f.capacitor.Plugins};
  assert.equal(setupAndroidLive({document:f.doc,capacitor:browser,storage:f.storage}),false);
  assert.equal(f.elements['#androidLiveOpen'].hidden,true);
});

test('saved NARA and Owner origins are restored and normalized',()=>{
  const f=fixture({stored:{
    url:'https://nara.example.test/live',
    authOrigin:'https://auth.example.test'
  }});
  assert.equal(setupAndroidLive({document:f.doc,capacitor:f.capacitor,storage:f.storage}),true);
  assert.equal(f.elements['#androidLiveUrl'].value,'https://nara.example.test/live');
  assert.equal(f.elements['#androidLiveAuth'].value,'https://auth.example.test/');
});
