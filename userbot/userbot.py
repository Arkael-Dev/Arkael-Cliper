#!/usr/bin/env python3
"""Arkael Userbot — auto-reply penjualan dari akun Telegram pribadi.

BUKAN Bot API: program ini login sebagai USER (MTProto/Telethon) memakai
API_ID + API_HASH dari https://my.telegram.org + nomor HP + kode login.
Semua kredensial dibaca dari file .env (lihat .env.example) — TIDAK ADA
kredensial apa pun di dalam kode ini.

PERILAKU (sesuai permintaan pemilik):
- HANYA membalas pesan PENJUALAN di chat privat: mau beli, tanya harga/paket,
  cara bayar QRIS, token belum masuk, cara pakai token. Pesan lain (curhat,
  tanya umum, coding, dsb) TIDAK dibalas — pemilik jawab sendiri.
- Jawaban natural seperti penjual asli (panggil pembeli "kak"), daftar
  harga rapi satu paket per baris, dari otak Arkael AI.
- HANYA membalas kalau pemilik sedang OFFLINE: tidak ada aktivitas
  (kirim pesan / baca chat) dalam 15 menit terakhir. Kalau pemilik sedang
  online, userbot TIDAK membalas apa-apa.
- HANYA chat privat. Grup/channel tidak pernah dibalas.
- Balasan dikirim sebagai pesan BIASA (tanpa quote, tanpa label
  "balasan otomatis") supaya terlihat seperti dibalas pemilik sendiri.
  Diakhiri satu kalimat natural: pemilik sedang offline, pembelian bisa
  langsung lewat bot @arkaelcliper_bot.
- Anti-spam: jeda acak 5-15 detik sebelum balas; maks 1 balasan otomatis
  per chat per 30 menit; diam kalau pemilik sudah balas sendiri di chat itu
  dalam 10 menit terakhir; saklar ".auto on" / ".auto off" di Saved Messages.

Jalankan: python3 userbot.py  (login interaktif sekali saat pertama kali;
session tersimpan di userbot.session — JANGAN dibagikan ke siapa pun.)
"""
import asyncio
import json
import logging
import os
import random
import re
import time

import aiohttp
from dotenv import load_dotenv
from telethon import TelegramClient, events

try:
    from telethon.tl.types import UpdateReadHistoryInbox
except Exception:  # stub tes tidak punya telethon.tl
    UpdateReadHistoryInbox = None

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("arkael-userbot")

# ------------------------------------------------------------------ konfigurasi
API_ID = int(os.getenv("API_ID", "0") or 0)
API_HASH = os.getenv("API_HASH", "")
PHONE = os.getenv("PHONE", "")
ARKAEL_BASE_URL = os.getenv("ARKAEL_BASE_URL", "https://arkaelcliper.us.ci/v1").rstrip("/")
ARKAEL_MODEL = os.getenv("ARKAEL_MODEL", "arkael-ai")
ARKAEL_API_KEY = os.getenv("ARKAEL_API_KEY", "").strip()  # boleh kosong = gerbang gratis
SESSION_NAME = os.getenv("SESSION_NAME", "userbot")
STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "auto_state.json")

REPLY_DELAY_MIN = 5     # jeda sebelum membalas (detik, acak)
REPLY_DELAY_MAX = 15
COOLDOWN_CHAT = 30 * 60  # maks 1 balasan otomatis per chat per 30 menit
OWNER_RECENT = 10 * 60   # diam kalau pemilik balas sendiri <10 menit lalu
OWNER_ACTIVE_WINDOW = 15 * 60  # pemilik dianggap online kalau ada aktivitas <15 mnt lalu

# ------------------------------------------------- filter: apa itu "penjualan"?
# Dicocokkan per KATA (word boundary) supaya "ai" tidak nyangkut di "baik",
# "lain", "main", dsb.
SALES_PATTERNS = [
    r"\bbeli\b", r"\bharga\b", r"\bpaket\b", r"\bqris\b", r"\bbayar\b",
    r"\bpembayaran\b", r"\btoken\b", r"\bklip\b", r"\bclipper\b",
    r"\barkael\b", r"\border\b", r"\bpromo\b", r"\bdiskon\b",
    r"\bperpanjang\b", r"\bsonnet\b", r"\bhemat\b", r"\btop\s?up\b",
    r"\bcara beli\b", r"\bberapa\b", r"\bbiaya\b", r"\btarif\b",
    r"\bminat\b", r"\bbelum masuk\b", r"\bbelum dapat\b",
    r"\bcara pakai\b", r"\btestimoni\b", r"\bgopay\b", r"\bshopeepay\b",
    r"\bdana\b", r"\bovo\b", r"\btransfer\b", r"\bcek harga\b",
    r"\bdaftar harga\b", r"\bsewa\b", r"\blangganan\b",
    r"\bpromax\b", r"\bmuse\b",
]
SALES_RE = re.compile("|".join(SALES_PATTERNS), re.IGNORECASE)
# Sengaja TIDAK ada pola "\bai", "\bpro", "\bmau" sendirian: terlalu umum
# ("kamu AI ya?", "mau nanya", "kamu pro ya?") dan hampir selalu sudah
# ketangkap pola lain kalau memang jualan ("mau beli" -> beli, dst).


