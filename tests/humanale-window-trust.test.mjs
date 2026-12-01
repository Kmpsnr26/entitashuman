import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {isTrustedWindowEvent}=require('../desktop/window-trust.cjs');

const origin='http://127.0.0.1:43127';
const makeSender=(destroyed=false)=>({isDestroyed:()=>destroyed});
const makeEvent=(sender,url=`${origin}/?panel=1`)=>({sender,senderFrame:{url}});

test('desktop IPC trusts only live main or panel WebContents on the local application origin',()=>{
 const main=makeSender(),panel=makeSender(),other=makeSender();
 const senders=[main,panel];
 assert.equal(isTrustedWindowEvent(makeEvent(main),{senders,origin}),true);
 assert.equal(isTrustedWindowEvent(makeEvent(panel),{senders,origin}),true);
 assert.equal(isTrustedWindowEvent(makeEvent(other),{senders,origin}),false);
 assert.equal(isTrustedWindowEvent(makeEvent(main,'https://attacker.invalid/'),{senders,origin}),false);
 assert.equal(isTrustedWindowEvent(makeEvent(main,'http://127.0.0.1:431270/'),{senders,origin}),false);
});

test('desktop IPC fails closed when a sender is destroyed or its Electron wrapper throws',()=>{
 const destroyed=makeSender(true);
 const throws={isDestroyed(){throw new Error('Object has been destroyed');}};
 const senders=[destroyed,throws];
 assert.equal(isTrustedWindowEvent(makeEvent(destroyed),{senders,origin}),false);
 assert.equal(isTrustedWindowEvent(makeEvent(throws),{senders,origin}),false);
});

test('desktop IPC fails closed for incomplete or malformed Electron event objects',()=>{
 const live=makeSender();
 assert.equal(isTrustedWindowEvent(null,{senders:[live],origin}),false);
 assert.equal(isTrustedWindowEvent({sender:live},{senders:[live],origin}),false);
 assert.equal(isTrustedWindowEvent(makeEvent(live),{senders:[live],origin:''}),false);
 const badFrame={sender:live,get senderFrame(){throw new Error('frame unavailable');}};
 assert.equal(isTrustedWindowEvent(badFrame,{senders:[live],origin}),false);
});
