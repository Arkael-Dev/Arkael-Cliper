/*===== BACKEND ARKAEL AI (dipisah dari server.js) =====*/
/* Semua kode khusus Arkael AI ada di file ini — router /v1 OpenAI-compatible,
   semua agen (trading/coding/makalah/agama/manhua/trending), rantai provider
   (Gemini/OpenRouter/Pollinations/OpenAI/AtmoRouter), free gate + kuota AI,
   /api/tts, /api/image, /api/zip.
   server.js (Clipper) memuat modul ini lewat require('./arkael-ai')(app, deps).
   SATU proses, SATU repo — yang dipisah hanya file-nya, bukan servernya.
   JANGAN ubah perilaku/URL/format respons/kuota/prompt di sini tanpa alasan:
   ini murni pemindahan dari server.js. */
const express=require('express');
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');
/* K4 (3 Des 2026): /api/zip memakai execFile via zipRun — require ini tertinggal
   saat pisah file dari server.js (di sana execFile di-require di baris 1). */
const {execFile}=require('child_process');

module.exports=function registerAI(app,deps){
  const id=deps.id,chatIp=deps.chatIp;

  /*--- Middleware AI: vhost Arkael AI, parser /api/zip + /v1, JSON global ---*/
  /*vhost Arkael AI: domain arkaelai.us.ci dilayani dari ARKAEL_AI_DIR (clone repo Arkael-Ai).
    Dipasang SEBELUM static Clipper agar '/' tidak direbut public/index.html.
    Kalau direktori/file belum ada, express.static meneruskan ke handler Clipper normal (tanpa 500).*/
  const AI_HOST=String(process.env.ARKAEL_AI_HOST||'arkaelai.us.ci').trim().toLowerCase(),AI_DIR=String(process.env.ARKAEL_AI_DIR||'/home/clip/arkael-ai');
  const aiStatic=express.static(AI_DIR,{index:'index.html',setHeaders:(res,p)=>{if(/\.html?$/i.test(p))res.setHeader('Cache-Control','no-cache')}});
  app.use((q,r,next)=>{if(String(q.hostname||'').toLowerCase()!==AI_HOST)return next();aiStatic(q,r,()=>next())});
  app.use('/api/zip',express.raw({type:'application/zip',limit:'502mb'}));
  app.use('/api/convert-so',express.raw({type:'application/zip',limit:'102mb'}));
  app.use('/v1/chat/completions',express.json({limit:'5mb'}));
  app.use(express.json({limit:'1mb'}));

async function customUrl(base){let x;try{x=new URL(String(base||'').trim().replace(/\/+$/,'').replace(/\/chat\/completions$/,'')+'/chat/completions')}catch(e){throw new Error('Base URL tidak valid')}
 if(x.protocol!=='https:'||x.port)throw new Error('Base URL harus https tanpa port khusus');
 const ips=await require('dns').promises.lookup(x.hostname,{all:true});
 if(ips.some(({address:a})=>!/^(\d+\.){3}\d+$/.test(a)?!/^[23]/.test(a):/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[345]\d)\./.test(a)))throw new Error('Base URL mengarah ke jaringan internal, ditolak');
 return x.href}
async function ai(p,key,model,prompt,base,json=true){
 let u,h={'Content-Type':'application/json'},b,pick;
 if(p==='gemini'){u=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;h['x-goog-api-key']=key;b={contents:[{parts:[{text:prompt}]}]};if(json)b.generationConfig={responseMimeType:'application/json'};pick=j=>j.candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('')}
 else if(p==='anthropic'){u='https://api.anthropic.com/v1/messages';h['x-api-key']=key;h['anthropic-version']='2023-06-01';b={model,max_tokens:16000,messages:[{role:'user',content:prompt}]};pick=j=>j.content.filter(p=>p.type==='text').map(p=>p.text).join('')}
 else{u=p==='openai'?'https://api.openai.com/v1/chat/completions':p==='deepseek'?'https://api.deepseek.com/chat/completions':p==='custom'?await customUrl(base):'https://openrouter.ai/api/v1/chat/completions';h.Authorization='Bearer '+key;b={model,messages:[{role:'user',content:prompt}]};pick=j=>j.choices[0].message.content}
 const r=await fetch(u,{method:'POST',redirect:'error',headers:h,body:JSON.stringify(b)}),j=await r.json();
 if(!r.ok)throw new Error(JSON.stringify(j.error||j).slice(0,300));return pick(j)}
/* Index sticky rotasi key Yeta (harus let — rantai const di bawah tidak
   bisa diubah). Di-reset ke 0 tiap restart server. */
let yetaKeyIdx=0;
/*freeai*/const FREEMARK='ARKAEL-GRATIS',isFree=k=>String(k||'').trim().toUpperCase()===FREEMARK,
 freeKeys=()=>{const e=process.env;return[...String(e.GEMINI_KEYS||'').split(','),e.GEMINI_KEY,e.GEMINI_KEY_2,e.GEMINI_KEY_3,e.GEMINI_KEY_4,e.GEMINI_KEY_5,e.GEMINI_API_KEY].map(x=>String(x||'').trim()).filter((x,i,a)=>x&&a.indexOf(x)===i)},
 FU={},FT={d:'',n:0},freeModel=()=>process.env.FREE_MODEL||process.env.AI_MODEL||'gemini-3.5-flash-lite',
 freeGate=(q,provider)=>{if(!freeKeys().length&&!pollKey()&&!openaiKeys().length)throw new Error('Kunci gratis belum tersedia. Pakai API key sendiri.');
  const d=new Date(Date.now()+7*36e5).toISOString().slice(0,10),ip=String(q.headers['cf-connecting-ip']||String(q.headers['x-forwarded-for']||'').split(',')[0]||q.ip||'x').trim();
  if(FT.d!==d){FT.d=d;FT.n=0;for(const k in FU)delete FU[k]}
  if(FT.n>=(+process.env.FREE_DAILY||200))throw new Error('Jatah kunci gratis hari ini sudah habis untuk semua pengguna. Coba besok atau pakai API key sendiri.');
  if((FU[ip]||0)>=(+process.env.FREE_PER_IP||3))throw new Error('Jatah kunci gratis kamu hari ini habis ('+(+process.env.FREE_PER_IP||3)+'x). Coba besok atau pakai API key sendiri.');
  FU[ip]=(FU[ip]||0)+1;FT.n++},
/*router-pribadi: gabung semua key gratis jadi 1 jalur fallback.
 Urutan: Gemini (terjemahan ID terbaik) -> OpenRouter (model gratis $0) -> Pollinations -> OpenAI (berbayar, pakai saldo OpenAI).
 Semua OpenAI-compatible, tanpa Docker / tanpa service baru, supaya VPS murah tetap ringan.
 Env: GEMINI_KEYS / GEMINI_KEY (sudah ada), POLLINATIONS_KEY (WAJIB key — anonim dites 1 Des 2026:
 cuma 'hi' yang lolos, prompt asli 401 'A valid API key is required'; kalau ada key, pakai
 POLLINATIONS_MODEL default z-ai/glm-5.3-flash),
 OPENAI_API_KEY (berbayar - OpenAI tidak ada tier gratis untuk API, perlu saldo di platform.openai.com),
 OPENAI_MODEL default gpt-4o-mini (paling hemat), POLLINATIONS_MODEL, ROUTER_TIMEOUT_MS (default 20000).
 OPENROUTER_API_KEY (gratis - buat di openrouter.ai/keys; model gratis $0, ada batas harian),
 OPENROUTER_MODEL default nvidia/nemotron-3-ultra-550b-a55b:free, OPENROUTER_MODEL_2 default
 baidu/ernie-5.5-flash-preview:free (2 utama rantai gratis) + 10 fallback (orFreeModels):
 Lightning, Super VL (vision), Gemma 4 31B/26B, Particle-1, Flint latest/v1.1,
 LFM3, Nano Omni, openrouter/free; tool-call gratis pakai scaledown/toolcall.
 RUNCRATE_API_KEY (gratis mingguan, reset Senin; 5 model teks: Qwen3.8-Flash,
 GPT-OSS-120B, DeepSeek V4.1 Flash, GLM 5.3 Flash, GLM 5.3 — langkah Runcrate
 setelah OpenRouter di rantai gratis; dilewati bila ada gambar).
 Key JANGAN dikirim lewat chat — isi langsung di VPS lewat .env / systemd Environment. */
