/* voice-upload.js — Suara kustom khusus DEVELOPER untuk Arkael AI (Nelpon / Dengarkan).
   Konsep (pemilik, 5 Des 2026): developer ambil suara dari web lain / YouTube
   -> jadi MP3 -> kirim ke web (HANYA developer, untuk debugging) -> AI bisa
   ganti suara dari MP3 itu.
   Cara kerja:
   - Upload MP3 (raw audio) atau URL YouTube (diekstrak jadi MP3 via yt-dlp +
     ffmpeg yang sudah ada di server) -> disimpan di data/voices/ + meta.json.
   - Agar AI bisa bicara KALIMAT BARU dengan suara itu (bukan sekadar memutar
     MP3), suara didaftarkan ke Fish Audio (POST /model) lalu TTS lewat
     Fish Audio (POST /v1/tts, reference_id). Kunci dibaca dari env
     FISH_AUDIO_API_KEY (fallback FISH_API_KEY) — JANGAN tulis kunci di sini —
     atau dari kunci Fish manual developer (browser, localStorage, tidak
     disimpan di server; diutamakan bila diisi, supaya developer bisa
     ganti kunci sendiri saat kuota habis tanpa ubah env VPS).
   - Provider kedua (cadangan): Replicavox (OpenAI-compatible,
     https://api.replicavox.com/v1, kunci env REPLICAVOX_API_KEY):
     clone via POST /v1/audio/clones (multipart: name, file, language,
     description) lalu TTS via POST /v1/audio/speech JSON
     {model:'replicavox-expressive-v2', voice:'clone_...', input,
     response_format:'mp3'}. Paket gratis: 15.000 karakter/bulan,
     1 clone publik; bahasa hanya 10 (EN/ES/FR/DE/IT/PT/RU/ZH/JA/KO) —
     TANPA Indonesia, jadi Replicavox hanya cadangan (terutama teks
     non-Indonesia); Fish tetap utama untuk Indonesia.
   - Provider aktif disimpan di meta.json (provider: 'fish' | 'replicavox',
     default 'fish'), bisa diganti developer lewat
     POST /api/dev/voice/provider. speakCustom memakai provider aktif;
     bila gagal / tidak terkonfigurasi, fallback ke provider lain yang
     terkonfigurasi, lalu ke Ardi/Gadis (handler /api/tts) seperti biasa.
   - Tanpa kunci Fish: upload + simpan + pilih TETAP jalan; TTS suara kustom
     fallback ke suara bawaan (Ardi/Gadis) dan memberi header
     X-Arkael-Voice-Fallback: fish-key-missing. Pemilik perlu daftar di
     fish.audio dan isi key itu bila mau cloning jalan (kuota gratis
     Fish Audio +/-7 menit/bulan; model default s3-pro-free).
   - Keamanan: semua endpoint /api/dev/voice/* HANYA untuk developer
     (app.locals.chatAuth().dev — cookie dev yang sama seperti akses dev
     lainnya); selain itu 403. Batas file 10 MB, durasi 5-60 detik (lebih
     panjang dipotong otomatis ke 60 detik pertama); hanya file audio;
     nama file disanitasi; id dibuat server (tanpa path traversal).
   - TTS suara kustom juga HANYA untuk developer (cek dev di /api/tts):
     non-dev yang meminta voice 'custom' diam-diam dapat suara bawaan.
   SUARA KUSTOM PRO (6 Des 2026): Pro berbayar bisa bikin suara sendiri
   lewat /api/pro/voice/upload + /api/pro/tts (registerProVoice) — pakai
   API key Fish Audio MILIK USER (daftar di fish.audio), bukan kunci env
   server. Kunci user TIDAK disimpan di server dan TIDAK dicatat di log;
   reference_id suara disimpan di localStorage browser user. Gate Pro via
   app.locals.aiBalance (ai=1, st='paid', belum kedaluwarsa, bukan Dev).
   Gratis tidak dapat suara kustom. Dev tetap pakai jalur /api/dev/voice/*
   (tidak berubah). CADANGAN PRO (6 Des 2026): Pro juga bisa pakai
   Replicavox sebagai provider cadangan — kunci Replicavox MILIK USER
   (daftar di replicavox.com), dipilih manual di web (localStorage
   arkaelai.proprovider). Upload Pro menerima provider=replicavox +
   kunci user (X-Replica-Key / body.replicaKey) dan mengembalikan
   replicaCloneId; /api/pro/tts menerima provider=replicavox +
   replicaKey + cloneId. Tanpa kunci/clone provider terpilih, TTS Pro
   fallback ke Edge bawaan (Ardi/Gadis); bila provider terpilih gagal,
   frontend fallback ke /api/tts bawaan. Replicavox TIDAK mendukung
   Bahasa Indonesia dan paket gratisnya 15.000 karakter/bulan, jadi
   Fish tetap utama.
   Dipakai arkael-ai.js: require('./voice-upload').registerDevVoice(app,{chatIp})
   + resolveCustom() + speakCustom() di handler /api/tts.
   AVATAR AI KUSTOM (6 Des 2026): foto avatar AI di kepala chat untuk semua
   pengguna, diatur developer lewat registerAiAvatar — POST /api/dev/ai-avatar
   (upload), GET /ai-avatar.png (saji + fallback logo default), DELETE
   /api/dev/ai-avatar (hapus). Simpan data/ai-avatar.<ext>, Dev-only. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
/* Cookies YouTube untuk yt-dlp (13 Des 2026, lihat ytdlp-cookies.js):
   dipakai di ekstraksi audio YouTube di bawah, hanya bila file ada. */
const {cookiesArgs:ytDlCk}=require('./ytdlp-cookies');
/* Fallback Edge (Ardi/Gadis) untuk /api/pro/tts bila fishKey/referenceId
   tidak diisi — modul yang sama seperti dipakai /api/tts di arkael-ai.js. */
const { edgeTTS: edgeSpeak, VOICES: TTS_VOICES } = require('./edge-tts');

const VOICES_DIR = () => path.join(__dirname, 'data', 'voices');
const META_FILE = () => path.join(VOICES_DIR(), 'meta.json');
const MAX_BYTES = 10 * 1024 * 1024;      // 10 MB
const MIN_SEC = 5, MAX_SEC = 60;         // durasi referensi 5-60 detik
const FISH_BASE = () => String(process.env.FISH_AUDIO_BASE || 'https://api.fish.audio').replace(/\/+$/, '');
const fishKey = () => String(process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY || '').trim();
const fishModel = () => String(process.env.FISH_AUDIO_MODEL || 's3-pro-free').trim();
const REPLICA_BASE = () => String(process.env.REPLICAVOX_BASE || 'https://api.replicavox.com/v1').replace(/\/+$/, '');
const replicaKey = () => String(process.env.REPLICAVOX_API_KEY || '').trim();
const replicaModel = () => String(process.env.REPLICAVOX_MODEL || 'replicavox-expressive-v2').trim();
const MINIMAX_BASE = () => String(process.env.MINIMAX_BASE || 'https://api.minimax.io/v1').replace(/\/+$/, '');
const minimaxKey = () => String(process.env.MINIMAX_API_KEY || '').trim();
const minimaxModel = () => String(process.env.MINIMAX_MODEL || 'speech-2.8-turbo').trim();
const PROVIDERS = ['fish', 'replicavox', 'minimax'];
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);

