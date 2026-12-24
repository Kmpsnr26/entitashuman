const {app}=require('electron');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');

// An independent profile keeps the installed application's data unchanged.
app.setPath('userData',mkdtempSync(path.join(tmpdir(),'humanale-ui-smoke-')));
let finished=false;
const started=process.hrtime.bigint();
const timeout=setTimeout(()=>finish(false,'Waktu tunggu antarmuka habis.'),60000);
function finish(ok,detail){
 if(finished)return;
 finished=true;clearTimeout(timeout);
 console.log('[HUMANALE UI SMOKE] '+JSON.stringify({ok,detail}));
 if(!ok){app.exit(1);return;}
 app.quit();
}
app.on('browser-window-created',(_event,window)=>{
 window.on('show',()=>window.hide());
 window.webContents.once('did-finish-load',async()=>{
  try{
   const state=await window.webContents.executeJavaScript(`(async()=>{
    const dialog=document.querySelector('#chatDialog');
    const manager=document.querySelector('.model-agent-manager');
    const mode=document.querySelector('#naraConversationMode');
    let dialogOpened=false,managerOpened=false,modeChanged=false;
    if(dialog){dialog.showModal();dialogOpened=dialog.open;}
    if(manager){manager.open=true;managerOpened=manager.open;}
    if(mode){const previous=mode.value;mode.value='work';mode.dispatchEvent(new Event('change',{bubbles:true}));modeChanged=mode.value==='work';mode.value=previous;mode.dispatchEvent(new Event('change',{bubbles:true}));}
    if(manager)manager.open=false;
    if(dialog?.open)dialog.close();
    return {protocol:location.protocol,chatForm:!!document.querySelector('#chatForm'),
     workspace:!!window.HumanALEWorkspace,nara:!!window.HumanALENaraDesktop,
     manager:!!manager,dialogOpened,managerOpened,modeChanged};
   })()`);
   const startupMs=Number(process.hrtime.bigint()-started)/1e6;
   app.getAppMetrics();
   await new Promise(resolve=>setTimeout(resolve,1000));
   const metrics=app.getAppMetrics();
   const performance={startupMs:Math.round(startupMs),sampleMs:1000,
    workingSetKiB:metrics.reduce((sum,item)=>sum+(item.memory?.workingSetSize||0),0),
    cpuPercent:Math.round(metrics.reduce((sum,item)=>sum+(item.cpu?.percentCPUUsage||0),0)*100)/100};
   const ok=state.protocol==='humanale-app:'&&state.chatForm&&state.workspace&&state.nara&&state.manager&&state.dialogOpened&&state.managerOpened&&state.modeChanged;
   finish(ok,{...state,performance});
  }catch(error){finish(false,error.message);}
 });
 window.webContents.once('did-fail-load',(_event,code,description)=>finish(false,{code,description}));
});
