// Paket berbayar via QRIS langsung (tanpa gateway) + token akses + login developer gratis.
// Tanpa PAY_HOOK_KEY di .env, fitur bayar mati dan web tetap gratis.
const crypto=require('crypto'),fs=require('fs'),path=require('path');
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}catch(e){}
const E=process.env,HOOK=E.PAY_HOOK_KEY||'',ON=!!HOOK,DEV=(E.DEV_GITHUB||'Arkael-Dev').toLowerCase(),TTL=15*60e3,GRACE=3*3600e3,DAY=864e5;
const PLANS={klip:{n:'1 klip',p:2000,ms:7*DAY,clips:1},hari:{n:'24 jam',p:10000,ms:DAY},minggu:{n:'7 hari',p:25000,ms:7*DAY},dua:{n:'14 hari',p:35000,ms:14*DAY},bulan:{n:'1 bulan (full akses)',p:50000,ms:30*DAY}};
const STATIC=E.QRIS_STATIC||'00020101021126610014COM.GO-JEK.WWW01189360091433045737640210G3045737640303UKE51440014ID.CO.QRIS.WWW0215ID10243403831720303UKE5204762953033605802ID5918Wangsa Net, KRTNGR6011PURBALINGGA61055335462070703A016304B8C1';
const SECRET=E.SESSION_SECRET||crypto.createHash('sha256').update('ac|'+HOOK+'|'+(E.GH_CLIENT_SECRET||'')+'|'+(E.DEV_TOKEN||'')).digest('hex');
const crc=t=>{let c=0xFFFF;for(let i=0;i<t.length;i++){c^=t.charCodeAt(i)<<8;for(let k=0;k<8;k++)c=c&0x8000?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF}return c.toString(16).toUpperCase().padStart(4,'0')};
const dyn=amt=>{const a=String(amt);let t=STATIC.slice(0,-8).replace('010211','010212').replace('5802ID','54'+String(a.length).padStart(2,'0')+a+'5802ID')+'6304';return t+crc(t)};
const sign=v=>v+'.'+crypto.createHmac('sha256',SECRET).update(v).digest('hex');
const same=(a,b)=>{a=Buffer.from(String(a));b=Buffer.from(String(b));return a.length===b.length&&crypto.timingSafeEqual(a,b)};
const unsign=s=>{if(!s)return'';const i=s.lastIndexOf('.'),v=s.slice(0,i);return same(sign(v),s)?v:''};
const ck=q=>{const o={};for(const x of(q.headers.cookie||'').split(';')){const i=x.indexOf('=');if(i>0)o[x.slice(0,i).trim()]=x.slice(i+1).trim()}return o};
const isDev=q=>{const v=unsign(ck(q).ac_dev);return v.startsWith('dev:')&&+v.slice(4)>Date.now()};
const https=q=>q.headers['x-forwarded-proto']==='https'||q.protocol==='https';
const setCk=(q,r,n,v,age)=>r.append('Set-Cookie',`${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${https(q)?'; Secure':''}`);
const base=q=>(E.BASE_URL||(https(q)?'https':'http')+'://'+(q.headers['x-forwarded-host']||q.headers.host)).replace(/\/$/,'');
const DIR=path.join(__dirname,'data'),F=path.join(DIR,'orders.json');let O={};
try{O=JSON.parse(fs.readFileSync(F,'utf8'))}catch(e){}
for(const k in O){const o=O[k];if(!(o.st==='paid'&&o.exp>Date.now())&&Date.now()-o.t>7*DAY)delete O[k]}
const save=()=>{try{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(F,JSON.stringify(O))}catch(e){}};
const hit={},lim=(k,max)=>{const n=Date.now();hit[k]=(hit[k]||[]).filter(x=>n-x<6e4);if(hit[k].length>=max)return false;hit[k].push(n);return true};
const ipOf=q=>String(q.headers['cf-connecting-ip']||(q.headers['x-forwarded-for']||'').split(',')[0].trim()||q.socket.remoteAddress||'');
const rp=n=>'Rp'+n.toLocaleString('id-ID');
// ---- gratis 1 klip untuk pengguna baru (per perangkat via cookie + batas per IP) ----
const FF=path.join(DIR,'free.json'),FREE_IP_MAX=+E.FREE_IP_MAX||1,FREE_DAYS=30;let FR={d:{},i:{}};
try{FR=JSON.parse(fs.readFileSync(FF,'utf8'));FR.d=FR.d||{};FR.i=FR.i||{}}catch(e){}
const saveF=()=>{try{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(FF,JSON.stringify(FR))}catch(e){}};
const iph=q=>crypto.createHmac('sha256',SECRET).update(ipOf(q)).digest('hex').slice(0,16);
const ipUse=h=>(FR.i[h]||[]).filter(x=>Date.now()-x<FREE_DAYS*DAY);
const devId=(q,r)=>{let v=unsign(ck(q).ac_dv);if(v.startsWith('d:'))return v;v='d:'+crypto.randomBytes(10).toString('hex');if(r)setCk(q,r,'ac_dv',sign(v),365*86400);return v};
const freeLeft=(q,id)=>!FR.d[id]&&ipUse(iph(q)).length<FREE_IP_MAX;
const useFree=(q,id)=>{const h=iph(q);FR.d[id]=Date.now();FR.i[h]=[...ipUse(h),Date.now()];saveF();return h};
const unFree=(id,h)=>{delete FR.d[id];if(FR.i[h]){FR.i[h]=ipUse(h);FR.i[h].pop()}saveF()};
const tg=t=>{if(E.TG_TOKEN&&E.TG_CHAT)fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:E.TG_CHAT,text:t})}).catch(()=>{})};
const newTok=()=>Array.from(crypto.randomBytes(12),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');
const byTok=t=>Object.values(O).find(o=>o.st==='paid'&&o.tok===t);
const live=()=>Object.values(O).filter(o=>o.st==='pending'&&Date.now()-o.t<TTL);
const access=q=>{const[t,sid]=unsign(ck(q).ac_tk).split(':'),o=t&&byTok(t);
 if(!o||o.exp<=Date.now()||!(o.sids||[]).includes(sid))return null;
 return PLANS[o.plan].clips&&o.left<=0?null:o};
const settle=o=>{const P=PLANS[o.plan];o.st='paid';o.tok=newTok();o.exp=Date.now()+P.ms;o.left=P.clips||0;o.sids=[];save();
 tg('💰 Pembayaran QRIS masuk\nPaket: '+P.n+'\nNominal: '+rp(o.amt)+'\nKontak: '+(o.ct||'-')+'\nToken: '+o.tok.match(/.{4}/g).join('-')+'\nAktif sampai: '+new Date(o.exp).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB');dm(o)};

let LAST=Date.now(),DOWN=false,OFF=0,BOTU='';
const okCt=s=>/^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$/.test(s)||/^\+?\d[\d\s-]{8,16}$/.test(s)||/^@?[A-Za-z0-9_]{5,32}$/.test(s);
const TF=path.join(DIR,'tgusers.json');let TU={};try{TU=JSON.parse(fs.readFileSync(TF,'utf8'))}catch(e){}
const saveTU=()=>{try{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(TF,JSON.stringify(TU))}catch(e){}};
const tgTo=(c,t)=>{if(E.TG_TOKEN)fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:c,text:t})}).catch(()=>{})};
const dm=o=>{const c=o.chat||TU[String(o.ct||'').replace(/^@/,'').toLowerCase()];if(!c)return;const P=PLANS[o.plan];
 tgTo(c,'✅ Pembayaran diterima\nPaket: '+P.n+'\nToken: '+o.tok.match(/.{4}/g).join('-')+'\nMasukkan token ini di web (kolom "Punya token?") lalu tekan Aktifkan.\nAktif sampai: '+new Date(o.exp).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB')};
const ago=ms=>{const m=Math.round(ms/6e4);return m<60?m+' menit':(Math.round(m/6)/10)+' jam'};
const waiting=()=>Object.values(O).filter(o=>(o.st==='pending'||o.st==='expired')&&Date.now()-o.t<DAY);
let SITE='';const SF=path.join(DIR,'site.txt');try{SITE=fs.readFileSync(SF,'utf8').trim()}catch(e){}
const siteUrl=()=>String(E.BASE_URL||SITE||'').replace(/\/$/,'');
const site=q=>{try{const u=base(q);if(/localhost|127\.0\.0\.1|\[::1\]/.test(u)||u===SITE)return;SITE=u;fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(SF,u)}catch(e){}};
const api=(m,b)=>fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/'+m,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json()).catch(()=>({}));
const mkOrder=(k,ct,chat)=>{const P=PLANS[k],used=new Set(live().map(o=>o.amt)),free=[];for(let n=1;n<=99;n++)if(!used.has(P.p+n))free.push(P.p+n);if(!free.length)return null;
 const amt=free[crypto.randomInt(free.length)],id='ac'+Date.now().toString(36)+crypto.randomBytes(4).toString('hex');
 O[id]={st:'pending',t:Date.now(),amt,plan:k,ct,chat,qr:dyn(amt)};save();return{id,amt}};
const KB=()=>({inline_keyboard:Object.entries(PLANS).map(([k,v])=>[{text:'🛒 '+v.n+' · '+rp(v.p),callback_data:'p:'+k}])});
const home=(c,f)=>{const un=f.username?'@'+f.username:'ID '+f.id;
 api('sendMessage',{chat_id:c,text:'Terhubung ✅ sebagai '+un+'\nPilih paket di bawah. Setelah bayar QRIS, token dikirim otomatis ke chat ini.\nCara lain: beli lewat web, lalu isi kontak Telegram '+(f.username?un:'berupa ID angka '+f.id)+'.',reply_markup:KB()})};
const cb=async q=>{const f=q.from,c=q.message&&q.message.chat.id,d=String(q.data||''),k=d.slice(2);api('answerCallbackQuery',{callback_query_id:q.id});
 if(!c||!/^p:/.test(d)||!Object.hasOwn(PLANS,k))return;
 if(!lim('tb'+f.id,5))return api('sendMessage',{chat_id:c,text:'Terlalu sering, tunggu sebentar.'});
 TU[String(f.id)]=c;if(f.username)TU[f.username.toLowerCase()]=c;saveTU();
 const o=mkOrder(k,f.username?'@'+f.username:String(f.id),c);if(!o)return api('sendMessage',{chat_id:c,text:'Antrean pembayaran penuh, coba lagi sebentar.'});
 const u=siteUrl(),P=PLANS[k];
 api('sendMessage',{chat_id:c,text:'Paket: '+P.n+'\nBayar tepat '+rp(o.amt)+' (berlaku 15 menit). Nominal harus pas sampai digit terakhir.'+(u?'':'\nBuka web kami untuk melihat QRIS.'),reply_markup:u?{inline_keyboard:[[{text:'💳 Buka QRIS & bayar',url:u+'/?o='+o.id}]]}:undefined})};
const cmds=async()=>{await api('setMyCommands',{commands:[{command:'paket',description:'Pilih dan beli paket'},{command:'start',description:'Hubungkan akun dan lihat paket'},{command:'bantuan',description:'Bantuan pembayaran'}]});
 if(E.TG_CHAT)await api('setMyCommands',{scope:{type:'chat',chat_id:+E.TG_CHAT},commands:[{command:'paket',description:'Pilih dan beli paket'},{command:'status',description:'Cek HP dan pesanan menunggu'},{command:'lunas',description:'Lunasi manual: /lunas NOMINAL'},{command:'token',description:'Lihat token: /token NOMINAL'},{command:'help',description:'Daftar perintah admin'}]})};
const cmd=txt=>{const[c,a]=txt.trim().split(/\s+/);
 if(c==='/status'){const l=waiting();tg((Date.now()-LAST<18e4?'✅ HP/watcher hidup':'⚠️ HP/watcher tidak mengirim kabar')+' (kabar terakhir '+ago(Date.now()-LAST)+' lalu)\nPesanan menunggu: '+(l.length?l.map(o=>rp(o.amt)+' ('+ago(Date.now()-o.t)+' lalu, '+(o.ct||'-')+')').join(', '):'tidak ada'))}
 else if(c==='/lunas'){const v=+String(a||'').replace(/[^\d]/g,'');if(!v)return tg('Format: /lunas 2022 (nominal tepat dari pesanan)');
  const o=waiting().filter(x=>x.amt===v).sort((x,y)=>y.t-x.t)[0];if(!o)return tg('Tidak ada pesanan menunggu dengan nominal '+rp(v)+' (24 jam terakhir). Cek /status');settle(o)}
 else if(c==='/token'){const v=+String(a||'').replace(/[^\d]/g,'');const o=Object.values(O).filter(x=>x.st==='paid'&&x.amt===v).sort((x,y)=>y.t-x.t)[0];tg(o?'Token '+rp(o.amt)+': '+o.tok.match(/.{4}/g).join('-')+'\nKontak: '+(o.ct||'-'):'Tidak ada pesanan lunas dengan nominal '+rp(v))}
 else if(c==='/start'||c==='/help')tg('Perintah:\n/status - cek HP dan pesanan menunggu\n/lunas NOMINAL - lunasi manual, contoh: /lunas 2022\n/token NOMINAL - lihat token dan kontak pembeli')};
const poll=async()=>{try{BOTU=(await(await fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/getMe')).json()).result.username||''}catch(e){}try{await cmds()}catch(e){}for(;;){try{const j=await(await fetch('https://api.telegram.org/bot'+E.TG_TOKEN+'/getUpdates?timeout=25&offset='+OFF)).json();if(!j.ok)throw 0;
 for(const u of j.result||[]){OFF=u.update_id+1;if(u.callback_query){cb(u.callback_query);continue}const m=u.message;if(m&&m.text&&m.chat.type==='private'){if(/^\/paket\b/.test(m.text))home(m.chat.id,m.from);else if(/^\/bantuan\b/.test(m.text))api('sendMessage',{chat_id:m.chat.id,text:'Sudah bayar tapi token belum masuk? Pastikan kamu sudah menekan Start di bot ini, lalu hubungi admin @'+(E.TG_USER||'arqzey')+' dengan bukti transfer.'})}if(m&&m.text&&String(m.chat.id)===String(E.TG_CHAT))cmd(m.text);
  if(m&&m.text&&m.chat.type==='private'&&/^\/start/.test(m.text)){const un=(m.from.username||'').toLowerCase();if(un)TU[un]=m.chat.id;TU[String(m.from.id)]=m.chat.id;saveTU();home(m.chat.id,m.from)}}}catch(e){await new Promise(r=>setTimeout(r,5e3))}}};

module.exports=function(app,jobs){
 app.get('/api/me',(q,r)=>{r.setHeader('Cache-Control','no-store');site(q);const o=ON&&access(q),dv=isDev(q),id=ON&&!dv?devId(q,r):'';
  r.json({pay:ON,dev:dv,free:!!(ON&&!dv&&!o&&freeLeft(q,id)),tg:E.TG_USER||'arqzey',access:o?{plan:PLANS[o.plan].n,exp:o.exp,left:PLANS[o.plan].clips?o.left:null}:null,
   plans:Object.entries(PLANS).map(([k,v])=>({k,n:v.n,p:v.p})),gh:!!E.GH_CLIENT_ID,tok:!!E.DEV_TOKEN,bot:BOTU})});
 if(!ON)return;
 app.get('/api/tg/check',(q,r)=>{r.setHeader('Cache-Control','no-store');if(!lim(ipOf(q)+'k',20))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});const u=String(q.query.u||'').replace(/^@/,'').toLowerCase().slice(0,40);r.json({ok:!!(u&&TU[u])})});
 if(E.TG_TOKEN&&E.TG_CHAT)poll();
 setInterval(()=>{const d=Date.now()-LAST;
  if(d>18e4&&!DOWN){DOWN=true;tg('⚠️ Kabar dari HP/watcher terputus '+ago(d)+'. Pembayaran QRIS tidak lunas otomatis. Nyalakan HP/Termux, atau lunasi manual: /lunas NOMINAL')}
  else if(d<=18e4&&DOWN){DOWN=false;tg('✅ HP/watcher hidup lagi. Cek /status kalau ada pesanan yang menunggu.')}},3e4);

 // ---- login developer ----
 app.get('/auth/github',(q,r)=>{if(!E.GH_CLIENT_ID)return r.status(404).send('GitHub login belum diatur');
  const st=crypto.randomBytes(12).toString('hex');setCk(q,r,'ac_st',st,600);
  r.redirect('https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:E.GH_CLIENT_ID,redirect_uri:base(q)+'/auth/github/callback',scope:'',state:st}))});
 app.get('/auth/github/callback',async(q,r)=>{try{
  if(!q.query.code||!q.query.state||!same(q.query.state,ck(q).ac_st||''))throw new Error('state');
  const t=await(await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:E.GH_CLIENT_ID,client_secret:E.GH_CLIENT_SECRET,code:q.query.code})})).json();
  const u=await(await fetch('https://api.github.com/user',{headers:{Authorization:'Bearer '+t.access_token,'User-Agent':'arkael-clipper',Accept:'application/vnd.github+json'}})).json();
  if(String(u.login||'').toLowerCase()!==DEV)return r.status(403).send('Akun GitHub ini bukan developer. <a href="/">Kembali</a>');
  setCk(q,r,'ac_dev',sign('dev:'+(Date.now()+30*DAY)),30*86400);r.redirect('/')}
  catch(e){r.status(400).send('Login GitHub gagal. <a href="/">Kembali</a>')}});
 app.get('/auth/dev',(q,r)=>{if(!E.DEV_TOKEN||!same(q.query.k||'',E.DEV_TOKEN))return r.status(403).send('Token salah');
  setCk(q,r,'ac_dev',sign('dev:'+(Date.now()+30*DAY)),30*86400);r.redirect('/')});
 app.get('/auth/out',(q,r)=>{setCk(q,r,'ac_dev','',0);setCk(q,r,'ac_tk','',0);r.redirect('/')});

 // ---- beli paket: QRIS dinamis (nominal unik), lunas otomatis dari notifikasi HP ----
 app.post('/api/pay/create',(q,r)=>{
  if(!lim(ipOf(q)+'c',5))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
  const k=q.body&&q.body.plan;if(typeof k!=='string'||!Object.hasOwn(PLANS,k))return r.status(400).json({error:'Paket tidak dikenal.'});
  const ct=String((q.body&&q.body.contact)||'').trim().slice(0,80);if(!okCt(ct))return r.status(400).json({error:'Isi email, nomor WhatsApp, atau username Telegram yang benar.'});
  const P=PLANS[k],used=new Set(live().map(o=>o.amt)),free=[];for(let n=1;n<=99;n++)if(!used.has(P.p+n))free.push(P.p+n);
  if(!free.length)return r.status(503).json({error:'Antrean pembayaran penuh, coba lagi sebentar.'});
  const amt=free[crypto.randomInt(free.length)],id='ac'+Date.now().toString(36)+crypto.randomBytes(4).toString('hex');
  O[id]={st:'pending',t:Date.now(),amt,plan:k,ct,qr:dyn(amt)};save();r.json({order:id,qr:O[id].qr,price:amt})});
 app.get('/api/pay/status/:id',(q,r)=>{const o=O[q.params.id];if(!o)return r.status(404).json({st:'none'});
  if(o.st==='pending'&&Date.now()-o.t>=TTL){o.st='expired';save()}
  r.json({st:o.st,qr:o.qr,price:o.amt,late:o.st==='expired'&&Date.now()-o.t<GRACE,tok:o.st==='paid'?o.tok:undefined})});
 // dipanggil notif_watcher.py di HP penerima notifikasi uang masuk (header x-pay-key wajib)
 app.post('/api/pay/hook',(q,r)=>{
  // kunci boleh lewat header x-pay-key, ?k= di alamat, atau field "key" di isi JSON (supaya mudah di aplikasi forwarder)
  const bd=q.body&&typeof q.body==='object'?q.body:{},key=String(q.headers['x-pay-key']||(q.query&&q.query.k)||bd.key||'');
  if(!same(key,HOOK)){if(!lim(ipOf(q)+'hk',10))return r.status(429).end();return r.status(403).end()}
  LAST=Date.now();
  const txt=String(bd.text||[bd.title,bd.content,bd.body,bd.message].filter(Boolean).join(' ')).slice(0,500);let n=0;const seen=[];
  for(const m of txt.matchAll(/Rp\.?\s?([\d.,]+)/g)){const v=+m[1].replace(/,\d{1,2}$/,'').replace(/[.,]/g,'');if(!v)continue;seen.push(v);
   // pesanan masih berlaku diutamakan; yang baru kedaluwarsa (maks 3 jam) tetap dilunasi agar uang tidak hangus
   const o=Object.values(O).filter(x=>(x.st==='pending'||x.st==='expired')&&x.amt===v&&Date.now()-x.t<GRACE)
    .sort((a,b)=>((Date.now()-a.t<TTL&&a.st==='pending')?0:1)-((Date.now()-b.t<TTL&&b.st==='pending')?0:1)||b.t-a.t)[0];
   if(o){settle(o);n++}}
  if(txt)console.log('[pay-hook]',JSON.stringify(txt.slice(0,80)),'nominal:',seen.join(',')||'-','lunas:',n);
  r.json({ok:n,seen})});
 // masukkan token -> akses aktif di peramban ini (maks 2 perangkat per token)
 app.post('/api/pay/token',(q,r)=>{
  if(!lim(ipOf(q)+'t',10))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
  const t=String((q.body&&q.body.token)||'').toUpperCase().replace(/[^A-Z0-9]/g,''),o=byTok(t);
  if(!o||o.exp<=Date.now())return r.status(404).json({error:'Token tidak valid atau masa aktif sudah habis.'});
  if(PLANS[o.plan].clips&&o.left<=0)return r.status(403).json({error:'Token 1 klip ini sudah terpakai.'});
  const[ot,os]=unsign(ck(q).ac_tk).split(':');let sid=ot===t&&o.sids.includes(os)?os:null;
  if(!sid){if(o.sids.length>=2)return r.status(403).json({error:'Token sudah dipakai di 2 perangkat.'});sid=crypto.randomBytes(8).toString('hex');o.sids.push(sid);save()}
  setCk(q,r,'ac_tk',sign(t+':'+sid),Math.max(60,Math.floor((o.exp-Date.now())/1000)));r.json({ok:1})});

 // ---- gerbang render: developer gratis; lainnya wajib token aktif ----
 const refund=(o,j)=>{let k=0;const iv=setInterval(()=>{const J=jobs[j];if(!J||++k>360)return clearInterval(iv);
  if(J.status==='error'){o.left++;save();clearInterval(iv)}else if(J.status==='done')clearInterval(iv)},5000)};
 app.use(['/api/render','/api/render_old'],(q,r,n)=>{
  if(q.method!=='POST'||isDev(q))return n();
  const o=access(q);
  if(!o){
   const id=devId(q,r);
   if(!freeLeft(q,id))return r.status(402).json({error:'Jatah gratis 1 klip sudah dipakai. Pilih paket di menu Beli Paket, bayar QRIS, lalu masukkan token.'});
   const h=useFree(q,id),oj=r.json.bind(r);
   r.json=b=>{if(r.statusCode>=400||!b||!b.id)unFree(id,h);else{let k=0;const iv=setInterval(()=>{const J=jobs[b.id];if(!J||++k>360)return clearInterval(iv);
     if(J.status==='error'){unFree(id,h);clearInterval(iv)}else if(J.status==='done')clearInterval(iv)},5000)}return oj(b)};
   return n()}
  if(PLANS[o.plan].clips){o.left--;save();const oj=r.json.bind(r);r.json=b=>{if(b&&b.id)refund(o,b.id);return oj(b)}}
  n()});
};
