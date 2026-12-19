#!/usr/bin/env python3
"""يكتب لكل فيديو من فيديوهات المنصة [المدة بالثواني، حجم النسخة الخفيفة، حجم الصوت فقط بالبايت]
في web/src/media-durations.json: لتظهر المدة على الغلاف دون تحميل الفيديو، ويُعرف حجم «حفظ المهارة دون إنترنت». شغّله بعد إضافة فيديو جديد:
  python3 content/tools/media-durations.py
"""
import json, pathlib, subprocess
root = pathlib.Path(__file__).resolve().parents[2]
media = root / "web/public/media"
out = {}
for p in sorted(media.rglob("*.mp4")):
    if p.name.endswith(".lite.mp4"):
        continue
    try:
        s = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                           capture_output=True, text=True, check=True).stdout.strip()
        size = lambda q: q.stat().st_size if q.exists() else 0
        lite, audio = p.with_name(p.stem + ".lite.mp4"), p.with_name(p.stem + ".audio.mp3")
        out["/" + str(p.relative_to(root / "web/public"))] = [round(float(s)), size(lite), size(audio)]
    except Exception:
        pass
(root / "web/src/media-durations.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
print(len(out), "videos")
