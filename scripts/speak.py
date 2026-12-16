# /// script
# requires-python = ">=3.11"
# dependencies = ["sherpa-onnx==2.0.4", "numpy==2.4.6"]
# ///
"""Loopback-only Chinese and English voice worker. No recording or transcript storage."""
import hashlib
import io
import json
import os
import shutil
import tarfile
import tempfile
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import sherpa_onnx as sherpa

ROOT = Path(__file__).resolve().parents[1] / "data" / "tts"
PACKS = {
    "vits": ("vits-zh-hf-fanchen-C", "523aae3e6cf1bef3c05e2b0105d1ee15d53987a3bb559f78ba84fb7c4f990bd6"),
    "kokoro": ("kokoro-int8-multi-lang-v1_1", "259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c"),
}


def prepare(name, checksum):
    url = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{name}.tar.bz2"
    if (ROOT / name / "tokens.txt").exists():
        return
    ROOT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        path = Path(temp) / "voice.tar.bz2"
        print(f"Downloading {name}", flush=True)
        with urlopen(url, timeout=150) as response, path.open("wb") as file:
            shutil.copyfileobj(response, file)
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != checksum:
                raise ValueError(f"{name} archive checksum mismatch")
        with tarfile.open(path) as archive:
            archive.extractall(temp, filter="data")
        (Path(temp) / name).rename(ROOT / name)


def load(kind):
    name, checksum = PACKS[kind]
    prepare(name, checksum)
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


def render(engine, text, sid, speed):
    audio = engine.generate(text=text, sid=sid, speed=speed)
    samples = np.asarray(audio.samples, dtype=np.float32)
    peak = np.max(np.abs(samples), initial=0)
    if not np.isfinite(peak) or peak < 0.001:
        raise ValueError("Empty audio")
    # Match levels between speakers without amplifying quiet pauses.
    rms = np.sqrt(np.mean(samples ** 2))
    gain = min(0.93 / peak, 0.13 / rms)
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, audio.sample_rate, 0, "NONE", ""))
        wav.writeframes((samples * (32767 * gain)).astype("<i2").tobytes())
        wav.writeframes(bytes(round(audio.sample_rate * 0.12) * 2))
    return output.getvalue()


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
            text, sid, speed = data["text"], int(data["sid"]), float(data["speed"])
            engine = engines[data["model"]]
            if not isinstance(text, str) or not 0 < len(text) <= 240 or not 0 <= sid < engine.num_speakers or not 0.7 <= speed <= 1.4:
                return self.send_error(400)
            wav = render(engine, text, sid, speed)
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
    engines = {kind: load(kind) for kind in PACKS}
    with HTTPServer(("127.0.0.1", port), Voice) as server:
        print(f"Cafe voices ready on 127.0.0.1:{port}", flush=True)
        server.serve_forever()
