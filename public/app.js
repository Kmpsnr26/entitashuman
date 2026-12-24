import {HumanALEAvatar} from './humanale-avatar.js';
import {createAvatarStudioController} from './avatar-studio.js';
import {createHumanALEVisualStudio} from './humanale-visual-studio.js';
import {DudidamPopup} from './dudidam-popup.js';
import {parseCommand} from './commands.js';
import {AudioReactor} from './audio-reactor.js';
import {containsAleWakeWord,HOLD_TO_SUMMON_MS} from './wake-utils.js';
import {isExplicitProjectWorkRequest} from './work-intent.js';
import {createNaraConversationUI} from './nara-conversation-ui.js';
import {createModelAgentManager} from './model-agent-manager.js';
import {WORK_AGENT_IDS,workReadinessError,selectWorkAgent,createAgentTaskPayload,hasAppliedWorkChanges} from './agent-task.js';
import {emotionFromText,emotions} from './avatar-emotion.js';
import {createRobotVoicePlayer,HUMANALE_VOICE} from './robot-voice.js';
const $=s=>document.querySelector(s),desktop=window.dudidamDesktop,params=new URLSearchParams(location.search),popup=params.get('popup')==='1',panelOnly=Boolean(desktop&&params.has('panel')),avatar=new HumanALEAvatar($('#avatar'),{popup,panelOnly});
const naraConversation=createNaraConversationUI({bridge:window.HumanALENaraDesktop});
const modelAgentManager=createModelAgentManager({bridge:window.HumanALEWorkspace,inventoryBridge:window.HumanALENaraDesktop,onSelectionChange:()=>{if(desktop){if($('#conversationEngine')?.value==='core')checkConversationEngine();else checkAI();}}});
document.body.classList.toggle('detached-panel',panelOnly);
const panelChannel=desktop?new BroadcastChannel('dudidam-avatar-panel'):null;
const androidVoice=window.Capacitor?.getPlatform?.()==='android'?(window.Capacitor.Plugins?.HumanALEVoice||null):null;
const isAndroidApp=window.Capacitor?.getPlatform?.()==='android';
const androidOpenCode=isAndroidApp?(window.Capacitor.Plugins?.HumanALEOpenCode||null):null;
const androidSecureStore=isAndroidApp?(window.Capacitor.Plugins?.HumanALESecureStore||null):null;
let androidOpenCodeSessionId=localStorage.getItem('humanale-opencode-session')||'';
const robotVoicePlayer=createRobotVoicePlayer();
let androidVoiceStop=Promise.resolve();
let desktopVoiceStop=Promise.resolve();
let remoteSpeechBusy=false;
const avatarStudio=createAvatarStudioController({
 avatar,
 root:document,
 storage:localStorage,
 channel:panelChannel,
 isPanel:panelOnly,
 onOpen:()=>showDialog('#avatarStudio'),
 onToast:text=>toast(text)
});
const naraDispatch=(event,payload={})=>{if(!desktop?.naraDispatch||panelOnly)return Promise.resolve(null);return desktop.naraDispatch(event,payload).catch(()=>null);};
const desktopMemoryRuntime=Object.freeze({
 dispatch:(event,payload={})=>{naraDispatch(event,payload);return{event,payload};},
 bus:Object.freeze({onAny:()=>()=>{}})
});
const desktopMemory=desktop&&window.HumanALEMemory?.create
 ?window.HumanALEMemory.create({runtime:desktopMemoryRuntime,storage:localStorage,maxEntries:80})
 :null;
const desktopContextBridge=desktop&&desktopMemory&&window.HumanALEContextBridge?.create
 ?window.HumanALEContextBridge.create({runtime:desktopMemoryRuntime,memory:desktopMemory,storage:localStorage,maxEntries:6,maxChars:1600})
 :null;
const MEMORY_SOURCE_KEY='humanale.nara.context-source.v1';
let ownerState=Object.freeze({configured:false,unlocked:!desktop,username:null,sessionExpiresAt:0});
let ownerRetryTimer=null,ownerSubmitting=false;
let cloudMemoryState=Object.freeze({configured:false,authenticated:false,available:false});
let cloudMemoryChecked=false;
window.humanALEDesktopMemory=desktopMemory;
window.humanALEDesktopContextBridge=desktopContextBridge;

function applyOwnerState(next={}){
 ownerState=Object.freeze({
  configured:Boolean(next.configured),
  unlocked:desktop?Boolean(next.unlocked):true,
  username:String(next.username||''),
  sessionExpiresAt:Number(next.sessionExpiresAt)||0,
  error:String(next.error||''),
  errorCode:String(next.errorCode||''),
  retryAfterMs:Math.max(0,Math.min(900001,Number(next.retryAfterMs)||0))
 });
 const gate=$('#ownerGate'),title=$('#ownerGateTitle'),hint=$('#ownerGateHint');
 const username=$('#ownerUsername'),password=$('#ownerPassword');
 const confirmRow=$('#ownerConfirmRow'),confirm=$('#ownerConfirmPassword');
 const submit=$('#ownerSubmit'),status=$('#ownerGateStatus');
 const security=$('#ownerSecurity'),identity=$('#ownerSecurityIdentity');
 const networkButton=$('#naraNetworkOpen');
 if(networkButton)networkButton.hidden=!desktop||!ownerState.unlocked;
 if(!desktop){
  if(gate)gate.hidden=true;
  if(security)security.hidden=true;
  document.body.classList.remove('creator-locked');
  return ownerState;
 }
 const locked=!ownerState.unlocked;
 document.body.classList.toggle('creator-locked',locked);
 if(gate)gate.hidden=!locked;
 if(security)security.hidden=locked;
 if(identity)identity.textContent=ownerState.username||'Creator';
 if(username){
  username.value=ownerState.username||username.value||'creator';
  username.readOnly=ownerState.configured;
 }
 if(confirmRow)confirmRow.hidden=ownerState.configured;
 if(confirm)confirm.required=!ownerState.configured;
 if(title)title.textContent=ownerState.configured?'Creator Login':'Provision Creator';
 if(hint)hint.textContent=ownerState.configured
  ?'Unlock sesi HumanALE dengan identitas Creator perangkat ini.'
  :'Buat identitas Creator pertama. Password disimpan sebagai verifier scrypt di main process, bukan di browser.';
 if(submit)submit.textContent=ownerState.configured?'UNLOCK NARA':'PROVISION & UNLOCK';
 clearInterval(ownerRetryTimer);ownerRetryTimer=null;
 if(submit)submit.disabled=ownerSubmitting||ownerState.errorCode==='owner_store_unavailable'||ownerState.retryAfterMs>0;
 if(status)status.textContent=ownerState.error||'';
 if(ownerState.retryAfterMs>0){
  const until=Date.now()+ownerState.retryAfterMs;
  const update=()=>{
   const seconds=Math.ceil(Math.max(0,until-Date.now())/1000);
   if(status)status.textContent=seconds?'Terlalu banyak percobaan. Coba lagi dalam '+seconds+' detik.':'Silakan masukkan kembali Access Key Owner PC ini.';
   if(!seconds){clearInterval(ownerRetryTimer);ownerRetryTimer=null;if(submit)submit.disabled=ownerSubmitting;}
  };
  update();ownerRetryTimer=setInterval(update,250);
 }
 if(password&&ownerState.unlocked)password.value='';
 if(confirm&&ownerState.unlocked)confirm.value='';
 if(ownerState.unlocked&&$('#conversationEngine')?.value==='core')checkConversationEngine();
 return ownerState;
}

async function refreshOwnerState(){
 if(!desktop?.ownerStatus)return applyOwnerState({configured:false,unlocked:true});
 try{
  const result=await desktop.ownerStatus();
  applyOwnerState(result||{});
  return ownerState;
 }catch(error){
  applyOwnerState({configured:true,unlocked:false,error:'Creator status gagal dibaca.'});
  return ownerState;
 }
}

async function resyncUnifiedRuntime(){
 if(!desktop?.runtimeSnapshot||!ownerState.unlocked)return;
 try{
  const result=await desktop.runtimeSnapshot();
  if(result?.runtime)syncHumanALERuntime(result.runtime);
 }catch{}
}

$('#ownerReveal')?.addEventListener('click',()=>{
 const input=$('#ownerPassword'),button=$('#ownerReveal');if(!input||!button)return;
 const reveal=input.type==='password';input.type=reveal?'text':'password';
 button.setAttribute('aria-pressed',String(reveal));button.textContent=reveal?'Sembunyikan Access Key':'Tampilkan Access Key';
});
for(const eventName of ['keydown','keyup'])$('#ownerPassword')?.addEventListener(eventName,event=>{
 const hint=$('#ownerCapsLock');if(hint)hint.hidden=!event.getModifierState?.('CapsLock');
});

$('#ownerGateForm')?.addEventListener('submit',async event=>{
 event.preventDefault();
 if(!desktop||ownerSubmitting||$('#ownerSubmit')?.disabled)return;
 ownerSubmitting=true;if($('#ownerSubmit'))$('#ownerSubmit').disabled=true;
 const status=$('#ownerGateStatus'),username=$('#ownerUsername'),password=$('#ownerPassword'),confirm=$('#ownerConfirmPassword');
 if(status)status.textContent='Memverifikasi Creator…';
 const secret=String(password?.value||'');
 const confirmation=String(confirm?.value||'');
 try{
  const result=ownerState.configured
   ?await desktop.ownerLogin({username:String(username?.value||''),password:secret})
   :await desktop.ownerProvision({
      username:String(username?.value||'creator'),
      password:secret,
      confirmPassword:confirmation
    });
  if(password)password.value='';
  if(confirm)confirm.value='';
  ownerSubmitting=false;applyOwnerState(result||{});
  if(result?.ok){
   await refreshOwnerState();
   await resyncUnifiedRuntime();
   refreshIndonesianVoices();
  }else if(status&&!ownerState.retryAfterMs){
   status.textContent=result?.error||'Creator authentication gagal.';
  }
 }catch{
  if(password)password.value='';
  if(confirm)confirm.value='';
  if(status)status.textContent='Creator authentication gagal.';
 }finally{
  ownerSubmitting=false;
  if($('#ownerSubmit')&&!ownerRetryTimer&&ownerState.errorCode!=='owner_store_unavailable')$('#ownerSubmit').disabled=false;
  if(password)password.type='password';
  if($('#ownerReveal')){$('#ownerReveal').setAttribute('aria-pressed','false');$('#ownerReveal').textContent='Tampilkan Access Key';}
 }
});

$('#ownerLogout')?.addEventListener('click',async()=>{
 if(!desktop?.ownerLogout)return;
 await desktop.ownerLogout().catch(()=>null);
 await refreshOwnerState();
});

$('#naraNetworkOpen')?.addEventListener('click',async()=>{
 const button=$('#naraNetworkOpen');
 if(!desktop?.openNaraNetwork||!ownerState.unlocked)return;
 if(button)button.disabled=true;
 try{
  const result=await desktop.openNaraNetwork();
  if(!result?.ok)toast(result?.error||'NARA Core Network Studio gagal dibuka.');
 }catch{
  toast('NARA Core Network Studio gagal dibuka.');
 }finally{
  if(button)button.disabled=false;
 }
});

$('#ownerChangeLogin')?.addEventListener('click',async()=>{
 if(!desktop?.ownerChangeLogin)return;
 const current=$('#ownerCurrentPassword'),nextUser=$('#ownerNewUsername'),nextPass=$('#ownerNewPassword'),status=$('#ownerSecurityStatus');
 if(status)status.textContent='Memverifikasi perubahan…';
 const payload={
  currentPassword:String(current?.value||''),
  newUsername:String(nextUser?.value||ownerState.username||''),
  newPassword:String(nextPass?.value||'')
 };
 try{
  const result=await desktop.ownerChangeLogin(payload);
  if(current)current.value='';
  if(nextPass)nextPass.value='';
  if(result?.ok){
   if(status)status.textContent='Login Creator diperbarui. Silakan unlock kembali.';
   await refreshOwnerState();
  }else if(status)status.textContent=result?.error||'Perubahan login Creator gagal.';
 }catch{
  if(current)current.value='';
  if(nextPass)nextPass.value='';
  if(status)status.textContent='Perubahan login Creator gagal.';
 }
});

desktop?.onOwnerState?.(state=>{
 applyOwnerState(state||{});
 if(ownerState.unlocked){resyncUnifiedRuntime();refreshIndonesianVoices();refreshWorkspaceViews();}
});
async function refreshWorkspaceViews(){
 try{await modelAgentManager?.refresh?.();}catch{}
 if($('#conversationEngine')?.value==='core')checkConversationEngine();else checkAI();
}
refreshOwnerState().then(()=>{if(ownerState.unlocked&&desktop)refreshWorkspaceViews();});

