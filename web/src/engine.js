// محرّك التعلّم التكيّفي: دوال نقية بلا اعتماد على Firebase أو المتصفح.
//
// - تقدير مستوى المتدرب في كل مهارة بنظام تقييم شبيه بـ Elo.
// - اختيار السؤال التالي بحيث تكون فرصة النجاح المتوقعة قرابة 70%.
// - مراجعة متباعدة (صناديق لايتنر) للأسئلة التي أخطأ فيها المتدرب.
// - نقاط خبرة ومستويات وسلسلة أيام نشاط.

export const BASE_RATING = 1000;
export const QUESTION_RATING = { 1: 900, 2: 1100, 3: 1300 };
export const TARGET_SUCCESS = 0.7;
export const REVIEW_INTERVALS_DAYS = [0, 1, 3, 7, 16, 35]; // حسب رقم الصندوق 1..5
export const MAX_BOX = 5;
export const LESSON_PASS_RATIO = 0.6;
// قيم النقاط (ديسمبر 2026: رُفعت لتناسب الجهد). تُعاد حسابات النقاط القديمة بها عبر xpFloor.
export const XP = { task: 100, postTest: 200, lesson: 50 };
export const LESSON_BONUS_XP = XP.lesson;
const DAY_MS = 24 * 60 * 60 * 1000;

export function emptyProgress(name = "") {
  return {
    name,
    xp: 0,
    streak: 0,
    lastActiveDay: null,
    skills: {},
    completed: {},
    review: {},
  };
}

export const lessonKey = (courseId, lessonId) => `${courseId}__${lessonId}`;

export function expectedScore(rating, difficulty) {
  const qr = QUESTION_RATING[difficulty] ?? QUESTION_RATING[2];
  return 1 / (1 + 10 ** ((qr - rating) / 400));
}

export function updateRating(rating, difficulty, correct, attempts = 0) {
  const k = attempts < 6 ? 48 : 24; // نتعلّم بسرعة في البداية ثم نستقر
  const next = rating + k * ((correct ? 1 : 0) - expectedScore(rating, difficulty));
  return Math.round(Math.min(1700, Math.max(600, next)));
}

