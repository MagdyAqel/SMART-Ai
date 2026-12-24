"""يضع لقطات حقيقية (من لقطات العروض العملية المرفوعة) في مشاهد الشاشة لفيديو «شرح المهارة».
التعليق الصوتي لا يتغير، فلا حاجة إلى صوت جديد: يكفي إعادة الرسم بـ render-video.mjs.
الاستخدام: python3 tutorial_shots.py [01 02 ...]"""
import json, os, re, shutil, sys
from PIL import Image

import shot_clicks

ROOT = os.path.join(os.path.dirname(__file__), "..")
# المهارة → عنوان الخطوة → (الجلسة، الدرس، رقم اللقطة)
MAP = {
    "01": {"جرّب الأمر الأول": ("chatgpt", "five-pillars", "02"), "أضف الدور والسياق": ("chatgpt", "five-pillars", "04"),
           "حدّد المهمة والصيغة": ("chatgpt", "tutorial", "02"), "أضف القيود": ("chatgpt", "five-pillars", "05"),
           "قيّم وحسّن بالحوار": ("chatgpt", "ai-types", "03")},
    "02": {"حدّد المشكلة": ("chatgpt", "choose-use-case", "02"), "اكتب أمراً واضحاً": ("chatgpt", "tutorial", "02"),
           "راجع وعدّل": ("chatgpt", "tutorial", "04"), "جرّب وقيّم": ("chatgpt", "tutorial", "05")},
    "03": {"حدّد الموضوع": ("chatgpt", "tutorial", "02"), "اختر الأسلوب": ("chatgpt", "tutorial", "04"),
           "حدّد التكوين": ("chatgpt", "tutorial", "06"), "أضف القيود": ("chatgpt", "image-prompts", "04"),
           "راجع وحسّن": ("chatgpt", "image-prompts", "05")},
    "04": {"ارفع المصدر": ("gemini", "tutorial", "02"), "ولّد الأسئلة": ("gemini", "tutorial", "04"),
           "راجع بخبرتك": ("gemini", "gemini", "04"), "انشر لطلابك": ("gemini", "tutorial-forms", "03"),
           "حلّل النتائج": ("gemini", "tutorial-forms", "05")},
    "05": {"اجمع محتوى الدرس": ("microsoft", "copilot", "03"), "حوّله إلى عرض": ("microsoft", "tutorial-deck", "02"),
           "راجع وأضف التفاعل": ("microsoft", "tutorial-deck", "04"), "ابنِ اختباراً ذاتي التصحيح": ("microsoft", "ms-advanced", "05")},
    "06": {"صُغ سؤالك البحثي": ("chatgpt", "research-question", "03"), "ابحث في قواعد حقيقية": ("other", "finding-sources", "03"),
           "قارن من المرفقات فقط": ("chatgpt", "tutorial", "05"), "تحقّق من كل مرجع": ("chatgpt", "verification-integrity", "04")},
    "07": {"رمّز البيانات": ("chatgpt", "prepare-data", "02"), "حدّد سؤالك": ("chatgpt", "analyze", "02"),
           "اطلب التحليل والرسم": ("chatgpt", "analyze", "03"), "تحقّق من الحسابات": ("chatgpt", "analyze", "04"),
           "قرّر وقِس الأثر": ("chatgpt", "decisions", "03")},
    "08": {"حدّد نواتج التعلّم": ("chatgpt", "tutorial", "04"), "صمّم أدوات التقويم": ("chatgpt", "tutorial", "05"),
           "خطّط الأنشطة": ("chatgpt", "backward-design", "04"), "وزّعها على الحصص": ("chatgpt", "tutorial", "06")},
    "09": {"حدّد هدف النشاط": ("chatgpt", "tutorial", "03"), "اطلب تصميم المحطات": ("chatgpt", "tutorial", "04"),
           "كيّفه لكل مستوى": ("chatgpt", "adapting", "04"), "نفّذ ولاحظ وطوّر": ("chatgpt", "tutorial", "06")},
    "10": {"حدّد المهمة وهدفها": ("chatgpt", "assessment-ai-era", "03"), "اطلب الروبريك": ("chatgpt", "rubrics", "02"),
           "راجع أوصاف المستويات": ("chatgpt", "rubrics", "03"), "اكتب التغذية الراجعة": ("chatgpt", "feedback", "03")},
    "11": {"صف الموقف": ("chatgpt", "tutorial", "02"), "احمِ الخصوصية": ("chatgpt", "privacy", "03"),
           "راجع الدقة والعدالة": ("chatgpt", "integrity-bias", "03"), "كن شفافاً ومسؤولاً": ("chatgpt", "school-policy", "05")},
    "14": {"حدّد الناتج": ("chatgpt", "tutorial", "04"), "درّب الآلة": ("chatgpt", "tutorial", "05"),
           "اصطد الخطأ": ("chatgpt", "responsible-use", "03"), "حدّد المستوى والإفصاح": ("chatgpt", "responsible-use", "04")},
    "15": {"اضبط الخصوصية": ("chatgpt", "chatgpt-teacher", "03"), "أنشئ مشروع الصف": ("chatgpt", "projects-gpts", "05"),
           "اكتب تعليمات المساعد": ("chatgpt", "khanmigo", "05"), "أضف بدايات المحادثة": ("chatgpt", "projects-gpts", "07"),
           "اختبره كأنك طالب": ("chatgpt", "khanmigo", "06")},
}

