// طبقة البيانات: قراءة وكتابة Firestore، مع حالة مشتركة بسيطة في الذاكرة.
import { joinCodeOf, joinExisting, joinPatch } from "./join.js";
import { signupWindow } from "./signup-window.js";
import { allSkillVideos, videoWatch, videosBeforeNextSkill } from "./video-watch.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  getCountFromServer,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { FREE_PLAN, db } from "./firebase.js";
import { emptyProgress, requiredLessons, xpFloor } from "./engine.js";
import { withSitePaths } from "./base.js";
import { effectiveSettings, groupSignup, groupsOf } from "./groups.js";

export const state = {
  user: null, // مستخدم Firebase Auth
  isAdmin: false,
  progress: null, // وثيقة users/{uid}
  courses: null, // ذاكرة مؤقتة لمجموعة courses
  quiz: null, // جلسة الاختبار الجارية
  tutorPrefill: null, // سؤال جاهز يُرسل عند فتح المدرب
  pendingName: null, // الاسم المكتوب عند إنشاء الحساب
  pendingJoin: null, // بيانات التسجيل برابط مجموعة وتعهّده (join.js)
  viewAs: null, // وضع «المشاهدة كمتعلم» للمدرّب: { uid, name, adminProgress } (قراءة فقط)
  settings: null, // إعدادات المنصة الفعلية للمعروض (العام + مجموعة المتدرب)
  platform: null, // الإعداد العام كما حفظه المشرف
};

/** صاحب البيانات المعروضة: المتعلم في وضع المشاهدة، وإلا المستخدم نفسه. */
export const viewUid = () => state.viewAs?.uid || state.user?.uid;

// آخر قيمة نقاط معروفة في الخادم: المتصفح يرسل الفرق فقط (increment)،
// فلا يمحو نقاطاً أضافها الخادم أو المصحّح الآلي (المهام والاختبار البعدي) بقيمة قديمة.
let baseXp = 0;

