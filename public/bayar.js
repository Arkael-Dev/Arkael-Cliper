(async()=>{
let me;try{me=await(await fetch('/api/me')).json()}catch(e){return}
if(!me.pay)return;
const en=()=>/^en/.test(document.documentElement.lang||navigator.language),rp=n=>'Rp'+n.toLocaleString('id-ID'),LS=localStorage;
const old=document.getElementById('donasi-box');if(old)old.remove();
const box=document.createElement('section');box.style.cssText='margin:14px auto;text-align:center;max-width:620px;color:var(--mu,#9ea3cc)';
const lk='color:inherit;text-decoration:underline';
box.innerHTML=me.dev?(en()?'Developer mode: rendering is free.':'Mode developer: render gratis.')+' <a style="'+lk+'" href="/auth/out">'+(en()?'Log out':'Keluar')+'</a>'
 :(en()?'Each clip costs ':'Setiap klip ')+rp(me.price)+(en()?' (QRIS). Pay when you render.':' (QRIS). Bayar saat render.')+(me.gh?' · <a style="'+lk+'" href="/auth/github">'+(en()?'Developer login':'Login developer')+'</a>':'');
(document.querySelector('.w')||document.body).append(box);
if(me.dev)return;
const J=(u,o)=>fetch(u,o).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||'Error');return j});
const status=id=>J('/api/pay/status/'+id).catch(()=>({st:'none'}));
const lib=()=>window.QRCode?Promise.resolve():new Promise(ok=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';s.onload=s.onerror=ok;document.head.append(s)});
function ask(qr,price){return new Promise((ok,no)=>{
 const ov=document.createElement('div');ov.style.cssText='position:fixed;inset:0;background:#000b;z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
 ov.innerHTML='<div style="background:#11172b;color:#e6eefb;border-radius:16px;padding:18px;max-width:340px;width:100%;text-align:center"><b></b><div data-q style="background:#fff;padding:12px;border-radius:12px;display:inline-block;margin:12px 0"></div><div data-s style="min-height:20px;font-size:14px;color:#a6abd6"></div><button type="button" style="margin-top:10px;padding:8px 16px;border-radius:10px;border:1px solid #ffffff33;background:none;color:inherit"></button></div>';
 const $=s=>ov.querySelector(s);$('b').textContent=(en()?'Pay ':'Bayar ')+rp(price)+(en()?' for 1 clip (exact amount)':' untuk 1 klip (nominal harus pas)');lib().then(()=>{try{new QRCode($('[data-q]'),{text:qr,width:240,height:240,correctLevel:QRCode.CorrectLevel.M})}catch(e){$('[data-q]').textContent='QR gagal dimuat'}});
 $('[data-s]').textContent=en()?'Scan with any QRIS app. Waiting for payment...':'Scan dengan aplikasi QRIS apa saja. Menunggu pembayaran...';$('button').textContent=en()?'Cancel':'Batal';
 let live=true;const end=(f,v)=>{live=false;ov.remove();f(v)};
 $('button').onclick=()=>end(no,new Error(en()?'Payment cancelled.':'Pembayaran dibatalkan.'));
 document.body.append(ov);
 (async()=>{const o=JSON.parse(LS.getItem('ac_order')||'{}');while(live){await new Promise(s=>setTimeout(s,3000));if(!live)return;const s=await status(o.order);
  if(s.st==='paid')return end(ok,o.order);if(s.st==='expired'||s.st==='none'){LS.removeItem('ac_order');return end(no,new Error(en()?'QRIS expired, press render again.':'QRIS kedaluwarsa, tekan render lagi.'))}}})()})}
async function pay(){
 let o=JSON.parse(LS.getItem('ac_order')||'null');
 if(o){const s=await status(o.order);if(s.st==='paid')return o.order;if(s.st!=='pending')o=null}
 if(!o){const j=await J('/api/pay/create',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});o=j;LS.setItem('ac_order',JSON.stringify(j))}
 return ask(o.qr,o.price||me.price)}
const F=window.fetch.bind(window);
window.fetch=async(u,o)=>{
 if(String(u)==='/api/render'&&o&&o.method==='POST'){const b=JSON.parse(o.body),id=await pay();b.order=id;o={...o,body:JSON.stringify(b)};
  const r=await F(u,o);if(r.ok)LS.removeItem('ac_order');return r}
 return F(u,o)};
})();
