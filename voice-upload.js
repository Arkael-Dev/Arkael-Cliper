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
     FISH_AUDIO_API_KEY (fallback FISH_API_KEY) — JANGAN tulis kunci di sini.
   - Tanpa kunci Fish: upload + simpan + pilih TETAP jalan; TTS suara kustom
     fallback ke suara bawaan (Ardi/Gadis) dan memberi header
     X-Arkael-Voice-Fallback: fish-key-missing. Pemilik perlu daftar di
     fish.audio dan isi key itu bila mau cloning jalan (kuota gratis
     Fish Audio +/-7 menit/bulan; model default s2.1-pro-free).
   - Keamanan: semua endpoint /api/dev/voice/* HANYA untuk developer
     (app.locals.chatAuth().dev — cookie dev yang sama seperti akses dev
     lainnya); selain itu 403. Batas file 10 MB, durasi 5-60 detik (lebih
     panjang dipotong otomatis ke 60 detik pertama); hanya file audio;
     nama file disanitasi; id dibuat server (tanpa path traversal).
   - TTS suara kustom juga HANYA untuk developer (cek dev di /api/tts):
     non-dev yang meminta voice 'custom' diam-diam dapat suara bawaan.
   Dipakai arkael-ai.js: require('./voice-upload').registerDevVoice(app,{chatIp})
   + resolveCustom() + speakCustom() di handler /api/tts. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const VOICES_DIR = () => path.join(__dirname, 'data', 'voices');
const META_FILE = () => path.join(VOICES_DIR(), 'meta.json');
const MAX_BYTES = 10 * 1024 * 1024;      // 10 MB
const MIN_SEC = 5, MAX_SEC = 60;         // durasi referensi 5-60 detik
const FISH_BASE = () => String(process.env.FISH_AUDIO_BASE || 'https://api.fish.audio').replace(/\/+$/, '');
const fishKey = () => String(process.env.FISH_AUDIO_API_KEY || process.env.FISH_API_KEY || '').trim();
const fishModel = () => String(process.env.FISH_AUDIO_MODEL || 's2.1-pro-free').trim();
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);

/*--- store (data/voices/meta.json): {voices:[{id,name,file,duration,created,source,sourceUrl,fishVoiceId,fishState}], activeId} ---*/
function loadMeta() {
  try {
    const j = JSON.parse(fs.readFileSync(META_FILE(), 'utf8'));
    if (j && Array.isArray(j.voices)) return { voices: j.voices, activeId: j.activeId || null };
  } catch (e) {}
  return { voices: [], activeId: null };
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
async function fishCreateVoice({ title, filePath }) {
  const key = fishKey();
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
  if (!r.ok) throw new Error('Fish Audio menolak pembuatan suara (HTTP ' + r.status + '): ' + txt.slice(0, 200));
  let j = null; try { j = JSON.parse(txt); } catch (e) {}
  const id = j && String(j.id || j._id || '');
  if (!id) throw new Error('Fish Audio tidak mengembalikan id suara.');
  return { fishVoiceId: id, state: String((j && j.state) || 'ready') };
}
async function fishSpeak(text, referenceId) {
  const key = fishKey();
  if (!key) { const e = new Error('FISH_AUDIO_API_KEY belum diisi di server.'); e.needKey = true; throw e; }
  const r = await fetch(FISH_BASE() + '/v1/tts', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', model: fishModel() },
    body: JSON.stringify({ text: String(text || '').slice(0, 2000), reference_id: referenceId, format: 'mp3' }),
    signal: AbortSignal.timeout(60000)
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error('Fish Audio TTS gagal (HTTP ' + r.status + '): ' + t.slice(0, 200));
  }
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length) throw new Error('Fish Audio mengembalikan audio kosong.');
  return buf;
}
/* Bicara dengan suara kustom: daftarkan dulu ke Fish bila belum (lazy —
   jadi upload tanpa key tetap bisa dipakai setelah key diisi), lalu TTS. */