export async function loadProgress(user) {
  const ref = doc(db, "users", user.uid);
  const tag = (step) => (e) => {
    if (e && typeof e === "object") e.message = `[${step} ${user.uid.slice(0, 6)} ${user.providerData?.[0]?.providerId || ""}] ${e.message || ""}`;
    throw e;
  };
  const snap = await getDoc(ref).catch(tag("read"));
  const email = (user.email || "").toLowerCase();
  if (snap.exists()) {
    // حساب أوقفه المشرف أو حذفه
    if (snap.data().banned) throw { code: snap.data().deleted ? "app/deleted" : "app/banned" };
    state.progress = { ...emptyProgress(), ...snap.data() };
    baseXp = state.progress.xp || 0;
    // عاد صاحب حساب قائم برابط مجموعة (حساب Google مثلاً): ينضم إن لم يكن في مجموعة أخرى، وإلا أكمل من صفحة الرابط
    const j = state.pendingJoin;
    state.pendingJoin = null;
    if (j && (!state.progress.group || (state.progress.group === j.link.group && !state.progress.pledge))) {
      const ok = await joinExisting(user.uid, j).then(() => true, () => false);
      if (ok) {
        state.progress = { ...state.progress, group: j.link.group, pledge: { name: j.name } };
        state.joined = j.link.name;
      }
    }
    // البريد يُحفظ في الملف ليظهر في تقارير المشرف وملف Excel
    if (email && state.progress.email !== email) {
      state.progress.email = email;
      setDoc(ref, { email }, { merge: true }).catch(() => {});
    }
  } else {
    // دعوة المشرف لهذا البريد (تُكتب قبل إنشاء الحساب)، ثم حالة التسجيل الذاتي
    const invite = email ? await getDoc(doc(db, "invites", email)).then((d) => (d.exists() ? d.data() : null)).catch(() => null) : null;
    // التسجيل برابط مجموعة: تحكمه مدة المجموعة وحدها، لا التسجيل الذاتي العام
    if (state.pendingJoin) return createByJoin(ref, user, email);
    // دخل من صفحة رابط مجموعة بحساب لا ملف له في المنصة: يكمل بياناته وتعهّده أولاً
    if (joinCodeOf()) throw { code: "app/join-needed" };
    const auth = (await loadPublicSettings()).auth;
    // التسجيل الذاتي مغلق والحساب لم يدعه المشرف، فلا يُنشأ له ملف
    if (!signupWindow(auth).open && !invite) throw { code: "app/not-invited", email };
    state.progress = emptyProgress(invite?.name || state.pendingName || user.displayName || user.email?.split("@")[0] || "متدرب");
    state.pendingName = null; // الاسم المكتوب عند التسجيل يخص هذا الحساب وحده
    state.progress.email = email;
    if (invite) state.progress.createdByAdmin = true;
    // مجموعة المنضمين الجدد (إن حدّدها المشرف): ينضم إليها المسجّل تلقائياً، ويأخذ نوع حسابها إن كانت للزوار
    const platform = await loadPlatformSettings().catch(() => null);
    const def = platform?.defaultGroup && groupsOf(platform)[platform.defaultGroup] ? platform.defaultGroup : null;
    // انتهى التسجيل في مجموعة المنضمين الجدد: لا يُنشأ ملف إلا لمن أضافه المشرف
    if (def && !invite && !groupSignup(groupsOf(platform)[def]).ok) throw { code: "app/group-signup-closed", email };
    if (def) {
      state.progress.group = def;
      if (groupsOf(platform)[def].role === "visitor" && !invite) state.progress.role = "visitor";
    }
    // نوع الحساب الذي اختاره المشرف عند الإضافة (زائر أو متدرب)
    if (invite?.role === "visitor") state.progress.role = "visitor";
    await setDoc(ref, { ...state.progress, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }).catch((e) => {
      // القواعد رفضت الإنشاء: التسجيل مغلق والبريد غير مدعو (ولو تعذّرت قراءة الإعدادات هنا)
      if (e?.code === "permission-denied") throw { code: "app/not-invited", email };
      tag("create")(e);
    });
    baseXp = state.progress.xp;
  }
  // إصلاح نقاط ضاعت سابقاً: لا تقل النقاط عن الحد الأدنى لما أنجزه المتعلم فعلاً
  applyGroupSettings(); // إعدادات مجموعة المتدرب فوق الإعداد العام
  const floor = xpFloor(state.progress);
  if (state.progress.xp < floor) saveProgress({ ...state.progress, xp: floor });
  return state.progress;
}

/** ينشئ ملف من سجّل برابط مجموعته، ومعه بياناته وتعهّده. */
async function createByJoin(ref, user, email) {
  const j = state.pendingJoin;
  state.pendingJoin = null;
  const p = { ...emptyProgress(j.name), email };
  if (j.link.role === "visitor") p.role = "visitor";
  const patch = joinPatch(j);
  await setDoc(ref, { ...p, ...patch, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }).catch((e) => {
    throw e?.code === "permission-denied" ? { code: "app/join-closed" } : e;
  });
  state.progress = { ...p, group: j.link.group, pledge: { name: j.name } };
  state.joined = j.link.name;
  baseXp = state.progress.xp;
  await loadPlatformSettings().catch(() => null);
  applyGroupSettings();
  return state.progress;
}

/** نقاط منحها الخادم (المهام والاختبار البعدي المصحّح في الخادم): تُعرض محلياً ولا تُرسل مرة ثانية. */
export function serverAwardedXp(n) {
  if (!n || !state.progress) return;
  state.progress = { ...state.progress, xp: (state.progress.xp || 0) + n };
  baseXp += n;
}

