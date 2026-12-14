# الترتيب الجديد (ديسمبر 2026): الأخلاقيات (skill-11) ثالثة، ثم «كيف أتعلم» (skill-12)، ثم «ChatGPT ومنصات المعلمين» (skill-15)،
# ثم الأدوات والتدريس بترتيبها، ثم «ثقافة الطلاب» (skill-14) قبل «الوكيل الذكي» (skill-13) مباشرة.
# يحدّث: content/skills.json، ورقم المهارة وترتيبها في skill.json، والشارات والعناوين الصغيرة وافتتاحيات الفيديو
# (badge / kicker / sting) في مواصفات الفيديو، وتسمية المهارة في العروض العملية (demos/*/raw/*__steps.json).
# آمن لإعادة التشغيل. يطبع قائمة المواصفات التي تغيّرت لإعادة تصييرها.
#   python3 renumber_2026_12.py
import glob
import json
import os
import re

from lessons import NTH

ROOT = os.path.join(os.path.dirname(__file__), "..")
NEW = {"skill-01": 1, "skill-02": 2, "skill-11": 3, "skill-12": 4, "skill-15": 5, "skill-03": 6, "skill-04": 7,
       "skill-05": 8, "skill-06": 9, "skill-07": 10, "skill-08": 11, "skill-09": 12, "skill-10": 13, "skill-14": 14,
       "skill-13": 15, "skill-16": 16}
ORD = "|".join(sorted(NTH[1:], key=len, reverse=True))
RE_NUM = re.compile(r"^المهارة [0-9]+")
RE_ORD = re.compile(rf"^المهارة ({ORD})(?=$| ·)")


def fix(text, n):
    if not isinstance(text, str):
        return text
    text = RE_NUM.sub(f"المهارة {n}", text)
    return RE_ORD.sub(f"المهارة {NTH[n]}", text)


def walk(o, n):
    """يعدّل الحقول badge وkicker وsting أينما وردت."""
    changed = False
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ("badge", "kicker", "sting") and isinstance(v, str):
                nv = fix(v, n)
                if nv != v:
                    o[k] = nv
                    changed = True
            else:
                changed |= walk(v, n)
    elif isinstance(o, list):
        for v in o:
            changed |= walk(v, n)
    return changed


if __name__ == "__main__":
    cat_path = os.path.join(ROOT, "skills.json")
    cat = json.load(open(cat_path))
    for e in cat:
        e["number"] = NEW[e["id"]]
    cat.sort(key=lambda e: e["number"])
    json.dump(cat, open(cat_path, "w"), ensure_ascii=False, indent=2)

    specs = []
    for sid, n in NEW.items():
        d = os.path.join(ROOT, sid)
        sp = os.path.join(d, "skill.json")
        s = json.load(open(sp))
        if s.get("number") != n or s.get("order") != n:
            s["number"] = s["order"] = n
            json.dump(s, open(sp, "w"), ensure_ascii=False, indent=2)
        for f in sorted(glob.glob(os.path.join(d, "*.json"))):
            if f.endswith("skill.json"):
                continue
            data = json.load(open(f))
            if walk(data, n):
                json.dump(data, open(f, "w"), ensure_ascii=False, indent=2)
                specs.append(f"{sid}/{os.path.basename(f)}")

    demos = []  # تعديل نصي لسطر التسمية فقط حفاظاً على تنسيق الملف
    for f in sorted(glob.glob(os.path.join(ROOT, "demos", "*", "raw", "*__steps.json"))):
        sid = os.path.basename(f).split("__")[0]
        s = open(f).read()
        t = re.sub(r'("skill": "المهارة )[0-9]+( —)', lambda m: f"{m.group(1)}{NEW[sid]}{m.group(2)}", s, count=1)
        if t != s:
            open(f, "w").write(t)
            demos.append(os.path.relpath(f, ROOT))

    print("مواصفات تغيّرت:", len(specs))
    print("\n".join(specs))
    print("عروض عملية تغيّرت:", len(demos))
    print("\n".join(demos))
