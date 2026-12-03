<div align="center">

# Arkael Clipper

### Video panjang jadi klip vertikal 9:16 otomatis pakai AI.

**Ubah video panjang jadi Shorts, Reels, dan TikTok siap posting** — AI yang cari momen terbaik, kasih caption terjemahan Indonesia, dan pasang watermark. Mulai Rp2.000 per klip, bayar QRIS.

<br>

<p>
  <a href="https://arkaelcliper.us.ci/"><img src="https://img.shields.io/website?url=https%3A%2F%2Farkaelcliper.us.ci%2F&label=arkaelcliper.us.ci&style=flat-square" alt="Website" height="20"></a>&nbsp;
  <a href="https://github.com/Arkael-Dev/Arkael-Cliper/stargazers"><img src="https://img.shields.io/github/stars/Arkael-Dev/Arkael-Cliper?style=flat-square" alt="GitHub Stars" height="20"></a>&nbsp;
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Arkael-Dev/Arkael-Cliper?style=flat-square" alt="License: MIT" height="20"></a>&nbsp;
  <img src="https://img.shields.io/badge/Mulai-Rp2.000-purple?style=flat-square" alt="Mulai Rp2.000" height="20">
</p>

<br>

<p>
  <a href="https://arkaelcliper.us.ci/"><strong>Website</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://t.me/arkaelcliper_bot"><strong>Bot Telegram</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/Arkael-Dev/Arkael-Cliper-App/releases"><strong>Aplikasi Android</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://github.com/Arkael-Dev/Arkael-Cliper-Windows/releases"><strong>Aplikasi Windows</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="https://arkaelai.us.ci/"><strong>Arkael AI</strong></a>
</p>

</div>

---

## Apa itu Arkael Clipper

Arkael Clipper adalah layanan web untuk memotong video panjang menjadi klip vertikal 9:16 yang siap diunggah ke TikTok, Instagram Reels, dan YouTube Shorts. Tempel link video atau unggah file, AI akan menemukan momen-momen terbaiknya, lalu kamu unduh klipnya.

- **Otomatis pakai AI** — tidak perlu edit manual.
- **Caption terjemahan Indonesia** — akurat, dengan gaya yang natural.
- **Watermark** — logo dan handle sosial, posisi bisa digeser.
- **Efek flip** — cerminkan video kalau perlu.
- **Voiceover AI** — ganti audio asli dengan narasi (suara Ardi), opsional.
- **Format 9:16** — siap posting ke TikTok, Reels, dan Shorts.

## Cara Pakai

1. Buka [arkaelcliper.us.ci](https://arkaelcliper.us.ci/).
2. Tempel link video (YouTube, TikTok, Instagram, dan lainnya) atau unggah file video.
3. Pilih durasi dan jumlah klip.
4. Atur caption, watermark, dan voiceover kalau perlu.
5. Render, lalu unduh klip 9:16 yang sudah jadi.

## Harga

| Paket | Harga |
| --- | --- |
| 1 Klip | Rp2.000 |
| 24 Jam | Rp5.000 |
| 3 Hari | Rp7.500 |
| 7 Hari | Rp10.000 |
| 14 Hari | Rp15.000 |
| 20 Hari | Rp25.000 |
| 30 Hari | Rp49.500 |

Paket berlaku sesuai masa aktifnya. Token yang sudah dibeli tetap mengikuti durasi awalnya.

## Cara Bayar

Bayar lewat QRIS (GoPay / ShopeePay / semua e-wallet). Setelah pembayaran terkonfirmasi, token langsung masuk dan bisa dipakai di web dan bot Telegram.

- Beli di web: pilih paket, bayar QRIS, token langsung aktif.
- Beli lewat bot: chat [@arkaelcliper_bot](https://t.me/arkaelcliper_bot), pilih paket, bayar, token dikirim ke chat.
- Kalau token tidak muncul setelah bayar, kirim bukti pembayaran lewat web atau bot — token akan muncul otomatis.

## Bot Telegram

Bot [@arkaelcliper_bot](https://t.me/arkaelcliper_bot) untuk beli token, cek sisa token, dan info promo. Bot juga mengirim pengingat 24 jam sebelum token habis.

## Aplikasi

- **Android** — unduh di [halaman rilis Arkael-Cliper-App](https://github.com/Arkael-Dev/Arkael-Cliper-App/releases).
- **Windows** — unduh di [halaman rilis Arkael-Cliper-Windows](https://github.com/Arkael-Dev/Arkael-Cliper-Windows/releases).

## Struktur Repo

```
Arkael-Cliper/
├── server.js        # Server Node.js / Express (API, render, pembayaran)
├── pay.js           # Pembayaran QRIS, token, dan bot Telegram
├── index.html       # Halaman utama (juga di public/index.html)
├── public/
│   └── index.html   # Halaman yang disajikan server
├── edge-tts.js      # Voiceover AI (suara Ardi)
├── trend.js         # Tren dan utilitas
├── monitor.js       # Monitor pesanan
├── package.json
├── .env.example     # Contoh variabel environment
└── .github/
    └── workflows/
        ├── deploy.yml  # Deploy otomatis ke VPS
        └── clip.yml    # Render klip manual (workflow_dispatch)
```

Repo ini berisi source code layanan Arkael Clipper. Layanan berjalan di VPS dan di-deploy otomatis setiap push ke branch `main`.

## Lisensi

[MIT](LICENSE) © 2026 Arkael-Dev