/** نسبة الإتقان 0..100 مشتقة من التقييم. */
export function mastery(skill) {
  if (!skill || !skill.attempts) return 0;
  const pct = ((skill.rating - 800) / 600) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

export function skillRating(progress, skillId) {
  return progress.skills[skillId]?.rating ?? BASE_RATING;
}

/** يختار من الأسئلة غير المطروحة أقربها إلى فرصة نجاح 70%. */
export function pickNextQuestion(questions, rating, askedIds = new Set()) {
  let best = null;
  let bestGap = Infinity;
  for (const q of questions) {
    if (askedIds.has(q.id)) continue;
    const gap = Math.abs(expectedScore(rating, q.difficulty) - TARGET_SUCCESS);
    if (gap < bestGap - 1e-9 || (Math.abs(gap - bestGap) < 1e-9 && q.difficulty < best.difficulty)) {
      best = q;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * جدولة المراجعة: الخطأ يعيد السؤال للصندوق 1 (مراجعة اليوم)،
 * والصواب ينقله لصندوق أعلى بفاصل أطول، وبعد الصندوق الأخير يتخرّج السؤال (null).
 */
export function scheduleReview(entry, correct, now) {
  if (!correct) return { box: 1, due: now };
  if (!entry) return null; // سؤال جديد أُجيب صحيحاً: لا حاجة لمراجعته
  const box = entry.box + 1;
  if (box > MAX_BOX) return null;
  return { box, due: now + REVIEW_INTERVALS_DAYS[box] * DAY_MS };
}

export function dueReviews(review, now) {
  return Object.entries(review ?? {})
    .filter(([, e]) => e.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([key, e]) => ({ key, ...e }));
}

// أسئلة التدريب والمراجعة للتعلّم والإتقان، لا للنقاط (المستوى الموحّد من الإنجاز فقط، ديسمبر 2026)
export const xpForAnswer = () => 0;

/**
 * الحد الأدنى للنقاط الذي يستحقه المتعلم مما هو محفوظ في ملفه: إتمام الدروس، والإجابات
 * (بأقل قيمة لكل إجابة صحيحة)، والمهام والاختبارات البعدية الناجحة. يُستخدم لإصلاح نقاط ضاعت.
 */
export function xpFloor(p, TASK_XP = XP.task, POSTTEST_XP = XP.postTest) {
  const answers = Object.values(p.skills || {}).reduce((n, s) => n + 20 * (s.correct || 0) + ((s.attempts || 0) - (s.correct || 0)), 0);
  const lessons = LESSON_BONUS_XP * Object.keys(p.completed || {}).length;
  const tasks = TASK_XP * Object.values(p.tasks || {}).filter((r) => r?.passed).length;
  const tests = POSTTEST_XP * Object.values(p.postTests || {}).filter((r) => r?.passed).length;
  return answers + lessons + tasks + tests;
}

/** مصادر نقاط المتعلم (للعرض): المهام والاختبارات والدروس بقيمها الثابتة، والباقي من أسئلة التدريب والمراجعة. */
export function xpBreakdown(p) {
  const tasks = Object.values(p.tasks || {}).filter((r) => r?.passed).length;
  const tests = Object.values(p.postTests || {}).filter((r) => r?.passed).length;
  const lessons = Object.keys(p.completed || {}).length;
  const answered = Object.values(p.skills || {}).reduce((n, s) => n + (s.attempts || 0), 0);
  const correct = Object.values(p.skills || {}).reduce((n, s) => n + (s.correct || 0), 0);
  const rows = [
    { icon: "📝", label: "مهام ناجحة", count: tasks, each: XP.task, xp: tasks * XP.task },
    { icon: "🎯", label: "اختبارات بعدية ناجحة", count: tests, each: XP.postTest, xp: tests * XP.postTest },
    { icon: "📖", label: "دروس مكتملة", count: lessons, each: XP.lesson, xp: lessons * XP.lesson },
  ];
  const fixed = rows.reduce((n, r) => n + r.xp, 0);
  rows.push({ icon: "🔁", label: "أسئلة التدريب والمراجعة", count: answered, correct, each: null, xp: Math.max(0, (p.xp || 0) - fixed) });
  return rows;
}

/**
 * سلسلة الأيام من النشاط الفعلي المسجّل (stats.daily: ثواني النشاط لكل يوم بتوقيت UTC): أيام متتالية
 * فيها دقيقة نشاط على الأقل، تنتهي اليوم أو أمس. تشمل الدروس والفيديو والمهام والاختبارات، لا الأسئلة وحدها.
 */
export function activeStreak(p, now = Date.now()) {
  const daily = p?.stats?.daily || {};
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  let t = now;
  if (!((daily[day(t)] || 0) >= 60)) t -= DAY_MS; // لم ينشط اليوم بعد: تبقى سلسلة أمس قائمة
  let n = 0;
  while ((daily[day(t)] || 0) >= 60) {
    n++;
    t -= DAY_MS;
  }
  return Math.max(n, p?.lastActiveDay && [day(now), day(now - DAY_MS)].includes(p.lastActiveDay) ? p.streak || 0 : 0);
}

/** المستوى n يبدأ عند 50 × (n-1)² نقطة. */
export function levelProgress(xp) {
  const level = Math.floor(Math.sqrt(xp / 50)) + 1;
  const start = 50 * (level - 1) ** 2;
  const next = 50 * level ** 2;
  return { level, start, next, pct: Math.round(((xp - start) / (next - start)) * 100) };
}

export function dayKey(date) {
  const d = new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function nextStreak(streak, lastActiveDay, now) {
  const today = dayKey(now);
  if (lastActiveDay === today) return { streak: Math.max(1, streak), lastActiveDay: today };
  const yesterday = dayKey(now - DAY_MS);
  return { streak: lastActiveDay === yesterday ? streak + 1 : 1, lastActiveDay: today };
}

/**
 * يطبّق إجابة واحدة على التقدّم ويعيد نسخة جديدة.
 * reviewKey معرّف ثابت للسؤال، وsnapshot نسخة منه تُحفظ لاستخدامها في المراجعة.
 */
export function applyAnswer(progress, { skill, question, correct, now, reviewKey, snapshot }) {
  const prev = progress.skills[skill] ?? { rating: BASE_RATING, attempts: 0, correct: 0 };
  const rating = updateRating(prev.rating, question.difficulty, correct, prev.attempts);
  const xpGained = xpForAnswer(question.difficulty, correct);

  const review = { ...progress.review };
  const scheduled = scheduleReview(review[reviewKey], correct, now);
  if (scheduled) review[reviewKey] = { ...review[reviewKey], ...scheduled, skill, q: snapshot ?? question };
  else delete review[reviewKey];

  return {
    progress: {
      ...progress,
      ...nextStreak(progress.streak, progress.lastActiveDay, now),
      xp: progress.xp + xpGained,
      skills: {
        ...progress.skills,
        [skill]: { rating, attempts: prev.attempts + 1, correct: prev.correct + (correct ? 1 : 0) },
      },
      review,
    },
    xpGained,
    masteryBefore: mastery(prev.attempts ? prev : null),
    masteryAfter: mastery({ rating, attempts: prev.attempts + 1 }),
  };
}

/** يسجّل إتمام درس إذا تجاوزت النتيجة حد النجاح، مع مكافأة أول إتمام. */
export function completeLesson(progress, { courseId, lessonId, score, total, now }) {
  const key = lessonKey(courseId, lessonId);
  const passed = total > 0 && score / total >= LESSON_PASS_RATIO;
  if (!passed) return { progress, passed, bonus: 0 };
  const first = !progress.completed[key];
  const best = Math.max(progress.completed[key]?.best ?? 0, Math.round((score / total) * 100));
  return {
    passed,
    bonus: first ? LESSON_BONUS_XP : 0,
    progress: {
      ...progress,
      xp: progress.xp + (first ? LESSON_BONUS_XP : 0),
      completed: { ...progress.completed, [key]: { at: now, best } },
    },
  };
}

/**
 * الدرس الاختياري: متاح للجميع مع مهمته، ولا يدخل في الشهادة ولا المستوى ولا فتح المهارة التالية.
 * الترتيب: ما حدّده المدرّب (settings.optionalLessons[المهارة__الدرس]: true|false، والمجموعة تتقدّم على العام)،
 * ثم optional في ملف المهارة (اختياري دائماً)، ثم optionalFor (اختياري لمجموعة يحتوي اسمها إحدى هذه الكلمات).
 * القاعدة نفسها في Code.gs (isOptional_).
 */
export function isOptional(settings, courseId, lesson) {
  const set = settings?.optionalLessons?.[lessonKey(courseId, lesson?.id)];
  if (typeof set === "boolean") return set;
  if (lesson?.optional) return true;
  const name = settings?.groupName || "";
  return Boolean(name && (lesson?.optionalFor || []).some((w) => name.includes(w)));
}
export const requiredLessons = (course, settings) => (course?.lessons || []).filter((l) => !isOptional(settings, course.id, l));

export function courseCompletion(course, progress, settings) {
  const required = requiredLessons(course, settings);
  const total = required.length;
  const done = required.filter((l) => progress.completed[lessonKey(course.id, l.id)]).length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

/**
 * يوصي بالخطوة التالية:
 * 0) متابعة المهارة التي كان يدرسها آخر مرة (last من last-place.js)،
 * 1) وإلا درس متعثّر (مهارة جُرّبت وإتقانها أقل من 50%) لإعادته،
 * 2) وإلا الدرس التالي في دورة بدأها المتدرب،
 * 3) وإلا أول درس في أول دورة لم تكتمل.
 */
export function recommendNext(courses, progress, last = null, settings = null) {
  // 0) المهارة التي كان يدرسها آخر مرة: الدرس نفسه إن لم يكمله، وإلا التالي فيها
  const lastCourse = last && courses.find((c) => c.id === last.courseId);
  if (lastCourse) {
    const i = lastCourse.lessons.findIndex((l) => l.id === last.lessonId);
    const pending = [...lastCourse.lessons.slice(Math.max(0, i)), ...lastCourse.lessons.slice(0, Math.max(0, i))].find(
      // الاختياري يُقترح فقط إن كان هو آخر درس فتحه المتعلم
      (l) => (l.id === last.lessonId || !isOptional(settings, lastCourse.id, l)) && !progress.completed[lessonKey(lastCourse.id, l.id)],
    );
    if (pending) return { course: lastCourse, lesson: pending, reason: "continue" };
  }
  let weakest = null;
  for (const course of courses) {
    for (const lesson of course.lessons) {
      const skill = progress.skills[lesson.skill];
      if (!skill?.attempts) continue;
      const m = mastery(skill);
      if (m < 50 && (!weakest || m < weakest.m)) weakest = { course, lesson, m };
    }
  }
  if (weakest) {
    return { course: weakest.course, lesson: weakest.lesson, reason: "weak", mastery: weakest.m };
  }

  for (const course of courses) {
    const { done, total } = courseCompletion(course, progress, settings);
    if (done > 0 && done < total) {
      const lesson = requiredLessons(course, settings).find((l) => !progress.completed[lessonKey(course.id, l.id)]);
      return { course, lesson, reason: "continue" };
    }
  }
  for (const course of courses) {
    const lesson = requiredLessons(course, settings).find((l) => !progress.completed[lessonKey(course.id, l.id)]);
    if (lesson) return { course, lesson, reason: "start" };
  }
  return null;
}