# شرح أوضح حين يقطع الاختصار الآلي الجملة في موضع غير مناسب
CAP = {
    ("01", "five-pillars", "02"): "خطأ شائع: أمر ناقص بلا دور ولا صف ولا صيغة ولا قيود",
    ("01", "five-pillars", "04"): "التحسين: نضيف الدور والمهمة والسياق والصيغة والقيود",
    ("01", "tutorial", "02"): "نكتب الأمر كاملاً: الدور والدرس والمدة والصيغة",
    ("01", "ai-types", "03"): "التحسين: نحوّل الجدول إلى نشاط تصنيف للصف الثامن",
    ("02", "tutorial", "02"): "نكتب الطلب بكل تفاصيله: المادة والصف والزمن والمستويات",
    ("02", "tutorial", "04"): "نراجع الأرقام والإجابات قبل التطبيق",
    ("03", "image-prompts", "04"): "التحسين: نحدد الصف والأسلوب والخلفية وعدد المراحل",
    ("08", "tutorial", "04"): "المرحلة الأولى: أهداف الانتقال والفهم الباقي",
    ("09", "tutorial", "04"): "جدول المحطات: لكل محطة مهمة بثلاث صيغ",
    ("11", "integrity-bias", "03"): "نقارن الإجابتين: كلتاهما قبلت الافتراض المسبق",
    ("04", "tutorial-forms", "05"): "الأسئلة الشائعة غير الصائبة: الثالث أصعبها، فنعيد شرحه",
    ("14", "tutorial", "05"): "الجدول الزمني: «خمّن القاعدة» ثم «درّب حاسوبك»",
}


def short(cap, n=58):
    cap = re.sub(r"\s*\(.*?\)", "", cap).strip()
    if len(cap) <= n:
        return cap
    for sep in ("؛", ":", "، ثم", "،"):
        i = cap.find(sep, 18)
        if 0 < i <= n:
            return cap[:i].strip()
    return cap[: cap.rfind(" ", 0, n)].strip() + "…"


def run(n):
    sid = f"skill-{n}"
    tpath = os.path.join(ROOT, sid, "tutorial.json")
    spec = json.load(open(tpath))
    out = os.path.join(ROOT, sid, "raw", "shots")
    os.makedirs(out, exist_ok=True)
    done = 0
    for sc in spec["scenes"]:
        m = MAP[n].get(sc.get("title")) if sc.get("type") == "screen" else None
        if not m:
            continue
        sess, lid, nn = m
        raw = os.path.join(ROOT, "demos", f"session-{sess}", "raw")
        steps = json.load(open(os.path.join(raw, f"{sid}__{lid}__steps.json")))
        img = f"{sid}__{lid}__{nn}.jpg"
        st = next(x for x in steps[1:] if x["img"] == img)
        W, H = Image.open(os.path.join(raw, img)).size
        name = f"{lid}-{nn}.jpg"
        shutil.copyfile(os.path.join(raw, img), os.path.join(out, name))
        x0, y0, x1, y1 = st["box"]
        sc.update({"shot": name, "window": steps[0].get("tool", "").split("·")[0].strip() or sc.get("window"),
                   "focus": {"x": round(100 * x0 / W, 1), "y": round(100 * y0 / H, 1),
                             "w": round(100 * (x1 - x0) / W, 1), "h": round(100 * (y1 - y0) / H, 1)},
                   "caption": CAP.get((n, lid, nn)) or short(st["cap"])})
        sc.pop("shots", None)
        done += 1
        print(f"  {sid} [{sc['title']}] ← {img} · {sc['caption']}")
    json.dump(shot_clicks.apply(sid, "tutorial", spec), open(tpath, "w"), ensure_ascii=False, indent=2)
    print(f"{sid}: {done} لقطة")


if __name__ == "__main__":
    for n in sys.argv[1:] or MAP:
        run(n)
