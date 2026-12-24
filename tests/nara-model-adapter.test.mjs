import test from 'node:test';
import assert from 'node:assert/strict';
import {createNaraModelAdapter} from '../desktop/nara-model-adapter.mjs';

const tools=[{
  name:'project_read',
  description:'Read a project file',
  parameters:{type:'object',properties:{path:{type:'string'}},required:['path']}
}];

test('adapter sends tool definitions and parses a tool request through the chosen bridge',async()=>{
  let request;
  const expected={tool_calls:[{
    id:'call-1',type:'function',
    function:{name:'project_read',arguments:'{"path":"README.md"}'}
  }]};
  const ask=createNaraModelAdapter({bridges:{openai:{ask:async input=>{
    request=input;
    return {text:JSON.stringify(expected)};
  }}}});
  const result=await ask({provider:'openai-api',tools,messages:[
    {role:'system',content:'Internal instruction'},
    {role:'user',content:'Baca README.md'}
  ]});
  assert.deepEqual(result,expected);
  assert.ok(request.message.includes(JSON.stringify([{name:'project_read',parameters:tools[0].parameters}])));
  assert.deepEqual(request.history,[{role:'user',content:'Baca README.md'}]);
});

test('adapter returns a final answer and accepts fenced JSON',async()=>{
  const ask=createNaraModelAdapter({bridges:{chatgpt:{ask:async()=>({
    text:'~~~json\n{"content":"Selesai."}\n~~~'
  })}}});
  assert.deepEqual(await ask({tools,messages:[{role:'user',content:'Halo'}]}),{content:'Selesai.'});
});

test('desktop JPEG tool result becomes the bridge image attachment',async()=>{
  let request;
  const ask=createNaraModelAdapter({bridges:{chatgpt:{ask:async input=>{
    request=input;
    return {text:'{"content":"Gambar diterima."}'};
  }}}});
  const result=await ask({tools,messages:[
    {role:'user',content:'Lihat desktop'},
    {role:'tool',name:'desktop_screenshot',content:{mimeType:'image/jpeg',data:'aW1hZ2U='}}
  ]});
  assert.equal(request.image,'data:image/jpeg;base64,aW1hZ2U=');
  assert.ok(request.history.some(m=>m.content.includes('desktop_screenshot')));
  assert.deepEqual(result,{content:'Gambar diterima.'});
});

test('invalid output and unavailable providers produce explicit errors',async()=>{
  const ask=createNaraModelAdapter({bridges:{chatgpt:{ask:async()=>({text:'Tidak ada JSON'})}}});
  await assert.rejects(ask({tools,messages:[]}),/format tindakan NARA/);
  await assert.rejects(ask({tools,messages:[],provider:'missing'}),/provider percakapan/);
  const invalid=createNaraModelAdapter({bridges:{chatgpt:{ask:async()=>({text:'{"other":1}'})}}});
  await assert.rejects(invalid({tools,messages:[]}),/Format respons NARA/);
});
