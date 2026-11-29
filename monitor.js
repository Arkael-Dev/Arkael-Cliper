// Monitor Arkael Clipper - cek orders.json tiap 60 detik, kirim notif ke Telegram admin.
// Jalan di VPS (bukan di Termux, bukan di Muse). Pakai TG_TOKEN / TG_CHAT yang sudah ada di .env.
// Cara jalan: sudo systemctl enable --now monitor  (lihat monitor.service)
// Notif hanya dikirim kalau ada yang BARU: pembayaran lunas, atau token dipakai di perangkat baru.
// Pesanan lama saat pertama jalan TIDAK dikirim ulang.
const fs=require('fs'),path=require('path');
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}catch(e){}
const E=process.env;
const PLANS={klip:{n:'1 klip',p:2000,ms:7*864e5,clips:1},hari:{n:'24 jam',p:5000,ms:864e5},tiga:{n:'3 hari',p:7500,ms:3*864e5},minggu:{n:'7 hari',p:10000,ms:7*864e5},dua:{n:'14 hari',p:15000,ms:14*864e5},duapuluh:{n:'20 hari',p:25000,ms:20*864e5},bulan:{n:'30 hari',p:49500,ms:30*864e5}};
const MN=m=>m==='shopee'?'ShopeePay':'GoPay';
const rp=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
const DIR=path.join(__dirname,'data'),F=path.join(DIR,'orders.json'),SF=path.join(DIR,'monitor_state.json');
let S={paid:{},sids:{}};
try{S=JSON.parse(fs.readFileSync(SF,'utf8'));S.paid=S.paid||{};S.sids=S.sids||{}}catch(e){}
const saveS=()=>{try{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(SF,JSON.stringify(S))}catch(e){}};
async function tg(t){
  if(!E.TG_TOKEN||!E.TG_CHAT){console.log('[monitor] TG_TOKEN/TG_CHAT kosong di .env, notif dilewati');return;}
  for(let i=0;i<3;i++){
    try{
      const r=await fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:E.TG_CHAT,text:t}),signal:AbortSignal.timeout(15000)});
      const j=await r.json().catch(()=>({}));
      if(j.ok)return;
      console.log('[monitor] Telegram gagal',r.status,JSON.stringify(j).slice(0,200));
    }catch(e){console.log('[monitor] Telegram error',String(e&&e.message||e).slice(0,120));}
    await new Promise(r=>setTimeout(r,1000*(i+1)));
  }
}
let first=true;
function cek(){
  let O={};
  try{O=JSON.parse(fs.readFileSync(F,'utf8'))}catch(e){return;}
  let changed=false;
  for(const [id,o] of Object.entries(O)){
    if(!o||!PLANS[o.plan]||o.dev)continue;
    // 1) Pembayaran baru lunas
    if(o.st==='paid'&&!S.paid[id]){
      S.paid[id]=1;changed=true;
      if(!first){
        const exp=o.exp?new Date(o.exp).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'-';
        tg('💰 Pembayaran masuk (monitor 1 menit)\n\n📦 Paket: '+PLANS[o.plan].n+'\n💵 Nominal: '+rp(o.amt)+'\n👤 Kontak: '+(o.ct||'-')+'\n💳 QRIS: '+MN(o.m)+'\n🧾 Via: '+(o.via==='ss'?'screenshot':o.via||'auto')+'\n⏰ Aktif sampai: '+exp);
      }
    }
    // 2) Token dipakai di perangkat baru (sids bertambah)
    const n=(o.sids||[]).length;
    if(o.st==='paid'&&(S.sids[id]||0)<n){
      const prev=S.sids[id]||0;S.sids[id]=n;changed=true;
      if(!first&&prev>0){
        tg('🔑 Token dipakai\n\n📦 Paket: '+PLANS[o.plan].n+'\n💵 Nominal: '+rp(o.amt)+'\n👤 Kontak: '+(o.ct||'-')+'\n📱 Perangkat ke-'+n+' (maks 2)');
      }
    }
  }
  if(first){console.log('[monitor] mulai, '+Object.keys(S.paid).length+' pesanan lunas lama dicatat tanpa dikirim ulang');first=false;}
  if(changed)saveS();
}
console.log('[monitor] jalan, cek tiap 60 detik, file: '+F);
cek();
setInterval(cek,60e3);
