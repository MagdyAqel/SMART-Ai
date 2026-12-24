// استقبال مسودات المهام المنقولة من الرابط القديم (Firebase) عند التحويل إلى الرابط الأساسي (web/gate.js).
// تصل في جزء # من الرابط فلا تُرسل إلى أي خادم، وتُقبل من موقع المنصة القديم وحده، ولا تستبدل مسودة أحدث.
const PREFIX = "smart-ai:draft:";
const FROM = /^https:\/\/smart-ai-training\.(web\.app|firebaseapp\.com)\//;

export function importDrafts(hash = location.hash, referrer = document.referrer, store = localStorage) {
  const m = /^#~drafts=([^&]*)&to=(.*)$/.exec(hash);
  if (!m) return null;
  let n = 0;
  if (FROM.test(referrer))
    try {
      for (const [k, v] of Object.entries(JSON.parse(decodeURIComponent(m[1])))) {
        if (!k.startsWith(PREFIX) || typeof v !== "string") continue;
        const d = JSON.parse(v);
        const mine = JSON.parse(store.getItem(k) || "null");
        if (!d || typeof d !== "object" || (mine?.at || 0) >= (d.at || 0) && mine) continue;
        store.setItem(k, v);
        n++;
      }
    } catch {
      /* رابط تالف أو تخزين غير متاح */
    }
  let to = "";
  try {
    to = decodeURIComponent(m[2]);
  } catch {
    /* رابط تالف */
  }
  return { n, to: /^#\/[\w\-/?=&]*$/.test(to) ? to : "#/" };
}

if (typeof window !== "undefined") {
  const r = importDrafts();
  if (r) history.replaceState(null, "", r.to);
}
