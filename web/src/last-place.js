// آخر مكان كان فيه المتعلم (درس، مهمة، مهارة، اختبار): يُحفظ على الجهاز مع كل تنقّل.
// إذا أعاد الهاتف فتح المنصة من صفحتها الرئيسية (بعد الانتقال إلى ChatGPT مثلاً، أو من أيقونة الشاشة)
// نعيده إلى حيث كان، بدل أن يبدأ من الرئيسية ويضطر للبحث عن درسه.
const KEY = (uid) => `smart-ai:last:${uid}`;
const LEARNING = /^\/(lesson|task|course|posttest)\//;
const FRESH = 3 * 24 * 3600_000; // ثلاثة أيام

export function rememberPlace(uid, path) {
  if (!uid || !LEARNING.test(path)) return;
  try {
    localStorage.setItem(KEY(uid), JSON.stringify({ path, at: Date.now() }));
  } catch {
    /* لا تخزين */
  }
}

/** آخر مكان تعليمي حديث، أو null. */
export function lastPlace(uid) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(uid)) || "null");
    return d && LEARNING.test(d.path) && Date.now() - d.at < FRESH ? d : null;
  } catch {
    return null;
  }
}

/** الدرس الأخير (للاقتراح في الرئيسية): { courseId, lessonId } أو null. */
export function lastLesson(uid) {
  const m = lastPlace(uid)?.path.match(/^\/(?:lesson|task)\/([\w-]+)\/([\w-]+)/);
  return m ? { courseId: m[1], lessonId: m[2] } : null;
}