/*--- store (data/voices/meta.json): {voices:[{id,name,file,duration,created,source,sourceUrl,fishVoiceId,fishState,replicaCloneId,replicaState}], activeId, provider} ---*/
function loadMeta() {
  try {
    const j = JSON.parse(fs.readFileSync(META_FILE(), 'utf8'));
    if (j && Array.isArray(j.voices)) {
      const provider = PROVIDERS.includes(j.provider) ? j.provider : 'fish';
      return { voices: j.voices, activeId: j.activeId || null, provider };
    }
  } catch (e) {}
  return { voices: [], activeId: null, provider: 'fish' };
}
/* Provider suara kustom aktif (default 'fish'). */
function getProvider() { const m = loadMeta(); return m.provider || 'fish'; }
function setProvider(p) {
  const provider = String(p || '').trim().toLowerCase();
  if (!PROVIDERS.includes(provider)) throw new Error('Provider tidak dikenal (pakai fish, replicavox, atau minimax).');
  const m = loadMeta(); m.provider = provider; saveMeta(m);
  return provider;
}
function saveMeta(m) {
  fs.mkdirSync(VOICES_DIR(), { recursive: true });
  const tmp = META_FILE() + '.tmp.' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(m, null, 1));
  fs.renameSync(tmp, META_FILE());
}
function cleanName(s) {
  const n = String(s || '').replace(/[^\w\s\-.()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return n || ('Suara ' + new Date().toISOString().slice(0, 10));
}
function newId() { return Date.now().toString(36) + crypto.randomBytes(3).toString('hex'); }

/*--- jalankan perintah (timeout + bunuh pohon proses) ---*/
function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    let child, done = false, out = '', err = '';
    const ms = timeoutMs || 60000;
    const timer = setTimeout(() => finish(new Error('Timeout ' + ms + 'ms: ' + cmd)), ms);
    function finish(e, v) {
      if (done) return; done = true; clearTimeout(timer);
      try { if (child && child.pid) process.kill(-child.pid, 'SIGKILL'); } catch (x) {}
      try { if (child) child.kill('SIGKILL'); } catch (x) {}
      if (e) reject(e); else resolve(v);
    }
    try { child = spawn(cmd, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return finish(e); }
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => finish(e));
    child.on('close', code => {
      if (code === 0) finish(null, out);
      else finish(new Error('Perintah gagal (' + cmd + ' exit ' + code + '): ' + String(err || out).slice(-300)));
    });
  });
}
async function probeDuration(file) {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], 30000);
  const d = parseFloat(String(out).trim());
  if (!isFinite(d) || d <= 0) throw new Error('Tidak bisa membaca durasi audio.');
  return d;
}
/* Potong audio ke MAX_SEC detik pertama (dipakai bila referensi terlalu panjang). */
async function trimAudio(file, sec) {
  const tmp = file + '.trim.mp3';
  await run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-t', String(sec), '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', tmp], 60000);
  fs.renameSync(tmp, file);
  return file;
}
/* Tebak format dari magic bytes: mp3 (ID3/frame sync), wav (RIFF), m4a (ftyp), opus. */
function sniffAudio(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'mp3';
  if (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0) return 'mp3';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'm4a';
  if (buf.toString('ascii', 0, 8) === 'OpusHead') return 'opus';
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'opus';
  return null;
}

/*--- Fish Audio API (REST, tanpa SDK) ---*/
/* apiKey opsional: bila diisi (jalur Pro — kunci Fish milik user — atau
   kunci Fish manual Dev dari browser), pakai itu; bila kosong pakai kunci
   env server (jalur Dev). Kunci user TIDAK pernah disimpan/log — hanya
   diteruskan ke Fish Audio. */
async function fishCreateVoice({ title, filePath, apiKey }) {
  const key = String(apiKey || '').trim() || fishKey();
  if (!key) { const e = new Error('FISH_AUDIO_API_KEY belum diisi di server.'); e.needKey = true; throw e; }
  const buf = fs.readFileSync(filePath);
  const fd = new FormData();
  fd.append('type', 'tts');
  fd.append('title', title);
  fd.append('visibility', 'private');
  fd.append('train_mode', 'fast');
  fd.append('voices', new Blob([buf], { type: 'audio/mpeg' }), path.basename(filePath));
  const r = await fetch(FISH_BASE() + '/model', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd,
    signal: AbortSignal.timeout(120000)
  });
  const txt = await r.text().catch(() => '');
  if (!r.ok) {
    const e = new Error('Fish Audio menolak pembuatan suara (HTTP ' + r.status + '): ' + txt.slice(0, 200));
    if (r.status === 401) { e.fishKeyRejected = true; e.message = 'API key Fish ditolak.'; }
    throw e;
  }
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  const id = j && String(j.id || j._id || '');
  if (!id) throw new Error('Fish Audio tidak mengembalikan id suara.');
  return { fishVoiceId: id, state: String((j && j.state) || 'ready') };
}
/* Potong teks jadi potongan <=max karakter di batas kalimat (Fish Audio
   gratis maks 500 karakter/generasi; teks panjang dari Dengarkan bisa
   2000 karakter — tanpa potongan ini Fish lambat/gagal dan tombol
   Dengarkan macet di "Memuat..."). */
