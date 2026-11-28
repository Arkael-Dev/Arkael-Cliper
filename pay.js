// Bayar per klip (QRIS langsung, tanpa gateway) + login developer gratis (GitHub OAuth / token).
// Tanpa PAY_HOOK_KEY di .env, fitur bayar mati dan web tetap gratis.
const crypto=require('crypto'),fs=require('fs'),path=require('path');
try{for(const l of fs.readFileSync(path.join(__dirname,'.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}catch(e){}
const E=process.env,HOOK=E.PAY_HOOK_KEY||'',ON=!!HOOK,PRICE=+E.CLIP_PRICE||2000,DEV=(E.DEV_GITHUB||'Arkael-Dev').toLowerCase(),TTL=15*60e3;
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
for(const k in O)if(Date.now()-O[k].t>7*864e5)delete O[k];
const save=()=>{try{fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(F,JSON.stringify(O))}catch(e){}};
const hit={};

module.exports=function(app,jobs){
 app.get('/api/me',(q,r)=>r.json({pay:ON,dev:isDev(q),price:PRICE,gh:!!E.GH_CLIENT_ID,tok:!!E.DEV_TOKEN}));
 if(!ON)return;

 // ---- login developer ----
 app.get('/auth/github',(q,r)=>{if(!E.GH_CLIENT_ID)return r.status(404).send('GitHub login belum diatur');
  const st=crypto.randomBytes(12).toString('hex');setCk(q,r,'ac_st',st,600);
  r.redirect('https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:E.GH_CLIENT_ID,redirect_uri:base(q)+'/auth/github/callback',scope:'',state:st}))});
 app.get('/auth/github/callback',async(q,r)=>{try{
  if(!q.query.code||!q.query.state||!same(q.query.state,ck(q).ac_st||''))throw new Error('state');
  const t=await(await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:E.GH_CLIENT_ID,client_secret:E.GH_CLIENT_SECRET,code:q.query.code})})).json();
  const u=await(await fetch('https://api.github.com/user',{headers:{Authorization:'Bearer '+t.access_token,'User-Agent':'arkael-clipper',Accept:'application/vnd.github+json'}})).json();
  if(String(u.login||'').toLowerCase()!==DEV)return r.status(403).send('Akun GitHub ini bukan developer. <a href="/">Kembali</a>');
  setCk(q,r,'ac_dev',sign('dev:'+(Date.now()+30*864e5)),30*86400);r.redirect('/')}
  catch(e){r.status(400).send('Login GitHub gagal. <a href="/">Kembali</a>')}});
 app.get('/auth/dev',(q,r)=>{if(!E.DEV_TOKEN||!same(q.query.k||'',E.DEV_TOKEN))return r.status(403).send('Token salah');
  setCk(q,r,'ac_dev',sign('dev:'+(Date.now()+30*864e5)),30*86400);r.redirect('/')});
 app.get('/auth/out',(q,r)=>{setCk(q,r,'ac_dev','',0);r.redirect('/')});

 // ---- bayar: QRIS dinamis dari QRIS statis + nominal unik, lunas otomatis lewat notifikasi HP ----
 const live=()=>Object.values(O).filter(o=>o.st==='pending'&&Date.now()-o.t<TTL);
 app.post('/api/pay/create',(q,r)=>{
  const ip=q.headers['x-forwarded-for']||q.socket.remoteAddress||'',now=Date.now();hit[ip]=(hit[ip]||[]).filter(x=>now-x<6e4);
  if(hit[ip].length>=5)return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});hit[ip].push(now);
  const used=new Set(live().map(o=>o.amt)),free=[];for(let n=1;n<=99;n++)if(!used.has(PRICE+n))free.push(PRICE+n);
  if(!free.length)return r.status(503).json({error:'Antrean pembayaran penuh, coba lagi sebentar.'});
  const amt=free[crypto.randomInt(free.length)],id='ac'+now.toString(36)+crypto.randomBytes(4).toString('hex');
  O[id]={st:'pending',t:now,amt,qr:dyn(amt)};save();r.json({order:id,qr:O[id].qr,price:amt})});
 app.get('/api/pay/status/:id',(q,r)=>{const o=O[q.params.id];if(!o)return r.status(404).json({st:'none'});
  if(o.st==='pending'&&Date.now()-o.t>=TTL){o.st='expired';save()}
  r.json({st:o.st,qr:o.qr,price:o.amt})});
 // dipanggil notif_watcher.py di HP yang menerima notifikasi pembayaran (header x-pay-key wajib)
 app.post('/api/pay/hook',(q,r)=>{if(!same(q.headers['x-pay-key']||'',HOOK))return r.status(403).end();
  const txt=String((q.body&&q.body.text)||'').slice(0,500);let n=0;
  for(const m of txt.matchAll(/Rp\.?\s?([\d.,]+)/g)){const v=+m[1].replace(/,\d{1,2}$/,'').replace(/[.,]/g,'');
   const o=live().find(x=>x.amt===v);if(o){o.st='paid';n++}}
  if(n)save();r.json({ok:n})});

 // ---- gerbang render: developer gratis, lainnya wajib order terbayar (1 order = 1 klip) ----
 const refund=(o,j)=>{let k=0;const iv=setInterval(()=>{const J=jobs[j];if(!J||++k>360)return clearInterval(iv);
  if(J.status==='error'){o.st='paid';save();clearInterval(iv)}else if(J.status==='done')clearInterval(iv)},5000)};
 app.use(['/api/render','/api/render_old'],(q,r,n)=>{
  if(q.method!=='POST'||isDev(q))return n();
  const o=O[q.body&&q.body.order];
  if(!o||o.st!=='paid')return r.status(402).json({error:'Bayar dulu Rp'+PRICE.toLocaleString('id-ID')+' per klip (QRIS).'});
  o.st='used';save();
  const oj=r.json.bind(r);r.json=b=>{if(b&&b.id)refund(o,b.id);return oj(b)};
  n()});
};
