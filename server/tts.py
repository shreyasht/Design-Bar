"""Natural interviewer voice with Kokoro (kokoro-onnx), running on this computer.

Usage:
    python3 server/tts.py --check     -> checks kokoro-onnx is installed and downloads the model if missing
    python3 server/tts.py --voices    -> prints the available voice names as JSON
    python3 server/tts.py --serve     -> keeps the model loaded; reads one JSON request per line
                                         {"text", "voice", "speed", "out"} and writes one JSON line
                                         {"ok": true} after saving a WAV file to "out"

The model files (about 355 MB) are downloaded once, the first time, into
KOKORO_DIR (default ~/.cache/solve-out-loud/kokoro). Set KOKORO_MODEL=int8 or fp16
for a smaller, faster model (114 MB / 164 MB) with slightly lower quality.
"""

import json
import os
import sys
import urllib.request
import wave
from pathlib import Path

RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1"
MODEL_FILES = {
    "fp32": "kokoro-v1.0.onnx",
    "fp16": "kokoro-v1.0.fp16.onnx",
    "int8": "kokoro-v1.0.int8.onnx",
}
VOICES_FILE = "voices-v1.0.bin"
# Hobbs: a British English male voice by default.
DEFAULT_VOICE = os.environ.get("KOKORO_VOICE", "bm_george")


def model_dir() -> Path:
    cache = Path.home() / ".cache"
    # The app used to be called Design Bar: a model downloaded back then is still good.
    old = cache / "design-bar" / "kokoro"
    return Path(os.environ.get("KOKORO_DIR") or (old if old.exists() else cache / "solve-out-loud" / "kokoro"))


def download(name: str) -> Path:
    target = model_dir() / name
    if target.exists() and target.stat().st_size > 1_000_000:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    url = f"{RELEASE}/{name}"
    print(f"Downloading {url} ...", file=sys.stderr, flush=True)
    with urllib.request.urlopen(url) as response, open(partial, "wb") as out:
        total = int(response.headers.get("Content-Length") or 0)
        done = 0
        shown = -1
        while True:
            chunk = response.read(1 << 20)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
            if total:
                pct = done * 100 // total
                if pct // 10 != shown:
                    shown = pct // 10
                    print(f"  {name}: {pct}% of {total // (1 << 20)} MB", file=sys.stderr, flush=True)
    partial.replace(target)
    return target


def load():
    from kokoro_onnx import Kokoro

    variant = os.environ.get("KOKORO_MODEL", "fp32").lower()
    model = download(MODEL_FILES.get(variant, MODEL_FILES["fp32"]))
    voices = download(VOICES_FILE)
    return Kokoro(str(model), str(voices))


def write_wav(path: str, samples, sample_rate: int) -> None:
    import numpy as np

    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm.tobytes())


def serve() -> int:
    kokoro = load()
    voices = set(kokoro.get_voices())
    print(json.dumps({"ready": True, "voices": sorted(voices)}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            voice = req.get("voice") or DEFAULT_VOICE
            if voice not in voices:
                voice = DEFAULT_VOICE if DEFAULT_VOICE in voices else sorted(voices)[0]
            speed = float(req.get("speed") or 1.0)
            lang = "en-gb" if voice.startswith("b") else "en-us"
            samples, rate = kokoro.create(str(req["text"])[:2000], voice=voice, speed=speed, lang=lang)
            write_wav(req["out"], samples, rate)
            print(json.dumps({"ok": True}), flush=True)
        except Exception as exc:  # report and keep serving
            print(json.dumps({"error": str(exc)}), flush=True)
    return 0


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        import kokoro_onnx  # noqa: F401
    except ImportError:
        print("kokoro-onnx is not installed. Run: pip install kokoro-onnx", file=sys.stderr)
        return 1
    if sys.argv[1] == "--check":
        kokoro = load()
        print(f"Kokoro is ready with {len(kokoro.get_voices())} voices; model folder: {model_dir()}")
        return 0
    if sys.argv[1] == "--voices":
        print(json.dumps(load().get_voices()))
        return 0
    if sys.argv[1] == "--serve":
        return serve()
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
