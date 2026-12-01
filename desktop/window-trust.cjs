'use strict';

function isTrustedWindowEvent(event,{senders=[],origin=''}={}){
  try{
    const sender=event?.sender;
    if(!sender||typeof sender.isDestroyed!=='function'||sender.isDestroyed())return false;
    if(!Array.isArray(senders)||!senders.includes(sender))return false;
    const frameUrl=event?.senderFrame?.url;
    if(typeof frameUrl!=='string'||typeof origin!=='string'||!origin)return false;
    return frameUrl.startsWith(origin+'/');
  }catch{
    return false;
  }
}

module.exports={isTrustedWindowEvent};