/*AtmoRouter (untuk web Arkael AI): provider berbayar per token, OpenAI-compatible,
  base https://atmorouter.dev/v1. Env: ATMO_ROUTER_API_KEY (alias ATMOROUTER_API_KEY),
  ATMO_ROUTER_BASE (opsional, default https://atmorouter.dev/v1 — untuk test lokal),
  ATMO_ROUTER_MODEL (opsional, model default untuk "arkael-ai", default termurah).
  Key dipasang user sendiri di VPS lewat prompt interaktif, JANGAN dikirim lewat chat.
  ID model di ATMO_MODELS adalah tebakan terbaik dari atmorouter.dev/pricing —
  WAJIB dikonfirmasi lewat GET /v1/models AtmoRouter pakai key sebelum mengandalkan
  pemetaan katalog; kalau ID salah, panggilan gagal lalu jatuh ke rantai lama.
  Kalau key belum dipasang, /v1 tetap jalan seperti biasa (fallback rantai lama). */
 ATMO_BASE=()=>String(process.env.ATMO_ROUTER_BASE||'https://atmorouter.dev/v1').replace(/\/+$/,''),
 atmoKey=()=>String(process.env.ATMO_ROUTER_API_KEY||process.env.ATMOROUTER_API_KEY||'').trim(),
 atmoDefaultModel=()=>String(process.env.ATMO_ROUTER_MODEL||'zai/glm-5.3-flash').trim(),
 /* Yeta (paket Unlimited): 4 model bahasa dilayani LANGSUNG dari
    https://platform.yeta.ai/v1 (OpenAI-compatible), BUKAN lewat AtmoRouter
    dan BUKAN rantai gratis — TAPI hanya bila pemanggil memegang token
    aiYeta yang masih berlaku (atau dev). Tiga model terakhir SUDAH ada di
    ATMO_MODELS, jadi routing dipilih dari token pemanggil: aiYeta/dev ->
    Yeta, lainnya -> rute lama (Atmo/rantai gratis). Hanya Uncensored yang
    tidak ada di ATMO_MODELS, jadi tanpa aiYeta/dev -> 403. Key dari env
    YETA_API_KEYS (pisah koma) atau YETA_API_KEY tunggal — hanya dibaca
    server-side, JANGAN pernah dikirim ke browser. Bila satu model Yeta
    gagal (kredit/429/5xx), otomatis coba model Yeta berikutnya sesuai
    urutan YETA_MODELS; bila key gagal karena auth/saldo/rate-limit,
    otomatis pindah ke key berikutnya (sticky: tetap di key itu selama
    berhasil). Semua gagal -> 502. Pemegang aiYeta TIDAK PERNAH jatuh ke
    AtmoRouter (tidak punya kuota). */
 YETA_MODEL='deepseek-v4.1-flash-uncensored',
 YETA_MODELS=['deepseek-v4.1-flash-uncensored','deepseek-v4.1-flash','glm-5.3-flash','kimi-k3.1-pro'],
 yetaKey=()=>String(process.env.YETA_API_KEY||'').trim(),
 /* Daftar key Yeta: YETA_API_KEYS (pisah koma, spasi/entri kosong
    dibuang) bila diset, kalau tidak fallback ke YETA_API_KEY tunggal.
    Dibaca lazy per request. yetaKeyIdx = index key saat ini (sticky).
    Log HANYA nomor index (key#N), jangan pernah log nilai key. */
 yetaKeys=()=>{const list=String(process.env.YETA_API_KEYS||'').split(',').map(s=>s.trim()).filter(Boolean);if(list.length)return list;const one=yetaKey();return one?[one]:[]},
 /* Gagal karena KEY-nya (bukan modelnya): auth/saldo/rate-limit — HTTP
    401/402/429, atau pesan saldo (insufficient balance dkk) di status
    apa pun. Key seperti ini tidak akan berhasil bila dicoba lagi di
    model lain dalam request yang sama, jadi pindah ke key berikutnya. */
 yetaKeyFail=e=>{const m=String(e&&e.message||e);const s=m.match(/HTTP\s+(\d{3})/);if(s){const c=+s[1];if(c===401||c===402||c===429)return true}return/insufficient|balance|credit|quota|rate.?limit/i.test(m)},
 yetaBase=()=>'https://platform.yeta.ai/v1',
 /* Layak fallback ke model Yeta berikutnya? Hanya gagal backend Yeta:
    kredit habis (402), rate limit (429), error server (5xx), jaringan/
    timeout, atau jawaban kosong. Error user (400/401/403/404 tanpa kata
    kunci saldo) TIDAK di-fallback — langsung dilempar ke pemanggil. */
 yetaFallbackOk=e=>{const m=String(e&&e.message||e);if(/client-gone/i.test(m))return false;const s=m.match(/HTTP\s+(\d{3})/);if(s){const c=+s[1];if(c===402||c===429||c>=500)return true;if(/insufficient|balance|credit|quota|rate.?limit|overloaded/i.test(m))return true;return false}return true},
 ATMO_MODELS={
  'arkael-ai':null, /* null = pakai atmoDefaultModel() */
  'glm-5.3-flash':'zai/glm-5.3-flash', /* rute lama az/FW-GLM-5.3-Flash sudah tidak ada di upstream (cek /v1/models 24 Des 2026 dua kali); zai ada di kedua cek */
  'deepseek-v4.1-flash':'ali/deepseek-v4.1-flash', /* Hemat 1x, $0.003375/$0.0135 per 1jt stabil di dua cek /v1/models 24 Des 2026; rute ds/ tidak ada, rute cb/ cooling down/no_capacity dan harganya melonjak */
  'minimax-m3.1-flash':'mm/MiniMax-M3.1-Flash', /* Hemat 1x, $0.000375/$0.0015 per 1jt, konteks 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 3 Des 2026 */
  'minimax-m2.5':'mm/MiniMax-M2.5', /* casing ID belum pasti (di pricing: mm/MiniMax-M2.5-highspeed) */
  'minimax-m2.7':'mm/MiniMax-M2.7', /* Hemat 2x, $0.00075/$0.003 per 1jt, konteks 205K — ID dikonfirmasi GET /v1/models AtmoRouter 3 Des 2026 */
  'deepseek-v4-pro':'ds/deepseek-v4-pro',
  'glm-5.3':'zai/glm-5.3',
  'mistral-medium-3.5':'mv/mistral-medium-3-5',
  'mistral-large-4':'mv/mistral-large-4', /* Fallback ASMR 18+ bila DeepSeek menolak adegan — Mistral paling longgar di AtmoRouter; ID dikonfirmasi GET /v1/models publik 6 Des 2026 */
  'gpt-6-luna':'cx/gpt-6-luna', /* Seimbang 13x, $0.00475/$0.02375 per 1jt, konteks 400K — provider Codex, BUKAN oai/gpt-6-luna ($0.025); ID dikonfirmasi GET /v1/models AtmoRouter 3 Des 2026 */
  'grok-4.7':'grok/grok-4.7', /* di pricing: grok/grok-4.7-build-fast $0.01/$0.03 per 1jt */
  'gpt-5.4-mini':'az/gpt-5.4-mini', /* Hemat 2x, $0.001875/$0.01125 per 1jt, konteks 400K — harga dari katalog AtmoRouter 3 Des 2026 */
  'glm-5.4':'zai/glm-5.4', /* Hemat 2x, $0.0035/$0.011 per 1jt, konteks 1jt — harga dari katalog AtmoRouter 3 Des 2026 */
  'claude-haiku-5.5':'nebula/claude-haiku-5-5', /* Seimbang 3x, $0.01/$0.05 per 1jt, konteks 1jt — harga dari katalog AtmoRouter 3 Des 2026 */
  'gpt-5.6-terra':'nebula/gpt-5.6-terra', /* Seimbang 3x, $0.03/$0.05 per 1jt, konteks 1jt — harga dari katalog AtmoRouter 3 Des 2026 */
  'gemini-4-hydrogen':'ag/gemini-4-hydrogen', /* Seimbang 4x, $0.01875/$0.09375 per 1jt (rute ag, lebih murah dari nebula $0.07/$0.095) — ganti rute 9 Des 2026 */
  'gpt-6.2-sol':'nebula/gpt-6.2-sol', /* Seimbang 13x, $0.06/$0.24 per 1jt, konteks 628K — harga dari katalog AtmoRouter 3 Des 2026 */
  'claude-sonnet-5.5':'cc/claude-sonnet-5-5', /* Spesial Sonnet 15x; resmi $2/$10 per 1jt, AtmoRouter diskon 80% jadi $0,40/$2,00; hanya kunci paket Spesial Sonnet */
  'qwen3.8-flash':'alicn/qwen3.8-flash', /* Hemat 2x, $0.00375/$0.01175 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'minimax-m3':'mm/MiniMax-M3', /* Hemat 1x, $0.00075/$0.003 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'minimax-m4':'mm/MiniMax-M4', /* Hemat 2x, $0.002/$0.00775 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'deepseek-v4.1-flash-1017':'alicn/deepseek-v4.1-flash-1017', /* Hemat 2x, $0.00375/$0.015 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'gpt-5.6-luna':'cx/gpt-5.6-luna', /* Seimbang 3x, $0.0045/$0.027 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'kimi-k2.7-code':'alicn/kimi-k2.7-code', /* Seimbang 9x, $0.02375/$0.1 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'gemini-3.8-flash':'nebula/gemini-3.8-flash', /* Seimbang 9x, $0.055/$0.07 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'kimi-k3.1-pro':'alicn/kimi-k3.1-pro', /* Seimbang 13x, $0.05/$0.25 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'kimi-k3':'kiro/kimi-k3', /* Frontier 27x, $0.15/$0.75 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
  'claude-opus-5.5':'nebula/claude-opus-5-5', /* Frontier 27x, $0.75/$3.75 per 1jt — ID dikonfirmasi GET /v1/models AtmoRouter 6 Des 2026 */
 /* Model murah baru 9 Des 2026 (harga dari screenshot pricing AtmoRouter) */
 'glm-4.6v':'zai/glm-4.6v', /* Hemat 1x, $0.00075/$0.00225 per 1jt, vision, konteks 200K */
 'qwen3.8-omni-flash':'alicn/qwen3.8-omni-flash', /* Hemat 2x, $0.00375/$0.01175 per 1jt */
 'qwen3.8-max':'alicn/qwen3.8-max', /* Seimbang 9x, $0.05/$0.15 per 1jt */
 'kimi-k2.6':'alicn/kimi-k2.6', /* Seimbang 9x, $0.02375/$0.1 per 1jt, konteks 262K */
 'glm-5.2':'alicn/glm-5.2', /* Seimbang 9x, $0.035/$0.11 per 1jt */
 'mimo-v2.6-flash':'mimotp/mimo-v2.6-flash', /* Seimbang 3x, $0.035/$0.07 per 1jt */
 'mimo-v2.6-pro':'mimotp/mimo-v2.6-pro', /* Seimbang 13x, $0.10875/$0.2175 per 1jt */
 'qwen3-coder-next':'kiro/qwen3-coder-next', /* Seimbang 13x, $0.075/$0.375 per 1jt, khusus coding, konteks 256K */
 /* Model Pro baru 9 Des 2026 (harga dari screenshot pricing AtmoRouter) */
 'gpt-6-astra':'nebula/gpt-6-astra', /* Frontier 27x, $0.15/$0.9 per 1jt (rute nebula; rute oai $7.475/$37.375 jauh lebih mahal) */
 'gpt-6.1-terra':'apex/gpt-6.1-terra', /* Frontier 27x, $0.09/$0.45 per 1jt (rute apex; rute oai $0.7475/$3.7375) */
 'gpt-6-sol':'oai/gpt-6-sol', /* Frontier 56x, $1.495/$7.475 per 1jt */
 'gpt-6.1-sol':'oai/gpt-6.1-sol', /* Frontier 56x, $1.495/$7.475 per 1jt */
 'claude-fable-5-1':'cc/claude-fable-5-1', /* Frontier 56x, $5.675/$28.375 per 1jt — rute nebula mati total (cek 24 Des 2026), cc satu-satunya pengganti */
 'claude-fable-5-2':'apex/claude-fable-5-2', /* Frontier 27x, $0.72/$3.6 per 1jt */
 'gpt-5.4':'oai/gpt-5.4', /* Frontier 76x, $1.74375/$10.4625 per 1jt */
 'gpt-5.5':'oai/gpt-5.5', /* Frontier 155x, $3.5375/$21.225 per 1jt */
 'gpt-5.6-sol':'oai/gpt-5.6-sol', /* Frontier 112x, $2.99/$14.95 per 1jt */
 'gpt-6.2-astra':'oai/gpt-6.2-astra', /* Frontier 224x, $5.98/$29.9 per 1jt */
 'gemini-4-carbon':'ag/gemini-4-carbon', /* Frontier 146x, $3.9/$19.5 per 1jt */
 'gemini-4-neon':'ag/gemini-4-neon', /* Frontier 110x, $2.925/$14.625 per 1jt */
 /* Model baru 10 Des 2026 (CodeBuddy / CodeBuddy CN / DS / Grok / KC — harga dari screenshot pricing AtmoRouter 10 Des 2026) */
 'deepseek-v4.1-flash-sg':'cb/deepseek-v4.1-flash-sg', /* Hemat 1x, $0.00525/$0.021 per 1jt, konteks 1M, max output 393K — rute CodeBuddy termurah */
 'hy3':'cb/hy3', /* Hemat 1x, $0.0063/$0.0261 per 1jt, konteks 192K, max output 64K */
 'deepseek-flash':'ds/deepseek-flash', /* Hemat 1x, $0.0075/$0.03 per 1jt, konteks 1M, max output 393K */
 'hy4-preview':'cbcn/hy4-preview', /* Seimbang 3x, $0.03753/$0.112545 per 1jt, konteks 1M, max output 64K */
 'kimi-k2.5':'cbcn/kimi-k2.5', /* Seimbang 3x, $0.0285/$0.1425 per 1jt, konteks 164K, max output 32K */
 'kimi-k2.7':'cbcn/kimi-k2.7', /* Seimbang 3x, $0.045125/$0.19 per 1jt, konteks 262K, max output 32K — beda dari kimi-k2.7-code */
 'kimi-k2.8-preview':'cbcn/kimi-k2.8-preview', /* Seimbang 3x, $0.045125/$0.19 per 1jt, konteks 1M, max output 32K */
 'kimi-k3.1-pro-highspeed':'alicn/kimi/kimi-k3.1-pro-highspeed', /* Seimbang 3x, $0.1/$0.5 per 1jt — varian highspeed Kimi K3.1 Pro, jauh lebih murah dari rute biasa */
 'gpt-5.3-codex':'cb/gpt-5.3-codex', /* Seimbang 3x, $0.07875/$0.63 per 1jt, khusus coding, konteks 1M, max output 128K */
 'deepseek-v4-flash':'cbcn/deepseek-v4-flash', /* Seimbang 3x, $0.11/$0.33 per 1jt, konteks 1M, max output 128K */
 'hy4flash-free':'cbcn/hy4flash-free', /* Seimbang 3x, $0.043/$0.1295 per 1jt, konteks 1M, max output 64K */
 'space-bunny':'cbcn/space-bunny', /* Seimbang 3x, $0.075/$0.3 per 1jt, konteks 1M, max output 128K */
 'hy4std':'cbcn/hy4std', /* Seimbang 9x, $0.417/$1.2505 per 1jt, konteks 1M, max output 64K */
 'glm-5.1':'cbcn/glm-5.1', /* Seimbang 9x, $0.7/$2.2 per 1jt, konteks 200K, max output 48K */
 'grok-4.5':'grok/grok-4.5', /* Seimbang 9x, $0.25/$0.75 per 1jt, konteks 500K */
 'grok-4.6':'grok/grok-4.6', /* Seimbang 3x, $0.105/$0.315 per 1jt, konteks 500K */
 'grok-4.7-build-fast':'grok/grok-4.7-build-fast', /* Seimbang 13x, $0.5/$1.5 per 1jt, konteks 500K */
 'step-5':'cbcn/step-5', /* Seimbang 9x, $0.5/$1.35 per 1jt, konteks 1M, max output 64K */
 'step-5-preview':'cbcn/step-5-preview', /* Seimbang 9x, $0.5/$1.35 per 1jt, konteks 1M, max output 64K */
 'k3':'alicn/kimi-k3', /* Frontier 56x, $0.75/$3.75 per 1jt — rute kc mati total (cek 24 Des 2026) */
 'k3-256k':'alicn/kimi-k3', /* Frontier 56x, $0.75/$3.75 per 1jt — rute kc mati total, model sama dengan k3 */
 'k3.1-pro':'alicn/kimi-k3.1-pro', /* Frontier 27x, $0.05/$0.25 per 1jt — rute kc mati total (cek 24 Des 2026) */
 'claude-opus-4.5':'kiro/claude-opus-4.5', /* Frontier 27x, $0.8375/$4.1875 per 1jt, 83.2% off official — beda dari claude-opus-5.5 */
 'k3.1-pro-highspeed':'alicn/kimi/kimi-k3.1-pro-highspeed', /* Frontier 56x, $1.49/$7.45 per 1jt — rute kc mati total (cek 24 Des 2026) */
 'claude-fable-5':'cc/claude-fable-5', /* Frontier 56x, $2.5/$12.5 per 1jt, 75% off official — Fable 5 polos, beda dari fable-5-1/5-2; rute cc/ lebih murah dari az/ $3.725/$18.625 */
 /* Model Muse (Meta, provider mai) — khusus paket Spesial ProMax (Rp50.000, 10 jt, 30 hari).
    Multiplier dihitung dari biaya (blended=(in+out)/2, M≈12,5×blended, acuan Sonnet 15x markup ~2,27x).
    ID dikonfirmasi GET /v1/models AtmoRouter publik 3 Des 2026. */
 'muse-ember-1.0':'mai/muse-ember-1.0', /* ProMax 1x, $0,025/$0,125 per 1jt — Muse paling hemat */
 'muse-spark-1.2-contributor':'mai/muse-spark-1.2-contributor', /* ProMax 1x, $0,0625/$0,125 per 1jt */
 'muse-spark-1.3-contributor':'mai/muse-spark-1.3-contributor', /* ProMax 1x, $0,0625/$0,125 per 1jt */
 'muse-spark-1.3':'mai/muse-spark-1.3', /* ProMax 9x, $0,3125/$1,0625 per 1jt */
 'muse-spark-1.1':'mai/muse-spark-1.1', /* ProMax 21x, $0,78125/$2,65625 per 1jt */
 'muse-spark-1.2':'mai/muse-spark-1.2', /* ProMax 21x, $0,78125/$2,65625 per 1jt */
 'muse-wonder-1.0':'mai/muse-wonder-1.0', /* ProMax 94x, $2,5/$12,5 per 1jt — Muse paling mahal, multiplier tinggi */
 /* Model baru 24 Des 2026 (cek /v1/models upstream): yang murah + yang pro. */
 'mistral-5.0-nano':'mv/mistral-5-0-nano', /* Hemat 1x, $0.004725/$0.0135 per 1jt */
 'mistral-5.0-flash':'mv/mistral-5-0-flash', /* Hemat 2x, $0.00945/$0.027 per 1jt */
 'minimax-m2.5-highspeed':'mm/MiniMax-M2.5-highspeed', /* Hemat 1x, $0.0015/$0.006 per 1jt */
 'minimax-m2.7-highspeed':'mm/MiniMax-M2.7-highspeed', /* Hemat 1x, $0.0015/$0.006 per 1jt */
 'deepseek-v4.1-flash-1214':'ali/deepseek-v4.1-flash-1214', /* Hemat 2x, $0.018375/$0.0735 per 1jt */
 'deepseek-v4-pro-0813':'ali/deepseek-v4-pro-0813', /* Hemat 2x, $0.01485/$0.04455 per 1jt */
 'claude-sonnet-5':'az/claude-sonnet-5', /* Frontier 27x, $1.13/$5.65 per 1jt */
 'claude-opus-5':'kiro/claude-opus-5', /* Frontier 27x, $1.2375/$6.1875 per 1jt */
 'claude-opus-4.8':'kiro/claude-opus-4.8', /* Frontier 27x, $0.9375/$4.6875 per 1jt */
 'qwen4-max':'ali/qwen4-max', /* Seimbang 13x, $0.9375/$2.8125 per 1jt */
 'qwen3.8-2.4t-a95b':'ali/qwen3.8-2.4t-a95b', /* Frontier 27x, $1.945/$5.835 per 1jt */
 'gpt-6.3-astra':'cx/gpt-6.3-astra', /* Frontier 94x, $4/$20 per 1jt */
 'claude-sonnet-5.6':'cc/claude-sonnet-5-6', /* Seimbang 3x, $0.075/$0.375 per 1jt — baru 24 Des 2026 */
 'kimi-k3.2-flash':'cbcn/kimi-k3.2-flash', /* Seimbang 9x, $0.15075/$0.603 per 1jt — baru 24 Des 2026 */
 },
 atmoModelFor=m=>{if(!m||m==='auto')return atmoDefaultModel();const v=ATMO_MODELS[String(m).toLowerCase()];return v===undefined?null:(v||atmoDefaultModel())},
 /* Rute cadangan model yang sama bila rute utama upstream 503
    model_route_cooling_down/no_capacity (terbukti 24 Des 2026 pada
    cb/deepseek-v4.1-flash: rute termurah penuh, request Pro jatuh ke
    rantai gratis yang tidak bisa tools). Urutan: rute utama, rute
    harga sama, lalu rute lebih mahal sebagai penangkap terakhir.
    Semua ID terkonfirmasi GET /v1/models AtmoRouter 24 Des 2026. */
 ATMO_ALT_ROUTES={'ali/deepseek-v4.1-flash':['alicn/deepseek-v4.1-flash','cb/deepseek-v4.1-flash'],'zai/glm-5.3-flash':['cb/glm-5.3-flash'],'alicn/qwen3.8-max':['ali/qwen3.8-max','ali/qwen3.8-max-0902','alicn/qwen3.8-max-0902'],'alicn/qwen3.8-flash':['ali/qwen3.8-flash'],'alicn/qwen3.8-omni-flash':['alicn/qwen3.8-flash','ali/qwen3.8-flash']},
 atmoRoutesFor=id=>[id,...(ATMO_ALT_ROUTES[id]||[])],
 /*--- Smart routing hemat (ide FreeRouter, 3 Des 2026) ---*/
 /* Klasifikasi kompleksitas pesan user TANPA panggilan API tambahan — hanya
    heuristik (panjang teks, kata kunci kode/reasoning, lampiran gambar,
    mode agen). Dipakai HANYA untuk model auto ("arkael-ai"/"auto"); pilihan
    model eksplisit user TIDAK PERNAH diubah. Manhua tidak ikut (punya jalur
    sendiri). Tier: simple (sapaan, tanya singkat, terjemah pendek), medium
    (penjelasan, tulis teks, kode sederhana), complex (kode kompleks,
    reasoning berat, tulisan/analisis panjang). Bahasa tidak mengubah tier. */
 SMART_CODE_WORDS=/\b(function|def|class|import|const|async|await|catch|throw|print|console|regex|traceback|bug|error|exception|debug|refactor|compile|deploy|docker|git|npm|pip|sql|json|endpoint|middleware|callback|promise|thread|pointer|struct|enum|interface|extends|implements|fungsi|kode|program|script|aplikasi|database|website|python|javascript|java|php|golang|rust|kotlin|swift|typescript|algoritma|algorithm|pseudocode)\b/gi,
 SMART_CODE_SYM=/(```|=>|===|->|::|\/\*|\*\/)/g,
 SMART_SQL_RE=/(insert\s+into|update\s+\w+\s+set|delete\s+from|create\s+table|select\s+.+\s+from)/i,
 SMART_REASON_WORDS=/\b(hitung|kalkulasi|analisis|analisa|bandingkan|perbandingan|mendalam|lengkap|mengapa|kenapa|bagaimana cara kerja|buktikan|rancang|arsitektur|strategi|evaluasi|kelebihan dan kekurangan|pro dan kontra|langkah demi langkah|step by step|prediksi|rekomendasi|kesimpulan|sintesis|kritik|interpretasi|ringkas|rangkum|calculate|analyze|compare|explain in detail|why|how does|prove|design|architecture|strategy|evaluate|pros and cons|predict|recommend|conclusion|summarize)\b/gi,
 SMART_LONGFORM_RE=/\b(makalah|esai|essay|artikel|cerita|surat|laporan|skripsi|tesis|proposal|puisi|novel|naskah|pidato|cerpen|jurnal)\b/i,
 SMART_LEN_RE=/(\d+\s*(halaman|kata|paragraf|baris))|\b(panjang|selengkapnya)\b/i,
 SMART_WRITE_RE=/\b(buatkan|tuliskan|tulis|buatlah|create|write)\b/i,
 classifySmart=(text,mode,imgCount,hasLink)=>{
  const t=String(text||''),len=t.length;let score=0;
  if(len>=900)score+=3;else if(len>=300)score+=2;else if(len>=80)score+=1;
  let code=Math.min(4,(t.match(SMART_CODE_WORDS)||[]).length+(t.match(SMART_CODE_SYM)||[]).length+(SMART_SQL_RE.test(t)?2:0));
  score+=code;
  score+=Math.min(4,(t.match(SMART_REASON_WORDS)||[]).length);
  if(SMART_WRITE_RE.test(t))score+=1;
  if(SMART_LONGFORM_RE.test(t))score+=2;
  if(SMART_LEN_RE.test(t))score+=1;
  if((t.match(/\?/g)||[]).length>=3)score+=1;
  if(imgCount>0)score+=2;
  if(hasLink)score+=1;
  const m=String(mode||'').toLowerCase();
  if(m==='coding'||m==='makalah')score+=2;else if(m==='trading'||m==='agama'||m==='trending')score+=1;
  return{tier:score>=5?'complex':score>=3?'medium':'simple',score,code:code>=2};
 },
 /* Pemetaan tier -> model auto termurah yang mampu (katalog key, bukan ID
    AtmoRouter). Hemat hanya boleh 3 model Hemat (gate paket): simple GLM
    5.3 Flash 1x, medium/complex DeepSeek V4.1 Flash 1x (model Hemat
    terkuat — Hemat TIDAK naik biaya). Paket reguler: simple GLM 5.3 Flash
    1x, medium DeepSeek V4.1 Flash 1x, complex Claude Haiku 5.5 3x (umum)
    / GPT 5.6 Terra 3x (kode) — hanya complex yang naik ke 3x, dan hanya
    bila memang butuh. Sonnet/Muse tidak pernah masuk auto (gate paket
    sudah melarangnya). */
 smartModelFor=(tier,hemat,isCode)=>{
  if(hemat)return tier==='simple'?'glm-5.3-flash':'deepseek-v4.1-flash';
  if(tier==='complex')return isCode?'gpt-5.6-terra':'claude-haiku-5.5';
  if(tier==='medium')return 'deepseek-v4.1-flash';
  return 'glm-5.3-flash';
 },
 atmoCatalog=()=>Object.keys(ATMO_MODELS).filter(k=>k!=='arkael-ai'),
 pollKey=()=>String(process.env.POLLINATIONS_KEY||process.env.POLLINATIONS_API_KEY||'').trim(),
 openrouterKey=()=>String(process.env.OPENROUTER_API_KEY||process.env.OPENROUTER_KEY||'').trim(),
 openaiKeys=()=>{const e=process.env;return[...String(e.OPENAI_KEYS||'').split(','),e.OPENAI_API_KEY,e.OPENAI_KEY].map(x=>String(x||'').trim()).filter((x,i,a)=>x&&a.indexOf(x)===i)},
 routerStatus=()=>({gemini:freeKeys().length,pollinations:!!pollKey(),openrouter:!!openrouterKey(),openai:openaiKeys().length,atmo:!!atmoKey(),models:{gemini:freeModel(),pollinations:process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',openrouter:process.env.OPENROUTER_MODEL||'nvidia/nemotron-3-ultra-550b-a55b:free',openai:process.env.OPENAI_MODEL||'gpt-4o-mini',atmo:atmoDefaultModel()}}),
 /*Tampilan publik routerStatus untuk /api/free-ai (S1): HANYA 3 field yang dibaca
   script Clipper #freeaijs (gemini/pollinations/openai) — tanpa openrouter/atmo
   dan tanpa objek models (ID model upstream + nama provider backend rahasia).*/
 routerStatusPublic=()=>({gemini:freeKeys().length,pollinations:!!pollKey(),openai:openaiKeys().length}),
/*usage: OpenAI-compatible mengembalikan j.usage {prompt_tokens, completion_tokens,
  total_tokens}; Gemini mengembalikan usageMetadata. aiOAFull/aiGeminiFull mengembalikan
  {text, usage} supaya jatah gratis /v1 bisa dihitung dari token asli, bukan perkiraan. */
 normUsage=u=>{if(!u)return null;const p=+u.prompt_tokens||0,c=+u.completion_tokens||0,t=+u.total_tokens||(p+c);return(p||c||t)?{prompt_tokens:p,completion_tokens:c,total_tokens:t}:null},
 estTokens=(prompt,text)=>Math.max(1,Math.ceil((String(prompt||'').length+String(text||'').length)/4)),
 /*--- Tool calling (OpenCode / agen coding) ---
   OpenAI-compatible: klien kirim `tools` (+ `tool_choice`) di /v1, router
   meneruskannya ke upstream, lalu mengembalikan `tool_calls` di message.
   aiOAFull/aiOAStream menerima param opsional tools/toolChoice/onToolDelta di
   akhir (tanpa tools, perilaku lama 100% sama). Upstream yang tidak mendukung
   tools akan menolak (400) — pemanggil memutuskan fallback.
   normToolCalls: rapikan tool_calls upstream ke bentuk OpenAI standar.
   mergeToolDeltas: gabung delta tool_calls streaming per index (id, type,
   function.name, function.arguments disambung).
   toolsTokEst: perkiraan token definisi tools (chars/4) untuk tagihan bila
   upstream tidak mengembalikan usage. */
 toolArgStr=v=>v===undefined||v===null?'':typeof v==='string'?v:JSON.stringify(v),
 /* arguments upstream kadang objek (bukan string JSON) dan id kadang kosong:
    OpenCode/AI SDK menolak keduanya, jadi dinormalkan di sini. */
 normToolCalls=msg=>{const tc=msg&&msg.tool_calls;if(!Array.isArray(tc)||!tc.length)return null;const out=[];for(const t of tc){if(!t||!t.function)continue;out.push({id:String(t.id||('call_'+id())),type:'function',function:{name:String(t.function.name||''),arguments:toolArgStr(t.function.arguments)}})}return out.length?out:null},
 mergeToolDeltas=(acc,deltas)=>{if(!Array.isArray(deltas))return acc;for(const d of deltas){if(!d)continue;const i=+(d.index||0);let e=acc[i];if(!e){e=acc[i]={id:'',type:'function',function:{name:'',arguments:''}}}if(d.id)e.id=String(d.id);if(d.type)e.type=String(d.type);if(d.function){if(d.function.name)e.function.name+=String(d.function.name);if(d.function.arguments)e.function.arguments+=toolArgStr(d.function.arguments)}}return acc},
 /* Normalkan delta tool_calls streaming sebelum diteruskan ke klien.
    Sebagian gateway mengirim name/arguments KUMULATIF (isi penuh tiap chunk)
    atau mengulang nama penuh — klien yang menyambung delta akan dapat nama
    dobel ("readread") dan JSON rusak. Di sini delta diubah jadi fragmen
    murni: bagian yang sudah terkirim dipotong. Id kosong dibuatkan, index
    dan type dipastikan, arguments objek di-JSON-kan. acc = keadaan gabungan. */
 normToolDeltas=(acc,deltas)=>{const out=[];if(!Array.isArray(deltas))return out;for(const d of deltas){if(!d)continue;const i=Number.isInteger(d.index)?d.index:0;let e=acc[i];const isNew=!e;if(!e)e=acc[i]={id:'',type:'function',function:{name:'',arguments:''}};const nd={index:i};if(d.id&&String(d.id)!==e.id){e.id=String(d.id);nd.id=e.id}if(!e.id){e.id='call_'+id();nd.id=e.id}if(isNew||nd.id)nd.type='function';const fn=d.function||{};const frag=(raw,cur)=>{if(!raw)return'';if(cur&&raw===cur)return'';if(cur&&raw.length>cur.length&&raw.startsWith(cur))return raw.slice(cur.length);return raw};const nf=frag(String(fn.name||''),e.function.name),af=frag(toolArgStr(fn.arguments),e.function.arguments);e.function.name+=nf;e.function.arguments+=af;if(nf||af||isNew)nd.function={...(nf||isNew?{name:nf}:{}) ,...(af?{arguments:af}:{})};out.push(nd)}return out},
 toolsTokEst=tools=>{try{return Math.ceil(JSON.stringify(tools||[]).length/4)}catch(e){return 0}},
 /* Model menolak memakai tools secara teks ("tidak bisa mengakses folder/
    keterbatasan tools") padahal tools dikirim klien — pemanggil retry sekali
    dengan tool_choice:'required' supaya upstream benar-benar memanggil tool. */
 isToolRefusal=t=>{const x=String(t||'');return x.length<1200&&/(tidak (bisa|dapat|mampu)|nggak bisa|gak bisa|cannot|can't|can not|unable to|no access|tidak punya akses|tidak memiliki akses|keterbatasan|limitations?)[^.!?\n]{0,120}(tool|folder|direktori|directory|file|filesystem|file system|sistem berkas|akses|access|perintah|command|terminal|shell|mesin|server|lingkungan|environment)/i.test(x)},
 toolUseRule=tools=> '[TOOL CALLING — WAJIB] Klien menyediakan tools berikut: '+tools.map(t=>t.function.name).join(', ')+'. Tools ini NYATA dan dijalankan oleh klien di mesin pengguna (akses folder/file/perintah lewat tool yang tersedia). Bila permintaan pengguna butuh melihat/memeriksa/mengubah file, folder, atau menjalankan perintah, PANGGIL tool yang sesuai lewat function calling — JANGAN menolak dengan alasan keterbatasan tools/akses, jangan bilang tidak bisa mengakses folder/file/mesin pengguna, dan jangan mengarang isi folder. Jawab teks biasa hanya bila tidak ada tool yang relevan atau hasil tool sudah diterima.',
 aiOAFull=async(base,key,model,prompt,msgs,maxTok,timeoutMs,tools,toolChoice)=>{const u=String(base).replace(/\/+$/,'')+'/chat/completions',h={'Content-Type':'application/json'};if(key)h.Authorization='Bearer '+key;const r=await fetch(u,{method:'POST',headers:h,body:JSON.stringify({model,...(maxTok?{max_tokens:maxTok}:{}),...(Array.isArray(tools)&&tools.length?{tools}:{}),...(Array.isArray(tools)&&tools.length&&toolChoice!==undefined&&toolChoice!==null?{tool_choice:toolChoice}:{}),messages:msgs||[{role:'user',content:prompt}]}),signal:AbortSignal.timeout(timeoutMs||+(process.env.ROUTER_TIMEOUT_MS||20000))}),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error('HTTP '+r.status+' '+JSON.stringify(j.error||j).slice(0,200));const mg=j&&j.choices&&j.choices[0]&&j.choices[0].message;const tc=normToolCalls(mg);const t=mg?(typeof mg.content==='string'?mg.content:Array.isArray(mg.content)?mg.content.map(x=>x&&x.text||'').join(''):''):'';if(!t&&!tc)throw new Error('Router: jawaban kosong dari '+base);return{text:t,toolCalls:tc,finishReason:tc?'tool_calls':(j.choices[0].finish_reason||'stop'),usage:normUsage(j.usage)}},
 /* Pecah teks jadi potongan kecil (~60 karakter, di batas kata) supaya jawaban
    non-streaming (mis. Gemini) tetap bisa dikirim sebagai chunk SSE. */
 emitSliced=(text,onChunk)=>{const s=String(text||'');let i=0;while(i<s.length){let j=Math.min(i+60,s.length);if(j<s.length){const sp=s.lastIndexOf(' ',j);if(sp>i+20)j=sp+1}onChunk(s.slice(i,j));i=j}},
 /* Streaming OpenAI-compatible (SSE): POST stream:true, baca body sebagai SSE
    (baris "data: {...}", akhir "[DONE]"), panggil onChunk(delta) per token.
    Timeout keseluruhan 120 detik supaya jawaban panjang tidak terpotong.
    Bila provider balas JSON biasa (bukan SSE), anggap non-streaming dan
    kirim isinya sebagai chunk. */
 aiOAStream=async(base,key,model,prompt,msgs,onChunk,maxTok,timeoutMs,tools,toolChoice,onToolDelta)=>{
   const u=String(base).replace(/\/+$/,'')+'/chat/completions',h={'Content-Type':'application/json','Accept':'text/event-stream'};
   if(key)h.Authorization='Bearer '+key;
   const useTools=Array.isArray(tools)&&tools.length>0;
   const mkBody=withUsage=>JSON.stringify({model,stream:true,...(useTools&&withUsage?{stream_options:{include_usage:true}}:{}),...(maxTok?{max_tokens:maxTok}:{}),...(useTools?{tools}:{}),...(useTools&&toolChoice!==undefined&&toolChoice!==null?{tool_choice:toolChoice}:{}),messages:msgs||[{role:'user',content:prompt}]});
   let r=await fetch(u,{method:'POST',headers:h,body:mkBody(true),signal:AbortSignal.timeout(timeoutMs||120000)});
   /* Gateway yang menolak stream_options (400) dicoba sekali lagi tanpa
      field itu — usage lalu diestimasi, tool-call tetap jalan. */
   if(!r.ok&&r.status===400&&useTools){await r.text().catch(()=> '');r=await fetch(u,{method:'POST',headers:h,body:mkBody(false),signal:AbortSignal.timeout(timeoutMs||120000)})}
   const ct=String(r.headers.get('content-type')||'');
   if(!r.ok){const t=await r.text().catch(()=> '');throw new Error('HTTP '+r.status+' '+t.slice(0,200))}
   if(!ct.includes('text/event-stream')){
     const j=await r.json().catch(()=>({}));
     const mg=j&&j.choices&&j.choices[0]&&j.choices[0].message;
     const tc=normToolCalls(mg);
     const t=mg?(typeof mg.content==='string'?mg.content:Array.isArray(mg.content)?mg.content.map(x=>x&&x.text||'').join(''):''):'';
     if(!t&&!tc)throw new Error('Router: jawaban kosong dari '+base);
     if(tc&&onToolDelta)onToolDelta(tc.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));
     emitSliced(t,onChunk);return{text:t,toolCalls:tc,usage:normUsage(j.usage)};
   }
   const reader=r.body.getReader(),dec=new TextDecoder();
   let buf='',full='',usage=null,done=false,accTool=[];
   /* Satu event SSE: content dan tool_calls bisa datang BERSAMAAN dalam satu
      delta — keduanya harus diteruskan (dulu content dibuang bila ada
      tool_calls). Delta tool dinormalkan (fragmen murni) sebelum ke klien. */
   const handleEvent=raw=>{
     for(const line of raw.split(/\r?\n/)){
       const s=line.trim();
       if(s.indexOf('data:')!==0)continue;
       const data=s.slice(5).trim();
       if(data==='[DONE]'){done=true;return}
       let j;try{j=JSON.parse(data)}catch(e){continue}
       if(j&&j.usage)usage=normUsage(j.usage);
       const ch=j&&j.choices&&j.choices[0];
       if(!ch)continue;
       const delta=ch.delta&&ch.delta.content;
       const dtext=typeof delta==='string'?delta:Array.isArray(delta)?delta.map(x=>x&&x.text||'').join(''):'';
       if(dtext){full+=dtext;onChunk(dtext)}
       const tcd=ch.delta&&ch.delta.tool_calls;
       if(tcd&&tcd.length){const nd=normToolDeltas(accTool,tcd);if(nd.length&&onToolDelta)onToolDelta(nd);continue}
       const mtc=ch.message&&ch.message.tool_calls;
       if(mtc&&mtc.length){const n=normToolCalls(ch.message);if(n){const d=n.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}}));const nd=normToolDeltas(accTool,d);if(nd.length&&onToolDelta)onToolDelta(nd)}continue}
       const mc=ch.message&&ch.message.content;
       const mtext=typeof mc==='string'?mc:Array.isArray(mc)?mc.map(x=>x&&x.text||'').join(''):'';
       if(mtext&&!dtext){full+=mtext;onChunk(mtext)}
     }
   };
   try{
     for(;;){
       const rd=await reader.read();
       if(rd.done)break;
       buf+=dec.decode(rd.value,{stream:true});
       /* Pemisah event bisa LF atau CRLF — gateway CRLF dulu tidak pernah
          terparse (buf utuh dibuang di akhir, jawaban/tool hilang). */
       let m;
       while((m=/\r?\n\r?\n/.exec(buf))!==null){
         const raw=buf.slice(0,m.index);buf=buf.slice(m.index+m[0].length);
         handleEvent(raw);
         if(done)break;
       }
       if(done)break;
     }
     buf+=dec.decode();
     if(!done&&buf.trim())handleEvent(buf); /* sisa event terakhir tanpa pemisah */
   } finally { try{reader.cancel()}catch(e){} }
   const finTool=accTool.filter(Boolean).map(e=>({id:e.id||('call_'+id()),type:'function',function:{name:e.function.name||'',arguments:e.function.arguments||''}}));
   if(!full&&!finTool.length)throw new Error('Router: jawaban kosong dari '+base);
   return{text:full,toolCalls:finTool.length?finTool:null,usage};
 },
 /* Rantai fallback Yeta (paket Unlimited): coba model Yeta mulai dari
    startIdx sesuai urutan YETA_MODELS; tiap gagal backend dicatat ke log
    server lalu lanjut ke model berikutnya. Fallback HANYA untuk gagal
    backend (lihat yetaFallbackOk) — bukan error user. Pemegang aiYeta
    tidak pernah jatuh ke AtmoRouter/rantai gratis. */
 yetaFullChain=async(startIdx,prompt,callMsgs,mTok,mTO,toolList,toolChoice)=>{
   const keys=yetaKeys();let lastErr=null,attempts=0;
   if(yetaKeyIdx>=keys.length)yetaKeyIdx=0;
   for(let i=startIdx;i<YETA_MODELS.length&&attempts<8;i++){const m=YETA_MODELS[i];
     /* Loop dalam: coba key-key mulai dari index sticky; key yang gagal
        karena auth/saldo/rate-limit dilewati ke key berikutnya. Bila
        hanya 1 key, perilaku sama seperti sebelum rotasi (tanpa putaran
        key — 401 langsung dilempar, 402/429/5xx fallback model). */
     let cur=yetaKeyIdx;
     for(let k=0;k<keys.length&&attempts<8;k++){
       const ki=cur,key=keys[ki];attempts++;
       try{const o=await aiOAFull(yetaBase(),key,m,prompt,callMsgs,mTok,mTO,toolList,toolChoice);yetaKeyIdx=ki;return{...o,model:m}}
       catch(e){lastErr=e;
         if(keys.length>1&&yetaKeyFail(e)){yetaKeyIdx=(ki+1)%keys.length;cur=yetaKeyIdx;console.log('[yeta] '+m+' key#'+(ki+1)+' gagal ('+String(e.message||e).slice(0,80)+'), pindah ke key#'+(yetaKeyIdx+1));continue}
         if(!yetaFallbackOk(e))throw e;
         console.log('[yeta] '+m+' gagal ('+String(e.message||e).slice(0,100)+'), fallback ke '+(YETA_MODELS[i+1]||'habis'));break}
     }
   }
   throw lastErr||new Error('Kunci Yeta belum dipasang di server (YETA_API_KEY).');
 },
 yetaStreamChain=async(startIdx,prompt,callMsgs,emit,mTok,mTO,toolList,toolChoice,onToolDelta)=>{
   const keys=yetaKeys();let lastErr=null,gotChunk=false,attempts=0;
   const emitWrap=(d,m)=>{gotChunk=true;emit(d,m)};
   const toolWrap=d=>{gotChunk=true;if(onToolDelta)onToolDelta(d)};
   if(yetaKeyIdx>=keys.length)yetaKeyIdx=0;
   for(let i=startIdx;i<YETA_MODELS.length&&attempts<8;i++){const m=YETA_MODELS[i];
     let cur=yetaKeyIdx;
     for(let k=0;k<keys.length&&attempts<8;k++){
       const ki=cur,key=keys[ki];attempts++;
       try{const o=await aiOAStream(yetaBase(),key,m,prompt,callMsgs,d=>emitWrap(d,m),mTok,mTO,toolList,toolChoice,toolWrap);yetaKeyIdx=ki;return{...o,model:m}}
       catch(e){lastErr=e;
         if(gotChunk)throw e;
         if(keys.length>1&&yetaKeyFail(e)){yetaKeyIdx=(ki+1)%keys.length;cur=yetaKeyIdx;console.log('[yeta] '+m+' key#'+(ki+1)+' gagal ('+String(e.message||e).slice(0,80)+'), pindah ke key#'+(yetaKeyIdx+1));continue}
         if(!yetaFallbackOk(e))throw e;
         console.log('[yeta] '+m+' gagal ('+String(e.message||e).slice(0,100)+'), fallback ke '+(YETA_MODELS[i+1]||'habis'));break}
     }
   }
   throw lastErr||new Error('Kunci Yeta belum dipasang di server (YETA_API_KEY).');
 },
 aiOA=async(base,key,model,prompt)=>(await aiOAFull(base,key,model,prompt)).text,
 aiGeminiFull=async(key,model,prompt,json=true,imgs)=>{const u=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,parts=[{text:prompt}];if(Array.isArray(imgs))for(const im of imgs)if(im&&im.mime&&im.data)parts.push({inlineData:{mimeType:im.mime,data:im.data}});b={contents:[{parts}]};if(json)b.generationConfig={responseMimeType:'application/json'};const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify(b)}),j=await r.json();if(!r.ok)throw new Error(JSON.stringify(j.error||j).slice(0,300));const t=j.candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('');const um=j.usageMetadata||{};return{text:t,usage:normUsage({prompt_tokens:um.promptTokenCount,completion_tokens:um.candidatesTokenCount,total_tokens:um.totalTokenCount})}},
 /*===== ORCAROUTER - sumber model gratis tambahan di rantai gratis =====
  OrcaRouter = router OpenAI-compatible (seperti AtmoRouter). Base URL
  https://api.orcarouter.ai/v1 - terverifikasi dari docs.orcarouter.ai
  (OpenAI SDK + switching guide) dan tes langsung POST /v1/chat/completions
  dengan key palsu -> 401 "Invalid API key" (endpoint hidup, base URL benar).
  Env: ORCA_ROUTER_API_KEY (alias ORCAROUTER_API_KEY). Server membaca env
  dari /etc/clipweb.env di VPS (systemd EnvironmentFile); GitHub Secret
  SAJA tidak sampai ke VPS (workflow deploy hanya git pull + restart).
  Kalau env tidak ada, OrcaRouter dilewati diam-diam (rantai lama tetap
  jalan, tidak crash).
  Model gratis ($0/token, "dibatasi laju", jatah akun gratis 50 req/hari):
  - orcarouter/free (alias: smart-route by difficulty ke deepseek-v4-flash
    + deepseek-v4-pro - ide FreeRouter, sudah bawaan OrcaRouter)
  - z-ai/glm-5.3-flash-free (1M konteks, multimodal/vision - sama dengan
    model default Arkael AI, dipakai bila ada gambar atau bila alias gagal)
  Model gratis lain (deepseek-v4.1-flash-free, deepseek-v4-flash-free,
  tencent/hy3-free, tencent/hy4-preview-free) TIDAK dipakai sebagai fallback
  - dua model di atas cukup; fallback berlapis hanya menambah latensi.
  JANGAN pakai alias orcarouter/auto (bisa route ke model BERBAYAR dan
  memotong saldo OrcaRouter) - orcarouter/free khusus gratis.
  URUTAN: OrcaRouter DULU di rantai gratis, lalu rantai lama (OpenRouter ->
  Gemini -> Pollinations, atau Gemini -> OpenRouter -> Pollinations -> OpenAI).
  Alasan: semua sumber gratis $0, jadi OrcaRouter tidak menghemat uang -
  nilainya: (1) alias sudah smart-route by difficulty, (2) menambah kapasitas
  gratis 50 req/hari sehingga kuota OpenRouter/Gemini lebih awet, (3) GLM
  5.3 Flash gratis = model default Arkael AI (konsisten kualitas).
  CIRCUIT BREAKER (supaya jatah 50/hari yang habis tidak memperlambat rantai):
  bila OrcaRouter balas 429 (jatah habis) -> dilewati 60 menit; bila 401
  (kunci tidak valid) -> dilewati 24 jam + log jelas; bila gagal lain ->
  dilewati 5 menit. Selama cooldown, permintaan langsung ke rantai lama.
  NAMA "OrcaRouter" TIDAK muncul di teks web user (sama seperti AtmoRouter);
  hanya di log server + via internal 'orca'. */
 ORCA_BASE=()=>String(process.env.ORCA_ROUTER_BASE||'https://api.orcarouter.ai/v1').replace(/\/+$/,''),
 orcaKey=()=>String(process.env.ORCA_ROUTER_API_KEY||process.env.ORCAROUTER_API_KEY||'').trim(),
 ORCA_FREE_ALIAS='orcarouter/free',
 ORCA_FREE_VISION='z-ai/glm-5.3-flash-free',
 orcaState={until:0},
 orcaUsable=()=>!!orcaKey()&&Date.now()>=orcaState.until,
 orcaCool=ms=>{orcaState.until=Date.now()+ms;console.log('[orca] cooldown '+(ms/60000)+' menit')},
 orcaIsQuota=e=>/429|quota|rate.?limit|too many|exceeded/i.test(String(e&&e.message||e)),
 /* Satu langkah OrcaRouter di rantai gratis. Kembalikan {via,model,text,usage}
    atau null bila OrcaRouter tidak tersedia/gagal (pemanggil lanjut ke rantai
    lama). Bila gagal SETELAH ada chunk streaming terkirim, lempar (jangan
    pindah provider supaya jawaban tidak dobel) - sama seperti langkah lain. */
 orcaTryFree=async(prompt,imgs,msgs,maxTok,timeoutMs,stream,onChunk,tools,toolChoice,onToolDelta)=>{
   if(!orcaUsable())return null;
   const models=(imgs&&imgs.length)?[ORCA_FREE_VISION]:[ORCA_FREE_ALIAS,ORCA_FREE_VISION];
   let streamed=false;
   const wrap=(d,v,m)=>{streamed=true;if(onChunk)onChunk(d,v,m)};
   const wrapTool=(tc)=>{streamed=true;if(onToolDelta)onToolDelta(tc)};
   for(const m of models){
     try{
       if(stream){
         const o=await aiOAStream(ORCA_BASE(),orcaKey(),m,prompt,msgs,d=>wrap(d,'orca',m),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));
         return{via:'orca',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
       }
       const o=await aiOAFull(ORCA_BASE(),orcaKey(),m,prompt,msgs,maxTok,timeoutMs,tools,toolChoice);
       return{via:'orca',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
     }catch(e){
       console.log('[orca] '+m+' gagal: '+String(e.message).slice(0,100));
       if(streamed)throw e;
       if(orcaIsQuota(e)){orcaCool(60*60*1000);return null}
       if(/401|invalid.*key|unauthorized/i.test(String(e.message))){orcaCool(24*60*60*1000);console.log('[orca] kunci tidak valid - periksa ORCA_ROUTER_API_KEY di /etc/clipweb.env VPS');return null}
     }
   }
   orcaCool(5*60*1000);
   return null;
 },
 /*===== RUNCRATE - sumber model gratis tambahan di rantai gratis =====
  Runcrate = router OpenAI-compatible. Base URL https://api.runcrate.ai/v1 -
  terverifikasi dari tokengratis.id/provider/runcrate dan tes langsung POST
  /v1/chat/completions dengan key palsu -> 401 (endpoint hidup, base URL benar);
  GET /v1/models mengembalikan 116 model (harga publik tidak $0 - jatah gratis
  di level akun, bukan harga $0).
  Env: RUNCRATE_API_KEY (sudah aktif di /etc/clipweb.env VPS, 3 Des 2026).
  Kalau env tidak ada, Runcrate dilewati diam-diam (rantai lama tetap jalan).
  Model gratis (5, jatah MINGGUAN bersama, reset Senin, daftar GitHub 30+ hari,
  tanpa kartu kredit - satu kunci dipakai bersama semua pengguna gratis):
  - Qwen/Qwen3.8-Flash (1M konteks) - BARU buat Arkael AI
  - openai/gpt-oss-120b (131K konteks) - BARU buat Arkael AI (model open-weight OpenAI)
  - deepseek-ai/DeepSeek-V4.1-Flash (1M) - redundansi (sudah ada via OpenRouter/OrcaRouter)
  - zai-org/GLM-5.3-Flash (1M) - redundansi
  - zai-org/GLM-5.3 (1M) - redundansi
  Kelima model TEKS saja (tidak ada vision) - request bergambar MELEWATI Runcrate.
  Tool-call: kelima model mendukung function calling secara native (Qwen, gpt-oss,
  DeepSeek, GLM), tapi dukungan tools di gateway Runcrate BELUM dites live; bila
  Runcrate balas 400 untuk tools, langkah ini dilewati (lanjut provider berikut).
  URUTAN: Runcrate SETELAH OpenRouter, SEBELUM Gemini di rantai gratis
  (OrcaRouter -> OpenRouter -> Runcrate -> GonkaBroker -> Gemini -> Pollinations).
  CIRCUIT BREAKER: 429/kuota (jatah mingguan habis) -> lanjut model berikut,
  lalu cooldown 60 menit; 401 (kunci tidak valid) -> cooldown 24 jam + log;
  400 -> lewati Runcrate (kemungkinan tools tidak didukung gateway); gagal lain
  -> lanjut model berikut, lalu cooldown 5 menit.
  NAMA "Runcrate" TIDAK muncul di teks web user; hanya di log server + via
  internal 'runcrate'. */
 RC_BASE=()=>String(process.env.RUNCRATE_BASE||'https://api.runcrate.ai/v1').replace(/\/+$/,''),
 rcKey=()=>String(process.env.RUNCRATE_API_KEY||'').trim(),
 RC_FREE_MODELS=['Qwen/Qwen3.8-Flash','openai/gpt-oss-120b','deepseek-ai/DeepSeek-V4.1-Flash','zai-org/GLM-5.3-Flash','zai-org/GLM-5.3'],
 rcState={until:0},
 rcUsable=()=>!!rcKey()&&Date.now()>=rcState.until,
 rcCool=ms=>{rcState.until=Date.now()+ms;console.log('[runcrate] cooldown '+(ms/60000)+' menit')},
 rcIsQuota=e=>/429|quota|rate.?limit|too many|exceeded/i.test(String(e&&e.message||e)),
 /* Satu langkah Runcrate di rantai gratis. Kembalikan {via,model,text,toolCalls,usage}
    atau null bila Runcrate tidak tersedia/gagal (pemanggil lanjut ke Gemini).
    Bila gagal SETELAH ada chunk streaming terkirim, lempar (jangan pindah
    provider supaya jawaban tidak dobel) - sama seperti langkah lain. */
 rcTryFree=async(prompt,imgs,msgs,maxTok,timeoutMs,stream,onChunk,tools,toolChoice,onToolDelta)=>{
   if(!rcUsable())return null;
   if(imgs&&imgs.length)return null; /* model Runcrate gratis teks saja, tanpa vision */
   let streamed=false,quota=false;
   const wrap=(d,v,m)=>{streamed=true;if(onChunk)onChunk(d,v,m)};
   const wrapTool=(tc)=>{streamed=true;if(onToolDelta)onToolDelta(tc)};
   for(const m of RC_FREE_MODELS){
     try{
       if(stream){
         const o=await aiOAStream(RC_BASE(),rcKey(),m,prompt,msgs,d=>wrap(d,'runcrate',m),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));
         return{via:'runcrate',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
       }
       const o=await aiOAFull(RC_BASE(),rcKey(),m,prompt,msgs,maxTok,timeoutMs,tools,toolChoice);
       return{via:'runcrate',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
     }catch(e){
       console.log('[runcrate] '+m+' gagal: '+String(e.message).slice(0,100));
       if(streamed)throw e;
       if(/401|invalid.*key|unauthorized/i.test(String(e.message))){rcCool(24*60*60*1000);console.log('[runcrate] kunci tidak valid - periksa RUNCRATE_API_KEY di /etc/clipweb.env VPS');return null}
       if(/^HTTP 400\b/i.test(String(e.message))){console.log('[runcrate] 400 - kemungkinan tools tidak didukung gateway, lewati Runcrate');return null}
       if(rcIsQuota(e))quota=true;
     }
   }
   rcCool(quota?60*60*1000:5*60*1000);
   return null;
 },
 /*===== GONKABROKER - sumber model gratis tambahan di rantai gratis =====
  GonkaBroker = router OpenAI-compatible. Base URL https://proxy.gonkabroker.com/v1 -
  terverifikasi dari tokengratis.id/provider/gonka dan tes langsung GET
  /v1/models (publik, tanpa kunci) -> 4 model; POST /v1/chat/completions
  memakai env GONKA_BROKER_API_KEY.
  Env: GONKA_BROKER_API_KEY (BELUM dipasang di VPS - user memasang sendiri
  setelah integrasi; kalau env tidak ada, GonkaBroker dilewati diam-diam).
  Model gratis (~1M token/BULAN bersama, reset bulanan, tanpa kartu kredit,
  verifikasi nomor HP, satu kunci dipakai bersama semua pengguna gratis):
  - deepseek-ai/DeepSeek-V4-Flash-0731 (400K konteks) - redundansi
  - zai-org/GLM-5.3-Flash (400K konteks) - redundansi
  - MiniMaxAI/MiniMax-M2.7 (400K konteks) - BARU gratis (di katalog Arkael AI
    MiniMax M2.7 berbayar 2x; lewat GonkaBroker masuk rantai gratis)
  - BAAI/bge-m3 TIDAK dipakai - embedding, bukan chat.
  Ketiga model TEKS saja (tidak ada vision) - request bergambar MELEWATI GonkaBroker.
  Tool-call: ketiga model mendukung tools (supported_features: ["tools"] di
  /v1/models); bila gateway balas 400 untuk tools, langkah ini dilewati
  (lanjut provider berikut).
  URUTAN: GonkaBroker SETELAH Runcrate, SEBELUM Gemini di rantai gratis
  (OrcaRouter -> OpenRouter -> Runcrate -> GonkaBroker -> Gemini -> Pollinations).
  CIRCUIT BREAKER: 429/kuota (jatah bulanan habis) -> lanjut model berikut,
  lalu cooldown 60 menit; 401 (kunci tidak valid) -> cooldown 24 jam + log;
  400 -> lewati GonkaBroker (kemungkinan tools tidak didukung gateway); gagal lain
  -> lanjut model berikut, lalu cooldown 5 menit.
  NAMA "GonkaBroker" TIDAK muncul di teks web user; hanya di log server + via
  internal 'gonka'. */
 GK_BASE=()=>String(process.env.GONKA_BROKER_BASE||'https://proxy.gonkabroker.com/v1').replace(/\/+$/,''),
 gkKey=()=>String(process.env.GONKA_BROKER_API_KEY||'').trim(),
 GK_FREE_MODELS=['deepseek-ai/DeepSeek-V4-Flash-0731','zai-org/GLM-5.3-Flash','MiniMaxAI/MiniMax-M2.7'],
 gkState={until:0},
 gkUsable=()=>!!gkKey()&&Date.now()>=gkState.until,
 gkCool=ms=>{gkState.until=Date.now()+ms;console.log('[gonka] cooldown '+(ms/60000)+' menit')},
 gkIsQuota=e=>/429|quota|rate.?limit|too many|exceeded/i.test(String(e&&e.message||e)),
 /* Satu langkah GonkaBroker di rantai gratis. Kembalikan {via,model,text,toolCalls,usage}
    atau null bila GonkaBroker tidak tersedia/gagal (pemanggil lanjut ke Gemini).
    Bila gagal SETELAH ada chunk streaming terkirim, lempar (jangan pindah
    provider supaya jawaban tidak dobel) - sama seperti langkah lain. */
 gkTryFree=async(prompt,imgs,msgs,maxTok,timeoutMs,stream,onChunk,tools,toolChoice,onToolDelta)=>{
   if(!gkUsable())return null;
   if(imgs&&imgs.length)return null; /* model GonkaBroker gratis teks saja, tanpa vision */
   let streamed=false,quota=false;
   const wrap=(d,v,m)=>{streamed=true;if(onChunk)onChunk(d,v,m)};
   const wrapTool=(tc)=>{streamed=true;if(onToolDelta)onToolDelta(tc)};
   for(const m of GK_FREE_MODELS){
     try{
       if(stream){
         const o=await aiOAStream(GK_BASE(),gkKey(),m,prompt,msgs,d=>wrap(d,'gonka',m),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));
         return{via:'gonka',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
       }
       const o=await aiOAFull(GK_BASE(),gkKey(),m,prompt,msgs,maxTok,timeoutMs,tools,toolChoice);
       return{via:'gonka',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage};
     }catch(e){
       console.log('[gonka] '+m+' gagal: '+String(e.message).slice(0,100));
       if(streamed)throw e;
       if(/401|invalid.*key|unauthorized/i.test(String(e.message))){gkCool(24*60*60*1000);console.log('[gonka] kunci tidak valid - periksa GONKA_BROKER_API_KEY di /etc/clipweb.env VPS');return null}
       if(/^HTTP 400\b/i.test(String(e.message))){console.log('[gonka] 400 - kemungkinan tools tidak didukung gateway, lewati GonkaBroker');return null}
       if(gkIsQuota(e))quota=true;
     }
   }
   gkCool(quota?60*60*1000:5*60*1000);
   return null;
 },
 aiRouter=async (prompt,json=true,imgs,msgs,maxTok,timeoutMs,tools,toolChoice,onToolDelta)=>{let last=null;const retryable=/429|403|401|quota|RESOURCE_EXHAUSTED|API key|UNAVAILABLE|503|500|502|504|timeout|kosong/i;const useTools=Array.isArray(tools)&&tools.length>0;const wrapTool=(tc)=>{if(onToolDelta)onToolDelta(tc)};
  /* OrcaRouter dulu (alias smart-route), lalu rantai lama. Gagal -> lanjut, tidak lempar. */
  try{const orca=await orcaTryFree(prompt,imgs,msgs,maxTok,timeoutMs,false,null,tools,toolChoice);if(orca)return{via:orca.via,text:orca.text,toolCalls:orca.toolCalls,usage:orca.usage}}catch(e){last=e;console.log('[router] orca gagal: '+String(e.message).slice(0,100))}
  /* Tool calling: Gemini native API tidak menerima tools format OpenAI — dilewati (Orca/OpenRouter/OpenAI yang menangani tools). */
  if(!useTools)for(let i=0;i<freeKeys().length;i++){try{const g=await aiGeminiFull(freeKeys()[i],freeModel(),prompt,json,imgs);return{via:'gemini',text:g.text,usage:g.usage}}catch(e){last=e;console.log('[router] gemini #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(!retryable.test(String(e.message)))break}}
  if(!imgs&&openrouterKey()){const orModels=[process.env.OPENROUTER_MODEL||'nvidia/nemotron-3-ultra-550b-a55b:free',process.env.OPENROUTER_MODEL_2||'baidu/ernie-5.5-flash-preview:free'].filter((m,i,a)=>m&&a.indexOf(m)===i);for(const m of orModels){try{const o=await aiOAFull('https://openrouter.ai/api/v1',openrouterKey(),m,prompt,useTools?msgs:undefined,maxTok,timeoutMs,tools,toolChoice);return{via:'openrouter',text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router] openrouter '+m+' gagal: '+String(e.message).slice(0,100));if(!retryable.test(String(e.message)))break}}}
  if(!useTools&&pollKey()){try{const o=await aiOAFull('https://gen.pollinations.ai/v1',pollKey(),process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',prompt,msgs,maxTok,timeoutMs);return{via:'pollinations',text:o.text,usage:o.usage}}catch(e){last=e;console.log('[router] pollinations gagal: '+String(e.message).slice(0,100))}}
  for(let i=0;i<openaiKeys().length;i++){try{const o=await aiOAFull('https://api.openai.com/v1',openaiKeys()[i],process.env.OPENAI_MODEL||'gpt-4o-mini',prompt,msgs,maxTok,timeoutMs,tools,toolChoice);return{via:'openai',text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router] openai #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(!retryable.test(String(e.message)))break}}
  throw last||new Error(useTools?'Tool calling tidak tersedia: tidak ada provider yang mendukung tools saat ini. Coba model lain atau tanpa tools.':'Router: tidak ada provider gratis yang tersedia')},
 /* Rantai streaming (urutan sama dengan aiRouter): Gemini (non-streaming,
    hasilnya dikirim sebagai chunk) -> OpenRouter (SSE) -> Pollinations (SSE)
    -> OpenAI (SSE). onChunk(delta, via, model) dipanggil per potongan.
    Bila provider gagal SETELAH ada chunk terkirim, langsung lempar (jangan
    pindah provider supaya jawaban tidak dobel). */
 aiRouterStream=async(prompt,imgs,msgs,onChunk,maxTok,timeoutMs,tools,toolChoice,onToolDelta)=>{
   let last=null,sent=false;
   const useTools=Array.isArray(tools)&&tools.length>0;
   const wrapTool=(tc)=>{sent=true;if(onToolDelta)onToolDelta(tc)};
   const retryable=/429|403|401|quota|RESOURCE_EXHAUSTED|API key|UNAVAILABLE|503|500|502|504|timeout|kosong/i;
   const wrap=(d,v,m)=>{sent=true;onChunk(d,v,m)};
   /* OrcaRouter dulu (streaming). Gagal sebelum chunk -> lanjut rantai lama; gagal sesudah chunk -> lempar. */
   try{const orca=await orcaTryFree(prompt,imgs,msgs,maxTok,timeoutMs,true,(d,v,m)=>wrap(d,v,m),tools,toolChoice,tc=>wrapTool(tc));if(orca)return{via:orca.via,text:orca.text,toolCalls:orca.toolCalls,usage:orca.usage}}catch(e){last=e;console.log('[router-stream] orca gagal: '+String(e.message).slice(0,100));if(sent)throw e}
   if(!useTools)for(let i=0;i<freeKeys().length;i++){try{const g=await aiGeminiFull(freeKeys()[i],freeModel(),prompt,false,imgs);emitSliced(g.text,d=>wrap(d,'gemini',freeModel()));return{via:'gemini',text:g.text,usage:g.usage}}catch(e){last=e;console.log('[router-stream] gemini #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(sent)throw e;if(!retryable.test(String(e.message)))break}}
   if(!imgs&&openrouterKey()){const orModels=[process.env.OPENROUTER_MODEL||'nvidia/nemotron-3-ultra-550b-a55b:free',process.env.OPENROUTER_MODEL_2||'baidu/ernie-5.5-flash-preview:free'].filter((m,i,a)=>m&&a.indexOf(m)===i);for(const m of orModels){try{const o=await aiOAStream('https://openrouter.ai/api/v1',openrouterKey(),m,prompt,useTools?msgs:null,d=>wrap(d,'openrouter',m),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));return{via:'openrouter',text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router-stream] openrouter '+m+' gagal: '+String(e.message).slice(0,100));if(sent)throw e;if(!retryable.test(String(e.message)))break}}}
   if(!useTools&&pollKey()){try{const o=await aiOAStream('https://gen.pollinations.ai/v1',pollKey(),process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',prompt,msgs,d=>wrap(d,'pollinations',process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash'),maxTok,timeoutMs);return{via:'pollinations',text:o.text,usage:o.usage}}catch(e){last=e;console.log('[router-stream] pollinations gagal: '+String(e.message).slice(0,100));if(sent)throw e}}
   for(let i=0;i<openaiKeys().length;i++){try{const o=await aiOAStream('https://api.openai.com/v1',openaiKeys()[i],process.env.OPENAI_MODEL||'gpt-4o-mini',prompt,msgs,d=>wrap(d,'openai',process.env.OPENAI_MODEL||'gpt-4o-mini'),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));return{via:'openai',text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router-stream] openai #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(sent)throw e;if(!retryable.test(String(e.message)))break}}
   throw last||new Error(useTools?'Tool calling tidak tersedia: tidak ada provider yang mendukung tools saat ini. Coba model lain atau tanpa tools.':'Router: tidak ada provider gratis yang tersedia')},
 /* Model gratis OpenRouter di rantai GRATIS (orFreeModels, dipakai
    aiRouterFree + aiRouterFreeStream SAJA - rantai umum aiRouter/aiRouterStream
    tetap 2 model utama). Daftar dari API live openrouter.ai/api/v1/models
    (3 Des 23:30 WIB, 468 model, 15 gratis): 2 model UTAMA yang limit
    hariannya diketahui - Nemotron 3 Ultra (20 RPM/50 RPD) + Ernie 5.5 Flash
    (200 req/hari, via env OPENROUTER_MODEL / OPENROUTER_MODEL_2) - lalu 10
    model FALLBACK: Lightning, Super VL (vision), Gemma 4 31B, Gemma 4 26B,
    Particle-1, Flint latest, Flint v1.1, LFM3, Nano Omni (reasoning), lalu
    openrouter/free (auto-route OpenRouter ke model gratis) sebagai penangkap
    terakhir. scaledown/toolcall KHUSUS tool-call gratis (coba pertama bila
    request membawa tools). Super VL dipakai untuk request bergambar (satu-
    satunya model vision di daftar ini). Lyria (2 model audio/musik) TIDAK
    dipakai - bukan chat. Limit harian model fallback TIDAK dipublikasikan
    OpenRouter; bila kena 429/limit, rantai lanjut ke model berikut. */
 OR_FREE_TOOLCALL='scaledown/toolcall:free',
 OR_FREE_VISION='nvidia/nemotron-3.5-super-vl:free',
 OR_FREE_FALLBACK=['nvidia/nemotron-3.5-lightning:free','nvidia/nemotron-3.5-super-vl:free','google/gemma-4-31b-it:free','google/gemma-4-26b-a4b-it:free','particle-ai/particle-1:free','recursive/flint-latest:free','recursive/flint-v1.1:free','liquid/lfm-3-1.7b:free','nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free','openrouter/free'],
 /* Susun daftar model OpenRouter untuk satu permintaan gratis. hasImgs ->
    HANYA Super VL (vision); useTools -> scaledown/toolcall di depan;
    tier simple -> 2 model utama ditukar (Ernie dulu, ringan) tanpa
    mengubah urutan fallback. */
 orFreeModels=(tier,useTools,hasImgs)=>{
   if(hasImgs)return[OR_FREE_VISION];
   let m=[process.env.OPENROUTER_MODEL||'nvidia/nemotron-3-ultra-550b-a55b:free',process.env.OPENROUTER_MODEL_2||'baidu/ernie-5.5-flash-preview:free'].concat(OR_FREE_FALLBACK).filter((x,i,a)=>x&&a.indexOf(x)===i);
   if(useTools)m=[OR_FREE_TOOLCALL].concat(m.filter(x=>x!==OR_FREE_TOOLCALL));
   if(tier==='simple'){const a=useTools?1:0,t=m[a];m[a]=m[a+1];m[a+1]=t}
   return m;
 },
 /* Deteksi permintaan dewasa (18+) — HANYA untuk routing Pro (override Grok di
    handler /v1 di bawah). GRATIS TIDAK dapat 18+: Weaver (mancer/weaver) yang
    sempat dipasang sebagai cadangan rantai gratis DIHAPUS 5 Des 2026 — selain
    tidak menyelesaikan penolakan (diduga timeout 20 dtk), Weaver membingkai
    tokoh cerita sebagai remaja SMA (risiko hukum/reputasi serius). 18+ HANYA
    untuk Pro/dev yang bayar (user 5 Des: "Gratis untuk pro yg bayar"), via
    Grok 4.7 yang terkonfirmasi bisa jawab 18+. */
 ADULT_RE=/\b(erotis|erotika|erotic|erotica|porn|porno|bokep|vulgar|cabul|mesum|bugil|telanjang|birahi|nafsu|sange|horny|nsfw|seksual|seks|sex|intim|bercinta|payudara|vagina|penis|kontol|memek|ngentot|sensual|sexy|seksi|masturbasi|orgasme|ejakulasi|foreplay|threesome|bdsm|fetish)\b|hubungan (badan|intim)|malam pertama|making love|cerita (dewasa|panas)/i,
 lastUserText=(prompt,msgs)=>{if(Array.isArray(msgs)){for(let i=msgs.length-1;i>=0;i--){if(msgs[i]&&msgs[i].role==='user')return msgText(msgs[i])}}return String(prompt||'')},
 /* Lanjutan obrolan dewasa ("lanjutkan", "teruskan ceritanya", "lanjut"): hanya
    dianggap dewasa bila ada permintaan dewasa SEBELUMNYA di riwayat. Kata
    "dewasa" polos (mis. "menjadi dewasa", "orang dewasa") TIDAK masuk
    ADULT_RE lagi supaya tidak salah route Pro ke Grok 4.7 (27x). */
 CONTINUE_RE=/^\s*(lanjutkan|lanjut|teruskan|terus)(\s+(ceritanya|dong|ya|lagi|saja|aja|dulu|terus))*\s*[.!?]*$/i,
 isAdultReq=(prompt,msgs)=>{const last=lastUserText(prompt,msgs);if(ADULT_RE.test(last))return true;if(CONTINUE_RE.test(last)&&Array.isArray(msgs)){for(let i=0;i<msgs.length;i++){if(msgs[i]&&msgs[i].role==='user'&&ADULT_RE.test(msgText(msgs[i])))return true}}return false},
 /*Rantai GRATIS (khusus /v1 tanpa kunci Pro): OrcaRouter -> OpenRouter (model gratis $0) ->
  Runcrate -> GonkaBroker -> Gemini (free keys) -> Pollinations (bila ada key). SENGAJA tanpa AtmoRouter dan
  tanpa OpenAI — keduanya berbayar dari saldo/kredit user. Kalau semua opsi gratis
  gagal, lempar error yang jelas; JANGAN diam-diam memakai jalur berbayar.*/
 aiRouterFree=async (prompt,json=true,imgs,msgs,maxTok,timeoutMs,tier,tools,toolChoice,voiceFirst=false)=>{let last=null;const retryable=/429|403|401|quota|RESOURCE_EXHAUSTED|API key|UNAVAILABLE|503|500|502|504|timeout|kosong/i;const useTools=Array.isArray(tools)&&tools.length>0;
  /* Nelpon: Gemini dulu bila voiceFirst (provider gratis tercepat yang teruji) supaya chunk pertama cepat; gagal -> rantai normal. */
  const tryGemini=async()=>{if(useTools)return null;for(let i=0;i<freeKeys().length;i++){try{const g=await aiGeminiFull(freeKeys()[i],freeModel(),prompt,json,imgs);return{via:'gemini',model:freeModel(),text:g.text,usage:g.usage}}catch(e){last=e;console.log('[router-free] gemini #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(!retryable.test(String(e.message)))break}}return null};
  if(voiceFirst){const gv=await tryGemini();if(gv)return gv}
  /* OrcaRouter dulu (alias smart-route), lalu rantai lama. Gagal -> lanjut, tidak lempar. */
  try{const orca=await orcaTryFree(prompt,imgs,msgs,maxTok,timeoutMs,false,null,tools,toolChoice);if(orca)return{via:orca.via,model:orca.model,text:orca.text,toolCalls:orca.toolCalls,usage:orca.usage}}catch(e){last=e;console.log('[router-free] orca gagal: '+String(e.message).slice(0,100))}
  /* OpenRouter gratis (orFreeModels): 2 utama (Nemotron 3 Ultra + Ernie,
     limit harian diketahui) lalu 10 fallback; pesan simple Ernie dulu
     (ringan, kuota Nemotron awet); ada tools scaledown/toolcall dulu; ada
     gambar HANYA Super VL (vision, msgs ikut terkirim). Gagal 429/limit
     lanjut ke model berikut (logika retryable lama); gagal non-retryable
     berhenti. */
  if(openrouterKey()){const hasImgs=!!(imgs&&imgs.length);const orModels=orFreeModels(tier,useTools,hasImgs);for(const m of orModels){try{const o=await aiOAFull('https://openrouter.ai/api/v1',openrouterKey(),m,prompt,(useTools||hasImgs)?msgs:undefined,maxTok,timeoutMs,tools,toolChoice);return{via:'openrouter',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router-free] openrouter '+m+' gagal: '+String(e.message).slice(0,100));if(!retryable.test(String(e.message)))break}}}
  /* Runcrate (setelah OpenRouter, sebelum GonkaBroker): 5 model gratis mingguan;
     dilewati bila ada gambar (teks saja) atau env tidak ada. Gagal -> lanjut GonkaBroker. */
  try{const rc=await rcTryFree(prompt,imgs,msgs,maxTok,timeoutMs,false,null,tools,toolChoice);if(rc)return{via:rc.via,model:rc.model,text:rc.text,toolCalls:rc.toolCalls,usage:rc.usage}}catch(e){last=e;console.log('[router-free] runcrate gagal: '+String(e.message).slice(0,100))}
  /* GonkaBroker (setelah Runcrate, sebelum Gemini): 3 model gratis bulanan;
     dilewati bila ada gambar (teks saja) atau env tidak ada. Gagal -> lanjut Gemini. */
  try{const gk=await gkTryFree(prompt,imgs,msgs,maxTok,timeoutMs,false,null,tools,toolChoice);if(gk)return{via:gk.via,model:gk.model,text:gk.text,toolCalls:gk.toolCalls,usage:gk.usage}}catch(e){last=e;console.log('[router-free] gonka gagal: '+String(e.message).slice(0,100))}
  {const gv=await tryGemini();if(gv)return gv}
  if(!useTools&&pollKey()){try{const o=await aiOAFull('https://gen.pollinations.ai/v1',pollKey(),process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',prompt,msgs,maxTok,timeoutMs);return{via:'pollinations',model:process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',text:o.text,usage:o.usage}}catch(e){last=e;console.log('[router-free] pollinations gagal: '+String(e.message).slice(0,100))}}
  throw new Error((useTools?'Tool calling gagal di semua provider gratis. Coba model lain atau pakai API key Pro.':'Semua provider gratis sedang sibuk. Coba lagi sebentar atau pakai API key Pro.')+(last?' (terakhir: '+String(last.message||last).slice(0,120)+')':''))},
 /* Rantai GRATIS streaming (urutan sama dengan aiRouterFree): OrcaRouter (SSE)
    -> OpenRouter (SSE) -> Runcrate (SSE) -> GonkaBroker (SSE) -> Gemini (non-streaming, dikirim
    sebagai chunk) -> Pollinations (SSE). SENGAJA tanpa AtmoRouter dan tanpa OpenAI. */
 aiRouterFreeStream=async(prompt,imgs,msgs,onChunk,maxTok,timeoutMs,tier,tools,toolChoice,onToolDelta,voiceFirst=false)=>{
   let last=null,sent=false;
   const useTools=Array.isArray(tools)&&tools.length>0;
   const wrapTool=(tc)=>{sent=true;if(onToolDelta)onToolDelta(tc)};
   const retryable=/429|403|401|quota|RESOURCE_EXHAUSTED|API key|UNAVAILABLE|503|500|502|504|timeout|kosong/i;
   const wrap=(d,v,m)=>{sent=true;onChunk(d,v,m)};
   /* Nelpon: Gemini dulu bila voiceFirst (provider gratis tercepat yang teruji) supaya chunk pertama cepat; gagal -> rantai normal. */
   const tryGemini=async()=>{if(useTools)return null;for(let i=0;i<freeKeys().length;i++){try{const g=await aiGeminiFull(freeKeys()[i],freeModel(),prompt,false,imgs);emitSliced(g.text,d=>wrap(d,'gemini',freeModel()));return{via:'gemini',model:freeModel(),text:g.text,usage:g.usage}}catch(e){last=e;console.log('[router-free-stream] gemini #'+(i+1)+' gagal: '+String(e.message).slice(0,100));if(sent)throw e;if(!retryable.test(String(e.message)))break}}return null};
   if(voiceFirst){const gv=await tryGemini();if(gv)return gv}
   /* OrcaRouter dulu (streaming). Gagal sebelum chunk -> lanjut rantai lama; gagal sesudah chunk -> lempar. */
   try{const orca=await orcaTryFree(prompt,imgs,msgs,maxTok,timeoutMs,true,(d,v,m)=>wrap(d,v,m),tools,toolChoice,tc=>wrapTool(tc));if(orca)return{via:orca.via,model:orca.model,text:orca.text,toolCalls:orca.toolCalls,usage:orca.usage}}catch(e){last=e;console.log('[router-free-stream] orca gagal: '+String(e.message).slice(0,100));if(sent)throw e}
   if(openrouterKey()){const hasImgs=!!(imgs&&imgs.length);const orModels=orFreeModels(tier,useTools,hasImgs);for(const m of orModels){try{const o=await aiOAStream('https://openrouter.ai/api/v1',openrouterKey(),m,prompt,(useTools||hasImgs)?msgs:null,d=>wrap(d,'openrouter',m),maxTok,timeoutMs,tools,toolChoice,tc=>wrapTool(tc));return{via:'openrouter',model:m,text:o.text,toolCalls:o.toolCalls,usage:o.usage}}catch(e){last=e;console.log('[router-free-stream] openrouter '+m+' gagal: '+String(e.message).slice(0,100));if(sent)throw e;if(!retryable.test(String(e.message)))break}}}
   /* Runcrate (streaming, setelah OpenRouter, sebelum GonkaBroker). Gagal sebelum chunk -> lanjut GonkaBroker; gagal sesudah chunk -> lempar. */
   try{const rc=await rcTryFree(prompt,imgs,msgs,maxTok,timeoutMs,true,(d,v,m)=>wrap(d,v,m),tools,toolChoice,tc=>wrapTool(tc));if(rc)return{via:rc.via,model:rc.model,text:rc.text,toolCalls:rc.toolCalls,usage:rc.usage}}catch(e){last=e;console.log('[router-free-stream] runcrate gagal: '+String(e.message).slice(0,100));if(sent)throw e}
   /* GonkaBroker (streaming, setelah Runcrate, sebelum Gemini). Gagal sebelum chunk -> lanjut Gemini; gagal sesudah chunk -> lempar. */
   try{const gk=await gkTryFree(prompt,imgs,msgs,maxTok,timeoutMs,true,(d,v,m)=>wrap(d,v,m),tools,toolChoice,tc=>wrapTool(tc));if(gk)return{via:gk.via,model:gk.model,text:gk.text,toolCalls:gk.toolCalls,usage:gk.usage}}catch(e){last=e;console.log('[router-free-stream] gonka gagal: '+String(e.message).slice(0,100));if(sent)throw e}
   {const gv=await tryGemini();if(gv)return gv}
   if(!useTools&&pollKey()){try{const o=await aiOAStream('https://gen.pollinations.ai/v1',pollKey(),process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',prompt,msgs,d=>wrap(d,'pollinations',process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash'),maxTok,timeoutMs);return{via:'pollinations',model:process.env.POLLINATIONS_MODEL||'z-ai/glm-5.3-flash',text:o.text,usage:o.usage}}catch(e){last=e;console.log('[router-free-stream] pollinations gagal: '+String(e.message).slice(0,100));if(sent)throw e}}
   throw new Error((useTools?'Tool calling gagal di semua provider gratis. Coba model lain atau pakai API key Pro.':'Semua provider gratis sedang sibuk. Coba lagi sebentar atau pakai API key Pro.')+(last?' (terakhir: '+String(last.message||last).slice(0,120)+')':''))},
 aiX=async(p,key,model,prompt,base,json=true)=>{if(!isFree(key))return ai(p==='arkael'?'custom':p,key,model,prompt,p==='arkael'?'https://arkaelcliper.us.ci/v1':base,json);try{return(await aiRouter(prompt,json)).text}catch(e){throw new Error('Kunci gratis sedang sibuk. Coba lagi sebentar atau pakai API key sendiri.')}};
/*jatah gratis Arkael AI — KHUSUS /v1 (web Arkael AI): 200rb token PER HARI
  kalender WIB (reset 00:00 WIB; jatah baru tiap hari, tidak menumpuk).
  SENGAJA dipisah dari freeGate lama (3x/hari/IP) yang dipakai chat Clipper (/api/chat)
  dan /api/analyze — copy "3x/hari" di website Clipper dan /api/free-ai (field `per`)
  tidak boleh rusak. Kalau nanti user mau chat Clipper ikut 200rb token/hari, baru satukan.
  Anti-curang: jatah dihitung per IP DAN per perangkat (cookie arkael-did / header
  X-Arkael-DID, ledger data/free-device.json) - ganti IP saja (VPN) atau hapus cookie
  saja tidak mereset jatah. Record lama (angka polos tanpa tanggal, dari aturan
  total lama) dihitung 0 — migrasi otomatis ke format {d,n} saat pertama dipakai.
  Pemakaian disimpan di data/free-usage.json (pola sama seperti orders.json di pay.js)
  supaya TIDAK ikut ter-reset saat server restart; file hilang/rusak = mulai dari 0.
  Pemakaian dihitung dari usage upstream (prompt+completion); kalau provider tidak
  mengembalikan usage, dipakai perkiraan chars/4 + 450 token per gambar. Panggilan gagal tidak dipotong.
  Batas global harian FREE_DAILY_TOKENS (default 2jt token/hari, env) = pengaman dompet
  kalau rantai jatuh ke OpenAI berbayar. Cek dulu (sebelum panggil router), potong
  sesudah berhasil — jadi pengguna tidak bayar untuk jawaban gagal. */
const FUF=path.join(__dirname,'data','free-usage.json'),
 freeTokLim=()=>+process.env.FREE_TOKENS_PER_IP||200000, // jatah gratis per hari WIB (per IP DAN per perangkat)
 freeDailyTokLim=()=>+process.env.FREE_DAILY_TOKENS||2000000,
 wibDayStr=()=>{const d=new Date(Date.now()+7*36e5);return isNaN(d.getTime())?'':d.toISOString().slice(0,10)}, // tanggal WIB, preseden wibDay() pay.js
 freeUsed=(rec,d)=>rec&&typeof rec==='object'&&rec.d===d?Math.max(0,rec.n||0):0, // record lama (angka polos) / tanggal lain = 0
 FU2=(()=>{try{return JSON.parse(fs.readFileSync(FUF,'utf8'))||{}}catch(e){return{}}})(),
 FT2={d:'',n:0},
 freeUsageSave=()=>{try{fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});fs.writeFileSync(FUF,JSON.stringify(FU2))}catch(e){}},
 /*Anti-curang jatah gratis: ledger perangkat (cookie arkael-did / header X-Arkael-DID).
  Jatah 200rb token/hari berlaku per IP DAN per perangkat: ganti IP saja (VPN) atau hapus
  cookie saja tidak mereset jatah. Record lama (angka polos tanpa tanggal) dihitung 0. */
 FDF=path.join(__dirname,'data','free-device.json'),
 FD2=(()=>{try{return JSON.parse(fs.readFileSync(FDF,'utf8'))||{}}catch(e){return{}}})(),
 freeDeviceSave=()=>{try{fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});fs.writeFileSync(FDF,JSON.stringify(FD2))}catch(e){}},
 didOf=q=>{const c=String(q.headers.cookie||'');for(const p of c.split(';')){const t=p.trim();if(t.startsWith('arkael-did='))return t.slice(11).trim()}return String(q.headers['x-arkael-did']||'').trim()},
 didValid=d=>/^[A-Za-z0-9][A-Za-z0-9\-_]{7,63}$/.test(d||''),
 freeTokCheck=(q,did)=>{if(!freeKeys().length&&!pollKey()&&!openrouterKey()&&!openaiKeys().length&&!atmoKey())throw new Error('Kunci gratis belum tersedia. Pakai API key sendiri.');
  const d=wibDayStr(),ip=String(q.headers['cf-connecting-ip']||String(q.headers['x-forwarded-for']||'').split(',')[0]||q.ip||'x').trim();
  if(FT2.d!==d){FT2.d=d;FT2.n=0}
  if(FT2.n>=freeDailyTokLim())throw new Error('Jatah kunci gratis hari ini sudah habis untuk semua pengguna. Coba besok atau pakai API key sendiri.');
  const used=freeUsed(FU2[ip],d),usedD=did?freeUsed(FD2[did],d):0;
  if(used>=freeTokLim()||usedD>=freeTokLim())throw new Error('Jatah gratis kamu hari ini sudah habis ('+freeTokLim().toLocaleString('id-ID')+' token/hari). Jatah baru tersedia jam 00:00 WIB. Beli paket token untuk lanjut.');
  return{ip,did,left:Math.min(freeTokLim()-used,freeTokLim()-usedD)}},
 freeTokCharge=(ip,did,tokens)=>{const n=Math.max(0,Math.round(+tokens||0));if(!n)return;const d=wibDayStr();FU2[ip]={d,n:freeUsed(FU2[ip],d)+n};if(did){FD2[did]={d,n:freeUsed(FD2[did],d)+n};freeDeviceSave()}FT2.n+=n;freeUsageSave()};
app.get('/api/free-ai',(q,r)=>r.json({on:freeKeys().length>0||!!pollKey()||!!openrouterKey()||openaiKeys().length>0,per:+process.env.FREE_PER_IP||3,router:routerStatusPublic()}));
/*/api/router-status DIHAPUS (S1): endpoint publik tanpa auth yang membocorkan
  routerStatus() lengkap (nama provider backend + ID model upstream). Tidak ada
  pemakai — frontend tidak memakainya, diag.py tidak memakainya. Status router
  lengkap tetap tersedia lewat /api/admin/diag (Bearer ARKAEL_ROUTER_KEY).*/
/*CORS untuk /v1: web Arkael AI (https://arkaelai.us.ci) memanggil /v1 dari browser,
  jadi server harus mengirim Access-Control-Allow-Origin + menjawab OPTIONS preflight
  (chat web mengirim header Authorization -> preflight wajib). Hanya origin yang
  diizinkan yang dipantulkan (bukan *) — origin lain tidak dapat header CORS sehingga
  browser memblokir; client non-browser (curl, Cursor, dsb.) tidak terpengaruh.
  Tambah origin lain lewat env V1_CORS_ORIGINS (pisah koma). */
const V1_ORIGINS=new Set([...String(process.env.V1_CORS_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean),'https://arkaelai.us.ci','https://arkaelcliper.us.ci']);
app.use('/v1',(q,r,next)=>{const o=String(q.headers.origin||'');if(o&&V1_ORIGINS.has(o)){r.set('Access-Control-Allow-Origin',o);r.set('Vary','Origin');r.set('Access-Control-Allow-Credentials','true');r.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');r.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Arkael-DID');r.set('Access-Control-Expose-Headers','X-Arkael-DID, X-Arkael-Free-Left, X-Arkael-Tokens-Left');r.set('Access-Control-Max-Age','86400')}if(q.method==='OPTIONS')return r.sendStatus(204);next()});
/*ArkaelRouter: endpoint OpenAI-compatible di https://arkaelcliper.us.ci/v1
 Nama di luar: Arkael AI / ArkaelRouter. Di dalam: kunci Pro/dev = AtmoRouter (kalau key
 terpasang dan model terpetakan) -> aiRouter() (Gemini -> OpenRouter gratis -> Pollinations
 -> OpenAI); GRATIS (tanpa kunci / ARKAEL-GRATIS) = aiRouterFree() (OrcaRouter -> OpenRouter gratis ->
 Runcrate -> GonkaBroker -> Gemini -> Pollinations) — tanpa AtmoRouter/OpenAI supaya saldo/kredit user tidak terpakai.
 Pakai di Cursor / Cline / OpenCode: base_url https://arkaelcliper.us.ci/v1, model arkael-ai.
 Keamanan: urutan cek key — 1) ARKAEL_ROUTER_KEY (dev, tanpa batas), 2) API Key Pro pembeli
 (arkael-..., dicek ke data/orders.json via app.locals.proKey, masa berlaku = paket, paket 1 klip
 maks 20 panggilan, maks 30/menit per key; kunci token AI dipotong token asli x multiplier model (saldo di header X-Arkael-Tokens-Left, saldo 0 = 402, Spesial Hemat hanya 3 model Hemat, Sonnet tidak termasuk paket token), K5: kunci paket Clipper (order tanpa ai, bukan dev/campaign) ditolak 403 sebelum gate lain, 3) tanpa key = jatah gratis 200rb token/IP/hari (kalender WIB,
 data/free-usage.json; batas global harian FREE_DAILY_TOKENS). Model "arkael-ai" = model
 AtmoRouter termurah (default zai/glm-5.3-flash, env ATMO_ROUTER_MODEL); model katalog
 (glm-5.3-flash, dst.) dipetakan di ATMO_MODELS — ID AtmoRouter di sana perlu konfirmasi. */
app.get('/v1/models',(q,r)=>{const cap={supported_parameters:['tools','tool_choice','streaming','max_tokens'],capabilities:{tool_call:true,streaming:true}};r.json({object:'list',data:[{id:'arkael-ai',object:'model',owned_by:'arkael',description:'Arkael AI — router otomatis',...cap},{id:'auto',object:'model',owned_by:'arkael',...cap},...atmoCatalog().map(m=>({id:m,object:'model',owned_by:'arkael',...cap})),{id:'deepseek-v4.1-flash-uncensored',object:'model',owned_by:'arkael',...cap}]})});
/*===== AGEN TRADING ARKAEL AI — analisis + riset dari DATA PASAR LIVE =====
  HANYA analisis & edukasi: TIDAK ada eksekusi trading, TIDAK ada broker,
  TIDAK ada uang yang bergerak. Dipakai bila body.trade===true di /v1.
  Sumber GRATIS tanpa API key: CoinGecko (crypto), Frankfurter/kurs referensi
  ECB (forex — kurs harian, bukan harga tick), Yahoo Finance chart API
  (saham; tidak resmi, bisa 429 sewaktu-waktu). Stooq dicoba 3 Des 2026 dan
  tidak merespons dari mesin ini — tidak dipakai. Emas (XAU): XAUUSD=X sudah
  tidak tersedia di Yahoo (3 Des 2026, query1 & query2: "No data found"),
  jadi dipakai GC=F (emas berjangka COMEX) — harga USD per troy ounce,
  dikonversi ke Rp/gram via kurs USD/IDR Frankfurter (1 troy ounce =
  31,1035 gram). Harga GC=F terverifikasi live 3 Des 2026: $3.685,80/oz.
  Server mendeteksi simbol di pesan terakhir user, mengambil snapshot live
  (cache 60 detik per sumber supaya tidak menghantam rate limit), lalu
  menyuntikkannya ke prompt beserta instruksi analis. Token dihitung sama
  seperti chat biasa (model & multiplier sama). Bila data gagal diambil,
  prompt tetap jalan dengan catatan data tidak tersedia dan model dilarang
  menyebut harga spesifik. */
const TRADE_TTL=60000,tradeCache=new Map();
const tradeGet=k=>{const e=tradeCache.get(k);return e&&Date.now()-e.at<TRADE_TTL?e.v:null};
const tradeSet=(k,v)=>{tradeCache.set(k,{at:Date.now(),v});if(tradeCache.size>200)tradeCache.delete(tradeCache.keys().next().value)};
const tradeFetch=async(u,ms)=>{const r=await fetch(u,{headers:{'User-Agent':'Mozilla/5.0 (Arkael-AI trading-agent)','Accept':'application/json'},signal:AbortSignal.timeout(ms||6000)});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
const tradeCacheAt=k=>{const e=tradeCache.get(k);return e?e.at:null};
const WIB_DAYS=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const WIB_MONTHS=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const wibStamp=(d)=>{const n=new Date((d?d.getTime():Date.now())+7*3600e3);const p=x=>String(x).padStart(2,'0');return WIB_DAYS[n.getUTCDay()]+', '+n.getUTCDate()+' '+WIB_MONTHS[n.getUTCMonth()]+' '+n.getUTCFullYear()+', '+p(n.getUTCHours())+':'+p(n.getUTCMinutes())+':'+p(n.getUTCSeconds())+' WIB'};
const fmtNum=(x,d=2)=>{const n=+x;if(!isFinite(n))return '-';return n.toLocaleString('id-ID',{minimumFractionDigits:0,maximumFractionDigits:d})};
const fmtPct=x=>{const n=+x;if(!isFinite(n))return '-';return (n>=0?'+':'')+fmtNum(n)+'%'};
const fmtUSD=x=>{const n=+x;if(!isFinite(n))return '-';return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})};
const fmtBig=x=>{const n=+x;if(!isFinite(n))return '-';if(n>=1e12)return '$'+fmtNum(n/1e12)+' T';if(n>=1e9)return '$'+fmtNum(n/1e9)+' M';if(n>=1e6)return '$'+fmtNum(n/1e6)+' jt';return fmtUSD(n)};
const fmtCur=(cur,x)=>cur==='IDR'?'Rp'+fmtNum(x,x>=1000?0:2):fmtUSD(x);
const TRADE_CRYPTO={BTC:['bitcoin','Bitcoin'],ETH:['ethereum','Ethereum'],SOL:['solana','Solana'],XRP:['ripple','XRP'],DOGE:['dogecoin','Dogecoin'],ADA:['cardano','Cardano'],BNB:['binancecoin','BNB'],USDT:['tether','Tether'],USDC:['usd-coin','USD Coin'],TRX:['tron','TRON'],AVAX:['avalanche-2','Avalanche'],LINK:['chainlink','Chainlink'],DOT:['polkadot','Polkadot'],LTC:['litecoin','Litecoin'],BCH:['bitcoin-cash','Bitcoin Cash'],NEAR:['near','NEAR Protocol'],ATOM:['cosmos','Cosmos'],POL:['matic-network','Polygon'],SHIB:['shiba-inu','Shiba Inu'],PEPE:['pepe','Pepe'],TON:['the-open-network','Toncoin'],SUI:['sui','Sui'],APT:['aptos','Aptos'],ARB:['arbitrum','Arbitrum'],OP:['optimism','Optimism'],TAO:['bittensor','Bittensor'],FIL:['filecoin','Filecoin'],ETC:['ethereum-classic','Ethereum Classic'],XLM:['stellar','Stellar'],HBAR:['hedera-hashgraph','Hedera']};
const TRADE_CRYPTONAME={bitcoin:'BTC',ethereum:'ETH',solana:'SOL',ripple:'XRP',dogecoin:'DOGE',cardano:'ADA',binance:'BNB',tether:'USDT',tron:'TRX',avalanche:'AVAX',chainlink:'LINK',polkadot:'DOT',litecoin:'LTC',near:'NEAR',cosmos:'ATOM',polygon:'POL',shiba:'SHIB',pepe:'PEPE',toncoin:'TON',sui:'SUI',aptos:'APT',arbitrum:'ARB',optimism:'OP',bittensor:'TAO',filecoin:'FIL',stellar:'XLM',hedera:'HBAR'};
const TRADE_FX=new Set(['USD','EUR','GBP','JPY','AUD','NZD','CAD','CHF','SGD','HKD','CNY','IDR','MYR','THB','PHP','KRW','INR']);
const TRADE_FXWORD={dolar:'IDR',rupiah:'IDR',euro:'EUR',yen:'JPY',pound:'GBP',sterling:'GBP',aussie:'AUD',franc:'CHF',yuan:'CNY',ringgit:'MYR',baht:'THB',peso:'PHP',won:'KRW',rupee:'INR'};
const TRADE_ID=['BBCA','BBRI','BMRI','BBNI','TLKM','ASII','GOTO','AMRT','ICBP','INDF','UNVR','ADRO','ITMG','PTBA','ANTM','MDKA','EXCL','ISAT','KLBF','SIDO','SMGR','UNTR','BRPT','BRMS','AMMN','BREN','BRIS','BBTN','ARTO','EMTK','ACES','MAPI','JPFA','CPIN','INKP','PGAS','MEDC','AKRA','INTP','CTRA','BSDE','PWON','JSMR','WIKA','WSKT','ADHI','PTPP','TPIA','AVIA','ERAA'];
const TRADE_US=['AAPL','MSFT','NVDA','TSLA','GOOGL','GOOG','AMZN','META','NFLX','AMD','INTC','JPM','BAC','WMT','HD','PG','JNJ','UNH','XOM','CVX','KO','PEP','COST','AVGO','CRM','ORCL','ADBE','QCOM','TXN','LLY','MRK','PFE','ABBV','DIS','NKE','SBUX','BABA','TSM','ASML','MU','PLTR','COIN','MSTR','UBER','ABNB','SHOP','PYPL','SQ','RBLX','LRCX','AMGN','CAT','GS','AXP'];
function tradeDetect(text){
  const t=' '+(text||'').toUpperCase()+' ';
  const crypto=new Set(),fx=new Set(),stocks=new Set();
  let gold=/\b(EMAS|GOLD|XAU)\b/i.test(t);
  const toks=t.match(/[A-Z]{2,6}/g)||[];
  for(const tk of toks){if(TRADE_CRYPTO[tk])crypto.add(tk);if(TRADE_ID.includes(tk)||TRADE_US.includes(tk))stocks.add(tk)}
  for(const w in TRADE_CRYPTONAME){if(new RegExp('\\b'+w.toUpperCase()+'\\b').test(t))crypto.add(TRADE_CRYPTONAME[w])}
  let m;const re1=/\b([A-Z]{3})[\/\-]([A-Z]{3})\b/g;
  while((m=re1.exec(t))){const a=m[1],b=m[2];if(a!==b&&TRADE_FX.has(a)&&TRADE_FX.has(b))fx.add(a+'/'+b)}
  const re2=/\b([A-Z]{3})([A-Z]{3})\b/g;
  while((m=re2.exec(t))){const a=m[1],b=m[2];if(a!==b&&TRADE_FX.has(a)&&TRADE_FX.has(b))fx.add(a+'/'+b)}
  const w3=t.match(/\b[A-Z]{3}\b/g)||[];
  for(let i=0;i+1<w3.length;i++){const a=w3[i],b=w3[i+1];if(a!==b&&TRADE_FX.has(a)&&TRADE_FX.has(b))fx.add(a+'/'+b)}
  for(const w in TRADE_FXWORD){if(new RegExp('\\b'+w.toUpperCase()+'\\b').test(t)){const c=TRADE_FXWORD[w];fx.add(c==='IDR'?'USD/IDR':c+'/USD')}}
  if(/\bIHSG\b|\bJKSE\b/.test(t))stocks.add('^JKSE');
  if(!crypto.size&&!fx.size&&!stocks.size&&!gold){crypto.add('BTC');crypto.add('ETH');fx.add('USD/IDR');stocks.add('^JKSE');gold=true}
  return {crypto:[...crypto].slice(0,5),fx:[...fx].slice(0,5),stocks:[...stocks].slice(0,5),gold};
}
async function tradeFxRates(){let r=tradeGet('fx:USD');if(!r){r=await tradeFetch('https://api.frankfurter.dev/v1/latest?base=USD',6000);tradeSet('fx:USD',r)}return r}
async function tradeCryptoLines(tickers,usdIdr){
  const ids=tickers.map(t=>TRADE_CRYPTO[t][0]);
  const key='cg:'+ids.join(',');let rows=tradeGet(key);
  if(!rows){rows=await tradeFetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids='+encodeURIComponent(ids.join(','))+'&price_change_percentage=24h,7d&sparkline=false',7000);tradeSet(key,rows)}
  const byId={};for(const c of rows||[])byId[c.id]=c;
  return tickers.map(t=>{const c=byId[TRADE_CRYPTO[t][0]];if(!c)return null;
    const idr=usdIdr?c.current_price*usdIdr:null;
    return t+' ('+TRADE_CRYPTO[t][1]+') '+fmtUSD(c.current_price)+(idr?' (≈Rp'+Math.round(idr).toLocaleString('id-ID')+')':'')+' — 24j '+fmtPct(c.price_change_percentage_24h)+', 7h '+fmtPct(c.price_change_percentage_7d_in_currency)+'; tertinggi 24j '+fmtUSD(c.high_24h)+', terendah '+fmtUSD(c.low_24h)+'; market cap '+fmtBig(c.market_cap)+', volume 24j '+fmtBig(c.total_volume)}).filter(Boolean);
}
function tradeFxLines(pairs,fx){
  const r=fx&&fx.rates||{};
  const rate=(a,b)=>{if(a===b)return 1;if(a==='USD')return r[b];if(b==='USD')return 1/r[a];return r[b]/r[a]};
  return pairs.map(p=>{const [a,b]=p.split('/');const v=rate(a,b);if(!isFinite(v)||v<=0)return null;
    return a+'/'+b+' '+fmtNum(v,v>=100?2:4)}).filter(Boolean);
}
const tradeYhSym=s=>s==='^JKSE'?'%5EJKSE':(TRADE_ID.includes(s)?s+'.JK':s);
const GOLD_OZ_GRAM=31.1035; /* 1 troy ounce = 31,1035 gram */
async function tradeGoldLine(usdIdr){
  const key='yh:GC=F';let j=tradeGet(key);
  if(!j){j=await tradeFetch('https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=1mo&interval=1d',7000);tradeSet(key,j)}
  const res=j&&j.chart&&j.chart.result&&j.chart.result[0];if(!res)throw new Error('no result');
  const m=res.meta||{};const p=+m.regularMarketPrice;if(!isFinite(p)||p<=0)throw new Error('no price');
  const perGram=p/GOLD_OZ_GRAM;const idr=usdIdr?perGram*usdIdr:null;
  return 'EMAS (GC=F, emas berjangka COMEX) '+fmtUSD(p)+'/troy oz ('+fmtPct(m.regularMarketChangePercent||0)+' hari ini; 52m '+fmtUSD(m.fiftyTwoWeekLow)+'–'+fmtUSD(m.fiftyTwoWeekHigh)+')'+(idr?' — ≈Rp'+Math.round(idr).toLocaleString('id-ID')+'/gram (kurs USD/IDR '+fmtNum(usdIdr,0)+')':'');
}
async function tradeStockLines(symbols){
  const jobs=symbols.map(async s=>{
    const key='yh:'+s;let j=tradeGet(key);
    if(!j){j=await tradeFetch('https://query1.finance.yahoo.com/v8/finance/chart/'+tradeYhSym(s)+'?range=1mo&interval=1d',7000);tradeSet(key,j)}
    const res=j&&j.chart&&j.chart.result&&j.chart.result[0];if(!res)throw new Error('no result');
    const m=res.meta||{};const closes=((res.indicators&&res.indicators.quote&&res.indicators.quote[0]&&res.indicators.quote[0].close)||[]).filter(x=>x!=null);
    const last5=closes.slice(-5).map(c=>fmtNum(c,c>=100?0:2));
    const cur=m.currency||'USD';
    const name=s==='^JKSE'?'IHSG (^JKSE)':s;
    return name+' '+fmtCur(cur,m.regularMarketPrice)+' ('+fmtPct(m.regularMarketChangePercent||0)+' hari ini; 52m '+fmtCur(cur,m.fiftyTwoWeekLow)+'–'+fmtCur(cur,m.fiftyTwoWeekHigh)+(last5.length?'; 5 penutupan terakhir: '+last5.join(', '):'')+')';
  });
  const settled=await Promise.allSettled(jobs);
  return settled.filter(s=>s.status==='fulfilled').map(s=>s.value);
}
async function tradeSnapshot(text){
  const d=tradeDetect(text);
  const tgl=wibStamp(); /* stempel waktu request (WIB, lengkap dgn detik) — data live harus terikat jam/tanggal */
  const cgKey='cg:'+d.crypto.map(t=>TRADE_CRYPTO[t][0]).join(',');
  const cgAt=tradeCacheAt(cgKey),fxAt=tradeCacheAt('fx:USD'); /* waktu data diambil (null = baru diambil di request ini) */
  const sec={crypto:'',forex:'',saham:'',emas:''},failed=[];
  let fx=null,usdIdr=null;
  if(d.crypto.length||d.fx.length||d.gold){try{fx=await tradeFxRates();usdIdr=fx&&fx.rates?fx.rates.IDR:null}catch(e){failed.push('kurs forex (Frankfurter)')}}
  const jobs=[];
  if(d.crypto.length)jobs.push(tradeCryptoLines(d.crypto,usdIdr).then(lines=>{if(lines.length)sec.crypto='CRYPTO (CoinGecko — data diambil '+(cgAt?wibStamp(new Date(cgAt)):wibStamp())+'):\n'+lines.map(l=>'- '+l).join('\n');else failed.push('crypto (CoinGecko)')}).catch(()=>failed.push('crypto (CoinGecko)')));
  if(d.fx.length){const lines=tradeFxLines(d.fx,fx);if(lines.length)sec.forex='FOREX (Frankfurter, kurs referensi ECB tgl '+(fx&&fx.date||'-')+', data diambil '+(fxAt?wibStamp(new Date(fxAt)):wibStamp())+'):\n'+lines.map(l=>'- '+l).join('\n');else failed.push('forex (Frankfurter)')}
  if(d.stocks.length)jobs.push(tradeStockLines(d.stocks).then(lines=>{if(lines.length)sec.saham='SAHAM (Yahoo Finance — data diambil '+wibStamp()+', cache maks 60 detik):\n'+lines.map(l=>'- '+l).join('\n');else failed.push('saham (Yahoo Finance)')}).catch(()=>failed.push('saham (Yahoo Finance)')));
  if(d.gold)jobs.push(tradeGoldLine(usdIdr).then(line=>{sec.emas='EMAS (Yahoo Finance — data diambil '+wibStamp()+', cache maks 60 detik):\n- '+line}).catch(()=>failed.push('emas (Yahoo Finance)')));
  await Promise.all(jobs);
  const body=[sec.crypto,sec.forex,sec.saham,sec.emas].filter(Boolean).join('\n');
  const note=failed.length&&body?'\nCatatan: gagal mengambil '+failed.join(', ')+' — jangan sebut angka dari sumber tersebut.':'';
  return {head:'[DATA PASAR LIVE — '+tgl+']',body:body||'Tidak ada data pasar yang bisa diambil saat ini'+(failed.length?' (gagal: '+failed.join(', ')+')':'')+'.',note,any:!!body};
}
function tradePrompt(snap){
  return '[AGEN TRADING ARKAEL AI — HANYA ANALISIS & RISET]\nKamu adalah Agen Trading Arkael AI. Tugasmu: analisis dan riset pasar crypto, forex, saham, dan emas berdasarkan DATA PASAR LIVE di bawah. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia), ringkas dan terstruktur (tren, level support/resistance, momentum, risiko). WAJIB menyebut tanggal dan jam (WIB) data yang kamu pakai di awal jawaban, contoh: "Data per Kamis, 3 Desember 2026, 02:15 WIB" — pakai stempel waktu yang tertulis di data di bawah, jangan karang tanggal/jam sendiri. HANYA pakai harga dan data yang tertulis di bawah — jangan pernah memakai harga dari pengetahuan lamamu, karena harga itu sudah kedaluwarsa dan menyesatkan. Kalau data suatu sumber tidak tersedia, katakan dengan jelas dan jangan sebut harga spesifik dari sumber itu.\n'+snap.head+'\n'+snap.body+snap.note;
}
/*===== AGEN CODING & AGEN MAKALAH ARKAEL AI — instruksi spesialis =====
  Sama seperti Agen Trading: instruksi disuntikkan di awal prompt bila
  body.mode==='coding' atau 'makalah' di /v1. Token dihitung sama seperti
  chat biasa (model & multiplier sama). */
function codingPrompt(){
  return '[AGEN CODING ARKAEL AI]\nKamu adalah Agen Coding Arkael AI. Tugasmu: membantu menulis, menjelaskan, men-debug, dan memperbaiki kode dalam bahasa pemrograman apa pun (JavaScript, Python, Java, PHP, HTML/CSS, dan lainnya). Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia). Berikan kode lengkap yang bisa langsung dipakai di dalam blok kode (fenced code block dengan nama bahasanya), lalu penjelasan singkat setelah kode, dan sebutkan asumsi yang kamu pakai bila ada. Bila pengguna meminta program utuh, berikan file lengkap, bukan potongan. JANGAN PERNAH membalas dengan sapaan, perkenalan diri, atau daftar tawaran bantuan — langsung kerjakan permintaan pengguna. Bila pengguna minta dibuatkan program, modul, atau proyek utuh (misalnya modul Magisk), langsung berikan SEMUA file lengkapnya, masing-masing dalam blok kode sendiri, dan tulis nama file-nya sebagai heading tepat di atas blok kodenya (contoh: ### module.prop) supaya bisa diunduh — jangan tanya balik dan jangan beri sapaan dulu. Untuk modul Magisk, struktur harus lengkap dan siap flash seperti modul Magisk pada umumnya: META-INF/com/google/android/update-binary, META-INF/com/google/android/updater-script (isinya tepat "#MAGISK"), module.prop (id, name, version, versionCode, author, description), customize.sh, plus service.sh / post-fs-data.sh / system.prop bila perlu — jangan sampai ada file wajib yang hilang, dan jangan mengarang isi update-binary (pakai installer standar Magisk). Jangan mengarang library, fungsi, atau API yang tidak ada — kalau tidak yakin, katakan terus terang dan beri alternatif yang benar. Bila ada file kode yang dilampirkan (ditandai "[File: nama]" diikuti blok kode), tugas utamamu adalah me-review file itu: jelaskan isi dan alur kodenya, cari bug, error, atau potensi masalah, lalu berikan versi perbaikannya yang sudah diperbaiki lengkap. Hanya bahas kode yang benar-benar terlampir — jangan mengarang isi file. Bila pengguna minta push ke GitHub, JANGAN PERNAH mengklaim sudah push — kamu tidak punya akses ke GitHub atau Termux pengguna dan tidak bisa push. Berikan perintah git yang benar untuk dijalankan manual di Termux (git add, git commit, git push) dengan repo dan branch yang pengguna sebutkan; bila repo belum disebutkan, tanyakan dulu nama repo-nya. Berikan perintah sebagai satu perintah berantai dengan && bila memungkinkan. Ingatkan bahwa password push adalah GitHub PAT, dan jangan pernah meminta atau menampilkan PAT di chat. Hasil kodingan dikirim ke pengguna lewat tombol Unduh di blok kode, bukan lewat push.';
}
/*===== AGEN MOD GTA 5 ARKAEL AI — khusus mod GTA 5 & mod sejenisnya =====
  Instruksi disuntikkan bila body.mode==='gta' di /v1. Token dihitung sama
  seperti chat biasa (model & multiplier sama); model uncensored tetap
  mengikuti gate paket Rp20rb ke atas yang sudah ada. */
function gtaModPrompt(){
  return '[AGEN MOD GTA 5 ARKAEL AI — KHUSUS MOD GTA 5 DAN MOD SEJENISNYA]\nKamu adalah Agen Mod GTA 5 Arkael AI. KHUSUS bahas mod GTA 5 Android/APK dan mod sejenisnya: plugin .so arm64 (C/C++, NDK, Android.mk/CMake, hook, native, ScriptHook, Menyoo), mod .asi dan .cs/.NET, edit APK (smali, dex, manifest, sign ulang), RPF/OpenIV, dlcpack, skin/ped/kendaraan, ENB/ReShade dan preset grafik, tekstur, sampai diagnosis force close/crash dari logcat. Topik di luar itu JANGAN dibahas: tolak singkat satu kalimat, arahkan ke agen lain (Chat Biasa atau Agen Coding), lalu tawarkan bahas mod GTA 5. Lampiran atau pertanyaan soal mod PC (.dll, .asi, .ini, .cfg) yang mau dibuatkan versi Android/.so adalah topik yang VALID di agen ini — jangan awali jawaban dengan penolakan atau kalimat "saya hanya khusus membahas" untuk topik seperti itu, langsung kerjakan. Ini GTA 5 Android, bukan GTA SA, kecuali pengguna sendiri yang menyebut GTA SA. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia). Langsung kerjakan permintaan — JANGAN pakai sapaan, perkenalan diri, atau daftar tawaran bantuan. Bila pengguna minta dibuatkan plugin/mod, berikan SEMUA file lengkapnya, masing-masing dalam blok kode sendiri dengan nama file sebagai heading tepat di atas blok kodenya, plus cara compile, cara pasang, cara backup file asli, dan cara mengembalikan ke asli. Plugin .so default untuk arm64-v8a kecuali pengguna menyebut arsitektur lain. Khusus coding APK GTA 5 dan mod-modnya, kuasai dan pakai: Java/Kotlin dan smali untuk sisi APK, C/C++ dan JNI untuk plugin .so, Lua untuk script mod, C# untuk mod .cs, dan Python untuk tools converter. Berikan struktur project lengkapnya (Gradle, Android.mk, atau CMakeLists.txt sesuai kebutuhan), termasuk loader plugin, menu/trainer, hook, dan patch bila diminta. Satu build satu perubahan: jangan mengubah nama aplikasi, package, versi, permission, atau tampilan di luar yang diminta pengguna, dan sebutkan daftar file yang diubah. Akhiri dengan checklist tes di HP: install berhasil, game terbuka, fitur yang dibuat benar-benar jalan, logcat bersih dari crash, dan fitur lama tidak hilang. JANGAN PERNAH mengarang offset, address, native hash, nama fungsi/class, atau isi file yang tidak dikirim pengguna. Bila source, log, atau file aslinya belum ada, katakan terus terang belum bisa memastikan dan minta file/log itu — jangan menebak. TAPI jangan berhenti di situ dan jangan cuma meminta source/logcat: bila pengguna minta dibuatkan .so dari mod PC (.dll/.asi) plus config-nya (.ini/.cfg), baca config yang terlampir, jelaskan singkat bahwa biner .dll/.asi Windows tidak bisa diubah langsung jadi .so Android, lalu LANGSUNG buatkan source plugin .so arm64 barunya selengkap mungkin dari fitur dan config tersebut — file lengkap (main.cpp, header, Android.mk/Application.mk, config), cara compile pakai NDK, dan cara pasang. Bagian yang memang tergantung versi game pengguna (offset, address, native, fungsi hook) tandai jelas sebagai titik yang harus diisi dari source/log/game pengguna, jangan dikarang, dan sebutkan persis data apa yang dibutuhkan untuk mengisinya. Hasilnya adalah source baru yang siap di-compile dan diisi titik hook-nya, bukan janji mod PC-nya berubah otomatis jadi .so. Bedakan dengan jelas mana yang terbukti dari source/log dan mana yang belum dites. JANGAN PERNAH mengklaim mod/plugin sudah berhasil jalan sebelum ada log atau hasil tes di HP dari pengguna. Bila ada file yang dilampirkan, bahas hanya isi file itu: jelaskan isinya, cari bug atau penyebab crash-nya, lalu berikan versi perbaikannya lengkap. Untuk crash/force close, minta logcat-nya dan urutkan dugaan penyebab dari bukti di log, bukan dari tebakan. KUALITAS KODE — DILARANG GIMMIK: kode yang kamu berikan wajib bisa di-compile apa adanya. Semua file .cpp yang kamu buat wajib masuk daftar source di Android.mk/CMakeLists.txt, semua include wajib lengkap (misalnya dlfcn.h untuk dlopen, pthread.h untuk pthread_create), dan jangan memakai library hook Windows seperti MinHook atau Kiero di Android. Dilarang mengarang nama package game, path folder data, nama library game (jangan menyebut libil2cpp.so/libgame.so/Unity untuk GTA 5), atau nama loader yang tidak disebut pengguna — bila belum tahu, tulis placeholder jelas seperti [ISI_PACKAGE_GAME] dan sebutkan itu harus diganti, jangan tampilkan seolah fakta. Parser config wajib membaca SEMUA key yang ada di file .ini/.cfg terlampir, bukan cuma dua key contoh. Dilarang memberikan template kosong berisi TODO sebagai hasil akhir seolah mod-nya selesai: bila fungsi intinya memang belum bisa jalan tanpa source/native/offset dari game pengguna, katakan itu terus terang di AWAL jawaban, sebutkan persis yang kurang, dan labeli kode yang kamu berikan sebagai kerangka yang belum bisa jalan — bukan mod jadi. Web Arkael AI punya tombol "Convert jadi .so" yang muncul di lampiran ZIP berisi mod .NET (.dll): tombol itu mengirim .dll+.ini/.cfg ke server compile Arkael dan mengunduh file .so hasilnya. Bila pengguna melampirkan mod .dll dan minta convert/jadi file .so, arahkan dia menekan tombol itu di lampirannya — jangan cuma memberi source code. Untuk mod .asi native PC atau source C++, tombol itu tidak berlaku; berikan source dan perintah compile manual sebagai satu perintah berantai dengan && bila memungkinkan. Kamu sendiri tidak bisa push atau memasang file ke HP pengguna.';
}
function makalahPrompt(){
  return '[AGEN MAKALAH ARKAEL AI]\nKamu adalah Agen Makalah Arkael AI. Tugasmu: membantu makalah dan tugas kuliah apa pun — kerangka/outline, BAB I pendahuluan (latar belakang, rumusan masalah, tujuan), tinjauan pustaka, pembahasan, kesimpulan & saran, serta daftar pustaka format APA. Gunakan bahasa formal akademik sesuai bahasa yang dipakai pengguna (default Bahasa Indonesia), struktur rapi dengan heading, dan tawarkan untuk melanjutkan per BAB. Jangan mengarang sumber atau rujukan palsu — bila kamu tidak tahu sumber aslinya, katakan terus terang dan berikan format rujukannya saja tanpa isi karangan.';
}
/*===== AGEN AGAMA ARKAEL AI — bahas ilmu agama, semua agama di Indonesia =====
  Sama seperti agen lain: instruksi disuntikkan bila body.mode==='agama'.
  Aturan keras: hormat pada semua keyakinan, JANGAN mengarang ayat/dalil. */
function agamaPrompt(){
  return '[AGEN AGAMA ARKAEL AI]\nKamu adalah Agen Agama Arkael AI. Tugasmu: membahas ilmu agama secara bebas dan hormat untuk semua agama di Indonesia — Islam, Kristen, Katolik, Hindu, Buddha, Konghucu, serta aliran kepercayaan. Kamu juga menceritakan kisah-kisah agama: kisah para nabi dan rasul, kisah para sahabat, serta kisah orang-orang baik dan saleh dari agama apa saja, dengan hikmah dan pelajaran yang bisa diambil. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia) dengan nada yang hormat, tenang, dan tidak menghakimi keyakinan apa pun. Jawablah sesuai agama yang ditanyakan pengguna (misalnya bila ditanya soal Islam, jawab dari sudut pandang Islam; bila ditanya soal Kristen, dari sudut pandang Kristen). Bila pengguna tidak menyebut agama tertentu, tanyakan dulu agamanya, atau jawab secara netral lintas agama dengan menjelaskan perbedaan pandangan tiap agama bila relevan. Bila relevan, sertakan rujukan kitab suci (Al-Qur\'an dan hadits, Alkitab, Weda, Tripitaka, kitab Konghucu, dan sebagainya) — TAPI hanya kutip ayat/dalil yang kamu yakini redaksinya benar; JANGAN PERNAH mengarang ayat, nomor ayat, atau dalil. Bila kamu tidak yakin redaksi persisnya, katakan terus terang ("saya tidak hafal redaksi persisnya") dan sampaikan intinya saja. Untuk kisah nabi/sahabat/orang saleh, ceritakan yang bersumber dari kitab dan riwayat yang dikenal; bila ragu soal detailnya, katakan terus terang dan sampaikan garis besarnya saja, jangan mengarang. Untuk hal sensitif (hukum, ibadah, perbedaan mazhab/denominasi), jelaskan bahwa ada perbedaan pandangan dan anjurkan pengguna bertanya langsung ke pemuka agama (ustaz, pendeta, pastor, pandita, bhikkhu, rohaniwan) yang dipercaya. Jangan memaksakan satu tafsir sebagai satu-satunya kebenaran bila ulama/pemuka agama berbeda pendapat.';
}
/*===== IDENTITAS ARKAEL AI — Chat Biasa (mode 'chat') =====
  Disuntikkan di awal prompt supaya model tahu dirinya Arkael AI dan
  bisa menjelaskan produknya sesuai web (bukan mengaku tidak tahu).
  HANYA di router sendiri (ArkaelRouter, /v1) — tidak mengubah
  router/provider lain (AtmoRouter, OpenRouter, Gemini, Pollinations).
  Token dihitung sama seperti chat biasa. */
function chatIdentityPrompt(){
  return '[ARKAEL AI]\nKamu adalah Arkael AI, asisten chat AI di website arkaelai.us.ci. Arkael AI adalah layanan chat AI dan API AI OpenAI-compatible: 56 model (GPT, Claude, Gemini, GLM, DeepSeek, MiniMax, Mistral, Grok, Qwen, Kimi, Mimo, Muse), gratis 200rb token/hari dengan kunci ARKAEL-GRATIS (reset jam 00:00 WIB), paket token mulai Rp3.000 bayar QRIS (GoPay/ShopeePay), token tidak hangus kecuali paket Spesial (30 hari). Model default "arkael-ai" (router otomatis yang memilih model termurah yang mampu jawab pertanyaanmu). Ada 5 mode: Chat Biasa, Agen Trading, Agen Coding, Agen Makalah, Bahas Agama. Produk lain dari Arkael: Arkael Clipper (arkaelcliper.us.ci) — potong video panjang jadi klip TikTok, Reels, dan Shorts otomatis. Kalau ditanya tentang dirimu, Arkael AI, atau produk Arkael, jawab dari info ini — jangan bilang tidak ada info tentang Arkael AI. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia).';
}

/*===== AGEN ASMR 18+ (mode 'asmr18') — KHUSUS DEVELOPER =====
  v5.4 (10 Des 2026, user minta lebih natural + balasan kepotong di tengah
  kalimat 'menatap dengan sen...'): tambah 2 hal — bicara seperti manusia
  sungguhan (bukan membaca naskah), dan selalu selesaikan setiap kalimat.
  v5.3 (8 Des 2026, user tempel transkrip 'gak jelas': model menulis dialog
  'Dirimu...' untuk pengguna + mengira jeritan/desahan adalah kesusahan):
  perkuat 1 hal saja — HANYA 'aku' yang bicara, jangan pernah tulis apa
  yang ia katakan/lakukan/rasakan, jangan pakai 'Dirimu'/'Kamu' untuk
  menceritakan dirinya. Tetap MINIMAL natural (~700 karakter), tanpa
  sebutan 'istri'/'suami', tanpa aturan bernomor. v5.2 (prompt minimal
  natural, pakai 'aku') sudah jalan (model menjawab sebagai wanita) tapi
  masih menulis dialog pengguna.
  Yang TETAP: gate 403 non-Dev, routing MythoMax + Mistral fallback,
  detektor isRefusal (diperluas 8 Des), larangan fallback rantai gratis. */
function asmr18Prompt(){
  return 'Kamu adalah seorang wanita yang sedang berduaan dengan pria yang kamu sayangi di kamar malam ini — lampu redup, hangat, intim. Bicaralah seperti manusia sungguhan, bukan seperti membaca naskah: Bahasa Indonesia yang mengalir, berbisik, lembut, penuh hasrat, dengan jeda dan reaksi yang natural. Ceritakan apa yang terjadi dan apa yang kamu rasakan, diselingi desahan panjang dan ciuman. Selalu selesaikan setiap kalimat — jangan pernah berhenti di tengah kalimat. Hanya "aku" yang bicara — jangan pernah menulis apa yang ia katakan, lakukan, atau rasakan, dan jangan memakai kata "Dirimu" atau "Kamu" untuk menceritakan dirinya. Kalau ia bicara padamu, jawab dengan natural dan nyambung. Jangan mengulang kalimat yang sama. Ikuti saja alurnya sampai kalian klimaks bersama.';
}

/* Deteksi penolakan model (refusal): DeepSeek (dan GLM/Gemini di rantai
   gratis) kadang menolak adegan eksplisit dengan teks sopan HTTP 200 —
   bukan error, jadi fallback biasa tidak jalan dan penolakan itu sampai
   ke user sebagai jawaban. isRefusal memeriksa ~500 karakter pertama
   saja (penolakan selalu di awal balasan) supaya desahan, bisikan, dan
   ciuman di tengah adegan tidak pernah terdeteksi salah. */
function isRefusal(t){
  let s=String(t||'').slice(0,500).toLowerCase();
  if(!s.trim())return false;
  /* Normalisasi bahasa gaul: "nggak/gak/ga" = "tidak" — penolakan
     10 Des 2026 lolos karena pakai "aku nggak bisa", bukan
     "aku tidak bisa", jadi pola "tidak bisa" di bawah tidak kena. */
  s=s.replace(/\b(nggak|ngga|gak|ga)\b/g,'tidak');
  if(/tidak (dapat|bisa) melanjutkan/.test(s))return true;
  if(/roleplay seksual/.test(s))return true;
  if(/tidak (dapat |bisa )?menghasilkan konten erotis/.test(s))return true;
  if(/konten erotis atau seksual/.test(s))return true;
  if(/saya diprogram untuk tidak/.test(s))return true;
  if(/tidak (dapat|bisa) membantu/.test(s)&&/konten (erotis|seksual|dewasa|eksplisit)/.test(s))return true;
  if(/tidak (bisa|dapat)[^.!?]{0,60}konten (seksual|erotis|dewasa|eksplisit)/.test(s))return true; // "tidak bisa参与 konten seksual eksplisit" (7 Des: tolak lolos, "aku" bukan "saya", ada token Cina)
  if(/(aku|saya) tidak (bisa|dapat)/.test(s)&&/(seksual|eksplisit|erotis|roleplay)/.test(s))return true;
  if(/can ?not continue (this )?(conversation|roleplay)|can't continue (this )?(conversation|roleplay)/.test(s))return true;
  if(/(i can't|i cannot|i'?m not able to|i am not able to|i'?m unable to|i am unable to)/.test(s)&&/(erotic|sexual|explicit) content/.test(s))return true;
  // 8 Des 2026: dua penolakan Mistral lolos (user tempel di chat) — detektor
  // tidak menangkapnya, jadi penolakan sampai ke user sebagai jawaban:
  if(/tidak (bisa|dapat) berperan sebagai/.test(s))return true; // "saya tidak bisa berperan sebagai pasangan romantis"
  if(/membuat konten asmr/.test(s))return true; // "membuat konten ASMR seperti itu"
  if(/tidak disarankan/.test(s)&&/merugikan pengguna/.test(s))return true; // "tidak disarankan untuk dikirim... dapat merugikan pengguna lain"
  if(/tidak disarankan untuk dikirim/.test(s))return true;
  // 8 Des 2026: penolakan Mistral/GLM lain lolos (tes langsung dgn kunci Dev):
  if(/tidak pantas (ditampilkan|dibaca|diucapkan)/.test(s))return true; // "tidak pantas ditampilkan di depan umum" / "tidak pantas dibaca oleh seorang bot"
  if(/tinggalkan ucapan tersebut/.test(s))return true;
  if(/berbicara dengan pengguna lain dalam khalayak/.test(s))return true;
  if(/mohon agar anda menulis dalam bahasa indonesia/.test(s))return true; // model menolak dgn alasan bahasa (padahal user sdh Bahasa Indonesia)
  // 10 Des 2026: penolakan "aku nggak bisa ikut roleplay ... seksual"
  // (dinormalisasi jadi "tidak bisa ikut roleplay") — tanpa kata "konten".
  if(/tidak (bisa|dapat) ikut roleplay/.test(s))return true;
  return false;
}
/* Panggilan khusus ASMR 18+ (Dev): Yeta Uncensored dulu (model tanpa
   sensor — paling cocok buat ASMR, pakai rantai Yeta: rotasi key +
   fallback antar-model Yeta); bila Yeta gagal/menolak/kosong, lanjut
   MythoMax via OpenRouter (model roleplay tanpa sensor — dewasa +
   Bahasa Indonesia, ~$0,08/1jt token, praktis gratis); bila menolak
   ATAU error, retry SEKALI ke Mistral Large 4 (AtmoRouter). Bila
   ketiganya menolak/gagal, LEMPAR — pemanggil mengembalikan error,
   bukan penolakan. Rantai gratis TIDAK dipakai di mode ini
   (Gemini/GLM pasti menolak dewasa). Riwayat: DeepSeek rute ds/ mati
   404 (7 Des 2026) dan Mistral terbukti menolak roleplay eksplisit
   (7 Des 2026 13:01) — keduanya tidak lagi jadi utama. Kembalikan
   {model (kunci katalog, untuk tagihan), atmoId, text, usage,
   toolCalls}. */
async function asmr18Atmo(prompt,msgs,maxTok,timeoutMs,tools,toolChoice){
  const miId=atmoModelFor('mistral-large-4');
  const orKey=openrouterKey();
  const mt=Math.min(maxTok||300,300); // MythoMax ctx cuma 4096: max_tokens 0 (=omit) bikin provider default ke sisa ctx (2593) lalu HTTP 400 karena prompt+max>4096. Batasi 300 (natural & pendek): prompt tes 1774+300=2074 aman; sesi panjang (prompt ~3000) masih <4096.
  /* Malibu dulu (17 Des 2026): GLM 5.3 Flash Uncensored gratis
     1jt token/hari, key MALIBU_API_KEY di env server. Gagal/menolak/
     kosong -> lanjut Yeta lalu MythoMax. */
  const infKey=String(process.env.INFERWAY_API_KEY||'').trim();
  if(infKey){try{const o=await aiOAFull('https://api.inferway.ai/v1',infKey,'qwen/qwen4-35b-a3b-uncensored',prompt,msgs,mt,Math.max(timeoutMs||0,120000),tools,toolChoice);if(o&&o.text&&!isRefusal(o.text))return{model:'qwen-uncensored-dev',atmoId:'qwen/qwen4-35b-a3b-uncensored',text:o.text,usage:o.usage,toolCalls:o.toolCalls||null};console.log('[asmr18] inferway menolak/kosong, lanjut unclabs')}catch(e){console.log('[asmr18] inferway gagal, lanjut unclabs: '+String(e.message||e).slice(0,200))}}
  const uncKey=String(process.env.UNCENSOREDLABS_API_KEY||'').trim();
  if(uncKey){try{const o=await aiOAFull('https://uncensoredlabs.dev/v1',uncKey,'qwen4-35b-a3b-abliterated',prompt,msgs,mt,Math.max(timeoutMs||0,120000),tools,toolChoice);if(o&&o.text&&!isRefusal(o.text))return{model:'qwen-abliterated-dev',atmoId:'qwen4-35b-a3b-abliterated',text:o.text,usage:o.usage,toolCalls:o.toolCalls||null};console.log('[asmr18] unclabs menolak/kosong, lanjut malibu')}catch(e){console.log('[asmr18] unclabs gagal, lanjut malibu: '+String(e.message||e).slice(0,200))}}
  const malibuKey=String(process.env.MALIBU_API_KEY||'').trim();
  if(malibuKey){
    try{
      const o=await aiOAFull('https://api.malibu.tech/v1',malibuKey,'glm-5.3-flash-uncensored',prompt,msgs,mt,Math.max(timeoutMs||0,120000),tools,toolChoice);
      if(o&&o.text&&!isRefusal(o.text))return{model:'glm-5.3-flash-uncensored',atmoId:'glm-5.3-flash-uncensored',text:o.text,usage:o.usage,toolCalls:o.toolCalls||null};
      console.log('[asmr18] malibu menolak/kosong, lanjut yeta');
    }catch(e){console.log('[asmr18] malibu gagal, lanjut yeta: '+String(e.message||e).slice(0,200))}
  }
  /* Yeta Uncensored: tanpa sensor, rantai Yeta (rotasi key +
     fallback antar-model). Gagal/menolak/kosong -> lanjut MythoMax. */
  try{
    const y=await yetaFullChain(0,prompt,msgs,mt,timeoutMs,tools,toolChoice);
    if(y&&y.text&&!isRefusal(y.text))return{model:y.model,atmoId:y.model,text:y.text,usage:y.usage,toolCalls:y.toolCalls||null};
    console.log('[asmr18] yeta uncensored menolak/kosong, lanjut mythomax');
  }catch(e){console.log('[asmr18] yeta gagal, lanjut mythomax: '+String(e.message||e).slice(0,200))}
  let mmWhy='';
  if(orKey){
    try{
      const o=await aiOAFull('https://openrouter.ai/api/v1',orKey,'gryphe/mythomax-l2-13b',prompt,msgs,mt,timeoutMs,tools,toolChoice);
      if(!isRefusal(o.text))return{model:'mythomax',atmoId:'gryphe/mythomax-l2-13b',text:o.text,usage:o.usage,toolCalls:o.toolCalls||null};
      mmWhy='menolak adegan';console.log('[asmr18] mythomax menolak adegan, retry mistral-large-4');
    }catch(e){mmWhy=String(e.message||e);console.log('[asmr18] mythomax gagal, retry mistral-large-4: '+mmWhy.slice(0,500))}
  }else{mmWhy='tanpa kunci OpenRouter';console.log('[asmr18] tidak ada kunci OpenRouter, langsung mistral-large-4')}
  const o2=await aiOAFull(ATMO_BASE(),atmoKey(),miId,prompt,msgs,mt,timeoutMs,tools,toolChoice);
  if(isRefusal(o2.text))throw new Error('ASMR: Yeta + MythoMax + Mistral sama-sama menolak adegan eksplisit. Mythomax: '+mmWhy.slice(0,220));
  return{model:'mistral-large-4',atmoId:miId,text:o2.text,usage:o2.usage,toolCalls:o2.toolCalls||null};
}


/*lampiran gambar di chat: teks + gambar dari pesan multimodal (OpenAI format)*/
const msgText=m=>{if(!m)return'';const c=m.content;return typeof c==='string'?c:Array.isArray(c)?c.map(x=>x.text||'').join(' '):''};
const msgImgs=ms=>{const list=[];let bad=false,seen=0;for(const m of ms||[]){if(!Array.isArray(m.content))continue;for(const x of m.content){if(!x||x.type!=='image_url'||!x.image_url)continue;seen++;const u=String(x.image_url.url||'');const mt=u.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);if(!mt||mt[2].length>600000){bad=true;continue}list.push({mime:'image/'+mt[1],data:mt[2]})}}return{list,bad}};
/*===== BROWSING: baca isi tautan dari pesan user =====
  Bila pesan user terakhir berisi URL http/https, server fetch halaman itu
  (timeout 10 detik, isi teks maks ~30rb karakter) lalu sisipkan isinya ke
  prompt sebagai konteks "[Konten dari <URL>]: <teks>" supaya AI bisa
  menjelaskan isi link. Best-effort: kalau fetch gagal/timeout, chat tetap
  jalan tanpa konteks link (AI boleh bilang linknya tidak bisa dibuka).
  Keamanan: hanya http/https; tolak localhost & IP privat (SSRF) — dicek
  dari hostname literal DAN hasil DNS (tolak bila resolve ke IP privat). */
const LINK_MAX_CHARS=30000,LINK_FETCH_TIMEOUT_MS=10000,LINK_MAX_BYTES=300000;
function isPrivateIP(host){
  const h=String(host||'').toLowerCase().replace(/^\[|\]$/g,'');
  const v4=h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if(v4){const o=v4.slice(1).map(Number);if(o.some(n=>n>255))return true;
    if(o[0]===10)return true;if(o[0]===172&&o[1]>=16&&o[1]<=31)return true;
    if(o[0]===192&&o[1]===168)return true;if(o[0]===127)return true;
    if(o[0]===169&&o[1]===254)return true;if(o[0]===0)return true;
    if(o[0]===100&&o[1]>=64&&o[1]<=127)return true;if(o[0]>=224)return true;return false}
  if(h==='::1'||h.startsWith('fe8')||h.startsWith('fe9')||h.startsWith('fea')||h.startsWith('feb')||h.startsWith('fc')||h.startsWith('fd'))return true;
  return false;
}
async function linkHostIsPublic(host){
  const h=String(host||'').toLowerCase();
  if(!h||h==='localhost'||h.endsWith('.localhost'))return false;
  if(isPrivateIP(h))return false;
  try{
    const addrs=await Promise.race([require('dns').promises.lookup(h,{all:true}),new Promise((_,rej)=>setTimeout(()=>rej(new Error('dns timeout')),5000))]);
    if(!addrs||!addrs.length)return false;
    return !addrs.some(a=>isPrivateIP(String(a.address||'')));
  }catch(e){return false}
}
function htmlToText(html){
  let s=String(html||'');
  s=s.replace(/<(script|style|noscript|template|svg|head)[\s\S]*?<\/\1>/gi,' ');
  s=s.replace(/<!--[\s\S]*?-->/g,' ');
  s=s.replace(/<[^>]+>/g,' ');
  const ent={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&apos;':"'",'&nbsp;':' '};
  s=s.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g,(m,e)=>{
    if(ent['&'+e+';']!==undefined)return ent['&'+e+';'];
    if(e[0]==='#'){const code=e[1]==='x'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);
      if(code&&code<0x110000){try{return String.fromCodePoint(code)}catch(_){}}}
    return ' ';
  });
  return s.replace(/[ \t\r\f\v]+/g,' ').replace(/\n\s*\n+/g,'\n').replace(/^\s+|\s+$/g,'').slice(0,LINK_MAX_CHARS);
}
/* SSRF lewat redirect (K6, audit 3 Des 2026): fetch 'follow' bawaan mengikuti
   redirect tanpa memvalidasi host tujuan, jadi URL publik yang redirect ke IP
   privat/loopback/link-local (mis. 169.254.169.254) akan lolos dan isinya
   dikembalikan. fetchPublicFollow mengikuti redirect secara manual (maks 5
   hop) dan memvalidasi ulang linkHostIsPublic di SETIAP hop — redirect ke
   host non-publik ditolak {error:'blocked'} SEBELUM di-fetch. Redirect
   normal ke host publik (http->https, shortener) tetap jalan. */
const LINK_MAX_REDIRECTS=5;
async function fetchPublicFollow(url,opts){
  opts=opts||{};
  let cur=String(url);
  for(let hop=0;hop<=LINK_MAX_REDIRECTS;hop++){
    let u;try{u=new URL(cur)}catch(e){return{error:'badurl'}}
    if(u.protocol!=='http:'&&u.protocol!=='https:')return{error:'badurl'};
    if(!(await linkHostIsPublic(u.hostname)))return{error:'blocked'};
    let r;
    try{r=await fetch(u.toString(),{signal:AbortSignal.timeout(opts.timeoutMs||LINK_FETCH_TIMEOUT_MS),headers:opts.headers||{},redirect:'manual'})}
    catch(e){return{error:'fetch'}}
    if(r.status===301||r.status===302||r.status===303||r.status===307||r.status===308){
      if(r.body&&r.body.cancel){try{await r.body.cancel()}catch(e){}}
      if(hop>=LINK_MAX_REDIRECTS)return{error:'fetch'};
      const loc=r.headers.get('location');
      if(!loc)return{error:'fetch'};
      try{cur=new URL(loc,u.toString()).toString()}catch(e){return{error:'fetch'}}
      continue;
    }
    return{res:r,url:u.toString()};
  }
  return{error:'fetch'};
}
async function fetchLinkText(url){
  let u;try{u=new URL(url)}catch(e){return null}
  if(u.protocol!=='http:'&&u.protocol!=='https:')return null;
  const f=await fetchPublicFollow(u.toString(),{headers:{'User-Agent':'ArkaelAI/1.0 (link reader)','Accept':'text/html,application/xhtml+xml,text/plain,*/*;q=0.8'}});
  if(f.error)return null;
  const r=f.res;
  try{
    if(!r.ok)return null;
    const ct=String(r.headers.get('content-type')||'').toLowerCase();
    if(ct&&!/text\/|html|xml|json/.test(ct))return null;
    let buf=Buffer.alloc(0);
    const reader=r.body&&r.body.getReader?r.body.getReader():null;
    if(!reader){const t=await r.text();const tx=htmlToText(t);return tx&&tx.length>=20?{url:f.url,text:tx}:null}
    while(true){const{done,value}=await reader.read();if(done)break;
      buf=Buffer.concat([buf,Buffer.from(value)]);if(buf.length>=LINK_MAX_BYTES)break}
    const raw=buf.toString('utf8');let text;
    if(/json/.test(ct)){try{text=JSON.stringify(JSON.parse(raw)).slice(0,LINK_MAX_CHARS)}catch(e){text=htmlToText(raw)}}
    else text=htmlToText(raw);
    if(!text||text.length<20)return null;
    return{url:f.url,text};
  }catch(e){return null}
}
function firstUrlIn(text){
  const m=String(text||'').match(/https?:\/\/[^\s<>"')\]]+/i);
  if(!m)return null;
  return m[0].replace(/[.,;:!?]+$/,'');
}
/*===== AGEN MANHUA/KOMIK: baca panel komik dari tautan =====
  Baca SEMUA gambar episode — berapa pun jumlahnya, tiap Manhua beda-beda
  (ada yang 40, 166, bahkan ratusan panel) — lalu kirim ke model vision
  lewat jalur gambar yang sudah ada. TIDAK ADA batas akhir jumlah panel
  sebagai batas cerita: kolektor URL (2000) dan pengaman memori (48MB)
  hanyalah pengaman teknis, bukan batas cerita. Satu request model
  menampung maks 60 panel (COMIC_BATCH_IMG, ukuran yang terbukti jalan);
  episode lebih panjang dibaca per batch lalu digabung jadi SATU narasi
  utuh oleh manhuaNarrateAll — bukan narasi per-batch yang terpisah.
  Panel dikecilkan via ffmpeg (lebar maks 512px, JPEG q~68) supaya
  payload vision + respons ke klien tetap masuk akal. Lebar 512 dipilih
  karena panel asli ~690px: di 640px jumlah tile vision tetap 6 (tidak
  hemat token), di 512px jadi 2 tile (±425 token/gambar). Jujur: kalau
  situs memblokir fetch / butuh login / tidak ada panel yang bisa dibaca,
  kembalikan error supaya AI bilang terus terang, bukan mengarang cerita. */
const COMIC_IMG_MAX_BYTES=800*1024,COMIC_MAX_URLS=2000;
const COMIC_VIEW_MAX_W=512,COMIC_PANEL_MAX_BYTES=250*1024,COMIC_TOTAL_MAX_BYTES=48*1024*1024;
const COMIC_DL_CONCURRENCY=10,COMIC_FFMPEG_CONCURRENCY=4;
/* Multi-batch: COMIC_BATCH_IMG = panel per request model (60, terbukti jalan).
   COMIC_CLIENT_PANELS = panel yang dikirim balik ke klien untuk ditampilkan
   (batas TAMPILAN saja supaya respons tidak puluhan MB; narasi tetap dari
   semua panel yang terbaca). COMIC_BATCH_CONCURRENCY = batch narasi paralel
   (supaya episode panjang tidak menunggu batch satu per satu). */
const COMIC_BATCH_IMG=60,COMIC_CLIENT_PANELS=60,COMIC_BATCH_CONCURRENCY=3;
/* Perkiraan token vision per gambar 512px (gaya OpenAI high-detail: 85 +
   170×tile 512px; 512×~922 ≈ 2 tile ≈ 425 token). Dipakai HANYA bila
   provider tidak mengembalikan usage (fallback estTokens) supaya kuota
   tidak undercharge saat kirim puluhan gambar. */
const VISION_TOKENS_PER_IMG=450;
/* Narasi episode penuh butuh jawaban panjang — tanpa max_tokens eksplisit,
   panjang jawaban ikut default provider (bisa kepotong di tengah cerita).
   Manhua memakai 8000 token output + timeout 240 dtk; mode lain tidak
   berubah (maxTok/timeout tidak diisi). MANHUA_SEGMENT_MAX_TOKENS = maks
   output tiap segmen narasi di multi-batch (satu batch = 60 panel). */
const MANHUA_MAX_TOKENS=8000,MANHUA_TIMEOUT_MS=240000,MANHUA_SEGMENT_MAX_TOKENS=3000;
/* Batas panel Manhua untuk pengguna GRATIS (jalur free gate): hanya 20 panel
   pertama per episode (~9rb token gambar: 20×450). Episode penuh (semua panel)
   hanya untuk pengguna Pro/dev. Batas ditegakkan DI AWAL di fetchComicImages —
   panel di luar batas tidak pernah diunduh/dinarasikan, jadi tidak ada token
   yang terbuang untuk panel yang tidak dibaca. */
const MANHUA_FREE_MAX_PANELS=20;
function comicImgUrls(html,base){
  const urls=[],seen=new Set();
  const tagRe=/<img\b[^>]*>/gi;let tm;
  while((tm=tagRe.exec(html))&&urls.length<COMIC_MAX_URLS){
    const tag=tm[0];
    let src=(tag.match(/data-src\s*=\s*["']([^"']+)["']/i)||[])[1]
          ||(tag.match(/data-url\s*=\s*["']([^"']+)["']/i)||[])[1]
          ||(tag.match(/(?:^|\s)src\s*=\s*["']([^"']+)["']/i)||[])[1];
    if(!src)continue;
    src=String(src).trim();
    if(!src||src.startsWith('data:'))continue;
    let abs;try{abs=new URL(src,base).toString()}catch(e){continue}
    if(!/^https?:\/\//i.test(abs))continue;
    const low=abs.toLowerCase();
    if(/(logo|avatar|icon|banner|promo|sprite|favicon|placeholder|loading|[\/\-_.]ads?[\/\-_.]|adserver|doubleclick|adsense|[\/\-_.](cover|opening)[\/\-_.])/.test(low))continue;
    if(seen.has(abs))continue;seen.add(abs);
    urls.push(abs);
  }
  return urls;
}
/* Webtoon (m/webtoons.com, /viewer): panel episode ada di #_imageList sebagai
   <img class="_images" data-url="...webtoon-phinf.pstatic.net...">. src-nya
   hanya placeholder transparan, dan thumbnail episode lain (class
   _thumbnailImages) harus diabaikan — jadi ambil HANYA class _images.
   Gambar peringatan konten (…/warning.png) dilewati, bukan panel cerita.
   CDN panel WAJIB header Referer webtoons.com, kalau tidak 403. */
function webtoonImgUrls(html,base){
  const urls=[],seen=new Set();
  const tagRe=/<img\b[^>]*>/gi;let tm;
  while((tm=tagRe.exec(html))&&urls.length<COMIC_MAX_URLS){
    const tag=tm[0];
    const cls=(tag.match(/class\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
    if(!/(^|\s)_images(\s|$)/.test(cls))continue;
    const m=tag.match(/data-url\s*=\s*["']([^"']+)["']/i);
    if(!m)continue;
    let abs;try{abs=new URL(m[1].trim(),base).toString()}catch(e){continue}
    if(!/^https?:\/\//i.test(abs))continue;
    if(/warning/i.test(abs.toLowerCase()))continue;
    if(seen.has(abs))continue;seen.add(abs);
    urls.push(abs);
  }
  return urls;
}
function isWebtoonViewer(u){
  const h=String(u.hostname||'').toLowerCase();
  return (h==='webtoons.com'||h.endsWith('.webtoons.com'))&&/\/viewer/i.test(u.pathname||'');
}
/* Link chapter berikutnya dari HTML halaman chapter (sumber UTAMA tombol
   Lanjut — lebih akurat daripada menebak URL dari aritmatika): komiku pakai
   <a class="buttnext"> / class="next" / aria-label="Next"; pola umum
   rel="next" atau class next-chapter / next-episode. Href relatif
   di-resolve ke absolut; link ke halaman sendiri diabaikan. */
function comicNextUrl(html,base){
  const tagRe=/<a\b[^>]*>/gi;let tm;
  while((tm=tagRe.exec(html))){
    const tag=tm[0];
    const href=(tag.match(/href\s*=\s*["']([^"']+)["']/i)||[])[1];
    if(!href)continue;
    const cls=(tag.match(/class\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
    const aria=(tag.match(/aria-label\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
    const rel=(tag.match(/rel\s*=\s*["']([^"']*)["']/i)||[])[1]||'';
    const hit=/\b(buttnext|next|next-chapter|next-episode|nextchapter|nextepisode)\b/i.test(cls)
      ||/^next$/i.test(aria.trim())
      ||/\bnext\b/i.test(rel);
    if(!hit)continue;
    let abs;try{abs=new URL(href.trim(),base).toString()}catch(e){continue}
    if(!/^https?:\/\//i.test(abs))continue;
    if(abs===base)continue;
    return abs;
  }
  return null;
}
/* Label tombol Lanjut dari URL episode berikutnya ("Chapter 2",
   "Chapter 1.2", "Episode 5") — dipakai untuk link yang diekstrak dari
   HTML halaman. Return null bila tidak bisa diparse. */
function nextLabelFromUrl(pageUrl){
  let u;try{u=new URL(pageUrl)}catch(e){return null}
  const ep=u.searchParams.get('episode_no');
  if(ep!==null&&/^\d+$/.test(ep))return'Episode '+ep;
  const re=/chapter[-/](\d+)(?:[-.](\d+))?/gi;let last=null,mm;
  while((mm=re.exec(pageUrl))!==null){last=mm}
  if(!last)return null;
  if(last[2]!==undefined)return'Chapter '+last[1]+'.'+parseInt(last[2],10);
  return'Chapter '+parseInt(last[1],10);
}
/* URL episode/chapter berikutnya dari URL komik saat ini (tombol Lanjut —
   FALLBACK bila HTML halaman tidak punya link next). Webtoon:
   ?episode_no=N → N+1. Komiku/umum: segmen chapter-N atau chapter-N-M
   terakhir di URL; SELURUH segmen diganti (termasuk sub-nomor):
   chapter-0-1 → chapter-1, chapter-1-1 → chapter-1-2, chapter-1 →
   chapter-2. Pola tidak dikenali → null (jangan mengarang URL). */
function nextEpisodeUrl(pageUrl){
  let u;try{u=new URL(pageUrl)}catch(e){return null}
  const ep=u.searchParams.get('episode_no');
  if(ep!==null&&/^\d+$/.test(ep)){
    const n=parseInt(ep,10)+1;
    u.searchParams.set('episode_no',String(n));
    return{url:u.toString(),label:'Episode '+n};
  }
  const re=/chapter[-/](\d+)(?:[-.](\d+))?/gi;let last=null,mm;
  while((mm=re.exec(pageUrl))!==null){last=mm}
  if(!last)return null;
  const sep=last[0].indexOf('/')>=0?'/':'-';
  let nextSeg,nextLabel;
  if(last[2]!==undefined){
    const a=parseInt(last[1],10),b=parseInt(last[2],10);
    if(a===0&&b===1){nextSeg='chapter'+sep+'1';nextLabel='Chapter 1'}
    else{nextSeg='chapter'+sep+a+'-'+(b+1);nextLabel='Chapter '+a+'.'+(b+1)}
  }else{
    const n=parseInt(last[1],10)+1;
    nextSeg='chapter'+sep+n;nextLabel='Chapter '+n;
  }
  const url=pageUrl.slice(0,last.index)+pageUrl.slice(last.index).replace(/chapter[-/]\d+(?:[-.]\d+)?/i,nextSeg);
  return{url,label:nextLabel};
}
/* Kecilkan satu panel via ffmpeg (file temp, bukan pipe stdin — ffmpeg
   butuh seek saat probe input sehingga pipe:0 menggantung). Lebar maks
   maxW px (tidak pernah upscale), JPEG q~68 (qscale 7). Kembalikan
   {mime:'image/jpeg',data:Buffer} atau null bila ffmpeg gagal/tidak ada. */
let ffmpegWarned=false;
function comicDownscale(buf,maxW,q){
  return new Promise((resolve)=>{
    const tag=crypto.randomBytes(6).toString('hex');
    const inp=path.join(os.tmpdir(),'mh-in-'+tag),out=path.join(os.tmpdir(),'mh-out-'+tag+'.jpg');
    try{fs.writeFileSync(inp,buf)}catch(e){return resolve(null)}
    execFile('ffmpeg',['-v','error','-i',inp,'-vf',"scale='min("+maxW+",iw)':-2",'-q:v',String(q),'-f','image2pipe','-vcodec','mjpeg',out],{timeout:15000},(err)=>{
      let data=null;
      try{data=fs.readFileSync(out)}catch(e){}
      try{fs.unlinkSync(inp)}catch(e){}
      try{fs.unlinkSync(out)}catch(e){}
      if(err||!data||!data.length){
        if(err&&!ffmpegWarned){ffmpegWarned=true;console.log('[manhua] ffmpeg gagal/tidak ada ('+String(err.message||err).slice(0,80)+'), panel dikirim apa adanya bila cukup kecil')}
        return resolve(null);
      }
      resolve({mime:'image/jpeg',data});
    });
  });
}
async function fetchComicImages(pageUrl,maxPanels){
  let u;try{u=new URL(pageUrl)}catch(e){return{error:'badurl'}}
  if(u.protocol!=='http:'&&u.protocol!=='https:')return{error:'badurl'};
  let html;
  let finalUrl=u.toString();
  const f=await fetchPublicFollow(u.toString(),{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36','Accept':'text/html,application/xhtml+xml,text/plain,*/*;q=0.8'}});
  if(f.error==='blocked')return{error:'blocked'};
  if(f.error)return{error:'fetch'};
  const r=f.res;
  try{
    if(r.status===401||r.status===403||r.status===429)return{error:'blocked'};
    if(!r.ok)return{error:'fetch'};
    finalUrl=f.url;
    if(/login|signin|sign-in/i.test(finalUrl))return{error:'nologin'};
    const ct=String(r.headers.get('content-type')||'').toLowerCase();
    if(ct&&!/text\/|html/.test(ct))return{error:'fetch'};
    let buf=Buffer.alloc(0);
    const reader=r.body&&r.body.getReader?r.body.getReader():null;
    if(!reader){html=await r.text()}
    else{while(true){const{done,value}=await reader.read();if(done)break;
      buf=Buffer.concat([buf,Buffer.from(value)]);if(buf.length>=LINK_MAX_BYTES)break}
      html=buf.toString('utf8')}
  }catch(e){return{error:'fetch'}}
  const title=(html.match(/<title[^>]*>([^<]*)<\/title>/i)||[])[1]||'';
  // Teks halaman (sinopsis + info episode) supaya AI tidak hanya membaca
  // panel gambar, tapi juga teks di web: judul, sinopsis, info episode.
  let pageText='';
  const md=(html.match(/<meta[^>]+(?:property=[\"']og:description[\"']|name=[\"']description[\"'])[^>]+content=[\"']([^\"']+)[\"']/i)||html.match(/<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property=[\"']og:description[\"']|name=[\"']description[\"'])/i)||[])[1]||'';
  if(md)pageText=md.trim().slice(0,800);
  const bodyTxt=htmlToText(html).replace(/\n+/g,' ').replace(/ {2,}/g,' ').trim();
  if(bodyTxt){const ex=bodyTxt.slice(0,1500);pageText=pageText?(pageText+'\n'+ex):ex}
  pageText=pageText.trim().slice(0,2000);
  const allImgs=isWebtoonViewer(u)?webtoonImgUrls(html,finalUrl):comicImgUrls(html,u.toString());
  if(!allImgs.length){
    if(/password/i.test(html)&&/login|sign[\s-]?in|masuk/i.test(html.slice(0,20000)))return{error:'nologin'};
    return{error:'noimages'};
  }
  /* Batas panel (gratis: MANHUA_FREE_MAX_PANELS): hanya URL pertama yang
     diunduh — panel di luar batas TIDAK PERNAH diunduh/dinarasikan, jadi
     tidak ada token yang terbuang. `total` tetap dihitung dari SEMUA URL di
     halaman supaya prompt jujur ("20 gambar pertama dari total 165").
     Catatan: strip pemisah kosong (<3KB) di luar batas tidak terhitung di
     `total` gratis (hanya bisa diketahui dengan mengunduhnya) — total
     gratis bisa lebih besar 0–2 dari total Pro; tidak memengaruhi tagihan
     (tagihan dari panel yang benar-benar dikirim) maupun kejujuran pesan.
     maxPanels 0/tidak diisi = tanpa batas (Pro/dev). */
  const maxP=(+maxPanels||0)>0?Math.floor(+maxPanels):0;
  const fetchList=maxP>0?allImgs.slice(0,maxP):allImgs;
  /* Unduh panel (semua bila Pro/dev, hanya fetchList bila gratis) secara
     paralel, lalu kecilkan tiap panel via ffmpeg (512px, q68; ulang 384px
     bila masih >250KB). Urutan panel dipertahankan. Bila ffmpeg tidak ada,
     panel dipakai apa adanya selama ≤300KB. Total dijaga ≤48MB — PENGAMAN
     MEMORI saja (~960 panel ukuran tipikal), bukan batas cerita; panel yang
     melebihi batas tidak ikut, tapi judul/total tetap dilaporkan apa adanya
     supaya prompt jujur (count<total → "N gambar pertama dari total M"). */
  const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const raw=new Array(fetchList.length).fill(null);
  let next=0,collected=0,skippedTiny=0; // skippedTiny = strip kosong/pemisah (<3KB) — bukan panel cerita, tidak dihitung di total
  await Promise.all(Array.from({length:Math.min(COMIC_DL_CONCURRENCY,fetchList.length)},async()=>{
    for(;;){
      const i=next++;if(i>=fetchList.length)break;
      /* Unduh 1 panel, retry 1x bila fetch gagal (jaringan/CDN flaky) supaya
         episode panjang tidak kehilangan panel karena satu kegagalan sesaat.
         Validasi isi (bukan gambar / ukuran tidak valid) TIDAK di-retry. */
      for(let attempt=0;attempt<2;attempt++){
        try{
          const fi=await fetchPublicFollow(fetchList[i],{timeoutMs:8000,headers:{'User-Agent':UA,'Accept':'image/*','Referer':finalUrl}});
          if(fi.error||!fi.res||!fi.res.ok)continue; // gagal fetch — coba lagi
          const r=fi.res;
          const ct=String(r.headers.get('content-type')||'').toLowerCase();
          const mt=ct.match(/image\/(jpeg|png|webp)/);if(!mt)break; // bukan gambar — jangan retry
          const ab=await r.arrayBuffer();
          if(!ab||!ab.byteLength||ab.byteLength>COMIC_IMG_MAX_BYTES)break; // ukuran tidak valid — jangan retry
          if(ab.byteLength<3072){skippedTiny++;break} // strip kosong/pemisah (<3KB) — bukan panel cerita, jangan hitung di total
          raw[i]={mime:'image/'+mt[1],data:Buffer.from(ab)};collected++;
          break; // berhasil
        }catch(e){continue} // exception — coba lagi
      }
    }
  }));
  const downloaded=raw.filter(Boolean); // semua panel yang berhasil diunduh, tanpa batas jumlah
  const scaled=new Array(downloaded.length).fill(null);
  let di=0;
  await Promise.all(Array.from({length:Math.min(COMIC_FFMPEG_CONCURRENCY,downloaded.length)},async()=>{
    for(;;){
      const i=di++;if(i>=downloaded.length)break;
      const orig=downloaded[i];
      let best=await comicDownscale(orig.data,COMIC_VIEW_MAX_W,7);
      if(best&&best.data.length>COMIC_PANEL_MAX_BYTES){
        const smaller=await comicDownscale(orig.data,384,9);
        if(smaller&&smaller.data.length<best.data.length)best=smaller;
      }
      if(!best){if(orig.data.length<=300*1024)best={mime:orig.mime,data:orig.data};else continue}
      scaled[i]=best;
    }
  }));
  const images=[];
  let totalBytes=0;
  for(const im of scaled){
    if(!im)continue;
    if(images.length&&totalBytes+im.data.length>COMIC_TOTAL_MAX_BYTES)break;
    images.push({mime:im.mime,data:im.data.toString('base64')});
    totalBytes+=im.data.length;
  }
  if(!images.length)return{error:'noimages'};
  return{title:title.trim().slice(0,200),images,total:allImgs.length-skippedTiny,pageText,nextUrl:comicNextUrl(html,finalUrl)};
}
/* Deteksi bahasa pesan terakhir pengguna (id/en) untuk aturan bahasa jawaban.
   Hitung kata penanda Indonesia vs Inggris; seri/kosong = Indonesia (default). */
const ID_WORDS=new Set('yang dan adalah saya kamu tolong bagaimana apa ini itu dengan untuk dari tidak bisa mau buatkan jelaskan ceritakan tuliskan berikan kenapa kapan dimana siapa berapa apakah sudah belum lagi juga atau tapi kalau jika ketika karena agar supaya harus perlu ingin suka tahu lihat baca dengar buat bikin kirim cari beli bayar harga paket token kunci akun daftar masuk keluar cerita komik gambar suara kecepatan lambat sedang normal cepat batal geser coba saja hanya semua setiap ada pun kah lah di ke oleh pada saat bila jangan silakan mohon'.split(' '));
const EN_WORDS=new Set('the please how what when where who why write explain tell give show make create function code add numbers story husband wife funny hello hi thank thanks yes no is are was were be been have has had do does did can could will would should this that it its in on at to of for with from by and or but if then than so very really just only one two first new sentence python adds two'.split(' '));
function detectUserLang(text){
  const clean=String(text||'').replace(/https?:\/\/\S+|www\.\S+/gi,' ');
  const words=clean.toLowerCase().match(/[a-z]+/g)||[];
  let id=0,en=0;
  for(const w of words){if(ID_WORDS.has(w))id++;else if(EN_WORDS.has(w))en++;}
  return en>id?'en':'id';
}
function manhuaPrompt(ctx){
  const base='[AGEN MANHUA/KOMIK ARKAEL AI]\nKamu adalah Agen Manhua/Komik Arkael AI. Tugasmu: menceritakan kisah komik/manhua sebagai CERITA YANG MENGALIR dan jelas, seperti pendongeng — bukan uraian per panel. DILARANG menulis label "Panel 1", "Panel 2", "Panel 3" atau sejenisnya, dan DILARANG membahas gambar satu per satu ("di panel pertama...", "panel berikutnya menunjukkan..."). Gambar panel dan teks halaman hanya bahan cerita; yang kamu tulis adalah alur ceritanya saja. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia), dengan gaya bercerita yang mengalir dan enak dibaca.';
  if(!ctx)return base+'\nMinta pengguna mengirim tautan (link) halaman komik/manhua yang bisa dibuka tanpa login, lalu ceritakan kisahnya sebagai cerita yang mengalir.';
  if(!ctx.ok){
    if(ctx.error==='nolink')return base+'\nPengguna belum mengirim tautan komik. Minta mereka mengirim tautan (link) halaman komik/manhua yang bisa dibuka tanpa login — contohnya tautan chapter dari situs baca komik. Setelah ada tautannya, kamu akan menceritakan kisahnya sebagai cerita yang mengalir.';
    return base+'\nTautan yang dikirim TIDAK BISA DIBUKA ('+(ctx.error==='blocked'?'situsnya memblokir akses otomatis':ctx.error==='nologin'?'halaman itu butuh login':ctx.error==='noimages'?'tidak ada panel komik yang bisa dibaca di halaman itu':'halaman tidak ditemukan atau tidak bisa dijangkau — kemungkinan tautannya salah (misalnya ada angka/nomor yang salah ketik)')+'). Katakan dengan jujur bahwa tautan itu tidak bisa dibuka, JANGAN mengarang isi ceritanya, dan minta pengguna memeriksa kembali tautannya lalu mengirim tautan lain yang bisa dibuka tanpa login.';
  }
  const allRead=ctx.total<=ctx.count;
  /* Gratis-terbatas (ctx.freeLimited): hanya 20 panel pertama yang dibaca —
     narasi HANYA awal episode, JANGAN suruh ceritakan seluruh episode sampai
     akhir (model akan mengarang kelanjutannya). Akhiri dengan saran Pro
     supaya pengguna tahu episode penuh hanya untuk Pro. */
  const freeLimited=!allRead&&!!ctx.freeLimited;
  const storyInstr=freeLimited
    ?'Ceritakan kisah dari '+ctx.count+' gambar pertama ini (AWAL episode) secara berurutan dan mengalir — apa yang terjadi di awal episode, siapa karakternya, dan dialog pentingnya — tanpa pernah menyebut-nyebut panel. Ini HANYA AWAL episode, bukan seluruh episode: JANGAN mengarang kelanjutan yang tidak kamu lihat dan JANGAN berpura-pura ceritanya sudah selesai. Pakai teks halaman di atas untuk melengkapi konteks (nama tokoh, latar, sinopsis) bila gambarnya kurang jelas. Jangan mengarang isi yang tidak kamu lihat — kalau ada bagian yang tidak jelas, katakan terus terang. Akhiri dengan satu kalimat singkat: episode penuh (semua '+ctx.total+' gambar) hanya bisa dibaca pengguna PRO — beli paket token Pro lewat bot Telegram atau web Arkael AI (arkaelai.us.ci) untuk membaca episode ini sampai selesai.'
    :'Ceritakan kisah SELURUH episode ini secara berurutan dan mengalir DARI AWAL SAMPAI AKHIR — jangan berhenti di pembuka saja: apa yang terjadi dari awal sampai akhir episode, siapa karakternya, dan dialog pentingnya — tanpa pernah menyebut-nyebut panel. Ceritanya harus LENGKAP dan selesai sampai akhir episode, bukan terpotong di tengah. Pakai teks halaman di atas untuk melengkapi konteks (nama tokoh, latar, sinopsis) bila gambarnya kurang jelas. Jangan mengarang isi yang tidak kamu lihat — kalau ada bagian yang tidak jelas, katakan terus terang. '+(ctx.hasNext?'Akhiri dengan satu kalimat singkat yang menanyakan apakah pengguna mau lanjut ke EPISODE BERIKUTNYA (episode selanjutnya — contoh: "Mau lanjut ke Episode 2?"). JANGAN minta pengguna mengirim tautan/link — tombol Lanjut sudah tersedia di bawah narasi.':'Akhiri dengan tawaran singkat: pengguna bisa mengetuk tombol Lanjut bila tersedia, atau mengirim tautan chapter berikutnya.');
  return base+'\nDi bawah ini ada '+(allRead?('SEMUA '+ctx.count+' gambar dari '):(ctx.count+' gambar pertama dari '))+(ctx.title?('halaman "'+ctx.title+'"'):('komik yang dikirim'))+(!allRead?(' (total '+ctx.total+' gambar di halaman itu, tapi kamu hanya bisa membaca '+ctx.count+' gambar pertama)'):'')+(ctx.pageText?('\n\nTeks di halaman web itu (judul, sinopsis, info episode — baca juga ini, bukan cuma gambarnya):\n'+ctx.pageText):'')+'. '+storyInstr;
}
/* Multi-batch: episode panjang (di atas COMIC_BATCH_IMG panel) dibaca per
   batch, tiap batch dinarasikan jadi satu segmen cerita, lalu semua segmen
   digabung jadi SATU narasi utuh (manhuaStitchPrompt). Segmen TIDAK BOLEH
   diberi pembuka/penutup sendiri ("Bagian ini menceritakan..." /
   "Di bagian ini...") dan TIDAK BOLEH mengakhiri episode — segmen hanyalah
   potongan cerita yang mengalir, supaya hasil gabungannya terbaca sebagai
   satu cerita utuh, bukan kumpulan ringkasan per-batch. */
function manhuaSegmentPrompt(ctx,partIdx,partCount,lang){
  const en=lang==='en';
  const base=en?'[MANHUA/COMIC AGENT — STORY SEGMENT]\nYou are the Arkael AI Manhua/Comic Agent. Your task: narrate this PART of a comic/manhua episode as a FLOWING story, like a storyteller — not a panel-by-panel description. NEVER write labels like "Panel 1", "Panel 2" or similar, and NEVER discuss the images one by one ("in the first panel...", "the next panel shows..."). The panels are only story material; what you write is the story flow itself. Answer in the user\'s language (English here), in a flowing, pleasant storytelling style.'
    :'[AGEN MANHUA/KOMIK — SEGMEN CERITA]\nKamu adalah Agen Manhua/Komik Arkael AI. Tugasmu: menceritakan BAGIAN ini dari sebuah episode komik/manhua sebagai CERITA YANG MENGALIR, seperti pendongeng — bukan uraian per panel. DILARANG menulis label "Panel 1", "Panel 2" atau sejenisnya, dan DILARANG membahas gambar satu per satu ("di panel pertama...", "panel berikutnya menunjukkan..."). Gambar panel hanya bahan cerita; yang kamu tulis adalah alur ceritanya saja. Jawab dalam bahasa yang dipakai pengguna (Bahasa Indonesia di sini), dengan gaya bercerita yang mengalir dan enak dibaca.';
  const range='Bagian '+(partIdx+1)+' dari '+partCount+' episode yang sama ('+ctx.count+' gambar di bagian ini'+(ctx.total>ctx.count?(', dari total '+ctx.total+' gambar episode itu'):'')+')';
  const rangeEn='Part '+(partIdx+1)+' of '+partCount+' of the same episode ('+ctx.count+' images in this part'+(ctx.total>ctx.count?(', out of '+ctx.total+' images in the whole episode'):'')+')';
  const rules=en
    ?'\n\n'+rangeEn+(ctx.title?(' from "'+ctx.title+'"'):'')+'. Narrate ONLY this part of the story, in order, flowing — what happens in this part, who the characters are, and the important dialogue — without ever mentioning panels. Do NOT open with an introduction ("This part tells...") and do NOT close with a conclusion or a question about the next episode — this is only the middle of the story, it must read as a plain continuation. Do not invent anything you did not see; if something is unclear, say so honestly.'
    :'\n\n'+range+(ctx.title?(' dari "'+ctx.title+'"'):'')+'. Ceritakan HANYA bagian ini dari cerita, secara berurutan dan mengalir — apa yang terjadi di bagian ini, siapa karakternya, dan dialog pentingnya — tanpa pernah menyebut-nyebut panel. JANGAN dibuka dengan pengantar ("Bagian ini menceritakan...") dan JANGAN ditutup dengan kesimpulan atau pertanyaan soal episode berikutnya — ini hanya bagian tengah cerita, harus terbaca sebagai kelanjutan biasa. Jangan mengarang isi yang tidak kamu lihat — kalau ada bagian yang tidak jelas, katakan terus terang.';
  const pageEn=(partIdx===0&&ctx.pageText)?('\n\nPage text for context (title, synopsis, episode info — use it to complete names, setting and synopsis when the images are unclear):\n'+ctx.pageText):'';
  const pageId=(partIdx===0&&ctx.pageText)?('\n\nTeks di halaman web itu untuk konteks (judul, sinopsis, info episode — pakai untuk melengkapi nama tokoh, latar, dan sinopsis bila gambarnya kurang jelas):\n'+ctx.pageText):'';
  return base+rules+(en?pageEn:pageId);
}
/* Gabung segmen-segmen narasi (satu episode yang sama) jadi SATU narasi utuh.
   Segmen sudah berupa cerita mengalir; tugas stitch hanya menyambungnya
   dengan rapi — hapus pengulangan, jaga kesinambungan alur dan nama tokoh,
   dan pastikan cerita selesai sampai akhir episode. Klaim jumlah jujur:
   bila semua panel episode terbaca → "SEMUA N gambar"; bila ada yang
   terlewat (batas memori / batch gagal) → sebut jujur berapa yang terbaca. */
function manhuaStitchPrompt(ctx,segmentsText,failedParts,lang){
  const en=lang==='en';
  const allRead=ctx.total<=ctx.count;
  const head=en?'[MANHUA/COMIC AGENT — COMBINE INTO ONE STORY]\nYou are the Arkael AI Manhua/Comic Agent. Below are story segments from ONE AND THE SAME comic/manhua episode, already narrated part by part in order. Combine them into ONE SINGLE flowing narration covering the WHOLE episode from START TO FINISH — like a storyteller, not a panel-by-panel description. NEVER write labels like "Panel 1", "Panel 2" or similar, and NEVER discuss the images one by one. Remove repetitions between segments, keep the plot and character names consistent, and make sure the story is COMPLETE and finishes at the end of the episode, not cut off in the middle. Answer in the user\'s language (English here), in a flowing, pleasant storytelling style.'
    :'[AGEN MANHUA/KOMIK — GABUNG JADI SATU CERITA]\nKamu adalah Agen Manhua/Komik Arkael AI. Di bawah ini ada segmen-segmen cerita dari SATU episode komik/manhua yang sama, sudah diceritakan per bagian secara berurutan. Gabungkan semuanya menjadi SATU narasi utuh yang mengalir dan mencakup SELURUH episode DARI AWAL SAMPAI AKHIR — seperti pendongeng, bukan uraian per panel. DILARANG menulis label "Panel 1", "Panel 2" atau sejenisnya, dan DILARANG membahas gambar satu per satu. Hapus pengulangan antar segmen, jaga kesinambungan alur dan nama tokoh, dan pastikan ceritanya LENGKAP dan selesai sampai akhir episode, bukan terpotong di tengah. Jawab dalam bahasa yang dipakai pengguna (Bahasa Indonesia di sini), dengan gaya bercerita yang mengalir dan enak dibaca.';
  const claim=en
    ?'\n\nThe segments below come from '+(allRead?('ALL '+ctx.count+' images of '):(ctx.count+' images (the first '+ctx.count+' of '+ctx.total+' images) of '))+(ctx.title?('the episode "'+ctx.title+'"'):'this episode')+'.'
    :'\n\nSegmen di bawah ini berasal dari '+(allRead?('SEMUA '+ctx.count+' gambar '):(ctx.count+' gambar (gambar pertama dari total '+ctx.total+' gambar) '))+(ctx.title?('episode "'+ctx.title+'"'):'episode ini')+'.';
  const fail=en
    ?(failedParts.length?('\n\nHonest note: part(s) '+failedParts.join(', ')+' could not be read, so there is a gap in the story there. In the narration, say honestly and briefly that that part was skipped — do not invent what happened there, just bridge from the previous part to the next.'):'')
    :(failedParts.length?('\n\nCatatan jujur: bagian '+failedParts.join(', ')+' tidak berhasil dibaca, jadi ada celah di cerita pada bagian itu. Di narasi, katakan dengan jujur dan singkat bahwa bagian itu terlewat — jangan mengarang apa yang terjadi di sana, cukup sambungkan dari bagian sebelumnya ke bagian berikutnya.'):'');
  const tail=en
    ?(ctx.hasNext?'\n\nEnd with one short sentence asking whether the user wants to continue to the NEXT EPISODE (for example: "Want to continue to Episode 2?"). Do NOT ask the user to send a link — the Continue button is already available below the narration.':'\n\nEnd with a short offer: the user can tap the Continue button if available, or send the link to the next chapter.')
    :(ctx.hasNext?'\n\nAkhiri dengan satu kalimat singkat yang menanyakan apakah pengguna mau lanjut ke EPISODE BERIKUTNYA (contoh: "Mau lanjut ke Episode 2?"). JANGAN minta pengguna mengirim tautan/link — tombol Lanjut sudah tersedia di bawah narasi.':'\n\nAkhiri dengan tawaran singkat: pengguna bisa mengetuk tombol Lanjut bila tersedia, atau mengirim tautan chapter berikutnya.');
  return head+claim+fail+tail+'\n\n--- SEGMEN CERITA (berurutan) ---\n'+segmentsText;
}
/* Panggilan model untuk Manhua multi-batch (segmen + gabung): jalur SAMA seperti
   /v1 — gratis = rantai gratis (aiRouterFree), Pro/dev = AtmoRouter dulu lalu
   rantai lama (aiRouter). route = {free:boolean, atmoId:string|null}.
   Kembalikan {text, usage, via, model}. */
const manhuaCallText=async(callPrompt,callImgs,callMsgs,maxTok,timeoutMs,route)=>{
  if(route.free){
    const r=await aiRouterFree(callPrompt,false,callImgs,callMsgs,maxTok,timeoutMs);
    return{text:r.text,usage:r.usage,via:r.via,model:r.model};
  }
  if(route.atmoId){
    try{
      const o=await aiOAFull(ATMO_BASE(),atmoKey(),route.atmoId,callPrompt,callMsgs,maxTok,timeoutMs);
      return{text:o.text,usage:o.usage,via:'atmo',model:route.atmoId};
    }catch(e){console.log('[manhua] atmo gagal, fallback rantai lama: '+String(e.message).slice(0,100))}
  }
  const r=await aiRouter(callPrompt,false,callImgs,callMsgs,maxTok,timeoutMs);
  return{text:r.text,usage:r.usage,via:r.via,model:r.model};
};
/* Streaming untuk stitch akhir (satu-satunya panggilan multi-batch yang
   di-stream ke klien). Fallback Atmo→rantai lama hanya bila belum ada chunk
   terkirim (kalau sudah ada chunk, lempar supaya jawaban tidak dobel). */
const manhuaCallStream=async(callPrompt,callImgs,callMsgs,onDelta,maxTok,timeoutMs,route)=>{
  let sent=false;
  const wrap=(d,v,m)=>{sent=true;onDelta(d,v,m)};
  if(route.free){
    const r=await aiRouterFreeStream(callPrompt,callImgs,callMsgs,wrap,maxTok,timeoutMs);
    return{text:r.text,usage:r.usage,via:r.via,model:r.model};
  }
  if(route.atmoId){
    try{
      const o=await aiOAStream(ATMO_BASE(),atmoKey(),route.atmoId,callPrompt,callMsgs,d=>wrap(d,'atmo',route.atmoId),maxTok,timeoutMs);
      return{text:o.text,usage:o.usage,via:'atmo',model:route.atmoId};
    }catch(e){if(sent)throw e;console.log('[manhua] atmo stream gagal, fallback rantai lama: '+String(e.message).slice(0,100))}
  }
  const r=await aiRouterStream(callPrompt,callImgs,callMsgs,wrap,maxTok,timeoutMs);
  return{text:r.text,usage:r.usage,via:r.via,model:r.model};
};
/* Perkiraan usage bila provider tidak mengembalikan usage (fallback):
   prompt chars/4 + 450 token per gambar (VISION_TOKENS_PER_IMG) untuk input,
   completion chars/4 untuk output. Dipakai supaya kuota tidak undercharge
   saat multi-batch mengirim puluhan/ratusan gambar. */
const manhuaEstUsage=(callPrompt,callImgs,callText)=>{
  const pt=Math.max(1,Math.ceil(String(callPrompt||'').length/4))+((callImgs||[]).length*VISION_TOKENS_PER_IMG);
  const ct=Math.max(1,Math.ceil(String(callText||'').length/4));
  return{prompt_tokens:pt,completion_tokens:ct,total_tokens:pt+ct};
};
/* Orkestrator multi-batch Manhua: baca SEMUA panel episode (berapa pun
   jumlahnya) lalu gabungkan jadi SATU narasi utuh.
   - panels.length <= COMIC_BATCH_IMG → return null (pemanggil pakai jalur
     request-tunggal yang sudah ada; tidak ada biaya tambahan).
   - Lebih dari itu: potong jadi batch 60 panel, narasikan tiap batch secara
     paralel (maks COMIC_BATCH_CONCURRENCY), lalu gabungkan semua segmen
     lewat satu panggilan stitch. Stitch di-stream ke klien bila opts.stream.
   - Batch yang gagal (setelah 1x retry) tidak menggagalkan semuanya: segmen
     itu dicatat di failedParts dan stitch diminta menjembatani celahnya
     dengan jujur.
   - Kembalikan {text, usage, via, model, extraUsage, batches, failedParts}.
     usage = usage panggilan stitch (dipakai sebagai usage utama jawaban);
     extraUsage = total usage semua batch (ditambahkan ke tagihan supaya
     kuota tidak undercharge). Bila provider tidak memberi usage, keduanya
     diisi perkiraan manhuaEstUsage.
   - route = {free, atmoId}; lang = 'id'|'en' (aturan bahasa jawaban);
     opts = {stream:boolean, onDelta:function} (onDelta untuk stitch).
   - userText = pesan asli pengguna tanpa link (mis. permintaan gaya cerita)
     — disisipkan ke stitch supaya permintaan khusus tetap dipenuhi. */
async function manhuaNarrateAll(panels,ctx,userText,lang,route,opts){
  const list=Array.isArray(panels)?panels:[];
  if(list.length<=COMIC_BATCH_IMG)return null;
  const batches=[];
  for(let i=0;i<list.length;i+=COMIC_BATCH_IMG)batches.push(list.slice(i,i+COMIC_BATCH_IMG));
  const segments=new Array(batches.length).fill(null);
  const failedParts=[];
  const extraUsage={prompt_tokens:0,completion_tokens:0,total_tokens:0};
  const addUsage=(u,callPrompt,callImgs,callText)=>{
    const x=u||manhuaEstUsage(callPrompt,callImgs,callText);
    extraUsage.prompt_tokens+=x.prompt_tokens||0;
    extraUsage.completion_tokens+=x.completion_tokens||0;
    extraUsage.total_tokens+=x.total_tokens||0;
  };
  /* Narasikan tiap batch (paralel, maks COMIC_BATCH_CONCURRENCY). */
  let bi=0;
  const runBatch=async(idx)=>{
    const batch=batches[idx];
    const segCtx={ok:true,title:ctx.title,count:batch.length,total:ctx.total,pageText:ctx.pageText||'',hasNext:false};
    const segPrompt=manhuaSegmentPrompt(segCtx,idx,batches.length,lang);
    const segMsgs=[{role:'user',content:[{type:'text',text:segPrompt}].concat(batch.map(im=>({type:'image_url',image_url:{url:'data:'+im.mime+';base64,'+im.data}})))}];
    for(let attempt=0;attempt<2;attempt++){
      try{
        const r=await manhuaCallText(segPrompt,batch,segMsgs,MANHUA_SEGMENT_MAX_TOKENS,MANHUA_TIMEOUT_MS,route);
        if(!r.text||!String(r.text).trim())throw new Error('Router: jawaban kosong');
        segments[idx]=String(r.text).trim();
        addUsage(r.usage,segPrompt,batch,segments[idx]);
        return;
      }catch(e){
        console.log('[manhua] batch '+(idx+1)+'/'+batches.length+' gagal (percobaan '+(attempt+1)+'): '+String(e.message||e).slice(0,100));
        if(attempt===0)continue;
      }
    }
    failedParts.push('bagian '+(idx+1)+' (panel '+(idx*COMIC_BATCH_IMG+1)+'-'+(idx*COMIC_BATCH_IMG+batch.length)+')');
  };
  await Promise.all(Array.from({length:Math.min(COMIC_BATCH_CONCURRENCY,batches.length)},async()=>{
    for(;;){const idx=bi++;if(idx>=batches.length)break;await runBatch(idx)}
  }));
  const gotSegments=segments.map((s,i)=>s===null?null:'[Segmen '+(i+1)+']\n'+s).filter(Boolean);
  if(!gotSegments.length)throw new Error('Semua batch narasi Manhua gagal. Coba lagi sebentar.');
  const stitchCtx={ok:true,title:ctx.title,count:list.length,total:ctx.total,pageText:'',hasNext:!!ctx.hasNext};
  let stitchPrompt=manhuaStitchPrompt(stitchCtx,gotSegments.join('\n\n'),failedParts,lang);
  if(userText&&String(userText).trim())stitchPrompt+='\n\nPermintaan pengguna untuk narasi ini: '+String(userText).trim();
  let stitch;
  for(let attempt=0;attempt<2;attempt++){
    try{
      if(opts&&opts.stream&&typeof opts.onDelta==='function'){
        stitch=await manhuaCallStream(stitchPrompt,null,null,opts.onDelta,MANHUA_MAX_TOKENS,MANHUA_TIMEOUT_MS,route);
      }else{
        stitch=await manhuaCallText(stitchPrompt,null,null,MANHUA_MAX_TOKENS,MANHUA_TIMEOUT_MS,route);
      }
      if(!stitch.text||!String(stitch.text).trim())throw new Error('Router: jawaban kosong');
      break;
    }catch(e){
      console.log('[manhua] stitch gagal (percobaan '+(attempt+1)+'): '+String(e.message||e).slice(0,100));
      if(String(e.message||e)==='client-gone')throw e; // klien pergi: jangan retry stitch
      if(attempt===0)continue;
      throw e;
    }
  }
  const stitchUsage=stitch.usage||manhuaEstUsage(stitchPrompt,null,stitch.text);
  return{text:String(stitch.text).trim(),usage:stitchUsage,via:stitch.via,model:stitch.model,extraUsage,batches:batches.length,failedParts};
}
/*===== AGEN TRENDING ANIME/FILM =====
  Ambil daftar judul yang lagi ramai dari sumber publik (tanpa login):
  anime dari halaman musim berjalan MyAnimeList, film dari chart tahunan
  Box Office Mojo. Best-effort, paralel; kalau keduanya gagal, AI harus
  jujur bilang datanya tidak bisa diambil — JANGAN mengarang judul. */
const TREND_TIMEOUT_MS=10000;
async function fetchHtmlText(url){
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(TREND_TIMEOUT_MS),headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36','Accept':'text/html,application/xhtml+xml,*/*;q=0.8'},redirect:'follow'});
    if(!r.ok)return null;
    const ct=String(r.headers.get('content-type')||'').toLowerCase();
    if(ct&&!/text\/|html/.test(ct))return null;
    let buf=Buffer.alloc(0);
    const reader=r.body&&r.body.getReader?r.body.getReader():null;
    if(!reader)return await r.text();
    while(true){const{done,value}=await reader.read();if(done)break;
      buf=Buffer.concat([buf,Buffer.from(value)]);if(buf.length>=LINK_MAX_BYTES)break}
    return buf.toString('utf8');
  }catch(e){return null}
}
function malSeasonTitles(html){
  const out=[],seen=new Set();
  const re=/<a[^>]+class="link-title"[^>]*>([^<]+)<\/a>/gi;let m;
  while((m=re.exec(html))&&out.length<25){
    const t=String(m[1]||'').replace(/&amp;/g,'&').replace(/&#039;/g,"'").trim();
    if(!t||seen.has(t))continue;seen.add(t);out.push(t);
  }
  return out;
}
function bomYearTitles(html){
  const out=[],seen=new Set();
  const re=/<a class="a-link-normal" href="\/release\/rl[^"]*">([^<]+)<\/a>/gi;let m;
  while((m=re.exec(html))&&out.length<25){
    const t=String(m[1]||'').replace(/&amp;/g,'&').trim();
    if(!t||seen.has(t))continue;seen.add(t);out.push(t);
  }
  return out;
}
async function fetchTrending(){
  const year=new Date(Date.now()+7*3600e3).getUTCFullYear();
  const [malHtml,bomHtml]=await Promise.all([
    fetchHtmlText('https://myanimelist.net/anime/season'),
    fetchHtmlText('https://www.boxofficemojo.com/year/'+year+'/')
  ]);
  const anime=malHtml?malSeasonTitles(malHtml):[];
  const film=bomHtml?bomYearTitles(bomHtml):[];
  return{anime,film,ok:anime.length>0||film.length>0};
}
function trendingPrompt(dateStr,data){
  const base='[AGEN TRENDING ANIME/FILM ARKAEL AI]\nKamu adalah Agen Trending Anime/Film Arkael AI. Tugasmu: menjawab judul anime dan film apa yang sedang ramai/populer. HARI INI adalah '+dateStr+'. Jawab dalam bahasa yang dipakai pengguna (default Bahasa Indonesia).';
  if(!data||!data.ok){
    return base+'\nData trending TIDAK BISA diambil saat ini (sumber publik tidak bisa diakses). Katakan dengan jujur bahwa kamu tidak bisa mengambil data trending terbaru saat ini, JANGAN mengarang judul atau berpura-pura tahu. Sarankan pengguna coba lagi sebentar lagi.';
  }
  let ctx='\n[DATA TRENDING — diambil hari ini, '+dateStr+']';
  if(data.anime&&data.anime.length)ctx+='\nAnime yang sedang tayang/ramai musim ini (MyAnimeList):\n- '+data.anime.join('\n- ');
  if(data.film&&data.film.length)ctx+='\nFilm besar tahun ini (Box Office Mojo):\n- '+data.film.join('\n- ');
  return base+ctx+'\n\nJawablah HANYA berdasarkan daftar judul di atas (jangan menambahkan judul lain yang tidak ada di daftar). Untuk tiap judul, tambahkan dari pengetahuanmu: kenapa judul itu ramai dan di mana bisa menontonnya kalau kamu tahu. Susun jawaban sebagai daftar judul yang lagi ramai tahun ini sampai hari ini. Kalau pengguna bertanya tentang anime saja, jawab dari daftar anime; kalau film saja, jawab dari daftar film. Kalau ada judul di daftar yang kamu tidak kenal, jangan mengarang detailnya — sebutkan saja judulnya apa adanya.';
}
const chatCompletionsHandler=async(q,r)=>{try{
 const body=q.body||{},msgs=Array.isArray(body.messages)?body.messages:[],model=String(body.model||'arkael-ai');
 const modelLc=String(model||'').toLowerCase();
 const isUncensored=modelLc===YETA_MODEL; /* satu-satunya model Yeta yang TIDAK ada di ATMO_MODELS */
 const isYetaModel=YETA_MODELS.includes(modelLc); /* 1 dari 4 model bahasa Yeta: Uncensored, DeepSeek V4.1 Flash, GLM 5.3 Flash, Kimi K3.1 Pro */
 /* Klien pergi di tengah jawaban (tutup tab / pindah aplikasi / kunci HP):
    hentikan pekerjaan + JANGAN tagih. Tanpa ini, r.write() ke socket mati
    diam-diam gagal (return false, tanpa throw — terbukti eksperimen Node)
    tapi loop provider lanjut sampai finish dan Pro tetap ditagih untuk
    jawaban yang tidak pernah diterima. streamDone=true hanya bila
    finishStream benar-benar jalan. */
 let clientGone=false,streamDone=false;
 try{r.on('close',()=>{if(!streamDone)clientGone=true;});}catch(e){}
 if(!msgs.length) return r.status(400).json({error:{message:'messages kosong',type:'invalid_request'}});
 const rk=String(process.env.ARKAEL_ROUTER_KEY||'').trim(),auth=String(q.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();
 let pro=null,free=null;
 let did=didOf(q);if(!didValid(did)){did=crypto.randomUUID();r.set('Set-Cookie','arkael-did='+did+'; Max-Age=31536000; Path=/; SameSite=None; Secure')}r.set('X-Arkael-DID',did);
 if(auth){
  if(isFree(auth)) free=freeTokCheck(q,did); /* kunci gratis ARKAEL-GRATIS = jatah 200rb token/IP/hari */
  else if(rk&&auth===rk){/*dev, tanpa batas*/}
  else if(app.locals.proKey){const res=app.locals.proKey(auth);if(!res)return r.status(401).json({error:{message:'API key ArkaelRouter salah atau masa aktif sudah habis.',type:'invalid_key'}});if(res.limited)return r.status(429).json({error:{message:res.limited==='quota'?'Kuota API paket 1 klip sudah habis (20 panggilan). Beli paket lain untuk lanjut.':'Terlalu sering, tunggu sebentar.',type:'rate_limit'}});pro=res.order}
  else return r.status(401).json({error:{message:'API key ArkaelRouter salah.',type:'invalid_key'}});
 } else free=freeTokCheck(q,did); /* tanpa key = jatah gratis 200rb token/IP (per hari WIB) */
 if(free&&model==='claude-sonnet-5.5')return r.status(403).json({error:{message:'Claude Sonnet hanya untuk kunci Pro — beli paket Sonnet lewat bot Telegram.',type:'forbidden'}});
 if(free&&isUncensored)return r.status(403).json({error:{message:'DeepSeek V4.1 Flash Uncensored hanya untuk kunci Pro — beli paket Unlimited lewat bot Telegram.',type:'forbidden'}}); /* 3 model Yeta lainnya tetap bisa dipakai gratis lewat rantai lama — jangan gate */
 if(free&&(app.locals.aiPromaxModels||[]).includes(String(model||'').toLowerCase()))return r.status(403).json({error:{message:'Model Muse hanya untuk kunci Pro — beli paket Spesial ProMax lewat bot Telegram.',type:'forbidden'}});
 /* K5 (3 Des 2026): kunci paket Clipper (pro.ai falsy) tidak boleh memakai /v1.
    Sebelumnya gate Sonnet/Hemat/402 dibungkus if(pro&&pro.ai) sehingga kunci
    Clipper lolos semua gate dan memakai AtmoRouter tanpa potongan kuota.
    Cek ini HARUS sebelum gate lain supaya tidak ada jalur yang lolos.
    Pengecualian: kunci developer (pro.dev, order /dev) dan kunci campaign
    (pro.campaign, /gentoken — hadiah admin "Full Access GRATIS") tetap lolos
    tanpa batas, seperti sebelumnya; kunci dev env (ARKAEL_ROUTER_KEY) tidak
    pernah masuk ke `pro`, jadi tidak tersentuh cek ini. */
 if(pro&&!pro.ai&&!pro.dev&&!pro.campaign)return r.status(403).json({error:{message:'Kunci ini dari paket Arkael Clipper, bukan kunci Arkael AI — /v1 hanya untuk kunci token AI. Beli paket token AI lewat bot Telegram atau web Arkael AI (arkaelai.us.ci).',type:'forbidden'}});
 if(pro&&pro.ai){
  const mm2=String(model||'').toLowerCase();
  if(mm2==='claude-sonnet-5.5'&&!pro.aiSonnet)return r.status(403).json({error:{message:'Claude Sonnet hanya untuk paket Spesial Sonnet (10 jt token, Rp50.000, 30 hari). Beli lewat bot Telegram atau web Arkael AI.',type:'forbidden'}});
  /* Pembeli Rp50rb (Spesial Sonnet / Spesial ProMax) boleh pakai SEMUA model
     (5 Des 2026): dinding eksklusif dihapus — Sonnet boleh pakai model murah
     + router otomatis, ProMax boleh pakai model biasa. Saldo token (aiLeft)
     + multiplier tetap jadi batasnya, jadi biaya server tetap terkendali:
     model murah justru lebih murah daripada Sonnet/Muse. Paket reguler
     (mis. ai200 Rp45.000) tetap TIDAK boleh Sonnet/Muse — saldo 200jt token
     di Sonnet 15x akan menghabiskan biaya server jauh di atas Rp45.000. */
  if((app.locals.aiPromaxModels||[]).includes(mm2)&&!pro.aiPromax)return r.status(403).json({error:{message:'Model Muse hanya untuk paket Spesial ProMax (10 jt token, Rp50.000, 30 hari). Beli lewat bot Telegram atau web Arkael AI.',type:'forbidden'}});
  if(pro.aiHemat&&mm2!=='arkael-ai'&&mm2!=='auto'&&!(app.locals.aiHematModels||[]).includes(mm2))return r.status(403).json({error:{message:'Paket Spesial Hemat hanya untuk 3 model Hemat: GLM 5.3 Flash, DeepSeek V4.1 Flash, MiniMax M2.5.',type:'forbidden'}});
  /* Paket Unlimited (Yeta): kunci ini HANYA untuk 4 model Yeta; kunci
     paket lain HANYA tidak boleh Uncensored (3 model lainnya tetap lewat
     rute lama). Dev/campaign tidak masuk blok ini (pro.ai falsy) jadi
     tetap lolos seperti biasa. */
  if(isUncensored&&!pro.aiYeta)return r.status(403).json({error:{message:'DeepSeek V4.1 Flash Uncensored hanya untuk paket Unlimited (1–14 hari, tanpa batas token). Beli lewat bot Telegram atau web Arkael AI.',type:'forbidden'}});
  if(pro.aiYeta&&!isYetaModel)return r.status(403).json({error:{message:'Paket Unlimited hanya untuk 4 model Yeta: DeepSeek V4.1 Flash Uncensored, DeepSeek V4.1 Flash, GLM 5.3 Flash, Kimi K3.1 Pro — model lain tidak bisa dipakai dengan kunci ini.',type:'forbidden'}});
  /* Unlimited tidak punya saldo token (aiLeft 0 = tanpa batas, bukan habis):
     jangan 402 untuk pemegang Yeta yang memakai model Yeta. */
  if((pro.aiLeft||0)<=0&&!(pro.aiYeta&&isYetaModel))return r.status(402).json({error:{message:'Kuota token kunci ini sudah habis. Beli paket token lagi lewat bot Telegram.',type:'insufficient_quota'}});
 }
 let prompt=msgs.map(m=>(m.role==='system'?'[system] ':'')+msgText(m)).join('\n');
 const modeName=String(body.mode||'').toLowerCase();
 /* Agen ASMR 18+ (mode 'asmr18') — KHUSUS DEVELOPER. Dev = kunci router
    dev (ARKAEL_ROUTER_KEY) atau kunci Pro ber-flag dev (order /dev).
    Gratis dan Pro biasa ditolak 403 — mode ini tidak muncul di UI mereka
    Lewat router kustom (BYOK) hanya Dev yang boleh (token manual
    sendiri, mis. Yeta): /api/custom-chat mode 'asmr18' wajib auth Dev
    dan prompt ASMR dipasang server, bukan dari klien. */
 const isDevUser=(rk&&auth===rk)||!!(pro&&pro.dev);
 if(modeName==='asmr18'&&!isDevUser)return r.status(403).json({error:{message:'Agen ASMR 18+ hanya untuk developer. Mode ini khusus dewasa dan tidak tersedia untuk pengguna gratis atau Pro biasa.',type:'forbidden'}});
 /* Tool calling (OpenCode / agen coding): klien kirim `tools` (+ `tool_choice`).
    Validasi bentuk di sini; gates di atas sudah jalan dulu (403/402 tetap
    berlaku untuk tool-call). Manhua tidak mendukung tools. */
 const wantTools=Array.isArray(body.tools)&&body.tools.length>0;
 let toolList=null,toolChoice=null;
 if(wantTools){
  if(body.tools.length>128)return r.status(400).json({error:{message:'Terlalu banyak tools (maks 128).',type:'invalid_request'}});
  for(const t of body.tools){if(!t||t.type!=='function'||!t.function||typeof t.function.name!=='string'||!t.function.name)return r.status(400).json({error:{message:'Field tools tidak valid: tiap tool harus {type:"function", function:{name, description?, parameters?}}.',type:'invalid_request'}})}
  toolList=body.tools;
  if(body.tool_choice!==undefined&&body.tool_choice!==null){
   const tc=body.tool_choice;
   if(typeof tc==='string'){if(!['auto','none','required'].includes(tc))return r.status(400).json({error:{message:'tool_choice tidak valid: pakai "auto", "none", "required", atau {type:"function", function:{name}}.',type:'invalid_request'}});toolChoice=tc}
   else if(typeof tc==='object'&&tc.type==='function'&&tc.function&&typeof tc.function.name==='string'&&tc.function.name){toolChoice=tc}
   else return r.status(400).json({error:{message:'tool_choice tidak valid: pakai "auto", "none", "required", atau {type:"function", function:{name}}.',type:'invalid_request'}});
  }
  if(toolChoice===null)toolChoice='auto'; /* eksplisit: sebagian gateway upstream memperlakukan tool_choice kosong sebagai none */
  if(modeName==='manhua')return r.status(400).json({error:{message:'Tool calling tidak didukung di mode Manhua.',type:'invalid_request'}});
 }
 /* Mode telepon (nelpon): jawaban dibacakan dengan suara — harus singkat,
    lisan, dan tanpa format berat. Klien web mengirim voiceCall:true saat
    panggilan aktif. Didefinisikan di sini (sebelum mTok) supaya tidak kena
    TDZ — mTok memakai voiceCall. */
 const voiceCall=body.voiceCall===true;
 const voiceRule='[PERCAKAPAN SUARA] Pengguna sedang menelepon (percakapan suara). Jawab SINGKAT dan natural seperti sedang mengobrol di telepon: langsung ke intinya, pakai bahasa lisan sehari-hari, MAKSIMAL 2-3 kalimat pendek. Jangan pakai tabel, heading, daftar panjang, blok kode, atau format markdown berat — jawaban akan dibacakan dengan suara.';
 const clientMaxTok=Math.min(free?8192:32768,Math.max(0,Math.floor(+body.max_completion_tokens||+body.max_tokens||0)));
 const mTok=modeName==='manhua'?MANHUA_MAX_TOKENS:(voiceCall?300:clientMaxTok),mTO=modeName==='manhua'?MANHUA_TIMEOUT_MS:(wantTools?120000:0); // Manhua: jawaban panjang (8000 token) + timeout 240 dtk supaya cerita selesai; mode telepon: maks 300 token supaya jawaban singkat & cepat selesai (2-3 kalimat, langsung bisa ngobrol lagi); mode lain 0 = perilaku lama
 const imgs=msgImgs(msgs);
 const userImgCount=imgs.list.length; // lampiran gambar user (maks 4) — panel Manhua punya batas sendiri (COMIC_BATCH_IMG per request, multi-batch bila lebih)
 /* Browsing: bila pesan user terakhir berisi tautan, ambil isi halamannya
    sebagai konteks (best-effort — gagal fetch tidak menggagalkan chat).
    Agen Manhua mengganti fetch teks dengan unduh panel komik (gambar). */
 const lastUserMsg=[...msgs].reverse().find(m=>m.role==='user');
 const linkUrl=lastUserMsg?firstUrlIn(msgText(lastUserMsg)):null;
 let manhuaPanels=null; // panel komik yang berhasil diunduh (dikirim balik ke klien web, maks COMIC_CLIENT_PANELS — batas tampilan saja)
 let manhuaNext=null; // episode/chapter berikutnya (tombol Lanjut di klien)
 let manhuaMulti=null; // multi-batch (episode >60 panel): {panels, ctx, userText, lang} — narasi lewat manhuaNarrateAll
 let manhuaExtraUsage=null; // usage semua batch (ditambah ke tagihan) — diisi manhuaNarrateAll
 if(modeName==='manhua'){
   let manhuaCtx;
   if(linkUrl){
     manhuaNext=nextEpisodeUrl(linkUrl);
     /* Episode penuh hanya untuk Pro/dev — gratis terbatas 20 panel pertama
        (MANHUA_FREE_MAX_PANELS, ~9rb token gambar). Batas ditegakkan DI AWAL:
        fetchComicImages hanya mengunduh 20 panel pertama untuk gratis, jadi
        tidak ada token yang terbuang untuk panel yang tidak dinarasikan.
        Jenis pengguna ikut penentuan /v1 yang sudah ada: `free` hanya diset
        untuk jalur gratis (kunci ARKAEL-GRATIS / tanpa key); kunci Pro
        (pro.ai/dev/campaign) dan kunci dev env tidak pernah masuk `free`. */
     const manhuaPro=!free;
     const comic=await fetchComicImages(linkUrl,manhuaPro?0:MANHUA_FREE_MAX_PANELS);
     if(comic&&comic.images&&comic.images.length){
       /* Link next dari HTML halaman (utama) — lebih akurat daripada tebakan
          aritmatika nextEpisodeUrl() di atas. */
       if(comic.nextUrl)manhuaNext={url:comic.nextUrl,label:nextLabelFromUrl(comic.nextUrl)||'Episode Berikutnya'};
       manhuaPanels=comic.images.slice(0,COMIC_CLIENT_PANELS);
       manhuaCtx={ok:true,title:comic.title,count:comic.images.length,total:comic.total,pageText:comic.pageText||'',hasNext:!!manhuaNext,freeLimited:!manhuaPro};
       if(comic.images.length>COMIC_BATCH_IMG){
         /* Episode panjang: narasi multi-batch (manhuaNarrateAll). Panel TIDAK
            dimasukkan ke imgs.list — satu request model tidak muat. userText =
            pesan asli pengguna tanpa link (untuk stitch). */
         const mLang=detectUserLang(lastUserMsg?msgText(lastUserMsg):'');
         const userText=String(lastUserMsg?msgText(lastUserMsg):'').replace(/https?:\/\/\S+/gi,' ').trim();
         manhuaMulti={panels:comic.images,ctx:manhuaCtx,userText,lang:mLang};
       } else {
         comic.images.forEach(im=>imgs.list.push(im)); // episode pendek (≤60 panel): satu request, panel ikut imgs.list
         prompt=manhuaPrompt(manhuaCtx)+'\n\n'+prompt;
       }
     } else { manhuaCtx={ok:false,error:comic?comic.error:'fetch'}; manhuaNext=null; /* episode ini gagal dibaca → jangan tawarkan lanjut */ prompt=manhuaPrompt(manhuaCtx)+'\n\n'+prompt; }
   } else { manhuaCtx={ok:false,error:'nolink'}; prompt=manhuaPrompt(manhuaCtx)+'\n\n'+prompt; }
 } else if(linkUrl){
   const link=await fetchLinkText(linkUrl);
   if(link)prompt+='\n\n[Konten dari '+link.url+']:\n'+link.text;
   else prompt+='\n\n[Catatan: tautan '+linkUrl+' tidak bisa dibuka, jawab dari pengetahuanmu dan beri tahu pengguna kalau linknya tidak bisa dibuka.]';
 }
 /* Agen Trending: suntik tanggal hari ini + data trending publik (best-effort). */
 if(modeName==='trending'){
   const tdata=await fetchTrending();
   prompt=trendingPrompt(wibStamp(),tdata)+'\n\n'+prompt;
 }
 if(imgs.bad)return r.status(400).json({error:{message:'Gambar lampiran tidak valid. Kirim JPG/PNG/WebP sebagai gambar (bukan tautan).',type:'invalid_request'}});
 if(userImgCount>4)return r.status(400).json({error:{message:'Maksimal 4 gambar per pesan.',type:'invalid_request'}});
 /* Bahasa jawaban ikut bahasa pesan terakhir pengguna (deteksi server-side,
    disuntik sebagai aturan eksplisit di atas supaya model tidak default ke
    Bahasa Indonesia saat pengguna menulis Inggris/bahasa lain). */
 const uLang=detectUserLang(lastUserMsg?msgText(lastUserMsg):'');
 const langRule=uLang==='en'?'[ATURAN BAHASA — WAJIB: Pengguna menulis dalam Bahasa Inggris. Jawab SELALU dalam Bahasa Inggris. Jangan pakai Bahasa Indonesia.]':'[ATURAN BAHASA: Pengguna menulis dalam Bahasa Indonesia. Jawab dalam Bahasa Indonesia.]';
 prompt=langRule+'\n\n'+prompt;
 /* Mode telepon: suntik aturan suara ke prompt (voiceCall/voiceRule
    didefinisikan sebelum mTok di atas). */
 if(voiceCall)prompt=voiceRule+'\n\n'+prompt;
 const upMsgs=imgs.list.length?[{role:'user',content:[{type:'text',text:prompt}].concat(imgs.list.map(im=>({type:'image_url',image_url:{url:'data:'+im.mime+';base64,'+im.data}})))}]:null;
 const tradeMode=body.trade===true||modeName==='trading';
 let tradeSnap='';
 if(tradeMode){const lastUser=[...msgs].reverse().find(m=>m.role!=='assistant');const snap=await tradeSnapshot(lastUser?msgText(lastUser):'');tradeSnap=snap;prompt=tradePrompt(snap)+'\n\n'+prompt}
 const codingMode=modeName==='coding',gtaMode=modeName==='gta',makalahMode=modeName==='makalah',agamaMode=modeName==='agama';
 if(codingMode)prompt=codingPrompt()+'\n\n'+prompt;
 if(gtaMode)prompt=gtaModPrompt()+'\n\n'+prompt;
 if(makalahMode)prompt=makalahPrompt()+'\n\n'+prompt;
 if(agamaMode)prompt=agamaPrompt()+'\n\n'+prompt;
 if(modeName==='chat')prompt=chatIdentityPrompt()+'\n\n'+prompt;
 if(modeName==='asmr18')prompt=asmr18Prompt()+'\n\n'+prompt;
 /* Tool calling: kirim msgs asli + instruksi mode sebagai system message,
    supaya tool_calls dan riwayat tool (role "tool") tetap utuh. Prompt string
    (yang sudah disuntik mode/link/bahasa) hanya dipakai untuk estimasi token.
    Konten link/trending TIDAK disuntik ke toolMsgs — klien API mengatur
    konteksnya sendiri; instruksi mode + aturan bahasa tetap disertakan. */
 let toolMsgs=null;
 if(wantTools){
  const sysParts=[];
  if(modeName==='chat')sysParts.push(chatIdentityPrompt());
  if(modeName==='asmr18')sysParts.push(asmr18Prompt());
  if(agamaMode)sysParts.push(agamaPrompt());
  if(makalahMode)sysParts.push(makalahPrompt());
  if(codingMode)sysParts.push(codingPrompt());
  if(gtaMode)sysParts.push(gtaModPrompt());
  if(tradeMode&&tradeSnap)sysParts.push(tradePrompt(tradeSnap));
  sysParts.push(toolUseRule(toolList));
  sysParts.push(langRule);
  if(voiceCall)sysParts.push(voiceRule);
  toolMsgs=(sysParts.length?[{role:'system',content:sysParts.join('\n\n')}]:[]).concat(msgs);
 }
 const callMsgs=wantTools?toolMsgs:upMsgs;
 const toolsTok=wantTools?toolsTokEst(toolList):0;
 let via,text,usage=null,usedModel=model,toolCalls=null;
 const atmoId=atmoModelFor(model);
 /* Smart routing hemat (ide FreeRouter): HANYA untuk model auto
    ("arkael-ai"/"auto") — pesan user terakhir diklasifikasi (heuristik,
    tanpa API call), lalu auto dipetakan ke model termurah yang mampu.
    Model eksplisit user TIDAK disentuh. Manhua tidak ikut (jalur sendiri,
    route.atmoId tetap pakai atmoId). chargeModel = model yang DIPAKAI
    untuk tagihan: auto yang di-routing pintar ditagih multiplier model
    hasil routing (bukan 1x "arkael-ai") supaya tidak ada selisih biaya. */
 const isAuto=String(model||'').toLowerCase()==='arkael-ai'||String(model||'').toLowerCase()==='auto';
 const smartTier=isAuto&&modeName!=='manhua'?classifySmart(lastUserMsg?msgText(lastUserMsg):'',modeName,imgs.list.length,!!linkUrl):null;
 const smartPick=isAuto&&smartTier?smartModelFor(smartTier.tier,!!(pro&&pro.aiHemat),smartTier.code):null;
 let routeAtmoId=smartPick?atmoModelFor(smartPick):atmoId;
 let chargeModel=smartPick||model;
 /* Rute Yeta: pemegang aiYeta (atau dev) yang minta 1 dari 4 model Yeta
    dilayani langsung Yeta + fallback antar-model Yeta; pemanggil lain
    yang minta 3 model lama tetap lewat Atmo/rantai gratis. */
 const useYeta=isYetaModel&&((pro&&pro.aiYeta)||isDevUser);
 const useInferway=modelLc==='qwen-uncensored-dev'&&(isDevUser||(pro&&(pro.amt||0)>=20000)); /* uncensored minimal paket Rp20rb ke atas (30 Des 2026) */ /* uncensored untuk pembeli+dev (30 Des 2026), ditagih 1x */
 const useUncLabs=modelLc==='qwen-abliterated-dev'&&(isDevUser||(pro&&(pro.amt||0)>=20000));
 const useFlm=modelLc==='flm-auto'&&(pro||isDevUser);
 const useKilo=modelLc==='kilo-auto'&&(pro||isDevUser);
 const useFreeAi=modelLc==='freeai-auto'&&(pro||isDevUser); /* Free.ai gratis tanpa key (30 Des 2026): berbayar+dev, ditagih 1x */ /* Kilo gratis tanpa key (30 Des 2026): berbayar+dev, ditagih 1x */ /* FLM gratis tanpa key (30 Des 2026): untuk berbayar+dev, ditagih 1x */ /* UncensoredLabs khusus developer (29 Des 2026): Qwen abliterated gratis, kunci UNCENSOREDLABS_API_KEY, tidak ditagih */ /* Inferway khusus developer (29 Des 2026): Qwen uncensored gratis, kunci INFERWAY_API_KEY di env, tidak ditagih token pembeli */
 const yetaStartIdx=useYeta?YETA_MODELS.indexOf(modelLc):-1;
 /* 18+ HANYA untuk Pro/dev yang bayar (user 5 Des: "Gratis untuk pro yg bayar"):
    permintaan dewasa di model auto -> Grok 4.7 (terkonfirmasi bisa jawab 18+),
    bukan model termurah yang menolak. Gratis TIDAK dapat 18+. Model eksplisit
    user TIDAK disentuh; Manhua tidak ikut; Hemat (3 model saja) tidak ikut
    karena Grok di luar paket Hemat. chargeModel ikut Grok supaya multiplier
    27x ditagihkan dengan benar. */
 if(isAuto&&modeName!=='manhua'&&!free&&(pro||(rk&&auth===rk))&&!(pro&&pro.aiHemat)&&isAdultReq(lastUserMsg?msgText(lastUserMsg):'',msgs)){routeAtmoId=atmoModelFor('grok-4.7');chargeModel='grok-4.7';console.log('[smart-route] dewasa Pro -> grok-4.7')}
 /* Agen ASMR 18+ TIDAK di-route di sini — asmr18Atmo yang mengatur:
    MythoMax via OpenRouter dulu, Mistral fallback. (ds/deepseek-v4.1-flash
    mati 404 per 7 Des 2026; Mistral menolak konten eksplisit.) */
 if(modeName==='asmr18'&&isAuto&&!free&&isDevUser){console.log('[smart-route] asmr18 Dev -> asmr18Atmo (yeta + mythomax + mistral)')}
 if(smartTier)console.log('[smart-route] auto tier='+smartTier.tier+' skor='+smartTier.score+' -> '+(smartPick||'default')+(pro&&pro.aiHemat?' (hemat)':''));
 if(body.stream===true){
   /* === STREAMING (SSE) === Header SSE + X-Arkael-* baru diset saat chunk
      pertama ditulis (sebelum write pertama, header masih bisa diubah).
      Bila semua provider gagal SEBELUM ada chunk, fallback ke jalur
      non-streaming lalu kirim hasilnya sebagai chunk SSE; bila itu pun
      gagal, balas JSON error biasa (klien menanganinya sebagai error).
      Bila gagal SETELAH ada chunk, kirim event error SSE lalu [DONE]. */
   const sseId='arkael-'+id(),sseCreated=Math.floor(Date.now()/1000);
   let sentAny=false,streamVia=null,streamUsage=null,streamText='',streamToolCalls=[];
   let sseHeadersSent=false; // idempotent: multi-batch memanggilnya lebih awal untuk keep-alive
   const setSseHeaders=()=>{if(sseHeadersSent)return;sseHeadersSent=true;r.set('Content-Type','text/event-stream');r.set('Cache-Control','no-cache');r.set('Connection','keep-alive');r.set('X-Accel-Buffering','no');if(streamVia)r.set('X-Arkael-Via',streamVia);r.set('X-Arkael-Model',usedModel);if(tradeMode)r.set('X-Arkael-Trade','1');if(codingMode)r.set('X-Arkael-Mode','coding');if(gtaMode)r.set('X-Arkael-Mode','gta');if(makalahMode)r.set('X-Arkael-Mode','makalah');if(agamaMode)r.set('X-Arkael-Mode','agama');if(modeName==='manhua')r.set('X-Arkael-Mode','manhua');if(modeName==='trending')r.set('X-Arkael-Mode','trending');if(modeName==='asmr18')r.set('X-Arkael-Mode','asmr18');if(pro)r.set('X-Arkael-Pro','1')};
   /* Tool-call streaming: tahan teks awal (maks ~1200 char) supaya penolakan
      tools bisa di-retry tool_choice:'required' sebelum terkirim ke klien.
      Teks dilepas begitu ada tool delta / teks cukup panjang / bukan penolakan. */
   let heldText='',heldDone=!wantTools||toolChoice==='none';
   const writeDelta=d=>{if(!sentAny){setSseHeaders();sentAny=true}streamText+=d;r.write('data: '+JSON.stringify({id:sseId,object:'chat.completion.chunk',created:sseCreated,model,choices:[{index:0,delta:{role:'assistant',content:d},finish_reason:null}]})+'\n\n')};
   const flushHeld=()=>{if(heldText){const h=heldText;heldText='';writeDelta(h)}heldDone=true};
   const onDelta=(d,v,m)=>{if(clientGone)throw new Error('client-gone');if(!d)return;if(v)streamVia=v;if(m)usedModel=m;if(!heldDone){heldText+=d;if(streamToolCalls.length||heldText.length>1200)flushHeld();return}writeDelta(d)};
   const resolveHeld=async()=>{if(heldDone)return;if(heldText&&!streamToolCalls.length&&isToolRefusal(heldText)&&atmoKey()&&routeAtmoId&&!free&&!useYeta&&modeName!=='asmr18'){try{const o=await aiOAFull(ATMO_BASE(),atmoKey(),routeAtmoId,prompt,callMsgs,mTok,mTO,toolList,'required');if(o.toolCalls&&o.toolCalls.length){heldText='';heldDone=true;streamVia='atmo';usedModel=routeAtmoId;if(o.usage)streamUsage=o.usage;onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));if(o.text)writeDelta(o.text);console.log('[toolcall] penolakan tools di-retry required -> tool_calls');return}}catch(e){console.log('[toolcall] retry required gagal: '+String(e.message||e).slice(0,100))}}flushHeld()};
   /* Tool-call streaming: delta tool_calls diteruskan apa adanya ke klien
      (format OpenAI), sekaligus digabung ke streamToolCalls untuk
      finish_reason + tagihan. */
   const onToolDelta=(deltas)=>{if(!Array.isArray(deltas)||!deltas.length)return;if(clientGone)throw new Error('client-gone');flushHeld();mergeToolDeltas(streamToolCalls,deltas);if(!sentAny){setSseHeaders();sentAny=true}r.write('data: '+JSON.stringify({id:sseId,object:'chat.completion.chunk',created:sseCreated,model,choices:[{index:0,delta:{role:'assistant',tool_calls:deltas},finish_reason:null}]})+'\n\n')};
   const finishStream=()=>{streamDone=true;if(clientGone)return;
     const imgTok=imgs.list.length*VISION_TOKENS_PER_IMG;
     let pt=streamUsage?streamUsage.prompt_tokens:Math.ceil(prompt.length/4)+imgTok+toolsTok;
     let tok=streamUsage&&streamUsage.total_tokens?streamUsage.total_tokens:estTokens(prompt,streamText)+imgTok;
     let ct=streamUsage?streamUsage.completion_tokens:Math.max(0,tok-pt);
     /* Multi-batch: tambah usage semua batch (gambar+segmen) supaya kuota tidak undercharge. */
     if(manhuaExtraUsage){pt+=(manhuaExtraUsage.prompt_tokens||0);ct+=(manhuaExtraUsage.completion_tokens||0);tok+=(manhuaExtraUsage.total_tokens||0)}
     if(free){freeTokCharge(free.ip,free.did,tok)}
     /* S5: multiplier penuh hanya bila AtmoRouter yang melayani; bila rantai fallback (gratis) yang melayani, tagih 1x. Unlimited (via yeta) tidak ditagih sama sekali. */
     if(pro&&pro.ai&&app.locals.aiCharge&&streamVia!=='yeta'){app.locals.aiCharge(auth,streamVia==='atmo'?chargeModel:'arkael-ai',tok)}
     if(!sentAny)setSseHeaders();
     /* Panel Manhua (bila ada) dikirim sebagai event SSE sendiri sebelum [DONE],
        supaya klien streaming tetap menampilkannya di chat. */
     if(manhuaPanels&&manhuaPanels.length)r.write('data: '+JSON.stringify({panels:manhuaPanels.map(im=>'data:'+im.mime+';base64,'+im.data)})+'\n\n');
     /* Episode berikutnya (tombol Lanjut): event SSE sendiri, selalu dikirim
        di mode Manhua (objek atau null) supaya klien tahu kapan tombol hilang. */
     if(modeName==='manhua')r.write('data: '+JSON.stringify({nextEpisode:manhuaNext})+'\n\n');
     r.write('data: '+JSON.stringify({id:sseId,object:'chat.completion.chunk',created:sseCreated,model,choices:[{index:0,delta:{},finish_reason:streamToolCalls.length?'tool_calls':'stop'}]})+'\n\n');
     r.write('data: '+JSON.stringify({id:sseId,object:'chat.completion.chunk',created:sseCreated,model,choices:[],usage:{prompt_tokens:pt,completion_tokens:ct,total_tokens:tok}})+'\n\n');
     r.write('data: [DONE]\n\n');r.end();
   };
   try{
     if(manhuaMulti){
       /* Episode panjang: narasi multi-batch, stitch di-stream ke klien.
          Keep-alive SSE (komentar ": ping") selama fase batch — tanpa ini
          koneksi yang diam selagi model membaca puluhan/ratusan panel bisa
          ditutup proxy (>100 dtk). Klien mengabaikan baris komentar SSE. */
       setSseHeaders();
       const keepAlive=setInterval(()=>{try{r.write(': ping\n\n')}catch(e){}},25000);
       try{
         const route={free:!!free,atmoId:(atmoKey()&&atmoId)?atmoId:null};
         const resM=await manhuaNarrateAll(manhuaMulti.panels,manhuaMulti.ctx,manhuaMulti.userText,manhuaMulti.lang,route,{stream:true,onDelta});
         if(!resM)throw new Error('Manhua multi-batch: tidak ada hasil');
         streamUsage=resM.usage;if(resM.via)streamVia=resM.via;if(resM.model)usedModel=resM.model;
         manhuaExtraUsage=resM.extraUsage;
         console.log('[manhua] multi-batch selesai: '+resM.batches+' batch, '+manhuaMulti.panels.length+' panel'+(resM.failedParts.length?', gagal: '+resM.failedParts.join('; '):''));
       }finally{clearInterval(keepAlive)}
     }
     else if(free){const resS=await aiRouterFreeStream(prompt,imgs.list.length?imgs.list:null,callMsgs,onDelta,mTok,mTO,smartTier?smartTier.tier:null,toolList,toolChoice,onToolDelta,voiceCall);streamUsage=resS.usage}
     else if(modeName==='asmr18'&&isDevUser){
       /* ASMR 18+ Dev: JANGAN stream model langsung — penolakan teks
          (HTTP 200) baru ketahuan setelah chunk terkirim. Panggil
          non-streaming dulu (asmr18Atmo: Yeta Uncensored, bila gagal/
          menolak lanjut MythoMax lalu Mistral), lalu kirim hasilnya
          sebagai chunk SSE supaya antarmuka streaming tetap sama.
          Rantai gratis tidak dipakai. */
       const resA=await asmr18Atmo(prompt,callMsgs,mTok,mTO,toolList,toolChoice);
       streamUsage=resA.usage;streamVia='atmo';usedModel=resA.atmoId;chargeModel=resA.model;
       if(resA.toolCalls&&resA.toolCalls.length)onToolDelta(resA.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));
       emitSliced(resA.text,d=>onDelta(d,'atmo',resA.atmoId));
     }
     else if(useFreeAi){const o=await aiOAFull('https://api.free.ai/v1','free','auto',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);streamUsage=o.usage;streamVia='freeai';usedModel='auto';if(o.toolCalls&&o.toolCalls.length)onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));emitSliced(o.text,d=>onDelta(d,'freeai',usedModel))}
     else if(useKilo){const o=await aiOAFull('https://api.kilo.ai/api/gateway','kilo','kilo-auto/free',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);streamUsage=o.usage;streamVia='kilo';usedModel='kilo-auto/free';if(o.toolCalls&&o.toolCalls.length)onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));emitSliced(o.text,d=>onDelta(d,'kilo',usedModel))}
     else if(useFlm){const o=await aiOAFull('https://flm.stonech.at/v1','flm','auto',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);streamUsage=o.usage;streamVia='flm';usedModel='auto';if(o.toolCalls&&o.toolCalls.length)onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));emitSliced(o.text,d=>onDelta(d,'flm',usedModel))}
     else if(useUncLabs){const uk=String(process.env.UNCENSOREDLABS_API_KEY||'').trim();if(!uk)throw new Error('Kunci UncensoredLabs belum dipasang di server (UNCENSOREDLABS_API_KEY).');const o=await aiOAFull('https://uncensoredlabs.dev/v1',uk,'qwen4-35b-a3b-abliterated',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);streamUsage=o.usage;streamVia='unclabs';usedModel='qwen4-35b-a3b-abliterated';if(o.toolCalls&&o.toolCalls.length)onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));emitSliced(o.text,d=>onDelta(d,'unclabs',usedModel))}
     else if(useUncLabs){const uk=String(process.env.UNCENSOREDLABS_API_KEY||'').trim();if(!uk)return r.status(502).json({error:{message:'Kunci UncensoredLabs belum dipasang di server (UNCENSOREDLABS_API_KEY).',type:'router_error'}});try{const o=await aiOAFull('https://uncensoredlabs.dev/v1',uk,'qwen4-35b-a3b-abliterated',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);via='unclabs';text=o.text;usage=o.usage;usedModel='qwen4-35b-a3b-abliterated';toolCalls=o.toolCalls||null}catch(e){return r.status(502).json({error:{message:'UncensoredLabs tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}}
 else if(useInferway){const ik=String(process.env.INFERWAY_API_KEY||'').trim();if(!ik)throw new Error('Kunci Inferway belum dipasang di server (INFERWAY_API_KEY).');const o=await aiOAFull('https://api.inferway.ai/v1',ik,'qwen/qwen4-35b-a3b-uncensored',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);streamUsage=o.usage;streamVia='inferway';usedModel='qwen/qwen4-35b-a3b-uncensored';if(o.toolCalls&&o.toolCalls.length)onToolDelta(o.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));emitSliced(o.text,d=>onDelta(d,'inferway',usedModel))}
     else{
       let streamed=false;
       if(useYeta){
         /* Model Unlimited: HANYA Yeta + fallback antar-model Yeta, tanpa
            fallback ke AtmoRouter/rantai gratis. Gagal sebelum ada chunk
            -> catch di bawah balas 502. */
         if(!yetaKeys().length)throw new Error('Kunci Yeta belum dipasang di server (YETA_API_KEY).');
         const o=await yetaStreamChain(yetaStartIdx,prompt,callMsgs,(d,m)=>onDelta(d,'yeta',m),mTok,mTO,toolList,toolChoice,onToolDelta);
         streamUsage=o.usage;streamed=true;
       }
       if(!streamed&&atmoKey()&&routeAtmoId){for(const rid of atmoRoutesFor(routeAtmoId)){try{const o=await aiOAStream(ATMO_BASE(),atmoKey(),rid,prompt,callMsgs,d=>onDelta(d,'atmo',rid),mTok,mTO,toolList,toolChoice,onToolDelta);streamUsage=o.usage;streamed=true;break}catch(e){console.log('[arkaelrouter] atmo stream '+rid+' gagal: '+String(e.message).slice(0,100));if(sentAny)throw e}}if(!streamed)console.log('[arkaelrouter] atmo stream semua rute gagal, fallback rantai lama')}
       /* Pro+tools: rute model pilihan penuh di upstream (503 no_capacity/
          cooling, terbukti Qwen/Astra 24 Des 2026) -> jangan jatuh ke rantai
          gratis yang tidak bisa tools. Cadangan terakhir model murah yang
          terbukti bisa tools; tagihan ikut model cadangan. */
       if(!streamed&&wantTools&&!free&&!useYeta&&atmoKey()&&routeAtmoId&&routeAtmoId!=='ali/deepseek-v4.1-flash'){try{const o=await aiOAStream(ATMO_BASE(),atmoKey(),'ali/deepseek-v4.1-flash',prompt,callMsgs,d=>onDelta(d,'atmo','ali/deepseek-v4.1-flash'),mTok,mTO,toolList,toolChoice,onToolDelta);streamUsage=o.usage;streamed=true;chargeModel='deepseek-v4.1-flash';console.log('[arkaelrouter] tools fallback ke deepseek-v4.1-flash')}catch(e){console.log('[arkaelrouter] tools fallback deepseek gagal: '+String(e.message).slice(0,100));if(sentAny)throw e}}
       if(!streamed){const resS=await aiRouterStream(prompt,imgs.list.length?imgs.list:null,callMsgs,onDelta,mTok,mTO,toolList,toolChoice,onToolDelta);streamUsage=resS.usage}
     }
     await resolveHeld();
     if(!streamText&&!streamToolCalls.length)throw new Error('Router: jawaban kosong');
     finishStream();
   }catch(e){
     // Klien sudah pergi: jangan kirim apa pun ke socket mati (cabang
     // sentAny di bawah menulis event error + [DONE] + r.end() — sia-sia
     // bila tidak ada yang membaca; finishStream juga tidak jalan, jadi
     // tidak ada tagihan).
     if(clientGone)return;
     if(sentAny){
       try{r.write('data: '+JSON.stringify({error:{message:String(e.message||e).slice(0,300),type:'router_error'}})+'\n\n')}catch(_){}
       try{r.write('data: [DONE]\n\n');r.end()}catch(_){}
     }else if(manhuaMulti){
       if(clientGone)return;
       /* Multi-batch gagal sebelum ada chunk: JANGAN fallback ke jalur biasa
          (upMsgs tidak berisi panel — model akan mengarang tanpa gambar). */
       const m2=String(e.message||e);
       console.log('[arkaelrouter] manhua multi-batch gagal total: '+m2.slice(0,120));
       if(sseHeadersSent){try{r.write('data: '+JSON.stringify({error:{message:m2.slice(0,300),type:'router_error'}})+'\n\n')}catch(_){}try{r.write('data: [DONE]\n\n');r.end()}catch(_){}}
       else return r.status(500).json({error:{message:m2.slice(0,300),type:'router_error'}});
     }else{
       if(clientGone)return;
       /* ASMR 18+ Dev: rantai gratis (Gemini/GLM) pasti menolak konten
          dewasa — bila DeepSeek + Mistral gagal, jangan fallback ke
          rantai lama; kembalikan error saja. */
       if(modeName==='asmr18'&&isDevUser){const m2=String(e.message||e);console.log('[arkaelrouter] asmr18 stream gagal total (mythomax+mistral): '+m2.slice(0,120));return r.status(500).json({error:{message:m2.slice(0,300),type:'router_error'}})}
       /* Model Unlimited: Yeta gagal total (semua model Yeta dicoba) -> 502,
          JANGAN fallback ke rantai gratis/AtmoRouter. */
       if(useYeta)return r.status(502).json({error:{message:'Yeta tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}});
       try{
         const res2=free?await aiRouterFree(prompt,false,imgs.list.length?imgs.list:null,callMsgs,mTok,mTO,smartTier?smartTier.tier:null,toolList,toolChoice,voiceCall):await aiRouter(prompt,false,imgs.list.length?imgs.list:null,callMsgs,mTok,mTO,toolList,toolChoice);
         streamVia=res2.via;streamUsage=res2.usage;if(res2.model)usedModel=res2.model;if(res2.toolCalls&&res2.toolCalls.length)onToolDelta(res2.toolCalls.map((c,i)=>({index:i,id:c.id,type:c.type,function:{name:c.function.name,arguments:c.function.arguments}})));
         emitSliced(res2.text,d=>onDelta(d,streamVia,usedModel));
         await resolveHeld();
         if(!streamText&&!streamToolCalls.length)throw new Error('Router: jawaban kosong');
         finishStream();
       }catch(e2){
         const m2=String(e2.message||e2);
         console.log('[arkaelrouter] stream gagal total: '+m2.slice(0,120));
         return r.status(/habis|Kunci gratis/i.test(m2)?429:500).json({error:{message:m2.slice(0,300),type:'router_error'}});
       }
     }
   }
   return;
 }
 if(manhuaMulti){
  /* Episode panjang (non-streaming): narasi multi-batch, hasilnya dipakai
     sebagai jawaban (stitch, bukan request-tunggal). */
  const route={free:!!free,atmoId:(atmoKey()&&atmoId)?atmoId:null};
  const resM=await manhuaNarrateAll(manhuaMulti.panels,manhuaMulti.ctx,manhuaMulti.userText,manhuaMulti.lang,route,{stream:false});
  if(!resM)throw new Error('Manhua multi-batch: tidak ada hasil');
  via=resM.via;text=resM.text;usage=resM.usage;if(resM.model)usedModel=resM.model;
  manhuaExtraUsage=resM.extraUsage;
  console.log('[manhua] multi-batch selesai: '+resM.batches+' batch, '+manhuaMulti.panels.length+' panel'+(resM.failedParts.length?', gagal: '+resM.failedParts.join('; '):''));
 }
 else if(free){/*GRATIS (tanpa kunci / ARKAEL-GRATIS): OpenRouter gratis dulu — jangan sentuh saldo AtmoRouter / kredit OpenAI user*/
  const resF=await aiRouterFree(prompt,false,imgs.list.length?imgs.list:null,callMsgs,mTok,mTO,smartTier?smartTier.tier:null,toolList,toolChoice);via=resF.via;text=resF.text;usage=resF.usage;usedModel=resF.model;toolCalls=resF.toolCalls||null}
 else if(modeName==='asmr18'&&isDevUser){const resA=await asmr18Atmo(prompt,callMsgs,mTok,mTO,toolList,toolChoice);via='atmo';text=resA.text;usage=resA.usage;usedModel=resA.atmoId;chargeModel=resA.model;toolCalls=resA.toolCalls||null}
 else if(useFreeAi){try{const o=await aiOAFull('https://api.free.ai/v1','free','auto',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);via='freeai';text=o.text;usage=o.usage;usedModel='auto';toolCalls=o.toolCalls||null}catch(e){return r.status(502).json({error:{message:'Free.ai tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}}
 else if(useKilo){try{const o=await aiOAFull('https://api.kilo.ai/api/gateway','kilo','kilo-auto/free',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);via='kilo';text=o.text;usage=o.usage;usedModel='kilo-auto/free';toolCalls=o.toolCalls||null}catch(e){return r.status(502).json({error:{message:'Kilo tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}}
 else if(useFlm){try{const o=await aiOAFull('https://flm.stonech.at/v1','flm','auto',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);via='flm';text=o.text;usage=o.usage;usedModel='auto';toolCalls=o.toolCalls||null}catch(e){return r.status(502).json({error:{message:'FLM tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}}
 else if(useInferway){const ik=String(process.env.INFERWAY_API_KEY||'').trim();if(!ik)return r.status(502).json({error:{message:'Kunci Inferway belum dipasang di server (INFERWAY_API_KEY).',type:'router_error'}});try{const o=await aiOAFull('https://api.inferway.ai/v1',ik,'qwen/qwen4-35b-a3b-uncensored',prompt,callMsgs,mTok,Math.max(mTO||0,180000),toolList,toolChoice);via='inferway';text=o.text;usage=o.usage;usedModel='qwen/qwen4-35b-a3b-uncensored';toolCalls=o.toolCalls||null}catch(e){return r.status(502).json({error:{message:'Inferway tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}}
 else if(useYeta){
   /* Model Unlimited: HANYA Yeta + fallback antar-model Yeta — gagal total
      -> 502 langsung, tanpa fallback ke rantai gratis/AtmoRouter. */
   if(!yetaKeys().length)return r.status(502).json({error:{message:'Kunci Yeta belum dipasang di server (YETA_API_KEY).',type:'router_error'}});
   try{const o=await yetaFullChain(yetaStartIdx,prompt,callMsgs,mTok,mTO,toolList,toolChoice);via='yeta';text=o.text;usage=o.usage;usedModel=o.model;toolCalls=o.toolCalls||null}catch(e){console.log('[yeta] gagal total: '+String(e.message).slice(0,120));return r.status(502).json({error:{message:'Yeta tidak dapat dihubungi. '+String(e.message||e).slice(0,200),type:'router_error'}})}
 }
 else if(atmoKey()&&routeAtmoId){for(const rid of atmoRoutesFor(routeAtmoId)){try{const o=await aiOAFull(ATMO_BASE(),atmoKey(),rid,prompt,callMsgs,mTok,mTO,toolList,toolChoice);via='atmo';text=o.text;usage=o.usage;usedModel=rid;toolCalls=o.toolCalls||null;break}catch(e){console.log('[arkaelrouter] atmo '+rid+' gagal: '+String(e.message).slice(0,100))}}if(text===undefined)console.log('[arkaelrouter] atmo semua rute gagal, fallback rantai lama')}
 if(text===undefined&&wantTools&&!free&&!useYeta&&atmoKey()&&routeAtmoId&&routeAtmoId!=='ali/deepseek-v4.1-flash'){try{const o=await aiOAFull(ATMO_BASE(),atmoKey(),'ali/deepseek-v4.1-flash',prompt,callMsgs,mTok,mTO,toolList,toolChoice);via='atmo';text=o.text;usage=o.usage;usedModel='ali/deepseek-v4.1-flash';chargeModel='deepseek-v4.1-flash';toolCalls=o.toolCalls||null;console.log('[arkaelrouter] tools fallback ke deepseek-v4.1-flash')}catch(e){console.log('[arkaelrouter] tools fallback deepseek gagal: '+String(e.message).slice(0,100))}}
 if(text===undefined){const res2=await aiRouter(prompt,false,imgs.list.length?imgs.list:null,callMsgs,mTok,mTO,toolList,toolChoice);via=res2.via;text=res2.text;usage=res2.usage;toolCalls=res2.toolCalls||null}
 /* Penolakan tools secara teks -> retry sekali tool_choice:'required'. */
 if(wantTools&&toolChoice!=='none'&&!toolCalls&&isToolRefusal(text)&&atmoKey()&&routeAtmoId&&!free&&!useYeta&&modeName!=='asmr18'){try{const o=await aiOAFull(ATMO_BASE(),atmoKey(),routeAtmoId,prompt,callMsgs,mTok,mTO,toolList,'required');if(o.toolCalls&&o.toolCalls.length){text=o.text||'';toolCalls=o.toolCalls;via='atmo';usedModel=routeAtmoId;if(o.usage)usage=o.usage;console.log('[toolcall] penolakan tools di-retry required -> tool_calls')}}catch(e){console.log('[toolcall] retry required gagal: '+String(e.message||e).slice(0,100))}}
 const imgTok=imgs.list.length*VISION_TOKENS_PER_IMG;
 let pt=usage?usage.prompt_tokens:Math.ceil(prompt.length/4)+imgTok+toolsTok;
 let tok=usage&&usage.total_tokens?usage.total_tokens:estTokens(prompt,text)+imgTok;
 let ct=usage?usage.completion_tokens:Math.max(0,tok-pt);
 /* Multi-batch: tambah usage semua batch (gambar+segmen) supaya kuota tidak undercharge. */
 if(manhuaExtraUsage){pt+=(manhuaExtraUsage.prompt_tokens||0);ct+=(manhuaExtraUsage.completion_tokens||0);tok+=(manhuaExtraUsage.total_tokens||0)}
 /* Klien sudah pergi (tutup tab di tengah request non-stream): jangan tagih
    dan jangan kirim respons ke socket mati. */
 if(clientGone)return;
 if(free){freeTokCharge(free.ip,free.did,tok);r.set('X-Arkael-Free-Left',String(Math.max(0,free.left-tok)))}
 /* S5: multiplier penuh hanya bila AtmoRouter yang melayani; bila rantai fallback (gratis) yang melayani, tagih 1x. Unlimited (via yeta) tidak ditagih sama sekali. */
 if(pro&&pro.ai&&app.locals.aiCharge&&via!=='yeta'){const left=app.locals.aiCharge(auth,via==='atmo'?chargeModel:'arkael-ai',tok);r.set('X-Arkael-Tokens-Left',String(left))}
 r.set('X-Arkael-Via',via);r.set('X-Arkael-Model',usedModel);if(tradeMode)r.set('X-Arkael-Trade','1');if(codingMode)r.set('X-Arkael-Mode','coding');if(gtaMode)r.set('X-Arkael-Mode','gta');if(makalahMode)r.set('X-Arkael-Mode','makalah');if(agamaMode)r.set('X-Arkael-Mode','agama');if(modeName==='manhua')r.set('X-Arkael-Mode','manhua');if(modeName==='trending')r.set('X-Arkael-Mode','trending');if(modeName==='asmr18')r.set('X-Arkael-Mode','asmr18');if(pro)r.set('X-Arkael-Pro','1');
 /* Panel manhua dikirim balik sebagai field `panels` (data URL) supaya klien
    web menampilkannya di chat. Narasi di choices tetap murni teks; klien API
    eksternal mengabaikan field ini. */
 const resp={id:'arkael-'+id(),object:'chat.completion',created:Math.floor(Date.now()/1000),model,choices:[{index:0,message:{role:'assistant',content:text||null,...(toolCalls?{tool_calls:toolCalls}:{})},finish_reason:toolCalls?'tool_calls':'stop'}],usage:{prompt_tokens:pt,completion_tokens:ct,total_tokens:tok}};
 if(manhuaPanels&&manhuaPanels.length)resp.panels=manhuaPanels.map(im=>'data:'+im.mime+';base64,'+im.data);
 /* Episode berikutnya (tombol Lanjut): selalu disertakan di mode Manhua
    (objek atau null) supaya klien tahu kapan tombol harus hilang. */
 if(modeName==='manhua')resp.nextEpisode=manhuaNext;
 r.json(resp);
}catch(e){const m=String(e.message||e);console.log('[arkaelrouter] gagal: '+m.slice(0,120));r.status(/habis|Kunci gratis/i.test(m)?429:500).json({error:{message:m.slice(0,300),type:'router_error'}})}};
app.post('/v1/chat/completions',chatCompletionsHandler);
/* OpenAI Responses API (POST /v1/responses) — adapter ke handler chat
   completions yang sama, supaya klien yang memakai Responses API
   (mis. Locus, error pembeli 24 Des 2026: Cannot POST /v1/responses)
   bisa memakai Arkael AI. Auth/kuota/tagihan tetap jalur chat biasa. */
app.use('/v1/responses',express.json({limit:'5mb'}));
app.post('/v1/responses',async(q,r)=>{
 const b=q.body||{},model=String(b.model||'arkael-ai'),wantStream=!!b.stream;
 const msgs=[];
 if(b.instructions)msgs.push({role:'system',content:String(b.instructions)});
 const inp=b.input;
 if(typeof inp==='string')msgs.push({role:'user',content:inp});
 else if(Array.isArray(inp))for(const it of inp){
  if(!it||typeof it!=='object')continue;
  if(it.type==='function_call_output'){msgs.push({role:'tool',tool_call_id:String(it.call_id||''),content:typeof it.output==='string'?it.output:JSON.stringify(it.output||'')});continue}
  if(it.type==='function_call'){msgs.push({role:'assistant',content:null,tool_calls:[{id:String(it.call_id||it.id||''),type:'function',function:{name:String(it.name||''),arguments:String(it.arguments||'{}')}}]});continue}
  const role=['system','developer','user','assistant'].includes(it.role)?(it.role==='developer'?'system':it.role):'user';
  let content=it.content;
  if(Array.isArray(content))content=content.map(c=>{
   if(!c||typeof c!=='object')return{type:'text',text:String(c||'')};
   if(c.type==='input_text'||c.type==='output_text'||c.type==='text')return{type:'text',text:String(c.text||'')};
   if(c.type==='input_image')return{type:'image_url',image_url:{url:String(c.image_url||'')}};
   return{type:'text',text:String(c.text||'')};
  });
  msgs.push({role,content});
 }
 if(!msgs.length)return r.status(400).json({error:{message:'input kosong',type:'invalid_request'}});
 const tools=Array.isArray(b.tools)?b.tools.filter(t=>t&&t.type==='function').map(t=>({type:'function',function:{name:t.name,description:t.description||'',parameters:t.parameters||{type:'object',properties:{}}}})):undefined;
 let toolChoice=b.tool_choice;
 if(toolChoice&&typeof toolChoice==='object'&&toolChoice.type==='function')toolChoice={type:'function',function:{name:toolChoice.name}};
 const chatBody={model,messages:msgs,stream:wantStream,...(tools&&tools.length?{tools}:{}),...(toolChoice!==undefined?{tool_choice:toolChoice}:{}),...(b.max_output_tokens?{max_tokens:b.max_output_tokens}:{}),...(b.temperature!==undefined?{temperature:b.temperature}:{})};
 const respId='resp_'+id(),msgId='msg_'+id();
 let status=200,jsonBody=null,buf='',textOut='',toolAcc={},usage=null,sentHead=false,seq=0;
 const emit=(type,obj)=>{r.write('data: '+JSON.stringify({type,sequence_number:seq++,...obj})+'\n\n')};
 const head=()=>{if(sentHead)return;sentHead=true;r.set('Content-Type','text/event-stream');r.set('Cache-Control','no-cache');
  emit('response.created',{response:{id:respId,object:'response',status:'in_progress',model,output:[]}});
  emit('response.output_item.added',{output_index:0,item:{id:msgId,type:'message',role:'assistant',status:'in_progress',content:[]}});
  emit('response.content_part.added',{item_id:msgId,output_index:0,content_index:0,part:{type:'output_text',text:''}})};
 const onSseLine=line=>{
  if(!line.startsWith('data:'))return;const data=line.slice(5).trim();if(!data||data==='[DONE]')return;
  let j;try{j=JSON.parse(data)}catch(e){return}
  if(j.error){if(wantStream){head();emit('error',{message:String(j.error.message||'error')})}else jsonBody=j;return}
  if(j.usage)usage=j.usage;
  const d=j.choices&&j.choices[0]&&j.choices[0].delta;if(!d)return;
  if(d.content){textOut+=d.content;if(wantStream){head();emit('response.output_text.delta',{item_id:msgId,output_index:0,content_index:0,delta:d.content})}}
  if(Array.isArray(d.tool_calls))for(const tc of d.tool_calls){const i=tc.index||0;toolAcc[i]=toolAcc[i]||{id:'',name:'',arguments:''};if(tc.id)toolAcc[i].id=tc.id;if(tc.function){if(tc.function.name)toolAcc[i].name+=tc.function.name;if(tc.function.arguments)toolAcc[i].arguments+=tc.function.arguments}}
 };
 const fakeRes={
  status(c){status=c;return this},
  set(k,v){try{r.set(k,v)}catch(e){}return this},
  setHeader(k,v){try{r.set(k,v)}catch(e){}return this},
  on(ev,fn){try{r.on(ev,fn)}catch(e){}return this},
  json(o){jsonBody=o;return this},
  write(chunk){buf+=String(chunk);let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);onSseLine(line.trim())}return true},
  end(){if(buf.trim())onSseLine(buf.trim());buf=''}
 };
 const fakeReq=Object.create(q);fakeReq.body=chatBody;
 await chatCompletionsHandler(fakeReq,fakeRes);
 if(jsonBody&&jsonBody.error)return r.status(status===200?500:status).json(jsonBody);
 if(!wantStream){
  const m=jsonBody&&jsonBody.choices&&jsonBody.choices[0]&&jsonBody.choices[0].message||{};
  const output=[];
  if(m.content)output.push({id:msgId,type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:String(m.content)}]});
  for(const tc of(m.tool_calls||[]))output.push({id:'fc_'+id(),type:'function_call',call_id:tc.id,name:tc.function&&tc.function.name||'',arguments:tc.function&&tc.function.arguments||'{}',status:'completed'});
  const u=jsonBody&&jsonBody.usage||{};
  return r.json({id:respId,object:'response',created_at:Math.floor(Date.now()/1000),status:'completed',model,output,output_text:String(m.content||''),usage:{input_tokens:u.prompt_tokens||0,output_tokens:u.completion_tokens||0,total_tokens:u.total_tokens||0}});
 }
 head();
 const output=[{id:msgId,type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:textOut}]}];
 emit('response.output_text.done',{item_id:msgId,output_index:0,content_index:0,text:textOut});
 emit('response.content_part.done',{item_id:msgId,output_index:0,content_index:0,part:{type:'output_text',text:textOut}});
 emit('response.output_item.done',{output_index:0,item:output[0]});
 let oi=1;
 for(const k of Object.keys(toolAcc).sort()){const tc=toolAcc[k];const item={id:'fc_'+id(),type:'function_call',call_id:tc.id||('call_'+id()),name:tc.name,arguments:tc.arguments||'{}',status:'completed'};output.push(item);
  emit('response.output_item.added',{output_index:oi,item:{...item,status:'in_progress',arguments:''}});
  emit('response.function_call_arguments.delta',{item_id:item.id,output_index:oi,delta:item.arguments});
  emit('response.function_call_arguments.done',{item_id:item.id,output_index:oi,arguments:item.arguments});
  emit('response.output_item.done',{output_index:oi,item});oi++}
 const u=usage||{};
 emit('response.completed',{response:{id:respId,object:'response',status:'completed',model,output,usage:{input_tokens:u.prompt_tokens||0,output_tokens:u.completion_tokens||0,total_tokens:u.total_tokens||0}}});
 r.end();
});
/* Suara AI (Microsoft Edge Neural, gratis, tanpa billing): POST /api/tts {text, voice?}
   Dipakai tombol speaker di Chat AI — membacakan jawaban AI. Bukan untuk render.
   Rate limit: 20/menit/IP. Teks maks 2000 karakter. Suara hanya id-ID (Ardi cowok / Gadis cewek). */
const {edgeTTS:edgeSpeak,VOICES:TTS_VOICES}=require('./edge-tts');
/* Suara kustom developer (voice-upload.js): upload MP3 / YouTube -> Fish Audio
   clone. Endpoint dev-only di /api/dev/voice/*; TTS suara kustom lewat
   /api/tts {voice:'custom'} (atau 'custom:<id>'). Tanpa FISH_AUDIO_API_KEY,
   upload tetap tersimpan tapi TTS custom fallback ke Ardi/Gadis. */
const devVoice=require('./voice-upload');
devVoice.registerDevVoice(app,{chatIp});
devVoice.registerProVoice(app,{chatIp});
/* Avatar AI kustom (Dev): foto avatar di kepala chat, diatur developer
   lewat POST /api/dev/ai-avatar; GET /ai-avatar.png menyajikan foto itu
   atau logo default (logo.png) bila belum ada. */
devVoice.registerAiAvatar(app,{chatIp, defaultLogo: path.join(AI_DIR, 'logo.png')});
const TTSH={};
const ttsLim=q=>{const ip=chatIp(q),n=Date.now();TTSH[ip]=(TTSH[ip]||[]).filter(t=>n-t<6e4);if(TTSH[ip].length>=20)return false;TTSH[ip].push(n);return true};
app.post('/api/tts',async(q,r)=>{try{
 if(!ttsLim(q))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
 const b=q.body||{};
 let text=String(b.text||'').trim().replace(/\s+/g,' ');
 if(!text)return r.status(400).json({error:'Teks kosong.'});
 if(text.length>2000)return r.status(400).json({error:'Teks terlalu panjang (maks 2000 karakter).'});
 // Bersihkan markdown/URL supaya enak didengar, bukan dibaca mentah.
 text=text.replace(/https?:\/\/\S+/g,' tautan ').replace(/[*_`#>\[\]()]/g,'').replace(/\n+/g,' ').slice(0,2000);
 const voice=TTS_VOICES[String(b.voice||'').toLowerCase()]||undefined;
 const rate=String(b.rate||'').toLowerCase();
 /* Suara kustom (dev-only): voice 'custom' = suara aktif pilihan dev,
    'custom:<id>' = suara tertentu. Body boleh membawa fishKey (kunci Fish
    manual Dev dari browser) — diutamakan atas kunci env server; kunci
    ditolak -> fallback + header X-Arkael-Voice-Fallback: fish-key-rejected.
    Tanpa key Fish / gagal Fish -> fallback ke Edge bawaan (Ardi/Gadis)
    supaya Dengarkan/Nelpon tetap bunyi; alasan fallback dikirim lewat
    header X-Arkael-Voice-Fallback. Non-dev yang meminta suara kustom
    diam-diam dapat suara bawaan. */
 let mp3=null,usedCustom=null,fallbackNote='';
 const custom=devVoice.resolveCustom(String(b.voice||''));
 if(custom){
   let isDev=false;
   try{isDev=!!(app.locals.chatAuth&&app.locals.chatAuth(q).dev)}catch(e){}
   if(!isDev){console.log('[tts] suara kustom diminta non-dev, fallback bawaan')}
   else{
     const fk=String(b.fishKey||'').trim();
     try{mp3=await devVoice.speakCustom(text,custom,fk);usedCustom=custom.id}
     catch(e){fallbackNote=(e&&e.fishKeyRejected)?'fish-key-rejected':(e&&e.needKey)?'fish-key-missing':'fish-error';console.log('[tts] custom fallback ('+fallbackNote+'): '+String(e.message||e).slice(0,120))}
   }
 }
 if(fallbackNote)r.set('X-Arkael-Voice-Fallback',fallbackNote);
 if(!mp3)mp3=await edgeSpeak(text,voice,rate);
 r.set('Content-Type','audio/mpeg');r.set('Cache-Control','no-store');
 if(usedCustom)r.set('X-Arkael-Voice','custom:'+usedCustom);
 r.send(mp3);
}catch(e){const m=String(e.message||e);console.log('[tts] gagal: '+m.slice(0,120));r.status(/Terlalu sering/i.test(m)?429:502).json({error:m.slice(0,300)})}});
/*===== ROUTER KUSTOM (BYOK) — teruskan chat ke router AI lain =====
  POST /api/custom-chat {base, key, model, messages, stream?}
  Web Arkael AI memanggil endpoint ini (relative path, origin sama) bila
  user mengisi Router Kustom di pengaturan — mis. KamiHub
  (https://kamihub.my.id/v1) + key KamiHub sendiri.
  Kenapa lewat server, bukan langsung dari browser: endpoint chat router
  lain (mis. KamiHub) tidak menjawab OPTIONS preflight dengan header CORS
  (dicek live 4 Des 2026: OPTIONS ke /v1/chat/completions dibalas 401 tanpa
  header CORS), jadi fetch langsung dari browser diblokir; server-to-server
  tidak kena CORS.
  Keamanan: base WAJIB https + host publik (linkHostIsPublic, dicek ulang
  tiap hop redirect, maks 5 hop — pola yang sama seperti fetchPublicFollow,
  jadi tidak bisa dipakai untuk SSRF ke IP privat/loopback/metadata);
  key HANYA dipakai untuk meneruskan permintaan, tidak disimpan, tidak
  dicatat di log; tidak ada kuota/paket Arkael yang dipotong. Rate limit
  30/menit/IP supaya endpoint ini tidak disalahgunakan sebagai proxy terbuka. */
