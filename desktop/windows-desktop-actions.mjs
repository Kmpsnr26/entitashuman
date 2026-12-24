import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const bridgePath=fileURLToPath(new URL('./windows-desktop-bridge.ps1',import.meta.url));
const keyNames=new Set([
  'ENTER','TAB','ESC','SPACE','BACKSPACE','DELETE','HOME','END','PAGEUP','PAGEDOWN',
  'UP','DOWN','LEFT','RIGHT',
  ...Array.from({length:12},(_,i)=>'F'+(i+1)),
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
]);
const modifiers=new Set(['CTRL','ALT','SHIFT','WIN']);
const schema=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const string=(description,extra={})=>({type:'string',description,...extra});
const integer=(description,extra={})=>({type:'integer',description,...extra});

export function desktopStatus(platform=process.platform){
  return {available:platform==='win32',platform,description:platform==='win32'
    ?'Kontrol desktop Windows tersedia pada sesi interaktif.'
    :'Kontrol desktop memerlukan Windows.'};
}

export function desktopActionTimeout(action,args={}){
  if(action!=='desktop_type'||typeof args.text!=='string')return 30000;
  const typingMs=Array.from(args.text).reduce((total,ch)=>total+(ch.length===2?100:10),0);
  return Math.min(120000,Math.max(30000,10000+typingMs));
}

export function validateDesktopAction(action,args={}){
  if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Argumen desktop harus berupa objek.');
  const keys=Object.keys(args);
  const only=allowed=>{
    if(keys.some(key=>!allowed.includes(key)))throw new Error('Argumen desktop tidak dikenal.');
  };
  if(['desktop_info','desktop_windows','desktop_screenshot'].includes(action)){only([]);return {};}
  if(action==='desktop_click'){
    only(['x','y','button','count']);
    if(!Number.isSafeInteger(args.x)||!Number.isSafeInteger(args.y)||
      Math.abs(args.x)>100000||Math.abs(args.y)>100000)throw new Error('Koordinat desktop tidak valid.');
    const button=args.button??'left',count=args.count??1;
    if(!['left','right','middle'].includes(button)||![1,2].includes(count))throw new Error('Tombol atau jumlah klik tidak valid.');
    return {x:args.x,y:args.y,button,count};
  }
  if(action==='desktop_type'){
    only(['text']);
    if(typeof args.text!=='string'||!args.text.length||args.text.length>2000||/[\u0000-\u001f\u007f]/.test(args.text))
      throw new Error('Teks harus 1–2000 karakter tanpa karakter kontrol. Gunakan desktop_key untuk Enter atau Tab.');
    return {text:args.text};
  }
  if(action==='desktop_key'){
    only(['key','modifiers']);
    const key=String(args.key||'').toUpperCase();
    const mods=args.modifiers??[];
    if(!keyNames.has(key)||!Array.isArray(mods)||mods.length>4||
      mods.some(m=>typeof m!=='string'||!modifiers.has(m.toUpperCase())))
      throw new Error('Tombol atau kombinasi tidak dikenal.');
    const normalized=mods.map(m=>m.toUpperCase());
    if(new Set(normalized).size!==normalized.length)throw new Error('Modifier tidak boleh berulang.');
    return {key,modifiers:normalized};
  }
  if(action==='desktop_focus'){
    only(['processId','title']);
    if(!Number.isSafeInteger(args.processId)||args.processId<1||args.processId>2147483647||
      typeof args.title!=='string'||!args.title.trim()||args.title.length>512)
      throw new Error('Pilih processId dan judul jendela dari desktop_windows.');
    return {processId:args.processId,title:args.title};
  }
  throw new Error('Aksi desktop tidak dikenal.');
}

async function runBridge(action,args){
  if(!desktopStatus().available)throw new Error('Kontrol desktop hanya tersedia pada Windows.');
  const executable=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  // The fixed application script receives user arguments only through stdin.
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,['-NoProfile','-NonInteractive','-File',bridgePath],{
      shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']
    });
    let out=[],err=[],outSize=0,errSize=0,settled=false;
    const finish=(error,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);
      if(error)reject(error);else resolve(value);
    };
    const timer=setTimeout(()=>{
      child.kill();finish(new Error('Desktop bridge melewati batas waktu.'));
    },desktopActionTimeout(action,args));
    child.stdout.on('data',chunk=>{
      outSize+=chunk.length;
      if(outSize>4*1024*1024){child.kill();finish(new Error('Hasil desktop terlalu besar.'));return;}
      out.push(chunk);
    });
    child.stderr.on('data',chunk=>{
      if(errSize<16384){err.push(chunk.subarray(0,16384-errSize));errSize+=chunk.length;}
    });
    child.on('error',error=>finish(error));
    child.stdin.on('error',()=>{});
    child.on('close',code=>{
      if(settled)return;
      const output=Buffer.concat(out).toString('utf8').trim();
      try{
        const result=JSON.parse(output);
        if(code!==0||result.ok!==true)throw new Error(result.error||'Desktop bridge gagal.');
        finish(null,result.result);
      }catch(error){
        const detail=Buffer.concat(err).toString('utf8').trim().slice(0,500);
        finish(new Error(output?error.message:'Desktop bridge gagal'+(detail?': '+detail:'.')));
      }
    });
    child.stdin.end(JSON.stringify({action,args}));
  });
}

export function getDesktopTools(){
  const definitions=[
    ['desktop_info','Lihat batas dan ukuran monitor Windows.',schema(),false],
    ['desktop_windows','Daftar jendela Windows yang memiliki judul.',schema(),true],
    ['desktop_screenshot','Ambil gambar desktop Windows. Hasil menyertakan batas layar untuk koordinat klik.',schema(),true],
    ['desktop_focus','Fokuskan jendela berdasarkan processId dan judul dari desktop_windows.',
      schema({processId:integer('ID proses'),title:string('Judul jendela lengkap')},['processId','title']),true],
    ['desktop_click','Klik pada koordinat piksel desktop absolut. Perhatikan screenBounds pada screenshot.',
      schema({x:integer('Koordinat X'),y:integer('Koordinat Y'),button:string('Tombol',{enum:['left','right','middle']}),count:integer('Jumlah klik',{enum:[1,2]})},['x','y']),true],
    ['desktop_type','Ketik teks ke jendela yang sedang aktif tanpa menekan Enter.',
      schema({text:string('Teks yang diketik',{minLength:1,maxLength:2000})},['text']),true],
    ['desktop_key','Tekan satu tombol atau kombinasi tombol Windows.',
      schema({key:string('Nama tombol',{enum:[...keyNames]}),modifiers:{type:'array',items:{type:'string',enum:[...modifiers]},maxItems:4}},['key']),true]
  ];
  return definitions.map(([name,description,parameters,approval])=>({
    name,description,parameters,approval,
    run:async args=>runBridge(name,validateDesktopAction(name,args))
  }));
}
