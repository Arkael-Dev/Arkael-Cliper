/* edge-tts.js — Suara AI Microsoft Edge (Neural, gratis, tanpa API key/billing)
   Dipakai server untuk membacakan jawaban Chat AI (POST /api/tts).
   Suara Indonesia: id-ID-ArdiNeural (cowok), id-ID-GadisNeural (cewek).
   CATATAN: ini endpoint tidak resmi milik Microsoft (dipakai fitur Read Aloud
   Edge). Gratis dan sudah lama dipakai banyak orang, tapi Microsoft beberapa
   kali mengubah syarat auth-nya (terakhir: butuh TrustedClientToken +
   Sec-MS-GEC + endpoint baru api.msedgeservices.com, Okt 2026). Kalau suatu
   hari berubah lagi, /api/tts akan error dan tombol suara di chat berhenti
   bunyi (chat teks tetap jalan). */
const WebSocket = require('ws');
const crypto = require('crypto');

/* Token klien tepercaya Edge (konstanta publik, dipakai semua klien edge-tts). */
const TRUSTED_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
/* Versi Chromium yang dilaporkan Edge saat ini — User-Agent dan
   Sec-MS-GEC-Version harus cocok, kalau tidak handshake ditolak. */
const CHROMIUM = '143.0.3650.75';
const CHROMIUM_MAJOR = '143';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + CHROMIUM_MAJOR + '.0.0.0 Safari/537.36 Edg/' + CHROMIUM_MAJOR + '.0.0.0';
const ORIGIN = 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold';
const VOICES = { ardi: 'id-ID-ArdiNeural', gadis: 'id-ID-GadisNeural' };
const DEFAULT_VOICE = VOICES.ardi;
/* Kecepatan bicara (SSML prosody rate). */
const RATES = { lambat: 'slow', sedang: 'medium', cepat: 'fast' };

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function dateStr() { return new Date().toString(); }

/* Sec-MS-GEC: SHA-256 (hex huruf besar) dari "<winTicks><token>".
   winTicks = waktu Unix + offset epoch Windows, dibulatkan ke bawah ke
   kelipatan 300 detik, lalu dikali 10^7 (detik -> tick 100-nanodetik). */
function secMsGec() {
  const winTicks = Math.floor((Math.floor(Date.now() / 1000) + 11644473600) / 300) * 300 * 10000000;
  return crypto.createHash('sha256').update(String(winTicks) + TRUSTED_TOKEN).digest('hex').toUpperCase();
}

/* Agent proxy (hanya kalau env https_proxy ada — dipakai saat testing lokal;
   di VPS tidak ada proxy, koneksi langsung). */
function proxyAgent() {
  const p = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || process.env.HTTP_PROXY;
  if (!p) return undefined;
  try { const { HttpsProxyAgent } = require('https-proxy-agent'); return new HttpsProxyAgent(p); } catch (e) { return undefined; }
}

/* text -> Buffer MP3. Timeout 25 detik. rate: lambat/sedang/cepat. */
function edgeTTS(text, voiceName, rate) {
  return new Promise((resolve, reject) => {
    text = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 2000);
    if (!text) return reject(new Error('Teks kosong.'));
    voiceName = VOICES[voiceName] || voiceName || DEFAULT_VOICE;
    if (!Object.values(VOICES).includes(voiceName)) voiceName = DEFAULT_VOICE;
    const rateVal = RATES[String(rate || '').toLowerCase()] || 'medium';
    const reqId = crypto.randomUUID();
    const connId = crypto.randomUUID().replace(/-/g, '');
    /* muid: cookie 32-hex yang dikirim Edge tiap koneksi (wajib di endpoint baru). */
    const muid = crypto.randomBytes(16).toString('hex');
    const url = 'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1'
      + '?Ocp-Apim-Subscription-Key=' + TRUSTED_TOKEN
      + '&Sec-MS-GEC=' + secMsGec()
      + '&Sec-MS-GEC-Version=1-' + CHROMIUM
      + '&ConnectionId=' + connId;
    const chunks = [];
    let done = false;
    let ws = null;
    let gotMsg = false;
    const timer = setTimeout(() => finish(new Error('Suara AI tidak merespons (timeout 25 dtk).')), 25000);
    const finish = (err, buf) => {
      if (done) return; done = true; clearTimeout(timer);
      try { if (ws) ws.close(); } catch (e) {}
      if (err) reject(err);
      else if (!buf || !buf.length) reject(new Error('Suara gagal dibuat (audio kosong).'));
      else resolve(buf);
    };
    try {
      ws = new WebSocket(url, {
        agent: proxyAgent(),
        headers: {
          'User-Agent': UA,
          'Origin': ORIGIN,
          'Pragma': 'no-cache',
          'Cache-Control': 'no-cache',
          'Cookie': 'muid=' + muid
        }
      });
    } catch (e) { return finish(e); }
    ws.on('open', () => {
      console.log('[tts] ws terbuka, kirim config+ssml');
      const cfg = 'X-Timestamp:' + dateStr() + '\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}';
      ws.send(cfg);
      const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='id-ID'><voice name='" + voiceName + "'><prosody rate='" + rateVal + "'>" + esc(text) + '</prosody></voice></speak>';
      const msg = 'X-RequestId:' + reqId + '\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:' + dateStr() + '\r\nPath:ssml\r\n\r\n' + ssml;
      ws.send(msg);
    });
    ws.on('message', (data, isBinary) => {
      /* PENTING (bug 2 Des 2026): di library "ws" v8 ke atas, pesan TEKS
         diterima sebagai Buffer dengan isBinary=false, BUKAN string.
         Kode lama memeriksa typeof data === 'string' sehingga pesan teks
         (termasuk Path:turn.end) tidak pernah dikenali dan request selalu
         timeout 25 detik. Sekarang pakai isBinary. */
      if (!isBinary) {
        const t = data.toString();
        if (!gotMsg) { gotMsg = true; console.log('[tts] TEXT pertama: ' + t.slice(0, 120).replace(/\r\n/g, ' | ')); }
        if (t.includes('Path:turn.end')) finish(null, Buffer.concat(chunks));
        return;
      }
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      // Frame biner: 2 byte big-endian = panjang header, lalu header teks, lalu MP3.
      if (buf.length < 2) return;
      const hlen = buf.readUInt16BE(0);
      if (buf.length < 2 + hlen) return;
      const header = buf.slice(2, 2 + hlen).toString('utf8');
      if (header.includes('Path:audio')) {
        const audio = buf.slice(2 + hlen);
        if (audio.length) chunks.push(audio);
      }
    });
    ws.on('error', (e) => { console.log('[tts] error: ' + String(e.message || e).slice(0, 120)); finish(new Error('Suara AI gagal terhubung: ' + String(e.message || e).slice(0, 120))); });
    ws.on('close', (code, reason) => {
      console.log('[tts] close: ' + code + ' ' + String(reason || '').slice(0, 100));
      if (!done) finish(chunks.length ? null : new Error('Suara AI terputus.'), chunks.length ? Buffer.concat(chunks) : null);
    });
    ws.on('unexpected-response', (req, res) => {
      finish(new Error('Suara AI ditolak Microsoft (HTTP ' + (res && res.statusCode) + '). Mungkin Microsoft mengubah syarat auth lagi.'));
    });
  });
}

module.exports = { edgeTTS, VOICES, DEFAULT_VOICE };