def is_sales(text: str) -> bool:
    """True kalau pesan berkaitan dengan penjualan. Selain itu False."""
    if not text or not text.strip():
        return False
    return bool(SALES_RE.search(text.strip()))


# ------------------------------------------------------------- otak: Arkael AI
SYSTEM_PROMPT = """Kamu asisten penjualan Arkael Clipper & Arkael AI di Telegram pribadi pemiliknya.
Jawab seperti PENJUAL ASLI: panggil pembeli "kak", bahasa Indonesia santai sopan, natural, profesional.
JANGAN pakai markdown, JANGAN pakai label "balasan otomatis", JANGAN sebut nama Arif, JANGAN basa-basi.
Kalau ditanya harga: tulis daftar harga yang RELEVAN SAJA, satu paket per baris, rapi — jangan satu paragraf padat.
Maksimal 5 kalimat pendek, atau satu daftar harga + 1-2 kalimat.
Akhiri dengan satu kalimat natural: kamu sedang offline dulu, tapi pembelian bisa langsung lewat bot @arkaelcliper_bot, token dikirim otomatis setelah lunas.
JANGAN jawab topik di luar penjualan — kalau pertanyaannya bukan soal penjualan, jawab persis: "Untuk itu silakan tunggu saya balas langsung ya kak."

FAKTA (pakai hanya ini, jangan mengarang harga):
- Arkael Clipper (potong video jadi klip TikTok/Reels/Shorts): 1 klip Rp2.000, 24 jam Rp5.000, 3 hari Rp7.500, 7 hari Rp10.000, 14 hari Rp15.000, 20 hari Rp25.000, 30 hari Rp49.500.
- Arkael AI (chat AI + API, 19 model): Spesial Hemat 10jt token Rp3.000; 10jt Rp5.000; 20jt Rp10.000; 50jt Rp18.000; 100jt Rp25.000; 200jt Rp45.000; 500jt Rp105.000; 1 miliar Rp200.000; 2 miliar Rp400.000; Spesial Sonnet Rp50.000; Spesial ProMax Rp50.000.
- Bayar: QRIS (GoPay, ShopeePay, DANA, OVO, m-banking). Nominal harus persis.
- Beli: lewat bot Telegram @arkaelcliper_bot (ketik /paket atau /aipaket) atau web arkaelcliper.us.ci / arkaelai.us.ci.
- Setelah bayar lunas, token/API key dikirim otomatis ke chat bot @arkaelcliper_bot.
- Token belum masuk: pastikan sudah tekan Start di bot @arkaelcliper_bot, lalu kirim screenshot bukti bayar ke bot itu.
"""


def build_messages(user_text: str):
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_text},
    ]


async def ask_ai(user_text: str) -> str | None:
    """Tanya Arkael AI. Kembalikan jawaban teks, atau None kalau gagal."""
    headers = {"Content-Type": "application/json"}
    if ARKAEL_API_KEY:
        headers["Authorization"] = "Bearer " + ARKAEL_API_KEY
    payload = {
        "model": ARKAEL_MODEL,
        "messages": build_messages(user_text),
        "max_tokens": 220,
        "temperature": 0.3,
    }
    try:
        async with aiohttp.ClientSession() as s:
            async with s.post(
                ARKAEL_BASE_URL + "/chat/completions",
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=60),
            ) as r:
                data = await r.json()
        if r.status != 200:
            log.warning("Arkael AI HTTP %s: %s", r.status, str(data)[:200])
            return None
        text = (data["choices"][0]["message"]["content"] or "").strip()
        return text or None
    except Exception as e:  # noqa: BLE001 - gagal AI = diam, jangan crash
        log.warning("Arkael AI gagal: %s", e)
        return None


FALLBACK_REPLY = (
    "Halo kak, beli paket bisa lewat bot @arkaelcliper_bot — ketik /paket "
    "(Clipper) atau /aipaket (Arkael AI). Bayar QRIS, token dikirim "
    "otomatis setelah lunas. Saya lagi offline dulu ya kak."
)


# ------------------------------------------------------------------- state
def load_state() -> dict:
    try:
        with open(STATE_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"enabled": True}


def save_state(state: dict) -> None:
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(state, f)
    except OSError as e:
        log.warning("tidak bisa simpan state: %s", e)