function splitSpeakText(text, max) {
  const t = String(text || '').trim();
  if (!t) return [];
  if (t.length <= max) return [t];
  const parts = [];
  const sents = t.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [t];
  let cur = '';
  for (const raw of sents) {
    const s = raw.trim();
    if (!s) continue;
    if ((cur ? cur + ' ' + s : s).length > max) {
      if (cur) parts.push(cur);
      cur = s;
    } else {
      cur = cur ? cur + ' ' + s : s;
    }
    while (cur.length > max) { parts.push(cur.slice(0, max)); cur = cur.slice(max).trim(); }
  }
  if (cur) parts.push(cur);
  return parts.filter(Boolean);
}
async function fishSpeak(text, referenceId, apiKey) {
  const key = String(apiKey || '').trim() || fishKey();
  if (!key) { const e = new Error('FISH_AUDIO_API_KEY belum diisi di server.'); e.needKey = true; throw e; }
  const chunks = splitSpeakText(text, 450);
  if (!chunks.length) throw new Error('Fish Audio mengembalikan audio kosong.');
  /* Sintesis paralel: potongan berurutan disintesis bersamaan supaya
     satu chunk 2000 karakter selesai secepat satu panggilan Fish
     (~5-10 dtk), bukan 5x berurutan yang melewati timeout 30 dtk
     frontend dan membuat Dengarkan macet di "Memuat...". */
  const bufs = await Promise.all(chunks.map(async (ch) => {
    const r = await fetch(FISH_BASE() + '/v1/tts', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', model: fishModel() },
      body: JSON.stringify({ text: ch, reference_id: referenceId, format: 'mp3', ...(fishModel().endsWith('-free') ? {} : { latency: 'balanced' }) }), /* s3-pro-free: latency wajib dikosongkan (docs Fish), kalau diisi request bisa menggantung sampai timeout (31 Des 2026) */
      signal: AbortSignal.timeout(180000) /* s3-pro-free lambat: tes langsung di Adi 31 Des 2026 teks pendek 62,8 dtk HTTP 200, timeout 60 dtk membunuhnya sebelum selesai */
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      const e = new Error('Fish Audio TTS gagal (HTTP ' + r.status + '): ' + t.slice(0, 200));
      if (r.status === 401) { e.fishKeyRejected = true; e.message = 'API key Fish ditolak.'; }
      throw e;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length) throw new Error('Fish Audio mengembalikan audio kosong.');
    return buf;
  }));
  if (!bufs.length) throw new Error('Fish Audio mengembalikan audio kosong.');
  return Buffer.concat(bufs);
}
/*--- Replicavox API (OpenAI-compatible, tanpa SDK) ---
   Clone: POST /v1/audio/clones (multipart: name, file, language,
   description) -> {id:'clone_...', status:'ready'}. TTS:
   POST /v1/audio/speech JSON {model:'replicavox-expressive-v2',
   voice:'clone_...', input, response_format:'mp3'} -> byte mp3.
   Bahasa clone 'en' (Replicavox tidak mendukung Indonesia; suara tetap
   meniru timbre referensi, bahasa ditentukan teks input). */
/* apiKey opsional: bila diisi (jalur Pro — kunci Replicavox milik user),
   pakai itu; bila kosong pakai kunci env server (jalur Dev). Kunci user
   TIDAK pernah disimpan/log — hanya diteruskan ke Replicavox. */
async function replicaCreateVoice({ title, filePath, apiKey }) {
  const key = String(apiKey || '').trim() || replicaKey();
  if (!key) { const e = new Error('REPLICAVOX_API_KEY belum diisi di server.'); e.needKey = true; e.provider = 'replicavox'; e.fallbackNote = 'replica-key-missing'; throw e; }
  const buf = fs.readFileSync(filePath);
  const fd = new FormData();
  fd.append('name', title);
  fd.append('file', new Blob([buf], { type: 'audio/mpeg' }), path.basename(filePath));
  fd.append('language', 'en');
  fd.append('description', 'Arkael AI custom voice (dev)');
  const r = await fetch(REPLICA_BASE() + '/audio/clones', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd,
    signal: AbortSignal.timeout(120000)
  });
  const txt = await r.text().catch(() => '');
  if (!r.ok) {
    const e = new Error('Replicavox menolak pembuatan suara (HTTP ' + r.status + '): ' + txt.slice(0, 200));
    if (r.status === 401) { e.replicaKeyRejected = true; e.message = 'API key Replicavox ditolak.'; }
    e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e;
  }
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  const id = j && String(j.id || '');
  if (!id) { const e = new Error('Replicavox tidak mengembalikan id clone.'); e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e; }
  return { replicaCloneId: id, state: String((j && j.status) || 'ready') };
}
async function replicaSpeak(text, cloneId, apiKey) {
  const key = String(apiKey || '').trim() || replicaKey();
  if (!key) { const e = new Error('REPLICAVOX_API_KEY belum diisi di server.'); e.needKey = true; e.provider = 'replicavox'; e.fallbackNote = 'replica-key-missing'; throw e; }
  const chunks = splitSpeakText(text, 450);
  if (!chunks.length) { const e = new Error('Replicavox mengembalikan audio kosong.'); e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e; }
  const bufs = await Promise.all(chunks.map(async (ch) => {
    const r = await fetch(REPLICA_BASE() + '/audio/speech', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: replicaModel(), voice: cloneId, input: ch, response_format: 'mp3' }),
      signal: AbortSignal.timeout(60000)
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      const e = new Error('Replicavox TTS gagal (HTTP ' + r.status + '): ' + t.slice(0, 200));
      if (r.status === 401) { e.replicaKeyRejected = true; e.message = 'API key Replicavox ditolak.'; }
      e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length) { const e = new Error('Replicavox mengembalikan audio kosong.'); e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e; }
    return buf;
  }));
  if (!bufs.length) { const e = new Error('Replicavox mengembalikan audio kosong.'); e.provider = 'replicavox'; e.fallbackNote = 'replica-error'; throw e; }
  return Buffer.concat(bufs);
}
/*--- MiniMax Audio API (31 Des 2026, user punya key gratisnya) ---
   Clone: upload POST /v1/files/upload purpose=voice_clone -> file_id,
   lalu POST /v1/voice_clone {file_id, voice_id}. TTS: POST /v1/t2a_v2
   {model, text, voice_setting:{voice_id}, output_format:'hex'} ->
   data.audio hex. Catatan: docs MiniMax bilang clone kena $1,50 saat
   pertama dipakai bunyi; user bilang akunnya free, jadi error saldo
   dari MiniMax diteruskan apa adanya, tidak ditutupi. */
