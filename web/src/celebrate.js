// احتفالية الإنجاز: ألعاب نارية وقصاصات ملونة وبالونات وعبارة «مبروك»، تظهر مرة واحدة لكل إنجاز
// (إنجاز كل المهام، واستحقاق الشهادة)، ويمكن إعادتها بزر. تحترم إعداد «تقليل الحركة» في الجهاز.
import { electiveStatus } from "./electives.js";
import { requiredLessons } from "./engine.js";
import { lessonTasks, resultView, taskKey } from "./store.js";
import { esc } from "./ui.js";

const COLORS = ["#2dd4bf", "#fbbf24", "#f87171", "#60a5fa", "#c084fc", "#34d399", "#fb923c"];

/** هل أنجز المتعلم كل مهام المهارات المتاحة؟ يعيد { done, total }. */
export function tasksProgress(skills, progress, settings) {
  const v = resultView(settings);
  const res = progress?.tasks || {};
  let done = 0;
  let total = 0;
  const add = (s, l) => {
    for (const t of lessonTasks(settings, s.id, l)) {
      total++;
      const r = res[taskKey(s.id, l.id, t.id)];
      if (r && (r.passed || !v.pass)) done++;
    }
  };
  for (const s of skills) {
    if (s.comingSoon) continue;
    requiredLessons(s, settings).forEach((l) => add(s, l));
  }
  const el = electiveStatus(skills, progress, settings);
  [...el.counted, ...el.fill].forEach((x) => add(x.c, x.l));
  return { done, total };
}

const seenKey = (uid, what) => `smart-ai:celebrated:${what}:${uid}`;
const seen = (uid, what) => {
  try {
    return localStorage.getItem(seenKey(uid, what)) === "1";
  } catch {
    return false;
  }
};
const markSeen = (uid, what) => {
  try {
    localStorage.setItem(seenKey(uid, what), "1");
  } catch {
    /* لا تخزين */
  }
};

/** يحتفل مرة واحدة بإنجاز ما (what)، ما لم يكن قد احتفل به على هذا الجهاز. */
export function celebrateOnce(uid, what, opts) {
  if (!uid || seen(uid, what)) return false;
  markSeen(uid, what);
  celebrate(opts);
  return true;
}

/** الاحتفالية نفسها. title: العبارة الكبيرة، text: سطر تحتها. */
export function celebrate({ title = "مبروك! 🎉", text = "" } = {}) {
  document.querySelector(".celebrate")?.remove();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const box = document.createElement("div");
  box.className = "celebrate";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", title);
  const balloons = reduce
    ? ""
    : Array.from({ length: 14 }, (_, i) => {
        const c = COLORS[i % COLORS.length];
        return `<span class="balloon" style="--x:${(i * 7.3 + Math.random() * 6) % 96}%;--c:${c};--d:${(Math.random() * 1.6).toFixed(2)}s;--t:${(5 + Math.random() * 3).toFixed(2)}s;--s:${(0.8 + Math.random() * 0.5).toFixed(2)}"></span>`;
      }).join("");
  box.innerHTML = `<canvas aria-hidden="true"></canvas>${balloons}
    <div class="celebrate-card">
      <div class="celebrate-emoji" aria-hidden="true">🏆</div>
      <h2>${esc(title)}</h2>
      ${text ? `<p>${esc(text)}</p>` : ""}
      <button type="button" class="btn primary">شكراً! 🎈</button>
    </div>`;
  document.body.appendChild(box);
  const close = () => {
    box.classList.add("out");
    setTimeout(() => box.remove(), 500);
  };
  box.querySelector("button").addEventListener("click", close);
  box.addEventListener("keydown", (e) => e.key === "Escape" && close());
  box.querySelector("button").focus();
  if (!reduce) fireworks(box.querySelector("canvas"), () => box.isConnected);
}

/** ألعاب نارية وقصاصات على لوحة رسم، لمدة ثماني ثوانٍ تقريباً. */
function fireworks(canvas, alive) {
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  const fit = () => {
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  addEventListener("resize", fit);
  const parts = [];
  const burst = (x, y) => {
    const c = COLORS[(Math.random() * COLORS.length) | 0];
    for (let i = 0; i < 70; i++) {
      const a = (Math.PI * 2 * i) / 70;
      const v = 2 + Math.random() * 4;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 60 + Math.random() * 30, c, r: 2.2, g: 0.06 });
    }
  };
  // قصاصات تتساقط من الأعلى
  for (let i = 0; i < 160; i++)
    parts.push({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight, vx: (Math.random() - 0.5) * 1.5, vy: 1.5 + Math.random() * 2.5,
      life: 400, c: COLORS[i % COLORS.length], r: 3 + Math.random() * 3, g: 0.01, flake: true, rot: Math.random() * 6 });
  const start = performance.now();
  let next = 0;
  const tick = (now) => {
    if (!alive()) return removeEventListener("resize", fit);
    const t = now - start;
    if (t < 6000 && t > next) {
      burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.12 + Math.random() * 0.35));
      next = t + 450 + Math.random() * 450;
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.life--;
      if (p.life <= 0 || p.y > innerHeight + 30) {
        parts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.flake ? 0.9 : Math.min(1, p.life / 40);
      ctx.fillStyle = p.c;
      if (p.flake) {
        p.rot += 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (t < 9000 || parts.length) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
