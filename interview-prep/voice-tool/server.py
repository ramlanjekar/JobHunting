"""Local voice recorder. Serves one page on this computer only, saves each recording, and measures it.

Run:  venv\\Scripts\\python server.py   then open http://localhost:8765
Each recording becomes recordings/<time>.wav plus recordings/<time>.json (transcript and voice numbers).
"""
import difflib, json, re, threading, time, traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import parselmouth
from faster_whisper import WhisperModel
from parselmouth.praat import call

PORT = 8765
MODEL = "small.en"  # folder inside models/
HERE = Path(__file__).resolve().parent
REC = HERE / "recordings"
REC.mkdir(exist_ok=True)
MAX_BYTES = 25_000_000  # about 13 minutes of 16 kHz mono audio
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
# Words the model should expect. Add project or company names here if it keeps mishearing them.
TECH_WORDS = "API, webhook, webhooks, database, cache, queue, interface, idempotency"
FILLERS = r"\b(um+|uh+|so|basically|okay|ok|actually|yeah|like)\b"

lock = threading.Lock()
_model = None


def model():
    global _model
    if _model is None:
        _model = WhisperModel(str(HERE / "models" / MODEL), device="cpu", compute_type="int8")
    return _model


def norm(t):
    return re.findall(r"[a-z0-9']+", t.lower().replace("’", "'"))


def word_check(expected, heard):
    """Word error rate, plus the places where the transcript differs from the text that was read."""
    a, b = norm(expected), norm(heard)
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (x != y))
    diffs = [{"expected": " ".join(a[i1:i2]), "heard": " ".join(b[j1:j2])}
             for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if op != "equal"]
    return {"expected_words": len(a), "errors": d[-1], "error_rate_pct": round(100 * d[-1] / len(a), 1), "differences": diffs}


def intervals(snd, min_pause=0.25):
    tg = call(snd.to_intensity(75), "To TextGrid (silences)", -25, min_pause, 0.1, "sil", "snd")
    n = call(tg, "Get number of intervals", 1)
    return [(call(tg, "Get label of interval", 1, k), call(tg, "Get start time of interval", 1, k),
             call(tg, "Get end time of interval", 1, k)) for k in range(1, n + 1)]


def pitch_stats(snd):
    f = snd.to_pitch_ac(pitch_floor=60, pitch_ceiling=400).selected_array["frequency"]
    f = f[f > 0]
    if len(f) < 20:
        return None
    q1, q3 = np.percentile(f, [25, 75])
    f = snd.to_pitch_ac(pitch_floor=max(50, 0.75 * q1), pitch_ceiling=1.5 * q3).selected_array["frequency"]
    f = f[f > 0]
    st = 12 * np.log2(f / np.median(f))
    return {"median_hz": round(float(np.median(f))), "movement_semitones": round(float(st.std()), 2),
            "range_semitones": round(float(np.percentile(st, 90) - np.percentile(st, 10)), 1)}


