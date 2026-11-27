# Arkael Clipper

[🇬🇧 English](README.md) · 🇮🇩 Bahasa Indonesia

Aplikasi web kecil untuk memotong video menjadi klip vertikal 9:16. Aplikasi ini berjalan
di HP Android lewat **Termux** (Node.js, `yt-dlp`, dan `ffmpeg`) dan dibuka dari peramban
melalui tunnel Cloudflare.

## Instalasi dari nol (di Termux)

Gunakan Termux dari F-Droid atau GitHub. Versi lama dari Play Store sudah usang.

```bash
# 1. Izin penyimpanan (opsional, untuk membaca dan menulis folder Download)
termux-setup-storage

# 2. Perbarui paket
pkg update && pkg upgrade -y

# 3. Pasang paket yang dibutuhkan
pkg install -y git nodejs python ffmpeg cloudflared
pip install yt-dlp

# 4. Ambil proyek
git clone https://github.com/Arkael-Dev/Arkael-Cliper.git ~/clipweb
cd ~/clipweb

# 5. Pasang dependensi Node
npm install
```

## Menjalankan

```bash
cd ~/clipweb
yt-dlp --help 2>/dev/null | grep -q -- '--js-runtimes' && export YTDLP_JS=1
(nohup node server.js > server.log 2>&1 &)
termux-wake-lock
cloudflared tunnel --url http://localhost:3000
```

Buka alamat `https://xxxx.trycloudflare.com` yang muncul di terminal.
Alamat ini **berubah setiap kali** tunnel dijalankan ulang.

Cek apakah server hidup: `curl -s localhost:3000/api/health`

## Menghentikan

```bash
pkill -f "node server.js"; pkill cloudflared
```

## Memperbarui

```bash
cd ~/clipweb
git pull
npm install
```

Lalu jalankan ulang seperti pada bagian "Menjalankan".

## Catatan keamanan

- Panel **VPS / RDP manual** menyimpan data, termasuk kata sandi, dalam teks biasa di
  `vps.json`, dan alamat tunnel bersifat publik tanpa login. **Jangan simpan kata sandi VPS
  asli di sana.**
- `vps.json`, `server.log`, `out/`, dan `node_modules/` sudah tercantum di `.gitignore`
  supaya tidak ikut terunggah ke GitHub.
- Jangan pernah menyimpan token GitHub di dalam repositori.

## Batasan

- Tunnel Cloudflare tanpa akun tidak punya jaminan waktu aktif.
- Aplikasi ini butuh server Node yang aktif, jadi **tidak bisa** dihosting di GitHub Pages
  dan tidak cocok dijalankan terus-menerus di GitHub Actions. Untuk hosting yang selalu
  aktif, gunakan VPS.
- Unduh dan proses hanya konten yang Anda berhak menggunakannya.

## Masalah umum

| Masalah | Solusi |
| --- | --- |
| Unduhan gagal | `pip install -U yt-dlp` |
| Alamat tunnel tidak bisa dibuka | Tunggu sebentar, atau jalankan ulang `cloudflared` |
| Port 3000 sedang dipakai | `pkill -f "node server.js"`, lalu jalankan lagi |
| Termux mati saat layar padam | Jalankan `termux-wake-lock` dan matikan penghemat baterai untuk Termux |

## Lisensi

[MIT](LICENSE) © 2026 Arkael-Dev