async function minimaxCreateVoice({ title, filePath }) {
  const key = minimaxKey();
  if (!key) { const e = new Error('MINIMAX_API_KEY belum diisi di server.'); e.needKey = true; e.provider = 'minimax'; throw e; }
  const buf = fs.readFileSync(filePath);
  const fd = new FormData();
  fd.append('purpose', 'voice_clone');
  fd.append('file', new Blob([buf], { type: 'audio/mpeg' }), path.basename(filePath));
  const up = await fetch(MINIMAX_BASE() + '/files/upload', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd,
    signal: AbortSignal.timeout(120000)
  });
  const upTxt = await up.text().catch(() => '');
  let upJ = null; try { upJ = JSON.parse(upTxt); } catch (e) {}
  const fileId = upJ && upJ.file && upJ.file.file_id;
  if (!up.ok || !fileId) { const e = new Error('MiniMax menolak upload suara (HTTP ' + up.status + '): ' + upTxt.slice(0, 200)); e.provider = 'minimax'; throw e; }
  const voiceId = 'arkael' + Date.now().toString(36);
  const r = await fetch(MINIMAX_BASE() + '/voice_clone', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId, voice_id: voiceId, model: minimaxModel() }),
    signal: AbortSignal.timeout(120000)
  });
  const txt = await r.text().catch(() => '');
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  const code = j && j.base_resp && j.base_resp.status_code;
  if (!r.ok || (code && code !== 0)) { const msg = (j && j.base_resp && j.base_resp.status_msg) || txt.slice(0, 200); const e = new Error('MiniMax menolak cloning (kode ' + code + '): ' + msg); e.provider = 'minimax'; throw e; }
  return { minimaxVoiceId: voiceId, state: 'ready' };
}
async function minimaxSpeak(text, voiceId) {
  const key = minimaxKey();
  if (!key) { const e = new Error('MINIMAX_API_KEY belum diisi di server.'); e.needKey = true; e.provider = 'minimax'; throw e; }
  const chunks = splitSpeakText(text, 900);
  if (!chunks.length) { const e = new Error('MiniMax mengembalikan audio kosong.'); e.provider = 'minimax'; throw e; }
  const bufs = await Promise.all(chunks.map(async (ch) => {
    const r = await fetch(MINIMAX_BASE() + '/t2a_v2', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: minimaxModel(), text: ch, stream: false, output_format: 'hex', voice_setting: { voice_id: voiceId, speed: 1, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } }),
      signal: AbortSignal.timeout(120000)
    });
    const txt = await r.text().catch(() => '');
    let j = null; try { j = JSON.parse(txt); } catch (e) {}
    const hex = j && j.data && j.data.audio;
    if (!r.ok || !hex) { const msg = (j && j.base_resp && j.base_resp.status_msg) || txt.slice(0, 200); const code = j && j.base_resp && j.base_resp.status_code; const e = new Error('MiniMax TTS gagal (kode ' + code + '): ' + msg); e.provider = 'minimax'; throw e; }
    const buf = Buffer.from(hex, 'hex');
    if (!buf.length) { const e = new Error('MiniMax mengembalikan audio kosong.'); e.provider = 'minimax'; throw e; }
    return buf;
  }));
  return Buffer.concat(bufs);
}
/* Bicara lewat satu provider: daftarkan dulu ke provider itu bila belum
   (lazy — jadi upload tanpa key tetap bisa dipakai setelah key diisi).
   apiKey opsional: kunci Fish manual Dev (browser) — diutamakan atas
   kunci env bila diisi; hanya dipakai jalur Fish. */
async function speakVia(provider, text, voice, apiKey) {
  if (provider === 'minimax') {
    if (!voice.minimaxVoiceId) {
      const made = await minimaxCreateVoice({ title: voice.name, filePath: path.join(VOICES_DIR(), voice.file) });
      voice.minimaxVoiceId = made.minimaxVoiceId; voice.minimaxState = made.state || 'ready';
      const m = loadMeta();
      const v = m.voices.find(x => x.id === voice.id);
      if (v) { v.minimaxVoiceId = voice.minimaxVoiceId; v.minimaxState = voice.minimaxState; saveMeta(m); }
    }
    return minimaxSpeak(text, voice.minimaxVoiceId);
  }
  if (provider === 'replicavox') {
    if (!voice.replicaCloneId) {
      const made = await replicaCreateVoice({ title: voice.name, filePath: path.join(VOICES_DIR(), voice.file) });
      voice.replicaCloneId = made.replicaCloneId; voice.replicaState = made.state || 'ready';
      const m = loadMeta();
      const v = m.voices.find(x => x.id === voice.id);
      if (v) { v.replicaCloneId = voice.replicaCloneId; v.replicaState = voice.replicaState; saveMeta(m); }
    }
    return replicaSpeak(text, voice.replicaCloneId);
  }
  if (!voice.fishVoiceId) {
    const made = await fishCreateVoice({ title: voice.name, filePath: path.join(VOICES_DIR(), voice.file), apiKey });
    voice.fishVoiceId = made.fishVoiceId; voice.fishState = made.state || 'ready';
    const m = loadMeta();
    const v = m.voices.find(x => x.id === voice.id);
    if (v) { v.fishVoiceId = voice.fishVoiceId; v.fishState = voice.fishState; saveMeta(m); }
  }
  return fishSpeak(text, voice.fishVoiceId, apiKey);
}
/* Bicara dengan suara kustom: pakai provider aktif (meta.provider,
   default fish). Bila provider aktif gagal / tidak terkonfigurasi,
   fallback ke provider lain yang terkonfigurasi; bila keduanya gagal,
   lempar error provider aktif (handler /api/tts lalu fallback ke
   Ardi/Gadis seperti biasa). apiKey opsional: kunci Fish manual Dev —
   bila diisi, provider Fish dianggap terkonfigurasi (untuk fallback)
   dan kunci itu dipakai, bukan kunci env. */
async function speakCustom(text, voice, apiKey) {
  if (!voice) throw new Error('Suara kustom tidak ditemukan.');
  const manualFish = String(apiKey || '').trim();
  const active = getProvider();
  const other = active === 'fish' ? 'replicavox' : 'fish';
  const otherConfigured = other === 'replicavox' ? !!replicaKey() : !!(manualFish || fishKey());
  try {
    return await speakVia(active, text, voice, manualFish || undefined);
  } catch (e) {
    if (!otherConfigured) throw e;
    console.log('[devvoice] provider ' + active + ' gagal, fallback ke ' + other + ': ' + String(e.message || e).slice(0, 120));
    try {
      return await speakVia(other, text, voice, manualFish || undefined);
    } catch (e2) {
      console.log('[devvoice] provider ' + other + ' juga gagal: ' + String(e2.message || e2).slice(0, 120));
      throw e;
    }
  }
}
/* voice param dari klien: 'custom' = suara aktif, 'custom:<id>' = suara tertentu. */
function resolveCustom(rawVoice) {
  const v = String(rawVoice || '').trim().toLowerCase();
  if (v !== 'custom' && !v.startsWith('custom:')) return null;
  const meta = loadMeta();
  if (v === 'custom') {
    if (!meta.activeId) return null;
    return meta.voices.find(x => x.id === meta.activeId) || null;
  }
  const id = v.slice(7);
  return meta.voices.find(x => x.id === id) || null;
}

/*--- simpan file referensi yang sudah divalidasi (durasi + Fish opsional) ---
   apiKey opsional: kunci Fish manual Dev (browser) — diutamakan atas kunci
   env bila diisi. */
