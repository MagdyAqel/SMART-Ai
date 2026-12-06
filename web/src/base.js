// مسار المنصة على الخادم: «/» على Firebase، و«/SMART-Ai/» على النسخة الاحتياطية في GitHub Pages.
// ملفات الموقع (/media و/brand و/cert) تُكتب في المحتوى بمسار مطلق من الجذر، فنضيف إليها هذا المسار عند الحاجة.
const SUB = import.meta.env.BASE_URL.replace(/\/$/, ""); // "" أو "/SMART-Ai"

/** هل هذه نسخة GitHub Pages (دون الفيديوهات الأصلية عالية الجودة)؟ */
export const NO_HD = import.meta.env.VITE_NO_HD === "true";

/** يضيف مسار المنصة إلى مسار مطلق: /media/x.mp4 → /SMART-Ai/media/x.mp4 */
export const sitePath = (p) => (SUB && typeof p === "string" && /^\/(?!\/)/.test(p) && !p.startsWith(SUB + "/") ? SUB + p : p);

/** يحذف مسار المنصة ليبقى المسار كما في المحتوى (لمفاتيح المشاهدة الثابتة بين النسختين). */
export const rootPath = (p) => (SUB && p.startsWith(SUB + "/") ? p.slice(SUB.length) : p);

/** يصحّح مسارات ملفات الموقع داخل بيانات المحتوى كلها (نصوص وروابط ووسوم HTML). */
export function withSitePaths(data) {
  if (!SUB) return data;
  const json = JSON.stringify(data).replace(/(^|["'(=\s])\/(media|brand|cert|icons)\//g, `$1${SUB}/$2/`);
  return JSON.parse(json);
}
