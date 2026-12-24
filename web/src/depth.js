// العمق والحركة: ميل البطاقات مع المؤشر، وحلقة التقدّم المجسّمة، وخيار إيقاف الحركة.
// بلا مكتبات ثلاثية الأبعاد: تحويلات CSS فقط، فلا يزيد زمن الفتح ولا تُقرأ بيانات إضافية.
import { ar } from "./ui.js";

const KEY = "smart-ai:motion";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const hover = matchMedia("(hover: hover) and (pointer: fine)");

/** هل اختار المتدرب إيقاف الحركة من صفحة «القالب»؟ (إعداد الجهاز يُحترم دائماً) */
export function motionChoice() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export const motionOn = () => motionChoice() && !reduced.matches;

export function applyMotion() {
  document.documentElement.dataset.motion = motionOn() ? "on" : "off";
}
export function setMotion(on) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* التخزين غير متاح: يسري على الجلسة الحالية فقط */
  }
  document.documentElement.dataset.motion = on && !reduced.matches ? "on" : "off";
}
export const deviceReduced = () => reduced.matches;

/** ميل العناصر ذات data-tilt داخل root مع المؤشر. القيم متغيرات CSS، والشكل يحدده ملف التنسيق. */
export function bindTilt(root) {
  if (!hover.matches) return () => {};
  let cur = null;
  let frame = 0;
  const reset = (n) => ["--rx", "--ry", "--mx", "--my"].forEach((v) => n.style.removeProperty(v));
  const leave = () => {
    cancelAnimationFrame(frame);
    if (cur) {
      cur.classList.remove("tilting");
      reset(cur);
    }
    cur = null;
  };
  const move = (e) => {
    const n = document.documentElement.dataset.motion === "off" ? null : e.target.closest?.("[data-tilt]");
    if (n !== cur) leave();
    if (!n) return;
    cur = n;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const r = n.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
      n.classList.add("tilting");
      n.style.setProperty("--ry", (x * 2 - 1).toFixed(3));
      n.style.setProperty("--rx", (1 - y * 2).toFixed(3));
      n.style.setProperty("--mx", `${Math.round(x * 100)}%`);
      n.style.setProperty("--my", `${Math.round(y * 100)}%`);
    });
  };
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerleave", leave);
  return () => {
    leave();
    root.removeEventListener("pointermove", move);
    root.removeEventListener("pointerleave", leave);
  };
}

const R = 50;
const LEN = 2 * Math.PI * R;
const layer = (cls, z, dash = "") =>
  `<svg class="${cls}" viewBox="0 0 128 128" style="--z:${z}px" aria-hidden="true"><circle cx="64" cy="64" r="${R}" ${dash}/></svg>`;

/** حلقة تقدّم مجسّمة: طبقات متراكبة تعطي الحلقة سُمكاً، والجزء المنجز أعلى من الباقي. */
export function ringHtml(pct, center, label) {
  const v = Math.max(0, Math.min(100, pct));
  const dash = `stroke-dasharray="${((v / 100) * LEN).toFixed(1)} ${LEN.toFixed(1)}"`;
  const base = Array.from({ length: 5 }, (_, i) => layer(`r-base${i === 4 ? " top" : ""}`, i * 2)).join("");
  const done = v ? Array.from({ length: 9 }, (_, i) => layer(`r-done${i === 8 ? " top" : ""}`, 9 + i * 2, dash)).join("") : "";
  return `<div class="ring3d" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-label="${label}">
    <div class="ring3d-stage">${base}${done}</div>
    <div class="ring3d-center"><b>${ar(v)}٪</b><span>${center}</span></div>
  </div>`;
}