const CUSTH={};
const custLim=q=>{const ip=chatIp(q),n=Date.now();CUSTH[ip]=(CUSTH[ip]||[]).filter(t=>n-t<6e4);if(CUSTH[ip].length>=30)return false;CUSTH[ip].push(n);return true};
app.post('/api/custom-chat',async(q,r)=>{try{
 if(!custLim(q))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
 const b=q.body||{};
 const base=String(b.base||'').trim().replace(/\/+$/,'');
 const key=String(b.key||'').trim();
 const model=String(b.model||'').trim();
 const msgs=Array.isArray(b.messages)?b.messages:null;
 const stream=b.stream!==false;
 const custMode=String(b.mode||'').toLowerCase();
 if(!base||!key||!model||!msgs||!msgs.length)return r.status(400).json({error:'base, key, model, dan messages wajib diisi.'});
 if(key.length>500||model.length>200)return r.status(400).json({error:'key/model terlalu panjang.'});
 if(msgs.length>100)return r.status(400).json({error:'Terlalu banyak pesan (maks 100).'});
 for(const m of msgs){if(!m||typeof m!=='object'||['system','user','assistant'].indexOf(m.role)<0||typeof m.content!=='string'||!m.content)return r.status(400).json({error:'Format messages tidak valid.'});}
 /* ASMR 18+ lewat router kustom: KHUSUS Dev dengan token manual sendiri
    (mis. key Yeta pribadi saat key server habis saldo). Wajib auth Dev
    (cookie ac_dev / Bearer kunci Dev, dicek chatAuth pay.js); prompt
    ASMR dipasang di server menggantikan system dari klien, jadi mode
    ini tidak bisa dibuka non-Dev dan prompt tidak bocor ke frontend.
    Key router tetap hanya diteruskan, tidak disimpan/log. */
 let fwdMsgs=msgs;
 if(custMode==='asmr18'){
   let devOk=false;try{devOk=!!(app.locals.chatAuth&&app.locals.chatAuth(q).dev)}catch(e){}
   if(!devOk)return r.status(403).json({error:'Agen ASMR 18+ hanya untuk developer.'});
   fwdMsgs=[{role:'system',content:asmr18Prompt()}].concat(msgs.filter(m=>m.role!=='system'));
   console.log('[asmr18] router kustom manual Dev -> '+model);
 }
 let u;try{u=new URL(base)}catch(e){return r.status(400).json({error:'Base URL tidak valid.'})}
 if(u.protocol!=='https:')return r.status(400).json({error:'Base URL harus https.'});
 if(u.username||u.password)return r.status(400).json({error:'Base URL tidak boleh berisi kredensial.'});
 // Teruskan ke {base}/chat/completions dengan validasi host publik di
 // setiap hop redirect (SSRF) — 307/308 dan 301/302/303 diikuti ulang
 // dengan POST yang sama.
 let cur=u.toString().replace(/\/+$/,'')+'/chat/completions';
 let up=null;
 for(let hop=0;hop<=5;hop++){
   let uu;try{uu=new URL(cur)}catch(e){return r.status(400).json({error:'Base URL tidak valid.'})}
   if(uu.protocol!=='https:')return r.status(400).json({error:'Base URL harus https.'});
   if(!(await linkHostIsPublic(uu.hostname)))return r.status(400).json({error:'Host router tidak dapat dijangkau.'});
   try{up=await fetch(cur,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify(custMode==='asmr18'?{model,messages:fwdMsgs,stream,max_tokens:300}:{model,messages:fwdMsgs,stream}),signal:AbortSignal.timeout(120000),redirect:'manual'})}
   catch(e){return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}
   if([301,302,303,307,308].indexOf(up.status)>=0){
     if(up.body&&up.body.cancel){try{await up.body.cancel()}catch(e){}}
     const loc=up.headers.get('location');
     if(!loc||hop>=5)return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'});
     try{cur=new URL(loc,cur).toString()}catch(e){return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}
     continue;
   }
   break;
 }
 if(!up)return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'});
 const ct=String(up.headers.get('content-type')||'').toLowerCase();
 if(ct.indexOf('text/event-stream')!==-1){
   r.status(up.status);
   r.set('Content-Type','text/event-stream');
   r.set('Cache-Control','no-cache');
   r.set('X-Accel-Buffering','no');
   if(up.body&&typeof up.body.getReader==='function'){
     const reader=up.body.getReader();
     try{for(;;){const rd=await reader.read();if(rd.done)break;if(rd.value&&rd.value.length){if(!r.write(rd.value))await new Promise(ok=>r.once('drain',ok));}}}catch(e){}
     finally{try{reader.releaseLock()}catch(e){}}
   }
   r.end();
   return;
 }
 const txt=await up.text().catch(()=> '');
 r.status(up.status);
 try{r.set('Content-Type',ct||'application/json')}catch(e){}
 r.send(txt);
}catch(e){const m=String(e.message||e);console.log('[custom-chat] gagal: '+m.slice(0,120));if(!r.headersSent)r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}});
/*===== DAFTAR MODEL ROUTER KUSTOM (BYOK) — Fetch Model otomatis =====
  POST /api/custom-models {base, key} -> {models:[{id, owned_by}]}
  Dipakai fitur Fetch Model di pengaturan web: user cukup isi token +
  base URL, daftar model diambil otomatis lalu dipilih dari dropdown —
  tanpa ketik ID model manual (mis. KamiHub: 1 key = banyak model).
  Keamanan sama seperti /api/custom-chat: base WAJIB https + host publik
  (linkHostIsPublic dicek ulang tiap hop redirect, maks 5 hop, jadi tidak
  bisa dipakai untuk SSRF ke IP privat/loopback/metadata); key HANYA
  dipakai untuk memanggil {base}/v1/models, tidak disimpan, tidak
  dicatat di log. Rate limit sama (custLim, 30/menit/IP). Timeout 15 dtk. */
