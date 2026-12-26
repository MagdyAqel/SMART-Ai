import { XP } from "./engine.js";
// التصحيح الآلي وحفظ النتيجة: يُستخدم في صفحة التصحيح، وفي المصحّح الخلفي الذي يعمل في متصفح المدرّب
// ما دامت المنصة مفتوحة عنده (الخطة المجانية بلا خادم). النتيجة تُحفظ مباشرة ويراها المتعلم.
import { collection, collectionGroup, doc, getDoc, getDocs, increment, limit, onSnapshot, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "./firebase.js";
import { gradingPolicy, loadCourses, loadPlatformSettings, state, submissionState } from "./store.js";
import { effectiveSettings } from "./groups.js";
import { geminiKey, gradeWithGemini, youtubeUrl } from "./gemini-grade.js";
import { loadPdfBase64 } from "./pdf-store.js";
import { taskVideos, videoWatch, videoWeight, withWatch } from "./video-watch.js";
import { issueCertificatesSometimes } from "./cert-issue.js";

const TASK_XP = XP.task;
const EVERY = 15 * 60_000; // المصحّح الأساسي في Apps Script؛ وهذا احتياطي يفحص كل ربع ساعة
const GAP = 6000; // مهلة بين طلبين احتراماً لحدّ الاستخدام المجاني

// مستمع واحد لكل التسليمات ما دام المدرّب في المنصة: تُقرأ كلها مرة، ثم لا يُحسب إلا ما تغيّر.
// (كانت كل صفحة إدارة وكل جولة تصحيح تقرأ التسليمات كلها، فتُستنفد حصة القراءات اليومية.)
let live = null;
function liveSubmissions() {
  if (live) return live.ready;
  const me = (live = { snap: null, stop: null, ready: null });
  me.ready = new Promise((resolve, reject) => {
    const fail = (e) => {
      if (live === me) stopSubmissions();
      reject(e);
    };
    me.stop = onSnapshot(collectionGroup(db, "submissions"), { includeMetadataChanges: true }, (s) => {
      if (me.snap === null && s.metadata.fromCache) return; // ننتظر نسخة الخادم
      me.snap = s;
      resolve(me);
    }, fail);
    setTimeout(() => me.snap === null && fail(new Error("timeout")), 15000);
  });
  return me.ready;
}
export function stopSubmissions() {
  live?.stop?.();
  live = null;
}

export async function loadSubmissions() {
  const snap = await liveSubmissions().then((l) => l.snap, () => getDocs(collectionGroup(db, "submissions")));
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id, ref: d.ref, uid: d.ref.parent.parent.id }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

/** المنتظر عند كل المتدربين مع بقية تسليمات المهام نفسها فقط (لا كل التسليمات). */
async function loadWaitingSubmissions() {
  if (live?.snap) return loadSubmissions(); // لوحة التحكم مفتوحة: كلها محمّلة أصلاً
  const map = new Map();
  const add = (snap) => snap.docs.forEach((d) => map.set(d.ref.path, { ...d.data(), id: d.id, ref: d.ref, uid: d.ref.parent.parent.id }));
  add(await getDocs(query(collectionGroup(db, "submissions"), where("status", "==", "submitted"))));
  const tasks = new Map([...map.values()].map((s) => [s.uid + "|" + s.taskKey, s]));
  for (const s of tasks.values()) add(await getDocs(query(collection(db, "users", s.uid, "submissions"), where("taskKey", "==", s.taskKey))));
  return [...map.values()].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export function taskOf(courses, s) {
  const c = courses.find((x) => x.id === s.courseId);
  const l = c?.lessons.find((x) => x.id === s.lessonId);
  return { c, l, t: l?.tasks?.find((x) => x.id === s.taskId) };
}

/**
 * بصمة محتوى التسليم (النص ونتيجة الأداة والرابط والملف). الصيغة نفسها في Code.gs،
 * فالتسليم المتطابق للمهمة نفسها يأخذ الدرجة السابقة نفسها بدل تصحيح جديد قد يختلف.
 */
export async function contentHash(s, fileData) {
  const text = [s.answer || "", s.output || "", s.link || "", fileData || ""].join("\u0001");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** تسليم سابق مصحَّح للمتعلم نفسه في المهمة نفسها بالمحتوى نفسه (إن وُجد). */
async function sameGraded(s, hash) {
  const snap = await getDocs(query(collection(db, "users", s.uid, "submissions"), where("taskKey", "==", s.taskKey)));
  return snap.docs.map((d) => d.data()).find((x) => x.status === "graded" && x.contentHash === hash && !x.gradeFailed && Array.isArray(x.scores)) || null;
}

/** يصحّح التسليم آلياً ويحفظ الدرجة في التسليم وفي ملف المتعلم. يعيد { pct, passed }. */
export async function gradeAndSave(s, task) {
  if (!task) throw new Error("لم نجد المهمة الخاصة بهذا التسليم (ربما حُذفت).");
  const file = s.file && !s.file.removed ? await loadPdfBase64(s.ref) : null;
  // إعدادات المتدرب الفعلية: العام + ما غيّرته مجموعته (التشديد، ووزن المشاهدة…)
  const userRef = doc(db, "users", s.uid);
  const userData = (await getDoc(userRef)).data() || {};
  const settings = effectiveSettings(await loadPlatformSettings(true), userData);
  const level = settings.strictness || "hard";
  const hash = await contentHash(s, file);
  const prev = await sameGraded(s, hash).catch(() => null);
  const { scores, reasons, feedback, flagged = null, flagNote = "" } = prev
    ? { scores: prev.scores, reasons: prev.reasons || [], feedback: `${prev.feedback || ""}\n(هذا التسليم مطابق لتسليم سابق لك في المهمة نفسها، فأخذ درجته نفسها.)`.trim(), flagged: prev.flagged || null, flagNote: prev.flagNote || "" }
    : await gradeWithGemini(task, s, file, s.file?.type, level);
  const max = task.rubric.reduce((a, r) => a + Number(r.points), 0) || 100;
  const aiPct = Math.round((scores.reduce((a, b) => a + b, 0) / max) * 100);
  // معيار المشاهدة (إن جعله المدرّب جزءاً من الدرجة): نسبة ما شاهده المتعلم من فيديوهات المهارة والدرس
  const weight = videoWeight(settings);
  let watch = null;
  if (weight) {
    const course = (await loadCourses()).find((c) => c.id === s.courseId);
    const lesson = course?.lessons?.find((l) => l.id === s.lessonId);
    const w = videoWatch(taskVideos(course, lesson), userData);
    if (w.total) watch = { pct: w.pct, done: w.done, total: w.total };
  }
  const pct = withWatch(aiPct, watch, weight);
  const passed = pct >= (task.passScore || 70);
  const regrade = s.status === "graded";
  await updateDoc(s.ref, {
    status: "graded", scores, reasons, pct, passed, feedback,
    aiPct, watch, watchWeight: watch ? weight : 0,
    gradedAt: serverTimestamp(), gradedBy: "ai", gradeError: null, gradeFailed: false, gradeTries: 0, strictness: level, flagged, flagNote, reviewed: false,
    contentHash: hash, ...(prev ? { reusedGrade: true } : {}),
  });
  const old = userData.tasks?.[s.taskKey];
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

/** حين يتعذّر التصحيح نهائياً: تُرصد الدرجة صفراً مع السبب، فلا تبقى مهمة بلا تصحيح، ويستطيع المتعلم إعادة التسليم. */
export async function failAndSave(s, task, reason) {
  const n = task?.rubric?.length || 0;
  await updateDoc(s.ref, {
    status: "graded", scores: Array(n).fill(0), reasons: Array(n).fill(""), pct: 0, passed: false,
    feedback: `تعذّر تصحيح تسليمك آلياً: ${reason}\nأعد تسليم المهمة بعد معالجة السبب ليُصحَّح من جديد.`,
    gradedAt: serverTimestamp(), gradedBy: "ai", gradeFailed: true, gradeError: String(reason).slice(0, 300),
  });
  const userRef = doc(db, "users", s.uid);
  const old = (await getDoc(userRef)).data()?.tasks?.[s.taskKey];
  await updateDoc(userRef, {
    [`tasks.${s.taskKey}`]: { best: old?.best ?? 0, passed: Boolean(old?.passed), attempts: (old?.attempts ?? 0) + 1, lastAt: Date.now() },
  });
  window.dispatchEvent(new Event("grading-changed"));
}

const MAX_TRIES = 3; // بعد ثلاث محاولات فاشلة يُرصد التسليم صفراً مع السبب
const RETRY_AFTER = 15 * 60_000; // مهلة بين محاولات التسليم المتعثّر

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
    const [courses, all] = await Promise.all([loadCourses(), loadWaitingSubmissions()]);
    // الأقدم أولاً. لا تبقى مهمة بلا تصحيح: التسليم المتعثّر يُعاد تلقائياً (كل ربع ساعة)،
    // وبعد ثلاث محاولات فاشلة، أو إن كان سبب التعذّر نهائياً (رابط ليس YouTube أو مهمة محذوفة)، يُرصد صفراً مع السبب.
    const transient = (e) => /مشغول|تأخر|50\d|high demand|overloaded/i.test(String(e || ""));
    const due = (s) => !s.gradeError || retryErrors || transient(s.gradeError) || Date.now() - (s.gradeErrorAt || 0) > RETRY_AFTER;
    // تسليم قديم عالق صار له تسليم أحدث مصحَّح للمهمة نفسها: يُعلَّم «مستبدَلاً» بدل تصحيحه
    const sec = (x) => x.createdAt?.seconds || 0;
    const stale = all.filter((s) => s.status === "submitted" && all.some((o) => o !== s && o.uid === s.uid && o.taskKey === s.taskKey && o.status === "graded" && sec(o) > sec(s)));
    for (const s of stale) await updateDoc(s.ref, { status: "superseded", gradedAt: serverTimestamp() }).catch(() => {});
    pending = all.filter((s) => s.status === "submitted" && !stale.includes(s) && due(s)).reverse();
    // سياسة المدرّب: مهلة المراجعة (يُصحَّح آخر تعديل وحده بعد انتهائها) وعدد مرات التسليم
    // سياسة كل متدرب من مجموعته (موعد التصحيح وعدد المرات)
    const platform = await loadPlatformSettings(true);
    const userGroup = new Map();
    await Promise.all(
      [...new Set(all.filter((s) => s.status === "submitted").map((s) => s.uid))].map((uid) =>
        getDoc(doc(db, "users", uid)).then((d) => userGroup.set(uid, d.data() || {}), () => userGroup.set(uid, {})),
      ),
    );
    const policyOf = (uid) => gradingPolicy(effectiveSettings(platform, userGroup.get(uid)));
    const groups = new Map();
    for (const s of all) {
      const k = s.uid + "|" + s.taskKey;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    const skip = new Set();
    for (const list of groups.values()) {
      if (!list.some((x) => x.status === "submitted")) continue;
      const policy = policyOf(list[0].uid);
      const st = submissionState(list.filter((x) => !stale.includes(x)), policy);
      if (!st.pending.length) continue;
      if (policy.delayH) {
        // قبل انتهاء المهلة: لا تصحيح. بعدها: التعديلات الأقدم تُستبدل بالأخير
        if (!st.due) st.pending.forEach((x) => skip.add(x));
        else
          for (const x of st.pending.slice(0, -1)) {
            skip.add(x);
            await updateDoc(x.ref, { status: "superseded", gradedAt: serverTimestamp() }).catch(() => {});
          }
      }
      // استُنفدت المرات: يُغلق التسليم دون تصحيح
      if (policy.maxSub && st.used >= policy.maxSub)
        for (const x of st.pending) {
          if (skip.has(x)) continue;
          skip.add(x);
          await updateDoc(x.ref, { status: "closed", feedback: "لم يُصحَّح هذا التسليم: استُنفدت مرات التسليم المسموح بها لهذه المهمة.", gradedAt: serverTimestamp() }).catch(() => {});
        }
    }
    pending = pending.filter((s) => !skip.has(s));
    grader.total = pending.length;
    for (const s of pending) {
      onProgress(done, pending.length);
      grader.done = done;
      announce();
      const task = taskOf(courses, s).t;
      try {
        if (!task) {
          await failAndSave(s, task, "المهمة الخاصة بهذا التسليم لم تعد موجودة في الدرس.");
          done++;
          continue;
        }
        if (s.link && !youtubeUrl(s.link)) {
          await failAndSave(s, task, "الرابط المرسل ليس فيديو على YouTube؛ ارفع الملف مباشرة أو انشر الفيديو على YouTube بوضع «عام».");
          done++;
          continue;
        }
        await gradeAndSave(s, task);
        done++;
      } catch (err) {
        // حدّ الاستخدام أو الاتصال أو المفتاح: نتوقف ونعيد لاحقاً. غير ذلك يخص هذا التسليم: نسجّله ونكمل
        const msg = String(err?.message || err);
        // يوقف الجولة كلها: حدّ الاستخدام، أو الاتصال، أو المفتاح/النموذج، أو الصلاحيات
        if (/حدّ|الاتصال|المفتاح|مفتاح|النموذج|Firebase|permission|صلاحية/i.test(msg)) {
          error = err;
          break;
        }
        const tries = (s.gradeTries || 0) + 1;
        if (tries >= MAX_TRIES) {
          await failAndSave(s, task, msg).then(() => done++).catch(() => {});
        } else {
          await updateDoc(s.ref, { gradeError: msg.slice(0, 300), gradeTries: tries, gradeErrorAt: Date.now() }).catch(() => {});
        }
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

/**
 * فحص رخيص قبل التصحيح: هل يوجد تسليم واحد على الأقل بانتظار التصحيح؟ (قراءة واحدة بدل قراءة كل التسليمات
 * كل خمس دقائق، توفيراً لحصة القراءات اليومية). إن تعذّر الفحص (الفهرس قيد البناء) نصحّح كالمعتاد.
 */
async function hasWaiting() {
  try {
    const snap = await getDocs(query(collectionGroup(db, "submissions"), where("status", "==", "submitted"), limit(1)));
    return !snap.empty;
  } catch {
    return true;
  }
}

/** المصحّح الخلفي: يعمل عند دخول المدرّب وكل ربع ساعة ما دامت المنصة مفتوحة. */
let timer = null;
export function startAutoGrader() {
  stopAutoGrader();
  if (!state.isAdmin) return;
  const tick = () => {
    if (document.visibilityState === "hidden") return;
    // اعتماد شهادات من أتمّوا البرنامج (يكتبها حساب المدرّب وحده)
    issueCertificatesSometimes();
    if (geminiKey()) hasWaiting().then((yes) => yes && gradePending()).catch(() => {});
  };
  setTimeout(tick, 4000);
  timer = setInterval(tick, EVERY);
}
export function stopAutoGrader() {
  if (timer) clearInterval(timer);
  timer = null;
}
