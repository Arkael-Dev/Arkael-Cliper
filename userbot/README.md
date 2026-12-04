# Arkael Userbot — Auto-Reply Penjualan Telegram

Program kecil yang login ke Telegram **pakai akun pribadimu sendiri** (bukan Bot API)
dan membalas otomatis pesan **penjualan** saat kamu lagi offline. Otaknya Arkael AI.

## Yang dibalas (dan yang tidak)

- **Dibalas:** mau beli, tanya harga/paket, cara bayar QRIS, token belum masuk,
  cara pakai token. Jawaban natural seperti penjual asli (panggil pembeli
  "kak"), daftar harga rapi per baris, dikirim sebagai pesan biasa tanpa
  label "balasan otomatis" dan tanpa quote — supaya terlihat seperti
  dibalas pemilik sendiri.
- **TIDAK dibalas:** curhat, tanya umum, coding, sapaan biasa. Itu urusanmu.
- **Hanya chat privat.** Grup, channel, dan bot lain tidak pernah dibalas.
- **Anti-spam:** jeda acak 5–15 detik sebelum membalas (biar natural), maksimal
  1 balasan otomatis per chat per 30 menit, dan diam kalau kamu sudah membalas
  sendiri di chat itu dalam 10 menit terakhir.
- **Hanya saat kamu offline:** userbot TIDAK membalas apa-apa selama kamu
  sedang online — online = kamu kirim pesan atau baca chat di Telegram
  dalam 15 menit terakhir (di chat mana pun). Begitu kamu offline 15 menit,
  dia yang jawab pesan jualan. Hanya chat privat — grup tidak pernah dibalas.
- Setiap balasan diakhiri satu kalimat natural bahwa pemilik sedang offline
  dan pembelian bisa langsung lewat bot @arkaelcliper_bot (token dikirim
  otomatis setelah lunas).

## Risiko — baca dulu

Ini **bukan fitur resmi Telegram**. Akun pribadi yang ketahuan balas otomatis
terus-terusan bisa **dibatasi sementara** (flood wait) atau, kalau parah, diblokir.
Itu sebabnya batas di atas dibuat ketat. Kalau suatu hari akunmu kena pembatasan,
matikan userbotnya (`.auto off` di Saved Messages, lalu stop service-nya) dan
tunggu sampai pulih. Jangan pernah membagikan file `userbot.session` atau `.env`
ke siapa pun — itu sama kuatnya dengan password akunmu.

## Setup (VPS Ubuntu, satu kali)

### 1. Ambil API ID & API Hash (di HP, 2 menit)

1. Buka `https://my.telegram.org` di Chrome HP.
2. Login pakai **nomor HP akun Telegram-mu**, masukkan kode yang dikirim Telegram.
3. Pilih menu **API development tools**.
4. Isi App title: `Arkael Userbot`, Platform: pilih yang mana saja, lalu Create.
5. Catat **api_id** (angka) dan **api_hash** (huruf-angka). Ini bukan password,
   tapi tetap jangan disebar.

### 2. File sudah di VPS (otomatis)

Folder ini ikut ter-deploy otomatis lewat GitHub ke `/home/clip/clipweb/userbot`.
Tidak perlu disalin manual. Isinya: `userbot.py`, `requirements.txt`,
`.env.example`, `arkael-userbot.service`, `README.md`.

### 3. Install + login (tempel SATU perintah ini di terminal VPS)

**Penting:** kamu login sebagai `administrator`, tapi folder userbot milik user
`clip` — administrator tidak boleh masuk ke sana. Jadi bagian install + login
dijalankan sebagai `clip` (`sudo -u clip`), bagian service tetap `sudo` biasa.

```bash
sudo -u clip bash -c 'cd /home/clip/clipweb/userbot && python3 -m venv venv && venv/bin/pip install -q -r requirements.txt && cp -n .env.example .env && read -p "API ID Telegram: " AID && read -p "API Hash Telegram: " AHASH && read -p "Nomor HP (cth 6281234567890): " PHONE && printf "API_ID=%s\nAPI_HASH=%s\nPHONE=%s\nARKAEL_API_KEY=\n" "$AID" "$AHASH" "$PHONE" > .env && venv/bin/python userbot.py'; sudo cp /home/clip/clipweb/userbot/arkael-userbot.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now arkael-userbot && sleep 3 && sudo systemctl status arkael-userbot --no-pager | head -12
```

- Perintah ini membuat venv, install Telethon, mengisi `.env` (API ID, API Hash,
  nomor HP — `ARKAEL_API_KEY` dikosongkan = gerbang gratis Arkael AI, jatah
  200rb token/hari), lalu login sekali.
- Kalau diminta kode: cek Telegram (chat **Telegram** resmi) — masukkan kodenya.
- Kalau kamu pakai verifikasi 2 langkah: masukkan password 2FA-mu.
- Kalau muncul `login sebagai ... Auto-reply: ON`, berhasil. Tekan `Ctrl+C` —
  perintah lanjut sendiri memasang + menjalankan service.
- File `userbot.session` sekarang ada di folder ini. **Jangan pernah dibagikan
  atau di-upload ke mana pun.**

### 4. Selesai. Cek berkala

```bash
sudo journalctl -u arkael-userbot -f
```

## Saklar darurat

Dari Telegram-mu sendiri, buka **Saved Messages** (chat ke diri sendiri) lalu kirim:

```text
.auto off
```

untuk mematikan auto-reply (program tetap jalan, tapi diam). Nyalakan lagi:

```text
.auto on
```

## Berhenti total

```bash
sudo systemctl stop arkael-userbot && sudo systemctl disable arkael-userbot
```

## Kalau ada yang rusak

- `API_ID / API_HASH kosong` → isi `.env` (langkah 4).
- `FloodWaitError` / akun dibatasi → matikan service, tunggu beberapa jam.
  Kurangi agresivitas? Edit angka di `userbot.py` (`COOLDOWN_CHAT`,
  `REPLY_DELAY_MIN/MAX`).
- Harga/paket berubah → edit teks `SYSTEM_PROMPT` di `userbot.py`, lalu
  `sudo systemctl restart arkael-userbot`.