async function storeVoice({ tmpPath, ext, name, source, sourceUrl, apiKey }) {
  let dur = await probeDuration(tmpPath);
  let trimmed = false;
  if (dur < MIN_SEC) { try { fs.unlinkSync(tmpPath); } catch (e) {} throw new Error('Audio terlalu pendek (' + Math.round(dur) + ' detik). Minimal ' + MIN_SEC + ' detik suara yang jelas.'); }
  if (dur > MAX_SEC) { await trimAudio(tmpPath, MAX_SEC); dur = MAX_SEC; trimmed = true; }
  const id = newId();
  const file = id + '.' + ext;
  const finalPath = path.join(VOICES_DIR(), file);
  fs.mkdirSync(VOICES_DIR(), { recursive: true });
  fs.renameSync(tmpPath, finalPath);
  const manualFish = String(apiKey || '').trim();
  const meta = loadMeta();
  const rec = { id, name: cleanName(name), file, duration: Math.round(dur * 10) / 10, created: Date.now(), source, sourceUrl: sourceUrl || '', fishVoiceId: null, fishState: (manualFish || fishKey()) ? 'pending' : 'no-key', replicaCloneId: null, replicaState: replicaKey() ? 'pending' : 'no-key', trimmed: !!trimmed };
  meta.voices.push(rec);
  saveMeta(meta);
  /* Daftarkan ke Fish bila ada key (manual browser diutamakan, lalu env) —
     gagal Fish TIDAK menggagalkan upload, KECUALI kunci manual ditolak
     (401): itu dilempar supaya route menjawab 401 yang jelas. */
  if (manualFish || fishKey()) {
    try {
      const made = await fishCreateVoice({ title: rec.name, filePath: finalPath, apiKey: manualFish || undefined });
      rec.fishVoiceId = made.fishVoiceId; rec.fishState = made.state || 'ready';
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.fishVoiceId = rec.fishVoiceId; v2.fishState = rec.fishState; saveMeta(m2); }
    } catch (e) {
      rec.fishState = 'error: ' + String(e.message || e).slice(0, 120);
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.fishState = rec.fishState; saveMeta(m2); }
      console.log('[devvoice] Fish create gagal (upload tetap tersimpan): ' + String(e.message || e).slice(0, 150));
      if (manualFish && e && e.fishKeyRejected) throw e;
    }
  }
  /* Daftarkan ke Replicavox bila ada key — gagal Replicavox TIDAK menggagalkan upload. */
  if (replicaKey()) {
    try {
      const made = await replicaCreateVoice({ title: rec.name, filePath: finalPath });
      rec.replicaCloneId = made.replicaCloneId; rec.replicaState = made.state || 'ready';
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.replicaCloneId = rec.replicaCloneId; v2.replicaState = rec.replicaState; saveMeta(m2); }
    } catch (e) {
      rec.replicaState = 'error: ' + String(e.message || e).slice(0, 120);
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.replicaState = rec.replicaState; saveMeta(m2); }
      console.log('[devvoice] Replicavox create gagal (upload tetap tersimpan): ' + String(e.message || e).slice(0, 150));
    }
  }
  return rec;
}