function selectedMemorySource(){
 const stored=localStorage.getItem(MEMORY_SOURCE_KEY);
 return stored==='cloud'?'cloud':'local';
}
function setMemorySource(value){
 const source=value==='cloud'?'cloud':'local';
 localStorage.setItem(MEMORY_SOURCE_KEY,source);
 const select=$('#memoryContextSource');
 if(select&&select.value!==source)select.value=source;
 return source;
}
async function refreshCloudMemoryStatus(){
 if(!desktop?.cloudStatus){
  cloudMemoryState=Object.freeze({configured:false,authenticated:false,available:false});
  updateDesktopMemoryContextUi();
  return cloudMemoryState;
 }
 try{
  const result=await desktop.cloudStatus();
  cloudMemoryChecked=true;
  cloudMemoryState=Object.freeze({
   configured:Boolean(result?.configured),
   authenticated:Boolean(result?.authenticated),
   available:Boolean(result?.available),
   loginRequired:Boolean(result?.loginRequired),
   displayName:String(result?.displayName||''),
   error:String(result?.error||'')
  });
 }catch{
  cloudMemoryChecked=true;
  cloudMemoryState=Object.freeze({configured:true,authenticated:false,available:false,error:'NARA_CLOUD_UNREACHABLE'});
 }
 updateDesktopMemoryContextUi();
 return cloudMemoryState;
}
function updateDesktopMemoryContextUi(){
 const row=$('#memoryContextRow'),select=$('#memoryContextMode'),status=$('#memoryContextStatus');
 const sourceRow=$('#memorySourceRow'),sourceSelect=$('#memoryContextSource');
 const cloudActions=$('#cloudMemoryActions'),cloudStatus=$('#cloudMemoryStatus'),cloudLogin=$('#cloudMemoryLogin');
 if(!desktop||!desktopContextBridge||!desktopMemory){
  if(row)row.hidden=true;if(status)status.hidden=true;if(sourceRow)sourceRow.hidden=true;
  if(cloudActions)cloudActions.hidden=true;if(cloudStatus)cloudStatus.hidden=true;
  return;
 }
 row.hidden=false;status.hidden=false;sourceRow.hidden=false;
 const snapshot=desktopContextBridge.snapshot(),memoryState=desktopMemory.snapshot();
 if(select&&select.value!==snapshot.mode)select.value=snapshot.mode;
 let source=selectedMemorySource();
 const cloudOption=sourceSelect?.querySelector('option[value="cloud"]');
 if(cloudOption)cloudOption.disabled=cloudMemoryChecked&&!cloudMemoryState.configured;
 if(source==='cloud'&&cloudMemoryChecked&&!cloudMemoryState.configured)source=setMemorySource('local');
 if(sourceSelect&&sourceSelect.value!==source)sourceSelect.value=source;
 const modeLabel=snapshot.mode==='off'?'OFF':snapshot.mode==='auto-safe'?'AUTO-SAFE':'TANYA DULU';
 const sourceLabel=source==='cloud'?'NARA CLOUD':'LOKAL';
 status.textContent='Memory context · '+modeLabel+' · sumber '+sourceLabel+' · '+memoryState.count+' memori lokal tersedia.';
 if(cloudActions)cloudActions.hidden=!cloudMemoryChecked||!cloudMemoryState.configured;
 if(cloudStatus)cloudStatus.hidden=!cloudMemoryChecked||!cloudMemoryState.configured;
 if(cloudLogin)cloudLogin.hidden=!cloudMemoryState.configured||cloudMemoryState.authenticated;
 if(cloudStatus&&!cloudStatus.hidden){
  cloudStatus.textContent=cloudMemoryState.available
   ?'NARA Cloud terhubung'+(cloudMemoryState.displayName?' · '+cloudMemoryState.displayName:'')+'.'
   :cloudMemoryState.loginRequired
    ?'NARA Cloud perlu login Owner.'
    :cloudMemoryState.error
     ?'NARA Cloud belum tersedia · '+cloudMemoryState.error
     :'NARA Cloud belum terhubung.';
 }
}
async function prepareDesktopMemoryContext(task,target='reasoner'){
 if(!desktopContextBridge||!desktopMemory)return null;
 desktopMemory.load?.();
 const storedMode=localStorage.getItem(window.HumanALEContextBridge?.key||'humanale.nara.context-mode.v1');
 if(storedMode&&storedMode!==desktopContextBridge.snapshot().mode)desktopContextBridge.setMode(storedMode);
 const preview=desktopContextBridge.prepare(String(task||''),{target});
 if(!preview||preview.blocked||!preview.count){updateDesktopMemoryContextUi();return null;}
 if(preview.requiresApproval){
  const excerpt=preview.text.length>900?preview.text.slice(0,899)+'…':preview.text;
  const approved=window.confirm(
   'NARA menemukan '+preview.count+' memori lokal relevan ('+preview.chars+' karakter).\n\n'+
   excerpt+'\n\nGunakan context lokal ini untuk '+target+'?'
  );
  if(!approved){desktopContextBridge.reject(preview.id);updateDesktopMemoryContextUi();toast('Memory context lokal tidak digunakan.');return null;}
  desktopContextBridge.approve(preview.id);
 }
 const packet=desktopContextBridge.transport(preview.id);
 updateDesktopMemoryContextUi();
 return packet;
}
async function prepareCloudMemoryContext(target='reasoner'){
 if(!desktop?.cloudContext)return null;
 const mode=desktopContextBridge?.snapshot()?.mode||'off';
 if(mode==='off')return null;
 if(!cloudMemoryState.available)await refreshCloudMemoryStatus();
 if(!cloudMemoryState.available){
  toast(cloudMemoryState.loginRequired?'Login NARA Cloud diperlukan.':'NARA Cloud belum tersedia.');
  return null;
 }
 const first=await desktop.cloudContext({target,mode,approved:false});
 if(first?.error){toast('NARA Cloud: '+first.error);await refreshCloudMemoryStatus();return null;}
 if(first?.context)return first.context;
 const preview=first?.preview;
 if(!preview)return null;
 const excerpt=preview.text.length>900?preview.text.slice(0,899)+'…':preview.text;
 const approved=window.confirm(
  'NARA Cloud menemukan '+preview.count+' memori ('+preview.chars+' karakter).\n\n'+
  excerpt+'\n\nGunakan context cloud ini untuk '+target+'?'
 );
 if(!approved){toast('Memory context cloud tidak digunakan.');return null;}
 const confirmed=await desktop.cloudContext({target,mode,approved:true,entryIds:preview.entryIds});
 if(confirmed?.error){toast('NARA Cloud: '+confirmed.error);return null;}
 return confirmed?.context||null;
}
async function prepareEffectiveMemoryContext(task,target='reasoner'){
 if(!desktopContextBridge||!desktopMemory)return null;
 desktopMemory.load?.();
 const storedMode=localStorage.getItem(window.HumanALEContextBridge?.key||'humanale.nara.context-mode.v1');
 if(storedMode&&storedMode!==desktopContextBridge.snapshot().mode)desktopContextBridge.setMode(storedMode);
 if(desktopContextBridge.snapshot().mode==='off')return null;
 if(selectedMemorySource()==='cloud')return prepareCloudMemoryContext(target);
 return prepareDesktopMemoryContext(task,target);
}
if(!document.documentElement.classList.contains('stage-surface'))document.querySelector('#chatDialog')?.removeAttribute('open');
const assistantPopup=new DudidamPopup($('#assistantPopup'),{
 onAction:async action=>{
  if(action==='terminal'){
   if(window.dudidamTerminalUI?.open){window.dudidamTerminalUI.open();return;}
   if(desktop?.openTerminal){
    const result=await desktop.openTerminal();
    if(result?.error)toast(result.error);else toast('Terminal Dudidam dibuka'+(result?.cwd?' · '+result.cwd:'')+'.');
   }else showDialog('#agentDialog');
   return;
  }
  if(action==='voice'){await toggleMic();return;}
  if(action==='settings'){showDialog('#controls');return;}
 }
});
function resolveAppTheme(requested='auto'){
 if(document.documentElement.classList.contains('stage-surface'))return 'dark';
 if(requested==='dark'||requested==='light')return requested;
 const configured=document.documentElement.dataset.theme||document.body.dataset.theme||'';
 if(configured==='dark'||configured==='light')return configured;
 if(document.documentElement.classList.contains('light')||document.body.classList.contains('light'))return 'light';
 if(document.documentElement.classList.contains('dark')||document.body.classList.contains('dark'))return 'dark';
 return matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';
}
function applyVisualTheme(requested='auto'){
 const resolved=resolveAppTheme(requested);
 document.body.dataset.dudidamTheme=resolved;
 avatar.setTheme?.(requested==='auto'?resolved:requested);
 assistantPopup.setTheme(resolved);
 return resolved;
}
const systemThemeQuery=matchMedia('(prefers-color-scheme: light)');
const syncSystemTheme=()=>applyVisualTheme('auto');
systemThemeQuery.addEventListener?.('change',syncSystemTheme);
const themeObserver=new MutationObserver(syncSystemTheme);
themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme']});
themeObserver.observe(document.body,{attributes:true,attributeFilter:['class','data-theme']});
applyVisualTheme('auto');
if(panelOnly)assistantPopup.hide();else assistantPopup.show();
if(panelOnly)avatar.setPaused?.(true);
const apiProviders=['copilot','openai','grok','gemini','claude','deepseek','askcodi','opencode','nvidia'];
const SUMMON_DURATION_MS=4200;
const DISMISS_DURATION_MS=3000;
const DEFAULT_AVATAR_SIZE=420;
let panelZoomFactor=1,latestNaraBrainState=null,latestNaraSkillSnapshot=null,latestHumanALERuntime=null,selectedBrainRegion='NARA_CORE',humanaleVisualFrame={fps:0,points:0},lastVisualStudioBroadcast=0,humanaleVisualEvents=[],lastHumanaleVisualEventId=null;
let aiReady=false,savedProvider=desktop?localStorage.getItem('dudidam-provider'):'',aiProvider=apiProviders.includes(savedProvider)?savedProvider:'chatgpt',busy=false,voice=true,selectedVoiceURI='',listening=false,recognition,cameraStream,cameraPending=false,history=[],toastTimer,bubbleTimer,speechTimer,drag,offset={x:0,y:0},ttsActive=false,ttsEnergy=0,audioEnergy=0,audioMode='',musicUrl='',wakeRecognition,wakeListening=false,wakeEnabled=desktop?localStorage.getItem('dudidam-wake-enabled')==='true':false,wakeRestartTimer,wakeHealthVerified=false,wakeRetryBlocked=false,wakeNetworkFailures=0,summoning=false,dismissing=false,transitionSerial=0,hold5Timer,hold5Fired=false;
let wakeStartGeneration=0;
let micProbeGeneration=0,micChecking=false;
let remoteSpeechEnergy=0;
let localRecorder,localStream,localChunks=[],localTimer,localCaptureGeneration=0;
let onlineSpeech,onlineSpeechUrl,speechGeneration=0,localTtsConfigured=false,localTtsRejected=false;
let activeSpeechSource='',naraVoiceQueue=[],naraVoiceActive=false,naraVoiceDrainTimer,lastNaraSpeechSent=0;
let naraVisualTestActive=false,visualTestRequestSequence=0;
const pendingVisualTests=new Map();
const voiceStyle=HUMANALE_VOICE.style;
localStorage.setItem('dudidam-voice-style',voiceStyle);
localStorage.removeItem('dudidam-voice-uri');
let emotionChoice=desktop?localStorage.getItem('dudidam-emotion')||'auto':'auto',lastBandsSent=0;
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let naraAudioBands={low:0,mid:0,high:0},lastNaraAudioSent=0,lastNaraHearingActive=null;
function humanaleVisualStudioSnapshot(){
 const snapshot=latestNaraBrainState||{};
 const policy=snapshot.humanale||avatar.naraPolicy||{};
 const hearing=snapshot.sensory?.hearing||{},vision=snapshot.sensory?.vision||{},speech=snapshot.sensory?.speech||{};
 const regions=Object.values(snapshot.regions||{});
 const errorRegions=regions.filter(region=>['error','bug'].includes(region?.status)).map(region=>region.id);
 const connectionIds=['GITHUB','COPILOT','DRIVE','OWNER_EMAIL','WEB','TEAM','ONLINE','TERMINAL','MEMORY'];
 const skillSnapshot=latestNaraSkillSnapshot||{};
 return {
  timestamp:Date.now(),
  runtime:{state:policy.state||avatar.state||'idle',rendererMode:policy.rendererMode||avatar.renderPolicy||'eco',activity:Number(policy.activity)||0,controlledBy:policy.controlledBy||'NARA_CORE',reason:policy.reason||'nara.idle'},
  nara:{lifecycle:snapshot.lifecycle||'idle',selectedRegion:snapshot.selectedRegion||selectedBrainRegion,currentTask:snapshot.currentTask?.label||'',lastEvent:snapshot.lastEvent?.event||''},
  sensors:{hearing:Boolean(hearing.active),hearingEnergy:Number(hearing.energy)||0,vision:Boolean(vision.active),visionActivity:Number(vision.activity)||0,speech:Boolean(speech.active),speechEnergy:Number(speech.energy)||0},
  performance:{fps:Number(humanaleVisualFrame.fps)||Math.round(Number(avatar.fps)||0),points:Number(humanaleVisualFrame.points)||avatar.facePoints?.length||0,material:avatar.mode||'mixed',zoom:Number(avatar.zoomTarget||avatar.zoom)||1,renderTarget:policy.rendererMode||avatar.renderPolicy||'eco'},
  health:{status:errorRegions.length?'attention':'ready',errorCount:errorRegions.length,errorRegions},
  scene:{material:avatar.mode||'mixed',accent:$('#color')?.value||'cyan',environment:$('#environment')?.value||'auto',track:avatar.track!==false,animate:avatar.animate!==false,brainZoom:Number(avatar.zoomTarget||avatar.zoom)||1},
  regions:regions.map(region=>({id:region.id,status:region.status,activity:region.activity,message:region.message||region.lastEvent||''})),
  connections:connectionIds.filter(id=>snapshot.regions?.[id]).map(id=>({id,status:snapshot.regions[id].status})),
  timeline:humanaleVisualEvents,
  skills:Object.values(skillSnapshot.skills||{}),
  skillCounts:skillSnapshot.counts||{}
 };
}
const humanaleVisualStudio=createHumanALEVisualStudio({
 root:document,
 storage:localStorage,
 channel:panelChannel,
 isPanel:panelOnly,
 getSnapshot:humanaleVisualStudioSnapshot,
 onOpen:()=>{showDialog('#humanaleVisualStudio');if(!panelOnly)refreshNaraSkillSnapshot(false);},
 onOpenAvatarStudio:()=>showDialog('#avatarStudio'),
 onSceneChange:(name,value)=>applyHumanALEVisualScene(name,value),
 onRegionSelect:region=>selectHumanALEVisualRegion(region),
 onTestScenario:scenario=>runHumanALEVisualTest(scenario),
 onRefresh:force=>refreshNaraSkillSnapshot(force),
 onToast:text=>toast(text)
});
avatar.onFrame=frame=>{
 humanaleVisualFrame={fps:Number(frame?.fps)||0,points:Number(frame?.points)||0};
 if(panelOnly)return;
 const now=performance.now();
 if(now-lastVisualStudioBroadcast<400)return;
 lastVisualStudioBroadcast=now;
 humanaleVisualStudio.render(humanaleVisualStudioSnapshot());
 panelChannel?.postMessage(humanaleVisualStudio.syncPayload());
};
async function refreshNaraSkillSnapshot(force=false){
 if(panelOnly||!desktop?.naraSkillSnapshot)return latestNaraSkillSnapshot;
 const result=await desktop.naraSkillSnapshot(Boolean(force));
 if(result?.skills){
  latestNaraSkillSnapshot=result.skills;
  const payload=humanaleVisualStudio.syncPayload();
  humanaleVisualStudio.render(payload.snapshot);
  panelChannel?.postMessage(payload);
 }
 return latestNaraSkillSnapshot;
}
async function runHumanALEVisualTest(scenario){
 if(!desktop?.naraTestScenario)return {error:'Controlled Test Lab hanya tersedia pada HumanALE Desktop.',scenario,trace:[]};
 if(panelOnly){
  if(!panelChannel)return {error:'Avatar runtime tidak tersambung.',scenario,trace:[]};
  const requestId='visual-test-'+Date.now()+'-'+(++visualTestRequestSequence);
  return new Promise(resolve=>{
   const timeout=setTimeout(()=>{pendingVisualTests.delete(requestId);resolve({error:'Avatar runtime tidak menjawab controlled test.',scenario,trace:[]});},10000);
   pendingVisualTests.set(requestId,{resolve,timeout});
   panelChannel.postMessage({type:'humanale-visual-studio-test',requestId,scenario});
  });
 }
 if(naraVisualTestActive)return {error:'Test HumanALE lain masih berjalan.',scenario,trace:[]};
 if(naraSpeechBusy()&&activeSpeechSource!=='nara')return {error:'Controlled test menunggu aktivitas suara selesai.',scenario,trace:[]};
 naraVisualTestActive=true;
 clearTimeout(naraVoiceDrainTimer);
 try{
  // The avatar owns queued narration. Cancel only automatic NARA audio, including
  // synthesis that has not started playback, before the main-process idle check.
  if(activeSpeechSource==='nara'){
   stopSpeech(false);
   await naraDispatch('speech.stop');
  }
  const result=await desktop.naraTestScenario(scenario);
  if(result?.finalState)syncNaraBrainState(result.finalState);
  return result||{error:'Controlled Test Lab tidak mengembalikan hasil.',scenario,trace:[]};
 }finally{
  naraVisualTestActive=false;
  scheduleNaraVoiceDrain();
 }
}
function handleHumanALEVisualTestMessage(data){
 if(data.type==='humanale-visual-studio-test-result'&&panelOnly){
  const pending=pendingVisualTests.get(data.requestId);
  if(pending){clearTimeout(pending.timeout);pendingVisualTests.delete(data.requestId);pending.resolve(data.result);}
  return true;
 }
 if(data.type==='humanale-visual-studio-test'&&!panelOnly){
  runHumanALEVisualTest(data.scenario).then(result=>panelChannel.postMessage({type:'humanale-visual-studio-test-result',requestId:data.requestId,result})).catch(error=>panelChannel.postMessage({type:'humanale-visual-studio-test-result',requestId:data.requestId,result:{error:error?.message||'Controlled test gagal.',scenario:data.scenario,trace:[]}}));
  return true;
 }
 return false;
}
function applyHumanALEVisualScene(name,value){
 if(panelOnly){panelChannel?.postMessage({type:'humanale-visual-studio-scene',name,value});return;}
 if(name==='material')setMode(String(value||'mixed'));
 else if(name==='accent'){const next=['cyan','green','violet','gold','spectrum'].includes(value)?value:'cyan';avatar.setAccent?.(next);if($('#color'))$('#color').value=next;}
 else if(name==='environment'){const next=['auto','dark','light'].includes(value)?value:'auto';avatar.setEnvironment?.(next);if($('#environment'))$('#environment').value=next;}
 else if(name==='track'){avatar.track=Boolean(value);if($('#track'))$('#track').checked=avatar.track;}
 else if(name==='animate'){avatar.animate=Boolean(value);if($('#animate'))$('#animate').checked=avatar.animate;}
 else if(name==='brainZoom')applyBrainZoom(value,false);
 else return;
 const payload=humanaleVisualStudio.syncPayload();
 humanaleVisualStudio.render(payload.snapshot);
 panelChannel?.postMessage(payload);
}
function selectHumanALEVisualRegion(region){
 if(panelOnly){panelChannel?.postMessage({type:'humanale-visual-studio-region',region});return;}
 if(!latestNaraBrainState?.regions?.[region])return;
 naraDispatch('brain.region.select',{region}).then(result=>{if(result?.state)syncNaraBrainState(result.state);});
}
function syncHumanALERuntime(runtime){
 if(!runtime||typeof runtime!=='object')return;
 latestHumanALERuntime=runtime;
 if(runtime.core&&runtime.core!==latestNaraBrainState)syncNaraBrainState(runtime.core);
 if(panelOnly)return;
 const body=runtime.humanale?.body;
 if(!body)return;
 const bodyState=String(body.state||'idle');
 const avatarState=bodyState==='working'?'processing':bodyState==='warning'?'error':bodyState;
 if(['idle','listening','thinking','speaking','processing','error'].includes(avatarState)){
  avatar.setState?.(avatarState);
 }
 avatar.setListening?.(Boolean(body.hearing?.active)&&!Boolean(body.speech?.active));
 avatar.setEarSpectrum?.({
  low:Number(body.hearing?.low)||0,
  mid:Number(body.hearing?.mid)||0,
  high:Number(body.hearing?.high)||0
 });
 if(body.speech?.active)avatar.setSpeechEnergy?.(Math.max(.2,Number(body.speech?.energy)||.35));
}

function syncNaraHearing(){
 if(panelOnly||!desktop?.naraDispatch)return;
 const now=performance.now();if(now-lastNaraAudioSent<100)return;lastNaraAudioSent=now;
 naraDispatch('audio.energy',{energy:audioEnergy,low:naraAudioBands.low,mid:naraAudioBands.mid,high:naraAudioBands.high});
}
const audioReactor=new AudioReactor(level=>{audioEnergy=level;syncFaceAudio();syncNaraHearing();},bands=>{
 naraAudioBands={low:Number(bands.low)||0,mid:Number(bands.mid)||0,high:Number(bands.high)||0};
 avatar.setEarSpectrum(bands);syncNaraHearing();
 if(panelOnly&&(Math.max(bands.low,bands.mid,bands.high)===0||performance.now()-lastBandsSent>80)){panelChannel?.postMessage({type:'ear-spectrum',bands});lastBandsSent=performance.now();}
});
 $('#providerRow').hidden=false;$('#androidOpenCodeSettings').hidden=false;
 const providerControl=$('#provider');
 for(const option of [...providerControl.options])if(!['chatgpt','copilot'].includes(option.value))option.remove();
 if(!['chatgpt','copilot'].includes(aiProvider))aiProvider='chatgpt';
 providerControl.value=aiProvider;
