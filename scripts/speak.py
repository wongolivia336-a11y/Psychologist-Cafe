# /// script
# requires-python = ">=3.11"
# dependencies = ["sherpa-onnx==2.0.4", "numpy==2.4.6"]
# ///
"""Loopback-only Chinese and English voice worker. No recording or transcript storage."""
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __name__ == "__main__" and sys.argv[1:] == ["--python-path"]:
    print(sys.executable)
    sys.exit()

import sherpa_onnx as sherpa
from cast import Cast, PROFILES, render
from voice_assets import prepare, prepare_cast

ROOT = Path(__file__).resolve().parents[1] / "data" / "tts"
PACKS = {
    "vits": ("vits-zh-hf-fanchen-C", "523aae3e6cf1bef3c05e2b0105d1ee15d53987a3bb559f78ba84fb7c4f990bd6"),
    "kokoro": ("kokoro-int8-multi-lang-v1_1", "259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c"),
}


def load(kind):
    name, checksum = PACKS[kind]
    prepare(ROOT, name, checksum)
    root = ROOT / name
    if kind == "vits":
        vits = sherpa.OfflineTtsVitsModelConfig(
            model=str(root / f"{name}.onnx"),
            tokens=str(root / "tokens.txt"),
            lexicon=str(root / "lexicon.txt"),
        )
        return sherpa.OfflineTts(sherpa.OfflineTtsConfig(
            model=sherpa.OfflineTtsModelConfig(vits=vits, num_threads=4),
            rule_fsts=",".join(str(root / f"{rule}.fst") for rule in ("phone", "date", "number")),
        ))
    voice = sherpa.OfflineTtsKokoroModelConfig(
        model=str(root / "model.int8.onnx"),
        voices=str(root / "voices.bin"),
        tokens=str(root / "tokens.txt"),
        data_dir=str(root / "espeak-ng-data"),
        lexicon=",".join(str(root / f"lexicon-{lang}.txt") for lang in ("zh", "us-en")),
    )
    rules = ",".join(str(root / f"{rule}-zh.fst") for rule in ("phone", "date", "number"))
    config = sherpa.OfflineTtsConfig(
        model=sherpa.OfflineTtsModelConfig(kokoro=voice, num_threads=4),
        rule_fsts=rules,
    )
    return sherpa.OfflineTts(config)


def synthesize(data):
    text, speed = data["text"], float(data["speed"])
    if not isinstance(text, str) or not 0 < len(text) <= 240 or not 0.7 <= speed <= 1.4:
        raise ValueError("Invalid phrase")
    if data["model"] == "zipvoice":
        profile = data["profile"]
        if not cast or profile not in PROFILES:
            raise ValueError("Unknown voice")
        if text == PROFILES[profile]["greeting"] and speed == PROFILES[profile]["speed"]:
            if profile not in greetings:
                greetings[profile] = render(cast.generate(text, profile, speed))
            return greetings[profile]
        return render(cast.generate(text, profile, speed), 0.06 if text.endswith(("，", "、")) else 0.16)
    kind, sid = data["model"], int(data["sid"])
    if kind not in PACKS:
        raise ValueError("Unknown engine")
    if kind not in engines:
        engines[kind] = load(kind)
    engine = engines[kind]
    if not 0 <= sid < engine.num_speakers:
        raise ValueError("Unknown speaker")
    return render(engine.generate(text=text, sid=sid, speed=speed))


class Voice(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/health":
            return self.send_error(404)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"cafe-voice-1")

    def do_POST(self):
        if self.path != "/speak" or self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 4096:
                return self.send_error(413)
            data = json.loads(self.rfile.read(length))
            # The native engines share mutable state. Health probes should still
            # work while generating a long sentence.
            if not inference.acquire(timeout=8):
                return self.send_error(503)
            try:
                wav = synthesize(data)
            finally:
                inference.release()
        except (KeyError, ValueError, TypeError, RuntimeError):
            return self.send_error(422)
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(wav)))
        self.end_headers()
        try:
            self.wfile.write(wav)
        except ConnectionError:
            pass  # The caller interrupted this sentence.


if __name__ == "__main__":
    port = int(os.environ.get("CAFE_TTS_PORT", "18338"))
    cast, greetings = None, {}
    inference = threading.Lock()
    if os.environ.get("NEXT_PUBLIC_CAFE_CAST") == "1":
        prepare_cast(ROOT)
        cast = Cast.local(ROOT)
    # Allow the demo to keep the model in GPU memory and leave more RAM
    # for local recognition. Only load legacy voices if someone chooses one.
    engines = {} if cast else {kind: load(kind) for kind in PACKS}
    with ThreadingHTTPServer(("127.0.0.1", port), Voice) as server:
        print(f"Cafe voices ready on 127.0.0.1:{port}", flush=True)
        server.serve_forever()