/** مزامنة حيّة لما يكتبه الخادم في ملف المتعلم (النقاط ونتائج المهام والاختبارات). */
let unsyncProgress = null;
export function startProgressSync(uid) {
  stopProgressSync();
  unsyncProgress = onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites || !state.progress || state.user?.uid !== uid || state.viewAs) return;
      const d = snap.data();
      const roleChanged = (d.role || null) !== (state.progress.role || null);
      // نقل المشرف المتدرب إلى مجموعة أخرى: تسري إعداداتها فوراً
      const groupChanged = (d.group || null) !== (state.progress.group || null);
      const changed = roleChanged || groupChanged || d.xp !== state.progress.xp || JSON.stringify(d.tasks || {}) !== JSON.stringify(state.progress.tasks || {});
      baseXp = d.xp || 0;
      state.progress = { ...state.progress, xp: d.xp || 0, tasks: d.tasks || {}, postTests: d.postTests || state.progress.postTests || {}, role: d.role || null, group: d.group || null };
      if (groupChanged) applyGroupSettings();
      if (changed) {
        window.dispatchEvent(new Event("progress-changed"));
        syncLeaderboard();
      }
      // الخادم قد يمنح نقاطاً بقيم قديمة (المصحّح في Apps Script): نكمّلها إلى الحد المستحق
      const floor = xpFloor(state.progress);
      if (state.progress.xp < floor) saveProgress({ ...state.progress, xp: floor });
    },
    () => {},
  );
}
export function stopProgressSync() {
  if (unsyncProgress) unsyncProgress();
  unsyncProgress = null;
}

/** إعدادات عامة يقرؤها حتى غير المسجّل (طرق الدخول المتاحة في صفحة الدخول). */
export const AUTH_DEFAULTS = { email: true, google: true, signup: true };
export async function loadPublicSettings() {
  try {
    const snap = await getDoc(doc(db, "settings", "public"));
    const d = snap.exists() ? snap.data() : {};
    return { ...d, auth: { ...AUTH_DEFAULTS, ...(d.auth || {}) } };
  } catch {
    return { auth: { ...AUTH_DEFAULTS } };
  }
}

let saveChain = Promise.resolve();
/** يحفظ التقدّم وسطر لوحة الصدارة. الحفظ متسلسل حتى لا تتداخل الكتابات. */
export function saveProgress(progress) {
  state.progress = progress;
  // وضع المشاهدة قراءة فقط: لا يُكتب شيء في حساب المتعلم ولا في حساب المدرّب
  if (state.viewAs) return Promise.resolve();
  window.dispatchEvent(new Event("progress-changed"));
  const uid = state.user.uid;
  // tasks وpostTests يكتبها الخادم فقط، فلا نرسلها من المتصفح.
  // stats يكتبها قياس النشاط بزيادات، وmustChangePassword تُغيَّر عند تغيير كلمة المرور فقط
  // videos يكتبها قياس مشاهدة الفيديو بزيادات (video-stats.js)، فلا نكتب فوقها نسخة قديمة
  // role (زائر أو متدرب) وgroup (المجموعة) يكتبهما المشرف وحده، وبيانات الانضمام والتعهّد تُكتب مرة عند التسجيل
  const { createdAt, updatedAt, tasks, postTests, stats, videos, mustChangePassword, role, group, joinCode, joinInfo, pledge, ...rest } = progress;
  // في الخطة المجانية يحفظ المتصفح نتيجة الاختبار البعدي (لا خادم يصحّحها)
  // إلا إذا صار الخادم يصحّحه (secureTests): عندها يكتب الخادم النتيجة وحده
  const data = FREE_PLAN && postTests && !state.settings?.secureTests ? { ...rest, postTests } : rest;
  // النقاط: نرسل الزيادة فقط، فتُجمع في الخادم مع ما أضافه المصحّح الآلي بدل أن تمحوه
  const delta = (progress.xp || 0) - baseXp;
  baseXp = progress.xp || 0;
  if (delta) data.xp = increment(delta);
  else delete data.xp;
  saveChain = saveChain
    .then(() =>
      Promise.all([
        setDoc(doc(db, "users", uid), { ...data, updatedAt: serverTimestamp() }, { merge: true }),
        syncLeaderboard(progress),
      ]),
    )
    .catch((err) => console.error("تعذّر حفظ التقدّم", err));
  return saveChain;
}

export function logAttempt(attempt) {
  if (state.viewAs) return Promise.resolve();
  return addDoc(collection(db, "users", state.user.uid, "attempts"), {
    ...attempt,
    at: serverTimestamp(),
  }).catch((err) => console.error("تعذّر حفظ المحاولة", err));
}

