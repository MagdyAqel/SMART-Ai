#!/usr/bin/env python3
"""يبني معارض «عرض عملي: خطوة بخطوة» من اللقطات الخام.

المصدر: content/demos/session-*/raw/skill-XX__<lesson>__steps.json ولقطاته.
الناتج:  web/public/media/skill-XX/demo-<lesson>/NN.webp (عرض 1310 كحد أقصى، والمقاس يُقرأ من كل صورة)
        وعنصر وسائط {type: "gallery"} في الدرس (بعد فيديوهات الدرس)، أو skill.tutorialGallery لـ <lesson> = tutorial.
لا يطمس شيئاً: اللقطات الجديدة تصل مطموسة مسبقاً (القائمة مطويّة وصورة الحساب مطموسة).

الاستخدام: python3 content/tools/build-demo-galleries.py [skill-XX__lesson ...]   (دون وسائط: كل الدروس)
"""
import glob
import json
import os
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MAXW = 1310
CAPTION = "عرض عملي: خطوة بخطوة"


def build(steps_file):
    raw = os.path.dirname(steps_file)
    lesson_id = os.path.basename(steps_file)[: -len("__steps.json")]
    skill, lesson = lesson_id.split("__")
    steps = [s for s in json.load(open(steps_file, encoding="utf-8")) if s.get("img")]
    outdir = os.path.join(ROOT, "web/public/media", skill, f"demo-{lesson}")
    os.makedirs(outdir, exist_ok=True)
    items = []
    for s in steps:
        im = Image.open(os.path.join(raw, s["img"])).convert("RGB")
        if im.width > MAXW:
            im = im.resize((MAXW, round(im.height * MAXW / im.width)), Image.LANCZOS)
        num = s["img"].rsplit("__", 1)[1].split(".")[0]
        out = os.path.join(outdir, f"{num}.webp")
        im.save(out, "WEBP", quality=82, method=6)
        items.append({"url": "/" + os.path.relpath(out, os.path.join(ROOT, "web/public")), "width": im.width, "height": im.height,
                      "caption": (s.get("cap") or "").strip()})
    return skill, lesson, {"type": "gallery", "url": items[0]["url"], "caption": CAPTION, "items": items}


def main(ids):
    files = sorted(glob.glob(os.path.join(ROOT, "content/demos/session-*/raw/*__steps.json")))
    if ids:
        files = [f for f in files if os.path.basename(f)[: -len("__steps.json")] in ids]
    by_skill = {}
    for f in files:
        skill, lesson, gal = build(f)
        by_skill.setdefault(skill, []).append((lesson, gal))
        print(f"✓ {skill}__{lesson}: {len(gal['items'])} لقطات")
    for skill, entries in by_skill.items():
        path = os.path.join(ROOT, "content", skill, "skill.json")
        data = json.load(open(path, encoding="utf-8"))
        before = json.dumps(data, ensure_ascii=False, sort_keys=True)
        for lesson, gal in entries:
            if lesson == "tutorial":
                data["tutorialGallery"] = gal
                continue
            match = [l for l in data["lessons"] if l["id"] == lesson]
            if not match:
                print(f"⚠ لا يوجد درس {lesson} في {skill}")
                continue
            media = [m for m in match[0].get("media", []) if m.get("type") != "gallery"]
            media.insert(len([m for m in media if m.get("type") == "video"]), gal)
            match[0]["media"] = media
        if json.dumps(data, ensure_ascii=False, sort_keys=True) != before:
            data["contentVersion"] = data.get("contentVersion", 0) + 1
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, indent=2)
                fh.write("\n")
            print(f"  {skill}: contentVersion {data['contentVersion']}")


if __name__ == "__main__":
    main(sys.argv[1:])
