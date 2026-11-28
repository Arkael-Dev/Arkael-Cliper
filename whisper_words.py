import sys, os, json
from faster_whisper import WhisperModel
wav, model = sys.argv[1], sys.argv[2]
m = WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=int(os.environ.get("WHISPER_THREADS", "4")))
segs, _ = m.transcribe(wav, language=os.environ.get("WHISPER_LANG") or None, word_timestamps=True, vad_filter=True, beam_size=1)
out = []
for s in segs:
    for w in (s.words or []):
        t = w.word.strip()
        if t:
            out.append({"t0": round(w.start, 3), "t1": round(w.end, 3), "w": t})
print(json.dumps(out))