async function speakCustom(text, voice) {
  if (!voice) throw new Error('Suara kustom tidak ditemukan.');
  if (!voice.fishVoiceId) {
    const made = await fishCreateVoice({ title: voice.name, filePath: path.join(VOICES_DIR(), voice.file) });
    voice.fishVoiceId = made.fishVoiceId; voice.fishState = made.state || 'ready';
    const m = loadMeta();
    const v = m.voices.find(x => x.id === voice.id);
    if (v) { v.fishVoiceId = voice.fishVoiceId; v.fishState = voice.fishState; saveMeta(m); }
  }
  return fishSpeak(text, voice.fishVoiceId);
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

/*--- simpan file referensi yang sudah divalidasi (durasi + Fish opsional) ---*/
async function storeVoice({ tmpPath, ext, name, source, sourceUrl }) {
  let dur = await probeDuration(tmpPath);
  let trimmed = false;
  if (dur < MIN_SEC) { try { fs.unlinkSync(tmpPath); } catch (e) {} throw new Error('Audio terlalu pendek (' + Math.round(dur) + ' detik). Minimal ' + MIN_SEC + ' detik suara yang jelas.'); }
  if (dur > MAX_SEC) { await trimAudio(tmpPath, MAX_SEC); dur = MAX_SEC; trimmed = true; }
  const id = newId();
  const file = id + '.' + ext;
  const finalPath = path.join(VOICES_DIR(), file);
  fs.mkdirSync(VOICES_DIR(), { recursive: true });
  fs.renameSync(tmpPath, finalPath);
  const meta = loadMeta();
  const rec = { id, name: cleanName(name), file, duration: Math.round(dur * 10) / 10, created: Date.now(), source, sourceUrl: sourceUrl || '', fishVoiceId: null, fishState: fishKey() ? 'pending' : 'no-key', trimmed: !!trimmed };
  meta.voices.push(rec);
  saveMeta(meta);
  /* Daftarkan ke Fish bila ada key — gagal Fish TIDAK menggagalkan upload. */
  if (fishKey()) {
    try {
      const made = await fishCreateVoice({ title: rec.name, filePath: finalPath });
      rec.fishVoiceId = made.fishVoiceId; rec.fishState = made.state || 'ready';
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.fishVoiceId = rec.fishVoiceId; v2.fishState = rec.fishState; saveMeta(m2); }
    } catch (e) {
      rec.fishState = 'error: ' + String(e.message || e).slice(0, 120);
      const m2 = loadMeta(); const v2 = m2.voices.find(x => x.id === id);
      if (v2) { v2.fishState = rec.fishState; saveMeta(m2); }
      console.log('[devvoice] Fish create gagal (upload tetap tersimpan): ' + String(e.message || e).slice(0, 150));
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
  const pub = v => ({ id: v.id, name: v.name, duration: v.duration, created: v.created, source: v.source, fishVoiceId: v.fishVoiceId || null, fishState: v.fishState || 'no-key', trimmed: !!v.trimmed });

  /* Daftar suara + status kunci Fish + suara aktif. */
  app.get('/api/dev/voices', (q, r) => {
    if (!needDev(q, r)) return;
    const m = loadMeta();
    r.json({ fishConfigured: !!fishKey(), fishModel: fishModel(), activeId: m.activeId, voices: m.voices.map(pub) });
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
            await run('yt-dlp', ['-x', '--audio-format', 'mp3', '--audio-quality', '0', '--no-playlist', '-o', tmpBase + '.%(ext)s', '--', url], 120000);
          } catch (e) {
            return r.status(502).json({ error: 'Gagal mengambil audio YouTube: ' + String(e.message || e).slice(0, 200) });
          }
          const tmpPath = tmpBase + '.mp3';
          if (!fs.existsSync(tmpPath)) return r.status(502).json({ error: 'yt-dlp tidak menghasilkan file audio.' });
          const rec = await storeVoice({ tmpPath, ext: 'mp3', name: name || ('YouTube ' + (u.hostname || '')), source: 'youtube', sourceUrl: url });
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
        const rec = await storeVoice({ tmpPath, ext, name, source: 'upload', sourceUrl: '' });
        return r.json({ ok: true, voice: pub(rec) });
      } catch (e) {
        console.log('[devvoice] upload gagal: ' + String(e.message || e).slice(0, 200));
        return r.status(400).json({ error: String(e.message || e).slice(0, 300) });
      }
    });
}

module.exports = { registerDevVoice, resolveCustom, speakCustom, fishSpeak, fishCreateVoice, fishKey, loadMeta, saveMeta, _internals: { sniffAudio, cleanName, probeDuration, YT_HOSTS } };
