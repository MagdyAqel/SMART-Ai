// مجموعات المتدربين (ديسمبر 2026، طلب صاحب المشروع): لكل مجموعة إعداداتها الخاصة التي تتقدّم على الإعداد العام
// (موعد التصحيح، وعدد مرات التسليم، والمهام المطلوبة، وشرطها، والتشديد، ومشاهدة الفيديوهات، والتسلسل، ونسبة النجاح)،
// ونوع حساب أعضائها (متدرب أو زائر)، وحالتها (مفتوحة أو مغلقة) وفترة إتاحتها.
// التخزين: settings/platform.groups = { [معرّف]: { name, open, from, until, role, overrides: {...} } }
//          settings/platform.defaultGroup = معرّف المجموعة التي ينضم إليها المسجّلون الجدد تلقائياً
//          users/{uid}.group = معرّف مجموعة المتدرب (يكتبه المشرف، أو يُكتب عند التسجيل من defaultGroup)
// القواعد نفسها في Code.gs (forUser_) وفي firestore.rules (groupActive).

/** الإعدادات التي يمكن لمجموعة أن تغيّرها. ما لم تحدّده المجموعة يبقى كالإعداد العام. */
export const GROUP_KEYS = ["gradeDelayHours", "maxSubmissions", "taskMode", "requireTasks", "strictness", "requireVideos", "sequential", "passScore", "ratingRequired", "ratingForCert"];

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
  if (!g?.overrides) return platform;
  const o = Object.fromEntries(GROUP_KEYS.filter((k) => g.overrides[k] !== undefined && g.overrides[k] !== null && g.overrides[k] !== "").map((k) => [k, g.overrides[k]]));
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

/** معرّف قصير لمجموعة جديدة. */
export const newGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
