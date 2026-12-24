"""Verified ZipVoice data, shared between the desktop worker and hosted voice."""
import hashlib
import shutil
import tarfile
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

MODEL = "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia"
VOCODER = "vocos_24khz.onnx"


def prepare(root, name, checksum):
    url = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{name}.tar.bz2"
    if (root / name / "tokens.txt").exists():
        return
    root.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=root) as temp:
        path = Path(temp) / "voice.tar.bz2"
        print(f"Downloading {name}", flush=True)
        with urlopen(url, timeout=150) as response, path.open("wb") as file:
            shutil.copyfileobj(response, file)
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != checksum:
                raise ValueError(f"{name} archive checksum mismatch")
        with tarfile.open(path) as archive:
            archive.extractall(temp, filter="data")
        (Path(temp) / name).rename(root / name)


def prepare_vocoder(root):
    if (root / VOCODER).exists():
        return
    url = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/vocoder-models/{VOCODER}"
    with tempfile.TemporaryDirectory(dir=root) as temp:
        path = Path(temp) / VOCODER
        with urlopen(url, timeout=150) as response, path.open("wb") as file:
            shutil.copyfileobj(response, file)
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != "bcb3b970e384161c4d634f0bb9e999ff1c471b34c9bc0b1049a5014065ed3cc0":
                raise ValueError("Vocoder checksum mismatch")
        path.rename(root / VOCODER)



def prepare_cast(root):
    root.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        model = pool.submit(prepare, root, MODEL, "77219c8b40f4ee8d73a7f902305ff6c1128ef9b54461c41b4ca6ed890b6c2803")
        prepare_vocoder(root)
        model.result()
