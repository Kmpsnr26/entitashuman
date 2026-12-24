import {isExplicitProjectWorkRequest} from './work-intent.js';

// Keep ordinary conversation on the existing provider. Only explicit work
// requests or a user-selected work mode enter the desktop execution runtime.
export function isNaraDesktopWorkIntent(text=''){
 const value=String(text).toLowerCase().replace(/\s+/g,' ').trim();
 if(isExplicitProjectWorkRequest(value))return true;
 if(/^(?:(?:tolong|bantu|coba|silakan)\s+)?(?:klik|ketik|tekan|fokuskan|click|type|press|focus)\s+\S/.test(value))return true;
 return /^(?:(?:tolong|bantu|coba|silakan)\s+)?(?:jalankan|kerjakan|buka|tutup|fokus|tampilkan|ambil|lihat|periksa|kontrol|kendalikan|control|open|close|take|run)\b/.test(value)
  && /\b(?:windows|desktop|layar|screen|jendela|window|aplikasi|application|app|notepad|kalkulator|calculator|explorer|tombol|mouse|keyboard|papan ketik|proyek|project|tugas|npm|terminal|file|berkas|folder)\b/.test(value);
}

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const errorText=value=>typeof value==='string'?value:value?.message||'NARA gagal memproses tugas.';

export function createNaraConversationUI({bridge,root=document,storage=globalThis.localStorage}={}){
 if(!bridge?.status||!bridge?.run||!bridge?.job||!bridge?.approve)return null;
 const dialog=root.querySelector('#chatDialog');
 const form=root.querySelector('#chatForm');
 if(!dialog||!form)return null;
 const controls=root.createElement('div');
 controls.className='nara-conversation-controls';
 const label=root.createElement('label');
 label.htmlFor='naraConversationMode';
 label.textContent='NARA Core';
 const mode=root.createElement('select');
 mode.id='naraConversationMode';
 mode.setAttribute('aria-label','Mode NARA Core');
 for(const [value,title] of [['auto','Otomatis'],['work','Kerja'],['chat','Percakapan biasa']]){
  const option=root.createElement('option');
  option.value=value;option.textContent=title;mode.append(option);
 }
 const key='humanale.nara.conversation-mode.v1';
 try{const saved=storage?.getItem(key);if(['auto','work','chat'].includes(saved))mode.value=saved;}catch{}
 mode.addEventListener('change',()=>{try{storage?.setItem(key,mode.value);}catch{}});
 const status=root.createElement('span');
 status.className='nara-conversation-status';
 status.setAttribute('role','status');
 status.textContent='Memeriksa…';
 const cancel=root.createElement('button');
 cancel.type='button';cancel.textContent='Batalkan tugas';cancel.hidden=true;
 let activeJob=null;
 cancel.addEventListener('click',async()=>{
  if(!activeJob||!bridge.cancel)return;
  cancel.disabled=true;status.textContent='Membatalkan…';
  try{
   const result=await bridge.cancel(activeJob);
   if(result?.error)throw new Error(result.error);
  }catch(error){status.textContent=errorText(error);cancel.disabled=false;}
 });
 controls.append(label,mode,status,cancel);
 form.before(controls);

 const approval=root.createElement('section');
 approval.className='nara-conversation-approval';
 approval.hidden=true;
 approval.setAttribute('aria-label','Persetujuan tindakan NARA');
 approval.setAttribute('aria-live','polite');
 form.before(approval);
 let availability;
 function refreshStatus(){return Promise.resolve().then(()=>bridge.status()).then(result=>{
  availability=result;
  status.textContent=result?.available===false?'Belum tersedia':'Siap';
  if(result?.available===false)status.textContent=result.error||'Belum tersedia';
  return result;
 }).catch(error=>{
  availability={available:false,error:errorText(error)};
  status.textContent='Tidak terhubung';
  return availability;
 });}
 const ready=refreshStatus();

 function clearApproval(){
  approval.replaceChildren();
  approval.hidden=true;
 }
 function showApproval(job,pending){
  clearApproval();
  const title=root.createElement('strong');
  title.textContent='NARA meminta persetujuan · '+(pending.name||'Tindakan');
  const details=root.createElement('pre');
  try{details.textContent=JSON.stringify(pending.args??{},null,2);}catch{details.textContent='Argumen tidak dapat ditampilkan.';}
  const actions=root.createElement('div');
  actions.className='nara-conversation-approval-actions';
  const feedback=root.createElement('span');
  feedback.setAttribute('role','status');
  for(const [title,allowed] of [['Setujui',true],['Tolak',false]]){
   const button=root.createElement('button');
   button.type='button';button.textContent=title;
   button.addEventListener('click',async()=>{
    for(const item of actions.querySelectorAll('button'))item.disabled=true;
    feedback.textContent='Mengirim keputusan…';
    try{
     const result=await bridge.approve({id:job.id,approvalId:pending.id,allowed});
     if(result?.error)throw new Error(result.error);
     feedback.textContent=allowed?'Disetujui.':'Ditolak.';
    }catch(error){
     feedback.textContent=errorText(error);
     for(const item of actions.querySelectorAll('button'))item.disabled=false;
    }
   });
   actions.append(button);
  }
  approval.append(title,details,actions,feedback);
  approval.hidden=false;
 }

 return {
  ready,
  shouldHandle(text){return mode.value==='work'||(mode.value==='auto'&&isNaraDesktopWorkIntent(text));},
  chatOnly(){return mode.value==='chat';},
  async run({text,provider,history=[],modelId='',agentId='',followDefaults=true},onProgress=()=>{}){
   let current=availability||await ready;
   if(current?.available===false)current=await refreshStatus();
   if(current?.available===false)throw new Error(current.error||'NARA Core belum tersedia di desktop.');
   mode.disabled=true;
   let shown='';
   try{
    let job=await bridge.run({text,mode:'work',provider,history,modelId,agentId,followDefaults});
    for(;;){
     if(!job||job.error||job.state==='error'||job.state==='failed')throw new Error(errorText(job?.error));
     activeJob=job.id||null;
     cancel.hidden=!bridge.cancel||!activeJob;
     if(job.pending&&job.pending.id!==shown){
      shown=job.pending.id;
      showApproval(job,job.pending);
     }else if(!job.pending&&shown){
      shown='';clearApproval();
     }
     onProgress(job);
     if(['done','completed','complete','cancelled','canceled'].includes(job.state)){
      if(['cancelled','canceled'].includes(job.state))throw new Error('Tugas NARA dibatalkan.');
      return typeof job.result==='string'?job.result:job.result?.text||'Tugas NARA selesai tanpa output teks.';
     }
     if(!job.id)throw new Error('ID tugas NARA tidak tersedia.');
     await delay(700);
     job=await bridge.job(job.id);
    }
   }finally{activeJob=null;cancel.hidden=true;cancel.disabled=false;mode.disabled=false;clearApproval();
    status.textContent=availability?.available===false?'Belum tersedia':'Siap';}
  }
 };
}
