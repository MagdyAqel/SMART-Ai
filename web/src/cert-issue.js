// اعتماد الشهادات: يكتبها حساب المدرّب وحده (قاعدة البيانات تمنع المتعلم من الكتابة)، فلا يمكن تزويرها.
// تُحسب من بيانات المتعلم نفسها (المهام والاختبارات)، وتُنشر في certificates/{رقم الشهادة} ليتحقق منها أي أحد.
import { collection, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { PRIMARY } from "./base.js";
import { db } from "./firebase.js";
import { loadAllUsers } from "./admin-data.js";
import { loadCourses, loadPlatformSettings } from "./store.js";
import { certificateData, gradeLabel } from "./views/certificate.js";
import { effectiveSettings, groupOf } from "./groups.js";
import { isComplete, ratingForCert } from "./rating.js";

/** رقم الشهادة الثابت لكل متعلم (يُطبع على الشهادة). */
export const certCode = (uid) => `SA-${String(uid || "").slice(0, 8).toUpperCase()}`;

/** رابط صفحة التحقق العامة: الأساسي دائماً (والشهادات المطبوعة سابقاً برابط Firebase تُحوَّل إليه). */
export const verifyUrl = (code) => `${import.meta.env.PROD ? PRIMARY : location.origin + import.meta.env.BASE_URL}#/verify/${code}`;

const pick = (c, name) => ({
  name: String(name || "").slice(0, 80),
  pct: c.pct,
  label: gradeLabel(c.pct),
  skills: c.rows.map((r) => ({ title: r.skill.title, pct: r.pct, label: gradeLabel(r.pct) })),
  completedAt: c.completedAt,
});

/**
 * من ينتظر الاعتماد؟ دون كتابة شيء:
 *   fresh: أتمّ البرنامج ولا شهادة له بعد · changed: شهادته معتمدة وتغيّر اسمه أو درجته · waiting: أتمّ ولم يقيّم المنصة (إن كان التقييم شرطاً).
 * والشهادة المعتمدة لا تسقط بدرس يُضاف لاحقاً: من لم يُكمل الدرس الجديد يُحدَّث اسمه فقط.
 */
export function certificatePlan({ users, courses, platform, ratings, issued }) {
  const plan = { fresh: [], changed: [], waiting: [] };
  for (const u of users) {
    if (u.banned) continue;
    const mine = effectiveSettings(platform || {}, u); // إعدادات مجموعته
    const c = certificateData(courses, u, mine);
    const code = certCode(u.uid);
    const old = issued.get(code);
    if (!c.done && !old) continue;
    const next = pick(c, u.name);
    const record = c.done ? { code, ...next } : { ...old, code, name: next.name || old.name };
    const row = { code, uid: u.uid, name: record.name || "متدرب", email: u.email || "", group: groupOf(platform || {}, u)?.name || "بلا مجموعة", pct: record.pct, label: record.label, record, old };
    if (old) {
      if (old.name !== record.name || old.pct !== record.pct || old.skills?.length !== record.skills?.length) plan.changed.push(row);
    } else if (ratingForCert(mine) && !isComplete(ratings.get(u.uid))) plan.waiting.push(row);
    else plan.fresh.push(row);
  }
  for (const l of Object.values(plan)) l.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  return plan;
}

/** يقرأ البيانات الحالية ويعيد القائمة. */
export async function loadCertificatePlan() {
  const map = (name) => getDocs(collection(db, name)).then((s) => new Map(s.docs.map((d) => [d.id, d.data()])));
  const [users, courses, platform, issued, ratings] = await Promise.all([loadAllUsers(), loadCourses(), loadPlatformSettings(true), map("certificates"), map("ratings")]);
  return { platform, ...certificatePlan({ users, courses, platform, ratings, issued }) };
}

/** يكتب الشهادات المختارة في السجل. يعيد { ok, failed: [{name, error}] }. */
export async function writeCertificates(rows) {
  let ok = 0;
  const failed = [];
  for (const r of rows)
    try {
      await setDoc(doc(db, "certificates", r.code), { ...r.record, issuedAt: r.old?.issuedAt || serverTimestamp(), updatedAt: serverTimestamp() });
      ok++;
    } catch (error) {
      failed.push({ name: r.name, error });
    }
  return { ok, failed };
}

/** هل تُعتمد الشهادات الجديدة تلقائياً؟ (الإعدادات). الافتراضي: لا، يراجع المدرّب الأسماء ثم يعتمد. */
export const autoCerts = (platform) => platform?.autoCerts === true;

let lastRun = 0;
/** يُستدعى من المصحّح الخلفي في متصفح المدرّب: مرة كل ساعتين على الأكثر. */
export async function issueCertificatesSometimes() {
  // كل ساعتين (تقرأ ملفات كل المتعلمين): يُحفظ الوقت على الجهاز ليسري بين الجلسات
  try {
    lastRun = Math.max(lastRun, Number(localStorage.getItem("smart-ai:certs-at")) || 0);
  } catch {
    /* لا تخزين */
  }
  if (Date.now() - lastRun < 2 * 3600_000) return;
  lastRun = Date.now();
  try {
    localStorage.setItem("smart-ai:certs-at", String(lastRun));
  } catch {
    /* لا تخزين */
  }
  // المعتمدة سابقاً يُحدَّث اسمها ودرجتها؛ والجديدة لا تُعتمد وحدها إلا إن اختار المدرّب ذلك
  await loadCertificatePlan().then((p) => writeCertificates(autoCerts(p.platform) ? [...p.changed, ...p.fresh] : p.changed)).catch(() => {});
}
