"""Mocked Telethon run: jalankan handler userbot tanpa kredensial asli.
Men-stub modul telethon sebelum import, lalu menggerakkan handler dengan
event palsu dan memeriksa balasan / cooldown / saklar .auto.
Jalankan: python3 tests/test_handlers.py
"""
import asyncio
import os
import sys
import types

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["API_ID"] = "123"
os.environ["API_HASH"] = "abc"
os.environ["PHONE"] = "+6280000000000"
os.environ["ARKAEL_API_KEY"] = ""  # gerbang gratis

# ---- stub modul telethon -------------------------------------------------
telethon = types.ModuleType("telethon")
handlers = []  # (filter, func)


class FakeClient:
    def __init__(self, *a, **k):
        self.me_id = 999

    def on(self, flt):
        def deco(fn):
            handlers.append((flt, fn))
            return fn
        return deco

    async def get_me(self):
        class Me:
            id = 999
            username = "ariftest"
        return Me()

    async def start(self, phone=None):
        return None

    async def run_until_disconnected(self):
        return None


class FakeNewMessage:
    def __init__(self, incoming=False, outgoing=False):
        self.incoming = incoming
        self.outgoing = outgoing


events_mod = types.ModuleType("telethon.events")
events_mod.NewMessage = FakeNewMessage
telethon.TelegramClient = FakeClient
telethon.events = events_mod
sys.modules["telethon"] = telethon
sys.modules["telethon.events"] = events_mod

import userbot  # noqa: E402

# State (.auto on/off) diarahkan ke file sementara supaya tes tidak
# meninggalkan auto_state.json di folder deliverable.
import tempfile
userbot.STATE_FILE = os.path.join(tempfile.gettempdir(), "auto_state_test.json")
userbot.state = userbot.load_state()

# Tanpa jeda di tes
userbot.random.uniform = lambda a, b: 0
# Otak AI dipalsukan — tes ini memeriksa logika handler, bukan jaringan
answered = []


async def fake_ask_ai(text):
    answered.append(text)
    return "1 klip Rp2.000, 7 hari Rp10.000. Beli lewat bot @arkaelcliper_bot."


userbot.ask_ai = fake_ask_ai


class FakeSender:
    def __init__(self, bot=False):
        self.bot = bot


class FakeEvent:
    def __init__(self, text, chat_id, is_private=True, sender_bot=False):
        self.raw_text = text
        self.chat_id = chat_id
        self.is_private = is_private
        self._sender_bot = sender_bot
        self.sent = []     # semua pesan terkirim (reply + respond)
        self.quoted = []   # yang dikirim sebagai reply/quote

    async def get_sender(self):
        return FakeSender(bot=self._sender_bot)

    async def reply(self, text):
        self.sent.append(text)
        self.quoted.append(text)
        return None

    async def respond(self, text):
        self.sent.append(text)
        return None


def get_handler(incoming):
    for flt, fn in handlers:
        if flt.incoming == incoming:
            return fn
    raise AssertionError("handler tidak terdaftar")


async def main():
    fails = []

    def check(name, ok, extra=""):
        print(("PASS " if ok else "FAIL ") + name + ((" — " + extra) if extra and not ok else ""))
        if not ok:
            fails.append(name)

    on_in = get_handler(incoming=True)
    on_out = get_handler(incoming=False)
    userbot.state["enabled"] = True
    userbot.last_auto_reply.clear()
    userbot.last_owner_reply.clear()

    # 1. Pesan jualan di privat -> dibalas sebagai pesan BIASA (tanpa quote,
    # tanpa label "balasan otomatis") supaya terlihat seperti pemilik sendiri
    ev = FakeEvent("bang harga 7 hari berapa?", chat_id=111)
    await on_in(ev)
    check("1 jualan privat dibalas natural", len(ev.sent) == 1 and len(ev.quoted) == 0 and "(balasan otomatis" not in ev.sent[0], str(ev.sent))

    # 2. Pesan curhat -> diam
    ev2 = FakeEvent("curhat dong bang lagi pusing", chat_id=112)
    await on_in(ev2)
    check("2 curhat tidak dibalas", len(ev2.sent) == 0)

    # 3. Grup -> diam walau isinya jualan
    ev3 = FakeEvent("harga paket berapa?", chat_id=-100123, is_private=False)
    await on_in(ev3)
    check("3 grup tidak dibalas", len(ev3.sent) == 0)

    # 4. Pesan dari bot lain -> diam
    ev4 = FakeEvent("harga berapa?", chat_id=113, sender_bot=True)
    await on_in(ev4)
    check("4 pesan bot lain tidak dibalas", len(ev4.sent) == 0)

    # 5. Cooldown: pesan jualan kedua di chat sama <30 mnt -> diam
    ev5 = FakeEvent("kalau 30 hari berapa?", chat_id=111)
    await on_in(ev5)
    check("5 cooldown 30 mnt menahan balasan ke-2", len(ev5.sent) == 0)

    # 6. Pemilik balas sendiri -> userbot diam 10 mnt berikutnya
    out = FakeEvent("iya kak, 7 hari Rp10.000", chat_id=114)
    await on_out(out)
    ev6 = FakeEvent("mau beli dong", chat_id=114)
    await on_in(ev6)
    check("6 diam setelah pemilik balas sendiri", len(ev6.sent) == 0)

    # 7. Saklar .auto off di Saved Messages -> diam; .auto on -> balas lagi
    me = FakeEvent(".auto off", chat_id=999)
    await on_out(me)
    check("7a .auto off menonaktifkan", userbot.state.get("enabled") is False and len(me.sent) == 1)
    ev7 = FakeEvent("harga 1 klip berapa?", chat_id=115)
    await on_in(ev7)
    check("7b saat off, jualan tidak dibalas", len(ev7.sent) == 0)
    me2 = FakeEvent(".auto on", chat_id=999)
    await on_out(me2)
    check("7c .auto on mengaktifkan lagi", userbot.state.get("enabled") is True)
    ev8 = FakeEvent("harga 1 klip berapa?", chat_id=115)
    await on_in(ev8)
    check("7d setelah on, jualan dibalas lagi", len(ev8.sent) == 1)

    # 8. Pesan tanpa teks (foto) -> diam, tidak crash
    ev9 = FakeEvent("", chat_id=116)
    await on_in(ev9)
    check("8 pesan tanpa teks tidak dibalas", len(ev9.sent) == 0)

    # 9. ask_ai dipanggil dengan teks asli pembeli
    check("9 otak AI menerima teks pembeli", answered and answered[0].startswith("bang harga 7 hari"), str(answered))

    print(f"\nhandlers: {9 - len(fails)} lolos, {len(fails)} gagal")
    return 1 if fails else 0


sys.exit(asyncio.run(main()))
