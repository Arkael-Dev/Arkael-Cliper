"""Unit test: filter penjualan + prompt AI.
Jalankan dari folder arkael-userbot:  python3 -m pytest tests/  atau
python3 tests/test_filter.py  (butuh telethon, python-dotenv, aiohttp).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("API_ID", "123")
os.environ.setdefault("API_HASH", "abc")

import userbot

SHOULD_REPLY = [
    "bang mau beli paket 7 hari berapa?",
    "Harga 1 klip berapa?",
    "cara beli gimana kak",
    "bayar pakai QRIS bisa?",
    "token saya belum masuk padahal sudah bayar",
    "paket AI yang hemat ada?",
    "berapa harga sonnet?",
    "mau top up token AI",
    "cara pakai tokennya gimana",
    "ada promo nggak?",
    "saya mau order 30 hari",
    "cek harga dong",
    "clipper itu apa harganya berapa",
    "gopay bisa?",
    "mau beli, bayarnya lewat apa",
    "Apakah bisa perpanjang paket?",
    "testimoni ada?",
    "Halo, mau tanya harga paket AI",
    "Bang, token belum dapat",
    "daftar harga Arkael AI dong",
]

SHOULD_NOT_REPLY = [
    "halo bang",
    "lagi apa",
    "bikinin saya modul magisk dong",
    "tolong buatin kode python",
    "curhat dong bang, lagi pusing",
    "kamu siapa?",
    "selamat pagi",
    "terima kasih",
    "oke",
    "siap",
    "mau",          # "mau" saja tanpa konteks jualan
    "mau dong",
    "wkwkwk lucu banget",
    "lagi main game apa",
    "info cuaca hari ini dong",
    "tolong terjemahin ini",
    "kamu AI ya?",
    "baik",         # jebakan: mengandung "ai" tapi bukan kata AI
    "lain kali aja",
    "main yuk",
]

fails = 0
for msg in SHOULD_REPLY:
    if not userbot.is_sales(msg):
        print("FAIL (harusnya DIBALAS):", msg)
        fails += 1
for msg in SHOULD_NOT_REPLY:
    if userbot.is_sales(msg):
        print("FAIL (harusnya DIAM):", msg)
        fails += 1

# Prompt AI harus berisi fakta harga yang benar
msgs = userbot.build_messages("berapa harga 7 hari?")
sys_prompt = msgs[0]["content"]
for needle in ["Rp10.000", "Rp2.000", "Rp49.500", "Rp3.000", "Rp50.000",
               "@arkaelcliper_bot", "QRIS", "Maksimal 5 kalimat pendek"]:
    if needle not in sys_prompt:
        print("FAIL prompt tidak berisi:", needle)
        fails += 1
if msgs[1]["content"] != "berapa harga 7 hari?":
    print("FAIL pesan user tidak diteruskan utuh")
    fails += 1
if len(msgs) != 2 or msgs[0]["role"] != "system" or msgs[1]["role"] != "user":
    print("FAIL struktur messages")
    fails += 1

print(f"filter+prompt: {len(SHOULD_REPLY) + len(SHOULD_NOT_REPLY) + 8 - fails} cek lolos, {fails} gagal")
sys.exit(1 if fails else 0)
