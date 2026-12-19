// عامل الخدمة: يحفظ واجهة المنصة وصورها على الجهاز لتفتح بسرعة، وتعمل صفحاتها دون إنترنت.
// لا يحفظ الفيديوهات (حجمها كبير، وتُبث عند المشاهدة). وبيانات المهارات يحفظها Firestore نفسه.
const VERSION = "v4"; // v3: التحويل التلقائي إلى النسخة الاحتياطية · v4: حفظ المهارة للمشاهدة دون إنترنت
// الملفات التي يحفظها المتدرب بزر «احفظ المهارة» (sw-media.js): تُقدَّم من الجهاز قبل أي معالجة أخرى
self.SMART_MAIN_SW = true;
importScripts("/sw-media.js");
// النسخة الاحتياطية على GitHub Pages: إن تعذّر فتح الموقع الأصلي (مثلاً تجاوز حصة الاستضافة المجانية)
// يُحوَّل المتعلم إليها تلقائياً، فيبقى الرابط الأصلي هو الرابط الوحيد الذي يستخدمه الطلبة.
const BACKUP = "https://magdyaqel.github.io/SMART-Ai/?from=firebase";
const APP_MARK = 'name="smart-ai-app"'; // علامة في صفحة المنصة نفسها (لا في صفحة خطأ الاستضافة)
const SHELL = `shell-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const MEDIA = `media-${VERSION}`;
const MEDIA_LIMIT = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(["/", "/manifest.webmanifest", "/icons/icon-192.png"])).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, ASSETS, MEDIA, OFFLINE_MEDIA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(k);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.searchParams.get("off") === "1") return; // ملف محفوظ للمشاهدة دون إنترنت: يقدّمه sw-media.js
  if (url.origin !== location.origin) return; // Firestore وFirebase Auth وغيرها: كما هي

  // الصفحة: من الشبكة أولاً (لتصل التحديثات)، ومن النسخة المحفوظة دون اتصال
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        let res;
        try {
          res = await fetch(req);
        } catch {
          // دون اتصال: النسخة المحفوظة من الواجهة
          return (await caches.match("/")) || Response.error();
        }
        // وصلت صفحة المنصة فعلاً؟ (صفحة «تجاوز الحصة» أو أي خطأ من الاستضافة ليست هي)
        const isApp = res.ok && (res.headers.get("content-type") || "").includes("text/html") && (await res.clone().text()).includes(APP_MARK);
        if (!isApp) return Response.redirect(BACKUP, 302);
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put("/", copy));
        return res;
      })(),
    );
    return;
  }

  // ملفات الواجهة: أسماؤها تتغير مع كل تحديث، فتُحفظ مرة واحدة
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // الفيديوهات والصوت: تُبث من الشبكة دائماً
  if (req.headers.has("range") || /\.(mp4|webm|mp3|m4a)$/i.test(url.pathname)) return;

  // الصور والملصقات والترجمات: من الجهاز فوراً، وتُحدَّث في الخلفية
  if (url.pathname.startsWith("/media/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(MEDIA).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).then(() => trim(MEDIA, MEDIA_LIMIT));
            return res;
          })
          .catch(() => hit);
        return hit || net;
      }),
    );
  }
});