/*--- endpoint dev-only ---*/
function isDevReq(app, q) {
  try { const a = app.locals && app.locals.chatAuth; if (typeof a === 'function') return !!a(q).dev; } catch (e) {}
  return false;
}
function registerDevVoice(app, opts) {
  const chatIp = (opts && opts.chatIp) || (q => String(q.ip || 'x'));
  const H = {};
  const lim = (q, n) => { const ip = chatIp(q), t = Date.now(); H[ip] = (H[ip] || []).filter(x => t - x < 6e4); if (H[ip].length >= n) return false; H[ip].push(t); return true; };
  const needDev = (q, r) => {
    if (!isDevReq(app, q)) { r.status(403).json({ error: 'Hanya developer.' }); return false; }
    return true;
  };
  const pub = v => ({ id: v.id, name: v.name, duration: v.duration, created: v.created, source: v.source, fishVoiceId: v.fishVoiceId || null, fishState: v.fishState || 'no-key', replicaCloneId: v.replicaCloneId || null, replicaState: v.replicaState || 'no-key', minimaxVoiceId: v.minimaxVoiceId || null, minimaxState: v.minimaxState || 'no-key', trimmed: !!v.trimmed });
  /* Kunci Fish manual developer: header X-Fish-Key (mode raw audio) atau
     body.fishKey (mode JSON). Sama seperti kunci Pro: TIDAK pernah
     disimpan/log — hanya diteruskan ke Fish Audio. Kosong = pakai kunci
     env server seperti biasa. */

  const fishKeyOf = q => String(q.headers['x-fish-key'] || '').trim() || String((q.body && q.body.fishKey) || '').trim();

  /* Daftar suara + status kedua provider + provider aktif. */
  app.get('/api/dev/voices', (q, r) => {
    if (!needDev(q, r)) return;
    const m = loadMeta();
    r.json({ fishConfigured: !!fishKey(), fishModel: fishModel(), replicaConfigured: !!replicaKey(), replicaModel: replicaModel(), minimaxConfigured: !!minimaxKey(), minimaxModel: minimaxModel(), provider: m.provider || 'fish', activeId: m.activeId, voices: m.voices.map(pub) });
  });

  /* Lihat / ganti provider suara kustom aktif ('fish' default, 'replicavox' cadangan). */
  app.get('/api/dev/voice/provider', (q, r) => {
    if (!needDev(q, r)) return;
    const m = loadMeta();
    r.json({ ok: true, provider: m.provider || 'fish', fishConfigured: !!fishKey(), replicaConfigured: !!replicaKey(), minimaxConfigured: !!minimaxKey() });
  });
  app.post('/api/dev/voice/provider', (q, r) => {
    if (!needDev(q, r)) return;
    if (!lim(q, 30)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
    const b = q.body || {};
    try {
      const provider = setProvider(b.provider);
      r.json({ ok: true, provider });
    } catch (e) {
      r.status(400).json({ error: String(e.message || e).slice(0, 200) });
    }
  });

  /* Pilih suara aktif (atau null = kembali ke bawaan Ardi/Gadis). */
  app.post('/api/dev/voice/select', (q, r) => {
    if (!needDev(q, r)) return;
    if (!lim(q, 30)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
    const b = q.body || {};
    const id = b.id == null ? null : String(b.id);
    const m = loadMeta();
    if (id && !m.voices.find(x => x.id === id)) return r.status(404).json({ error: 'Suara tidak ditemukan.' });
    m.activeId = id;
    saveMeta(m);
    r.json({ ok: true, activeId: m.activeId });
  });

  /* Hapus suara (file + meta; model Fish dibiarkan — dihapus manual di fish.audio bila perlu). */
  app.delete('/api/dev/voice/:id', (q, r) => {
    if (!needDev(q, r)) return;
    const id = String(q.params.id || '');
    const m = loadMeta();
    const i = m.voices.findIndex(x => x.id === id);
    if (i < 0) return r.status(404).json({ error: 'Suara tidak ditemukan.' });
    const v = m.voices[i];
    try { fs.unlinkSync(path.join(VOICES_DIR(), v.file)); } catch (e) {}
    m.voices.splice(i, 1);
    if (m.activeId === id) m.activeId = null;
    saveMeta(m);
    r.json({ ok: true });
  });

  /* Upload: SATU endpoint, dua mode.
     - Content-Type audio/* : body = file audio mentah (nama via ?name=).
     - Content-Type application/json : {youtubeUrl, name?} -> ekstrak audio via yt-dlp. */
  app.post('/api/dev/voice/upload',
    require('express').raw({ type: 'audio/*', limit: '12mb' }),
    async (q, r) => {
      if (!needDev(q, r)) return;
      if (!lim(q, 10)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
      try {
        const ct = String(q.headers['content-type'] || '');
        /* --- mode JSON: URL YouTube --- */
        if (ct.indexOf('application/json') >= 0) {
          const b = q.body || {};
          const url = String(b.youtubeUrl || b.url || '').trim();
          const name = b.name;
          if (!url) return r.status(400).json({ error: 'youtubeUrl wajib diisi.' });
          let u; try { u = new URL(url); } catch (e) { return r.status(400).json({ error: 'URL YouTube tidak valid.' }); }
          if (!YT_HOSTS.has(u.hostname.toLowerCase())) return r.status(400).json({ error: 'Hanya URL YouTube (youtube.com / youtu.be).' });
          fs.mkdirSync(VOICES_DIR(), { recursive: true });
          const tmpBase = path.join(VOICES_DIR(), 'yt-' + newId());
          try {
            await run('yt-dlp', [...ytDlCk(), '-x', '--audio-format', 'mp3', '--audio-quality', '0', '--no-playlist', '-o', tmpBase + '.%(ext)s', '--', url], 120000);
          } catch (e) {
            return r.status(502).json({ error: 'Gagal mengambil audio YouTube: ' + String(e.message || e).slice(0, 200) });
          }
          const tmpPath = tmpBase + '.mp3';
          if (!fs.existsSync(tmpPath)) return r.status(502).json({ error: 'yt-dlp tidak menghasilkan file audio.' });
          const rec = await storeVoice({ tmpPath, ext: 'mp3', name: name || ('YouTube ' + (u.hostname || '')), source: 'youtube', sourceUrl: url, apiKey: fishKeyOf(q) });
          return r.json({ ok: true, voice: pub(rec) });
        }
        /* --- mode raw audio --- */
        if (ct.indexOf('audio/') < 0) return r.status(400).json({ error: 'Kirim file audio (Content-Type audio/*) atau JSON {youtubeUrl}.' });
        const buf = q.body;
        if (!buf || !Buffer.isBuffer(buf) || !buf.length) return r.status(400).json({ error: 'File audio kosong.' });
        if (buf.length > MAX_BYTES) return r.status(413).json({ error: 'File terlalu besar (maks 10 MB).' });
        const ext = sniffAudio(buf);
        if (!ext) return r.status(400).json({ error: 'Format audio tidak dikenali (pakai MP3/WAV/M4A/Opus).' });
        const name = (q.query && q.query.name) || (q.headers['x-voice-name'] || '');
        fs.mkdirSync(VOICES_DIR(), { recursive: true });
        const tmpPath = path.join(VOICES_DIR(), 'up-' + newId() + '.' + ext);
        fs.writeFileSync(tmpPath, buf);
        const rec = await storeVoice({ tmpPath, ext, name, source: 'upload', sourceUrl: '', apiKey: fishKeyOf(q) });
        return r.json({ ok: true, voice: pub(rec) });
      } catch (e) {
        if (e && e.fishKeyRejected) return r.status(401).json({ error: 'API key Fish ditolak. Periksa API key Fish kamu di fish.audio.' });
        console.log('[devvoice] upload gagal: ' + String(e.message || e).slice(0, 200));
        return r.status(400).json({ error: String(e.message || e).slice(0, 300) });
      }
    });
}

/*--- endpoint Pro: Suara Kustom Pro (Fish Audio pakai kunci user) ---
   Pro (berbayar) bisa bikin suara sendiri: upload sampel audio + API key
   Fish Audio miliknya (didapat di fish.audio) -> server daftarkan suara
   itu ke Fish Audio PAKAI kunci user, kembalikan reference_id ke browser.
   TTS Pro (/api/pro/tts) lalu bicara dengan suara itu, juga pakai kunci
   user. Kunci Fish user TIDAK PERNAH disimpan di server (tidak di file,
   tidak di orders.json, tidak di env) dan TIDAK dicatat di log — hanya
   diteruskan dari request ke Fish Audio. reference_id disimpan di
   localStorage browser user, bukan di server.
   Gate: kunci Pro Arkael (ai=1, st='paid', belum kedaluwarsa) via
   app.locals.aiBalance; kunci Dev ditolak (Dev pakai suara bawaan server
   lewat /api/dev/voice/*); gratis ditolak. Rate limit: upload 5/hari per
   kunci Pro, TTS 30/menit per kunci Pro. */
function registerProVoice(app, opts) {
  const chatIp = (opts && opts.chatIp) || (q => String(q.ip || 'x'));
  const keyHash = k => crypto.createHash('sha256').update(String(k || '')).digest('hex');
  /* Validasi kunci Pro: ada, ai=1, st='paid', belum kedaluwarsa, bukan Dev. */
  function proOrder(q) {
    const k = String(q.query.key || '').trim() || String(q.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!k) return null;
    try {
      const bal = app.locals && typeof app.locals.aiBalance === 'function' ? app.locals.aiBalance(k) : null;
      if (!bal || !bal.order) return null;
      if (bal.order.dev) return null;
      return bal.order;
    } catch (e) { return null; }
  }
  const needPro = (q, r) => {
    if (!proOrder(q)) { r.status(403).json({ error: 'Suara kustom hanya untuk kunci Pro. Tempel kunci Pro di web dulu.' }); return false; }
    return true;
  };
  /* Rate limit per kunci Pro (hash, bukan kunci mentah): upload 5/hari, TTS 30/menit. */
  const UP = {}, TT = {};
  const upLim = k => { const h = keyHash(k), t = Date.now(); UP[h] = (UP[h] || []).filter(x => t - x < 864e5); if (UP[h].length >= 5) return false; UP[h].push(t); return true; };
  const ttLim = k => { const h = keyHash(k), t = Date.now(); TT[h] = (TT[h] || []).filter(x => t - x < 6e4); if (TT[h].length >= 30) return false; TT[h].push(t); return true; };
  const proKeyOf = q => String(q.query.key || '').trim() || String(q.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  /* Kunci Fish user: header X-Fish-Key (mode raw audio) atau body.fishKey
     (mode JSON). TIDAK pernah disimpan/log — hanya diteruskan ke Fish. */
  const fishKeyOf = q => String(q.headers['x-fish-key'] || '').trim() || String((q.body && q.body.fishKey) || '').trim();
  /* Kunci Replicavox user (cadangan): header X-Replica-Key (mode raw audio)
     atau body.replicaKey (mode JSON). Sama seperti kunci Fish: TIDAK pernah
     disimpan/log — hanya diteruskan ke Replicavox. */
  const replicaKeyOf = q => String(q.headers['x-replica-key'] || '').trim() || String((q.body && q.body.replicaKey) || '').trim();
  /* Provider suara Pro yang diminta: 'fish' (utama) atau 'replicavox'
     (cadangan) — dari query.provider (mode raw) atau body.provider
     (mode JSON). Nilai lain dianggap 'fish'. */
  const providerOf = q => {
    const p = String((q.query && q.query.provider) || (q.body && q.body.provider) || 'fish').trim().toLowerCase();
    return p === 'replicavox' ? 'replicavox' : 'fish';
  };

  /* Upload sampel -> daftarkan ke Fish Audio pakai kunci user -> kembalikan
     reference_id. File audio TIDAK disimpan (temp, dihapus setelah Fish
     menjawab); suara hidup di akun Fish user, bukan di server. */
  app.post('/api/pro/voice/upload',
    require('express').raw({ type: 'audio/*', limit: '12mb' }),
    async (q, r) => {
      if (!needPro(q, r)) return;
      const pk = proKeyOf(q);
      if (!upLim(pk)) return r.status(429).json({ error: 'Batas upload suara Pro: maks 5 kali per hari.' });
      try {
        const ct = String(q.headers['content-type'] || '');
        let buf = null, name = (q.query && q.query.name) || (q.headers['x-voice-name'] || '');
        if (ct.indexOf('application/json') >= 0) {
          const b = q.body || {};
          name = b.name || name;
          const a = String(b.audio || '').trim().replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '');
          if (!a) return r.status(400).json({ error: 'audio (base64) wajib diisi.' });
          buf = Buffer.from(a, 'base64');
        } else {
          if (ct.indexOf('audio/') < 0) return r.status(400).json({ error: 'Kirim file audio (Content-Type audio/*) atau JSON {audio: base64}.' });
          buf = q.body;
        }
        const fk = fishKeyOf(q);
        const rk = replicaKeyOf(q);
        const provider = providerOf(q);
        if (provider === 'replicavox') {
          if (!rk) return r.status(400).json({ error: 'API key Replicavox wajib diisi. Daftar gratis di replicavox.com.' });
        } else if (!fk) return r.status(400).json({ error: 'API key Fish Audio wajib diisi. Daftar gratis di fish.audio.' });
        if (!buf || !Buffer.isBuffer(buf) || !buf.length) return r.status(400).json({ error: 'File audio kosong.' });
        if (buf.length > MAX_BYTES) return r.status(413).json({ error: 'File terlalu besar (maks 10 MB).' });
        const ext = sniffAudio(buf);
        if (!ext) return r.status(400).json({ error: 'Format audio tidak dikenali (pakai MP3/WAV/M4A/Opus).' });
        fs.mkdirSync(VOICES_DIR(), { recursive: true });
        const tmpPath = path.join(VOICES_DIR(), 'pro-' + newId() + '.' + ext);
        fs.writeFileSync(tmpPath, buf);
        try {
          let dur = await probeDuration(tmpPath);
          let trimmed = false;
          if (dur < MIN_SEC) throw new Error('Audio terlalu pendek (' + Math.round(dur) + ' detik). Minimal ' + MIN_SEC + ' detik suara yang jelas.');
          if (dur > MAX_SEC) { await trimAudio(tmpPath, MAX_SEC); dur = MAX_SEC; trimmed = true; }
          if (provider === 'replicavox') {
            const made = await replicaCreateVoice({ title: cleanName(name), filePath: tmpPath, apiKey: rk });
            return r.json({ ok: true, voice: { replicaCloneId: made.replicaCloneId, name: cleanName(name), duration: Math.round(dur * 10) / 10, trimmed } });
          }
          const made = await fishCreateVoice({ title: cleanName(name), filePath: tmpPath, apiKey: fk });
          return r.json({ ok: true, voice: { fishVoiceId: made.fishVoiceId, name: cleanName(name), duration: Math.round(dur * 10) / 10, trimmed } });
        } finally {
          try { fs.unlinkSync(tmpPath); } catch (e) {}
        }
      } catch (e) {
        if (e && e.replicaKeyRejected) return r.status(401).json({ error: 'API key Replicavox ditolak. Periksa API key Replicavox kamu di replicavox.com.' });
        if (e && e.fishKeyRejected) return r.status(401).json({ error: 'API key Fish ditolak. Periksa API key Fish kamu di fish.audio.' });
        console.log('[provoice] upload gagal: ' + String(e.message || e).slice(0, 200));
        return r.status(400).json({ error: String(e.message || e).slice(0, 300) });
      }
    });

  /* TTS dengan suara Pro: pakai kunci Fish user + reference_id suara user,
     atau (provider=replicavox) kunci Replicavox user + clone_id suara user.
     Tanpa kunci/id suara provider terpilih -> fallback ke Edge bawaan
     (Ardi/Gadis). Bila provider terpilih gagal (bukan 401) -> 502 supaya
     frontend fallback ke /api/tts bawaan. */
  app.post('/api/pro/tts', async (q, r) => {
    if (!needPro(q, r)) return;
    const pk = proKeyOf(q);
    if (!ttLim(pk)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
    try {
      const b = q.body || {};
      let text = String(b.text || '').trim().replace(/\s+/g, ' ');
      if (!text) return r.status(400).json({ error: 'Teks kosong.' });
      if (text.length > 2000) return r.status(400).json({ error: 'Teks terlalu panjang (maks 2000 karakter).' });
      text = text.replace(/https?:\/\/\S+/g, ' tautan ').replace(/[*_`#>\[\]()]/g, '').replace(/\n+/g, ' ').slice(0, 2000);
      const provider = String(b.provider || 'fish').trim().toLowerCase() === 'replicavox' ? 'replicavox' : 'fish';
      const fk = String(b.fishKey || '').trim();
      const ref = String(b.referenceId || '').trim();
      const rk = String(b.replicaKey || '').trim();
      const cid = String(b.cloneId || '').trim();
      const voice = TTS_VOICES[String(b.voice || '').toLowerCase()] || undefined;
      const rate = String(b.rate || '').toLowerCase();
      let mp3 = null;
      if (provider === 'replicavox') {
        if (rk && cid) {
          try { mp3 = await replicaSpeak(text, cid, rk); }
          catch (e) {
            if (e && e.replicaKeyRejected) return r.status(401).json({ error: 'API key Replicavox ditolak. Periksa API key Replicavox kamu di replicavox.com.' });
            console.log('[provoice] Replicavox TTS gagal: ' + String(e.message || e).slice(0, 120));
            return r.status(502).json({ error: 'Replicavox gagal: ' + String(e.message || e).slice(0, 200) });
          }
        }
      } else if (fk && ref) {
        try { mp3 = await fishSpeak(text, ref, fk); }
        catch (e) {
          if (e && e.fishKeyRejected) return r.status(401).json({ error: 'API key Fish ditolak. Periksa API key Fish kamu di fish.audio.' });
          console.log('[provoice] Fish TTS gagal: ' + String(e.message || e).slice(0, 120));
          return r.status(502).json({ error: 'Fish Audio gagal: ' + String(e.message || e).slice(0, 200) });
        }
      }
      if (!mp3) mp3 = await edgeSpeak(text, voice, rate);
      r.set('Content-Type', 'audio/mpeg'); r.set('Cache-Control', 'no-store');
      r.send(mp3);
    } catch (e) {
      const m = String(e.message || e);
      console.log('[provoice] tts gagal: ' + m.slice(0, 120));
      r.status(502).json({ error: m.slice(0, 300) });
    }
  });
}

/*--- Avatar AI kustom (6 Des 2026): foto avatar AI yang tampil di kepala
   chat untuk SEMUA pengguna, diatur developer (global, satu avatar saja).
   - POST /api/dev/ai-avatar : upload gambar (Dev-only), simpan data/ai-avatar.<ext>.
   - GET /ai-avatar.png : sajikan avatar kustom bila ada, kalau belum ada
     sajikan logo default Arkael AI (logo.png). Header X-Arkael-Avatar:
     'custom' | 'default' supaya web tahu kapan harus ganti gambar.
   - DELETE /api/dev/ai-avatar : hapus avatar kustom (Dev-only), kembali ke logo.
   File TIDAK disimpan di orders.json / file data lain; hanya file gambar
   terpisah di data/. Isi file tidak pernah di-log. ---*/
const AVATAR_MAX = 2 * 1024 * 1024; // 2 MB
const AVATAR_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
/* Tebak format gambar dari magic bytes: PNG, JPG, WebP. */
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
function avatarMime(ext) {
  return ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
}
function findAvatar() {
  for (const ext of AVATAR_EXTS) {
    const f = path.join(__dirname, 'data', 'ai-avatar.' + ext);
    try { if (fs.existsSync(f)) return { file: f, ext, mime: avatarMime(ext) }; } catch (e) {}
  }
  return null;
}
function clearAvatar() {
  for (const ext of AVATAR_EXTS) {
    try { fs.unlinkSync(path.join(__dirname, 'data', 'ai-avatar.' + ext)); } catch (e) {}
  }
}
function registerAiAvatar(app, opts) {
  const chatIp = (opts && opts.chatIp) || (q => String(q.ip || 'x'));
  const defaultLogo = (opts && opts.defaultLogo) || '';
  const H = {};
  const lim = (q, n) => { const ip = chatIp(q), t = Date.now(); H[ip] = (H[ip] || []).filter(x => t - x < 6e4); if (H[ip].length >= n) return false; H[ip].push(t); return true; };
  const needDev = (q, r) => {
    if (!isDevReq(app, q)) { r.status(403).json({ error: 'Hanya developer.' }); return false; }
    return true;
  };

  /* Sajikan avatar kustom (bila ada) atau logo default Arkael AI. */
  app.get('/ai-avatar.png', (q, r) => {
    const a = findAvatar();
    const f = a ? a.file : defaultLogo;
    const mime = a ? a.mime : 'image/png';
    if (!f) return r.status(404).json({ error: 'Avatar belum diatur.' });
    try {
      if (!fs.existsSync(f)) return r.status(404).json({ error: 'Avatar belum diatur.' });
    } catch (e) { return r.status(404).json({ error: 'Avatar belum diatur.' }); }
    r.set('X-Arkael-Avatar', a ? 'custom' : 'default');
    r.set('Cache-Control', 'no-cache');
    r.set('Content-Type', mime);
    r.sendFile(path.resolve(f));
  });

  /* Upload avatar baru (Dev-only): raw image/* atau JSON {image: dataURL base64}. */
  app.post('/api/dev/ai-avatar',
    require('express').raw({ type: 'image/*', limit: '2mb' }),
    async (q, r) => {
      if (!needDev(q, r)) return;
      if (!lim(q, 10)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
      try {
        const ct = String(q.headers['content-type'] || '');
        let buf = null;
        if (ct.indexOf('application/json') >= 0) {
          const b = q.body || {};
          const a = String(b.image || '').trim().replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
          if (!a) return r.status(400).json({ error: 'image (base64) wajib diisi.' });
          buf = Buffer.from(a, 'base64');
        } else {
          if (ct.indexOf('image/') < 0) return r.status(400).json({ error: 'Kirim file gambar (JPG/PNG/WebP) atau JSON {image: base64}.' });
          buf = q.body;
        }
        if (!buf || !Buffer.isBuffer(buf) || !buf.length) return r.status(400).json({ error: 'File gambar kosong.' });
        if (buf.length > AVATAR_MAX) return r.status(413).json({ error: 'File terlalu besar (maks 2 MB).' });
        const ext = sniffImage(buf);
        if (!ext) return r.status(400).json({ error: 'Format gambar tidak dikenali (pakai JPG/PNG/WebP).' });
        fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
        clearAvatar();
        fs.writeFileSync(path.join(__dirname, 'data', 'ai-avatar.' + ext), buf);
        r.json({ ok: true, url: '/ai-avatar.png?v=' + Date.now() });
      } catch (e) {
        console.log('[aiavatar] upload gagal: ' + String(e.message || e).slice(0, 200));
        return r.status(400).json({ error: String(e.message || e).slice(0, 300) });
      }
    });

  /* Hapus avatar kustom (Dev-only): kembali ke logo default. */
  app.delete('/api/dev/ai-avatar', (q, r) => {
    if (!needDev(q, r)) return;
    if (!lim(q, 10)) return r.status(429).json({ error: 'Terlalu sering, tunggu sebentar.' });
    clearAvatar();
    r.json({ ok: true });
  });
}

module.exports = { registerDevVoice, registerProVoice, registerAiAvatar, resolveCustom, speakCustom, fishSpeak, fishCreateVoice, fishKey, replicaSpeak, replicaCreateVoice, replicaKey, minimaxSpeak, minimaxCreateVoice, minimaxKey, getProvider, setProvider, loadMeta, saveMeta, _internals: { sniffAudio, sniffImage, findAvatar, cleanName, probeDuration, splitSpeakText, YT_HOSTS } };
