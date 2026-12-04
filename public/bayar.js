(async()=>{
const en=()=>/^en/.test(document.documentElement.lang||navigator.language),t=(i,e)=>en()?e:i,rp=n=>'Rp'+n.toLocaleString('id-ID'),LS=localStorage;
const J=(u,o)=>fetch(u,o).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Error');return j});
const post=(u,b)=>J(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const E=(tag,a,...k)=>{const e=document.createElement(tag);for(const[x,v]of Object.entries(a||{})){if(x==='c')e.className=v;else if(x==='s')e.style.cssText=v;else if(x==='t')e.textContent=v;else if(x.startsWith('on'))e[x]=v;else e.setAttribute(x,v)}e.append(...k.flat().filter(Boolean));return e};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),status=id=>J('/api/pay/status/'+id).catch(()=>({st:'none'}));
const dt=x=>new Date(x).toLocaleString(en()?'en-GB':'id-ID',{dateStyle:'medium',timeStyle:'short'});
const fmt=s=>(s.match(/.{1,4}/g)||[s]).join('-');
const NS={cache:'no-store'};
/* K7: bila /api/me gagal, JANGAN diam — tampilkan pesan di section harga
   statis (#qris-err) dan biarkan 7 tier statis tetap tampil. */
function meErr(m){try{const b=document.getElementById('qris-err');if(!b)return;b.hidden=false;b.textContent='';b.append(document.createTextNode(m||'Tidak bisa memuat harga terbaru — periksa koneksi, lalu muat ulang. Harga di bawah tetap berlaku.'));const r=document.createElement('button');r.type='button';r.textContent='Muat ulang';r.onclick=()=>location.reload();b.append(r)}catch(e){}}
let me;try{me=await J('/api/me',NS)}catch(e){meErr();return}
if(!me.pay){meErr('Pembelian paket sedang tidak tersedia saat ini. Harga di bawah tetap berlaku.');return}
const old=document.getElementById('donasi-box'),oldPar=old&&old.parentNode;if(old)old.remove();

const DESC={klip:['1x render · berlaku 7 hari','1 render · valid 7 days'],hari:['Render bebas · 24 jam','Unlimited renders · 24 h'],tiga:['Render bebas · 3 hari','Unlimited renders · 3 days'],minggu:['Render bebas · 7 hari','Unlimited renders · 7 days'],dua:['Render bebas · 14 hari','Unlimited renders · 14 days'],duapuluh:['Render bebas · 20 hari','Unlimited renders · 20 days'],bulan:['Full akses · 30 hari','Full access · 30 days']};
document.head.append(E('style',{t:`
#qris-box{margin:0 0 12px;padding:16px;border:1px solid #ffffff22;border-radius:18px;background:#12132a;color:#e6eefb}
#qris-box .qh{margin:0 0 6px;font-size:18px;font-weight:800}
#qris-box .qs{font-size:14px;line-height:1.5;margin:4px 0 10px}
#qris-box .pk{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:10px 0}
#qris-box .pc{display:flex;flex-direction:column;gap:4px;align-items:center;text-align:center;padding:12px 8px;border-radius:14px;border:1px solid #ffffff2e;background:#1b1f3d;color:inherit;cursor:pointer;font:inherit}
#qris-box .pc b{font-size:15px}#qris-box .pc .pr{font-size:20px;font-weight:800;color:#9ad0ff}#qris-box .pc small{font-size:12px;color:#a6abd6}
#qris-box .pc .by{margin-top:6px;width:100%;padding:8px;border-radius:10px;background:linear-gradient(90deg,#a855f7,#4f8cff);color:#fff;font-weight:700;font-size:14px}
#qris-box .pc.best{border-color:#a855f7;box-shadow:0 0 0 1px #a855f7 inset}
#qris-box .gh{background:#ffffff10;color:inherit;border:1px solid #ffffff2e;border-radius:10px;padding:10px 14px;font:inherit;cursor:pointer}
#qris-box .tk{display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap}
#qris-box .tk input{flex:1;min-width:170px;max-width:280px;padding:10px;border-radius:10px;border:1px solid #ffffff33;background:#0003;color:inherit;text-transform:uppercase}
#qris-box .ct{margin-top:12px;font-size:13px;color:#a6abd6;text-align:center}
#qris-box .ct a{color:#7ec8ff;font-weight:700;text-decoration:none}
#qris-box .qm{margin-top:8px;font-size:14px;min-height:18px;text-align:center}
#qris-box .qr{background:#fff;padding:12px;border-radius:12px;display:inline-block;margin:10px 0}
#qris-box .pay{text-align:center}
#qris-box .cb{margin:12px 0;padding:14px;border:1px solid #ffffff22;border-radius:16px;background:#ffffff08}
#qris-box .cl{font-weight:700;font-size:14px;margin:0 0 4px}
#qris-box .cd{font-size:12px;color:#a6abd6;margin:0 0 10px;line-height:1.5}
#qris-box .ctabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:0 0 10px}
#qris-box .ctab{padding:9px 4px;border-radius:12px;border:1px solid #ffffff2e;background:#1b1f3d;color:inherit;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
#qris-box .ctab.on{border-color:#a855f7;background:linear-gradient(90deg,#a855f733,#4f8cff33);box-shadow:0 0 0 1px #a855f7 inset}
#qris-box .cin{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #ffffff33;background:#0003;color:inherit;font:inherit;font-size:15px}
#qris-box .cin.bad{border-color:#ff8a8a}
#qris-box .crow{display:flex;gap:8px;margin-top:10px}
#qris-box .crow .gh{flex:1;text-align:center;font-weight:700;font-size:14px}
#qris-box .mtabs{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin:0 0 8px}
#qris-box .pnote{margin:8px 0 0;font-size:13px;font-weight:600;min-height:16px}
#qris-box .cbot{display:block;margin-top:10px;padding:10px;border-radius:12px;text-align:center;font-weight:700;font-size:14px;text-decoration:none;color:#fff;background:linear-gradient(90deg,#229ed9,#4f8cff)}
`}));

/* K7: pakai section #qris-box statis dari index.html bila sudah ada (fallback
   harga), jangan buat duplikat. render() mengganti isinya dengan versi dinamis. */
const box=document.getElementById('qris-box')||E('section',{id:'qris-box'}),msgEl=E('div',{c:'qm'});
const cols=document.querySelector('.cols');
if(!box.isConnected){if(cols&&cols.parentNode)cols.parentNode.insertBefore(box,cols);else(oldPar||document.querySelector('.w')||document.body).append(box)}

let view='plans',cur=null,showPlans=false,tokVal='',shownTok='',pid=0,busy=false;
const MS=(me.methods&&me.methods.length?me.methods:[{k:'gopay',n:'GoPay'}]);let method=MS[0].k;try{const z=LS.getItem('ac_m');if(z&&MS.some(x=>x.k===z))method=z}catch(e){}
const LOGO={gopay:'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#00AED6"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="12" cy="12" r="2.2" fill="#fff"/></svg>',shopee:'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#EE4D2D"/><path d="M7.2 9h9.6l-.8 8.2a1.2 1.2 0 0 1-1.2 1.1H9.2A1.2 1.2 0 0 1 8 17.2z" fill="#fff"/><path d="M9.6 9V8a2.4 2.4 0 0 1 4.8 0v1" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M13.4 11.9c-.5-.5-2.7-.7-2.7.5 0 1.5 2.9.9 2.9 2.4 0 1.1-2.2 1.2-3 .4" fill="none" stroke="#EE4D2D" stroke-width="1.2" stroke-linecap="round"/></svg>'};
const mLogo=k=>{const s=E('span',{s:'display:inline-flex;vertical-align:-4px;margin-right:6px'});s.innerHTML=LOGO[k]||'';return s};
const IC=(p,sz)=>{const e=document.createElement('span');e.style.cssText='display:inline-flex;vertical-align:-4px;margin-right:6px';e.innerHTML='<svg viewBox="0 0 24 24" width="'+(sz||18)+'" height="'+(sz||18)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';return e};
const mName=k=>(MS.find(x=>x.k===k)||MS[0]).n;
const say=(x,bad)=>{msgEl.textContent=x||'';msgEl.style.color=bad?'#ff8a8a':'#7dffb0'};
const sig=m=>JSON.stringify([m.dev,m.free,m.access&&[m.access.plan,m.access.left,m.access.exp]]);
async function reload(force){try{const n=await J('/api/me',NS),ch=sig(n)!==sig(me);me=n;if(ch||force)render()}catch(e){}}

function statusView(){
 const s=E('div',{c:'qs'});
 if(me.dev){s.append(t('Mode developer: render gratis. ','Developer mode: rendering is free. '),E('a',{href:'/auth/out',s:'color:inherit;text-decoration:underline',t:t('Keluar','Log out')}));return s}
 if(me.access){const a=me.access;s.textContent=t('Aktif: ','Active: ')+a.plan+(a.left!=null?' · '+t('sisa klip ','clips left ')+a.left:'')+' · '+t('sampai ','until ')+dt(a.exp);s.style.color='#7dffb0';return s}
 if(me.free){s.textContent=t('Kamu punya 3x klip GRATIS hari ini. Langsung buat klip sekarang! Setelah itu pilih paket di bawah.','You have 3 FREE clips today. Make one now! After that, pick a plan below.');s.style.color='#ffe08a';return s}
 s.textContent=t('Jatah gratis hari ini sudah habis (3 klip/hari). Pilih paket di bawah untuk lanjut membuat klip.','Your free clips for today are used up (3/day). Pick a plan below to keep clipping.');s.style.color='#ff8a8a';return s}

function plansView(){
 if(me.access&&!showPlans)return E('div',{s:'text-align:center'},E('button',{type:'button',c:'gh',onclick:()=>{showPlans=true;render()}},IC('<path d="M5 12h14"/><path d="M12 5v14"/>'),t('Perpanjang / beli paket lagi','Renew / buy another plan')));
 return E('div',{},E('div',{c:'pk'},me.plans.map(p=>E('button',{type:'button',c:'pc'+(p.k==='minggu'?' best':''),onclick:()=>start(p.k)},
  E('b',{t:p.n}),E('span',{c:'pr',t:rp(p.p)}),E('small',{t:(DESC[p.k]||['',''])[en()?1:0]}),E('span',{c:'by',t:t('Beli sekarang','Buy now')})))),methodRow(),ctRow())}

function methodRow(){if(MS.length<2)return null;
 const hint=method==='shopee'?t('Konfirmasi ShopeePay kadang lebih lambat. Setelah bayar, kirim screenshot bukti di bawah QR supaya token langsung aktif.','ShopeePay confirmation can be slower. After paying, upload your payment screenshot under the QR so your token activates right away.'):t('Biasanya terkonfirmasi otomatis dalam hitungan detik.','Usually confirmed automatically within seconds.');
 return E('div',{c:'cb'},E('div',{c:'cl',t:t('Pilih QRIS pembayaran','Choose a QRIS to pay with')}),
  E('div',{c:'cd',t:t('Dua QRIS tersedia. Keduanya bisa discan dari aplikasi apa saja (GoPay, ShopeePay, DANA, OVO, m-banking).','Two QRIS are available. Either can be scanned from any app (GoPay, ShopeePay, DANA, OVO, mobile banking).')}),
  E('div',{c:'mtabs'},MS.map(x=>E('button',{type:'button',c:'ctab'+(x.k===method?' on':''),onclick:()=>{method=x.k;try{LS.setItem('ac_m',x.k)}catch(e){}render()}},mLogo(x.k),x.n))),
  E('div',{c:'cd',s:'margin:8px 0 0',t:hint}))}
const shrink=f=>new Promise((ok,no)=>{const u=URL.createObjectURL(f),i=new Image();i.onload=()=>{let w=i.width,h=i.height;const s=Math.min(1,1400/Math.max(w,h));w=Math.max(1,Math.round(w*s));h=Math.max(1,Math.round(h*s));const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(i,0,0,w,h);URL.revokeObjectURL(u);
  let q=.8,d=c.toDataURL('image/jpeg',q);while(d.length>900000&&q>.3){q-=.1;d=c.toDataURL('image/jpeg',q)}d.length>950000?no(new Error(t('Gambar terlalu besar.','Image too large.'))):ok(d)};i.onerror=()=>{URL.revokeObjectURL(u);no(new Error(t('Gambar tidak bisa dibaca. Pakai JPG atau PNG.','Cannot read this image. Use JPG or PNG.')))};i.src=u});
function proofRow(){if(!me.proof||!cur||!cur.order)return null;
 const note=E('div',{c:'pnote'}),setN=(x,ok)=>{note.textContent=x||'';note.style.color=ok?'#7dffb0':'#ff8a8a'};
 const inp=E('input',{type:'file',accept:'image/*',s:'display:none',onchange:async e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f||busy)return;
  busy=true;setN(t('Membaca bukti bayar…','Reading your receipt…'),1);
  try{const d=await shrink(f),j=await post('/api/pay/proof',{order:cur.order,image:d});
   if(j.ok&&j.tok){busy=false;return paid(j.tok)}
   setN(j.msg||t('Bukti belum bisa diverifikasi.','Could not verify the receipt.'),j.review?1:0)}
  catch(x){setN(x.message,0)}busy=false}});
 return E('div',{c:'cb'},E('div',{c:'cl',t:t('Sudah bayar? Kirim screenshot bukti','Already paid? Upload your receipt')}),
  E('div',{c:'cd',t:t('Sistem membaca nominal, status, dan penerima secara otomatis. Kalau cocok, token langsung muncul di sini dan dikirim ke bot Telegram kamu.','We read the amount, status, and recipient automatically. If it matches, your token appears here and is sent to your Telegram bot.')}),
  E('button',{type:'button',c:'gh',onclick:()=>inp.click()},IC('<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>'),t('Pilih screenshot','Choose screenshot')),inp,note)}
async function start(k){const c=getCt();if(!c){const q=box.querySelector('.cin');if(q){q.classList.add('bad');q.focus()}return say(t('Isi kontak '+CT[ctType].n+' yang benar dulu.','Enter a valid '+CT[ctType].n+' contact first.'),1)}try{LS.setItem('ac_ct2',JSON.stringify({type:ctType,val:ctVal.trim()}))}catch(e){}say(t('Membuat QRIS…','Creating QRIS…'));try{const j=await post('/api/pay/create',{plan:k,contact:c,method});LS.setItem('ac_order',JSON.stringify({id:j.order}));cur={order:j.order,qr:j.qr,price:j.price,method:j.method||method};view='pay';say('');render();poll(j.order)}catch(e){say(e.message,1)}}
async function poll(order){const my=++pid;while(my===pid){await sleep(3000);if(my!==pid)return;const s=await status(order);if(my!==pid)return;
 if(s.st==='paid')return paid(s.tok);
 if(s.st==='expired'){if(!cur.late){cur.late=true;render()}continue}
 if(s.st==='none'){LS.removeItem('ac_order');view='plans';cur=null;say(t('QRIS kedaluwarsa. Pilih paket lagi.','QRIS expired. Pick a plan again.'),1);render();return}}}
async function paid(tok){pid++;LS.removeItem('ac_order');cur={tok};tokVal=shownTok=fmt(tok);view='done';
 try{await post('/api/pay/token',{token:tok});say(t('Token aktif otomatis. Silakan pakai Arkael Clipper.','Token activated automatically. Enjoy Arkael Clipper.'))}catch(e){say(t('Pembayaran diterima. Tekan Aktifkan di bawah.','Payment received. Press Activate below.'))}
 showPlans=false;await reload(true)}

const lib=()=>window.QRCode?Promise.resolve():new Promise(ok=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';s.onload=s.onerror=ok;document.head.append(s)});
function payView(){
 if(cur.late)return E('div',{c:'pay'},E('div',{s:'font-size:15px;margin:6px 0;color:#ffe08a',t:t('Waktu QRIS sudah habis.','The QRIS has expired.')}),
  E('div',{s:'font-size:13px;color:#a6abd6;margin:8px 0 12px',t:t('Kalau kamu SUDAH membayar tapi token belum muncul di web, hubungi bot Telegram atau admin kami dengan bukti transfer (lihat di bawah). Jangan bayar ulang QR ini.','If you ALREADY paid but no token shows on the web, contact our Telegram bot or the admin with your receipt (see below). Do not pay this QR again.')}),
  proofRow(),E('button',{type:'button',c:'gh',t:t('← Pilih paket lain','← Pick another plan'),onclick:()=>{pid++;LS.removeItem('ac_order');view='plans';cur=null;say('');render()}}));
 const q=E('div',{c:'qr'});
 lib().then(()=>{try{new QRCode(q,{text:cur.qr,width:230,height:230,correctLevel:QRCode.CorrectLevel.M})}catch(e){q.textContent=t('QR gagal dimuat','QR failed to load')}});
 return E('div',{c:'pay'},E('div',{s:'font-size:15px'},t('Bayar tepat ','Pay exactly ')),E('div',{s:'font-size:26px;font-weight:800;color:#9ad0ff',t:rp(cur.price)}),E('div',{s:'font-size:13px;color:#a6abd6'},mLogo(cur.method),'QRIS '+mName(cur.method)),q,
  E('div',{s:'font-size:13px;color:#a6abd6;margin-bottom:10px',t:t('Scan dengan aplikasi QRIS apa saja (GoPay, DANA, OVO, m-banking). Nominal harus pas sampai digit terakhir. Berlaku 15 menit. Token otomatis muncul setelah bayar.','Scan with any QRIS app. The amount must match exactly. Valid for 15 minutes. Your token appears automatically once paid.')}),
  proofRow(),E('button',{type:'button',c:'gh',t:t('← Pilih paket lain','← Pick another plan'),onclick:()=>{pid++;LS.removeItem('ac_order');view='plans';cur=null;say('');render()}}))}
const cpTok=async b=>{const x=shownTok;let ok=false;try{await navigator.clipboard.writeText(x);ok=true}catch(e){}if(!ok)try{const a=document.createElement('textarea');a.value=x;a.style.cssText='position:fixed;opacity:0';document.body.appendChild(a);a.select();ok=document.execCommand('copy');a.remove()}catch(e){}if(!ok)return prompt('Copy:',x);const o=b.textContent;b.textContent=t('Tersalin','Copied');setTimeout(()=>b.textContent=o,1800)};
function doneView(){return E('div',{c:'pay'},E('b',{t:t('Pembayaran diterima','Payment received')}),
 E('div',{s:'font-size:13px;margin:8px 0;color:#a6abd6',t:t('Simpan token ini (cadangan jika ganti perangkat).','Save this token (backup if you switch devices).')}),
 E('div',{s:'font-size:21px;font-weight:800;letter-spacing:1px;margin:10px 0;word-break:break-all',t:shownTok}),
 E('button',{type:'button',c:'gh',t:t('Salin token','Copy token'),onclick:e=>cpTok(e.currentTarget)}),' ',
 E('button',{type:'button',c:'gh',t:t('Tutup','Close'),onclick:()=>{view='plans';cur=null;render()}}))}

let ctVal='';try{ctVal=LS.getItem('ac_ct')||''}catch(e){}
const okCt=s=>/^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$/.test(s)||/^\+?\d[\d\s-]{8,16}$/.test(s)||/^@?[A-Za-z0-9_]{5,32}$/.test(s);
let ctType='tg';
try{const o=JSON.parse(LS.getItem('ac_ct2')||'null');if(o&&o.type){ctType=o.type;ctVal=o.val||''}else ctVal=''}catch(e){ctVal=''}
const CT={tg:{n:'Telegram',ph:'username, contoh: budi_123',phE:'username, e.g. budi_123',m:'text',id:'Isi username Telegram tanpa @ (min. 5 karakter).',en:'Telegram username without @ (min. 5 chars).'},
 wa:{n:'WhatsApp',ph:'nomor, contoh: 081234567890',phE:'number, e.g. 081234567890',m:'tel',id:'Nomor WhatsApp aktif. Awalan 0 otomatis jadi +62.',en:'Active WhatsApp number. A leading 0 becomes +62.'},
 em:{n:'Email',ph:'alamat email',phE:'email address',m:'email',id:'Alamat email yang bisa dihubungi.',en:'An email address we can reach.'}};
function getCt(){const v=ctVal.trim();
 if(ctType==='tg'){const u=v.replace(/^@/,'');return /^[A-Za-z0-9_]{5,32}$/.test(u)?'@'+u:''}
 if(ctType==='wa'){let d=v.replace(/[\s-]/g,'');if(/^0\d{8,13}$/.test(d))d='+62'+d.slice(1);else if(/^62\d{8,13}$/.test(d))d='+'+d;return /^\+\d{9,15}$/.test(d)?d:''}
 return /^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,}$/.test(v)&&v.length<=80?v:''}
let ctNote={t:'',ok:1};
async function ctSave(){const c=getCt();
 if(!c){ctNote={t:t('Kontak belum benar. Periksa isiannya.','That contact looks invalid.'),ok:0};return render()}
 try{LS.setItem('ac_ct2',JSON.stringify({type:ctType,val:ctVal.trim()}))}catch(e){}
 ctNote={t:t('Menyimpan…','Saving…'),ok:1};render();
 try{const j=await post('/api/contact',{contact:c});
  ctNote={t:t('Kontak tersimpan: ','Contact saved: ')+c+(j.tgStart===false?t(' · tapi belum Start di bot, tekan tombol biru lalu Start.',' · but you have not pressed Start in the bot yet.'):''),ok:j.tgStart===false?0:1}}
 catch(e){ctNote={t:e.message,ok:0}}
 render()}
async function ctCheck(){const c=getCt();
 if(!c){ctNote={t:t('Isi username Telegram dulu.','Enter your Telegram username first.'),ok:0};return render()}
 ctNote={t:t('Mengecek…','Checking…'),ok:1};render();
 try{const j=await J('/api/tg/check?u='+encodeURIComponent(c.slice(1)),NS);
  ctNote=j.ok?{t:t('Telegram terhubung. Token akan dikirim otomatis ke chat bot.','Telegram connected. Your token will be sent to the bot chat.'),ok:1}:{t:t('Belum terhubung. Tekan tombol biru di atas, tekan Start di bot, lalu cek lagi.','Not connected. Tap the blue button, press Start in the bot, then check again.'),ok:0}}catch(e){ctNote={t:e.message,ok:0}}
 render()}
function ctRow(){const c=CT[ctType];
 const inp=E('input',{c:'cin',type:c.m,placeholder:t(c.ph,c.phE),value:ctVal,maxlength:'80',autocomplete:'off',autocapitalize:'off',oninput:e=>{ctVal=e.target.value;e.target.classList.remove('bad');ctNote={t:'',ok:1};const n=box.querySelector('.cnote');if(n)n.textContent=''}});
 return E('div',{c:'cb'},E('div',{c:'cl',t:t('Kontak penerima token (wajib)','Token contact (required)')}),
  E('div',{c:'cd',t:t('Dipakai untuk mengirim token kalau tidak muncul di web.','Used to send your token if it does not show on the web.')}),
  E('div',{c:'ctabs'},Object.keys(CT).map(k=>E('button',{type:'button',c:'ctab'+(k===ctType?' on':''),t:CT[k].n,onclick:()=>{if(k!==ctType){ctType=k;ctVal='';ctNote={t:'',ok:1};render()}}}))),
  inp,E('div',{c:'cd',s:'margin:6px 0 0',t:t(c.id,c.en)}),
  ctType==='tg'&&me.bot?E('a',{c:'cbot',href:'https://t.me/'+me.bot+'?start=bayar',target:'_blank',rel:'noopener'},IC('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),t('Buka @'+me.bot+' lalu tekan Start','Open @'+me.bot+' and press Start')):null,
  ctType==='tg'&&me.bot?E('div',{c:'cd',s:'margin:6px 0 0',t:t('Wajib tekan Start sekali supaya bot boleh mengirim token ke kamu.','Press Start once so the bot can message you.')}):null,
  E('div',{c:'crow'},E('button',{type:'button',c:'gh',t:t('Simpan kontak','Save contact'),onclick:ctSave}),ctType==='tg'?E('button',{type:'button',c:'gh',t:t('Cek koneksi bot','Check bot link'),onclick:ctCheck}):null),
  E('div',{c:'cd cnote',s:'margin:8px 0 0;font-weight:600;color:'+(ctNote.ok?'#7dffb0':'#ff8a8a'),t:ctNote.t}))}
function tokenRow(){const inp=E('input',{placeholder:t('Punya token? Masukkan di sini','Have a token? Enter it here'),value:tokVal,oninput:e=>{tokVal=e.target.value}});
 return E('div',{c:'tk'},inp,E('button',{type:'button',c:'gh',t:t('Aktifkan','Activate'),onclick:async()=>{const v=inp.value.trim();if(!v)return say(t('Isi token dulu.','Enter your token first.'),1);
  try{await post('/api/pay/token',{token:v});LS.removeItem('ac_order');tokVal='';say(t('Token aktif. Silakan pakai Arkael Clipper.','Token activated.'));await reload(true)}catch(e){say(e.message,1)}}}))}
function contact(){const u=me.tg||'arqzey';const a=(h,x)=>E('a',{href:h,target:'_blank',rel:'noopener',t:x});/*hubungi-bot*/
 return E('div',{c:'ct'},t('Sudah bayar tapi token tidak muncul di web? Hubungi bot Telegram ','Paid but no token on the web? Contact our Telegram bot '),me.bot?a('https://t.me/'+me.bot,'@'+me.bot):t('kami','us'),t(' atau admin ',' or the admin '),a('https://t.me/'+u,'@'+u))}

function render(){box.replaceChildren(E('h2',{c:'qh'},IC('<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',20),t('Beli Paket','Buy a plan')),statusView(),view==='pay'&&cur?payView():view==='done'?doneView():plansView(),tokenRow(),msgEl,contact())}
render();

// buka pesanan dari bot Telegram (?o=ID)
try{const qo=new URLSearchParams(location.search).get('o');if(qo&&/^ac[a-z0-9]{6,40}$/.test(qo)){LS.setItem('ac_order',JSON.stringify({id:qo}));history.replaceState(null,'',location.pathname+location.hash);setTimeout(()=>box.scrollIntoView({behavior:'smooth',block:'start'}),500)}}catch(e){}
// lanjutkan pesanan QRIS yang belum selesai
try{const o=JSON.parse(LS.getItem('ac_order')||'null');if(o){const s=await status(o.id);
 if(s.st==='paid')await paid(s.tok);else if(s.st==='pending'){cur={order:o.id,qr:s.qr,price:s.price,method:s.method};view='pay';render();poll(o.id)}else if(s.st==='expired'){cur={order:o.id,late:true,method:s.method};view='pay';render();poll(o.id)}else LS.removeItem('ac_order')}}catch(e){}

// gerbang di sisi peramban: dev, paket aktif, atau jatah gratis boleh render
const F=window.fetch.bind(window);
const isRender=(u,o)=>{try{const s=typeof u==='string'?u:(u&&u.url)||String(u),m=String((o&&o.method)||(u&&u.method)||'GET').toUpperCase();return m==='POST'&&new URL(s,location.href).pathname==='/api/render'}catch(e){return false}};
window.fetch=async(u,o)=>{
 const isR=isRender(u,o);
 if(isR&&!me.dev){await reload();
  if(!me.access&&!me.free){view='plans';render();box.scrollIntoView({behavior:'smooth',block:'start'});say(t('Jatah gratis hari ini sudah habis (3 klip/hari). Pilih paket, bayar QRIS, lalu lanjut membuat klip.','Your free clips for today are used up (3/day). Pick a plan and pay with QRIS to continue.'),1);throw new Error(t('Jatah gratis hari ini sudah habis (3 klip/hari). Pilih paket di menu Beli Paket.','Your free clips for today are used up (3/day). Pick a plan in the Buy menu.'))}}
 const r=await F(u,o);if(isR&&!me.dev){[600,3000,10000].forEach(d=>setTimeout(reload,d))}return r};

// status selalu sinkron dengan server (bayar di HP, pakai di PC, dll.)
const tick=()=>{if(!document.hidden&&view!=='pay')reload()};
setInterval(tick,8000);document.addEventListener('visibilitychange',tick);window.addEventListener('focus',tick);
})();
