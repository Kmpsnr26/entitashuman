export const WORK_AGENT_IDS=Object.freeze(['humanale-orchestrator','github-copilot','codex','cursor','claude']);

export function workReadinessError(status={}){
 if(status?.error)return String(status.error);
 if(status?.workReady===true&&status?.workReadiness?.ready!==false)return '';
 return String(status?.workReadiness?.error||status?.workBlockReason||
  (status?.projectRootReady===false
   ?'Folder proyek belum dipilih atau tidak dapat diakses. Pilih checkout Git melalui Developer agents.'
   :'Kesiapan Mode Kerja belum terverifikasi. Periksa koneksi di Developer agents untuk melihat branch, perubahan lokal, dan batas keamanan.'));
}

export function selectWorkAgent(status={},provider='chatgpt',selectedId=''){
 const blocker=workReadinessError(status);
 if(blocker)throw new Error(blocker);
 const available=new Map((status.agents||[]).filter(agent=>agent?.canRun===true&&WORK_AGENT_IDS.includes(agent.id)).map(agent=>[agent.id,agent]));
 const preferred=provider==='copilot'?'github-copilot':provider==='chatgpt'?'humanale-orchestrator':'';
 for(const id of [selectedId,preferred,'humanale-orchestrator',...WORK_AGENT_IDS]){
  if(available.has(id))return available.get(id);
 }
 throw new Error('Tidak ada executor CLI yang siap untuk Mode Kerja. Buka Developer agents, periksa koneksi, lalu login ke executor yang tersedia.');
}

export async function createAgentTaskPayload({id,prompt,mode='analyze',allowExternalData=false,prepareMemory=async()=>null}={}){
 const payload={id,prompt,mode:mode==='work'?'work':'analyze'};
 if(id==='opencode'){
  if(payload.mode!=='analyze')throw new Error('OpenCode hanya tersedia untuk Analisis read-only.');
  if(allowExternalData!==true)throw new Error('Persetujuan pengiriman data OpenCode wajib diberikan untuk setiap tugas.');
  payload.allowExternalData=true;
 }
 // Worker memory remains behind the trusted maintenance boundary. Analysis may
 // receive the user-approved context packet; work must not even prepare one.
 // OpenCode deliberately receives no HumanALE memory packet; only its prompt and
 // project files can be shared after the separate per-task consent above.
 if(payload.mode==='analyze')payload.memoryContext=id==='opencode'?null:await prepareMemory(prompt,'planner');
 return payload;
}

export function hasAppliedWorkChanges(result={}){
 return !result?.error&&result?.mode==='work'&&Number.isSafeInteger(result?.maintenance?.changedFiles)&&result.maintenance.changedFiles>0;
}
