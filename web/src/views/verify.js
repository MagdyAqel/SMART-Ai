// صفحة التحقق العامة من الشهادة: يفتحها أي أحد دون تسجيل دخول (من رمز QR أو الرابط المطبوع على الشهادة).
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { esc } from "../ui.js";
import { sitePath } from "../base.js";

const ar = (n) => Number(n).toLocaleString("ar-EG");

export async function render(root, code) {
  code = String(code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  root.innerHTML = `<main class="verify-page"><section class="card verify-card"><div class="loading"><span class="spin"></span> نتحقق من الشهادة…</div></section></main>`;
  let c = null;
  try {
    const snap = await getDoc(doc(db, "certificates", code));
    c = snap.exists() ? snap.data() : null;
  } catch {
    c = undefined;
  }
  const head = `<img class="verify-logo" src="${sitePath("/brand/logo.png")}" alt="شعار منصة التدريب الذكي" /><p class="verify-org">منصة التدريب الذكي</p>`;
  const back = `<p class="muted small"><a href="#/">← الذهاب إلى المنصة</a></p>`;
  const card = root.querySelector(".verify-card");
  if (c === undefined) {
    card.innerHTML = `${head}<h1>تعذّر التحقق الآن</h1><p>تحقّق من اتصالك بالإنترنت وأعد المحاولة.</p>${back}`;
    return;
  }
  if (!c) {
    card.innerHTML = `${head}<div class="verify-badge bad">✗ لا توجد شهادة بهذا الرقم</div>
      <p>الرقم <b dir="ltr">${esc(code || "—")}</b> غير مسجّل في سجل شهادات المنصة. تأكّد من كتابة الرقم كما هو مطبوع على الشهادة.</p>${back}`;
    return;
  }
  const date = new Date(c.completedAt || Date.now()).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
  card.innerHTML = `${head}
    <div class="verify-badge ok">✓ شهادة معتمدة</div>
    <p class="muted">صادرة عن منصة التدريب الذكي · إعداد أ.د. مجدي سعيد عقل</p>
    <dl class="verify-facts">
      <div><dt>الاسم</dt><dd><b>${esc(c.name)}</b></dd></div>
      <div><dt>التقدير العام</dt><dd><b>${esc(c.label)}</b> (${ar(c.pct)}٪)</dd></div>
      <div><dt>تاريخ الإنجاز</dt><dd>${esc(date)}</dd></div>
      <div><dt>رقم الشهادة</dt><dd dir="ltr">${esc(c.code)}</dd></div>
    </dl>
    <details><summary>المهارات المنجزة (${ar(c.skills?.length || 0)})</summary>
      <table class="data-table"><thead><tr><th>المهارة</th><th>الدرجة</th><th>التقدير</th></tr></thead><tbody>${(c.skills || [])
        .map((s) => `<tr><td>${esc(s.title)}</td><td>${ar(s.pct)}٪</td><td>${esc(s.label)}</td></tr>`)
        .join("")}</tbody></table></details>
    ${back}`;
}
