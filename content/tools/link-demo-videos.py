# يربط فيديوهات «عرض عملي» المُصيَّرة بالدروس ويحذف معرض اللقطات المكرر (طلب صاحب المشروع، ديسمبر 2026:
# الفيديو والصوت أولاً، ولا داعي لتكرار الصور إن كانت في الفيديو).
#   python3 link-demo-videos.py            → كل درس له web/public/media/<skill>/lesson-<id>-demo.mp4
# الدرس: عنصر gallery يُستبدل بعنصر video (أو يُحذف إن كان الفيديو مضافاً من قبل).
# درس tutorial (التطبيق الشامل للمهارة): يُضاف إلى skill.videos في قائمة فيديوهات المهارة، ويُحذف tutorialGallery.
import glob
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))


def demo(skill, lid):
    base = f"/media/{skill}/lesson-{lid}-demo"
    if not os.path.exists(os.path.join(ROOT, "web/public" + base + ".mp4")):
        return None
    item = {"type": "video", "url": base + ".mp4", "poster": base + "-poster.jpg"}
    if os.path.exists(os.path.join(ROOT, "web/public" + base + ".ar.vtt")):
        item["captions"] = base + ".ar.vtt"
    return item


def main():
    for f in sorted(glob.glob(os.path.join(ROOT, "content/skill-*/skill.json"))):
        skill = os.path.basename(os.path.dirname(f))
        s = json.load(open(f, encoding="utf-8"))
        before = json.dumps(s, ensure_ascii=False, sort_keys=True)
        for l in s.get("lessons", []):
            v = demo(skill, l["id"])
            if not v:
                continue
            media = l.get("media", [])
            has = any(m.get("url") == v["url"] for m in media)
            out = []
            for m in media:
                if m.get("type") == "gallery":
                    if not has:
                        out.append({**v, "caption": f"عرض عملي: {l['title']} خطوة بخطوة"})
                        has = True
                    continue
                out.append(m)
            if not has:
                out.append({**v, "caption": f"عرض عملي: {l['title']} خطوة بخطوة"})
            l["media"] = out
        v = demo(skill, "tutorial")
        if v:
            vids = s.setdefault("videos", [])
            if not any(x.get("url") == v["url"] for x in vids):
                title = (s.get("tutorial") or {}).get("title", "التطبيق الشامل").split(":", 1)[-1].strip()
                vids.append({k: v[k] for k in ("url", "poster", "captions") if k in v} | {"title": f"عرض عملي بلقطات حقيقية: {title}"})
            s.pop("tutorialGallery", None)
        if json.dumps(s, ensure_ascii=False, sort_keys=True) != before:
            s["contentVersion"] = int(s.get("contentVersion", 0)) + 1
            with open(f, "w", encoding="utf-8") as fh:
                json.dump(s, fh, ensure_ascii=False, indent=2)
            print(f"  {skill}: contentVersion {s['contentVersion']}")


if __name__ == "__main__":
    main()
