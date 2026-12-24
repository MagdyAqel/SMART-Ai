"""مواضع النقر المراجَعة في لقطات فيديوهات الشرح (shot-clicks.json)، تطبّقها الأدوات التي تكتب ملفات المشاهد
(explainers.py وlessons.py وtutorialgen.py وtutorial_shots.py) فلا يضيع التصحيح عند إعادة تشغيلها.

shot-clicks.json: { "skill-03/tutorial": { "tutorial-02.jpg": {"click": {"x","y"}, "focus": {...}} } }
  click مركز الزر بالنسبة المئوية من اللقطة، وfocus الإطار إن صُحّح يدوياً. اللقطة المكررة في الفيديو نفسه: "اسم.jpg#2".
  اللقطة غير المذكورة تبقى بإطار فقط، بلا نقرة.

الاستخدام: عدّل click أو focus في ملف المشاهد، وراجعه بـ PREVIEW=clicks (render-video.mjs)، ثم:
  python3 shot_clicks.py --save     يحفظ كل المواضع من ملفات المشاهد في الجدول
  python3 shot_clicks.py            يفحص أن الملفات تطابق الجدول"""
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TABLE = os.path.join(HERE, "shot-clicks.json")


def shots(node, seen=None):
    """(المفتاح، العنصر) لكل لقطة في المشاهد بالترتيب."""
    seen = {} if seen is None else seen
    if isinstance(node, dict):
        if isinstance(node.get("shot"), str):
            n = seen[node["shot"]] = seen.get(node["shot"], 0) + 1
            yield node["shot"] + (f"#{n}" if n > 1 else ""), node
        for v in node.values():
            yield from shots(v, seen)
    elif isinstance(node, list):
        for v in node:
            yield from shots(v, seen)


def load():
    return json.load(open(TABLE, encoding="utf-8")) if os.path.exists(TABLE) else {}


def apply(sid, name, spec):
    """يضع المواضع المراجَعة في المشاهد قبل كتابتها، ويعيد spec نفسه."""
    fixes = load().get(f"{sid}/{name}", {})
    for key, sc in shots(spec.get("scenes", [])):
        sc.pop("click", None)
        sc.update(json.loads(json.dumps(fixes.get(key, {}))))
    return spec


def specs():
    for f in sorted(glob.glob(os.path.join(HERE, "../skill-*/*.json")) + glob.glob(os.path.join(HERE, "../platform-tour/*.json"))):
        spec = json.load(open(f, encoding="utf-8"))
        if isinstance(spec, dict) and spec.get("scenes"):
            yield f"{os.path.basename(os.path.dirname(f))}/{os.path.basename(f)[:-5]}", spec


if __name__ == "__main__":
    old, new, bad = load(), {}, []
    for vid, spec in specs():
        found = {}
        for key, sc in shots(spec["scenes"]):
            prev = old.get(vid, {}).get(key, {})
            keep = {k: sc[k] for k in ("click", "focus") if sc.get(k) and (k == "click" or k in prev)}
            if keep:
                found[key] = keep
            if keep != prev:
                bad.append(f"{vid} · {key}")
        if found:
            new[vid] = found
    if "--save" in sys.argv:
        json.dump(new, open(TABLE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"حُفظت {sum(map(len, new.values()))} لقطة في {len(new)} فيديو")
    else:
        print("\n".join(["✗ لا تطابق الجدول:"] + bad) if bad else f"✓ {sum(map(len, new.values()))} لقطة مطابقة")
        sys.exit(bool(bad))
