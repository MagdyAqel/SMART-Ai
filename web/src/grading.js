// التصحيح الآلي وحفظ النتيجة: يُستخدم في صفحة التصحيح، وفي المصحّح الخلفي الذي يعمل في متصفح المدرّب
// ما دامت المنصة مفتوحة عنده (الخطة المجانية بلا خادم). النتيجة تُحفظ مباشرة ويراها المتعلم.
import { collectionGroup, doc, getDoc, getDocs, increment, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { loadCourses, state } from "./store.js";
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
  const { scores, reasons, feedback } = await gradeWithGemini(task, s, file, s.file?.type);
  const max = task.rubric.reduce((a, r) => a + Number(r.points), 0) || 100;
  const pct = Math.round((scores.reduce((a, b) => a + b, 0) / max) * 100);
  const passed = pct >= (task.passScore || 70);
  const regrade = s.status === "graded";
  await updateDoc(s.ref, {
    status: "graded", scores, reasons, pct, passed, feedback,
    gradedAt: serverTimestamp(), gradedBy: "ai",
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

/** يصحّح كل التسليمات المنتظرة بالتتابع. يتوقف عند أول خطأ (غالباً حدّ الاستخدام). */
let running = false;
export async function gradePending(onProgress = () => {}) {
  if (running || !geminiKey()) return { done: 0, total: 0, error: null };
  running = true;
  let done = 0;
  let error = null;
  let pending = [];
  try {
    const [courses, all] = await Promise.all([loadCourses(), loadSubmissions()]);
    // الأقدم أولاً، والفيديوهات التي ليست على YouTube لا تُصحَّح آلياً
    pending = all.filter((s) => s.status === "submitted" && (!s.link || youtubeUrl(s.link))).reverse();
    for (const s of pending) {
      onProgress(done, pending.length);
      try {
        await gradeAndSave(s, taskOf(courses, s).t);
        done++;
      } catch (err) {
        error = err;
        break;
      }
      await new Promise((r) => setTimeout(r, GAP));
    }
  } finally {
    running = false;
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
