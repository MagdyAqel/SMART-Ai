// إرشاد التسليم في صفحة المهمة (ديسمبر 2026، من نتائج تقييم المتدربين للمنصة):
// ما يُرفع بالضبط، ومثال لتسليم جيد، ومراجعة ذاتية على المعايير قبل التسليم.
import { icon } from "./icons.js";
import { STRICTNESS } from "./gemini-grade.js";
import { PDF_MAX_MB } from "./pdf-store.js";
import { TASK_FIELDS } from "./task-fields.js";
import { ar, esc } from "./ui.js";

const LIST_MIN = 12; // كلمات متتالية منقولة من المثال تكفي لرفض التسليم

/** «ما ترفعه بالضبط»: نوع الملف وعدده وما يجب أن يظهر فيه. */
export function uploadSpec(task) {
  const d = task.deliver || "";
  const T = task.type || "written";
  if (task.evidence)
    return { ico: "📸", what: "ملف واحد (لقطة شاشة أو PDF)", tips: [`يظهر فيه عملك وناتجه في ${task.evidence}: اسم الأداة، وما كتبته لها، وجزء من ردها.`, "عندك أكثر من لقطة؟ اجمعها في ملف PDF واحد."] };
  if (T === "image") return { ico: "🖼️", what: "صورة واحدة", tips: ["ارفع الصورة النهائية نفسها، لا لقطة شاشة للبرنامج.", "تأكد أن النص فيها يُقرأ على شاشة الهاتف."] };
  if (T === "video") return { ico: "▶️", what: "رابط YouTube", tips: ["افتح الرابط في نافذة خاصة قبل التسليم: إن عمل دون تسجيل دخول فهو صحيح.", "لا ترفع ملف الفيديو نفسه."] };
  if (T === "file" && /MP3/.test(d))
    return { ico: "🎧", what: `ملف صوتي واحد (MP3 حتى ${ar(PDF_MAX_MB)} ميغابايت)${/YouTube/.test(d) ? "، أو رابط YouTube" : /PDF/.test(d) ? "، أو ملف PDF البديل" : ""}`, tips: ["استمع إلى الملف كاملاً قبل رفعه."] };
  if (T === "file") {
    const what = /الشارة|لقطة|أو صورة/.test(d) ? "ملف واحد (صورة أو PDF)" : `ملف PDF واحد (حتى ${ar(PDF_MAX_MB)} ميغابايت)`;
    return { ico: "📎", what, tips: ["من Word أو PowerPoint: اختر «حفظ باسم» ثم PDF.", "عندك أكثر من صفحة أو لقطة؟ اجمعها في ملف واحد."] };
  }
  return { ico: "✍️", what: "لا يلزم أي ملف: اكتب في خانات النموذج أدناه", tips: [T === "prompt" ? "إن كانت نتيجة الأداة جدولاً أو صورة فارفعها PDF أو صورة بدلاً من لصقها." : "تفضّل الكتابة في Word؟ احفظه PDF وارفعه بدلاً من الكتابة هنا."] };
}

export function uploadSpecHtml(task) {
  const s = uploadSpec(task);
  return `<div class="upload-spec"><p><span aria-hidden="true">${s.ico}</span> <b>ما ترفعه: ${esc(s.what)}</b></p><ul>${s.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`;
}

/** زر المثال (المحتوى يُحمَّل عند الفتح). */
export const exampleHtml = () => `<details class="task-example"><summary>${icon("lightbulb")} شاهد مثالاً لتسليم جيد</summary><div class="ex-body"><p class="muted small">جارٍ التحميل…</p></div></details>`;

const loadExample = (k) => import("./task-examples.js").then((m) => m.EXAMPLES[k] || null);
const labeled = (ex, k) => ex.f.map((x, i) => (Array.isArray(x) ? x : [TASK_FIELDS[k]?.[i]?.label || "", x]));

