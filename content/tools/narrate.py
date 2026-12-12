# تعليق صوتي واحد لكل عرض عملي ثم تقسيمه محلياً إلى مقاطع render-demo.mjs (توفيراً لطلبات التوليد):
#   python3 narrate.py prep  <مجلد الجلسة> <skill-XX__lesson>          → يطبع نص التوليد (المقاطع بينها [long pause])
#   python3 narrate.py split <مجلد الجلسة> <skill-XX__lesson> <mp3>    → audio/<id>__intro.mp3, __url.mp3, __01.mp3 ...
# التقسيم: نعرف عدد المقاطع، فنقصّ عند أطول فترات الصمت (K-1)، ونتحقق أن مدة كل مقطع تتناسب مع طول نصه.
import json
import os
import re
import subprocess
import sys

WHY = "لماذا تهمّ هذه المهارة في التعليم؟"
# تصحيحات النطق في نص التوليد فقط (النص المعروض والترجمة كما هي)
SPEAK_FIX = [("تهمّ", "تَهِمّ"), ("تهم ", "تَهِمّ ")]


def segments(session, lid):
    allx = json.load(open(os.path.join(session, "raw", f"{lid}__steps.json"), encoding="utf-8"))
    intro = next((s["intro"] for s in allx if s.get("intro")), None) or next((s for s in allx if s.get("why") and not s.get("img")), {})
    url_step = next((s for s in allx if s.get("url") and s.get("img")), None)
    steps = [s for s in allx if s.get("img") and s is not url_step]
    segs = [("intro", f"{WHY} {'، و'.join(intro.get('why', []))}.")]
    segs.append(("url", (url_step or {}).get("cap", "")))
    for i, s in enumerate(steps):
        segs.append((f"{i + 1:02d}", s.get("cap") or s.get("say") or ""))
    return [(k, t.strip()) for k, t in segs if t.strip()]


def spoken(t):
    for a, b in SPEAK_FIX:
        t = t.replace(a, b)
    if not re.search(r"[.؟?!]$", t):
        t += "."
    return t


def prep(session, lid):
    segs = segments(session, lid)
    os.makedirs(os.path.join(session, "audio"), exist_ok=True)
    json.dump(dict(segs), open(os.path.join(session, "audio", f"{lid}__say.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(" [long pause] ".join(spoken(t) for _, t in segs))


def silences(mp3):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", mp3, "-af", "silencedetect=noise=-40dB:d=0.25", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]
    dur = float(re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).groups()[2]) + 60 * int(re.search(r"Duration: (\d+):(\d+)", out).group(2))
    return list(zip(st, en)), dur


def split(session, lid, mp3, manual=None):
    segs = segments(session, lid)
    sil, total = silences(mp3)
    inner = [(a, b) for a, b in sil if a > 0.3 and b < total - 0.3]
    k = len(segs)
    if manual:  # نقاط قطع يدوية (ثوانٍ مفصولة بفواصل) من الطوابع الزمنية للكلمات
        cuts = [(float(t), float(t)) for t in manual.split(",")]
        if len(cuts) != k - 1:
            sys.exit(f"✗ {lid}: عدد نقاط القطع {len(cuts)} والمطلوب {k - 1}")
    elif len(inner) < k - 1:
        sys.exit(f"✗ {lid}: فترات صمت {len(inner)} أقل من المطلوب {k - 1}")
    else:
        cuts = sorted(sorted(inner, key=lambda x: x[1] - x[0], reverse=True)[: k - 1])
    bounds = [0.0] + [(a + b) / 2 for a, b in cuts] + [total]
    durs = [bounds[i + 1] - bounds[i] for i in range(k)]
    # تحقق: نسبة المدة إلى عدد الحروف متقاربة بين المقاطع (لا تقسيم داخل جملة)
    rates = [d / max(len(t), 1) for d, (_, t) in zip(durs, segs)]
    med = sorted(rates)[len(rates) // 2]
    bad = [segs[i][0] for i, r in enumerate(rates) if r < med * 0.5 or r > med * 1.9]
    shortest = min(b - a for a, b in cuts)
    if bad and not manual:
        sys.exit(f"✗ {lid}: مقاطع غير متناسبة {bad} (المدد {[round(d, 1) for d in durs]})")
    for (key, _), a, b in zip(segs, bounds, bounds[1:]):
        out = os.path.join(session, "audio", f"{lid}__{key}.mp3")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp3, "-ss", f"{a:.3f}", "-to", f"{b:.3f}",
                        "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
                        "-c:a", "libmp3lame", "-b:a", "128k", out], check=True)
    print(f"✓ {lid}: {k} مقاطع، أقصر فاصل {shortest:.2f}ث، المدد {[round(d, 1) for d in durs]}")


if __name__ == "__main__":
    cmd, session, lid = sys.argv[1:4]
    if cmd == "prep":
        prep(session, lid)
    else:
        split(session, lid, sys.argv[4], sys.argv[5] if len(sys.argv) > 5 else None)
