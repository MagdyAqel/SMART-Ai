// مدة التسجيل الذاتي (حساب جديد من صفحة الدخول): يفتحها المشرف من تاريخ إلى تاريخ.
// تُحفظ في settings/public.auth بوقتين: signupFrom (بداية يوم البدء) وsignupUntil (بداية اليوم التالي ليوم الانتهاء).
// غياب أحدهما أو null يعني بلا حد من تلك الجهة. القاعدة نفسها في firestore.rules (signupOpen).

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);
const fmt = (d) => d.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** حال التسجيل الآن: off (مغلق) · before (لم تبدأ مدته) · open · after (انتهت). */
export function signupWindow(auth, now = new Date()) {
  const from = toDate(auth?.signupFrom);
  const until = toDate(auth?.signupUntil);
  const lastDay = until ? new Date(until.getTime() - 1) : null;
  if (auth?.signup === false) return { state: "off", open: false, from, lastDay };
  if (from && now < from) return { state: "before", open: false, from, lastDay };
  if (until && now >= until) return { state: "after", open: false, from, lastDay };
  return { state: "open", open: true, from, lastDay, daysLeft: until ? Math.ceil((until - now) / 86400000) : null };
}

/** وصف عربي لحال التسجيل (للمشرف ولصفحة الدخول). */
export function signupWindowText(w, forAdmin = false) {
  const range = w.from && w.lastDay ? `من ${fmt(w.from)} إلى ${fmt(w.lastDay)}` : w.lastDay ? `حتى ${fmt(w.lastDay)}` : w.from ? `ابتداءً من ${fmt(w.from)}` : "";
  if (w.state === "off") return forAdmin ? "🔴 التسجيل الذاتي مغلق." : "";
  if (w.state === "before") return `⏳ يُفتح التسجيل ${range}.`;
  if (w.state === "after") return forAdmin ? `🔴 انتهت مدة التسجيل (كانت ${range}). لا يُنشئ أحد حساباً جديداً إلا من تضيفه أنت.` : `انتهت مدة التسجيل (كانت ${range}).`;
  if (!w.lastDay) return forAdmin ? "🟢 التسجيل مفتوح بلا موعد انتهاء." : "";
  const left = w.daysLeft === 1 ? "آخر يوم" : w.daysLeft === 2 ? "باقٍ يومان" : w.daysLeft > 10 ? `باقٍ ${w.daysLeft.toLocaleString("ar-EG")} يوماً` : `باقٍ ${w.daysLeft.toLocaleString("ar-EG")} أيام`;
  return `🟢 التسجيل مفتوح ${range} (${left}).`;
}

/** تاريخ اليوم بصيغة حقل التاريخ (yyyy-mm-dd) بالتوقيت المحلي، مع إزاحة بالأيام. */
export function dateInput(offsetDays = 0, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** من قيمة حقل التاريخ إلى بداية ذلك اليوم محلياً (و+1 يوم لنهاية المدة). */
export function dayStart(value, plusDays = 0) {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d + plusDays);
}
