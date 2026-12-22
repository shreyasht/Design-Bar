"""Transcribe an audio file with Whisper on this computer (faster-whisper).

Usage:
    python3 server/transcribe.py <audio-file>   -> prints JSON segments
    python3 server/transcribe.py --check        -> checks faster-whisper is installed
    python3 server/transcribe.py --serve        -> keeps the model loaded; reads one
                                                   audio path per line on stdin and
                                                   writes one JSON line per file

Output is a JSON list of {"startMs": int, "endMs": int, "text": str}, the shape
the app's recordings use. Set WHISPER_MODEL (default "base"; e.g. "small",
"medium", "large-v3", "base.en") to trade speed for accuracy. The model is
downloaded once, the first time it is used, and cached on this computer.
"""

import json
import os
import sys


def load_model():
    from faster_whisper import WhisperModel

    model_name = os.environ.get("WHISPER_MODEL", "base")
    device = os.environ.get("WHISPER_DEVICE", "auto")  # "cpu", "cuda" or "auto"
    compute_type = os.environ.get("WHISPER_COMPUTE_TYPE", "default")
    return WhisperModel(model_name, device=device, compute_type=compute_type)


def transcribe(model, path):
    language = os.environ.get("WHISPER_LANGUAGE") or None  # e.g. "en"; None = detect
    segments, _info = model.transcribe(path, language=language, vad_filter=True)
    return [
        {
            "startMs": int(segment.start * 1000),
            "endMs": int(segment.end * 1000),
            "text": segment.text.strip(),
        }
        for segment in segments
        if segment.text.strip()
    ]


def serve() -> int:
    """Keep the model loaded so each short voice turn transcribes quickly."""
    model = load_model()
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        try:
            print(json.dumps({"segments": transcribe(model, path)}), flush=True)
        except Exception as exc:  # report and keep serving
            print(json.dumps({"error": str(exc)}), flush=True)
    return 0


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2

    try:
        import faster_whisper  # noqa: F401
    except ImportError:
        print(
            "faster-whisper is not installed. Run: pip install faster-whisper",
            file=sys.stderr,
        )
        return 1

    if sys.argv[1] == "--check":
        print("faster-whisper is installed; model:", os.environ.get("WHISPER_MODEL", "base"))
        return 0

    if sys.argv[1] == "--serve":
        return serve()

    print(json.dumps(transcribe(load_model(), sys.argv[1])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
