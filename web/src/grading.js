// التصحيح الآلي وحفظ النتيجة: يُستخدم في صفحة التصحيح، وفي المصحّح الخلفي الذي يعمل في متصفح المدرّب
// ما دامت المنصة مفتوحة عنده (الخطة المجانية بلا خادم). النتيجة تُحفظ مباشرة ويراها المتعلم.
import { collectionGroup, doc, getDoc, getDocs, increment, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { loadCourses, loadSettings, state } from "./store.js";
import { geminiKey, gradeWithGemini, youtubeUrl } from "./gemini-grade.js";
import { loadPdfBase64 } from "./pdf-store.js";

const TASK_XP = 30;
const EVERY = 5 * 60_000; // فحص التسليمات الجديدة كل خمس دقائق
const GAP = 6000; // مهلة بين طلبين احتراماً لحدّ الاستخدام المجاني

export async function loadSubmissions() {
  const snap = await getDocs(collectionGroup(db, "submissions"));
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id, ref: d.ref, uid: d.ref.parent.parent.id }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export function taskOf(courses, s) {
  const c = courses.find((x) => x.id === s.courseId);
  const l = c?.lessons.find((x) => x.id === s.lessonId);
  return { c, l, t: l?.tasks?.find((x) => x.id === s.taskId) };
}

/** يصحّح التسليم آلياً ويحفظ الدرجة في التسليم وفي ملف المتعلم. يعيد { pct, passed }. */
export async function gradeAndSave(s, task) {
  if (!task) throw new Error("لم نجد المهمة الخاصة بهذا التسليم (ربما حُذفت).");
  const file = s.file && !s.file.removed ? await loadPdfBase64(s.ref) : null;
  const level = (await loadSettings(true)).strictness || "hard";
  const { scores, reasons, feedback } = await gradeWithGemini(task, s, file, s.file?.type, level);
  const max = task.rubric.reduce((a, r) => a + Number(r.points), 0) || 100;
  const pct = Math.round((scores.reduce((a, b) => a + b, 0) / max) * 100);
  const passed = pct >= (task.passScore || 70);
  const regrade = s.status === "graded";
  await updateDoc(s.ref, {
    status: "graded", scores, reasons, pct, passed, feedback,
    gradedAt: serverTimestamp(), gradedBy: "ai", gradeError: null, strictness: level,
  });
  const userRef = doc(db, "users", s.uid);
  const old = (await getDoc(userRef)).data()?.tasks?.[s.taskKey];
  const firstPass = passed && !old?.passed;
  await updateDoc(userRef, {
    [`tasks.${s.taskKey}`]: {
      best: Math.max(old?.best ?? 0, pct),
      passed: Boolean(old?.passed) || passed,
      attempts: (old?.attempts ?? 0) + (regrade ? 0 : 1),
      lastAt: Date.now(),
    },
    ...(firstPass ? { xp: increment(TASK_XP) } : {}),
  });
  window.dispatchEvent(new Event("grading-changed"));
  return { pct, passed };
}

/** حالة المصحّح (تعرضها صفحة التصحيح): هل يعمل الآن، وإلى أين وصل، وآخر خطأ أوقفه. */
export const grader = { running: false, startedAt: 0, done: 0, total: 0, lastError: null, lastRunAt: 0 };
const announce = () => window.dispatchEvent(new Event("grader-status"));

/** يصحّح كل التسليمات المنتظرة بالتتابع. يتوقف عند أول خطأ (غالباً حدّ الاستخدام) ويحفظه في grader.lastError. */
let running = false;
export async function gradePending(onProgress = () => {}, { retryErrors = false } = {}) {
  if (!geminiKey()) return { done: 0, total: 0, error: new Error("أضف مفتاح Gemini أولاً.") };
  // حماية من التعليق: تشغيل سابق تجاوز خمس دقائق يُعدّ متوقفاً
  if (running && Date.now() - grader.startedAt < 5 * 60_000) return { busy: true, done: grader.done, total: grader.total, error: null };
  running = true;
  Object.assign(grader, { running: true, startedAt: Date.now(), done: 0, total: 0, lastError: null });
  announce();
  let done = 0;
  let error = null;
  let pending = [];
  try {
    const [courses, all] = await Promise.all([loadCourses(), loadSubmissions()]);
    // الأقدم أولاً، والفيديوهات التي ليست على YouTube لا تُصحَّح آلياً
    // التسليم الذي فشل تصحيحه لسبب يخصه (gradeError) لا يُعاد آلياً، بل من زره في بطاقته
    // الأخطاء المؤقتة (ضغط Gemini 5xx) تُعاد تلقائياً؛ الأخطاء الخاصة بالتسليم تنتظر زرها
    const transient = (e) => /مشغول|تأخر|50\d|high demand|overloaded/i.test(String(e || ""));
    pending = all.filter((s) => s.status === "submitted" && (!s.gradeError || retryErrors || transient(s.gradeError)) && (!s.link || youtubeUrl(s.link))).reverse();
    grader.total = pending.length;
    for (const s of pending) {
      onProgress(done, pending.length);
      grader.done = done;
      announce();
      try {
        await gradeAndSave(s, taskOf(courses, s).t);
        done++;
      } catch (err) {
        // حدّ الاستخدام أو الاتصال أو المفتاح: نتوقف ونعيد لاحقاً. غير ذلك يخص هذا التسليم: نسجّله ونكمل
        const msg = String(err?.message || err);
        // يوقف الجولة كلها: حدّ الاستخدام، أو الاتصال، أو المفتاح/النموذج، أو الصلاحيات
        if (/حدّ|الاتصال|المفتاح|مفتاح|النموذج|Firebase|permission|صلاحية/i.test(msg)) {
          error = err;
          break;
        }
        await updateDoc(s.ref, { gradeError: msg.slice(0, 300) }).catch(() => {});
      }
      await new Promise((r) => setTimeout(r, GAP));
    }
  } catch (err) {
    error = err;
  } finally {
    running = false;
    Object.assign(grader, { running: false, done, lastError: error, lastRunAt: Date.now() });
    announce();
  }
  onProgress(done, pending.length);
  return { done, total: pending.length, error };
}

/** المصحّح الخلفي: يعمل عند دخول المدرّب وكل خمس دقائق ما دامت المنصة مفتوحة. */
let timer = null;
export function startAutoGrader() {
  stopAutoGrader();
  if (!state.isAdmin) return;
  const tick = () => geminiKey() && document.visibilityState !== "hidden" && gradePending().catch(() => {});
  setTimeout(tick, 4000);
  timer = setInterval(tick, EVERY);
}
export function stopAutoGrader() {
  if (timer) clearInterval(timer);
  timer = null;
}
