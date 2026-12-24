// بيانات المتدربين للمشرف: قراءة كل الملفات، وتلخيص تقدّم كل متدرب ونشاطه (للتقارير وملف Excel).
import { collection, getDocs } from "firebase/firestore";
import { certCode, certifiedBefore } from "./cert-code.js";
import { db } from "./firebase.js";
import { electiveStatus } from "./electives.js";
import { lessonKey, requiredLessons } from "./engine.js";
import { effectiveSettings } from "./groups.js";
import { programProgress } from "./store.js";

/** المتدربون (عدا المحذوفين؛ المحذوف يبقى أثره فقط ليمنع إعادة إنشاء ملفه). */
export async function loadAllUsers() {
  const [snap, certs] = await Promise.all([getDocs(collection(db, "users")), getDocs(collection(db, "certificates"))]);
  const old = new Set(certs.docs.filter((d) => certifiedBefore(d.data())).map((d) => d.id));
  return snap.docs.map((d) => ({ ...d.data(), uid: d.id, certifiedBefore: old.has(certCode(d.id)) })).filter((u) => !u.deleted);
}

const toDate = (t) => (t?.toDate ? t.toDate() : t ? new Date(t) : null);

/** ملخص متدرب واحد بالنسبة إلى المهارات المنشورة. */
export function summarize(u, courses, platform) {
  const settings = effectiveSettings(platform || {}, u); // الدروس الاختيارية تختلف من مجموعة إلى أخرى
  const live = courses.filter((c) => !c.comingSoon);
  const el = electiveStatus(live, u, settings); // ما اختاره من الدروس الاختيارية يُحسب مع المطلوب
  const totalLessons = live.reduce((s, c) => s + requiredLessons(c, settings).length, el.need);
  const completed = u.completed || {};
  const lessonsDone = live.reduce(
    (s, c) => s + requiredLessons(c, settings).filter((l) => completed[lessonKey(c.id, l.id)]).length,
    el.counted.filter((x) => completed[x.key]).length,
  );
  const tests = u.postTests || {};
  const passedSkills = live.filter((c) => tests[c.id]?.passed);
  const tasks = Object.values(u.tasks || {});
  const pp = programProgress(live, u, settings); // النقاط والمستوى كما يراهما المتعلم ولوحة الصدارة
  const stats = u.stats || {};
  return {
    uid: u.uid,
    name: u.name || "",
    email: u.email || "",
    points: pp.points,
    level: pp.level,
    lessonsDone,
    totalLessons,
    progress: totalLessons ? Math.round((lessonsDone / totalLessons) * 100) : 0,
    skillsPassed: passedSkills.length,
    totalSkills: live.length,
    passedIds: passedSkills.map((c) => c.id),
    tasksSubmitted: tasks.length,
    tasksPassed: tasks.filter((t) => t.passed).length,
    visits: stats.visits || 0,
    activeSeconds: stats.activeSeconds || 0,
    daily: stats.daily || {},
    lastSeen: toDate(stats.lastSeen) || toDate(u.updatedAt),
    createdAt: toDate(u.createdAt),
    mustChangePassword: Boolean(u.mustChangePassword),
    banned: Boolean(u.banned),
    role: u.role === "visitor" ? "visitor" : "trainee",
    group: u.group || "",
  };
}

/** مدة مقروءة بالعربية: «٣ س ٢٠ د» أو «١٢ د». */
export function duration(secs) {
  const m = Math.round((secs || 0) / 60);
  if (m < 60) return `${m.toLocaleString("ar-EG")} د`;
  return `${Math.floor(m / 60).toLocaleString("ar-EG")} س ${(m % 60).toLocaleString("ar-EG")} د`;
}

/** يحذف بيانات المتدرب كلها (التسليمات وملفاتها، والمحاولات، ولوحة الصدارة)، ويترك أثراً موقوفاً
 *  يمنع إعادة إنشاء ملفه. حساب الدخول نفسه يُحذف من Firebase Console (يحتاج خادماً لحذفه من هنا). */
export async function deleteTrainee(uid, { name, email }) {
  const { deleteDoc, doc, getDocs: gd, collection: col, setDoc, serverTimestamp, writeBatch } = await import("firebase/firestore");
  const userRef = doc(db, "users", uid);
  const subs = await gd(col(userRef, "submissions"));
  for (const sd of subs.docs) {
    const chunks = await gd(col(sd.ref, "chunks"));
    const b = writeBatch(db);
    chunks.docs.forEach((c) => b.delete(c.ref));
    b.delete(sd.ref);
    await b.commit();
  }
  const attempts = await gd(col(userRef, "attempts"));
  for (let i = 0; i < attempts.docs.length; i += 400) {
    const b = writeBatch(db);
    attempts.docs.slice(i, i + 400).forEach((a) => b.delete(a.ref));
    await b.commit();
  }
  await deleteDoc(doc(db, "leaderboard", uid)).catch(() => {});
  await setDoc(userRef, { name: name || "", email: email || "", xp: 0, banned: true, deleted: true, deletedAt: serverTimestamp() });
}
