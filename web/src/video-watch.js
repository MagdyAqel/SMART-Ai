import { rootPath } from "./base.js";
import { requiredLessons } from "./engine.js";
// إكمال مشاهدة الفيديوهات: شرط اختياري يضعه المدرّب لتسليم المهام أو لفتح المهارة التالية،
// ومعيار اختياري في درجة المهمة. المشاهدة تُقاس من users/{uid}.videos (video-stats.js):
// الثواني التي شوهدت فعلاً من كل فيديو (القفز لا يُحسب) مقسومة على مدته.
// القاعدة نفسها مكتوبة في Code.gs (watch_) فيطابق التصحيح في الخادم التصحيحَ في المتصفح.

/** مفتاح ثابت لكل فيديو من مساره: /media/skill-01/intro-video.mp4 → skill-01_intro-video */
export const videoKey = (url) => {
  try {
    // من Firebase أو من GitHub Pages (/SMART-Ai/media/...): المفتاح نفسه
    const path = rootPath(new URL(url, location.href).pathname).replace(/^\/SMART-Ai(?=\/media\/)/, "");
    if (!path.startsWith("/media/")) return null;
    return path.slice(7).replace(/\.\w+$/, "").replace(/\.(lite|audio)$/, "").replace(/[^A-Za-z0-9_-]/g, "_");
  } catch {
    return null;
  }
};

/** يُعدّ الفيديو مكتمل المشاهدة حين يُشاهَد ٩٠٪ منه فعلاً (تسامحاً مع الثواني الأخيرة). */
export const WATCH_DONE = 90;

/** شرط المشاهدة: off · task (قبل تسليم مهمة الدرس) · skill (لفتح المهارة التالية) · both. */
export const videoRule = (settings) => (["task", "skill", "both"].includes(settings?.requireVideos) ? settings.requireVideos : "off");
export const videosBeforeTask = (settings) => ["task", "both"].includes(videoRule(settings));
export const videosBeforeNextSkill = (settings) => ["skill", "both"].includes(videoRule(settings));

/** وزن المشاهدة في درجة المهمة (٪ من ١٠٠)، صفر = ليست معياراً. */
export const videoWeight = (settings) => Math.min(50, Math.max(0, Math.round(Number(settings?.videoWeight) || 0)));

const skillVideoItems = (skill) =>
  [skill?.video, skill?.tutorial, ...(skill?.videos || [])].filter((v) => v?.url).map((v) => ({ url: v.url, title: v.title || "فيديو المهارة", where: "skill" }));
const lessonVideoItems = (lesson) =>
  (lesson?.media || []).filter((m) => m.type === "video" && m.url).map((m) => ({ url: m.url, title: m.caption || `فيديو درس «${lesson.title}»`, where: lesson.id }));

/** فيديوهات مهمة الدرس: فيديوهات المهارة العامة ثم فيديوهات الدرس نفسه. */
export const taskVideos = (skill, lesson) => [...skillVideoItems(skill), ...lessonVideoItems(lesson)];
/** كل فيديوهات المهارة: العامة وفيديوهات دروسها المطلوبة (لا الاختيارية). */
export const allSkillVideos = (skill, settings) => [...skillVideoItems(skill), ...requiredLessons(skill, settings).flatMap(lessonVideoItems)];

/** نسبة مشاهدة فيديو واحد (٠–١٠٠). */
export const watchedPct = (w) => (w?.dur ? Math.min(100, Math.round(((w.sec || 0) / w.dur) * 100)) : 0);

/**
 * مشاهدة مجموعة فيديوهات: total (ما يمكن قياسه منها: ملفات المنصة لا روابط YouTube)،
 * done (المكتملة)، pct (متوسط المشاهدة، والمكتمل يُحسب ١٠٠)، missing (غير المكتملة).
 */
export function videoWatch(items, progress) {
  const seen = new Set();
  const list = [];
  for (const it of items) {
    const key = videoKey(it.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const pct = watchedPct(progress?.videos?.[key]);
    list.push({ ...it, key, pct, done: pct >= WATCH_DONE });
  }
  const done = list.filter((x) => x.done).length;
  const pct = list.length ? Math.round(list.reduce((a, x) => a + (x.done ? 100 : x.pct), 0) / list.length) : 100;
  return { total: list.length, done, pct, missing: list.filter((x) => !x.done) };
}

/** الدرجة النهائية بعد إضافة معيار المشاهدة بوزنه. */
export const withWatch = (aiPct, watch, weight) =>
  !weight || !watch?.total ? aiPct : Math.round((aiPct * (100 - weight)) / 100 + (watch.pct * weight) / 100);
