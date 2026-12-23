"""Local voice references. Neither audio nor reference transcripts leave this worker."""
import json
import wave
from pathlib import Path

import numpy as np
import sherpa_onnx as sherpa

MODEL = "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia"
VOCODER = "vocos_24khz.onnx"
PROFILES = json.loads((Path(__file__).resolve().parents[1] / "src/lib/voice/cast.json").read_text(encoding="utf-8"))


def reference(path, text, start=0, end=None):
    with wave.open(str(path), "rb") as wav:
        rate, channels = wav.getframerate(), wav.getnchannels()
        if wav.getsampwidth() != 2 or channels not in (1, 2) or rate not in (24000, 48000):
            raise ValueError("Expected 24 or 48 kHz 16-bit mono or stereo PCM")
        wav.setpos(round(start * rate))
        frames = min(wav.getnframes() - wav.tell(), round(min(12, (end or start + 12) - start) * rate))
        if frames < rate:
            raise ValueError("Reference too short")
        audio = np.frombuffer(wav.readframes(frames - frames % 2), "<i2")
    samples = audio.reshape(-1, channels * (rate // 24000)).mean(axis=1) / 32768
    voiced = np.flatnonzero(np.abs(samples) > 0.012)
    if not len(voiced) or not text.strip():
        raise ValueError("Empty reference")
    samples = samples[max(0, voiced[0] - 1920):voiced[-1] + 2880]
    config = sherpa.GenerationConfig()
    config.reference_audio = samples.tolist()
    config.reference_sample_rate = 24000
    config.reference_text = text
    # Two steps on the distilled model keep synthesis close to playback speed.
    config.num_steps = 2
    return config


class Cast:
    def __init__(self, root):
        refs = root / "cast"
        manifest = json.loads((refs / "references.json").read_text(encoding="utf-8"))
        self.profiles = {key: reference(refs / f"{key}.wav", **manifest[key]) for key in PROFILES}
        folder = root / MODEL
        zipvoice = sherpa.OfflineTtsZipvoiceModelConfig(
            tokens=str(folder / "tokens.txt"),
            encoder=str(folder / "encoder.int8.onnx"),
            decoder=str(folder / "decoder.int8.onnx"),
            vocoder=str(root / VOCODER),
            data_dir=str(folder / "espeak-ng-data"),
            lexicon=str(folder / "lexicon.txt"),
        )
        self.engine = sherpa.OfflineTts(sherpa.OfflineTtsConfig(
            model=sherpa.OfflineTtsModelConfig(zipvoice=zipvoice, num_threads=6),
        ))

    def generate(self, text, profile, speed):
        config = self.profiles[profile]
        config.speed = speed
        return self.engine.generate(text, config)