if(popup){document.body.classList.add('popup-widget');$('#popup').hidden=true;}
function applyAvatarSize(value){
 const size=Math.max(180,Math.min(540,Number(value)||DEFAULT_AVATAR_SIZE));
 document.documentElement.style.setProperty('--avatar-size',size+'px');
 const slider=$('#avatarSize'),output=$('#avatarSizeValue');
 if(slider)slider.value=String(size);
 if(output)output.textContent=size+' px';
 if(desktop)localStorage.setItem('dudidam-avatar-size',String(size));
 if(!panelOnly)desktop?.avatarViewport?.({size});
 if(panelOnly)panelChannel?.postMessage({type:'avatar-size',size});
 requestAnimationFrame(()=>avatar.resize());
}
const storedAvatarSize=desktop?Number(localStorage.getItem('dudidam-avatar-size')):0;
const initialAvatarSize=!storedAvatarSize||storedAvatarSize===380?DEFAULT_AVATAR_SIZE:storedAvatarSize;
applyAvatarSize(initialAvatarSize);
function applyPanelZoom(value){
 const zoom=Math.max(75,Math.min(145,Number(value)||100));
 panelZoomFactor=zoom/100;
 document.documentElement.style.setProperty('--panel-zoom',String(panelZoomFactor));
 const slider=$('#panelZoom'),output=$('#panelZoomValue');
 if(slider)slider.value=String(zoom);
 if(output)output.textContent=zoom+'%';
 if(desktop)localStorage.setItem('dudidam-panel-zoom',String(zoom));
 if(!panelOnly)desktop?.panelViewport?.({zoom:panelZoomFactor,open:Boolean(document.querySelector('dialog[open]'))});
 requestAnimationFrame(()=>document.querySelectorAll('dialog[open]').forEach(clampDialog));
}
function applyPanelTransparency(value){
 const transparency=Math.max(0,Math.min(80,Number(value)||0));
 const alpha=Math.max(.2,1-transparency/100);
 document.documentElement.style.setProperty('--panel-alpha',alpha.toFixed(2));
 const slider=$('#panelOpacity'),output=$('#panelOpacityValue');
 if(slider)slider.value=String(transparency);
 if(output)output.textContent=transparency+'%';
 if(desktop)localStorage.setItem('dudidam-panel-transparency',String(transparency));
}
applyPanelZoom(desktop?localStorage.getItem('dudidam-panel-zoom')||100:100);
applyPanelTransparency(desktop?localStorage.getItem('dudidam-panel-transparency')||5:5);
function toast(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,6000);}
function brainZoomLabel(value=1){
 const zoom=Number(value)||1;
 return zoom.toFixed(1)+'× · '+(zoom<1.5?'wajah':zoom<2.15?'rongga kepala':zoom<2.75?'otak 3D':zoom<3.3?'NARA neural':'node / modul');
}
function updateBrainNodeInfo(regionId=selectedBrainRegion){
 const panel=$('#brainNodeInfo');if(!panel)return;
 const region=latestNaraBrainState?.regions?.[regionId];
 if(!region){panel.hidden=true;return;}
 selectedBrainRegion=regionId;
 const graphRegion=avatar.neuralCore?.regions?.find(item=>item.id===regionId);
 $('#brainNodeName').textContent=graphRegion?.label||regionId.replaceAll('_',' ');
 $('#brainNodeState').textContent=String(region.status||'idle').toUpperCase();
 $('#brainNodeMessage').textContent=String(region.message||region.lastEvent||'Region siap menerima aktivitas NARA.');
 panel.hidden=Math.max(avatar.zoom||1,avatar.zoomTarget||1)<2.2;
}
function naraHumanALEPolicy(){
 const policy=latestNaraBrainState?.humanale;
 return desktop&&policy?.controlledBy==='NARA_CORE'?policy:null;
}
function applyNaraHumanALEPolicy(policy=naraHumanALEPolicy()){
 if(!policy)return null;
 const applied=avatar.applyNaraPolicy?.(policy)||policy;
 const next=applied.state||'idle';
 const label=next==='idle'?'Ready':next==='listening'?'Listening':next==='thinking'?'Thinking':next==='speaking'?'Speaking':next==='processing'?'Processing':'Attention';
 assistantPopup.setStatus(next,label);
 return applied;
}
function syncNaraBrainState(snapshot){
 if(!snapshot||typeof snapshot!=='object')return;
 latestNaraBrainState=snapshot;selectedBrainRegion=snapshot.selectedRegion||selectedBrainRegion;
 const event=snapshot.lastEvent;
 if(event?.id&&event.id!==lastHumanaleVisualEventId){
  lastHumanaleVisualEventId=event.id;
  humanaleVisualEvents=[...humanaleVisualEvents,{event:event.event,timestamp:event.timestamp,state:snapshot.humanale?.state||'',region:snapshot.selectedRegion||''}].slice(-24);
 }
 avatar.setBrainState?.(snapshot);applyNaraHumanALEPolicy(snapshot.humanale);updateBrainNodeInfo(selectedBrainRegion);humanaleVisualStudio.render(humanaleVisualStudioSnapshot());
}
function applyBrainZoom(value,forward=true){
 const zoom=Math.max(1,Math.min(3.8,Number(value)||1));
 avatar.setZoom?.(zoom);
 const slider=$('#brainZoom'),output=$('#brainZoomValue');
 if(slider)slider.value=String(zoom);
 if(output)output.textContent=brainZoomLabel(zoom);
 if(zoom<2.2)$('#brainNodeInfo').hidden=true;else updateBrainNodeInfo(selectedBrainRegion);
 if(panelOnly&&forward)panelChannel?.postMessage({type:'setting',name:'brainZoom',value:zoom});
}
avatar.onZoom=value=>{const slider=$('#brainZoom'),output=$('#brainZoomValue');if(slider)slider.value=String(value);if(output)output.textContent=brainZoomLabel(value);if(value<2.2)$('#brainNodeInfo').hidden=true;else updateBrainNodeInfo(selectedBrainRegion);};
avatar.onBrainRegionSelect=region=>{
 selectedBrainRegion=region;updateBrainNodeInfo(region);
 naraDispatch('brain.region.select',{region}).then(result=>{if(result?.state)syncNaraBrainState(result.state);});
};
function resolveAvatarState(text=''){
 const label=String(text||'').toLowerCase();
 if(/gagal|error|ditolak|tidak tersedia/.test(label))return 'error';
 if(avatar.speaking||ttsActive||audioEnergy>.025||remoteSpeechEnergy>.025)return 'speaking';
 if(listening||wakeListening||micChecking)return 'listening';
 if(/mengerjakan|memproses|mengenali|menyiapkan|evolving|upgrade/.test(label))return 'processing';
 if(busy||/berpikir|thinking/.test(label))return 'thinking';
 return 'idle';
}
function syncAvatarPresentation(text=''){
 const policy=naraHumanALEPolicy();
 if(policy){applyNaraHumanALEPolicy(policy);return;}
 const next=resolveAvatarState(text);
 avatar.setState?.(next);
 const label=next==='idle'?'Ready':next==='listening'?'Listening':next==='thinking'?'Thinking':next==='speaking'?'Speaking':next==='processing'?'Processing':'Attention';
 assistantPopup.setStatus(next,label);
}
function state(text=''){
 $('#state').textContent=text;
 $('#state').hidden=!text;
 $('#conversationState').textContent=text||'Siap';
 if(!naraHumanALEPolicy())avatar.thinking=busy;
 syncAvatarPresentation(text);
}
const chatMicIcon='<svg class="mic-icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14.5a3.25 3.25 0 0 0 3.25-3.25V6.25a3.25 3.25 0 1 0-6.5 0v5A3.25 3.25 0 0 0 12 14.5Zm-5.5-3.25a5.5 5.5 0 0 0 11 0M12 16.75V21m-3 0h6"/></svg>';
const setChatMicLabel=label=>{$('#chatMic').innerHTML=chatMicIcon+'<span>'+label+'</span>';};
function syncListeningVisual(){const active=Boolean(listening||wakeListening||micChecking||audioMode);if(desktop?.naraDispatch&&active!==lastNaraHearingActive){lastNaraHearingActive=active;naraDispatch(active?'hearing.start':'hearing.stop').then(result=>{if(result?.state)syncNaraBrainState(result.state);}).catch(()=>{});}if(!naraHumanALEPolicy())avatar.setListening?.(active);syncAvatarPresentation($('#state')?.textContent||'');$('#mic').setAttribute('aria-busy',String(micChecking));$('#chatMic').setAttribute('aria-busy',String(micChecking));if(micChecking)setChatMicLabel('Memeriksa mikrofon');else if(!listening&&$('#chatMic').textContent.includes('Memeriksa'))setChatMicLabel('Dikte suara');}
function applyEmotion(value,forward=true){
 const emotion=emotions.includes(value)?value:'neutral';
 avatar.setEmotion(emotion);
 if(panelOnly&&forward)panelChannel?.postMessage({type:'setting',name:'emotion',value:emotion});
}
function setWakeStatus(text,active=false){const el=$('#wakeIndicator');if(el){el.textContent=text;el.dataset.active=active?'true':'false';}const toggle=$('#wakeToggle');if(toggle)toggle.checked=wakeEnabled;syncListeningVisual();if(!panelOnly)panelChannel?.postMessage({type:'wake-status',text,active,enabled:wakeEnabled});}
let passthroughRequested, passthroughSentAt=0;
function setPassthrough(ignore){if(!desktop||panelOnly)return;const now=performance.now();if(passthroughRequested===ignore&&now-passthroughSentAt<500)return;passthroughRequested=ignore;passthroughSentAt=now;desktop.passthrough(ignore);}
function pointInElement(element,x,y){if(!element||element.hidden)return false;const rect=element.getBoundingClientRect();return x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;}
function pointInAvatarFace(x,y){const canvas=$('#avatar');if(!canvas)return false;const rect=canvas.getBoundingClientRect(),rx=rect.width*.36,ry=rect.height*.43;if(!rx||!ry)return false;const dx=(x-(rect.left+rect.width/2))/rx,dy=(y-(rect.top+rect.height/2))/ry;return dx*dx+dy*dy<=1;}
const transitioning=()=>summoning||dismissing;
function syncPassthrough(event){if(!desktop||panelOnly)return;if(transitioning()){setPassthrough(true);return;}if(document.querySelector('dialog[open]')){setPassthrough(false);return;}const x=event?.clientX,y=event?.clientY;if(!Number.isFinite(x)||!Number.isFinite(y)){setPassthrough(true);return;}const interactive=pointInAvatarFace(x,y)||['#reveal','#bubble','#toast','#assistantPopup','#assistantPopupToggle','#brainNodeInfo'].some(selector=>pointInElement($(selector),x,y));setPassthrough(!interactive);}
function syncPanelViewportFromDialogs(){if(!panelOnly)requestAnimationFrame(()=>desktop?.panelViewport?.({zoom:panelZoomFactor,open:Boolean(document.querySelector('dialog[open]'))}));}
function showDialog(id){if(transitioning())return;if(desktop&&!panelOnly){desktop.openPanel(id.slice(1));return;}setPassthrough(false);document.querySelectorAll('dialog[open]').forEach(d=>{if(d.id!==id.slice(1)&&!(d.id==='chatDialog'&&document.documentElement.classList.contains('stage-surface')))d.close();});const dialog=$(id);if(id==='#chatDialog'&&document.documentElement.classList.contains('stage-surface')){if(!dialog.open)dialog.show();}else dialog.showModal();if(!panelOnly)desktop?.panelViewport?.({zoom:panelZoomFactor,open:true});requestAnimationFrame(()=>clampDialog(dialog));if(id==='#chatDialog')$('#prompt').focus();}
function clampDialog(dialog){
 if(dialog?.id==='chatDialog'&&document.documentElement.classList.contains('stage-surface'))return;
 const rect=dialog.getBoundingClientRect(),left=Math.max(0,Math.min(innerWidth-rect.width,rect.left)),top=Math.max(0,Math.min(innerHeight-rect.height,rect.top));
 dialog.style.left=left+'px';dialog.style.top=top+'px';
}
function enableDialogDrag(dialog){
 const handle=dialog.querySelector('.dialog-top');if(!handle)return;
 handle.classList.add('drag-handle');
 let moving=null;
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('button,input,textarea,select,a,label'))return;
  const rect=dialog.getBoundingClientRect();
  moving={id:event.pointerId,startX:event.clientX,startY:event.clientY,left:rect.left,top:rect.top};
  dialog.classList.add('dialog-movable');dialog.style.left=rect.left+'px';dialog.style.top=rect.top+'px';dialog.style.right='auto';dialog.style.bottom='auto';dialog.style.margin='0';
  handle.setPointerCapture(event.pointerId);event.preventDefault();
 });
 handle.addEventListener('pointermove',event=>{if(!moving||event.pointerId!==moving.id)return;const rect=dialog.getBoundingClientRect();dialog.style.left=Math.max(0,Math.min(innerWidth-rect.width,moving.left+event.clientX-moving.startX))+'px';dialog.style.top=Math.max(0,Math.min(innerHeight-rect.height,moving.top+event.clientY-moving.startY))+'px';});
 const stop=event=>{if(!moving||event.pointerId!==moving.id)return;moving=null;try{handle.releasePointerCapture(event.pointerId);}catch{}clampDialog(dialog);};
 handle.addEventListener('pointerup',stop);handle.addEventListener('pointercancel',stop);
}
function syncFaceAudio(){const level=Math.max(ttsActive?ttsEnergy:0,audioEnergy,remoteSpeechEnergy);avatar.setTalking?.(level>.025);avatar.setAudioLevel?.(level);avatar.speaking=level>.025;avatar.setSpeechEnergy(level);syncAvatarPresentation($('#state')?.textContent||'');if(panelOnly)panelChannel?.postMessage({type:'speech-level',level});}
function setPersona(provider=aiProvider){
 const persona=provider==='copilot'?'copilot':provider==='chatgpt'?'chatgpt':'dudidam';
 document.body.dataset.persona=persona;avatar.persona=persona;
 if(persona==='copilot')avatar.setAccent?.('cyan');else if(persona==='chatgpt')avatar.setAccent?.('cyan');
 $('#personaBadge').textContent=persona==='copilot'?'HUMANALE GOD ENGINE · GITHUB COPILOT':persona==='chatgpt'?'HUMANALE GOD ENGINE · CHATGPT':'HUMANALE GOD ENGINE · '+provider.toUpperCase();
 if(panelOnly)panelChannel?.postMessage({type:'persona',provider});
}
function getIndonesianVoices(){
 if(!window.speechSynthesis)return [];
 return speechSynthesis.getVoices().filter(item=>/^id(?:-|$)/i.test(item.lang||'')).sort((a,b)=>Number(/andika/i.test(b.name||''))-Number(/andika/i.test(a.name||''))||Number(b.localService)-Number(a.localService)||String(a.name||'').localeCompare(String(b.name||'')));
}
function refreshIndonesianVoices(){
 const select=$('#voiceSelect'),status=$('#voiceStatus');if(!select)return;
 const voices=getIndonesianVoices(),previous=selectedVoiceURI;
 select.replaceChildren();
 const automatic=document.createElement('option');automatic.value='';automatic.textContent='Otomatis · id-ID';select.append(automatic);
 for(const item of voices){const option=document.createElement('option');option.value=item.voiceURI;option.textContent=item.name+' · '+item.lang;select.append(option);}
 const savedExists=previous&&voices.some(item=>item.voiceURI===previous);
 selectedVoiceURI=savedExists?previous:'';
 select.value=selectedVoiceURI;
 if(desktop&&!savedExists&&previous)localStorage.removeItem('dudidam-voice-uri');
 if(status)status.textContent=voices.length?voices.length+' voice Bahasa Indonesia lokal tersedia.':'Mencari suara Indonesia lokal…';
 if(desktop?.ttsStatus)desktop.ttsStatus().then(result=>{localTtsConfigured=Boolean(result.configured);localTtsRejected=!localTtsConfigured;if(status)status.textContent=localTtsConfigured?'Suara lokal HumanALE god egine siap. Setiap balasan teks akan otomatis dibacakan.':voices.length?voices.length+' voice Bahasa Indonesia lokal tersedia.':'Voice Indonesia belum tersedia. Pasang paket suara Windows atau model Piper Indonesia.';}).catch(()=>{localTtsConfigured=false;localTtsRejected=true;});
 if(androidVoice)androidVoice.status().then(result=>{localTtsConfigured=Boolean(result.configured);localTtsRejected=!localTtsConfigured;if(status)status.textContent=result.configured?'Suara Indonesia perangkat siap · '+result.engine+'.':result.reason==='initializing'?'Menyiapkan mesin suara Android…':'Pasang data suara Bahasa Indonesia di pengaturan Text-to-speech Android.';}).catch(error=>{localTtsConfigured=false;localTtsRejected=true;if(status)status.textContent=error.message||'Mesin suara Android tidak dapat diakses.';});
}
function scheduleNaraVoiceDrain(delay=220){clearTimeout(naraVoiceDrainTimer);if(naraVoiceQueue.length)naraVoiceDrainTimer=setTimeout(drainNaraVoiceQueue,delay);}
function finishSpeechSource(){const source=activeSpeechSource;activeSpeechSource='';if(source==='nara')naraVoiceActive=false;scheduleNaraVoiceDrain();}
function stopSpeech(resumeWake=true){
 const hadSpeech=Boolean(ttsActive||onlineSpeech||window.speechSynthesis?.speaking||activeSpeechSource);
 speechGeneration++;clearTimeout(speechTimer);window.speechSynthesis?.cancel();onlineSpeech?.pause();onlineSpeech=null;
 robotVoicePlayer.stop();if(androidVoice)androidVoiceStop=androidVoice.stop().catch(()=>{});
 if(desktop?.stopTts)desktopVoiceStop=desktop.stopTts().catch(()=>{});
 if(onlineSpeechUrl){URL.revokeObjectURL(onlineSpeechUrl);onlineSpeechUrl=null;}
 ttsActive=false;ttsEnergy=0;syncFaceAudio();if(hadSpeech)naraDispatch('speech.stop');
 if(panelOnly&&hadSpeech)panelChannel?.postMessage({type:'speech-busy',busy:false});
 finishSpeechSource();if(!busy&&!listening&&!audioMode)state();if(resumeWake)resumeWakeSoon();
}
function naraSpeechBusy(){return Boolean(remoteSpeechBusy||ttsActive||onlineSpeech||window.speechSynthesis?.speaking||activeSpeechSource||busy||listening||micChecking);}
function enqueueNaraVoice(cue){
 if(panelOnly||!voice||!cue?.text)return;
 const item={text:String(cue.text).slice(0,240),style:voiceStyle,key:String(cue.key||cue.event||cue.text),priority:cue.priority==='high'?'high':cue.priority==='low'?'low':'normal'};
 if(naraVoiceQueue.some(entry=>entry.key===item.key))return;
 if(item.priority==='high')naraVoiceQueue.unshift(item);else naraVoiceQueue.push(item);
 if(naraVoiceQueue.length>6)naraVoiceQueue.pop();
 scheduleNaraVoiceDrain(80);
}
function drainNaraVoiceQueue(){
 clearTimeout(naraVoiceDrainTimer);
 if(!naraVoiceQueue.length||panelOnly||!voice)return;
 if(naraVisualTestActive)return;
 if(naraVoiceActive||naraSpeechBusy()){scheduleNaraVoiceDrain(350);return;}
 const cue=naraVoiceQueue.shift();naraVoiceActive=true;
 if(!speak(cue.text,{style:cue.style,source:'nara',interrupt:false})){naraVoiceActive=false;scheduleNaraVoiceDrain(120);}
}
async function speakLocal(text,style=voiceStyle){
 const generation=speechGeneration;
 const backend=desktop?.synthesize?desktop:androidVoice;
 if(!backend){setMicStatus('Voice Bahasa Indonesia belum tersedia. Balasan tampil sebagai teks.');stopSpeech();return;}
 state('Menyiapkan suara Indonesia…');
 if(backend===androidVoice){
  try{
   await androidVoiceStop;
   if(generation!==speechGeneration)return;
   ttsActive=true;ttsEnergy=.35;syncFaceAudio();state('Berbicara · Bahasa Indonesia');
   setMicStatus('Suara langsung dari mesin TTS Android.');
   if($('#voiceStatus'))$('#voiceStatus').textContent='Mesin suara Android sedang berbicara.';
   await androidVoice.speak({text:text.slice(0,2000),style:'natural'});
   if(generation===speechGeneration)stopSpeech();
  }catch(error){
   if(generation!==speechGeneration)return;
   ttsActive=false;ttsEnergy=0;syncFaceAudio();
   const detail=error?.message||'Mesin TTS Android gagal mengeluarkan suara.';
   setMicStatus(detail+' Periksa mesin Text-to-speech dan volume media.');
   if($('#voiceStatus'))$('#voiceStatus').textContent=detail;
   if(speakNativeIndonesian(text,style))return;
   stopSpeech();
  }
  return;
 }
 try{
  if(backend===androidVoice)await androidVoiceStop;
  if(backend===desktop)await desktopVoiceStop;
  if(generation!==speechGeneration)return;
  const result=await backend.synthesize({text:text.slice(0,2000),style:'natural',voiceCharacter:HUMANALE_VOICE.character});
  if(generation!==speechGeneration)return;
  if(result.error)throw new Error(result.error);
  if(typeof result.audio!=='string'||result.audio.length>20000000)throw new Error('Audio suara tidak valid.');
  const bytes=Uint8Array.from(atob(result.audio),character=>character.charCodeAt(0));
  await robotVoicePlayer.play(bytes,{style,
   onstart:()=>{ttsActive=true;ttsEnergy=.55;syncFaceAudio();naraDispatch('speech.start',{energy:ttsEnergy,source:activeSpeechSource||'tts'});avatar.trigger('nod');state('Berbicara · '+(style==='natural'?'Indonesia':style==='adult-robot'?(result.voiceGender==='male'?'Laki-laki tegas':'Suara berat'):'Robot Indonesia'));setMicStatus('Memutar suara · '+(result.engine||'lokal'));if($('#voiceStatus'))$('#voiceStatus').textContent='Suara Indonesia aktif · '+(result.engine||'lokal');},
   onenergy:energy=>{ttsEnergy=energy;syncFaceAudio();const now=performance.now();if(now-lastNaraSpeechSent>140){lastNaraSpeechSent=now;naraDispatch('speech.energy',{energy:ttsEnergy,source:activeSpeechSource||'tts'});}},
   onend:()=>{setMicStatus('Suara selesai.');stopSpeech();}
  });
 }catch(error){
  if(generation!==speechGeneration)return;
  localTtsConfigured=false;localTtsRejected=true;
  const message=error.message||'Suara Indonesia lokal gagal.';
  setMicStatus(message+' Mencoba voice Indonesia perangkat…');
  if(speakNativeIndonesian(text,style))return;
  setMicStatus(message+' Ketuk Uji suara; periksa volume media dan data suara Indonesia.');
  stopSpeech();
 }
}
function speakNativeIndonesian(text,style=voiceStyle,allowLocalRetry=false){
 const generation=speechGeneration;
 const voices=window.speechSynthesis?.getVoices()||[];
 const selected=voices.find(item=>item.voiceURI===selectedVoiceURI);
 const fallback=getIndonesianVoices()[0];
 const chosen=selected&&/^id(?:-|$)/i.test(selected.lang||'')?selected:fallback;
 if(!chosen)return false;
 const u=new SpeechSynthesisUtterance(text);
 u.lang=HUMANALE_VOICE.language;u.rate=HUMANALE_VOICE.rate;u.pitch=HUMANALE_VOICE.pitch;u.voice=chosen;
 u.onstart=()=>{if(generation!==speechGeneration)return;ttsActive=true;ttsEnergy=.7;syncFaceAudio();naraDispatch('speech.start',{energy:ttsEnergy,source:activeSpeechSource||'tts'});avatar.trigger('nod');state('Berbicara · '+(chosen?.name||'Bahasa Indonesia'));setMicStatus('Suara cadangan perangkat · gema tidak tersedia');};
 u.onboundary=e=>{if(generation!==speechGeneration)return;const ch=text.charCodeAt(Math.min(text.length-1,e.charIndex||0))||80;ttsEnergy=.35+(ch%61)/100;syncFaceAudio();const now=performance.now();if(now-lastNaraSpeechSent>140){lastNaraSpeechSent=now;naraDispatch('speech.energy',{energy:ttsEnergy,source:activeSpeechSource||'tts'});}};
 u.onend=()=>{if(generation===speechGeneration)stopSpeech();};
 u.onerror=event=>{if(generation!==speechGeneration)return;clearTimeout(speechTimer);ttsActive=false;ttsEnergy=0;syncFaceAudio();if(allowLocalRetry&&(desktop?.synthesize||androidVoice)){speakLocal(text,style);return;}setMicStatus('Voice perangkat gagal: '+(event.error||'unknown')+'. Ketuk Uji suara.');stopSpeech();};
 speechSynthesis.speak(u);speechTimer=setTimeout(stopSpeech,90000);
 return true;
}
function speak(text,{source='assistant',interrupt=true}={}){
 const style=voiceStyle;
 if(interrupt)stopSpeech(false);
 if(!voice){if(source==='nara')naraVoiceActive=false;resumeWakeSoon();scheduleNaraVoiceDrain();return false;}
 robotVoicePlayer.unlock().catch(()=>{});
 stopListening(false);suspendWakeListening('ALE · wake mic dijeda saat berbicara');activeSpeechSource=source;
 if(panelOnly)panelChannel?.postMessage({type:'speech-busy',busy:true});
 if(source==='nara'&&!localTtsRejected&&desktop?.synthesize){speakLocal(text,style);return true;}
 if(androidVoice){speakLocal(text,style);return true;}
 if(style!=='natural'&&desktop?.synthesize){speakLocal(text,style);return true;}
 if(selectedVoiceURI&&speakNativeIndonesian(text,style,true))return true;
 if(localTtsConfigured&&desktop?.synthesize){speakLocal(text,style);return true;}
 if(speakNativeIndonesian(text,style))return true;
 if(desktop?.synthesize){speakLocal(text,style);return true;}
 activeSpeechSource='';if(source==='nara')naraVoiceActive=false;
 if(panelOnly)panelChannel?.postMessage({type:'speech-busy',busy:false});
 setMicStatus('Voice Bahasa Indonesia belum tersedia. Balasan tampil sebagai teks.');
 resumeWakeSoon();scheduleNaraVoiceDrain();return false;
}
function updateAudioUi(mode='',label='Tidak aktif'){audioMode=mode;syncListeningVisual();$('#audioStatus').textContent=label;$('#audioMic').setAttribute('aria-pressed',String(mode==='microphone'));$('#systemAudio').setAttribute('aria-pressed',String(mode==='system'));$('#stopAudio').disabled=!mode;if(!busy&&!ttsActive)state(mode?'Audio aktif':'');}
function stopReactiveAudio(){audioReactor.stop();audioEnergy=0;syncFaceAudio();const player=$('#musicPlayer');player.pause();if(musicUrl){URL.revokeObjectURL(musicUrl);musicUrl='';player.removeAttribute('src');player.load();}player.hidden=true;$('#musicFile').value='';updateAudioUi();}
async function startMicrophoneVisual(){if(audioMode==='microphone'){stopReactiveAudio();return;}stopReactiveAudio();try{const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});await audioReactor.useStream(stream);updateAudioUi('microphone','Mikrofon bereaksi');}catch(error){stopReactiveAudio();toast(error?.name==='NotAllowedError'?'Izin mikrofon belum diberikan.':'Mikrofon tidak dapat dianalisis.');}}
async function startSystemAudio(){if(audioMode==='system'){stopReactiveAudio();return;}stopReactiveAudio();if(!desktop||!navigator.mediaDevices?.getDisplayMedia){toast('Audio perangkat tersedia pada HumanALE god egine Desktop Windows.');return;}try{const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});stream.getVideoTracks().forEach(track=>track.stop());if(!stream.getAudioTracks().length)throw new Error('no-audio');await audioReactor.useStream(stream);for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>updateAudioUi(),{once:true});updateAudioUi('system','Audio perangkat bereaksi');}catch{stopReactiveAudio();toast('Audio perangkat tidak tersedia. Putar musik dari file atau gunakan mikrofon visual.');}}
async function playMusic(file){if(!file)return;stopReactiveAudio();const player=$('#musicPlayer');try{musicUrl=URL.createObjectURL(file);player.src=musicUrl;player.hidden=false;await audioReactor.useElement(player);await player.play();updateAudioUi('music','Musik bereaksi');}catch{stopReactiveAudio();toast('File audio tidak dapat diputar. Pilih MP3, WAV, atau format yang didukung.');}}
function message(text,role='assistant',say=true,broadcast=true){const a=document.createElement('article');a.className='message '+role;const b=document.createElement('b');b.textContent=role==='assistant'?'HUMANALE GOD ENGINE':'KAMU';const p=document.createElement('p');p.textContent=text;a.append(b,p);$('#messages').append(a);$('#messages').scrollTop=$('#messages').scrollHeight;if(role==='assistant'){$('#bubble').textContent=text;$('#bubble').hidden=!panelOnly&&$('#chatDialog').open;clearTimeout(bubbleTimer);bubbleTimer=setTimeout(()=>$('#bubble').hidden=true,15000);if(emotionChoice==='auto')applyEmotion(emotionFromText(text),broadcast);if(say)speak(text);}if(broadcast)panelChannel?.postMessage({type:'message',text,role});}
async function submit(text,image){text=text.trim();if(!text||busy)return;message(text,'user',false);const cmd=!image&&parseCommand(text);if(cmd){let answer='';if(['blink','nod','shake'].includes(cmd)){avatar.trigger(cmd);answer={blink:'Saya berkedip.',nod:'Baik, saya mengangguk.',shake:'Saya menggelengkan kepala.'}[cmd];}if(cmd==='stop'){stopSpeech();stopListening();answer='Baik. Suara dihentikan.';}if(cmd==='hello'){avatar.trigger('nod');answer='Halo, saya HumanALE god egine. Saya mendengarkan.';}if(cmd==='help')answer='Klik kanan atau tekan H untuk kontrol, Enter untuk percakapan. B berkedip, N mengangguk, G menggeleng, M mikrofon, R tengahkan. Tombol 1 sampai 5 mengganti gaya biner dan neural. Ukuran avatar dapat diatur dari kontrol. Seret wajah untuk memindahkan.';if(cmd==='time')answer='Sekarang pukul '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})+'.';if(cmd==='date')answer='Hari ini '+new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+'.';if(cmd==='pet'){document.querySelectorAll('dialog[open]').forEach(d=>d.close());answer='Panel disembunyikan.';}message(answer,'assistant',cmd!=='stop');return;}
 if(isAndroidApp){
  busy=true;stopSpeech();$('#send').disabled=true;$('#look').disabled=true;state('Menghubungkan OpenCode…');
  try{if(image)throw new Error('Pengiriman foto belum diaktifkan pada konektor OpenCode Android.');await submitAndroidOpenCode(text);}
  catch(error){message(error?.message||'OpenCode gagal memproses pesan.','assistant',false);}
  finally{busy=false;$('#send').disabled=false;$('#look').disabled=false;if(!avatar.speaking&&!listening)state();}
  return;
 }
 if(!desktop){message('Login Sites hanya mengenali akun. Untuk percakapan model gunakan HumanALE god egine Desktop.','assistant',false);return;}
 const workspaceSelection=modelAgentManager?.getSelection()||{modelId:'',agentId:'',provider:'',followDefaults:false};
 const selectedProvider=workspaceSelection.provider||aiProvider;
 if(!aiReady&&!workspaceSelection.modelId&&['opencode','nvidia'].includes(selectedProvider)){message('OpenCode CLI belum ditemukan. Pasang CLI resmi, lalu periksa kembali.','assistant',false);return;}
 if(selectedProvider==='nvidia'&&!workspaceSelection.modelId){message('Pilih model NVIDIA di pengelola model terlebih dahulu.','assistant',false);return;}
 if(!image&&naraConversation&&(workspaceSelection.agentId||naraConversation.shouldHandle(text))){
  busy=true;stopSpeech();$('#send').disabled=true;$('#look').disabled=true;
  state('NARA Core bekerja…');$('#liveText').textContent='Menyiapkan tugas NARA…';setEvolutionVisual('start');
  let succeeded=false,fallbackNotified=false;
  try{
   const answer=await naraConversation.run({text,provider:selectedProvider,history:history.slice(-10),modelId:workspaceSelection.modelId,agentId:workspaceSelection.agentId,followDefaults:false},job=>{
    if(job.modelUsed?.fallback&&!fallbackNotified){fallbackNotified=true;toast('Menggunakan model cadangan · '+(job.modelUsed.label||job.modelUsed.provider));}
    const label=job.pending?'Menunggu persetujuan tindakan':job.state==='running'?'NARA sedang bekerja':'Memproses hasil NARA';
    $('#liveText').textContent=label+' · '+(job.events?.length||0)+' langkah';
   });
   history.push({role:'user',content:text},{role:'assistant',content:answer});history=history.slice(-10);
   panelChannel?.postMessage({type:'history',history});message(answer);succeeded=true;
  }catch(error){message(error?.message||'Tugas NARA gagal dijalankan.','assistant',false);}
  finally{
   setEvolutionVisual(succeeded?'complete':'stop');busy=false;avatar.thinking=false;
   $('#send').disabled=false;$('#look').disabled=false;$('#liveText').textContent='';
   if(!avatar.speaking&&!listening)state(succeeded?'Tugas NARA selesai':'');
  }
  return;
 }
 if(!image&&isExplicitProjectWorkRequest(text)&&!naraConversation?.chatOnly()){
  busy=true;stopSpeech();$('#send').disabled=true;$('#look').disabled=true;state('Memeriksa executor CLI…');$('#liveText').textContent='Memeriksa kesiapan Mode Kerja dan koneksi agent…';
  let workSucceeded=false;setEvolutionVisual('start');
  try{
   const result=await runProjectWork(text);
   if(result?.error)throw new Error(result.error);
   const answer=result?.text||'Agent selesai tanpa output teks.';
   history.push({role:'user',content:text},{role:'assistant',content:answer});history=history.slice(-10);panelChannel?.postMessage({type:'history',history});message(answer);
   workSucceeded=hasAppliedWorkChanges(result);
  }catch(error){message(error?.message||'Agent CLI gagal menjalankan tugas.','assistant',false);}
  finally{
   setEvolutionVisual(workSucceeded?'complete':'stop');
   busy=false;avatar.thinking=false;$('#send').disabled=false;$('#look').disabled=false;$('#liveText').textContent='';if(!avatar.speaking&&!listening)state(workSucceeded?'Perubahan proyek selesai · periksa hasil agent':'');
  }
  return;
 }
 if(desktop&&$('#conversationEngine')?.value==='core'){
  busy=true;stopSpeech();$('#send').disabled=true;$('#look').disabled=true;avatar.thinking=true;state('HumanALE Core sedang berpikir…');$('#liveText').textContent='Memproses pesan melalui Autonomous Core…';
  try{
   const result=await desktop.coreChat({message:text,sessionId:'face-chat'});
   if(result?.error)throw new Error(result.error);
   history.push({role:'user',content:text},{role:'assistant',content:result.answer});history=history.slice(-10);
   panelChannel?.postMessage({type:'history',history});message(result.answer);
  }catch(error){message(error?.message||'HumanALE Core gagal memproses pesan.','assistant',false);}
  finally{busy=false;avatar.thinking=false;$('#send').disabled=false;$('#look').disabled=false;$('#liveText').textContent='';if(!avatar.speaking&&!listening)state();}
  return;
 }
 if(workspaceSelection.provider){
  try{const status=await desktop.status(selectedProvider);aiReady=Boolean(status?.configured);}
  catch{aiReady=false;}
  if(!aiReady&&!workspaceSelection.modelId){message('Penyedia model terpilih belum siap. Periksa koneksi penyedia di pengaturan.','assistant',false);return;}
 }
 if(!aiReady&&!workspaceSelection.modelId){const missing={copilot:'GitHub Copilot CLI belum tersedia. Pasang dan login Copilot, lalu tekan Periksa lagi.',openai:'OpenAI API belum aktif. Atur OPENAI_API_KEY pada environment Windows, buka ulang HumanALE god egine, lalu tekan Periksa lagi.',grok:'Grok belum aktif. Atur XAI_API_KEY pada environment Windows, buka ulang HumanALE god egine, lalu tekan Periksa lagi.',gemini:'Gemini belum aktif. Atur GEMINI_API_KEY atau GOOGLE_API_KEY pada environment Windows, buka ulang HumanALE god egine, lalu tekan Periksa lagi.',claude:'Claude belum aktif. Atur ANTHROPIC_API_KEY pada environment Windows, buka ulang HumanALE god egine, lalu tekan Periksa lagi.',deepseek:'DeepSeek belum aktif. Atur DEEPSEEK_API_KEY pada environment Windows, buka ulang HumanALE god egine, lalu tekan Periksa lagi.',askcodi:'AskCodi belum aktif. Atur ASKCODI_API_KEY dan ASKCODI_MODEL, buka ulang HumanALE god egine, lalu tekan Periksa lagi.'}[aiProvider]||'Silakan pilih Login ChatGPT pada kontrol avatar, selesaikan login di browser, lalu Periksa lagi.';message(missing,'assistant',false);return;}
 busy=true;stopSpeech();$('#send').disabled=true;$('#look').disabled=true;state('Berpikir…');const providerName={copilot:'GitHub Copilot',openai:'OpenAI API',grok:'Grok',gemini:'Gemini',claude:'Claude',deepseek:'DeepSeek',askcodi:'AskCodi'}[selectedProvider]||selectedProvider;$('#liveText').textContent=providerName+' sedang merespons…';
 try{const memoryContext=await prepareEffectiveMemoryContext(text,'reasoner');const result=await desktop.ask({provider:selectedProvider,message:text,history:history.slice(-10),image,memoryContext,workspaceSelection:{modelId:workspaceSelection.modelId,agentId:workspaceSelection.agentId,followDefaults:false}});if(result.error)throw new Error(result.error);if(result.modelUsed?.fallback)toast('Menggunakan model cadangan · '+(result.modelUsed.label||result.modelUsed.provider));history.push({role:'user',content:text},{role:'assistant',content:result.text});history=history.slice(-10);panelChannel?.postMessage({type:'history',history});message(result.text);}
 catch(e){message(e.message||('Koneksi '+providerName+' gagal. Coba lagi.'),'assistant',false);}finally{busy=false;avatar.thinking=false;$('#send').disabled=false;$('#look').disabled=false;$('#liveText').textContent='';if(!avatar.speaking&&!listening)state();}
}
async function androidSecureGet(key){
 if(!androidSecureStore)return '';
 const result=await androidSecureStore.get({key});
 return result?.found?String(result.value||''):'';
}
async function androidOpenCodeCall(path,method='GET',payload=null){
 if(!androidOpenCode)throw new Error('Plugin OpenCode Android belum terpasang pada APK ini.');
 const base=String($('#openCodeBaseUrl')?.value||localStorage.getItem('humanale-opencode-url')||'http://127.0.0.1:4096').trim().replace(/\/$/,'');
 if(!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]{4,5}$/.test(base))throw new Error('Alamat harus berupa http://127.0.0.1:PORT atau localhost.');
 localStorage.setItem('humanale-opencode-url',base);
 const password=await androidSecureGet('opencode.server.password');
 const response=await androidOpenCode.request({baseUrl:base,path,method,password,body:payload?JSON.stringify(payload):''});
 let data={};try{data=response.body?JSON.parse(response.body):{};}catch{data={message:response.body||'Respons OpenCode tidak terbaca.'};}
 if(!response.ok)throw new Error(data.message||data.error||response.error||('OpenCode HTTP '+response.status));
 return data;
}
function openCodeData(result){return result?.data??result;}
async function checkAndroidOpenCode(){
 if(!isAndroidApp)return;
 const status=$('#openCodeStatus');
 try{
  const info=await androidOpenCodeCall('/api/info');
  const integrations=openCodeData(await androidOpenCodeCall('/api/integration'));
  const list=Array.isArray(integrations)?integrations:[];
  const wanted=aiProvider==='copilot'?['github-copilot','copilot']:['openai'];
  const integration=list.find(item=>wanted.includes(String(item.id).toLowerCase())||wanted.some(key=>String(item.name||'').toLowerCase().includes(key)));
  const connected=Boolean(integration?.connections?.some(connection=>connection.type==='credential'||connection.type==='env'));
  const label=aiProvider==='copilot'?'GitHub Copilot':'ChatGPT';
  $('#aiStatus').textContent=label+' · '+(connected?'akun tersambung':'belum login');
  $('#apiDetail').textContent='OpenCode '+(info.version||'server aktif')+' · Termux lokal · '+(connected?'provider terhubung':'hubungkan akun melalui tombol login');
  $('#chatNote').textContent='HumanALE Android → OpenCode Termux → '+label+'. Suara Android tetap berjalan terpisah.';
  if(status)status.textContent='Terhubung ke OpenCode. '+(connected?label+' sudah tersambung.':'Server siap; akun '+label+' belum tersambung.');
  $('#login').hidden=false;$('#login').textContent=connected?'Periksa akun '+label:'Login '+label;
  $('#camera').disabled=true;
  return {connected,integration,integrations:list};
 }catch(error){
  $('#aiStatus').textContent='OpenCode · tidak terhubung';
  $('#apiDetail').textContent=error?.message||'Pastikan opencode serve aktif di Termux.';
  $('#chatNote').textContent='Percakapan model memerlukan OpenCode aktif di Termux.';
  if(status)status.textContent=error?.message||'OpenCode belum aktif.';
  $('#login').hidden=false;$('#login').textContent='Hubungkan OpenCode';
  return {connected:false,error};
 }
}
async function connectAndroidIntegration(integrationId){
 const integrations=openCodeData(await androidOpenCodeCall('/api/integration'));
 const list=Array.isArray(integrations)?integrations:[];
 const integration=list.find(item=>item.id===integrationId||String(item.name||'').toLowerCase().includes(integrationId));
 if(!integration)throw new Error('Integrasi '+integrationId+' tidak ditemukan pada server OpenCode. Perbarui OpenCode di Termux.');
 const methods=(integration.methods||[]).filter(method=>method.type==='oauth');
 if(!methods.length)throw new Error('OpenCode tidak menyediakan metode OAuth untuk '+integration.name+'.');
 const preferred=methods.find(method=>/chatgpt|codex|device|github/i.test(method.label||''))||methods[0];
 const start=openCodeData(await androidOpenCodeCall('/api/integration/'+encodeURIComponent(integration.id)+'/connect/oauth','POST',{methodID:preferred.id}));
 if(!start?.attemptID||!start?.url)throw new Error('OpenCode tidak mengembalikan detail OAuth yang lengkap.');
 const status=$('#openCodeStatus');
 if(status)status.textContent=(start.instructions||'Selesaikan login pada halaman yang dibuka.')+'\n'+(start.mode==='code'?'Kode login ditampilkan oleh OpenCode.':'');
 await androidOpenCode.openExternal({url:start.url});
  toast('Halaman login '+integration.name+' dibuka. Kembali ke HumanALE setelah selesai.');
  for(let attempt=0;attempt<90;attempt++){
  await new Promise(resolve=>setTimeout(resolve,2000));
  const result=openCodeData(await androidOpenCodeCall('/api/integration/'+encodeURIComponent(integration.id)+'/connect/oauth/'+encodeURIComponent(start.attemptID)));
  if(result.status==='complete'){toast('Login '+integration.name+' berhasil.');await checkAndroidOpenCode();return true;}
  if(result.status==='failed')throw new Error(result.message||'Login OAuth gagal.');
  if(result.status==='expired')throw new Error('Kode login kedaluwarsa. Silakan mulai login lagi.');
 }
 throw new Error('Login belum terkonfirmasi. Periksa kembali status akun.');
}
async function connectAndroidSelectedProvider(){
 const integrations=openCodeData(await androidOpenCodeCall('/api/integration'));
 const list=Array.isArray(integrations)?integrations:[];
 const wanted=aiProvider==='copilot'?'copilot':'openai';
 const integration=list.find(item=>String(item.id||'').toLowerCase().includes(wanted)||String(item.name||'').toLowerCase().includes(wanted));
 if(!integration)throw new Error('Integrasi '+(aiProvider==='copilot'?'GitHub Copilot':'OpenAI/ChatGPT')+' tidak tersedia. Perbarui OpenCode di Termux.');
 return connectAndroidIntegration(integration.id);
}

