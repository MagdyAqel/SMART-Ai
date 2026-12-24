// مسار المنصة على الخادم: «/SMART-Ai/» على الرابط الأساسي (GitHub Pages)، و«/» على الاحتياطي (Firebase).
// ملفات الموقع (/media و/brand و/cert) تُكتب في المحتوى بمسار مطلق من الجذر، فنضيف إليها هذا المسار عند الحاجة.
const SUB = import.meta.env.BASE_URL.replace(/\/$/, ""); // "" أو "/SMART-Ai"

/** الرابط الأساسي للمنصة: يُطبع على الشهادات ويُرسل للناس، أياً كان الموقع المفتوح (ديسمبر 2026). */
export const PRIMARY = "https://magdyaqel.github.io/SMART-Ai/";
const FIREBASE = "https://smart-ai-training.web.app";

/**
 * الوسائط من GitHub Pages: على الموقع الاحتياطي (Firebase) تُحمَّل الصور والأغلفة والترجمات والفيديو الخفيف
 * والصوت من GitHub Pages، توفيراً لحصة الاستضافة المجانية في Firebase (ديسمبر 2026).
 * الفيديو الأصلي عالي الجودة وحده يبقى من Firebase (لا يُرفع إلى GitHub Pages).
 */
export const MEDIA_HOST = !SUB && import.meta.env.PROD ? "https://magdyaqel.github.io/SMART-Ai" : "";
const isOrigVideo = (p) => /\.mp4$/.test(p.split(/[?#]/)[0]) && !/\.lite\.mp4$/.test(p.split(/[?#]/)[0]);
/** /media/x.jpg → https://magdyaqel.github.io/SMART-Ai/media/x.jpg (عدا الفيديو الأصلي). */
export const mediaUrl = (p) => (MEDIA_HOST && typeof p === "string" && p.startsWith("/media/") && !isOrigVideo(p) ? MEDIA_HOST + p : p);

/** الفيديو الأصلي عالي الجودة: من Firebase دائماً، ولو فُتحت المنصة من GitHub Pages. */
export const hdUrl = (url) => (SUB && import.meta.env.PROD ? FIREBASE + rootPath(String(url).replace(/^https?:\/\/[^/]+/, "")) : url);

/** يضيف مسار المنصة إلى مسار مطلق: /media/x.mp4 → /SMART-Ai/media/x.mp4 */
export const sitePath = (p) => (SUB && typeof p === "string" && /^\/(?!\/)/.test(p) && !p.startsWith(SUB + "/") ? SUB + p : mediaUrl(p));

/** يحذف مسار المنصة ليبقى المسار كما في المحتوى (لمفاتيح المشاهدة الثابتة بين النسختين). */
export const rootPath = (p) => (SUB && p.startsWith(SUB + "/") ? p.slice(SUB.length) : p);

/** يصحّح مسارات ملفات الموقع داخل بيانات المحتوى كلها (نصوص وروابط ووسوم HTML). */
export function withSitePaths(data) {
  if (MEDIA_HOST) {
    const json = JSON.stringify(data).replace(/(^|["'(=\s])(\/media\/[^"'\s)\\]*)/g, (m, pre, p) => pre + mediaUrl(p));
    return JSON.parse(json);
  }
  if (!SUB) return data;
  const json = JSON.stringify(data).replace(/(^|["'(=\s])\/(media|brand|cert|icons)\//g, `$1${SUB}/$2/`);
  return JSON.parse(json);
}