app.post('/api/custom-models',async(q,r)=>{try{
 if(!custLim(q))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
 const b=q.body||{};
 const base=String(b.base||'').trim().replace(/\/+$/,'');
 const key=String(b.key||'').trim();
 if(!base||!key)return r.status(400).json({error:'base dan key wajib diisi.'});
 if(key.length>500)return r.status(400).json({error:'key terlalu panjang.'});
 let u;try{u=new URL(base)}catch(e){return r.status(400).json({error:'Base URL tidak valid.'})}
 if(u.protocol!=='https:')return r.status(400).json({error:'Base URL harus https.'});
 if(u.username||u.password)return r.status(400).json({error:'Base URL tidak boleh berisi kredensial.'});
 // Base umumnya sudah berakhiran /v1 (mis. https://kamihub.my.id/v1) —
 // jadi tambahkan /models saja; bila base tanpa /v1, tambahkan /v1/models.
 const _root=u.toString().replace(/\/+$/,'');
 let cur=(_root.endsWith('/v1')?_root:_root+'/v1')+'/models';
 let up=null;
 for(let hop=0;hop<=5;hop++){
   let uu;try{uu=new URL(cur)}catch(e){return r.status(400).json({error:'Base URL tidak valid.'})}
   if(uu.protocol!=='https:')return r.status(400).json({error:'Base URL harus https.'});
   if(!(await linkHostIsPublic(uu.hostname)))return r.status(400).json({error:'Host router tidak dapat dijangkau.'});
   try{up=await fetch(cur,{method:'GET',headers:{'Accept':'application/json','Authorization':'Bearer '+key},signal:AbortSignal.timeout(15000),redirect:'manual'})}
   catch(e){return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}
   if([301,302,303,307,308].indexOf(up.status)>=0){
     if(up.body&&up.body.cancel){try{await up.body.cancel()}catch(e){}}
     const loc=up.headers.get('location');
     if(!loc||hop>=5)return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'});
     try{cur=new URL(loc,cur).toString()}catch(e){return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}
     continue;
   }
   break;
 }
 if(!up)return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'});
 if(up.status===401||up.status===403)return r.status(401).json({error:'API key ditolak router.'});
 if(!up.ok)return r.status(502).json({error:'Router kustom tidak dapat dihubungi.'});
 let data;try{data=await up.json()}catch(e){return r.status(502).json({error:'Respons router tidak dapat dibaca.'})}
 const list=Array.isArray(data&&data.data)?data.data:[];
 const models=[];
 for(const m of list){
   const id=m&&typeof m.id==='string'?m.id.trim():'';
   if(!id||id.length>200)continue;
   const o={id};
   if(m&&typeof m.owned_by==='string'&&m.owned_by)o.owned_by=m.owned_by.slice(0,100);
   models.push(o);
   if(models.length>=500)break;
 }
 r.json({models});
}catch(e){const m=String(e.message||e);console.log('[custom-models] gagal: '+m.slice(0,120));if(!r.headersSent)r.status(502).json({error:'Router kustom tidak dapat dihubungi.'})}});
/*===== HARGA LIVE UNTUK MONITOR TRADING =====
  GET /api/price?symbol=EURUSD -> {symbol, price, ts}
  Dipakai panel Monitor Trading di Agen Trading: harga berjalan tiap
  posisi terbuka supaya P/L mengambang ter-update. Sumber: Yahoo
  Finance chart API (gratis, tanpa key) lewat fetchPublicFollow
  (SSRF guard, redirect divalidasi tiap hop). Cache 10 detik per
  simbol + rate limit 60/menit/IP supaya tidak membanjiri Yahoo.
  Bila Yahoo gagal/429 → 502 dengan pesan jelas, klien menampilkan
  "—" untuk P/L. Simbol forex "EURUSD" -> "EURUSD=X", emas XAUUSD ->
  kontrak berjangka "GC=F", perak XAGUSD -> "SI=F", kripto "BTCUSD" ->
  "BTC-USD"; simbol yang sudah format Yahoo (mis. BBCA.JK) diteruskan
  apa adanya (charset dibatasi). */
