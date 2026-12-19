// فهرس الملفات المحفوظة للمشاهدة دون إنترنت (بلا استيرادات، ليستعمله quality.js وmedia.js دون حلقات).
// الشكل في localStorage: { [معرّف المهارة]: { mode, files: [روابط مطلقة], bytes, at } }
export const OFFLINE_KEY = "smart-ai:offline";
export const OFFLINE_CACHE = "offline-media"; // الاسم نفسه في web/public/sw-media.js

export function offlineIndex() {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}
export function saveOfflineIndex(idx) {
  try {
    localStorage.setItem(OFFLINE_KEY, JSON.stringify(idx));
  } catch {
    /* لا تخزين */
  }
  savedSet = null;
}

let savedSet = null;
const abs = (u) => {
  try {
    return new URL(u, location.href).href;
  } catch {
    return String(u);
  }
};
/** هل حُفظ هذا الملف على الجهاز؟ */
export function isSaved(u) {
  if (!u || typeof location === "undefined") return false;
  savedSet ||= new Set(Object.values(offlineIndex()).flatMap((s) => s.files || []));
  return savedSet.has(abs(u));
}
/** رابط الملف المحفوظ يُعلَّم بـ off=1 ليقدّمه عامل الخدمة من الجهاز. */
export const offlineUrl = (u) => (isSaved(u) ? `${u}${String(u).includes("?") ? "&" : "?"}off=1` : u);