state = load_state()
last_auto_reply: dict[int, float] = {}   # chat_id -> waktu balasan otomatis terakhir
last_owner_reply: dict[int, float] = {}  # chat_id -> waktu pemilik balas sendiri
# Kapan pemilik terakhir aktif (kirim pesan / baca chat, di chat mana pun).
# Diisi waktu start: anggap pemilik online dulu (aman) sampai 15 menit tanpa aktivitas.
last_owner_active: float = time.time()

client = TelegramClient(SESSION_NAME, API_ID, API_HASH)


# ------------------------------------------------------------------ handler
@client.on(events.NewMessage(outgoing=True))
async def on_outgoing(event):
    """Catat kapan pemilik balas sendiri; tangani saklar .auto di Saved Messages."""
    global last_owner_active
    try:
        # Pesan keluar di chat mana pun = pemilik sedang online.
        last_owner_active = time.time()
        chat_id = event.chat_id
        text = (event.raw_text or "").strip()
        me = await client.get_me()
        # Saved Messages = chat dengan diri sendiri
        if chat_id == me.id:
            low = text.lower()
            if low == ".auto off":
                state["enabled"] = False
                save_state(state)
                await event.reply("Auto-reply dimatikan. Nyalakan lagi: .auto on")
                return
            if low == ".auto on":
                state["enabled"] = True
                save_state(state)
                await event.reply("Auto-reply dinyalakan.")
                return
            return
        if event.is_private:
            last_owner_reply[chat_id] = time.time()
    except Exception as e:  # noqa: BLE001
        log.warning("on_outgoing gagal: %s", e)


# Sinyal "pemilik sedang online" kedua: pemilik membaca chat di HP/aplikasi
# lain (Telegram mengirim UpdateReadHistoryInbox ke semua sesi akun).
_RawEvent = getattr(events, "Raw", None)
if _RawEvent is not None:
    @client.on(_RawEvent)
    async def on_raw(event):
        """Pemilik membaca chat di perangkat lain = dia online."""
        global last_owner_active
        try:
            if UpdateReadHistoryInbox is not None and isinstance(event.update, UpdateReadHistoryInbox):
                last_owner_active = time.time()
        except Exception:
            pass


@client.on(events.NewMessage(incoming=True))
async def on_incoming(event):
    try:
        if not state.get("enabled", True):
            return
        if not event.is_private:
            return  # grup/channel jangan dibalas
        sender = await event.get_sender()
        if not sender or getattr(sender, "bot", False):
            return  # jangan balas bot lain
        text = (event.raw_text or "").strip()
        if not text:
            return  # foto/stiker tanpa teks: tidak bisa dinilai, diam saja
        if not is_sales(text):
            return  # bukan penjualan: biarkan pemilik jawab sendiri

        chat_id = event.chat_id
        now = time.time()
        if now - last_owner_active < OWNER_ACTIVE_WINDOW:
            return  # pemilik sedang online: jangan balas apa-apa
        if now - last_auto_reply.get(chat_id, 0) < COOLDOWN_CHAT:
            return  # sudah dibalas otomatis <30 menit lalu di chat ini
        if now - last_owner_reply.get(chat_id, 0) < OWNER_RECENT:
            return  # pemilik baru saja balas sendiri <10 menit lalu

        # Jeda acak supaya terasa natural, bukan robot instan.
        await asyncio.sleep(random.uniform(REPLY_DELAY_MIN, REPLY_DELAY_MAX))
        # Cek ulang setelah jeda: pemilik mungkin sudah membalas / online saat kita menunggu.
        if time.time() - last_owner_reply.get(chat_id, 0) < OWNER_RECENT:
            return
        if time.time() - last_owner_active < OWNER_ACTIVE_WINDOW:
            return  # pemilik baru saja online
        if not state.get("enabled", True):
            return

        answer = await ask_ai(text)
        if not answer:
            answer = FALLBACK_REPLY
        # Batasi panjang: jawaban AI yang kepanjangan dipotong rapi.
        if len(answer) > 1000:
            answer = answer[:1000].rsplit(" ", 1)[0] + "…"
        # Pesan BIASA (bukan reply/quote) supaya terlihat seperti dibalas pemilik.
        await event.respond(answer)
        last_auto_reply[chat_id] = time.time()
        log.info("auto-reply ke chat %s: %s", chat_id, text[:60])
    except Exception as e:  # noqa: BLE001 - satu chat gagal jangan matikan bot
        log.warning("on_incoming gagal: %s", e)


async def main():
    if not API_ID or not API_HASH:
        log.error("API_ID / API_HASH kosong. Isi file .env dulu (lihat .env.example).")
        return
    await client.start(phone=PHONE or None)
    me = await client.get_me()
    log.info("login sebagai %s (id %s). Auto-reply: %s",
             getattr(me, "username", "?"), me.id,
             "ON" if state.get("enabled", True) else "OFF")
    log.info("Saklar: kirim .auto off / .auto on di Saved Messages.")
    await client.run_until_disconnected()


if __name__ == "__main__":
    asyncio.run(main())