const coursesQuery = () => query(collection(db, "courses"), orderBy("order"));
const toCourses = (snap) => withSitePaths(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
let refreshing = null;
/** يحدّث المهارات من الخادم في الخلفية، ويُعلم الواجهة إن تغيّرت. */
function refreshCourses() {
  refreshing ||= getDocsFromServer(coursesQuery())
    .then((snap) => {
      const fresh = toCourses(snap);
      const changed = JSON.stringify(fresh) !== JSON.stringify(state.courses);
      state.courses = fresh;
      if (changed) window.dispatchEvent(new Event("courses-changed"));
    })
    .catch(() => {}) // دون اتصال: تبقى النسخة المحفوظة
    .finally(() => (refreshing = null));
  return refreshing;
}

export async function loadCourses(force = false) {
  if (state.courses && !force) return state.courses;
  if (!force) {
    // النسخة المحفوظة على الجهاز أولاً (فورية)، ثم التحديث من الخادم في الخلفية
    const cached = await getDocsFromCache(coursesQuery()).catch(() => null);
    if (cached && !cached.empty) {
      state.courses = toCourses(cached);
      refreshCourses();
      return state.courses;
    }
  }
  state.courses = toCourses(await getDocs(coursesQuery()));
  return state.courses;
}

export async function findLesson(courseId, lessonId) {
  const courses = await loadCourses();
  const course = courses.find((c) => c.id === courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  return { course, lesson };
}

export async function skillLabels() {
  const courses = await loadCourses();
  const labels = { generated: "اختبارات مخصّصة" };
  for (const c of courses) for (const l of c.lessons) labels[l.skill] = l.title;
  return labels;
}

export async function loadMyQuizzes() {
  const snap = await getDocs(
    query(collection(db, "users", viewUid(), "quizzes"), orderBy("createdAt", "desc"), limit(20)),
  );
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

// لوحة الصدارة: ١٠ صفوف فقط (صفوف النظام القديم يحذفها النشر)، وتُحفظ ١٠ دقائق في الجلسة لتوفير القراءات
const LB_KEY = "smart-ai:leaderboard";
export async function loadLeaderboard() {
  try {
    const c = JSON.parse(sessionStorage.getItem(LB_KEY) || "null");
    if (c && Date.now() - c.at < 10 * 60 * 1000) return c.rows;
  } catch {
    /* لا تخزين */
  }
  const snap = await getDocs(query(collection(db, "leaderboard"), orderBy("xp", "desc"), limit(12)));
  const rows = snap.docs
    .map((d) => ({ ...d.data(), uid: d.id }))
    .filter((r) => (r.updatedAt?.toMillis?.() || 0) >= LEVELS_SINCE && r.level <= LEVELS)
    .slice(0, 10)
    .map(({ updatedAt, ...r }) => r);
  try {
    sessionStorage.setItem(LB_KEY, JSON.stringify({ at: Date.now(), rows }));
  } catch {
    /* لا تخزين */
  }
  return rows;
}

/**
 * مفاتيح المهام التي ينتظر آخرُ تسليم فيها التصحيح. تسليم قديم عالق لا يُبقي المهمة «بانتظار التصحيح»
 * إذا صُحّح تسليم أحدث منه (كان هذا يُظهر مهمة مصحّحة كأنها معلّقة).
 */
export function waitingKeys(subs) {
  const latest = new Map();
  for (const s of subs) {
    const t = s.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER; // تسليم لم يُختم وقته بعد = الأحدث
    const cur = latest.get(s.taskKey);
    if (!cur || t > (cur.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER)) latest.set(s.taskKey, s);
  }
  return new Set([...latest.values()].filter((s) => s.status === "submitted").map((s) => s.taskKey));
}

export async function loadSubmissions(max = 50) {
  const snap = await getDocs(
    query(collection(db, "users", viewUid(), "submissions"), orderBy("createdAt", "desc"), limit(max)),
  );
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

export async function loadSubmission(id) {
  const snap = await getDoc(doc(db, "users", viewUid(), "submissions", id));
  return snap.exists() ? { ...snap.data(), id: snap.id } : null;
}

export const taskKey = (courseId, lessonId, taskId) => `${courseId}__${lessonId}__${taskId}`;

/** المهام التي حذفها المشرف (settings/platform.hiddenTasks): لا تظهر للمتعلمين، ويمكن استرجاعها. */
export const taskHidden = (settings, key) => (settings?.hiddenTasks || []).includes(key);
// «الحد الأدنى» (settings/platform.taskMode = "essential"): مهمة واحدة أساسية لكل مهارة، أهم ما تقيسه المهارة،
// لتقليل التصحيح الآلي. «التفصيلي» (الافتراضي): كل المهام كما هي.
export const ESSENTIAL_TASKS = new Set([
  "skill-01__five-pillars__a1", "skill-02__choose-use-case__a1", "skill-03__image-prompts__a1", "skill-04__notebooklm__a1",
  "skill-12__notebook-sources__a1", "skill-05__ms-advanced__a1", "skill-06__verification-integrity__a1", "skill-07__analyze__a1",
  "skill-08__lesson-plan__a1", "skill-09__adapting__a1", "skill-10__rubrics__a1", "skill-13__gemini-gems__a1",
  "skill-11__privacy__a1", "skill-14__responsible-use__a1", "skill-15__projects-gpts__a1", "skill-16__idea-bank__a1",
]);
// «متوسطة» (taskMode = "medium"): المهمة الأساسية ومعها مهمة ثانية مهمة من كل مهارة (٣٢ مهمة).
export const MEDIUM_TASKS = new Set([
  ...ESSENTIAL_TASKS,
  "skill-01__improve-prompts__a1", "skill-02__opportunities-risks__a1", "skill-03__video__a1", "skill-04__gemini__a1",
  "skill-12__mindmap-reports__a1", "skill-05__copilot__a1", "skill-06__research-question__a1", "skill-07__decisions__a1",
  "skill-08__backward-design__a1", "skill-09__active-learning__a1", "skill-10__feedback__a1", "skill-13__what-agent__a1",
  "skill-11__integrity-bias__a1", "skill-14__how-it-errs__a1", "skill-15__khanmigo__a1", "skill-16__natural-voice__a1",
]);
export const essentialMode = (settings) => settings?.taskMode === "essential";
const taskSet = (settings) => (settings?.taskMode === "essential" ? ESSENTIAL_TASKS : settings?.taskMode === "medium" ? MEDIUM_TASKS : null);
export const lessonTasks = (settings, courseId, lesson) =>
  (lesson?.tasks || []).filter((t) => {
    const k = taskKey(courseId, lesson.id, t.id);
    if (taskHidden(settings, k)) return false;
    // مهارة جديدة لم تُحدَّد لها مهمة أساسية: تبقى مهامها كلها
    const set = taskSet(settings);
    if (set && [...set].some((e) => e.startsWith(courseId + "__"))) return set.has(k);
    return true;
  });

// ---------- المستوى الموحّد: نسبة إنجاز البرنامج (ديسمبر 2026) ----------
// نقاط الإنجاز فقط: درس مكتمل ١٠ · مهمة ناجحة ٢٠ · اختبار بعدي ناجح ٥٠. أسئلة التدريب لا تمنح نقاطاً
// (تكرارها كان يرفع المستوى بلا إنجاز). المستوى من ١ إلى ١٠: كل ١٠٪ من البرنامج مستوى، و١٠٠٪ = أتممت البرنامج.
export const POINTS = { lesson: 10, task: 20, postTest: 50 };
export const LEVELS = 10;
/** تاريخ بدء النظام الجديد: صفوف لوحة الصدارة الأقدم منه بنقاط النظام القديم فلا تُعرض حتى تتحدّث. */
export const LEVELS_SINCE = Date.parse("2026-12-06T10:30:00Z");

export function programProgress(courses, p, settings) {
  const live = (courses || []).filter((c) => !c.comingSoon);
  const part = () => ({ done: 0, total: 0 });
  const lessons = part(), tasks = part(), tests = part();
  for (const c of live) {
    for (const l of requiredLessons(c, settings)) {
      lessons.total++;
      if (p?.completed?.[`${c.id}__${l.id}`]) lessons.done++;
      for (const t of lessonTasks(settings, c.id, l)) {
        tasks.total++;
        if (p?.tasks?.[taskKey(c.id, l.id, t.id)]?.passed) tasks.done++;
      }
    }
    if (c.postTest?.questions?.length) {
      tests.total++;
      if (p?.postTests?.[c.id]?.passed) tests.done++;
    }
  }
  const points = lessons.done * POINTS.lesson + tasks.done * POINTS.task + tests.done * POINTS.postTest;
  const max = lessons.total * POINTS.lesson + tasks.total * POINTS.task + tests.total * POINTS.postTest;
  const pct = max ? Math.min(100, Math.floor((points / max) * 100)) : 0;
  const level = pct >= 100 ? LEVELS : Math.min(LEVELS, Math.floor(pct / 10) + 1);
  const nextPct = level >= LEVELS ? 100 : level * 10;
  const toNext = Math.max(0, Math.ceil((nextPct / 100) * max) - points);
  return { points, max, pct, level, nextPct, toNext, done: pct >= 100, lessons, tasks, tests };
}

/** ترتيب المتعلم في لوحة الصدارة حين لا يكون ضمن العشرة الأوائل (قراءة واحدة لكل ١٠٠٠ صف). */
export async function myLeaderboardRank(xp) {
  const snap = await getCountFromServer(query(collection(db, "leaderboard"), where("xp", ">", xp)));
  return snap.data().count + 1;
}

/** سطر المتعلم في لوحة الصدارة بنقاط الإنجاز ومستواه (يُستدعى بعد تحميل المهارات والإعدادات). */
export function syncLeaderboard(progress = state.progress) {
  if (!progress || state.viewAs || !state.user || !state.courses || !state.settings) return Promise.resolve();
  const pp = programProgress(state.courses, progress, state.settings);
  return setDoc(doc(db, "leaderboard", state.user.uid), {
    name: String(progress.name || "متدرب").slice(0, 60), xp: pp.points, level: pp.level, updatedAt: serverTimestamp(),
  }).catch(() => {});
}

// ---------- المهارات والانتقال بينها ----------

// تُعاد قراءة الإعدادات كل بضع دقائق، فيصل تغيير المشرف (مثل شرط المهام) إلى المتعلم دون إعادة فتح المنصة
const SETTINGS_TTL = 3 * 60 * 1000;
let settingsAt = 0;
export async function loadSettings(force = false) {
  if (state.settings && state.platform && !force && Date.now() - settingsAt < SETTINGS_TTL) return state.settings;
  await loadPlatformSettings(true);
  return state.settings;
}
/** الإعداد العام كما حفظه المشرف (دون إعدادات مجموعة المتدرب): للوحة التحكم وللمصحّح. */
export async function loadPlatformSettings(force = false) {
  if (state.platform && !force && Date.now() - settingsAt < SETTINGS_TTL) return state.platform;
  const snap = await getDoc(doc(db, "settings", "platform"));
  state.platform = { passScore: 70, sequential: true, ...(snap.exists() ? snap.data() : {}) };
  settingsAt = Date.now();
  applyGroupSettings();
  return state.platform;
}
/** إعدادات المعروض الآن: للمشرف الإعداد العام، وللمتدرب (أو المشاهدة كمتدرب) إعدادات مجموعته فوق العام. */
export function applyGroupSettings() {
  if (!state.platform) return;
  state.settings = state.isAdmin && !state.viewAs ? state.platform : effectiveSettings(state.platform, state.progress);
}

/** ما يراه المتعلم من نتيجة تصحيح مهامه (يضبطه المشرف). الافتراضي: كل شيء ظاهر. */
export const RESULT_DEFAULTS = { total: true, pass: true, criteria: true, reasons: true, feedback: true };
/**
 * سياسة التسليم والتصحيح (يحدّدها المدرّب في لوحة التحكم):
 *   delayH: 0 تصحيح فوري، أو مهلة مراجعة بالساعات تُحسب من أول تسليم بانتظار التصحيح؛
 *           خلالها يعدّل المتعلم (يسلّم من جديد) ويُصحَّح آخر تسليم وحده مرة واحدة.
 *   maxSub: 0 غير محدود، أو عدد التسليمات المصحَّحة المسموح بها لكل مهمة.
 * القواعد نفسها في المصحّح الخلفي (grading.js) وفي خادم Apps Script (Code.gs).
 */
export function gradingPolicy(settings) {
  const delayH = Math.max(0, Math.min(168, Number(settings?.gradeDelayHours) || 0));
  const maxSub = Math.max(0, Math.min(20, Math.round(Number(settings?.maxSubmissions) || 0)));
  return { delayH, maxSub };
}
const secOf = (s) => s.createdAt?.seconds ?? (s.createdAt ? Date.parse(s.createdAt) / 1000 : Date.now() / 1000);
/** حال مهمة واحدة من تسليماتها: المنتظر، وموعد تصحيحه، وما استُخدم وما بقي من المرات. */
export function submissionState(subs, policy, now = Date.now()) {
  const pending = subs.filter((s) => s.status === "submitted").sort((a, b) => secOf(a) - secOf(b));
  const used = subs.filter((s) => s.status === "graded" && !s.gradeFailed).length;
  const gradeAt = pending.length ? secOf(pending[0]) * 1000 + policy.delayH * 3600_000 : null;
  const left = policy.maxSub ? Math.max(0, policy.maxSub - used) : Infinity;
  return {
    pending,
    latest: pending[pending.length - 1] || null,
    gradeAt,
    due: gradeAt !== null && now >= gradeAt,
    used,
    left,
    // التعديل خلال المهلة مسموح دائماً؛ وتسليم جديد يحتاج مرة متبقية
    // (في الفوري يُحسب كل تسليم منتظر مرةً ستُصحَّح)
    canSubmit: (policy.delayH > 0 && pending.length > 0) || left - (policy.delayH > 0 ? 0 : pending.length) > 0,
  };
}

export const resultView = (settings) => ({ ...RESULT_DEFAULTS, ...(settings?.results || {}) });

export const skillPassScore = (skill, settings) => skill?.postTest?.passScore ?? settings?.passScore ?? 70;

/**
 * حالة كل مهارة للمتدرب الحالي: passed (اجتازها) · open (متاحة) · locked (مقفلة) · soon (قريباً).
 * القاعدة نفسها يطبّقها الخادم عند تصحيح الاختبار البعدي.
 */
export function skillStatuses(skills, progress, settings, isAdmin = false) {
  const tests = progress?.postTests || {};
  const ordered = [...skills].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const out = new Map();
  let prevDone = true;
  let prevSkill = null;
  let prevNeed = null;
  for (const s of ordered) {
    if (s.comingSoon) {
      out.set(s.id, { status: "soon" });
      continue;
    }
    const passed = Boolean(tests[s.id]?.passed);
    // الزائر: كل المهارات مفتوحة له (يشاهد ولا يسلّم)
    const open = isAdmin || progress?.role === "visitor" || settings?.sequential === false || prevDone;
    out.set(s.id, {
      status: passed ? "passed" : open ? "open" : "locked",
      result: tests[s.id] || null,
      requires: open ? null : prevSkill,
      need: open ? null : prevNeed,
    });
    // فتح المهارة التالية: اجتياز الاختبار البعدي، ومعه (حسب إعداد المشرف) إنجاز مهام هذه المهارة
    const missing = missingTasks(s, progress, settings);
    const unwatched = missingVideos(s, progress, settings);
    // ما يقفل التالية: لا يُحسب فيه درس أُضيف بعد اجتياز المتعلم هذه المهارة
    const gateTasks = missingTasks(s, progress, settings, true);
    const gateVideos = missingVideos(s, progress, settings, true);
    // ما بقي في مهارة اجتيز اختبارها (مهام أو فيديوهات) فيُظهره المتعلم بدل «مكتملة»
    out.get(s.id).pending = passed && (missing || unwatched) ? { tasks: missing, videos: unwatched, mode: requireTasksMode(settings), blocks: Boolean(gateTasks || gateVideos) } : null;
    prevDone = passed && gateTasks === 0 && gateVideos === 0;
    prevNeed = { test: !passed, tasks: gateTasks, mode: requireTasksMode(settings), videos: gateVideos };
    prevSkill = s;
  }
  return out;
}

/** شرط المهام لفتح المهارة التالية: off (لا شرط) · graded (تسليم كل المهام وتصحيحها) · passed (اجتيازها كلها). */
export const requireTasksMode = (settings) => settings?.requireTasks || "graded";

/** عدد مهام المهارة التي لم يحقق فيها المتعلم شرط الانتقال بعد. */
/**
 * دروس أُضيفت إلى المهارة بعد أن اجتاز المتعلم اختبارها: تبقى مطلوبة لإكمال البرنامج،
 * لكنها لا تقفل المهارة التالية عليه (قرار صاحب المشروع، ديسمبر 2026).
 * وقت الاجتياز: passedAt، وللنتائج الأقدم lastAt.
 */
export function lessonsForGate(skill, progress, settings) {
  const t = progress?.postTests?.[skill.id];
  const passAt = t?.passed ? t.passedAt ?? t.lastAt ?? null : null;
  const lessons = requiredLessons(skill, settings);
  if (!passAt) return lessons;
  return lessons.filter((l) => !l.added || Date.parse(l.added) <= passAt);
}

export function missingTasks(skill, progress, settings, forGate = false) {
  const mode = requireTasksMode(settings);
  if (mode === "off") return 0;
  const res = progress?.tasks || {};
  return (forGate ? lessonsForGate(skill, progress, settings) : requiredLessons(skill, settings))
    .flatMap((l) => lessonTasks(settings, skill.id, l).map((t) => res[taskKey(skill.id, l.id, t.id)]))
    .filter((r) => !r || (mode === "passed" && !r.passed)).length;
}

/** عدد فيديوهات المهارة التي لم تكتمل مشاهدتها، إن اشترط المدرّب مشاهدتها لفتح المهارة التالية. */
export function missingVideos(skill, progress, settings, forGate = false) {
  if (!videosBeforeNextSkill(settings)) return 0;
  const sk = forGate ? { ...skill, lessons: lessonsForGate(skill, progress, settings) } : skill;
  return videoWatch(allSkillVideos(sk, settings), progress).missing.length;
}

/** سبب قفل المهارة بالعربية، لبطاقات المهارات وصفحتها و«مهامي». */
export function lockReason(st, settings) {
  const prev = st.requires;
  if (!prev) return "";
  const n = st.need || {};
  const num = (x) => Number(x).toLocaleString("ar-EG");
  const parts = [];
  if (n.test !== false) parts.push(`اجتياز الاختبار البعدي بنسبة ${num(skillPassScore(prev, settings))}% أو أكثر`);
  if (n.tasks) parts.push(`${n.mode === "passed" ? "اجتياز" : "تسليم"} ${n.tasks === 1 ? "المهمة الباقية" : `${num(n.tasks)} مهام باقية`}`);
  if (n.videos) parts.push(`إكمال مشاهدة ${n.videos === 1 ? "الفيديو الباقي" : `${num(n.videos)} فيديوهات باقية`}`);
  return `تُفتح هذه المهارة بعد ${parts.join("، و")} في مهارة «${prev.title}».`;
}

export async function loadSkillKeys(courseId) {
  const snap = await getDoc(doc(db, "courseKeys", courseId));
  return snap.exists() ? snap.data().postTest || {} : {};
}

/** يسجّل اطّلاع المتدرب على مرحلة من مراحل المهارة (التعريف، الفيديو…). */
export function markStep(courseId, step) {
  const steps = state.progress.steps || {};
  if (steps[courseId]?.[step]) return;
  saveProgress({ ...state.progress, steps: { ...steps, [courseId]: { ...(steps[courseId] || {}), [step]: Date.now() } } });
}

export function saveTheme(id) {
  if (!state.progress || state.progress.theme === id) return;
  saveProgress({ ...state.progress, theme: id });
}