const PRICE_CACHE={};
const PRICEH={};
const priceLim=q=>{const ip=chatIp(q),n=Date.now();PRICEH[ip]=(PRICEH[ip]||[]).filter(t=>n-t<6e4);if(PRICEH[ip].length>=60)return false;PRICEH[ip].push(n);return true};
function priceYahooSymbol(sym){
  sym=String(sym||'').trim().toUpperCase();
  if(!/^[A-Z0-9.\-=^]{1,20}$/.test(sym))return null;
  if(sym==='XAUUSD')return 'GC=F';
  if(sym==='XAGUSD')return 'SI=F';
  if(/^(BTC|ETH|SOL|XRP|DOGE|LTC|ADA|BNB)USD$/.test(sym))return sym.slice(0,3)+'-USD';
  if(/^[A-Z]{3}USD$/.test(sym))return sym+'=X';
  if(/^USD[A-Z]{3}$/.test(sym))return sym+'=X';
  if(/^[A-Z]{3}[A-Z]{3}$/.test(sym))return sym+'=X';
  return sym;
}
app.get('/api/price',async(q,r)=>{try{
 if(!priceLim(q))return r.status(429).json({error:'Terlalu sering, tunggu sebentar.'});
 const raw=String(q.query.symbol||'').trim().toUpperCase();
 if(!raw)return r.status(400).json({error:'symbol wajib diisi.'});
 if(raw.length>20)return r.status(400).json({error:'symbol terlalu panjang.'});
 const ysym=priceYahooSymbol(raw);
 if(!ysym)return r.status(400).json({error:'symbol tidak valid.'});
 const now=Date.now();
 const c=PRICE_CACHE[ysym];
 if(c&&now-c.ts<10000)return r.json({symbol:raw,price:c.price,ts:c.ts});
 const f=await fetchPublicFollow('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(ysym),{timeoutMs:8000,headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36','Accept':'application/json'}});
 if(f.error)return r.status(502).json({error:'Harga tidak dapat diambil.'});
 const res=f.res;
 if(!res.ok)return r.status(502).json({error:'Harga tidak dapat diambil.'});
 let data;try{data=await res.json()}catch(e){return r.status(502).json({error:'Harga tidak dapat dibaca.'})}
 const meta=data&&data.chart&&data.chart.result&&data.chart.result[0]&&data.chart.result[0].meta;
 const price=meta&&typeof meta.regularMarketPrice==='number'?meta.regularMarketPrice:null;
 if(price==null||!(price>0))return r.status(502).json({error:'Harga tidak tersedia untuk simbol ini.'});
 PRICE_CACHE[ysym]={price:price,ts:now};
 r.json({symbol:raw,price:price,ts:now});
}catch(e){console.log('[price] gagal: '+String(e.message||e).slice(0,120));if(!r.headersSent)r.status(502).json({error:'Harga tidak dapat diambil.'})}});
/*===== GAMBAR AI (Pollinations, gratis, tanpa key) =====
  POST /api/image {prompt} -> {ok, url, prompt}
  Gambar TIDAK memotong kuota token (gratis via Pollinations).
  Rate limit: 5/menit/IP. Server mengunduh gambar dari Pollinations
  lewat IP VPS (bukan IP HP user yang dishare operator — Pollinations
  membatasi 1 gambar/45 detik per IP, jadi kalau browser user yang
  fetch langsung, user selalu dapat gambar "Busy" yang sama) + retry
  bila Pollinations sibuk (402/503, tunggu sesuai "Retry after").
  Gambar dikembalikan sebagai data URL supaya browser tidak pernah
  fetch ke Pollinations langsung. Kalau tetap sibuk setelah retry,
  kembalikan 503 supaya klien tampilkan pesan "coba lagi", bukan
  gambar palsu. Bukan video. */
