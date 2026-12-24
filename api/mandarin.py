"""Same-origin Mandarin speech for Vercel. Only the five server presets are selectable."""
import base64
import hashlib
import io
import json
import os
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

from scripts.cast import Cast, PROFILES, condition, render
from scripts.voice_assets import MODEL, VOCODER, prepare_cast

lock = threading.Lock()
engine = None
retry_at = 0
openings = {}
# Keep only counts. Each warm Python instance owns its own allowance.
windows = {}
budget = [0, 0]


def allowed(client, now):
    minute = int(now // 60)
    day = int(now // 86400)
    if budget[0] != day:
        budget[:] = [day, 0]
    if len(windows) >= 512:
        for k, v in list(windows.items()):
            if v[0] != minute:
                del windows[k]
    period, count = windows.get(client, (minute, 0))
    if period != minute:
        count = 0
    if count >= 24 or budget[1] >= 160:
        return False
    windows[client] = (minute, count + 1)
    budget[1] += 1
    return True


def load():
    import soundfile as sf
    pack = json.loads(os.environ["CAFE_PRIVATE_CAST"])
    profiles = {}
    for key in PROFILES:
        item = pack[key]
        samples, rate = sf.read(io.BytesIO(base64.b64decode(item["opus"])), dtype="float32")
        if rate not in (24000, 48000) or samples.ndim != 1:
            raise ValueError("Invalid preset")
        if rate == 48000:
            samples = samples[:len(samples) // 2 * 2].reshape(-1, 2).mean(axis=1)
        profiles[key] = condition(samples, item["text"])
    root = Path(__file__).resolve().parents[1] / "data/tts"
    if not (root / MODEL / "tokens.txt").exists() or not (root / VOCODER).exists():
        root = Path(tempfile.gettempdir()) / "cafe-zipvoice"
        prepare_cast(root)
    return Cast(root, profiles)


def synthesize(voice, text, client):
    global engine, retry_at
    warming = voice is None
    if warming and engine is not None:
        return 204, b""
    opening = not warming and text == PROFILES[voice]["greeting"]
    if opening and voice in openings:
        return 200, openings[voice]
    if time.monotonic() < retry_at or not lock.acquire(timeout=1.5):
        return 503, b""
    try:
        if not allowed(client, time.time()):
            return 429, b""
        if engine is None:
            try:
                engine = load()
            except Exception as error:
                retry_at = time.monotonic() + 60
                print("Speech setup failed", type(error).__name__, getattr(error, "code", ""), flush=True)
                return 503, b""
        if warming:
            return 204, b""
        wav = render(engine.generate(text, voice, PROFILES[voice]["speed"]), 0.04 if text.endswith(("，", "、")) else 0.10)
        if opening:
            openings[voice] = wav
        return 200, wav
    finally:
        lock.release()


class handler(BaseHTTPRequestHandler):
    def reply(self, status, content=b"", mime="audio/wav"):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        if content:
            self.wfile.write(content)

    def do_GET(self):
        # Preview verification uses fixed lines only and returns no audio or references.
        if os.getenv("VERCEL_ENV") != "preview" or urlsplit(self.path).query != "check=cast":
            return self.reply(405)
        results = {}
        for voice, profile in PROFILES.items():
            status, wav = synthesize(voice, profile["greeting"], "preview")
            if status != 200:
                return self.reply(status, b'{"ready":false}', "application/json")
            results[voice] = [len(wav), hashlib.sha256(wav).hexdigest()[:12]]
        return self.reply(200, json.dumps(results).encode(), "application/json")

    def do_POST(self):
        if self.headers.get_content_type() != "application/json" or self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2048:
                return self.reply(413)
            data = json.loads(self.rfile.read(length))
            if data == {"warm": True}:
                return self.reply(*synthesize(None, None, "warm"))
            if not isinstance(data, dict) or set(data) != {"voice", "text"}:
                return self.reply(400)
            voice, text = data["voice"], data["text"]
            if not isinstance(voice, str) or voice not in PROFILES or not isinstance(text, str) or not 1 <= len(text.strip()) <= 120:
                return self.reply(400)
        except (TypeError, ValueError):
            return self.reply(400)
        client = self.headers.get("x-vercel-forwarded-for", self.client_address[0])
        try:
            status, wav = synthesize(voice, text.strip(), client)
        except Exception as error:
            print("Speech failed", type(error).__name__, flush=True)
            return self.reply(502)
        return self.reply(status, wav)
