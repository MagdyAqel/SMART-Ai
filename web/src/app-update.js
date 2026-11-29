// تحديث المنصة تلقائياً: من يترك المنصة مفتوحة على هاتفه أياماً يبقى على النسخة القديمة
// حتى يعيد تحميل الصفحة. نفحص كل بضع دقائق (وعند العودة إلى التبويب) هل نُشرت نسخة أحدث،
// فإن وُجدت انتقلنا إليها عند التنقل التالي بين الصفحات، مع شريط «حدّث الآن».
// المسودات وموضع الفيديو محفوظة على الجهاز، فلا يضيع شيء بإعادة التحميل.
const current = () => document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute("src") || "";
let ready = false;

async function check() {
  if (ready || !import.meta.env.PROD || !current()) return;
  try {
    const html = await (await fetch("/", { cache: "no-store" })).text();
    const latest = (html.match(/src="(\/assets\/index-[^"]+\.js)"/) || [])[1];
    if (latest && latest !== current()) {
      ready = true;
      showBar();
    }
  } catch {
    /* دون اتصال: نعيد المحاولة لاحقاً */
  }
}

function showBar() {
  if (document.querySelector(".update-bar")) return;
  const bar = document.createElement("div");
  bar.className = "update-bar";
  bar.setAttribute("role", "status");
  bar.innerHTML = `<span>🔄 نسخة أحدث من المنصة متاحة.</span><button type="button" class="btn small">حدّث الآن</button>`;
  bar.querySelector("button").addEventListener("click", () => location.reload());
  document.body.appendChild(bar);
}

export function startUpdateCheck() {
  check();
  setInterval(check, 5 * 60_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
  // عند الانتقال إلى صفحة أخرى بعد توفر التحديث: نحمّل النسخة الجديدة مباشرة
  window.addEventListener("hashchange", () => ready && location.reload());
}

/** هل توجد نسخة أحدث تنتظر؟ (لرسائل الأخطاء) */
export const updateReady = () => ready;