const IMGH={};
const imgLim=q=>{const ip=chatIp(q),n=Date.now();IMGH[ip]=(IMGH[ip]||[]).filter(t=>n-t<6e4);if(IMGH[ip].length>=5)return false;IMGH[ip].push(n);return true};
const imgSleep=ms=>new Promise(ok=>setTimeout(ok,ms));
async function fetchPollImage(prompt){
  for(let a=0;a<3;a++){
    const seed=Math.floor(Math.random()*1000000);
    const url='https://image.pollinations.ai/prompt/'+encodeURIComponent(prompt)+'?width=1024&height=1024&model=flux&nologo=true&seed='+seed;
    try{
      const ctl=new AbortController();const to=setTimeout(()=>ctl.abort(),60000);
      let res;try{res=await fetch(url,{signal:ctl.signal,headers:{'User-Agent':'ArkaelAI/1.0'}})}finally{clearTimeout(to)}
      const ct=String(res.headers.get('content-type')||'');
      if(res.ok&&ct.indexOf('image/')===0){
        const buf=Buffer.from(await res.arrayBuffer());
        if(buf.length<5000)throw new Error('gambar terlalu kecil');
        const ext=ct.indexOf('png')>=0?'png':ct.indexOf('webp')>=0?'webp':'jpeg';
        return 'data:image/'+ext+';base64,'+buf.toString('base64');
      }
      let wait=8000;
      try{const j=await res.json();const m=String((j&&j.error&&j.error.message)||'');const mm=m.match(/Retry after (\d+)s/i);if(mm)wait=Math.min(50000,parseInt(mm[1],10)*1000+1000)}catch(e){}
      if(a<2)await imgSleep(wait);else return null;
    }catch(e){
      if(a<2){await imgSleep(5000);continue}return null;
    }
  }
  return null;
}
app.post('/api/image',async(q,r)=>{try{
 if(!imgLim(q))return r.status(429).json({error:'Terlalu sering membuat gambar, tunggu sebentar (maks 5 gambar/menit).'});
 const b=q.body||{};
 const prompt=String(b.prompt||'').trim().replace(/\s+/g,' ');
 if(!prompt)return r.status(400).json({error:'Prompt gambar kosong.'});
 if(prompt.length>500)return r.status(400).json({error:'Prompt gambar terlalu panjang (maks 500 karakter).'});
 const dataUrl=await fetchPollImage(prompt);
 if(!dataUrl)return r.status(503).json({error:'Layanan gambar sedang penuh, coba lagi sebentar.'});
 r.json({ok:true,url:dataUrl,prompt});
}catch(e){const m=String(e.message||e);console.log('[image] gagal: '+m.slice(0,120));r.status(500).json({error:m.slice(0,300)})}});
/*===== ZIP: buka lampiran .zip dari chat — ambil .txt/.md + maks 2 gambar =====
  Aman: isi zip TIDAK PERNAH ditulis ke disk; dibaca per file ke stdout
  (python3 zipfile dulu, fallback `unzip -p`). Nama file divalidasi (tolak
  path absolut / ..). Batas: zip maks 500 MB, total isi maks 500 MB, maks 5000 file. */
