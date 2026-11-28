(async()=>{
const en=()=>/^en/.test(document.documentElement.lang||navigator.language),rp=n=>'Rp'+n.toLocaleString('id-ID'),LS=localStorage;
const J=(u,o)=>fetch(u,o).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Error');return j});
const post=(u,b)=>J(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const el=(t,s,x)=>{const e=document.createElement(t);if(s)e.style.cssText=s;if(x!=null)e.textContent=x;return e};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),status=id=>J('/api/pay/status/'+id).catch(()=>({st:'none'}));
const dt=t=>new Date(t).toLocaleString(en()?'en-GB':'id-ID',{dateStyle:'medium',timeStyle:'short'});
let me;try{me=await J('/api/me')}catch(e){return}
if(!me.pay)return;
const old=document.getElementById('donasi-box'),oldPar=old&&old.parentNode;if(old)old.remove();

const box=el('section','margin:0 0 12px;text-align:center;padding:14px;border:1px solid #ffffff22;border-radius:18px;background:#12132a');box.id='qris-box';
const st=el('div','margin-bottom:10px;line-height:1.5'),bq=el('button','');bq.type='button';bq.className='big';
const row=el('div','margin-top:12px;display:flex;gap:8px;justify-content:center'),inp=el('input','flex:1;max-width:260px;padding:10px;border-radius:10px;border:1px solid #ffffff33;background:#0003;color:inherit;text-transform:uppercase');
const ba=el('button','padding:10px 16px;border-radius:10px');ba.type='button';
const msgEl=el('div','margin-top:8px;font-size:14px;min-height:18px');
inp.placeholder=en()?'Token':'Masukkan token';ba.textContent=en()?'Activate':'Aktifkan';bq.textContent='QRIS · '+(en()?'Buy a plan':'Beli paket');
row.append(inp,ba);box.append(st,bq,row,msgEl);
{const cols=document.querySelector('.cols'),w=document.querySelector('.w')||document.body;if(cols&&cols.parentNode)cols.parentNode.insertBefore(box,cols);else(oldPar||w).append(box)}
const say=(t,bad)=>{msgEl.textContent=t;msgEl.style.color=bad?'#ff8a8a':'#7dffb0'};
function draw(){
 if(me.dev){st.innerHTML='';st.append(el('span','',en()?'Developer mode: rendering is free. ':'Mode developer: render gratis. '));const a=el('a','color:inherit;text-decoration:underline',en()?'Log out':'Keluar');a.href='/auth/out';st.append(a);bq.hidden=row.hidden=false;return}
 bq.hidden=row.hidden=false;
 if(me.access){const a=me.access;st.textContent='✅ '+(en()?'Active: ':'Aktif: ')+a.plan+(a.left!=null?' · '+(en()?'clips left ':'sisa klip ')+a.left:'')+' · '+(en()?'until ':'sampai ')+dt(a.exp);st.style.color='#7dffb0'}
 else{st.textContent='⛔ '+(en()?'Not usable yet. Tap QRIS to buy a plan, then enter your token.':'Tidak bisa digunakan. Klik tombol QRIS untuk beli paket, lalu masukkan token.');st.style.color='#ff8a8a'}
 if(me.gh&&!me.access){const a=el('a','display:block;margin-top:6px;font-size:13px;color:inherit;text-decoration:underline',en()?'Developer login':'Login developer');a.href='/auth/github';st.append(a)}}
async function reload(){try{me=await J('/api/me')}catch(e){}draw()}
draw();

ba.onclick=async()=>{const t=inp.value.trim();if(!t)return say(en()?'Enter your token first.':'Isi token dulu.',1);
 try{await post('/api/pay/token',{token:t});LS.removeItem('ac_order');inp.value='';await reload();say(en()?'Token activated.':'Token aktif. Silakan pakai Arkael Clipper.')}catch(e){say(e.message,1)}};

const BS='display:block;width:100%;margin:8px 0;padding:12px;border-radius:12px;border:1px solid #ffffff33;background:#1d2547;color:inherit;font-size:16px';
const lib=()=>window.QRCode?Promise.resolve():new Promise(ok=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';s.onload=s.onerror=ok;document.head.append(s)});
function modal(){const ov=el('div','position:fixed;inset:0;background:#000b;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px'),c=el('div','background:#11172b;color:#e6eefb;border-radius:16px;padding:18px;max-width:360px;width:100%;max-height:92vh;overflow:auto;text-align:center');ov.append(c);document.body.append(ov);return{c,close:()=>ov.remove(),alive:()=>ov.isConnected}}
const btn=(t,f,s)=>{const b=el('button',s||BS,t);b.type='button';b.onclick=f;return b};
function plans(m,note){m.c.replaceChildren(el('b','',en()?'Choose a plan':'Pilih paket'));
 if(note)m.c.append(el('div','color:#ff8a8a;font-size:13px;margin-top:6px',note));
 for(const p of me.plans)m.c.append(btn(p.n+' — '+rp(p.p),()=>start(m,p.k)));
 m.c.append(btn(en()?'Close':'Tutup',m.close,BS+';background:none'))}
async function start(m,k){try{const j=await post('/api/pay/create',{plan:k});LS.setItem('ac_order',JSON.stringify({id:j.order}));qr(m,j)}catch(e){plans(m,e.message)}}
function qr(m,j){m.c.replaceChildren(el('b','',(en()?'Pay exactly ':'Bayar tepat ')+rp(j.price)));
 const q=el('div','background:#fff;padding:12px;border-radius:12px;display:inline-block;margin:12px 0');m.c.append(q);
 lib().then(()=>{try{new QRCode(q,{text:j.qr,width:240,height:240,correctLevel:QRCode.CorrectLevel.M})}catch(e){q.textContent='QR gagal dimuat'}});
 m.c.append(el('div','font-size:14px;color:#a6abd6',en()?'Scan with any QRIS app. The amount must match exactly. Your token appears here once paid.':'Scan dengan aplikasi QRIS apa saja. Nominal harus pas. Token muncul di sini setelah bayar.'),btn(en()?'Close':'Tutup',m.close,BS+';background:none'));
 (async()=>{while(m.alive()){await sleep(3000);if(!m.alive())return;const s=await status(j.order);
  if(s.st==='paid')return token(m,s.tok);
  if(s.st==='expired'||s.st==='none'){LS.removeItem('ac_order');return plans(m,en()?'QRIS expired. Pick a plan again.':'QRIS kedaluwarsa. Pilih paket lagi.')}}})()}
function token(m,t){const s=t.match(/.{4}/g).join('-');inp.value=s;
 m.c.replaceChildren(el('b','',en()?'Payment received ✅':'Pembayaran diterima ✅'),el('div','font-size:14px;margin:8px 0;color:#a6abd6',en()?'Save this token, then press Activate on the page.':'Simpan token ini, lalu tekan Aktifkan di halaman.'),
  el('div','font-size:22px;font-weight:700;letter-spacing:1px;margin:12px 0;word-break:break-all',s),
  btn(en()?'Copy token':'Salin token',()=>{try{navigator.clipboard.writeText(s)}catch(e){}}),btn(en()?'Close':'Tutup',m.close,BS+';background:none'))}
bq.onclick=async()=>{const m=modal(),o=JSON.parse(LS.getItem('ac_order')||'null');
 if(o){const s=await status(o.id);if(s.st==='paid')return token(m,s.tok);if(s.st==='pending')return qr(m,{order:o.id,qr:s.qr,price:s.price});LS.removeItem('ac_order')}
 plans(m)};

const F=window.fetch.bind(window);
window.fetch=async(u,o)=>{
 if(String(u)==='/api/render'&&o&&o.method==='POST'&&!me.dev){await reload();
  if(!me.access){say(en()?'Not usable. Tap QRIS, buy a plan, then enter your token.':'Tidak bisa digunakan. Klik tombol QRIS, beli paket, lalu masukkan token.',1);throw new Error(en()?'Not usable. Buy a plan with QRIS and enter your token.':'Tidak bisa digunakan. Beli paket lewat QRIS dan masukkan token.')}}
 return F(u,o)};
})();
