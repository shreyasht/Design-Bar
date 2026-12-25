"""Tests for server/tts.py with a stand-in Kokoro and no downloads."""

import io
import json
import sys
import types
import wave
from pathlib import Path

import pytest

SERVER = Path(__file__).resolve().parents[2] / "server"
sys.path.insert(0, str(SERVER))

import tts  # noqa: E402


class FakeKokoro:
    def __init__(self, *args):
        self.calls = []

    def get_voices(self):
        return ["af_heart", "bm_george"]

    def create(self, text, voice, speed, lang):
        self.calls.append((text, voice, speed, lang))
        return [0.0, 0.5, -0.5, 2.0], 24000


class FakeResponse(io.BytesIO):
    headers = {"Content-Length": str(3 << 20)}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_download_saves_once_and_shows_progress(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("KOKORO_DIR", str(tmp_path))
    opened = []
    monkeypatch.setattr(tts.urllib.request, "urlopen", lambda url: opened.append(url) or FakeResponse(b"x" * (3 << 20)))
    path = tts.download("voices-v1.0.bin")
    assert path.stat().st_size == 3 << 20
    assert "100% of 3 MB" in capsys.readouterr().err
    tts.download("voices-v1.0.bin")
    assert len(opened) == 1


def test_a_model_from_when_the_app_was_design_bar_is_used_again(tmp_path, monkeypatch):
    monkeypatch.delenv("KOKORO_DIR", raising=False)
    monkeypatch.setattr(tts.Path, "home", lambda: tmp_path)
    assert tts.model_dir() == tmp_path / ".cache" / "solve-out-loud" / "kokoro"
    old = tmp_path / ".cache" / "design-bar" / "kokoro"
    old.mkdir(parents=True)
    assert tts.model_dir() == old


def test_serve_writes_wavs_and_picks_language(tmp_path, monkeypatch, capsys):
    fake = FakeKokoro()
    monkeypatch.setattr(tts, "load", lambda: fake)
    out_gb = tmp_path / "a.wav"
    out_us = tmp_path / "b.wav"
    requests = [
        {"text": "Hello", "voice": "bm_george", "out": str(out_gb)},
        {"text": "Hi", "voice": "unknown", "speed": 1.2, "out": str(out_us)},
        {"voice": "bm_george", "out": str(tmp_path / "c.wav")},
    ]
    monkeypatch.setattr(sys, "stdin", io.StringIO("\n".join(json.dumps(r) for r in requests) + "\n\n"))
    pytest.importorskip("numpy")
    assert tts.serve() == 0
    lines = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    assert lines[0] == {"ready": True, "voices": ["af_heart", "bm_george"]}
    assert lines[1] == {"ok": True} and lines[2] == {"ok": True}
    assert "error" in lines[3]
    assert fake.calls[0][3] == "en-gb"
    assert fake.calls[1][1] == tts.DEFAULT_VOICE
    with wave.open(str(out_gb)) as w:
        assert w.getframerate() == 24000 and w.getnframes() == 4


def test_main_paths(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["tts.py"])
    assert tts.main() == 2
    monkeypatch.setitem(sys.modules, "kokoro_onnx", types.SimpleNamespace(Kokoro=FakeKokoro))
    monkeypatch.setattr(tts, "load", lambda: FakeKokoro())
    monkeypatch.setattr(sys, "argv", ["tts.py", "--check"])
    assert tts.main() == 0
    monkeypatch.setattr(sys, "argv", ["tts.py", "--voices"])
    assert tts.main() == 0
    assert '["af_heart", "bm_george"]' in capsys.readouterr().out
    monkeypatch.setattr(sys, "argv", ["tts.py", "--nope"])
    assert tts.main() == 2
    monkeypatch.setitem(sys.modules, "kokoro_onnx", None)
    monkeypatch.setattr(sys, "argv", ["tts.py", "--check"])
    assert tts.main() == 1
