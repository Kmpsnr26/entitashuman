import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopStatus,getDesktopTools,validateDesktopAction} from '../desktop/windows-desktop-actions.mjs';

test('desktop tools declare approval for screen and interaction',()=>{
  const tools=getDesktopTools();
  assert.deepEqual(tools.map(t=>t.name),[
    'desktop_info','desktop_windows','desktop_screenshot','desktop_focus',
    'desktop_click','desktop_type','desktop_key'
  ]);
  assert.equal(tools.find(t=>t.name==='desktop_info').approval,false);
  assert.ok(tools.filter(t=>t.name!=='desktop_info').every(t=>t.approval===true));
  assert.ok(tools.every(t=>t.parameters.type==='object'&&typeof t.run==='function'));
});

test('desktop availability is platform dependent',()=>{
  assert.equal(desktopStatus('win32').available,true);
  assert.equal(desktopStatus('linux').available,false);
  assert.equal(desktopStatus('darwin').available,false);
});

test('click arguments have explicit defaults and reject invalid input',()=>{
  assert.deepEqual(validateDesktopAction('desktop_click',{x:-100,y:50}),{
    x:-100,y:50,button:'left',count:1
  });
  assert.throws(()=>validateDesktopAction('desktop_click',{x:1.5,y:2}));
  assert.throws(()=>validateDesktopAction('desktop_click',{x:1,y:2,button:'other'}));
  assert.throws(()=>validateDesktopAction('desktop_click',{x:1,y:2,count:3}));
});

test('typing does not accept control characters',()=>{
  assert.deepEqual(validateDesktopAction('desktop_type',{text:'Halo dunia'}),{text:'Halo dunia'});
  assert.throws(()=>validateDesktopAction('desktop_type',{text:'baris\nberikut'}));
  assert.throws(()=>validateDesktopAction('desktop_type',{text:'x'.repeat(2001)}));
  assert.throws(()=>validateDesktopAction('desktop_type',{text:''}));
});

test('keyboard and focus require known values',()=>{
  assert.deepEqual(validateDesktopAction('desktop_key',{key:'enter',modifiers:['ctrl']}),{
    key:'ENTER',modifiers:['CTRL']
  });
  assert.throws(()=>validateDesktopAction('desktop_key',{key:'UNKNOWN'}));
  assert.throws(()=>validateDesktopAction('desktop_key',{key:'A',modifiers:['CTRL','ctrl']}));
  assert.throws(()=>validateDesktopAction('desktop_focus',{processId:0,title:'Window'}));
  assert.throws(()=>validateDesktopAction('desktop_focus',{processId:123,title:''}));
  assert.deepEqual(validateDesktopAction('desktop_focus',{processId:123,title:'Editor'}),{
    processId:123,title:'Editor'
  });
});

test('unknown actions and extra arguments are rejected',()=>{
  assert.throws(()=>validateDesktopAction('unknown',{}));
  assert.throws(()=>validateDesktopAction('desktop_info',{other:true}));
  assert.throws(()=>validateDesktopAction('desktop_screenshot',[]));
});
