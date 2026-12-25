// قياس مشاهدة الفيديوهات لكل متدرب: الثواني التي شاهدها فعلاً من كل فيديو (لا تُحسب القفزات)،
// وأبعد موضع وصل إليه، ومدة الفيديو، وآخر مشاهدة. تُجمع على الجهاز وتُرسل بزيادات كل ثلاث دقائق
// وعند إخفاء الصفحة، في users/{uid}.videos.{مفتاح الفيديو}، ويعرضها المدرّب في التقارير.
import { doc, increment, updateDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { state } from "./store.js";

import { videoKey } from "./video-watch.js";
export { videoKey };

let uid = null;
const pending = new Map(); // key → { sec, max, dur }
const last = new WeakMap(); // عنصر الفيديو → آخر موضع رُصد

function add(v) {
  const key = videoKey(v.dataset.orig || v.currentSrc || v.src);
  if (!key || !uid) return;
  const prev = last.get(v);
  const now = v.currentTime;
  last.set(v, now);
  if (prev == null || v.paused || v.seeking) return;
  const d = now - prev;
  if (d <= 0 || d > 3) return; // قفزة أو تقديم: لا تُحسب مشاهدة
  const p = pending.get(key) || { sec: 0, max: 0, dur: 0 };
  p.sec += d;
  p.max = Math.max(p.max, now);
  if (Number.isFinite(v.duration)) p.dur = v.duration;
  pending.set(key, p);
}

export function flush() {
  if (!uid || state.viewAs || !pending.size) return;
  const data = {};
  for (const [k, p] of pending) {
    if (p.sec < 1) continue;
    const known = state.progress?.videos?.[k] || {};
    data[`videos.${k}.sec`] = increment(Math.round(p.sec));
    if (p.max > (known.max || 0)) data[`videos.${k}.max`] = Math.round(p.max);
    if (p.dur) data[`videos.${k}.dur`] = Math.round(p.dur);
    data[`videos.${k}.at`] = Date.now();
    // نحدّث النسخة المحلية لنقارن أبعد موضع لاحقاً
    const v = (state.progress.videos ||= {});
    v[k] = { ...known, sec: (known.sec || 0) + Math.round(p.sec), max: Math.max(known.max || 0, Math.round(p.max)), dur: Math.round(p.dur || known.dur || 0), at: Date.now() };
  }
  pending.clear();
  if (Object.keys(data).length) return updateDoc(doc(db, "users", uid), data).catch(() => {});
}

let started = false;
let timer = null;
export function startVideoStats(userId) {
  uid = userId;
  if (started) return;
  started = true;
  // أحداث الوسائط لا تنتشر للأعلى، لكن الالتقاط على مستوى المستند يصلها
  document.addEventListener("timeupdate", (e) => e.target instanceof HTMLVideoElement && add(e.target), true);
  document.addEventListener("seeked", (e) => e.target instanceof HTMLVideoElement && last.set(e.target, e.target.currentTime), true);
  document.addEventListener("pause", (e) => e.target instanceof HTMLVideoElement && add(e.target), true);
  // انتهاء الفيديو: نحفظ فوراً لتتحدّث شروط المشاهدة (فتح المهمة أو المهارة) دون انتظار دقيقة
  document.addEventListener("ended", (e) => {
    if (!(e.target instanceof HTMLVideoElement)) return;
    add(e.target);
    flush();
    window.dispatchEvent(new Event("videos-watched"));
  }, true);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  window.addEventListener("pagehide", flush);
  window.addEventListener("hashchange", flush);
  timer = setInterval(flush, 180_000);
}
export function stopVideoStats() {
  flush();
  uid = null;
}

/** كل فيديوهات المنصة بترتيبها: فيديوهات المهارة ثم فيديو كل درس، مع مفتاح كل منها. */
export function videoCatalog(courses) {
  const out = [];
  const live = courses.filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  live.forEach((c, ci) => {
    const add = (url, title) => {
      const key = videoKey(url);
      if (key && !out.some((v) => v.key === key)) out.push({ key, title, skill: c.title, skillNo: c.number ?? c.order ?? ci + 1, skillId: c.id });
    };
    [c.video, c.tutorial, ...(c.videos || [])].filter((v) => v?.url).forEach((v) => add(v.url, v.title || "فيديو المهارة"));
    (c.lessons || []).forEach((l, li) =>
      (l.media || []).filter((m) => m.type === "video" && m.url).forEach((m) => add(m.url, `الدرس ${li + 1}: ${l.title}`)),
    );
  });
  return out;
}
