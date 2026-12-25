"""Transcribe an audio file with Whisper on this computer (faster-whisper).

Usage:
    python3 server/transcribe.py <audio-file>   -> prints JSON segments
    python3 server/transcribe.py --check        -> checks faster-whisper is installed and can decode audio
    python3 server/transcribe.py --download     -> downloads and caches the Whisper model
    python3 server/transcribe.py --serve        -> keeps the model loaded; reads one
                                                   audio path (or {"path", "quick"} JSON)
                                                   per line on stdin and writes one
                                                   JSON line per file

Output is a JSON list of {"startMs": int, "endMs": int, "text": str}, the shape
the app's recordings use. Set WHISPER_MODEL (default "base"; e.g. "small",
"medium", "large-v3", "base.en") to trade speed for accuracy. The model is
downloaded once, the first time it is used, and cached on this computer.
"""

import json
import os
import sys


def patch_av():
    """faster-whisper passes metadata_errors= to av.open, which PyAV 19 removed.
    If the installed PyAV doesn't take it, drop that argument instead of failing."""
    try:
        import av
    except ImportError:
        return
    if getattr(av.open, "_solve_out_loud_patched", False):
        return
    original = av.open

    def open_compat(*args, **kwargs):
        try:
            return original(*args, **kwargs)
        except TypeError as exc:
            if "metadata_errors" not in str(exc):
                raise
            kwargs.pop("metadata_errors", None)
            return original(*args, **kwargs)

    open_compat._solve_out_loud_patched = True
    av.open = open_compat


def self_test():
    """Decode a short silent WAV the way a real turn does, so setup problems show up in --check."""
    import struct
    import tempfile
    import wave

    from faster_whisper.audio import decode_audio

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        path = f.name
    try:
        with wave.open(path, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(16000)
            w.writeframes(struct.pack("<h", 0) * 1600)
        decode_audio(path, sampling_rate=16000)
    finally:
        os.remove(path)


def load_model():
    patch_av()
    from faster_whisper import WhisperModel

    model_name = os.environ.get("WHISPER_MODEL", "base")
    device = os.environ.get("WHISPER_DEVICE", "auto")  # "cpu", "cuda" or "auto"
    # "auto" lets CTranslate2 pick the fastest type this computer supports
    # (int8 on most CPUs, including Apple Silicon), instead of converting to float32.
    compute_type = os.environ.get("WHISPER_COMPUTE_TYPE", "auto")
    return WhisperModel(model_name, device=device, compute_type=compute_type)


def transcribe(model, path, quick=False):
    language = os.environ.get("WHISPER_LANGUAGE") or None  # e.g. "en"; None = detect
    options = {"language": language, "vad_filter": True}
    if quick:
        # A short spoken turn: a greedy search is much faster and about as accurate.
        options.update(beam_size=1, best_of=1, condition_on_previous_text=False)
    segments, _info = model.transcribe(path, **options)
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
        line = line.strip()
        if not line:
            continue
        quick = False
        path = line
        if line.startswith("{"):
            try:
                request = json.loads(line)
                path = request["path"]
                quick = bool(request.get("quick"))
            except (ValueError, KeyError) as exc:
                print(json.dumps({"error": f"bad request: {exc}"}), flush=True)
                continue
        try:
            print(json.dumps({"segments": transcribe(model, path, quick)}), flush=True)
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
        patch_av()
        try:
            self_test()
        except Exception as exc:
            print(
                f"faster-whisper is installed but can't decode audio ({exc}). "
                "Run: .venv-whisper/bin/pip install -r server/requirements.txt",
                file=sys.stderr,
            )
            return 1
        print("faster-whisper is installed and decodes audio; model:", os.environ.get("WHISPER_MODEL", "base"))
        return 0

    if sys.argv[1] == "--download":
        # Load the model once so it's downloaded and cached before the first interview.
        load_model()
        print("Whisper model ready:", os.environ.get("WHISPER_MODEL", "base"))
        return 0

    if sys.argv[1] == "--serve":
        return serve()

    print(json.dumps(transcribe(load_model(), sys.argv[1])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
