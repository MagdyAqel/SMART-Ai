// جودة الفيديو لضعف الإنترنت (طلب من طلبة غزة، ديسمبر 2026): لكل فيديو من فيديوهات المنصة ثلاث نسخ:
//   عالية (الأصل 1080p) · خفيفة ⚡ (480p، أصغر بنحو ٨ مرات) · صوت فقط 🎧 (أصغر بنحو ٣٠ مرة)
// مع زر تنزيل للمشاهدة لاحقاً دون إنترنت. الاختيار يُحفظ على الجهاز ويسري على كل الفيديوهات.
// الوضع التلقائي يختار «خفيفة» حين يبلّغ المتصفح عن اتصال بطيء أو عن «توفير البيانات».
// تُنتج النسخ بالأمر: bash content/tools/make-lite-media.sh
import { esc, toast } from "./ui.js";
import { loadSettings, state } from "./store.js";
import { NO_HD, mediaUrl, rootPath } from "./base.js";
import { isSaved, offlineUrl } from "./offline-index.js";

/** هل يسمح المدرّب بتنزيل الفيديوهات؟ (لوحة التحكم ← مشاهدة الفيديوهات). غير معروف بعد = مخفي حتى تُقرأ الإعدادات. */
export const downloadAllowed = () => Boolean(state.settings) && state.settings.allowDownload !== false;
/**
 * هل فعّل المدرّب الجودة العالية؟ (لوحة التحكم ← مشاهدة الفيديوهات). موقوفة افتراضياً، وحتى تُقرأ الإعدادات:
 * الفيديو الأصلي وحده يُحمَّل من Firebase، فيستهلك حصة التنزيل المجانية اليومية بسرعة. وليس في النسخة الاحتياطية أصلاً.
 */
export const hdAllowed = () => !NO_HD && state.settings?.allowHd === true;
/** يطبّق إعدادات المدرّب على الصفحة المفتوحة: زر التنزيل، وزر الجودة العالية، ومصدر المشغّلات. */
export function refreshQuality() {
  document.querySelectorAll(".q-dl").forEach((a) => (a.hidden = !downloadAllowed()));
  document.querySelectorAll('.q-bar [data-q="hd"]').forEach((b) => (b.hidden = !hdAllowed()));
  paint();
}
let asked = false;
const ensureSettings = () => {
  if (state.settings || asked) return;
  asked = true;
  loadSettings().then(refreshQuality, () => {});
};

const KEY = "smart-ai:quality";
export const MODES = {
  hd: { label: "عالية", icon: "🎞️", hint: "أوضح صورة، وتحتاج إنترنت جيداً" },
  lite: { label: "خفيفة", icon: "⚡", hint: "أصغر بنحو ٨ مرات: لضعف الإنترنت" },
  audio: { label: "صوت فقط", icon: "🎧", hint: "أصغر بنحو ٣٠ مرة: تسمع الشرح دون صورة" },
};
// النسخة الاحتياطية (GitHub Pages) بلا الفيديوهات الأصلية: الخفيفة والصوت فقط
if (NO_HD) delete MODES.hd;


export function getMode() {
  try {
    const m = localStorage.getItem(KEY);
    if (MODES[m] && (m !== "hd" || hdAllowed())) return m; // من اختار «عالية» ثم أوقفها المدرّب يعود إلى «خفيفة»
  } catch {
    /* لا تخزين */
  }
  // الافتراضي «خفيفة» للجميع: تكفي للشرح، وتوفّر الإنترنت وحصة الاستضافة (يمكن اختيار «عالية» يدوياً)
  return "lite";
}