export function bindExample(el, k) {
  const box = el.querySelector(".task-example");
  box?.addEventListener("toggle", async () => {
    if (!box.open || box.dataset.ready) return;
    const body = box.querySelector(".ex-body");
    try {
      const ex = await loadExample(k);
      if (!ex) return box.remove();
      box.dataset.ready = "1";
      body.innerHTML = `<p class="ex-note">مقتطف للاسترشاد من فريق المنصة. اكتب عملك أنت من صفك ومادتك؛ نسخ المثال لا يُقبل.</p>
        <dl>${ex.up ? `<dt>📎 الملف أو الرابط</dt><dd>${esc(ex.up).replace(/\n/g, "<br>")}</dd>` : ""}${labeled(ex, k)
          .map(([l, t]) => `<dt>${esc(l)}</dt><dd>${esc(t).replace(/\n/g, "<br>")}</dd>`)
          .join("")}</dl>
        <p class="ex-why"><b>لماذا هو جيد؟</b> ${esc(ex.why)}</p>`;
    } catch {
      body.innerHTML = `<p class="muted small">تعذّر تحميل المثال. تحقّق من الإنترنت ثم أغلقه وافتحه من جديد.</p>`;
    }
  });
}

const words = (t) => String(t).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
/** هل في النص ١٢ كلمة متتالية من المثال؟ */
export function copiesText(text, sources) {
  const hay = ` ${words(text).join(" ")} `;
  return sources.some((s) => {
    const w = words(s);
    for (let i = 0; i + LIST_MIN <= w.length; i++) if (hay.includes(` ${w.slice(i, i + LIST_MIN).join(" ")} `)) return true;
    return false;
  });
}
export const copiesExample = (k, text) =>
  loadExample(k).then((ex) => Boolean(ex) && copiesText(text, ex.f.map((x) => (Array.isArray(x) ? x[1] : x))), () => false);

/** سطر تحت المعايير: كيف يُصحَّح التسليم. */
export const fairnessHtml = (settings) => {
  const s = STRICTNESS[settings?.strictness] || STRICTNESS.hard;
  return `<p class="muted small">تُصحَّح مهمتك بهذه المعايير وحدها، ولا يُخصم لشيء لم تطلبه المهمة، ولا للأسلوب البسيط. مستوى التشديد الحالي: <b>${esc(s.label)}</b> (${esc(s.hint)}).</p>`;
};

/** مراجعة ذاتية قبل زر التسليم: المعايير ودرجاتها، ومجموع ما يراه المتدرب متحققاً. */
export const selfCheckHtml = (rubric) => `<fieldset class="self-check"><legend>راجع عملك قبل التسليم</legend>
    <p class="muted small">ضع علامة أمام كل معيار حققته. هذا تقديرك أنت، ولا يُرسل ولا يؤثر في درجتك.</p>
    ${rubric.map((c) => `<label class="check"><input type="checkbox" data-pts="${Number(c.points)}" /> <span><b>${esc(c.criterion)}</b> <span class="muted small">(${ar(c.points)} درجة)${c.description ? ` ${esc(c.description)}` : ""}</span></span></label>`).join("")}
    <p class="sc-sum" role="status"></p></fieldset>`;

export function bindSelfCheck(form, pass) {
  const box = form?.querySelector(".self-check");
  if (!box) return;
  const paint = () => {
    const all = [...box.querySelectorAll("[data-pts]")];
    const sum = all.filter((x) => x.checked).reduce((n, x) => n + Number(x.dataset.pts), 0);
    box.querySelector(".sc-sum").innerHTML = !sum
      ? ""
      : `تقديرك: <b>${ar(sum)} / ${ar(100)}</b> · ${sum === 100 ? "راجعت كل المعايير، سلّم مطمئناً." : sum >= pass ? "يكفي للنجاح إن تحققت تماماً، وأكمل الباقي لترتفع درجتك." : `النجاح من ${ar(pass)}. أكمل المعايير الباقية أولاً.`}`;
  };
  box.addEventListener("change", paint);
  form.addEventListener("reset", () => setTimeout(paint));
}
