# Arkael Clipper

🌐 **Language / Bahasa:** [English](#english) · [Bahasa Indonesia](#bahasa-indonesia)

---

<a id="english"></a>

## English

A small web app that cuts a video into vertical 9:16 clips. It runs on your Android phone
inside **Termux** (Node.js + `yt-dlp` + `ffmpeg`) and is opened from a browser through a
Cloudflare tunnel.

### Install (from scratch, in Termux)

Use Termux from F-Droid or GitHub (the old Play Store version is outdated).

```bash
# 1. Storage permission (optional, to read/write the Download folder)
termux-setup-storage

# 2. Update packages
pkg update && pkg upgrade -y

# 3. Install requirements
pkg install -y git nodejs python ffmpeg cloudflared
pip install yt-dlp

# 4. Get the project
git clone https://github.com/Arkael-Dev/Arkael-Cliper.git ~/clipweb
cd ~/clipweb

# 5. Install Node dependencies
npm install
```

### Run

```bash
cd ~/clipweb
yt-dlp --help 2>/dev/null | grep -q -- '--js-runtimes' && export YTDLP_JS=1
(nohup node server.js > server.log 2>&1 &)
termux-wake-lock
cloudflared tunnel --url http://localhost:3000
```

Open the `https://xxxx.trycloudflare.com` address printed in the terminal.
The address **changes every time** you restart the tunnel.

Health check: `curl -s localhost:3000/api/health`

### Stop

```bash
pkill -f "node server.js"; pkill cloudflared
```

### Update

```bash
cd ~/clipweb
git pull
npm install
```

Then run it again as shown in "Run".

### Security notes

- The **VPS / RDP manual** panel stores entries, including passwords, as plain text in
  `vps.json`, and the tunnel address is public with no login. **Do not store real VPS
  passwords there.**
- `vps.json`, `server.log`, `out/` and `node_modules/` are listed in `.gitignore` so they
  are not uploaded to GitHub.
- Never commit a GitHub token to the repository.

### Limitations

- Cloudflare quick tunnels (no account) have no uptime guarantee.
- The app needs a running Node server, so it **cannot** be hosted on GitHub Pages and is not
  suited to run permanently on GitHub Actions. For always-on hosting, use a VPS.
- Only download and process content you have the right to use.

### Troubleshooting

| Problem | Fix |
| --- | --- |
| `yt-dlp` fails to download | `pip install -U yt-dlp` |
| Tunnel address does not open | Wait a moment, or restart `cloudflared` |
| Port 3000 already in use | `pkill -f "node server.js"`, then start again |
| Termux stops when the screen is off | Run `termux-wake-lock` and disable battery optimization for Termux |

### License

[MIT](LICENSE) © 2026 Arkael-Dev

---

<a id="bahasa-indonesia"></a>

## Bahasa Indonesia

Aplikasi web kecil untuk memotong video menjadi klip vertikal 9:16. Berjalan di HP Android
lewat **Termux** (Node.js + `yt-dlp` + `ffmpeg`) dan dibuka dari browser melalui tunnel
Cloudflare.

### Instalasi (dari nol, di Termux)

Pakai Termux dari F-Droid atau GitHub (versi lama dari Play Store sudah usang).

```bash
# 1. Izin penyimpanan (opsional, untuk membaca/menulis folder Download)
termux-setup-storage

# 2. Perbarui paket
pkg update && pkg upgrade -y

# 3. Pasang kebutuhan
pkg install -y git nodejs python ffmpeg cloudflared
pip install yt-dlp

# 4. Ambil proyek
git clone https://github.com/Arkael-Dev/Arkael-Cliper.git ~/clipweb
cd ~/clipweb

# 5. Pasang dependensi Node
npm install
```

### Menjalankan

```bash
cd ~/clipweb
yt-dlp --help 2>/dev/null | grep -q -- '--js-runtimes' && export YTDLP_JS=1
(nohup node server.js > server.log 2>&1 &)
termux-wake-lock
cloudflared tunnel --url http://localhost:3000
```

Buka alamat `https://xxxx.trycloudflare.com` yang muncul di terminal.
Alamat ini **berubah setiap kali** tunnel dijalankan ulang.

Cek server hidup: `curl -s localhost:3000/api/health`

### Menghentikan

```bash
pkill -f "node server.js"; pkill cloudflared
```

### Memperbarui

```bash
cd ~/clipweb
git pull
npm install
```

Lalu jalankan ulang seperti di bagian "Menjalankan".

### Catatan keamanan

- Panel **VPS / RDP manual** menyimpan data, termasuk password, dalam teks biasa di
  `vps.json`, dan alamat tunnel bersifat publik tanpa login. **Jangan simpan password VPS
  asli di sana.**
- `vps.json`, `server.log`, `out/` dan `node_modules/` sudah ada di `.gitignore` supaya
  tidak ikut terunggah ke GitHub.
- Jangan pernah menaruh token GitHub di dalam repo.

### Batasan

- Tunnel Cloudflare tanpa akun tidak punya jaminan uptime.
- Aplikasi ini butuh server Node yang aktif, jadi **tidak bisa** dihosting di GitHub Pages
  dan tidak cocok dijalankan terus-menerus di GitHub Actions. Untuk hosting yang selalu
  aktif, pakai VPS.
- Unduh dan proses hanya konten yang Anda berhak menggunakannya.

### Masalah umum

| Gejala | Solusi |
| --- | --- |
| `yt-dlp` gagal mengunduh | `pip install -U yt-dlp` |
| Alamat tunnel tidak bisa dibuka | Tunggu sebentar, atau jalankan ulang `cloudflared` |
| Port 3000 terpakai | `pkill -f "node server.js"`, lalu jalankan lagi |
| Termux mati saat layar padam | Jalankan `termux-wake-lock` dan matikan optimasi baterai untuk Termux |

### Lisensi

[MIT](LICENSE) © 2026 Arkael-Dev