def analyse(path, expected=""):
    snd = parselmouth.Sound(str(path))
    if snd.values.max() - snd.values.min() < 0.005:
        raise ValueError("The recording is silent. Check that the right microphone is selected.")
    parts = intervals(snd)
    voiced = [p for p in parts if p[0] == "snd"]
    if not voiced:
        raise ValueError("No speech found in the recording.")
    a, b = voiced[0][1], voiced[-1][2]
    span = b - a

    mono = snd if snd.sampling_frequency == 16000 else snd.resample(16000)
    # Low hum removed and volume raised for the transcript only. The voice numbers use the original sound.
    clean = call(mono, "Filter (stop Hann band)", 0, 90, 20).values[0]
    clean = (clean / np.abs(clean).max() * 0.9).astype(np.float32)
    segs, _ = model().transcribe(clean, language="en", word_timestamps=True, condition_on_previous_text=False,
                                 hotwords=TECH_WORDS)
    words = [w for s in segs for w in (s.words or [])]
    text = "".join(w.word for w in words).strip()

    pauses = []
    for label, s, e in parts:
        if label != "sil" or s < a or e > b:
            continue
        before = [w for w in words if (w.start + w.end) / 2 < (s + e) / 2]
        last = before[-1].word.strip() if before else ""
        pauses.append({"at": round(s - a, 1), "seconds": round(e - s, 2), "after_word": last,
                       "mid_sentence": bool(last) and last[-1] not in ".?!,;:"})
    silent = sum(p["seconds"] for p in pauses)

    it = snd.to_intensity(75)
    xs, v = it.xs(), it.values[0]
    speech = (xs >= a) & (xs <= b) & (v > v.max() - 25)
    end = speech & (xs >= b - 2)
    fillers = {}
    for f in re.findall(FILLERS, text.lower()):
        fillers[f] = fillers.get(f, 0) + 1

    out = {
        "model": MODEL, "seconds": round(span, 1), "words": len(words), "transcript": text,
        "pace_wpm": round(len(words) / span * 60),
        "pace_wpm_without_pauses": round(len(words) / max(span - silent, 0.1) * 60),
        "silent_pct": round(100 * silent / span),
        "pauses_total": len(pauses), "pauses_over_half_second": sum(p["seconds"] >= 0.5 for p in pauses),
        "pauses_mid_sentence": sum(p["mid_sentence"] for p in pauses),
        "words_between_pauses": round(len(words) / (len(pauses) + 1), 1),
        "pitch": pitch_stats(snd),
        "volume_change_last_2s_db": round(float(v[end].mean() - v[speech].mean()), 1) if end.any() else None,
        "filler_candidates": fillers, "pauses": pauses,
        "word_times": [[w.word.strip(), round(float(w.start), 2), round(float(w.end), 2), round(float(w.probability), 2)] for w in words],
    }
    if expected:
        out["word_check"] = word_check(expected, text)
    return out


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") not in HOSTS:
            return self.reply(403, {"error": "Local use only."})
        if self.path.split("?")[0] == "/":
            return self.reply(200, (HERE / "index.html").read_bytes(), "text/html")
        if self.path == "/passage":
            return self.reply(200, {"text": (HERE / "passage.txt").read_text(encoding="utf-8").strip()})
        self.reply(404, {"error": "Not found."})

    def do_POST(self):
        # Only this page may send recordings: other websites carry a different Origin.
        if self.headers.get("Host") not in HOSTS or self.headers.get("Origin") not in {f"http://{h}" for h in HOSTS}:
            return self.reply(403, {"error": "Local use only."})
        n = int(self.headers.get("Content-Length") or 0)
        if self.path not in ("/send?mode=test", "/send?mode=practice"):
            return self.reply(404, {"error": "Not found."})
        if not 1000 < n <= MAX_BYTES:
            self.close_connection = True
            return self.reply(413, {"error": "The recording is empty or too long."})
        audio = self.rfile.read(n)
        if audio[:4] != b"RIFF":
            return self.reply(400, {"error": "Unexpected audio format."})
        mode = self.path.split("=")[1]
        with lock:
            name = time.strftime("%Y-%m-%d_%H-%M-%S") + "_" + mode
            wav = REC / f"{name}.wav"
            wav.write_bytes(audio)
            try:
                expected = (HERE / "passage.txt").read_text(encoding="utf-8") if mode == "test" else ""
                result = {"file": wav.name, "mode": mode, **analyse(wav, expected)}
                code = 200
            except Exception as e:
                traceback.print_exc()
                result, code = {"file": wav.name, "mode": mode, "error": str(e)}, 500
            tmp = REC / f"{name}.tmp"
            tmp.write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding="utf-8")
            tmp.replace(REC / f"{name}.json")
            print("saved", name, result.get("error", "ok"), flush=True)
        self.reply(code, result)


if __name__ == "__main__":
    print("Loading the speech model...", flush=True)
    model()
    print(f"Ready: http://localhost:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