async function submitAndroidOpenCode(text){
 if(!androidOpenCode)throw new Error('Jembatan OpenCode tidak tersedia. APK perlu dibangun ulang.');
 if(!text)throw new Error('Pesan kosong.');
 if(!androidOpenCodeSessionId){
  const created=openCodeData(await androidOpenCodeCall('/api/session','POST',{title:'HumanALE Android'}));
  androidOpenCodeSessionId=created.id||created.sessionID||'';
  if(!androidOpenCodeSessionId)throw new Error('OpenCode tidak mengembalikan ID sesi.');
  localStorage.setItem('humanale-opencode-session',androidOpenCodeSessionId);
 }
 const sid=encodeURIComponent(androidOpenCodeSessionId);
 const modelList=openCodeData(await androidOpenCodeCall('/api/model'));
 const providerID=aiProvider==='copilot'?'github-copilot':'openai';
 const model=Array.isArray(modelList)?modelList.find(item=>item.providerID===providerID):null;
 if(!model)throw new Error('Model '+(aiProvider==='copilot'?'GitHub Copilot':'ChatGPT')+' belum tersedia. Periksa login akun di OpenCode.');
 await androidOpenCodeCall('/api/session/'+sid+'/model','POST',{model:{providerID:model.providerID,id:model.id}});
 await androidOpenCodeCall('/api/session/'+sid+'/prompt','POST',{text});
 await androidOpenCodeCall('/api/experimental/session/'+sid+'/wait','POST');
 const result=openCodeData(await androidOpenCodeCall('/api/session/'+sid+'/message'));
 const messages=Array.isArray(result)?result:[];
 const last=[...messages].reverse().find(item=>item.type==='assistant');
 const content=last?.content||[];
 const answer=content.filter(part=>part.type==='text'&&typeof part.text==='string').map(part=>part.text).join('\n').trim();
 if(!answer)throw new Error('OpenCode selesai, tetapi belum mengembalikan teks balasan. Periksa sesi OpenCode di Termux.');
 history.push({role:'user',content:text},{role:'assistant',content:answer});history=history.slice(-20);
 panelChannel?.postMessage({type:'history',history});
 message(answer);
}
async function checkAI(){
 try{
  const provider=modelAgentManager?.getSelection().provider||aiProvider;
  const data=desktop?await desktop.status(provider):await (await fetch('/api/status',{cache:'no-store'})).json();
  aiReady=!!data.configured&&!!desktop;
 const isAndroidApp=window.Capacitor?.getPlatform?.()==='android';
 const hasLogin=provider==='chatgpt'||provider==='copilot';
  const noImage=['copilot','grok','claude','deepseek','askcodi','opencode','nvidia'].includes(provider);
 $('#login').hidden=desktop&&!hasLogin;$('#login').textContent=provider==='copilot'?'Login Copilot':'Login ChatGPT';$('#chatgptLink').hidden=desktop&&provider!=='chatgpt';$('#camera').disabled=noImage;
  if(noImage&&cameraStream)stopCamera();
 const details={
   opencode:{label:'OpenCode CLI',missing:'CLI belum ditemukan',ready:'OpenCode CLI tersedia. Koneksi model diuji saat pesan pertama dikirim.',setup:'Pasang OpenCode CLI resmi dan pilih model berformat provider/model di pengelola model.',note:'OpenCode CLI memakai mode plan dan dapat menjalankan server privat internalnya. Lampiran gambar belum didukung.'},
   nvidia:{label:'NVIDIA via OpenCode',missing:'OpenCode CLI diperlukan',ready:'OpenCode CLI tersedia. Pilih model NVIDIA di pengelola model untuk menguji koneksi.',setup:'Pasang OpenCode CLI resmi, lalu pilih penyedia nvidia dan ID model NVIDIA di pengelola model.',note:'NVIDIA diakses melalui OpenCode. Koneksi dan akses model belum terverifikasi.'},
  copilot:{label:'GitHub Copilot',missing:'CLI belum terpasang',ready:'Percakapan memakai GitHub Copilot CLI lokal. Login dan akses Copilot diperiksa saat pesan pertama dikirim.',setup:'Pasang GitHub Copilot CLI resmi, login sebagai akun GitHub yang memiliki akses Copilot, lalu Periksa lagi.',note:'GitHub Copilot CLI · riwayat percakapan hanya di memori aplikasi · foto belum didukung.'},
   openai:{label:'OpenAI API',missing:'OPENAI_API_KEY diperlukan',ready:'Percakapan dan foto dikirim dari proses desktop langsung ke OpenAI Responses API. API key tidak dikirim ke renderer.',setup:'Atur OPENAI_API_KEY pada environment Windows lalu buka ulang HumanALE god egine. Model default: gpt-5.4-mini.',note:'OpenAI Responses API · riwayat percakapan di memori aplikasi · foto kamera didukung.'},
   grok:{label:'Grok',missing:'XAI_API_KEY diperlukan',ready:'Percakapan dikirim dari proses desktop langsung ke xAI API. XAI_API_KEY tidak dikirim ke renderer.',setup:'Atur XAI_API_KEY pada environment Windows lalu buka ulang HumanALE god egine. Model default: grok-4.6.',note:'Grok via xAI API · riwayat percakapan di memori aplikasi · foto belum diaktifkan.'},
   gemini:{label:'Gemini',missing:'GEMINI_API_KEY diperlukan',ready:'Percakapan dan foto dikirim dari proses desktop langsung ke Gemini API. API key tidak dikirim ke renderer.',setup:'Atur GEMINI_API_KEY atau GOOGLE_API_KEY pada environment Windows lalu buka ulang HumanALE god egine. Model default: gemini-3.6-flash.',note:'Gemini via Google AI · riwayat percakapan di memori aplikasi · foto kamera didukung.'},
   claude:{label:'Claude',missing:'ANTHROPIC_API_KEY diperlukan',ready:'Percakapan dikirim dari proses desktop langsung ke Anthropic Messages API. API key tidak dikirim ke renderer.',setup:'Atur ANTHROPIC_API_KEY pada environment Windows lalu buka ulang HumanALE god egine. Model default: claude-sonnet-4-6.',note:'Claude via Anthropic API · riwayat percakapan di memori aplikasi · foto belum diaktifkan.'},
   deepseek:{label:'DeepSeek',missing:'DEEPSEEK_API_KEY diperlukan',ready:'Percakapan dikirim dari proses desktop langsung ke DeepSeek Responses API. API key tidak dikirim ke renderer.',setup:'Atur DEEPSEEK_API_KEY pada environment Windows lalu buka ulang HumanALE god egine. Model default: deepseek-flash.',note:'DeepSeek API · riwayat percakapan di memori aplikasi · foto belum diaktifkan.'},
   askcodi:{label:'AskCodi',missing:'key/model diperlukan',ready:'Percakapan dikirim dari proses desktop ke AskCodi API Gateway. Kredensial tidak dikirim ke renderer.',setup:'Atur ASKCODI_API_KEY dan ASKCODI_MODEL pada environment Windows lalu buka ulang HumanALE god egine.',note:'AskCodi API Gateway · riwayat percakapan di memori aplikasi · foto belum diaktifkan.'}
  };
  const meta=details[provider];
  if(meta){
   $('#aiStatus').textContent=aiReady?meta.label+' · '+(data.verified?(data.evidence==='successful-request'?'permintaan sebelumnya berhasil':'login lokal terverifikasi'):'siap diuji'):meta.label+' · '+meta.missing;
   $('#apiDetail').textContent=aiReady?meta.ready:meta.setup;
   $('#chatNote').textContent=meta.note;
  }else{
   $('#aiStatus').textContent=aiReady?(data.verified?(data.evidence==='successful-request'?'ChatGPT · permintaan sebelumnya berhasil':'ChatGPT · login lokal terverifikasi · tanpa API key'):'ChatGPT · sesi belum diverifikasi'):desktop?'Login ChatGPT diperlukan':data.signedIn?'Login Sites aktif':'Login Sites';
   $('#apiDetail').textContent=desktop?(aiReady?'Percakapan memakai login ChatGPT melalui Codex CLI lokal dan mengikuti batas penggunaan akun. Riwayat chatgpt.com tidak diimpor.':'Klik Login ChatGPT untuk membuka alur resmi. Setelah selesai, tekan Periksa lagi. Tidak perlu API key.'):'Versi Sites menampilkan avatar dan mengenali login. Percakapan model tersedia pada aplikasi HumanALE god egine Desktop lokal.';
   $('#chatNote').textContent=desktop?'ChatGPT via Codex CLI · riwayat percakapan di memori aplikasi.':'Versi web: perintah dasar. Percakapan model langsung tersedia di desktop.';
  }
  if(data.statusError){
   $('#aiStatus').textContent=(meta?.label||'ChatGPT')+' · status belum dapat dipastikan';
   $('#apiDetail').textContent='Pemeriksaan lokal belum berhasil. Tekan Periksa lagi; status ini belum membuktikan provider terputus atau memerlukan login.';
  }
  if(isAndroidApp&&!desktop){
   aiReady=false;
   $('#aiStatus').textContent='ChatGPT Android · integrasi belum tersedia';
   $('#apiDetail').textContent='APK belum memiliki backend AI dan autentikasi Android. Login ChatGPT melalui browser tidak sama dengan akses API. Pilih jalur koneksi resmi sebelum mengirim percakapan.';
   $('#chatNote').textContent='Mode Android saat ini hanya menjalankan perintah lokal; percakapan model belum tersambung.';
  }
 }catch{$('#aiStatus').textContent='Status belum tersedia';$('#apiDetail').textContent='Periksa koneksi lalu coba lagi.';aiReady=false;}
}
let latestAgentStatus=null,selectedDeveloperAgentId='';
let pendingCoreProject=null;
async function loadHumanALEWorkspace(){
 if(!desktop)return;
 const status=$('#coreWorkspaceStatus'),agents=$('#coreAgentList'),projects=$('#coreProjectList');
 status.textContent='Memeriksa Core…';agents.replaceChildren();projects.replaceChildren();
 try{
  const [coreStatus,agentResult,projectResult]=await Promise.all([desktop.coreStatus(),desktop.coreAgents(),desktop.coreProjects()]);
  if(coreStatus?.error)throw new Error(coreStatus.error);
  if(agentResult?.error)throw new Error(agentResult.error);
  if(projectResult?.error)throw new Error(projectResult.error);
  status.textContent='Core '+coreStatus.version+' · '+(coreStatus.mode==='provider-connected'?'Model terhubung':'Fallback lokal')+' · '+(projectResult.projects?.length||0)+' proyek';
  for(const item of agentResult.agents||[]){
   const card=document.createElement('article');card.className='core-mini-card';
   const name=document.createElement('strong');name.textContent=item.id;
   const detail=document.createElement('p');detail.textContent=item.description||'Agent HumanALE';
   card.append(name,detail);agents.append(card);
  }
  if(!agents.childElementCount){const empty=document.createElement('p');empty.className='fine';empty.textContent='Belum ada agent terdaftar.';agents.append(empty);}
  for(const item of projectResult.projects||[]){
   const card=document.createElement('article');card.className='core-mini-card';
   const name=document.createElement('strong');name.textContent=item.name;
   const detail=document.createElement('p');detail.textContent=item.path;
   card.append(name,detail);projects.append(card);
  }
  if(!projects.childElementCount){const empty=document.createElement('p');empty.className='fine';empty.textContent='Belum ada proyek di workspace Core.';projects.append(empty);}
 }catch(error){status.textContent=error?.message||'Core Workspace belum dapat dimuat.';}
}
function resetCoreProjectConfirmation(){
 pendingCoreProject=null;$('#coreProjectConfirm').hidden=true;$('#coreProjectPrepare').hidden=false;
}
async function prepareCoreProject(event){
 event.preventDefault();const name=$('#coreProjectName').value.trim(),description=$('#coreProjectDescription').value.trim();
 if(!name)return;
 $('#coreProjectPrepare').disabled=true;$('#coreProjectStatus').textContent='Memvalidasi nama dan lokasi proyek…';
 try{
  const result=await desktop.corePrepareProject({name,description});
  if(result?.error)throw new Error(result.error);
  if(!result?.requiresConfirmation||!result?.confirmationToken)throw new Error('Core tidak mengembalikan token konfirmasi yang valid.');
  pendingCoreProject={name,description,token:result.confirmationToken};
  $('#coreProjectPrepare').hidden=true;$('#coreProjectConfirm').hidden=false;
  $('#coreProjectStatus').textContent='Konfirmasi: HumanALE akan membuat folder "'+name+'" dan README.md di workspace privat aplikasi. Tidak ada file lain yang akan diubah.';
 }catch(error){$('#coreProjectStatus').textContent=error?.message||'Tidak dapat menyiapkan proyek.';}
 finally{$('#coreProjectPrepare').disabled=false;}
}
async function confirmCoreProject(){
 if(!pendingCoreProject)return;
 const requested={...pendingCoreProject};$('#coreProjectConfirm').disabled=true;$('#coreProjectStatus').textContent='Membuat proyek setelah konfirmasi…';
 try{
  const result=await desktop.coreConfirmProject(requested.token);
  if(result?.error)throw new Error(result.error);
  if(!result?.created)throw new Error('Core belum mengonfirmasi pembuatan proyek.');
  $('#coreProjectStatus').textContent='Proyek "'+result.name+'" berhasil dibuat.';
  $('#coreProjectName').value='';$('#coreProjectDescription').value='';resetCoreProjectConfirmation();await loadHumanALEWorkspace();
 }catch(error){$('#coreProjectStatus').textContent=error?.message||'Pembuatan proyek gagal.';resetCoreProjectConfirmation();}
 finally{$('#coreProjectConfirm').disabled=false;}
}
async function loadAgents(){
 if(!desktop)return;
 const list=$('#agentList'),select=$('#agentSelect');
 list.replaceChildren();select.replaceChildren();$('#agentOutput').hidden=true;$('#agentRun').disabled=true;
 try{
  const data=await desktop.agents();latestAgentStatus=data;
  if(data?.error){$('#agentProject').textContent=data.error;return;}
  const blocker=workReadinessError(data);
  $('#agentProject').textContent=(blocker?'Mode Kerja diblokir: '+blocker:'Mode Kerja siap')+' · '+(data.projectRoot||'Folder proyek belum dipilih');
  for(const item of data.agents||[]){
   const card=document.createElement('article');card.className='agent-card';card.setAttribute('role','listitem');
   const head=document.createElement('div');head.className='agent-card-head';
   const title=document.createElement('strong');title.textContent=item.name;
   const state=document.createElement('span');state.className='agent-state';state.textContent=item.state;head.append(title,state);
   const method=document.createElement('small');method.textContent=item.method;
   const detail=document.createElement('p');detail.textContent=item.detail;
   const actions=document.createElement('div');actions.className='actions';
   const open=document.createElement('button');open.type='button';open.textContent='Dokumentasi ↗';
   open.onclick=async()=>{const result=await desktop.openAgent(item.id);if(result?.error)toast(result.error);};actions.append(open);
   if(['claude','codex','cursor','gemini'].includes(item.id)&&item.executable){
    const terminal=document.createElement('button');terminal.type='button';terminal.textContent='Open Terminal';
    terminal.onclick=()=>window.dudidamTerminalUI?.open(item.id);actions.append(terminal);
   }
   card.append(head,method,detail,actions);list.append(card);
   if(item.canRun){const option=document.createElement('option');option.value=item.id;option.textContent=item.name;select.append(option);}
  }
  if(!select.options.length){const option=document.createElement('option');option.textContent='Tidak ada CLI agent siap';option.disabled=true;select.append(option);}
  if(selectedDeveloperAgentId&&[...select.options].some(option=>option.value===selectedDeveloperAgentId&&!option.disabled))select.value=selectedDeveloperAgentId;
  syncAgentMode();
 }catch(error){latestAgentStatus=null;$('#agentProject').textContent=error?.message||'Status agent belum dapat diperiksa.';}
}
function syncAgentMode(){
 const id=$('#agentSelect').value,mode=$('#agentMode'),work=mode?.querySelector('option[value="work"]');
 const allowed=['humanale-orchestrator','github-copilot','codex','cursor','claude'].includes(id);
 if(work)work.disabled=!allowed;
 if(mode&&!allowed&&mode.value==='work')mode.value='analyze';
 const runnable=(latestAgentStatus?.agents||[]).some(agent=>agent.id===id&&agent.canRun===true);
 $('#agentRun').disabled=!runnable||(mode?.value==='work'&&Boolean(workReadinessError(latestAgentStatus)));
}
function setEvolutionVisual(mode='start'){
 if(panelOnly){panelChannel?.postMessage({type:'evolution',mode});return;}
 if(mode==='start'){avatar.setEvolving?.(true);state('EVOLVING · memperbaiki diri…');return;}
 if(mode==='complete'){avatar.completeEvolution?.();state('EVOLUTION COMPLETE · menstabilkan upgrade…');setTimeout(()=>{if(!busy&&!avatar.speaking&&!listening)state();},2200);return;}
 avatar.setEvolving?.(false);if(!busy&&!avatar.speaking&&!listening)state();
}
async function runDeveloperAgent(event){
 event.preventDefault();if(!desktop)return;
 const id=$('#agentSelect').value,prompt=$('#agentPrompt').value.trim(),mode=$('#agentMode').value;
 if(!id||!prompt)return;
 if(mode==='work'&&!['humanale-orchestrator','github-copilot','codex','cursor','claude'].includes(id)){toast('Mode Kerja hanya tersedia untuk HumanALE Orchestrator, GitHub Copilot, OpenAI Codex, Cursor, atau Claude Code.');return;}
 $('#agentRun').disabled=true;$('#agentOutput').hidden=false;
 $('#agentOutput').textContent=mode==='work'?'Agent sedang melanjutkan pekerjaan proyek…':'Agent sedang menganalisis…';
 let workSucceeded=false;
 if(mode==='work')setEvolutionVisual('start');
 try{
  if(mode==='work'){
   const status=await desktop.agents();latestAgentStatus=status;
   selectWorkAgent(status,aiProvider,id);
   if(!(status.agents||[]).some(agent=>agent.id===id&&agent.canRun&&WORK_AGENT_IDS.includes(id)))throw new Error('Executor yang dipilih belum siap. Periksa koneksi di Developer agents.');
  }
  selectedDeveloperAgentId=id;
  const payload=await createAgentTaskPayload({id,prompt,mode,prepareMemory:prepareEffectiveMemoryContext});
  const result=await desktop.runAgent(payload);
  if(result?.error)throw new Error(result.error);
  $('#agentOutput').textContent=result?.text||'Agent selesai tanpa output.';
  desktopMemory?.remember({
   type:'task',
   title:'Agent '+id+' · '+(mode==='work'?'mode kerja':'analisis'),
   summary:'Aktivitas agent selesai. Detail prompt dan output tidak disimpan otomatis.',
   tags:['agent',mode,'complete'],
   source:'desktop-agent'
  },{emit:false});
  updateDesktopMemoryContextUi();
  workSucceeded=hasAppliedWorkChanges(result);
 }catch(error){
  $('#agentOutput').textContent=error?.message||'Agent gagal dijalankan.';
  desktopMemory?.remember({
   type:'result',
   title:'Agent '+id+' · '+(mode==='work'?'mode kerja':'analisis'),
   summary:'Aktivitas agent gagal dan memerlukan tindak lanjut. Detail error mentah tidak disimpan otomatis.',
   tags:['agent',mode,'failed'],
   source:'desktop-agent'
  },{emit:false});
  updateDesktopMemoryContextUi();
 }finally{
  if(mode==='work')setEvolutionVisual(workSucceeded?'complete':'stop');
  syncAgentMode();
 }
}
async function chooseProjectFolder(){
 if(!desktop?.chooseProjectRoot)return;
 const button=$('#projectPick');button.disabled=true;
 try{
  const result=await desktop.chooseProjectRoot();
  if(result?.error){toast(result.error);return;}
  if(result?.canceled)return;
  toast(workReadinessError(result)||'Folder proyek siap untuk Mode Kerja.');
  await loadAgents();
 }catch(error){toast(error?.message||'Folder proyek belum dapat dipilih.');}
 finally{button.disabled=false;}
}
function buildProjectWorkPrompt(text){
 const context=history.slice(-6).map(item=>(item.role==='assistant'?'HUMANALE GOD ENGINE':'PENGGUNA')+': '+item.content).join('\n');
 const prompt='Pengguna secara eksplisit meminta perubahan proyek dari percakapan HumanALE god egine. Gunakan konteks berikut untuk memahami target visual/bug, lalu benar-benar edit file yang relevan di checkout proyek. Jangan hanya memberi rencana.\n\n'+(context?context+'\n':'')+'PENGGUNA SEKARANG: '+text+'\n\nSetelah mengedit, jalankan test yang relevan dan laporkan file yang diubah serta hasilnya.';
 return prompt.slice(-3900);
}
async function runProjectWork(text){
 const status=await desktop.agents();
 latestAgentStatus=status;
 let executor;
 try{executor=selectWorkAgent(status,aiProvider,selectedDeveloperAgentId);}
 catch(error){
  desktop.openPanel?.('agentDialog');
  throw error;
 }
 state(executor.name+' mengerjakan proyek…');$('#liveText').textContent=executor.name+' · Mode Kerja';
 const prompt=buildProjectWorkPrompt(text);
 try{
  const payload=await createAgentTaskPayload({id:executor.id,mode:'work',prompt});
  const result=await desktop.runAgent(payload);
  if(!result?.error)desktopMemory?.remember({
   type:'task',title:executor.name+' · mode kerja',
   summary:'Permintaan kerja agent selesai. Prompt dan output mentah tidak disimpan otomatis.',
   tags:['agent','work','complete'],source:'desktop-agent'
  },{emit:false});
  updateDesktopMemoryContextUi();
  return result;
 }catch(error){
  desktopMemory?.remember({
   type:'result',title:executor.name+' · mode kerja',
   summary:'Pekerjaan proyek melalui agent gagal dan memerlukan tindak lanjut.',
   tags:['agent','work','failed'],source:'desktop-agent'
  },{emit:false});
  updateDesktopMemoryContextUi();
  throw error;
 }
}
function setMicStatus(text){$('#micStatus').textContent=text;}
async function checkMicrophoneHealth(){
 if(!navigator.mediaDevices?.getUserMedia)return {ok:false,reason:'unsupported'};
 let stream;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
  const track=stream.getAudioTracks()[0];
  if(!track||track.readyState!=='live')return {ok:false,reason:'unavailable'};
  const settings=track.getSettings?.()||{};
  return {ok:true,label:track.label||'Mikrofon Windows',sampleRate:settings.sampleRate};
 }catch(error){
  const name=error?.name||'';
  if(name==='NotAllowedError'||name==='SecurityError')return {ok:false,reason:'denied'};
  if(name==='NotFoundError'||name==='DevicesNotFoundError')return {ok:false,reason:'missing'};
  return {ok:false,reason:'unavailable'};
 }finally{stream?.getTracks().forEach(track=>track.stop());}
}
function wakeReasonText(reason){return {denied:'ALE · izin mikrofon ditolak',missing:'ALE · mikrofon tidak ditemukan',unsupported:'ALE · wake mic tidak didukung',unavailable:'ALE · mikrofon tidak tersedia'}[reason]||'ALE · wake mic tidak tersedia';}
function suspendWakeListening(status='ALE · wake mic dijeda'){
 wakeStartGeneration++;
 clearTimeout(wakeRestartTimer);wakeRestartTimer=null;
 const current=wakeRecognition;wakeRecognition=null;wakeListening=false;
 if(current){try{current.abort();}catch{}}
 setWakeStatus(status,false);
}
function resumeWakeSoon(delay=900){
 clearTimeout(wakeRestartTimer);
 if(!wakeEnabled||wakeRetryBlocked||summoning||listening||ttsActive||document.hidden)return;
 wakeRestartTimer=setTimeout(()=>startWakeListening(),delay);
}
async function startWakeListening(){
 if(!wakeEnabled||wakeRetryBlocked||wakeRecognition||wakeListening||summoning||listening||ttsActive||document.hidden)return;
 if(!desktop){setWakeStatus('ALE · wake mic tersedia di Desktop',false);return;}
 if(!SR){setWakeStatus('ALE · SpeechRecognition tidak tersedia',false);return;}
 const generation=++wakeStartGeneration;
 if(!wakeHealthVerified){
  const health=await checkMicrophoneHealth();
  if(generation!==wakeStartGeneration||!wakeEnabled||wakeRetryBlocked||summoning||listening||ttsActive||document.hidden)return;
  if(!health.ok){setWakeStatus(wakeReasonText(health.reason),false);return;}
  wakeHealthVerified=true;
 }
 const current=new SR();wakeRecognition=current;current.lang='id-ID';current.interimResults=true;current.continuous=true;
 current.onstart=()=>{if(wakeRecognition!==current)return;wakeListening=true;setWakeStatus('ALE · wake mic aktif',true);};
 current.onresult=event=>{if(wakeRecognition!==current||!wakeEnabled)return;wakeNetworkFailures=0;let heard='';for(let i=event.resultIndex;i<event.results.length;i++)heard+=' '+event.results[i][0].transcript;if(containsAleWakeWord(heard))summonAle('voice');};
 current.onerror=event=>{
  if(wakeRecognition!==current)return;
  wakeRecognition=null;
  wakeListening=false;
  const error=event.error;
  if(error==='aborted')return;
  if(error==='not-allowed'||error==='service-not-allowed'){
   wakeRetryBlocked=true;
   setWakeStatus('ALE · izin wake mic ditolak',false);
   return;
  }
  if(error==='network'){
   wakeNetworkFailures++;
   if(wakeNetworkFailures>=2){
    wakeRetryBlocked=true;
    setWakeStatus('ALE · layanan wake tidak tersedia · tahan tombol 5',false);
    setMicStatus('Mikrofon terdeteksi, tetapi layanan SpeechRecognition Electron gagal terhubung. Wake ALE dijeda; gunakan Ctrl+Alt+5 dari aplikasi mana pun, atau tahan tombol 5 saat HumanALE god egine fokus.');
    return;
   }
   setWakeStatus('ALE · layanan wake gagal · mencoba sekali lagi…',false);
   resumeWakeSoon(5000);
   return;
  }
  if(error==='audio-capture'){
   wakeRetryBlocked=true;
   setWakeStatus('ALE · pengenal suara tidak dapat menangkap mikrofon',false);
   return;
  }
  setWakeStatus('ALE · wake mic mengulang…',false);
  resumeWakeSoon(error==='no-speech'?1800:5000);
 };
 current.onend=()=>{if(wakeRecognition!==current)return;wakeRecognition=null;wakeListening=false;syncListeningVisual();if(wakeEnabled&&!wakeRetryBlocked&&!summoning&&!listening&&!ttsActive)resumeWakeSoon(1200);};
 try{current.start();}catch{if(wakeRecognition===current)wakeRecognition=null;wakeListening=false;setWakeStatus('ALE · wake mic gagal dimulai',false);resumeWakeSoon(1800);}
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function activateAllEffects(){
 avatar.activateAllEffects?.(true);avatar.animate=true;avatar.track=true;avatar.setAccent?.('cyan');
 $('#animate').checked=true;$('#track').checked=true;$('#color').value='cyan';
 document.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed','true'));
}
function showAle(){
 if(panelOnly)return;
 ++transitionSerial;summoning=false;dismissing=false;
 document.body.classList.remove('summoning','dismissing');
 avatar.reveal?.();
 state('');
 setPassthrough(true);
 resumeWakeSoon(500);
}
async function summonAle(source='voice'){
 if(panelOnly){suspendWakeListening('ALE · dipanggil');panelChannel?.postMessage({type:'summon',source});return;}
 if(summoning)return;
 const transition=++transitionSerial;
 summoning=true;dismissing=false;
 document.body.classList.remove('dismissing');
 suspendWakeListening('ALE · dipanggil');stopListening(false);stopSpeech(false);stopReactiveAudio();
 document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
 document.body.classList.add('summoning');desktop?.center();setPassthrough(true);activateAllEffects();avatar.awaken?.(SUMMON_DURATION_MS);
 state(source==='keyboard'?'ALE · menyusun diri dari pusat layar…':'ALE · panggilan diterima · menyusun diri…');
 await wait(SUMMON_DURATION_MS);
 if(transition!==transitionSerial||!summoning)return;
 document.body.classList.remove('summoning');summoning=false;state('ALE siap · mendengarkan…');setPassthrough(true);
 await wait(180);
 if(transition!==transitionSerial||dismissing)return;
 await toggleMic({fromWake:true});
}
async function dismissAle(reason='hide'){
 if(dismissing)return;
 const transition=++transitionSerial;
 dismissing=true;summoning=false;
 document.body.classList.remove('summoning');
 suspendWakeListening('ALE · transisi penutupan');stopListening(false);stopSpeech(false);stopCamera();stopReactiveAudio();
 document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
 document.body.classList.add('dismissing');setPassthrough(true);avatar.dismiss?.(DISMISS_DURATION_MS);
 state('ALE · melebur menjadi aliran biner…');
 await wait(DISMISS_DURATION_MS);
 if(transition!==transitionSerial||!dismissing)return;
 document.body.classList.remove('dismissing');dismissing=false;state('');
 desktop?.finishDismiss?.(reason);
}
function stopListening(resumeWake=true){micProbeGeneration++;localCaptureGeneration++;micChecking=false;listening=false;syncListeningVisual();const current=recognition;recognition=null;if(current){try{current.abort();}catch{}}if(localRecorder?.state==='recording'){try{localRecorder.stop();}catch{}}localRecorder=null;localStream?.getTracks().forEach(track=>track.stop());localStream=null;clearTimeout(localTimer);localChunks=[];$('#mic').setAttribute('aria-pressed','false');$('#chatMic').setAttribute('aria-pressed','false');setChatMicLabel('Dikte suara');$('#liveText').textContent='';if(!busy&&!avatar.speaking)state();if(resumeWake)resumeWakeSoon();}
async function startLocalDictation(){
 localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
 const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime)throw new Error('Format rekaman lokal tidak tersedia.');
 const current=new MediaRecorder(localStream,{mimeType:mime}),generation=++localCaptureGeneration;
 localRecorder=current;localChunks=[];
 current.ondataavailable=event=>{if(generation===localCaptureGeneration&&event.data?.size)localChunks.push(event.data);};
 current.onstart=()=>{if(generation!==localCaptureGeneration)return;listening=true;syncListeningVisual();$('#mic').setAttribute('aria-pressed','true');$('#chatMic').setAttribute('aria-pressed','true');setChatMicLabel('Hentikan & kirim');setMicStatus('Mendengarkan Bahasa Indonesia secara lokal. Bicara hingga 12 detik.');state('Mendengarkan…');};
 current.onstop=async()=>{
  clearTimeout(localTimer);localStream?.getTracks().forEach(track=>track.stop());localStream=null;
  if(generation!==localCaptureGeneration)return;
  localRecorder=null;listening=false;syncListeningVisual();$('#mic').setAttribute('aria-pressed','false');$('#chatMic').setAttribute('aria-pressed','false');setChatMicLabel('Dikte suara');state('Mengenali ucapan Indonesia…');
  try{
   const blob=new Blob(localChunks,{type:mime});localChunks=[];
   if(!blob.size||blob.size>2600000)throw new Error('Rekaman kosong atau terlalu besar.');
   const audio=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Rekaman gagal dibaca.'));reader.readAsDataURL(blob);});
   if(generation!==localCaptureGeneration)return;
   const result=await desktop.transcribe({audio});
   if(generation!==localCaptureGeneration)return;
   if(result.error)throw new Error(result.error);
   setMicStatus('Ucapan Bahasa Indonesia dikenali secara lokal.');
   if(result.text)submit(result.text);
  }catch(error){const text=error.message||'Dikte lokal gagal.';setMicStatus(text);toast(text);resumeWakeSoon();}
  finally{if(generation===localCaptureGeneration&&!busy&&!avatar.speaking)state();}
 };
 current.start();localTimer=setTimeout(()=>{if(current.state==='recording')current.stop();},12000);
}
async function toggleMic(options={}){
 if(localRecorder?.state==='recording'){localRecorder.stop();return;}
 if(listening||micChecking||recognition){stopListening();return;}
 suspendWakeListening(options.fromWake?'ALE · perintah suara aktif':'ALE · wake mic dijeda untuk dikte');stopSpeech(false);state('Memeriksa mikrofon…');setMicStatus('Memeriksa perangkat dan izin mikrofon…');
 micChecking=true;syncListeningVisual();const generation=++micProbeGeneration;
 const health=await checkMicrophoneHealth();
 if(generation!==micProbeGeneration)return;
 micChecking=false;syncListeningVisual();
 if(document.hidden){stopListening(false);return;}
 if(!health.ok){
  const message={denied:'Izin mikrofon ditolak. Izinkan HumanALE god egine di pengaturan privasi Windows.',missing:'Perangkat mikrofon tidak ditemukan.',unsupported:'Akses mikrofon tidak didukung oleh runtime ini.',unavailable:'Mikrofon ada tetapi sedang dipakai atau tidak dapat dibuka.'}[health.reason];
  setMicStatus(message);state();toast(message);resumeWakeSoon();return;
 }
 if(desktop&&typeof MediaRecorder!=='undefined'){
  const local=await desktop.sttStatus();
  if(generation!==micProbeGeneration)return;
  if(local.configured){
   try{await startLocalDictation();return;}
   catch(error){stopListening(false);setMicStatus(error.message||'Dikte lokal gagal dimulai.');}
  }
 }
 if(!SR){const message='Mikrofon tersedia, tetapi pengenal ucapan belum siap. Pasang runtime dikte lokal atau gunakan teks.';setMicStatus(message);state();toast(message);resumeWakeSoon();return;}
 setMicStatus('Mikrofon siap · pengenal ucapan Indonesia dimulai.');
 const current=new SR();recognition=current;current.lang='id-ID';current.interimResults=true;current.continuous=false;
 current.onstart=()=>{if(recognition!==current)return;listening=true;syncListeningVisual();$('#mic').setAttribute('aria-pressed','true');$('#chatMic').setAttribute('aria-pressed','true');setChatMicLabel('Hentikan dikte');state('Mendengarkan…');};
 current.onresult=e=>{if(recognition!==current)return;let interim='';for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal){const text=e.results[i][0].transcript;setMicStatus('Ucapan dikenali.');stopListening();submit(text);return;}interim+=e.results[i][0].transcript;}$('#liveText').textContent=interim;};
 current.onerror=e=>{if(recognition!==current)return;const error=e.error;stopListening();if(error==='aborted')return;const message=error==='not-allowed'?'Izin pengenal ucapan ditolak.':error==='network'?'Mikrofon sehat, tetapi layanan pengenal ucapan tidak dapat dijangkau. Gunakan runtime dikte lokal atau teks.':error==='audio-capture'?'Pengenal ucapan tidak dapat mengambil audio dari mikrofon.':'Suara belum dapat dikenali. Coba lagi.';setMicStatus(message);toast(message);};
 current.onend=()=>{if(recognition===current)stopListening();};
 try{current.start();}catch{stopListening();const message='Pengenal ucapan gagal dimulai. Gunakan runtime dikte lokal atau teks.';setMicStatus(message);toast(message);resumeWakeSoon();}
}
function stopCamera(){cameraStream?.getTracks().forEach(t=>t.stop());cameraStream=null;$('#cameraVideo').srcObject=null;$('#cameraPreview').hidden=true;$('#camera').setAttribute('aria-pressed','false');naraDispatch('vision.stop');}
async function toggleCamera(){if(cameraPending)return;if(cameraStream){stopCamera();return;}cameraPending=true;$('#camera').disabled=true;try{cameraStream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480}},audio:false});if(document.hidden){stopCamera();return;}$('#cameraVideo').srcObject=cameraStream;await $('#cameraVideo').play();$('#cameraPreview').hidden=false;$('#camera').setAttribute('aria-pressed','true');naraDispatch('vision.frame',{activity:1,frameId:'camera-live'});}catch{stopCamera();toast('Kamera tidak tersedia atau izin ditolak.');}finally{cameraPending=false;$('#camera').disabled=false;}}
$('#look').onclick=()=>{if(['copilot','grok','claude','deepseek','askcodi'].includes(aiProvider)){toast('Foto belum diaktifkan untuk provider ini. Pilih ChatGPT, OpenAI API, atau Gemini untuk menjelaskan foto.');return;}if(!aiReady){toast('Provider AI yang dipilih belum terhubung.');return;}const v=$('#cameraVideo');if(!v.videoWidth)return;const c=document.createElement('canvas');c.width=640;c.height=Math.round(640*v.videoHeight/v.videoWidth);c.getContext('2d').drawImage(v,0,0,c.width,c.height);submit('Jelaskan foto kamera ini dalam bahasa Indonesia.',c.toDataURL('image/jpeg',.75));};
function setMode(mode){avatar.activateAllEffects?.(false);avatar.setMaterial?.(mode);document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));if(panelOnly)panelChannel?.postMessage({type:'mode',mode});}
function center(){offset={x:0,y:0};$('#avatarArea').style.translate='0px 0px';desktop?.center();}
const area=$('#avatarArea');
area.onpointerdown=e=>{if(transitioning()||e.button!==0)return;area.setPointerCapture(e.pointerId);drag={x:e.screenX,y:e.screenY,ox:offset.x,oy:offset.y,moved:false,lastX:e.screenX,lastY:e.screenY};};
area.onpointermove=e=>{const r=area.getBoundingClientRect(),pointer={x:Math.max(-1,Math.min(1,(e.clientX-r.left)/r.width*2-1)),y:Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height*2-1))};avatar.pointer=pointer;avatar.pointerActive=true;avatar.gazePointer=pointer;avatar.gazeActive=true;if(drag){if(Math.hypot(e.screenX-drag.x,e.screenY-drag.y)>4)drag.moved=true;if(drag.moved){if(desktop){desktop.move({dx:e.screenX-drag.lastX,dy:e.screenY-drag.lastY});}else{offset={x:Math.max(-innerWidth*.35,Math.min(innerWidth*.35,drag.ox+e.screenX-drag.x)),y:Math.max(-innerHeight*.35,Math.min(innerHeight*.35,drag.oy+e.screenY-drag.y))};area.style.translate=offset.x+'px '+offset.y+'px';}drag.lastX=e.screenX;drag.lastY=e.screenY;}}};
area.onpointerup=e=>{if(drag&&!drag.moved){const region=avatar.pickBrainRegion?.(e.clientX,e.clientY);if(region){avatar.selectBrainRegion?.(region);toast('NARA · '+region.replaceAll('_',' '));}else avatar.trigger('blink');}drag=null;if(area.hasPointerCapture(e.pointerId))area.releasePointerCapture(e.pointerId);};area.onpointercancel=()=>drag=null;area.onpointerleave=()=>{if(!drag){avatar.pointerActive=false;avatar.pointer={x:0,y:0};if(!desktop){avatar.gazeActive=false;avatar.gazePointer={x:0,y:0};}}};area.onwheel=e=>{e.preventDefault();const current=Number(avatar.zoomTarget)||1;applyBrainZoom(current*Math.exp(-Math.max(-120,Math.min(120,e.deltaY))*.0018));};area.oncontextmenu=e=>{e.preventDefault();showDialog('#controls');};area.ondblclick=()=>showDialog('#controls');
$('#androidSettingsToggle')?.addEventListener('click',()=>showDialog('#controls'));
$('#reveal').onclick=()=>showDialog('#controls');$('#chat').onclick=()=>showDialog('#chatDialog');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>panelOnly?desktop.closePanel():b.closest('dialog').close());document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{avatar.trigger(b.dataset.action);if(panelOnly)panelChannel?.postMessage({type:'action',action:b.dataset.action});});document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
$('#avatarSize').oninput=e=>applyAvatarSize(e.target.value);
$('#brainZoom').oninput=e=>applyBrainZoom(e.target.value);
$('#brainNodeClose').onclick=()=>{$('#brainNodeInfo').hidden=true;};
$('#panelZoom').oninput=e=>applyPanelZoom(e.target.value);
$('#panelOpacity').oninput=e=>applyPanelTransparency(e.target.value);
$('#track').onchange=e=>{avatar.track=e.target.checked;if(panelOnly)panelChannel?.postMessage({type:'setting',name:'track',value:avatar.track});};
$('#animate').checked=avatar.animate;
$('#animate').onchange=e=>{avatar.animate=e.target.checked;if(panelOnly)panelChannel?.postMessage({type:'setting',name:'animate',value:avatar.animate});};
$('#color').onchange=e=>{avatar.setAccent?.(e.target.value);if(panelOnly)panelChannel?.postMessage({type:'setting',name:'color',value:e.target.value});};
$('#environment').onchange=e=>{avatar.setEnvironment(e.target.value);if(panelOnly)panelChannel?.postMessage({type:'setting',name:'environment',value:e.target.value});};
$('#speakSetting').onchange=e=>{voice=e.target.checked;if(!voice){naraVoiceQueue=[];stopSpeech();}};
$('#voiceTest')?.addEventListener('click',()=>{voice=true;$('#speakSetting').checked=true;speak('Saya HumanALE. Suara saya kini lebih berat, tegas, dan jelas. Saya berbicara perlahan, agar setiap kata mudah dipahami.',{source:'test'});});
$('#voiceSelect').disabled=true;
$('#voiceStyle').value=voiceStyle;
$('#voiceStyle').disabled=true;
$('#emotion').value=emotionChoice==='auto'||emotions.includes(emotionChoice)?emotionChoice:'auto';
$('#emotion').onchange=e=>{emotionChoice=e.target.value;if(desktop)localStorage.setItem('dudidam-emotion',emotionChoice);applyEmotion(emotionChoice==='auto'?'neutral':emotionChoice);if(panelOnly)panelChannel?.postMessage({type:'emotion-choice',value:emotionChoice});};
applyEmotion(emotionChoice==='auto'?'neutral':emotionChoice,false);
$('#mic').onclick=$('#chatMic').onclick=()=>toggleMic();
function changeWakeEnabled(enabled){wakeEnabled=Boolean(enabled);if(desktop&&!panelOnly)localStorage.setItem('dudidam-wake-enabled',String(wakeEnabled));if(wakeEnabled){wakeRetryBlocked=false;wakeNetworkFailures=0;wakeHealthVerified=false;setWakeStatus('ALE · menyalakan wake mic…',false);startWakeListening();}else suspendWakeListening('ALE · wake mic nonaktif');}
$('#wakeToggle').onchange=e=>{if(panelOnly){panelChannel?.postMessage({type:'wake-toggle',enabled:e.target.checked});return;}changeWakeEnabled(e.target.checked);};
$('#camera').onclick=toggleCamera;
$('#center').onclick=center;
$('#refreshStatus').onclick=()=>{checkConversationEngine();refreshCloudMemoryStatus();};
if(isAndroidApp){
 $('#providerRow').hidden=false;$('#androidOpenCodeSettings').hidden=false;$('#provider').value=aiProvider==='copilot'?'copilot':'chatgpt';
 $('#openCodeBaseUrl').value=localStorage.getItem('humanale-opencode-url')||'http://127.0.0.1:4096';
 $('#openCodePassword').value='';
 $('#openCodeCheck').onclick=async()=>{const value=$('#openCodePassword').value;if(value&&androidSecureStore){await androidSecureStore.set({key:'opencode.server.password',value});$('#openCodePassword').value='';}await checkAndroidOpenCode();};
 $('#githubConnect').onclick=async()=>{try{await connectAndroidIntegration('github');}catch(error){toast(error?.message||'Integrasi GitHub belum tersedia pada OpenCode ini.');}};
 $('#openCodeBaseUrl').addEventListener('change',()=>localStorage.setItem('humanale-opencode-url',$('#openCodeBaseUrl').value.trim()));
}
$('#provider').onchange=e=>{aiProvider=['chatgpt','copilot',...apiProviders].includes(e.target.value)?e.target.value:'chatgpt';localStorage.setItem('dudidam-provider',aiProvider);history=[];stopCamera();setPersona(aiProvider);checkAI();};
$('#conversationEngine').value=localStorage.getItem('dudidam-conversation-engine')==='core'?'core':'provider';
async function checkConversationEngine(){
 if($('#conversationEngine').value!=='core'){checkAI();return;}
 if(!desktop){$('#aiStatus').textContent='HumanALE Core tersedia di Desktop';$('#apiDetail').textContent='Buka aplikasi desktop untuk menggunakan Autonomous Core.';return;}
 try{
  const data=await desktop.coreStatus();
  if(data?.error)throw new Error(data.error);
  $('#aiStatus').textContent='HumanALE Core · '+(data.mode==='provider-connected'?'model terhubung':'mode lokal aktif');
  $('#apiDetail').textContent='Percakapan diproses oleh Core HumanALE. Memori lokal tersimpan di data aplikasi desktop.';
  $('#chatNote').textContent=data.mode==='provider-connected'?'HumanALE Autonomous Core · model endpoint terkonfigurasi.':'HumanALE Autonomous Core · fallback lokal aktif; konfigurasi endpoint model untuk penalaran bahasa penuh.';
  $('#login').hidden=true;$('#chatgptLink').hidden=true;$('#camera').disabled=true;
  $('#personaBadge').textContent='HUMANALE AUTONOMOUS CORE';
 }catch(error){
  $('#aiStatus').textContent='HumanALE Core · belum siap';
  $('#apiDetail').textContent=error?.message||'Core belum dapat diakses.';
 }
}
$('#conversationEngine').onchange=()=>{localStorage.setItem('dudidam-conversation-engine',$('#conversationEngine').value);history=[];stopCamera();if($('#conversationEngine').value==='core')checkConversationEngine();else{setPersona(aiProvider);checkAI();}};

