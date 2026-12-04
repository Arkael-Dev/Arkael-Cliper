"""Test ask_ai: URL + model + header Authorization benar, tanpa jaringan asli.
Jalankan: python3 tests/test_ai_call.py
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("API_ID", "123")
os.environ.setdefault("API_HASH", "abc")

import userbot  # noqa: E402


class FakeResp:
    def __init__(self, status, payload):
        self.status = status
        self._payload = payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def json(self):
        return self._payload


class FakeSession:
    seen = {}

    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    def post(self, url, json=None, headers=None, timeout=None):
        FakeSession.seen = {"url": url, "json": json, "headers": headers}
        return FakeResp(200, {"choices": [{"message": {"content": "7 hari Rp10.000."}}]})


async def main():
    fails = []

    def check(name, ok, extra=""):
        print(("PASS " if ok else "FAIL ") + name + ((" — " + extra) if extra and not ok else ""))
        if not ok:
            fails.append(name)

    orig_session = userbot.aiohttp.ClientSession
    userbot.aiohttp.ClientSession = FakeSession
    try:
        # 1. Tanpa key -> tanpa header Authorization (gerbang gratis)
        userbot.ARKAEL_API_KEY = ""
        ans = await userbot.ask_ai("harga 7 hari berapa?")
        s = FakeSession.seen
        check("1 URL ke /v1/chat/completions", s["url"] == "https://arkaelcliper.us.ci/v1/chat/completions", s["url"])
        check("2 model arkael-ai", s["json"]["model"] == "arkael-ai")
        check("3 tanpa key = tanpa header Authorization", "Authorization" not in s["headers"])
        check("4 jawaban diteruskan", ans == "7 hari Rp10.000.", str(ans))
        check("5 max_tokens dibatasi", s["json"]["max_tokens"] == 220)

        # 2. Dengan key -> header Bearer terpasang
        userbot.ARKAEL_API_KEY = "arkael-TESTKEY"
        ans = await userbot.ask_ai("harga 1 klip?")
        s = FakeSession.seen
        check("6 dengan key = header Bearer", s["headers"].get("Authorization") == "Bearer arkael-TESTKEY")
    finally:
        userbot.aiohttp.ClientSession = orig_session
        userbot.ARKAEL_API_KEY = ""

    print(f"\nai_call: {6 - len(fails)} lolos, {len(fails)} gagal")
    return 1 if fails else 0


sys.exit(asyncio.run(main()))