/** هل للرابط نسخ خفيفة؟ (ملفات فيديو المنصة نفسها فقط) */
export const hasLite = (url) => {
  const path = rootPath(String(url || "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0]);
  return path.startsWith("/media/") && path.endsWith(".mp4") && !path.endsWith(".lite.mp4");
};

/** رابط النسخة المطلوبة من الفيديو (مع رقم الإصدار نفسه ليتجدد مع الأصل). */
const variant = (url, mode) =>
  !hasLite(url) || mode === "hd" ? url : mediaUrl(String(url).replace(/\.mp4(?=[?#]|$)/, mode === "audio" ? ".audio.mp3" : ".lite.mp4"));
/** raw: الرابط نفسه دون علامة الحفظ على الجهاز (للتنزيل). */
export function srcFor(url, mode = getMode(), raw = false) {
  const want = variant(url, mode);
  if (raw) return want;
  if (isSaved(want)) return offlineUrl(want);
  // دون اتصال: أي نسخة محفوظة من هذا الفيديو على الجهاز
  if (hasLite(url) && typeof navigator !== "undefined" && navigator.onLine === false)
    for (const m of ["lite", "audio"]) if (isSaved(variant(url, m))) return offlineUrl(variant(url, m));
  return want;
}
const typeOfSrc = (src) => (/\.mp3(?=[?#]|$)/.test(src) ? "audio/mpeg" : "video/mp4");
export const typeFor = (url, mode = getMode()) => typeOfSrc(srcFor(url, mode));

/** وسم المصدر لعنصر الفيديو. */
export const sourceTag = (url) => {
  const src = srcFor(url);
  return `<source src="${esc(src)}" type="${typeOfSrc(src)}" />`;
};

/** شريط الجودة والتنزيل تحت المشغّل. */
export function qualityBarHtml(url) {
  if (!hasLite(url)) return "";
  ensureSettings();
  const mode = getMode();
  return `<div class="q-bar" data-q-for="${esc(url)}" role="group" aria-label="جودة الفيديو">
    <span class="q-label">الجودة:</span>
    ${Object.entries(MODES)
      .map(([k, m]) => `<button type="button" class="q-btn ${k === mode ? "on" : ""}" data-q="${k}" aria-pressed="${k === mode}" title="${esc(m.hint)}" ${k === "hd" && !hdAllowed() ? "hidden" : ""}>${m.icon} ${m.label}</button>`)
      .join("")}
    <a class="q-dl" href="${esc(srcFor(url, mode))}" download ${downloadAllowed() ? "" : "hidden"}>⬇ تنزيل</a>
    ${slowNet() ? `<span class="q-slow muted small">📶 اتصالك ضعيف: ${mode === "hd" ? "ننصح بـ«⚡ خفيفة»، و" : ""}إن تقطّع الفيديو فاختر «🎧 صوت فقط».</span>` : ""}
    <span class="q-tip muted small" hidden>الفيديو يتقطّع؟ جرّب «⚡ خفيفة» أو «🎧 صوت فقط»${downloadAllowed() ? "، أو نزّله وشاهده لاحقاً" : ""}.</span>
  </div>`;
}

/** يبدّل مصدر مشغّل إلى الجودة الحالية مع الحفاظ على الموضع وحالة التشغيل. */
function applyTo(video) {
  const orig = video.dataset.orig;
  if (!orig) return;
  const want = new URL(srcFor(orig), location.href).href;
  const cur = video.querySelector("source")?.src || video.currentSrc;
  if (cur === want) return;
  const t = video.currentTime || 0;
  const playing = !video.paused && !video.ended;
  video.querySelectorAll("source").forEach((s) => s.remove());
  video.insertAdjacentHTML("afterbegin", sourceTag(orig));
  video.load();
  if (t) video.addEventListener("loadedmetadata", () => (video.currentTime = t), { once: true });
  if (playing) video.play().catch(() => {});
}

/** يحدّث كل المشغّلات والأشرطة في الصفحة بعد تغيير الجودة. */
export function setMode(mode) {
  if (!MODES[mode] || (mode === "hd" && !hdAllowed())) return;
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* لا تخزين: يسري الاختيار في هذه الصفحة فقط */
  }
  paint(mode);
}
function paint(mode = getMode()) {
  document.querySelectorAll("video[data-orig]").forEach(applyTo);
  document.querySelectorAll(".q-bar").forEach((bar) => {
    bar.querySelectorAll("[data-q]").forEach((b) => {
      b.classList.toggle("on", b.dataset.q === mode);
      b.setAttribute("aria-pressed", String(b.dataset.q === mode));
    });
    const dl = bar.querySelector(".q-dl");
    if (dl) dl.href = srcFor(bar.dataset.qFor, mode);
  });
}

/** هل يبلّغ المتصفح عن اتصال ضعيف أو عن «توفير البيانات»؟ */
export const slowNet = () => {
  const c = navigator.connection;
  return Boolean(c && (c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || "")));
};

let installed = false;
/** يُستدعى مرة واحدة: أزرار الجودة في كل الصفحات، والرجوع إلى الأصل إن غابت النسخة الخفيفة، وتلميح عند التقطّع. */
export function installQuality() {
  if (installed) return;
  installed = true;
  // فيديو واحد يعمل في كل مرة: تشغيل أي فيديو أو صوت يوقف غيره (لا يتقاسمان الإنترنت)،
  // وتختفي شارة «▶ المدة» عن الغلاف بعد أول تشغيل
  document.addEventListener(
    "play",
    (e) => {
      const me = e.target;
      if (!(me instanceof HTMLMediaElement)) return;
      document.querySelectorAll("video, audio").forEach((m) => m !== me && !m.paused && m.pause());
      me.closest(".v-wrap, .pl-stage")?.classList.add("started");
    },
    true,
  );
  // اتصال ضعيف: «خفيفة» هي الافتراضية أصلاً؛ ومن اختار «عالية» نقترح عليه الخفيفة أو الصوت فقط فوراً
  if (slowNet()) document.documentElement.classList.add("slow-net");
  // حُفظت مهارة على الجهاز: المشغّلات المفتوحة تتحوّل إلى الملفات المحفوظة
  window.addEventListener("offline-saved", () => document.querySelectorAll("video[data-orig]").forEach(applyTo));
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".q-bar [data-q]");
    if (b) setMode(b.dataset.q);
  });
  // تعذّرت النسخة الخفيفة: نعود إلى الأصل إن كانت الجودة العالية مفعّلة (أو في التجربة المحلية)، وإلا ننبّه المتدرب
  document.addEventListener(
    "error",
    (e) => {
      const s = e.target;
      if (!(s instanceof HTMLSourceElement)) return;
      const video = s.parentElement;
      const orig = video?.dataset?.orig;
      if (orig && s.src && !s.src.endsWith(orig) && /\.(lite\.mp4|audio\.mp3)/.test(s.src)) {
        if (!hdAllowed() && import.meta.env.PROD) return toast("تعذّر تحميل الفيديو. تحقّق من الإنترنت، ثم أعد فتح الصفحة.", "error");
        s.remove();
        video.insertAdjacentHTML("afterbegin", `<source src="${esc(orig)}" type="video/mp4" />`);
        video.load();
      }
    },
    true,
  );
  // تقطّع متكرر في الجودة العالية: نُظهر تلميح النسخة الخفيفة
  const waits = new WeakMap();
  document.addEventListener(
    "waiting",
    (e) => {
      const v = e.target;
      if (!(v instanceof HTMLVideoElement) || !v.dataset.orig || getMode() !== "hd" || v.currentTime < 1) return;
      const n = (waits.get(v) || 0) + 1;
      waits.set(v, n);
      if (n >= 2) v.closest("figure, .playlist, .tour-video")?.querySelector(".q-tip")?.removeAttribute("hidden");
    },
    true,
  );
}
