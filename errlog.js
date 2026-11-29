// Kirim file log .txt ke Telegram HANYA saat ada error. Tidak ada error = tidak ada pesan.
// Memakai TG_TOKEN dan TG_CHAT yang sama dengan notifikasi pembayaran (/etc/clipweb.env atau .env).
const fs=require('fs'),path=require('path'),os=require('os'),{execFile}=require('child_process');
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}catch(e){}
module.exports=jobs=>{
 const E=process.env,API=()=>E.TG_API||'https://api.telegram.org',seen=new Map();let hour=[],ytv='';
 const wib=d=>new Date(d).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',hour12:false}).replace(/\./g,':')+' WIB';
 const ver=()=>ytv?Promise.resolve(ytv):new Promise(ok=>{try{execFile('yt-dlp',['--version'],{timeout:8000},(e,o)=>ok(ytv=e?'?':String(o).trim()))}catch(e){ok('?')}});
 const clean=o=>JSON.stringify(o,(k,v)=>/key|token|pass|secret|auth/i.test(k)?'***':v,1);
 const throttle=key=>{const n=Date.now();hour=hour.filter(t=>n-t<36e5);if(hour.length>=30)return true;if(seen.has(key)&&n-seen.get(key)<6e4)return true;seen.set(key,n);hour.push(n);if(seen.size>200)seen.clear();return false};
 async function send(name,caption,text){
  if(!(E.TG_TOKEN&&E.TG_CHAT))return false;
  for(let i=0;i<3;i++){
   try{const fd=new FormData();fd.append('chat_id',E.TG_CHAT);fd.append('caption',caption.slice(0,1000));fd.append('document',new Blob([text],{type:'text/plain'}),name);
    const j=await(await fetch(API()+'/bot'+E.TG_TOKEN+'/sendDocument',{method:'POST',body:fd,signal:AbortSignal.timeout(25000)})).json();
    if(j.ok)return true;console.log('[errlog] telegram menolak:',JSON.stringify(j).slice(0,150))}
   catch(e){console.log('[errlog] kirim gagal ('+(i+1)+'/3):',e&&e.cause&&e.cause.code||e.message)}
   await new Promise(r=>setTimeout(r,2500*(i+1)))}
  return false}
 const sys=async()=>'yt-dlp '+await ver()+' | node '+process.version+' | '+os.hostname()+' | load '+os.loadavg().map(x=>x.toFixed(2)).join('/')+' | RAM bebas '+Math.round(os.freemem()/1048576)+' MB';
 // dipanggil dari server.js saat job render/preview gagal (atau selesai dengan peringatan)
 async function job(j,kind,info={}){try{
  const J=jobs[j];if(!J)return;const err=String(J.error||J.warn||'tidak diketahui'),warn=kind.endsWith('-warn');
  if(throttle(kind+'|'+err.slice(0,80)))return;
  const T=[
   warn?'ARKAEL CLIPPER - PERINGATAN (selesai tapi ada yang dilewati)':'ARKAEL CLIPPER - LOG ERROR',
   'Waktu   : '+wib(Date.now()),'Job     : '+j,'Jenis   : '+kind,'Tahap   : '+(J.stage||'-'),
   'Durasi  : '+Math.round((Date.now()-J.t0)/1000)+' dtk','URL     : '+(info.url||'-'),
   'Rentang : '+(info.start!=null?info.start+' - '+info.end+' dtk':'-'),'Error   : '+err,'',
   'Server  : '+await sys(),'','Config  : '+clean(info.cfg||{}),'','--- LOG LENGKAP (waktu, isi) ---',...(J.full||J.log||[])].join('\n');
  const ok=await send((warn?'warn_':'error_')+kind+'_'+j+'.txt',(warn?'⚠️ ':'❌ ')+kind.replace('-warn','')+' '+(warn?'selesai dengan peringatan':'GAGAL')+'\n'+err.slice(0,350)+'\nJob '+j,T);
  if(!ok)console.log('[errlog] log job '+j+' tidak terkirim ke Telegram')}catch(e){console.log('[errlog] error:',e.message)}}
 // error di luar job (crash tak terduga)
 const proc=(label,e)=>{try{const s=String(e&&e.stack||e);if(throttle(label+'|'+s.slice(0,80)))return;
  sys().then(x=>send('error_'+label+'_'+Date.now()+'.txt','💥 '+label+'\n'+s.slice(0,350),'ARKAEL CLIPPER - '+label.toUpperCase()+'\nWaktu   : '+wib(Date.now())+'\nServer  : '+x+'\n\n'+s))}catch(x){}};
 process.on('uncaughtException',e=>proc('uncaught',e));process.on('unhandledRejection',e=>proc('unhandled',e));
 return{job,send}};
