// اعتماد الشهادات: يكتبها حساب المدرّب وحده (قاعدة البيانات تمنع المتعلم من الكتابة)، فلا يمكن تزويرها.
// تُحسب من بيانات المتعلم نفسها (المهام والاختبارات)، وتُنشر في certificates/{رقم الشهادة} ليتحقق منها أي أحد.
import { collection, doc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { loadAllUsers } from "./admin-data.js";
import { loadCourses, loadSettings } from "./store.js";
import { certificateData, gradeLabel } from "./views/certificate.js";
import { effectiveSettings } from "./groups.js";
import { isComplete, ratingForCert } from "./rating.js";

/** رقم الشهادة الثابت لكل متعلم (يُطبع على الشهادة). */
export const certCode = (uid) => `SA-${String(uid || "").slice(0, 8).toUpperCase()}`;

/** رابط صفحة التحقق العامة. */
// على الموقع الذي فُتحت منه المنصة (الأصلي أو نسخة GitHub Pages ومسارها /SMART-Ai/)
export const verifyUrl = (code) => `${location.origin}${import.meta.env.BASE_URL}#/verify/${code}`;

/** يعتمد شهادات كل من أتمّ البرنامج، ويحدّث ما تغيّر (الاسم أو الدرجة). يعيد عدد ما كُتب. */
export async function issueCertificates() {
  const [users, skills, settings, existing] = await Promise.all([
    loadAllUsers(),
    loadCourses(),
    loadSettings(true),
    getDocs(collection(db, "certificates")).then((s) => new Map(s.docs.map((d) => [d.id, d.data()]))),
  ]);
  const ratings = await getDocs(collection(db, "ratings")).then((s) => new Map(s.docs.map((d) => [d.id, d.data()]))).catch(() => new Map());
  let written = 0;
  let certified = 0;
  for (const u of users) {
    if (u.banned) continue;
    const mine = effectiveSettings(settings, u); // إعدادات مجموعته
    const c = certificateData(skills, u, mine);
    if (!c.done) continue;
    if (ratingForCert(mine) && !isComplete(ratings.get(u.uid))) continue; // لم يقيّم المنصة بعد
    certified++;
    const code = certCode(u.uid);
    const record = {
      code,
      name: String(u.name || "").slice(0, 80),
      pct: c.pct,
      label: gradeLabel(c.pct),
      skills: c.rows.map((r) => ({ title: r.skill.title, pct: r.pct, label: gradeLabel(r.pct) })),
      completedAt: c.completedAt,
    };
    const old = existing.get(code);
    if (old && old.name === record.name && old.pct === record.pct && old.skills?.length === record.skills.length) continue;
    await setDoc(doc(db, "certificates", code), { ...record, issuedAt: old?.issuedAt || serverTimestamp(), updatedAt: serverTimestamp() });
    written++;
  }
  return { written, certified };
}

let lastRun = 0;
/** يُستدعى من المصحّح الخلفي في متصفح المدرّب: مرة كل ربع ساعة على الأكثر. */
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
  await issueCertificates().catch(() => {});
}
