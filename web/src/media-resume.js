// متابعة المشاهدة من حيث توقف المتدرب: يحفظ موضع كل فيديو (وملف صوتي) على الجهاز كل بضع ثوانٍ،
// وعند الإيقاف أو قفل شاشة الهاتف أو مغادرة الصفحة، ثم يعيده تلقائياً عند فتح الفيديو مرة أخرى
// (حتى لو أعاد المتصفح تحميل الصفحة بعد قفل الشاشة). يعمل على كل عناصر الوسائط دون تعديل كل صفحة.
const PREFIX = "smart-ai:pos:";
const MAX_KEYS = 300;

// المفتاح: مسار الملف دون معاملات الإصدار (?v=…) حتى لا يضيع الموضع عند تحديث المحتوى
const keyOf = (m) => {
  const src = m.currentSrc || m.src || m.querySelector("source")?.src || "";
  if (!src || src.startsWith("blob:") || src.startsWith("data:")) return null;
  try {
    return PREFIX + new URL(src, location.href).pathname.replace(/\.(lite\.mp4|audio\.mp3)$/, ".mp4");
  } catch {
    return null;
  }
};

const read = (k) => {
  try {
    return Number(localStorage.getItem(k)) || 0;
  } catch {
    return 0;
  }
};
const write = (k, v) => {
  try {
    if (v > 0) localStorage.setItem(k, String(Math.floor(v)));
    else localStorage.removeItem(k);
  } catch {
    /* التخزين غير متاح (نافذة خاصة): لا حفظ */
  }
};

/** يحفظ موضع عنصر وسائط. قرب النهاية يُمسح، فيبدأ الفيديو من أوله في المرة القادمة. */
function save(m) {
  const k = keyOf(m);
  if (!k || !Number.isFinite(m.duration) || m.duration < 20) return;
  const t = m.currentTime;
  write(k, t < 5 || t > m.duration - 8 ? 0 : t);
}

function restore(m) {
  const k = keyOf(m);
  if (!k || m.dataset.resumed === k) return;
  m.dataset.resumed = k;
  const t = read(k);
  if (t > 5 && Number.isFinite(m.duration) && t < m.duration - 8 && m.currentTime < 1) {
    m.currentTime = t;
    note(m, t);
  }
}

/** تلميح صغير فوق الفيديو: «تابعت من حيث توقفت». */
function note(m, t) {
  const box = m.parentElement;
  if (!box) return;
  box.querySelector(".resume-note")?.remove();
  const mm = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const n = document.createElement("div");
  n.className = "resume-note";
  n.setAttribute("role", "status");
  n.innerHTML = `⏯️ تابعتَ من حيث توقفت (${mm.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])}) <button type="button">ابدأ من الأول</button>`;
  n.querySelector("button").addEventListener("click", () => {
    m.currentTime = 0;
    write(keyOf(m), 0);
    n.remove();
  });
  if (getComputedStyle(box).position === "static") box.style.position = "relative";
  box.appendChild(n);
  setTimeout(() => n.remove(), 8000);
}

function prune() {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
    keys.slice(0, Math.max(0, keys.length - MAX_KEYS)).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* لا شيء */
  }
}

let started = false;
export function startMediaResume() {
  if (started) return;
  started = true;
  prune();
  const isMedia = (t) => t instanceof HTMLMediaElement;
  // أحداث الوسائط لا تنتشر للأعلى، لكن الالتقاط على مستوى المستند يصلها جميعاً
  document.addEventListener("loadedmetadata", (e) => isMedia(e.target) && restore(e.target), true);
  let last = 0;
  document.addEventListener(
    "timeupdate",
    (e) => {
      if (!isMedia(e.target) || Date.now() - last < 4000) return;
      last = Date.now();
      save(e.target);
    },
    true,
  );
  for (const ev of ["pause", "seeked", "ended"]) document.addEventListener(ev, (e) => isMedia(e.target) && save(e.target), true);
  // قفل الشاشة أو الانتقال إلى تطبيق آخر أو إغلاق الصفحة
  const saveAll = () => document.querySelectorAll("video, audio").forEach(save);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && saveAll());
  window.addEventListener("pagehide", saveAll);
  window.addEventListener("hashchange", saveAll, true);
  // عنصر حُمّلت بياناته قبل تفعيل هذا (نادر)
  document.querySelectorAll("video, audio").forEach((m) => m.readyState >= 1 && restore(m));
}
