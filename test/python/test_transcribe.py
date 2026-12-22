"""Tests for server/transcribe.py without downloading a Whisper model."""

import io
import json
import os
import sys
import types
from pathlib import Path

import pytest

SERVER = Path(__file__).resolve().parents[2] / "server"
sys.path.insert(0, str(SERVER))

import transcribe  # noqa: E402


class FakeModel:
    def __init__(self):
        self.calls = []

    def transcribe(self, path, **options):
        self.calls.append((path, options))
        seg = types.SimpleNamespace(start=0.5, end=1.25, text=f" said {Path(path).name} ")
        empty = types.SimpleNamespace(start=1.3, end=1.4, text="  ")
        return [seg, empty], None


def test_transcribe_returns_segments_in_ms_and_skips_empty_text():
    model = FakeModel()
    out = transcribe.transcribe(model, "/tmp/a.wav")
    assert out == [{"startMs": 500, "endMs": 1250, "text": "said a.wav"}]
    assert model.calls[0][1]["vad_filter"] is True
    assert "beam_size" not in model.calls[0][1]


def test_quick_turns_use_a_greedy_search():
    model = FakeModel()
    transcribe.transcribe(model, "/tmp/b.wav", quick=True)
    opts = model.calls[0][1]
    assert opts["beam_size"] == 1 and opts["condition_on_previous_text"] is False


def test_serve_reads_paths_and_json_requests(monkeypatch, capsys):
    model = FakeModel()
    monkeypatch.setattr(transcribe, "load_model", lambda: model)
    monkeypatch.setattr(sys, "stdin", io.StringIO('/x/plain.wav\n\n{"path": "/x/q.wav", "quick": true}\n{"nope": 1}\n'))
    assert transcribe.serve() == 0
    lines = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    assert lines[0] == {"ready": True}
    assert lines[1]["segments"][0]["text"] == "said plain.wav"
    assert lines[2]["segments"][0]["text"] == "said q.wav"
    assert "bad request" in lines[3]["error"]
    assert model.calls[1][1]["beam_size"] == 1


def test_serve_reports_errors_and_keeps_going(monkeypatch, capsys):
    class Broken:
        def transcribe(self, path, **options):
            raise RuntimeError("bad audio")

    monkeypatch.setattr(transcribe, "load_model", lambda: Broken())
    monkeypatch.setattr(sys, "stdin", io.StringIO("/x/a.wav\n/x/b.wav\n"))
    transcribe.serve()
    lines = capsys.readouterr().out.strip().splitlines()
    assert [json.loads(line).get("error") for line in lines[1:]] == ["bad audio", "bad audio"]


def test_patch_av_drops_metadata_errors_when_pyav_does_not_take_it(monkeypatch):
    calls = []

    def strict_open(*args, **kwargs):
        calls.append(kwargs)
        if "metadata_errors" in kwargs:
            raise TypeError("open() got an unexpected keyword argument 'metadata_errors'")
        return "container"

    fake_av = types.SimpleNamespace(open=strict_open)
    monkeypatch.setitem(sys.modules, "av", fake_av)
    transcribe.patch_av()
    assert fake_av.open("f.wav", mode="r", metadata_errors="ignore") == "container"
    assert calls == [{"mode": "r", "metadata_errors": "ignore"}, {"mode": "r"}]
    # Patching twice doesn't wrap it again.
    patched = fake_av.open
    transcribe.patch_av()
    assert fake_av.open is patched


def test_patch_av_leaves_other_type_errors_alone(monkeypatch):
    def broken_open(*args, **kwargs):
        raise TypeError("something else")

    monkeypatch.setitem(sys.modules, "av", types.SimpleNamespace(open=broken_open))
    transcribe.patch_av()
    with pytest.raises(TypeError, match="something else"):
        sys.modules["av"].open("f.wav", metadata_errors="ignore")


def test_main_usage_and_missing_package(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["transcribe.py"])
    assert transcribe.main() == 2
    monkeypatch.setattr(sys, "argv", ["transcribe.py", "--check"])
    monkeypatch.setitem(sys.modules, "faster_whisper", None)
    assert transcribe.main() == 1
    assert "not installed" in capsys.readouterr().err


@pytest.mark.skipif(os.environ.get("SKIP_REAL_WHISPER") == "1", reason="faster-whisper not installed")
def test_check_decodes_a_real_clip(monkeypatch, capsys):
    """With the real faster-whisper and PyAV installed, --check decodes a test clip."""
    pytest.importorskip("faster_whisper")
    monkeypatch.setattr(sys, "argv", ["transcribe.py", "--check"])
    assert transcribe.main() == 0
    assert "decodes audio" in capsys.readouterr().out
