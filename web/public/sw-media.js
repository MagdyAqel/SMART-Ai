// «احفظ المهارة للمشاهدة دون إنترنت» (اقتراح ٥، ديسمبر 2026): يقدّم الفيديو والصوت والترجمة المحفوظة على الجهاز.
// الصفحة (web/src/offline.js) تحفظ الملفات في ذاكرة «offline-media»، وتضيف ?off=1 إلى رابط كل ملف محفوظ؛
// فلا يتدخّل هذا الملف إلا في هذه الروابط وحدها، ويقدّمها من الجهاز (مع دعم طلبات المقاطع Range للفيديو)،
// وإن لم يجدها حمّلها من الشبكة كالمعتاد.
// يُستورد في sw.js (الرابط الأصلي)، ويُسجَّل وحده في النسخة الاحتياطية على GitHub Pages.
const OFFLINE_MEDIA = "offline-media";

async function serveOffline(req) {
  const url = new URL(req.url);
  url.searchParams.delete("off");
  const key = url.href;
  const range = req.headers.get("range");
  const hit = await caches.open(OFFLINE_MEDIA).then((c) => c.match(key)).catch(() => null);
  if (!hit) return fetch(key, { mode: "cors", headers: range ? { range } : {} });
  if (!range) return hit;
  const buf = await hit.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const size = buf.byteLength;
  let start = m[1] ? Number(m[1]) : 0;
  let end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (!m[1] && m[2]) {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  }
  if (start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": hit.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.includes("off=1")) return;
  const url = new URL(req.url);
  if (url.searchParams.get("off") !== "1" || !url.pathname.includes("/media/")) return;
  event.respondWith(serveOffline(req));
});

// وحده (النسخة الاحتياطية): يعمل فوراً دون انتظار إغلاق الصفحات المفتوحة
if (!self.SMART_MAIN_SW) {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
}
