"""Create a server-only reference pack. Never put this file under public/."""
import base64
import json
import os
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "data/tts/cast"
manifest = json.loads((root / "references.json").read_text(encoding="utf-8"))
pack = {}
for name in ("camille", "edmund", "jacques", "maurice", "slav"):
    ref = manifest[name]
    start = ref.get("start", 0)
    duration = ref.get("end", 12) - start
    clip = subprocess.run([
        os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-nostdin", "-ss", str(start),
        "-i", str(root / f"{name}.wav"), "-t", str(duration), "-map_metadata", "-1",
        "-ac", "1", "-ar", "24000", "-c:a", "libopus", "-application", "voip",
        "-b:a", "12k", "-vbr", "off", "-f", "ogg", "pipe:1",
    ], check=True, stdout=subprocess.PIPE).stdout
    pack[name] = {"text": ref["text"], "opus": base64.b64encode(clip).decode("ascii")}

output = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode()
if len(output) > 55000:
    raise ValueError("Trim the references before deployment.")
(root / "private.json").write_bytes(output)
print(f"Saved {len(pack)} private samples ({len(output)} bytes).")
