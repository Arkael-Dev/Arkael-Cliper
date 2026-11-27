# Arkael Clipper

Web pemotong video ke format 9:16 (vertikal) yang berjalan di HP lewat **Termux**.
Server Node.js + `yt-dlp` + `ffmpeg`, dibuka dari browser lewat tunnel Cloudflare.

## Instalasi dari nol (Termux)

Pakai Termux dari F-Droid atau GitHub, bukan versi lama dari Play Store.

```bash
# 1. Izin penyimpanan (opsional, untuk mengambil/menyimpan file di Download)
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

## Menjalankan

```bash
cd ~/clipweb
yt-dlp --help 2>/dev/null | grep -q -- '--js-runtimes' && export YTDLP_JS=1
(nohup node server.js > server.log 2>&1 &)
termux-wake-lock
cloudflared tunnel --url http://localhost:3000
```

Buka alamat `https://xxxx.trycloudflare.com` yang muncul di terminal.
Alamat ini **berubah setiap kali tunnel dijalankan ulang**.

Cek server hidup: `curl -s localhost:3000/api/health`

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

Lalu jalankan ulang seperti di bagian "Menjalankan".

## Catatan keamanan

- Panel **VPS / RDP manual** menyimpan data (termasuk password) dalam teks biasa di `vps.json`,
  dan alamat tunnel bersifat publik tanpa login. **Jangan simpan password VPS asli di sana.**
- `vps.json`, `server.log`, `out/` dan `node_modules/` sudah ada di `.gitignore`
  supaya tidak ikut terunggah ke GitHub.
- Jangan pernah menaruh token GitHub di dalam repo.

## Batasan

- Tunnel Cloudflare tanpa akun tidak punya jaminan uptime.
- Aplikasi ini butuh server Node yang aktif, jadi **tidak bisa** dihosting di GitHub Pages
  dan tidak cocok dijalankan terus-menerus di GitHub Actions.
- Untuk hosting yang selalu aktif, pakai VPS.

## Masalah umum

| Gejala | Solusi |
| --- | --- |
| `yt-dlp` gagal mengunduh | `pip install -U yt-dlp` |
| Alamat tunnel tidak bisa dibuka | Tunggu sebentar, atau jalankan ulang `cloudflared` |
| Port 3000 terpakai | `pkill -f "node server.js"` lalu jalankan lagi |
| Termux mati saat layar padam | Jalankan `termux-wake-lock`, matikan optimasi baterai untuk Termux |

## Lisensi

Tambahkan file `LICENSE` sesuai kebutuhan.
