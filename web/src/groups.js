// مجموعات المتدربين (ديسمبر 2026، طلب صاحب المشروع): لكل مجموعة إعداداتها الخاصة التي تتقدّم على الإعداد العام
// (موعد التصحيح، وعدد مرات التسليم، والمهام المطلوبة، وشرطها، والتشديد، ومشاهدة الفيديوهات، والتسلسل، ونسبة النجاح)،
// ونوع حساب أعضائها (متدرب أو زائر)، وحالتها (مفتوحة أو مغلقة) وفترة إتاحتها.
// التخزين: settings/platform.groups = { [معرّف]: { name, open, from, until, role, overrides: {...} } }
//          settings/platform.defaultGroup = معرّف المجموعة التي ينضم إليها المسجّلون الجدد تلقائياً
//          users/{uid}.group = معرّف مجموعة المتدرب (يكتبه المشرف، أو يُكتب عند التسجيل من defaultGroup)
// القواعد نفسها في Code.gs (forUser_) وفي firestore.rules (groupActive).

/** الإعدادات التي يمكن لمجموعة أن تغيّرها. ما لم تحدّده المجموعة يبقى كالإعداد العام. */
export const GROUP_KEYS = ["gradeDelayHours", "maxSubmissions", "taskMode", "requireTasks", "strictness", "requireVideos", "sequential", "passScore", "ratingRequired", "ratingForCert", "electiveCount"];

export const groupsOf = (platform) => platform?.groups || {};

/** مجموعة المتدرب (أو null). */
export function groupOf(platform, user) {
  const id = user?.group;
  const g = id && groupsOf(platform)[id];
  return g ? { id, ...g } : null;
}

/** إعدادات المتدرب الفعلية: العام، ثم ما غيّرته مجموعته. */
export function effectiveSettings(platform, user) {
  const g = groupOf(platform, user);
  if (!g) return platform;
  const over = g.overrides || {};
  const o = Object.fromEntries(GROUP_KEYS.filter((k) => over[k] !== undefined && over[k] !== null && over[k] !== "").map((k) => [k, over[k]]));
  // الدروس الاختيارية: ما حدّدته المجموعة لدرس يتقدّم، وما سكتت عنه يبقى كالعام
  if (over.optionalLessons) o.optionalLessons = { ...(platform.optionalLessons || {}), ...over.optionalLessons };
  return { ...platform, ...o, groupId: g.id, groupName: g.name };
}

const ms = (t) => (typeof t === "number" ? t : t?.toMillis ? t.toMillis() : t ? Date.parse(t) || 0 : 0);

/** هل يدخل أعضاء المجموعة المنصة الآن؟ { ok, reason } */
export function groupAccess(g, now = Date.now()) {
  if (!g) return { ok: true };
  if (g.open === false) return { ok: false, reason: "closed" };
  if (ms(g.from) && now < ms(g.from)) return { ok: false, reason: "before", at: ms(g.from) };
  if (ms(g.until) && now >= ms(g.until)) return { ok: false, reason: "after", at: ms(g.until) };
  return { ok: true };
}

/**
 * صفحات تبقى متاحة والمجموعة خارج فترتها: الملف والقالب دائماً، ومعهما الشهادة وتقييم المنصة بعد انتهاء التدريب
 * أو إغلاقه (قد تُرصد درجة آخر تسليم بعد الموعد، فيستلم المتدرب شهادته بنفسه). الدروس والمهام والاختبارات تُغلق.
 */
export const pageOpen = (access, path) =>
  access.ok || ["/profile", "/themes"].includes(path) || (access.reason !== "before" && ["/certificate", "/rate"].includes(path));

/** معرّف قصير لمجموعة جديدة. */
export const newGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---- التسجيل في المجموعة منفصل عن التدريب فيها:
// regOpen/regFrom/regUntil: هل ينضم إليها مسجّلون جدد (للمجموعة الافتراضية للمنضمين الجدد).
// open/from/until: هل يتدرّب أعضاؤها الآن. قد ينتهي التسجيل ويبقى التدريب متاحاً.

/** هل التسجيل في المجموعة مفتوح الآن؟ { ok, reason: closed|before|after, at } */
export function groupSignup(g, now = Date.now()) {
  if (!g) return { ok: true };
  if (g.regOpen === false) return { ok: false, reason: "closed" };
  if (ms(g.regFrom) && now < ms(g.regFrom)) return { ok: false, reason: "before", at: ms(g.regFrom) };
  if (ms(g.regUntil) && now >= ms(g.regUntil)) return { ok: false, reason: "after", at: ms(g.regUntil) };
  return { ok: true, until: ms(g.regUntil) || null };
}

/** ما يُنشر في settings/public لصفحة الدخول (يقرؤها غير المسجّل): تسجيل المجموعة الافتراضية فقط. */
export function publicGroupSignup(platform) {
  const id = platform?.defaultGroup;
  const g = id && groupsOf(platform)[id];
  if (!g) return null;
  return { name: g.name, regOpen: g.regOpen !== false, regFrom: g.regFrom || null, regUntil: g.regUntil || null };
}

/** الوقت الباقي على انتهاء التدريب في مجموعة المتدرب (بالميلي ثانية)، أو null بلا موعد. */
export function trainingLeft(g, now = Date.now()) {
  const u = ms(g?.until);
  return u && groupAccess(g, now).ok ? Math.max(0, u - now) : null;
}

const arN = (n) => Number(n).toLocaleString("ar-EG");
/** مدة باقية بالعربية: «٣ أيام و٤ ساعات» أو «٥ ساعات و١٢ دقيقة». */
export function leftText(msLeft) {
  const m = Math.floor(msLeft / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
  const unit = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${arN(n)} ${few}` : `${arN(n)} ${many}`);
  const D = unit(d, "يوم", "يومان", "أيام", "يوماً"), H = unit(h, "ساعة", "ساعتان", "ساعات", "ساعة"), M = unit(mi, "دقيقة", "دقيقتان", "دقائق", "دقيقة");
  if (d) return h ? `${D} و${H}` : D;
  if (h) return mi ? `${H} و${M}` : H;
  return mi ? M : "أقل من دقيقة";
}