$('#agentHub').onclick=async()=>{if(!desktop)return;showDialog('#agentDialog');await Promise.all([loadAgents(),loadHumanALEWorkspace()]);};
$('#agentRefresh').onclick=loadAgents;
$('#coreWorkspaceRefresh').onclick=loadHumanALEWorkspace;
$('#coreProjectForm').onsubmit=prepareCoreProject;
$('#coreProjectConfirm').onclick=confirmCoreProject;
$('#coreProjectName').addEventListener('input',resetCoreProjectConfirmation);
$('#coreProjectDescription').addEventListener('input',resetCoreProjectConfirmation);
$('#projectPick').onclick=chooseProjectFolder;
$('#agentSelect').onchange=()=>{selectedDeveloperAgentId=$('#agentSelect').value;syncAgentMode();};
$('#agentMode').onchange=syncAgentMode;
$('#agentForm').onsubmit=runDeveloperAgent;
$('#audioMic').onclick=startMicrophoneVisual;$('#systemAudio').onclick=startSystemAudio;$('#stopAudio').onclick=stopReactiveAudio;$('#musicFile').onchange=e=>playMusic(e.target.files?.[0]);$('#musicPlayer').onended=stopReactiveAudio;
$('#popup').onclick=()=>{const pop=window.open(location.origin+'/?popup=1','dudidam-presence','popup=yes,width=420,height=480,left='+Math.round((screen.width-420)/2)+',top='+Math.round((screen.height-480)/2));if(!pop)toast('Browser memblokir pop-up. Izinkan pop-up untuk situs ini.');else toast('Widget pop-up dibuka dengan permukaan transparan. Transparansi hingga menembus desktop tersedia di HumanALE god egine Desktop.');};
$('#login').onclick=async()=>{if(isAndroidApp){$('#login').disabled=true;try{const secret=$('#openCodePassword')?.value||'';if(secret&&androidSecureStore){await androidSecureStore.set({key:'opencode.server.password',value:secret});$('#openCodePassword').value='';}await connectAndroidSelectedProvider();}catch(error){toast(error?.message||'Login provider belum selesai.');}finally{$('#login').disabled=false;}return;}if(!desktop){toast('Login model hanya tersedia setelah backend terhubung.');return;}$('#login').disabled=true;try{const r=await (aiProvider==='copilot'?desktop.loginCopilot():desktop.login());if(r.error)toast(r.error);else toast('Login selesai.');await checkAI();}catch{toast('Login belum selesai. Coba lagi.');}finally{$('#login').disabled=false;}};
$('#clickThrough').onclick=()=>{document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());desktop?.passthroughLock(true);toast('Tembus klik penuh aktif. Matikan dari ikon HumanALE god egine di tray Windows.');};$('#minimize').onclick=()=>panelOnly?desktop.closePanel():dismissAle('hide');$('#closeApp').onclick=()=>panelOnly?desktop.closePanel():dismissAle('hide');
$('#memoryContextMode')?.addEventListener('change',()=>{desktopContextBridge?.setMode($('#memoryContextMode').value);updateDesktopMemoryContextUi();toast('Memory context: '+$('#memoryContextMode').selectedOptions[0].textContent+'.');});
$('#memoryContextSource')?.addEventListener('change',async()=>{
 const source=setMemorySource($('#memoryContextSource').value);
 if(source==='cloud')await refreshCloudMemoryStatus();
 updateDesktopMemoryContextUi();
 toast('Sumber memory: '+(source==='cloud'?'NARA Cloud':'Lokal')+'.');
});
$('#cloudMemoryLogin')?.addEventListener('click',async()=>{
 const result=await desktop?.cloudLogin?.();
 if(result?.error){toast('NARA Cloud: '+result.error);return;}
 toast('Window login NARA Cloud dibuka.');
});
$('#cloudMemoryRefresh')?.addEventListener('click',async()=>{
 await refreshCloudMemoryStatus();
 toast(cloudMemoryState.available?'NARA Cloud terhubung.':'Status NARA Cloud diperbarui.');
});
$('#chatForm').onsubmit=e=>{e.preventDefault();const text=$('#prompt').value.trim();if(text&&!busy){$('#prompt').value='';submit(text);}};let composing=false;$('#prompt').oncompositionstart=()=>{composing=true;};$('#prompt').oncompositionend=()=>{composing=false;};$('#prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!composing){e.preventDefault();$('#chatForm').requestSubmit();}};$('#clear').onclick=()=>{if(busy)return;history=[];$('#messages').replaceChildren();$('#bubble').hidden=true;stopSpeech();};$('#conversationSettings').onclick=()=>showDialog('#controls');
$('#chatDialog').addEventListener('close',()=>{stopCamera();setPassthrough(true);syncPanelViewportFromDialogs();if(document.documentElement.classList.contains('stage-surface')&&!document.hidden&&!transitioning())requestAnimationFrame(()=>{if(!$('#chatDialog').open&&!transitioning())$('#chatDialog').show();});});
$('#controls').addEventListener('close',()=>{setPassthrough(true);syncPanelViewportFromDialogs();});
$('#agentDialog').addEventListener('close',()=>{setPassthrough(true);syncPanelViewportFromDialogs();});
$('#avatarStudio').addEventListener('close',()=>{setPassthrough(true);syncPanelViewportFromDialogs();});
document.addEventListener('mousemove',syncPassthrough,{passive:true});
document.addEventListener('mouseleave',()=>setPassthrough(true));
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){stopSpeech();stopListening();$('#bubble').hidden=true;return;}
 if(e.target.matches('input,textarea,select')||e.ctrlKey||e.metaKey||e.altKey)return;
 const key=e.key.toLowerCase();
 if(key==='5'){e.preventDefault();if(e.repeat||hold5Timer||transitioning())return;hold5Fired=false;hold5Timer=setTimeout(()=>{hold5Timer=null;hold5Fired=true;summonAle('keyboard');},HOLD_TO_SUMMON_MS);return;}
 const stageDockOpen=document.documentElement.classList.contains('stage-surface')&&$('#chatDialog')?.open;
 if(e.repeat||(document.querySelector('dialog[open]:not(#chatDialog)')||(!stageDockOpen&&document.querySelector('dialog[open]')))||transitioning())return;
 const actions={b:'blink',n:'nod',g:'shake'};if(actions[key])avatar.trigger(actions[key]);else if(key==='h'){e.preventDefault();showDialog('#controls');}else if(key==='enter'){e.preventDefault();showDialog('#chatDialog');}else if(key==='m')toggleMic();else if(key==='r')center();else if(['1','2','3','4'].includes(key))setMode(['mixed','matrix','statistics','abstract'][Number(key)-1]);
});
document.addEventListener('keyup',e=>{if(e.key!=='5'||!hold5Timer&&!hold5Fired)return;clearTimeout(hold5Timer);hold5Timer=null;if(!hold5Fired&&!transitioning())setMode('neural');hold5Fired=false;});
function cancelHold5(){clearTimeout(hold5Timer);hold5Timer=null;hold5Fired=false;}
window.addEventListener('blur',cancelHold5);
if(panelChannel)panelChannel.onmessage=event=>{
 const data=event.data||{};
 if(handleHumanALEVisualTestMessage(data))return;
 if(humanaleVisualStudio.handleMessage(data))return;
 if(avatarStudio.handleMessage(data))return;
 if(data.type==='message'){message(String(data.text||''),data.role==='user'?'user':'assistant',false,false);return;}
 if(data.type==='speech-busy'&&!panelOnly){remoteSpeechBusy=Boolean(data.busy);if(!remoteSpeechBusy)scheduleNaraVoiceDrain();return;}
 if(data.type==='history'){history=Array.isArray(data.history)?data.history.slice(-10):[];return;}
 if(data.type==='persona'&&!panelOnly){aiProvider=data.provider;setPersona(aiProvider);$('#provider').value=aiProvider;return;}
 if(data.type==='speech-level'&&!panelOnly){remoteSpeechEnergy=Number(data.level)||0;syncFaceAudio();return;}
 if(data.type==='ear-spectrum'&&!panelOnly){avatar.setEarSpectrum(data.bands);return;}
 if(data.type==='emotion-choice'&&!panelOnly){emotionChoice=data.value==='auto'||emotions.includes(data.value)?data.value:'auto';$('#emotion').value=emotionChoice;return;}
 if(data.type==='evolution'&&!panelOnly){setEvolutionVisual(data.mode==='complete'?'complete':data.mode==='start'?'start':'stop');return;}
 if(data.type==='wake-status'&&panelOnly){wakeEnabled=Boolean(data.enabled);setWakeStatus(String(data.text||''),Boolean(data.active));return;}
 if(data.type==='panel-ready'&&!panelOnly){setWakeStatus($('#wakeIndicator').textContent,$('#wakeIndicator').dataset.active==='true');setPersona(aiProvider);panelChannel?.postMessage({type:'setting',name:'brainZoom',value:avatar.zoomTarget||1});panelChannel?.postMessage(avatarStudio.syncPayload());refreshNaraSkillSnapshot(false).catch(()=>{}).finally(()=>panelChannel?.postMessage(humanaleVisualStudio.syncPayload()));return;}
 if(panelOnly)return;
 if(data.type==='avatar-size'){applyAvatarSize(data.size);return;}
 if(data.type==='mode'){setMode(data.mode);return;}
 if(data.type==='action'){avatar.trigger(data.action);return;}
 if(data.type==='summon'){summonAle(data.source);return;}
 if(data.type==='wake-toggle'){changeWakeEnabled(data.enabled);return;}
 if(data.type==='setting'){
  if(data.name==='track')avatar.track=Boolean(data.value);
  if(data.name==='animate')avatar.animate=Boolean(data.value);
  if(data.name==='color'&&typeof data.value==='string')avatar.setAccent?.(data.value);
  if(data.name==='environment'&&typeof data.value==='string')avatar.setEnvironment(data.value);
  if(data.name==='brainZoom')applyBrainZoom(data.value,false);
  if(data.name==='emotion')applyEmotion(data.value,false);
 }
};
if(!panelOnly){
 desktop?.onShow?.(showAle);
 desktop?.onSummon?.(()=>summonAle('global-hotkey'));
 desktop?.onDismiss?.(reason=>dismissAle(reason));
 desktop?.onNaraVoice?.(cue=>enqueueNaraVoice(cue));
 desktop?.onNaraState?.(snapshot=>syncNaraBrainState(snapshot));
 if(desktop?.naraSkillSnapshot)refreshNaraSkillSnapshot(false).catch(()=>{});
 desktop?.onRuntimeState?.(runtime=>syncHumanALERuntime(runtime));
 if(desktop?.naraSnapshot)desktop.naraSnapshot().then(result=>{
  if(result?.state)syncNaraBrainState(result.state);
  if(result?.runtime)syncHumanALERuntime(result.runtime);
 }).catch(()=>{});
 if(desktop?.runtimeSnapshot)desktop.runtimeSnapshot().then(result=>{
  if(result?.runtime)syncHumanALERuntime(result.runtime);
 }).catch(()=>{});
 desktop?.onGlobalPointer?.(point=>{if(!point||drag)return;avatar.gazePointer={x:Math.max(-1,Math.min(1,Number(point.x)||0)),y:Math.max(-1,Math.min(1,Number(point.y)||0))};avatar.gazeActive=true;});
 desktop?.onBackdrop?.(grid=>avatar.setBackdrop?.(grid));
}
if(panelOnly){
 desktop.onPanelView?.(async view=>{showDialog('#'+view);if(view==='agentDialog')await loadAgents();});
 panelChannel?.postMessage({type:'panel-ready'});
 const initial=params.get('panel');
 if(['controls','avatarStudio','humanaleVisualStudio','chatDialog','agentDialog','terminalDialog'].includes(initial))requestAnimationFrame(()=>showDialog('#'+initial));
}
document.querySelectorAll('dialog').forEach(dialog=>{if(!(dialog.id==='chatDialog'&&document.documentElement.classList.contains('stage-surface')))enableDialogDrag(dialog);});window.addEventListener('resize',()=>{document.querySelectorAll('dialog[open]').forEach(dialog=>{if(!(dialog.id==='chatDialog'&&document.documentElement.classList.contains('stage-surface')))clampDialog(dialog);});avatar.resize?.();});
window.dudidamAvatar=Object.freeze({
 setAvatarState:value=>{avatar.setState?.(value);assistantPopup.setStatus(value);},
 setAvatarAudioLevel:value=>avatar.setAudioLevel?.(value),
 setAvatarEmotion:value=>avatar.setEmotion?.(value),
 setAvatarTheme:value=>applyVisualTheme(value),
 pulseAvatar:()=>avatar.pulse?.(),
 triggerAvatarGlitch:()=>avatar.triggerGlitch?.(),
 getAvatarStudioProfile:()=>avatar.getStudioProfile?.()||null,
 getAvatarStudioMaterial:()=>avatar.mode||'mixed',
 getNaraHumanALEPolicy:()=>avatar.naraPolicy?{...avatar.naraPolicy}:null,
 showAssistantPopup:()=>assistantPopup.show(),
 hideAssistantPopup:()=>assistantPopup.hide(),
 toggleAssistantPopup:()=>assistantPopup.toggleVisibility()
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){setPassthrough(true);suspendWakeListening('ALE · wake mic dijeda');stopListening(false);stopSpeech(false);stopCamera();stopReactiveAudio();}else resumeWakeSoon(500);});
window.addEventListener('pagehide',()=>{setPassthrough(true);wakeEnabled=false;suspendWakeListening('ALE · wake mic berhenti');stopListening(false);stopSpeech(false);stopCamera();stopReactiveAudio();assistantPopup.destroy?.();avatar.destroy?.();themeObserver.disconnect();systemThemeQuery.removeEventListener?.('change',syncSystemTheme);});
applyBrainZoom(1,false);refreshIndonesianVoices();if(window.speechSynthesis){speechSynthesis.addEventListener?.('voiceschanged',refreshIndonesianVoices);}if(desktop)setPassthrough(true);setPersona(aiProvider);if(desktop&&$('#conversationEngine').value==='core')checkConversationEngine();else checkAI();if(desktop){refreshCloudMemoryStatus();setWakeStatus(!SR?'ALE · SpeechRecognition tidak tersedia':wakeEnabled?'ALE · menyalakan wake mic…':'ALE · wake mic nonaktif',false);if(wakeEnabled)startWakeListening();}