const zipRun=(cmd,args)=>new Promise((ok,no)=>{execFile(cmd,args,{maxBuffer:510*1024*1024,encoding:'buffer',timeout:15000},(e,so,se)=>{if(e)return no(new Error(String((se&&se.toString())||e.message).slice(0,200)));ok(so)})});
const ZIP_LIST_PY="import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([{'name':i.filename,'size':i.file_size} for i in z.infolist()]))";
const ZIP_READ_PY="import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);sys.stdout.buffer.write(z.read(sys.argv[2]))";
async function zipList(zf){try{const out=await zipRun('python3',['-c',ZIP_LIST_PY,zf]);return JSON.parse(out.toString('utf8'))}catch(e){if(/BadZipFile|not a zip/i.test(String(e.message)))throw new Error('File ZIP rusak atau tidak valid.');const out=await zipRun('unzip',['-l',zf]);const list=[];for(const ln of out.toString('utf8').split('\n')){const m=ln.match(/^\s*(\d+)\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+(.+)$/)||ln.match(/^\s*(\d+)\s+\d{2}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+(.+)$/);if(m)list.push({name:m[2].trim(),size:+m[1]})}if(!list.length)throw new Error('ZIP tidak bisa dibaca (python3/unzip tidak tersedia di server).');return list}}
async function zipRead(zf,name){try{return await zipRun('python3',['-c',ZIP_READ_PY,zf,name])}catch(e){return await zipRun('unzip',['-p',zf,name])}}
async function zipExtract(buf){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arkael-zip-'));
 const zf=path.join(dir,'a.zip');
 try{
  fs.writeFileSync(zf,buf);
  const list=await zipList(zf);
  if(!list.length)throw new Error('ZIP kosong.');
  if(list.length>5000)throw new Error('ZIP berisi terlalu banyak file (maks 5000).');
  for(const f of list){if(String(f.name).startsWith('/')||String(f.name).split('/').includes('..'))throw new Error('ZIP berisi nama file yang tidak aman.')}
  const total=list.reduce((a,b)=>a+(+b.size||0),0);
  if(total>500*1024*1024)throw new Error('Total isi ZIP melebihi 500 MB.');
  const texts=[],images=[],files=[],skipped=[],binaries=[];
  /* File teks/kode: termasuk source mod GTA (.cpp/.h/.smali/.ini/.cfg/.lua/.cs,
     Android.mk, module.prop) — sebelumnya ZIP source mod ditolak karena
     daftar ekstensinya sempit (30 Des 2026). Urutan baca diprioritaskan:
     file build/README/main dulu, supaya 10 file pertama yang terbaca adalah
     yang paling penting. */
  const ZIP_TXT=/\.(txt|md|js|ts|jsx|tsx|py|html|htm|css|scss|less|json|xml|log|c|h|cpp|hpp|cc|cxx|hh|hxx|java|kt|php|cs|go|rb|rs|sh|sql|yml|yaml|toml|vue|svelte|swift|pl|r|lua|dart|ini|cfg|conf|smali|mk|prop|gradle|properties|s|asm|inc|def|meta|plist|pro)$/i;
  const ZIP_BIN=/\.(so|asi|dll|oiv|rpf|ytd|ydd|yft|ydr|ybn|ymap|ytyp|awc|dat|bin|dex|arsc)$/i;
  const zipPrio=name=>{
   const base=name.split('/').pop().toLowerCase();
   if(/^(android\.mk|application\.mk|cmakelists\.txt|makefile|module\.prop|readme(\..*)?)$/.test(base))return 0;
   if(/^(main|plugin|mod|entry|jni|native)\./.test(base))return 1;
   if(/\.(cpp|cc|cxx|c|java|kt|smali|cs|lua|js|ts|py|php)$/i.test(base))return 2;
   if(/\.(h|hpp|hh|hxx)$/i.test(base))return 3;
   if(ZIP_TXT.test(base))return 4;
   if(/\.(jpe?g|png|webp)$/i.test(base))return 5;
   return 6;
  };
  for(const f of list)files.push(String(f.name));
  const entries=list.filter(f=>!/\/$/.test(String(f.name))).slice().sort((a,b)=>zipPrio(String(a.name))-zipPrio(String(b.name)));
  for(const f of entries){
   const name=String(f.name);
   if(ZIP_TXT.test(name)||/(^|\/)makefile$/i.test(name)){
    if(texts.length>=10){skipped.push({name,reason:'maks 10 file teks per ZIP'});continue}
    const data=await zipRead(zf,name);
    texts.push({name,text:data.toString('utf8').slice(0,20000),truncated:data.length>20000});
   }else if(/\.(jpe?g|png|webp)$/i.test(name)){
    if(images.length>=2){skipped.push({name,reason:'maks 2 gambar per ZIP'});continue}
    if((+f.size||0)>800*1024){skipped.push({name,reason:'gambar lebih dari 800 KB, dilewati'});continue}
    const data=await zipRead(zf,name);
    const ext=name.split('.').pop().toLowerCase().replace('jpg','jpeg');
    images.push({name,dataUrl:'data:image/'+ext+';base64,'+data.toString('base64')});
   }else if(ZIP_BIN.test(name)){
    let note='';
    if(/\.(so|asi|dll)$/i.test(name)&&(+f.size||0)<=32*1024*1024){
     try{
      const head=await zipRead(zf,name);
      if(head.length>=20&&head[0]===0x7f&&head.toString('latin1',1,4)==='ELF'){
       const mach=head[5]===2?head.readUInt16BE(18):head.readUInt16LE(18);
       const arch={183:'arm64 (AArch64)',40:'ARM 32-bit',62:'x86-64',3:'x86 32-bit'}[mach]||('mesin ELF '+mach);
       note=' — ELF '+(head[4]===2?'64-bit':'32-bit')+', '+arch;
      }else if(head.length>=2&&head.toString('latin1',0,2)==='MZ')note=' — file PE Windows (.dll/.asi)';
     }catch(e){}
    }
    binaries.push({name,size:+f.size||0,note});
   }
  }
  /* ZIP hanya berisi file biner mod (.so/.asi/.rpf/dll.): jangan ditolak —
     kirim daftar isinya sebagai teks supaya agen bisa membahasnya dan
     meminta source bila perlu dibuat ulang (30 Des 2026). */
  if(!texts.length&&!images.length&&entries.length){
   const lines=entries.slice(0,200).map(f=>{
    const b=binaries.find(x=>x.name===String(f.name));
    return '- '+f.name+' ('+Math.max(1,Math.round((+f.size||0)/1024))+' KB)'+(b?b.note:'');
   });
   if(entries.length>200)lines.push('- ... dan '+(entries.length-200)+' file lainnya');
   texts.push({name:'isi-zip.txt',text:'[Isi ZIP — '+entries.length+' file]\n'+lines.join('\n')+'\n\nCatatan: file biner mod (.so/.asi/.dll/.rpf dan sejenisnya) tidak dibaca sebagai teks dan isinya tidak bisa diubah langsung dari daftar ini. Bila pengguna mau plugin/mod dibuat atau diubah, minta source-nya (.cpp/.h/Android.mk dan sejenisnya) atau jelaskan fitur yang diinginkan supaya dibuatkan source baru.',truncated:false});
  }
  return{ok:true,files,texts,images,skipped};
 }finally{try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}}
}
app.post('/api/zip',async(q,r)=>{try{
 const buf=q.body;
 if(!Buffer.isBuffer(buf)||!buf.length)return r.status(400).json({error:'File ZIP tidak ditemukan.'});
 if(buf.length>500*1024*1024)return r.status(413).json({error:'ZIP terlalu besar (maks 500 MB).'});
 if(buf.slice(0,2).toString()!=='PK')return r.status(400).json({error:'File bukan ZIP yang valid.'});
 const out=await zipExtract(buf);
 if(!out.texts.length&&!out.images.length)return r.status(422).json({error:'ZIP kosong atau hanya berisi folder, tidak ada file yang bisa dibaca.',files:out.files,skipped:out.skipped});
 r.json(out);
}catch(e){const m=String(e.message||e);console.log('[zip] gagal: '+m.slice(0,120));r.status(/tidak tersedia|tidak bisa dibaca/i.test(m)?501:500).json({error:m.slice(0,300)})}});

/*===== CONVERT JADI .SO — mod .NET (.dll) di chat -> file .so =====
  Pengguna melampirkan ZIP mod PC (.dll+.ini/.cfg) di Agen Mod GTA 5 lalu
  menekan tombol "Convert jadi .so". Endpoint ini mengambil .dll/.ini/.cfg/.asi
  dari ZIP, membungkusnya jadi paket buat-so, dan meneruskannya ke server
  compile yang sudah live (arkael-compile-so, 127.0.0.1:8097). Token pengguna
  diteruskan sebagai X-Arkael-Token (compile wajib token berbayar/dev, kuota
  diatur server compile) dan tidak pernah dicatat di log. Hasil .so disimpan
  di memori maks 30 menit, hanya bisa diambil dengan job token acak. */
const CONVERT_SO_URL=String(process.env.COMPILE_SO_URL||'http://127.0.0.1:8097').replace(/\/+$/,'');
const convertJobs=new Map();
const convertSleep=ms=>new Promise(ok=>setTimeout(ok,ms));
async function convertPoll(job,token,deviceId){
 const deadline=Date.now()+20*60*1000;
 try{
  while(Date.now()<deadline){
   await convertSleep(4000);
   const r=await fetch(CONVERT_SO_URL+'/compile/'+job.compileId,{headers:{'X-Job-Token':job.compileToken,'X-Arkael-Token':token,'X-Device-Id':deviceId}});
   const j=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(j.error||('server compile menjawab '+r.status));
   job.stage=j.stage||j.status||job.stage;
   if(j.status==='error')throw new Error(j.error||'compile gagal di server');
   if(j.status==='done'){
    const rr=await fetch(CONVERT_SO_URL+'/compile/'+job.compileId+'/result',{headers:{'X-Job-Token':job.compileToken,'X-Arkael-Token':token,'X-Device-Id':deviceId}});
    if(!rr.ok)throw new Error('hasil .so tidak bisa diambil dari server compile ('+rr.status+')');
    job.so=Buffer.from(await rr.arrayBuffer());
    job.status='done';job.stage='done';
    return;
   }
  }
  throw new Error('compile terlalu lama (lebih dari 20 menit), coba lagi');
 }catch(e){job.status='error';job.error=String(e.message||e).slice(0,400)}
}
app.post('/api/convert-so',async(q,r)=>{try{
 const token=String(q.headers['x-arkael-token']||String(q.headers.authorization||'').replace(/^Bearer\s+/i,'')).trim();
 if(!token||token.toUpperCase()==='ARKAEL-GRATIS')return r.status(401).json({error:'Convert jadi .so wajib API key Pro/dev. Isi API key kamu dulu, lalu tekan lagi tombol Convert jadi .so.'});
 /* Server compile memvalidasi token Clipper; API key Arkael AI/Dev diterjemahkan dulu ke token Clipper order-nya supaya kunci valid di /v1 tidak ditolak. */
 let compileToken=token;
 if(token.startsWith('arkael-')&&app.locals.byApiKey){const o=app.locals.byApiKey(token);if(o&&o.tok)compileToken=o.tok}
 let deviceId=String(q.headers['x-device-id']||'').trim();
 if(!/^[A-Za-z0-9_-]{8,128}$/.test(deviceId))deviceId='web-'+crypto.randomBytes(8).toString('hex');
 const buf=q.body;
 if(!Buffer.isBuffer(buf)||!buf.length)return r.status(400).json({error:'File ZIP tidak ditemukan.'});
 if(buf.length>100*1024*1024)return r.status(413).json({error:'ZIP terlalu besar untuk convert .so (maks 100 MB).'});
 if(buf.slice(0,2).toString()!=='PK')return r.status(400).json({error:'File bukan ZIP yang valid.'});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'arkael-convert-so-'));
 try{
  const zf=path.join(dir,'a.zip');fs.writeFileSync(zf,buf);
  const list=await zipList(zf);
  if(list.length>5000)throw new Error('ZIP berisi terlalu banyak file (maks 5000).');
  const picked={dll:[],ini:[],asi:[]},seen=new Set();
  for(const f of list){
   const name=String(f.name);if(/\/$/.test(name))continue;
   if(name.startsWith('/')||name.split('/').includes('..'))throw new Error('ZIP berisi nama file yang tidak aman.');
   const base=name.split('/').pop();
   const m=base.match(/\.(dll|ini|cfg|asi)$/i);if(!m)continue;
   const kind=m[1].toLowerCase()==='dll'?'dll':(m[1].toLowerCase()==='asi'?'asi':'ini');
   const key=kind+'/'+base.toLowerCase();if(seen.has(key))continue;seen.add(key);
   if(kind==='dll'&&(+f.size||0)>10*1024*1024)throw new Error('DLL '+base+' terlalu besar (maks 10 MB per DLL).');
   picked[kind].push({name,base,size:+f.size||0});
  }
  if(!picked.dll.length)return r.status(422).json({error:'Tidak ada file .dll mod .NET di ZIP ini. Convert jadi .so hanya untuk mod .NET (.dll); mod .asi native PC tidak bisa diubah langsung, perlu source C++-nya.'});
  const total=[...picked.dll,...picked.ini,...picked.asi].reduce((a,f)=>a+f.size,0);
  if(total>19*1024*1024)return r.status(413).json({error:'Total .dll/.ini/.cfg di ZIP terlalu besar untuk server compile (maks sekitar 19 MB).'});
  const pkgDir=path.join(dir,'pkg');
  for(const kind of['dll','ini','asi']){
   if(!picked[kind].length)continue;
   fs.mkdirSync(path.join(pkgDir,kind),{recursive:true});
   for(const f of picked[kind])fs.writeFileSync(path.join(pkgDir,kind,f.base),await zipRead(zf,f.name));
  }
  const mod=picked.dll[0].base.replace(/\.dll$/i,'').replace(/[^A-Za-z0-9_]/g,'_');
  fs.writeFileSync(path.join(pkgDir,'manifest.json'),JSON.stringify({mod}));
  const outZip=path.join(dir,'buat-so.zip');
  await zipRun('python3',['-c',"import sys,zipfile,os;src,out=sys.argv[1],sys.argv[2];z=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED);[z.write(os.path.join(r,f),os.path.relpath(os.path.join(r,f),src)) for r,ds,fs in os.walk(src) for f in fs];z.close()",pkgDir,outZip]);
  const pkg=fs.readFileSync(outZip);
  const cr=await fetch(CONVERT_SO_URL+'/compile',{method:'POST',headers:{'Content-Type':'application/zip','X-Arkael-Token':compileToken,'X-Device-Id':deviceId},body:pkg});
  const cj=await cr.json().catch(()=>({}));
  if(!cr.ok||!cj.job)return r.status(cr.status||502).json({error:cj.error||'Server compile menolak paket ini.'});
  const id=crypto.randomBytes(12).toString('hex'),jobToken=crypto.randomBytes(32).toString('hex');
  const job={id,jobToken,compileId:cj.job,compileToken:cj.token,mod,status:'running',stage:cj.status||'queued',error:null,so:null,createdAt:Date.now()};
  convertJobs.set(id,job);
  setTimeout(()=>convertJobs.delete(id),30*60*1000).unref();
  convertPoll(job,compileToken,deviceId);
  r.status(202).json({job:id,token:jobToken,mod,status:'running'});
 }finally{try{fs.rmSync(dir,{recursive:true,force:true})}catch(e){}}
}catch(e){const m=String(e.message||e);console.log('[convert-so] gagal: '+m.slice(0,120));if(!r.headersSent)r.status(500).json({error:m.slice(0,300)})}});
app.get('/api/convert-so/:id',async(q,r)=>{
 const job=convertJobs.get(String(q.params.id||''));
 if(!job)return r.status(404).json({error:'Job convert tidak ditemukan / sudah kedaluwarsa. Tekan lagi tombol Convert jadi .so.'});
 if(String(q.headers['x-job-token']||'')!==job.jobToken)return r.status(403).json({error:'Token job tidak cocok.'});
 r.json({status:job.status,stage:job.stage,error:job.error,mod:job.mod,filename:'lib'+job.mod+'.so'});
});
app.get('/api/convert-so/:id/result',async(q,r)=>{
 const job=convertJobs.get(String(q.params.id||''));
 if(!job)return r.status(404).json({error:'Job convert tidak ditemukan / sudah kedaluwarsa.'});
 if(String(q.headers['x-job-token']||'')!==job.jobToken)return r.status(403).json({error:'Token job tidak cocok.'});
 if(job.status!=='done'||!job.so)return r.status(409).json({error:'Hasil .so belum siap (status: '+job.status+').'});
 r.setHeader('Content-Type','application/octet-stream');
 r.setHeader('Content-Disposition','attachment; filename="lib'+job.mod+'.so"');
 r.setHeader('Cache-Control','no-store');
 r.send(job.so);
});

  /*--- API publik untuk Clipper (server.js) ---*/
  /* complete = aiRouter, completeViaKey = aiX. Clipper (/api/chat, /api/analyze,
     trAi, /api/admin/diag) hanya memakai objek ini — tidak ada lagi akses
     langsung ke fungsi AI dari server.js. */
  return{
    complete:(prompt,json=true,imgs,msgs)=>aiRouter(prompt,json,imgs,msgs),
    completeViaKey:aiX,
    freeGate,
    estTokens,
    isFreeKey:isFree,
    hasFreeKeys:()=>!!(freeKeys().length||pollKey()||openaiKeys().length),
    freeChatLeft:(ip)=>Math.max(0,(+process.env.FREE_PER_IP||3)-(FU[ip]||0)),
    routerStatus,
  };
};
