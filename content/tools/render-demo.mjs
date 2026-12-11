// يُنتج فيديو «عرض عملي» من لقطات شاشة حقيقية وملف خطوات:
//   node render-demo.mjs ../demos/session-chatgpt skill-15__chatgpt-teacher
//
// المدخلات في مجلد الجلسة:
//   raw/<id>__steps.json   { intro, url, steps: [{ img, hold, box, click, cap }] }
//   raw/<img>              اللقطات الخام (مثل skill-15__chatgpt-teacher__01.jpg)
//   audio/<id>__intro.mp3, audio/<id>__url.mp3, audio/<id>__NN.mp3   تعليق كل مقطع (الصوت نفسه في فيديوهات المنصة)
//   blur.json              مناطق تُموَّه في كل اللقطات: { "default": [[x,y,w,h]...], "<id>": [...], "<img>": [...] }
// المخرجات في web/public/media/<skill>/:
//   lesson-<lesson>-demo.mp4 و‎-demo.ar.vtt و‎-demo-poster.jpg
//
// مدة كل خطوة على قدر تعليقها (ولا تقل عن hold). الكاميرا تقترب بسلاسة من منطقة box وتعتّم ما حولها،
// ومؤشر محاكى ينتقل إلى موضع click وينبض عنده. الرسم حتمي إطاراً إطاراً كما في render-video.mjs.

import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const HERE = fileURLToPath(new URL(".", import.meta.url));
const DIR = resolve(process.argv[2] || "../demos/session-chatgpt");
const ID = process.argv[3];
if (!ID) throw new Error("الاستخدام: node render-demo.mjs <مجلد الجلسة> <skill-XX__lesson>");
const [SKILL, LESSON] = ID.split("__");
const OUT_DIR = resolve(HERE, "../../web/public/media", SKILL);
const OUT = join(OUT_DIR, `lesson-${LESSON}-demo`);
const FPS = Number(process.env.FPS || 25);
const PREVIEW = process.env.PREVIEW; // "3,20" صور عند ثوانٍ محددة بدل الفيديو
const W = 1920;
const H = 1080;
const LEAD = 0.9; // صمت قبل تعليق كل مقطع (يتزامن مع حركة الكاميرا)
const GAP = 0.7; // بعد التعليق قبل المقطع التالي
const MOVE = 0.95; // مدة انتقال الكاميرا
const END = 4.2; // بطاقة الختام

const raw = (f) => join(DIR, "raw", f);
const build = join(DIR, "_build", ID);
mkdirSync(build, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const specRaw = JSON.parse(readFileSync(raw(`${ID}__steps.json`), "utf8"));
const spec = Array.isArray(specRaw) ? { steps: specRaw } : specRaw;
const steps = spec.steps.filter((s) => s.img);
const intro = spec.intro || steps.find((s) => s.intro)?.intro || "";
const url = spec.url || steps.find((s) => s.url)?.url || "";

// عنوان الدرس من ملف المهارة
const skillJson = JSON.parse(readFileSync(resolve(HERE, `../${SKILL}/skill.json`), "utf8"));
const lessonTitle = skillJson.lessons.find((l) => l.id === LESSON)?.title || LESSON;

const probe = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const size = (f) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f])
  .toString().trim().split(",").map(Number);

// ---------- التمويه: نسخ مموّهة من اللقطات قبل الرسم ----------
const blurCfg = existsSync(join(DIR, "blur.json")) ? JSON.parse(readFileSync(join(DIR, "blur.json"), "utf8")) : {};
const imgs = {};
for (const s of steps) {
  if (imgs[s.img]) continue;
  const src = raw(s.img);
  const [iw, ih] = size(src);
  const regions = [...(blurCfg.default || []), ...(blurCfg[ID] || []), ...(blurCfg[s.img] || [])];
  const out = join(build, s.img.replace(/\.\w+$/, ".png"));
  if (regions.length) {
    // كل منطقة: قص ← تمويه قوي ← لصق في مكانها
    const parts = [];
    let last = "0:v";
    regions.forEach(([x, y, w, h], i) => {
      parts.push(`[0:v]crop=${w}:${h}:${x}:${y},boxblur=18:4[b${i}]`, `[${last}][b${i}]overlay=${x}:${y}[o${i}]`);
      last = `o${i}`;
    });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex", parts.join(";"), "-map", `[${last}]`, out]);
  } else execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, out]);
  imgs[s.img] = { file: out, w: iw, h: ih };
}

// المربع: [x,y,w,h]، أو [x1,y1,x2,y2] إذا تجاوز العرض حدود اللقطة
const asBox = (b, im) => {
  if (!b) return null;
  let [x, y, a, c] = b;
  if (x + a > im.w * 1.02 || y + c > im.h * 1.02) [a, c] = [a - x, c - y];
  return { x, y, w: Math.max(a, 10), h: Math.max(c, 10) };
};
const asPt = (p) => (p ? (Array.isArray(p) ? { x: p[0], y: p[1] } : p) : null);

// ---------- الجدول الزمني من مدة التعليق ----------
const audio = (k) => {
  const f = join(DIR, "audio", `${ID}__${k}.mp3`);
  if (!existsSync(f)) throw new Error(`ينقص التعليق: ${f}`);
  return { file: f, dur: probe(f) };
};
const segs = [];
let t = 0;
const push = (seg) => {
  const dur = Math.max(seg.hold || 0, LEAD + (seg.audio?.dur || 0) + GAP);
  segs.push({ ...seg, start: t, end: t + dur });
  t += dur;
};
push({ kind: "intro", audio: audio("intro"), text: intro });
push({ kind: "url", audio: audio("url"), img: steps[0].img });
steps.forEach((s, i) => {
  const im = imgs[s.img];
  push({ kind: "step", n: i + 1, img: s.img, box: asBox(s.box, im), click: asPt(s.click), cap: s.cap || s.say || "",
    hold: Number(s.hold) > 30 ? Number(s.hold) / 1000 : Number(s.hold) || 0, audio: audio(String(i + 1).padStart(2, "0")) });
});
push({ kind: "end", hold: END });
const TOTAL = t;

// ---------- الصفحة ----------
const fontDir = join(HERE, "node_modules/@fontsource/ibm-plex-sans-arabic/files");
const font = (w, sub) => `file://${join(fontDir, `ibm-plex-sans-arabic-${sub}-${w}-normal.woff2`)}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DATA = {
  W, H, MOVE, TOTAL, steps: steps.length,
  imgs: Object.fromEntries(Object.entries(imgs).map(([k, v]) => [k, { src: `file://${v.file}`, w: v.w, h: v.h }])),
  segs: segs.map(({ audio: _a, ...s }) => s),
};

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Plex;font-weight:400;src:url(${font(400, "arabic")})}
@font-face{font-family:Plex;font-weight:700;src:url(${font(700, "arabic")})}
@font-face{font-family:Plex;font-weight:400;src:url(${font(400, "latin")});unicode-range:U+0000-00FF}
@font-face{font-family:Plex;font-weight:700;src:url(${font(700, "latin")});unicode-range:U+0000-00FF}
:root{--bg1:#06201f;--bg2:#0b3b36;--teal:#2dd4bf;--amber:#fbbf24;--ink:#ecfdf9;--muted:#9fc9c1}
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;font-family:Plex,sans-serif;color:var(--ink);background:var(--bg1)}
.stage{position:absolute;inset:0;background:radial-gradient(1200px 700px at 80% 10%,#0f5a52 0%,transparent 60%),radial-gradient(900px 600px at 10% 100%,#0a4a5c 0%,transparent 55%),linear-gradient(160deg,var(--bg1),var(--bg2))}
.grid{position:absolute;inset:-40px;background-image:radial-gradient(rgba(45,212,191,.16) 1.5px,transparent 1.6px);background-size:44px 44px}
.layer{position:absolute;inset:0;opacity:0}
/* بطاقة الأهمية */
.card{position:absolute;inset:150px 170px;display:flex;flex-direction:column;justify-content:center;gap:34px}
.kicker{align-self:flex-start;color:var(--bg1);background:var(--teal);font-weight:700;font-size:34px;padding:10px 30px;border-radius:99px}
.card h1{font-size:76px;line-height:1.25;font-weight:700}
.card p{font-size:46px;line-height:1.65;color:#d8f3ee;max-width:1500px}
.tag{align-self:flex-start;font-size:32px;font-weight:700;color:var(--amber);border:2px solid var(--amber);padding:8px 26px;border-radius:99px}
/* نافذة المتصفح */
.top{position:absolute;top:34px;right:60px;left:60px;height:70px;display:flex;align-items:center;gap:18px}
.pill{font-size:32px;font-weight:700;color:var(--bg1);background:var(--amber);padding:8px 26px;border-radius:99px;white-space:nowrap}
.ttl{font-size:34px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.prog{margin-inline-start:auto;display:flex;gap:8px}
.prog i{width:34px;height:8px;border-radius:9px;background:rgba(255,255,255,.18)} .prog i.on{background:var(--teal)}
.win{position:absolute;left:60px;width:1800px;top:122px;border-radius:18px;overflow:hidden;background:#fff;box-shadow:0 30px 80px rgba(0,0,0,.45),0 0 0 2px rgba(255,255,255,.12)}
.bar{height:54px;background:#e8f1ef;display:flex;align-items:center;gap:10px;padding:0 20px;direction:ltr}
.bar b{width:14px;height:14px;border-radius:50%;background:#f87171}.bar b:nth-child(2){background:#fbbf24}.bar b:nth-child(3){background:#4ade80}
.addr{margin-inline-start:18px;padding:6px 22px;border-radius:99px;background:#fff;color:#0f3b35;font-size:24px;font-weight:700;box-shadow:inset 0 0 0 2px #bfd8d2;transition:none}
.addr.hl{box-shadow:inset 0 0 0 3px var(--amber),0 0 0 6px rgba(251,191,36,.35)}
.vp{position:relative;overflow:hidden;background:#fff}
.shot{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
.spot{position:absolute;border-radius:14px;border:4px solid var(--teal);box-shadow:0 0 0 4000px rgba(3,22,21,.55),0 0 24px rgba(45,212,191,.7)}
.ring{position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;border:4px solid var(--amber)}
.cursor{position:absolute;width:44px;height:44px;margin:-4px 0 0 -6px;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}
.cap{position:absolute;bottom:30px;left:60px;right:60px;min-height:96px;display:flex;align-items:center;gap:22px;padding:14px 30px;border-radius:22px;background:rgba(4,28,26,.86);border:1.5px solid rgba(45,212,191,.4)}
.cap .n{flex:none;width:62px;height:62px;border-radius:50%;display:grid;place-items:center;background:var(--teal);color:var(--bg1);font-size:32px;font-weight:700}
.cap span{font-size:36px;line-height:1.45;font-weight:700}
.end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;text-align:center}
.end h2{font-size:84px;font-weight:700}.end p{font-size:42px;color:#d8f3ee}.brand{font-size:40px;font-weight:700;color:var(--muted)}.brand i{font-style:normal;color:var(--teal)}
</style></head><body><div class="stage"><div class="grid"></div>
<div class="layer" id="intro"><div class="card">
  <span class="kicker">لماذا تهمّ هذه المهارة في التعليم؟</span>
  <h1>${esc(lessonTitle)}</h1>
  <p>${esc(intro)}</p>
  <span class="tag">▶ عرض عملي خطوة بخطوة</span>
</div></div>
<div class="layer" id="demo">
  <div class="top"><span class="pill" id="pill">عرض عملي</span><span class="ttl">${esc(lessonTitle)}</span>
    <span class="prog">${steps.map(() => "<i></i>").join("")}</span></div>
  <div class="win"><div class="bar"><b></b><b></b><b></b><span class="addr" id="addr">${esc(url)}</span></div>
    <div class="vp" id="vp"><img class="shot" id="shotA"><img class="shot" id="shotB">
      <div class="spot" id="spot"></div><div class="ring" id="ring"></div>
      <svg class="cursor" id="cursor" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.8L4 20z" fill="#fff" stroke="#0b1f1d" stroke-width="1.4" stroke-linejoin="round"/></svg>
    </div></div>
  <div class="cap" id="cap"><span class="n" id="num">١</span><span id="capt"></span></div>
</div>
<div class="layer" id="end"><div class="end"><h2>دورك الآن ✋</h2><p>افتح الأداة ونفّذ الخطوات نفسها، ثم سلّم مهمة الدرس.</p>
  <div class="brand"><i>◆</i> منصة التدريب الذكي</div></div></div>
</div>
<script>
const D = ${JSON.stringify(DATA)};
const $ = (id) => document.getElementById(id);
const ar = (n) => String(n).replace(/\\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;
const VW = 1800;
// مقاس منطقة العرض من أول لقطة (بحد أقصى للارتفاع)
const first = D.imgs[D.segs.find((s) => s.img).img];
const S0 = Math.min(VW / first.w, 790 / first.h);
const VH = Math.round(first.h * S0);
$("vp").style.width = VW + "px"; $("vp").style.height = VH + "px";
for (const id of ["shotA", "shotB"]) $(id).style.width = first.w + "px";

function cam(seg) {
  const im = D.imgs[seg.img];
  const s0 = Math.min(VW / im.w, VH / im.h);
  if (!seg.box) return { s: s0, x: (VW - im.w * s0) / 2, y: 0 };
  const b = seg.box;
  let s = Math.min((0.72 * VW) / b.w, (0.72 * VH) / b.h);
  s = Math.max(s0, Math.min(s, s0 * 2.3));
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let x = VW / 2 - cx * s, y = VH / 2 - cy * s;
  x = Math.min(0, Math.max(VW - im.w * s, x)); y = Math.min(0, Math.max(VH - im.h * s, y));
  if (im.w * s < VW) x = (VW - im.w * s) / 2;
  return { s, x, y };
}
const segAt = (t) => D.segs.findIndex((s) => t >= s.start && t < s.end);

window.render = (t) => {
  let i = segAt(t); if (i < 0) i = D.segs.length - 1;
  const seg = D.segs[i];
  const fadeIn = (s, d = 0.45) => Math.min(1, Math.max(0, (t - s.start) / d));
  const fadeOut = (s, d = 0.4) => Math.min(1, Math.max(0, (s.end - t) / d));
  $("intro").style.opacity = seg.kind === "intro" ? Math.min(fadeIn(seg), fadeOut(seg)) : 0;
  $("end").style.opacity = seg.kind === "end" ? fadeIn(seg, 0.6) : 0;
  const demo = seg.kind === "url" || seg.kind === "step";
  const last = D.segs[D.segs.length - 1];
  $("demo").style.opacity = demo ? (seg.kind === "url" ? fadeIn(seg) : 1) : seg.kind === "end" ? 1 - fadeIn(seg, 0.6) : 0;
  if (!demo && seg.kind !== "end") return;
  const cur = demo ? seg : D.segs[i - 1];
  const prev = D.segs[D.segs.indexOf(cur) - 1];
  const local = t - cur.start;
  const k = prev && prev.img ? ease(local / D.MOVE) : 1;
  // الكاميرا
  const a = prev && prev.img ? cam(prev) : cam(cur), b = cam(cur);
  const c = { s: lerp(a.s, b.s, k), x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
  // تبديل اللقطة بتلاشٍ متقاطع
  const sameImg = !prev || !prev.img || prev.img === cur.img;
  const A = $("shotA"), B = $("shotB");
  B.src = D.imgs[cur.img].src;
  A.src = D.imgs[(sameImg ? cur : prev).img].src;
  const xf = sameImg ? 1 : Math.min(1, local / 0.4);
  B.style.opacity = xf; A.style.opacity = 1;
  for (const el of [A, B]) el.style.transform = "translate(" + c.x + "px," + c.y + "px) scale(" + c.s + ")";
  // التعتيم حول المنطقة بعد انتهاء الحركة
  const sp = $("spot");
  if (cur.box) {
    const o = Math.min(1, Math.max(0, (local - D.MOVE * 0.7) / 0.35));
    sp.style.opacity = o;
    sp.style.left = cur.box.x * c.s + c.x - 8 + "px"; sp.style.top = cur.box.y * c.s + c.y - 8 + "px";
    sp.style.width = cur.box.w * c.s + 16 + "px"; sp.style.height = cur.box.h * c.s + 16 + "px";
  } else sp.style.opacity = 0;
  // المؤشر المحاكى: ينتقل من آخر موضع نقر إلى الموضع الجديد ثم ينقر
  const segsBefore = D.segs.slice(0, D.segs.indexOf(cur)).filter((s) => s.click);
  const from = segsBefore.length ? segsBefore[segsBefore.length - 1] : null;
  const cu = $("cursor"), ring = $("ring");
  if (cur.click) {
    const p0 = from ? from.click : { x: cur.click.x + 260, y: cur.click.y + 180 };
    const m = ease((local - D.MOVE * 0.6) / 0.9);
    const px = lerp(p0.x, cur.click.x, m), py = lerp(p0.y, cur.click.y, m) - Math.sin(Math.PI * m) * 40;
    cu.style.opacity = 1;
    cu.style.left = px * c.s + c.x + "px"; cu.style.top = py * c.s + c.y + "px";
    const r = (local - D.MOVE * 0.6 - 1.0) / 0.7;
    ring.style.opacity = r > 0 && r < 1 ? 1 - r : 0;
    const sz = 20 + 70 * Math.max(0, Math.min(1, r));
    ring.style.width = ring.style.height = sz + "px"; ring.style.margin = -sz / 2 + "px 0 0 " + -sz / 2 + "px";
    ring.style.left = cur.click.x * c.s + c.x + "px"; ring.style.top = cur.click.y * c.s + c.y + "px";
    cu.style.transform = r > 0 && r < 0.25 ? "scale(.85)" : "none";
  } else { cu.style.opacity = 0; ring.style.opacity = 0; }
  // شريط العنوان والترجمة
  $("addr").classList.toggle("hl", cur.kind === "url");
  $("pill").textContent = cur.kind === "url" ? "نفتح الأداة" : "الخطوة " + ar(cur.n) + " من " + ar(D.steps);
  document.querySelectorAll(".prog i").forEach((el, j) => el.classList.toggle("on", cur.kind === "step" && j < cur.n));
  $("cap").style.display = cur.kind === "step" ? "flex" : "none";
  $("num").textContent = ar(cur.n || 0);
  $("capt").textContent = cur.cap || "";
  $("cap").style.opacity = Math.min(1, local / 0.4);
};
</script></body></html>`;

const HTML_FILE = join(build, "demo.html");
writeFileSync(HTML_FILE, html);
console.log(`${ID}: ${TOTAL.toFixed(1)} ث · ${steps.length} خطوات`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto(`file://${HTML_FILE}`);
await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]));
const draw = async (tt) => {
  await page.evaluate((x) => window.render(x), tt);
  await page.evaluate(() => Promise.all([...document.images].filter((i) => i.src).map((i) => i.decode().catch(() => {}))));
};

if (PREVIEW) {
  for (const tt of PREVIEW.split(",").map(Number)) {
    await draw(tt);
    await page.screenshot({ path: join(build, `preview-${tt}.jpg`), type: "jpeg", quality: 85 });
  }
  console.log("معاينة:", build);
  await browser.close();
  process.exit(0);
}

const silent = join(build, "silent.mp4");
const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", silent], { stdio: ["pipe", "inherit", "inherit"] });
const frames = Math.ceil(TOTAL * FPS);
for (let f = 0; f < frames; f++) {
  await draw(f / FPS);
  const buf = await page.screenshot({ type: "jpeg", quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (f % (FPS * 10) === 0) process.stdout.write(`\r  إطار ${f}/${frames}`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
// الغلاف: الخطوة الثانية بعد اكتمال التعتيم (أو بطاقة الأهمية إن لم تكن)
const posterSeg = segs.find((s) => s.kind === "step" && s.n === 2) || segs[0];
await draw(posterSeg.start + 2.2);
await page.screenshot({ path: `${OUT}-poster.jpg`, type: "jpeg", quality: 86 });
await browser.close();
console.log("\n  تم رسم الصورة");

// ---------- الصوت: التعليق في مواضعه + الموسيقى نفسها تنخفض تحت الصوت + مؤثر انتقال ----------
const voiced = segs.filter((s) => s.audio);
const music = resolve(HERE, "../skill-01/raw/music.wav");
const whoosh = resolve(HERE, "../skill-01/raw/whoosh.mp3");
const whooshAt = segs.filter((s) => s.kind !== "step" || s.n === 1).slice(1).map((s) => s.start);
const inputs = ["-i", silent, ...voiced.flatMap((s) => ["-i", s.audio.file]), "-stream_loop", "-1", "-i", music, ...whooshAt.flatMap(() => ["-i", whoosh])];
const mi = 1 + voiced.length;
const ms = (x) => Math.round(x * 1000);
const filter = [
  ...voiced.map((s, i) => `[${1 + i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${ms(s.start + LEAD)}|${ms(s.start + LEAD)}[v${i}]`),
  `${voiced.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voiced.length}:normalize=0:duration=longest,apad=whole_dur=${TOTAL},asplit=2[voice][key]`,
  `[${mi}:a]atrim=0:${TOTAL},volume=0.30,afade=t=in:d=1.2,afade=t=out:st=${TOTAL - 2.5}:d=2.5[mus]`,
  `[mus][key]sidechaincompress=threshold=0.03:ratio=7:attack=30:release=600[ducked]`,
  ...whooshAt.map((w, i) => `[${mi + 1 + i}:a]volume=0.22,adelay=${ms(Math.max(0, w - 0.25))}|${ms(Math.max(0, w - 0.25))}[w${i}]`),
  `[voice][ducked]${whooshAt.map((_, i) => `[w${i}]`).join("")}amix=inputs=${2 + whooshAt.length}:normalize=0:duration=first,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11[a]`,
].join(";");
execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", String(TOTAL), "-movflags", "+faststart", `${OUT}.mp4`], { stdio: "inherit" });

// ---------- الترجمة: نص كل مقطع موزّع على مدة تعليقه ----------
const fmt = (x) => {
  const m = Math.round(x * 1000);
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(m / 3600000))}:${p(Math.floor(m / 60000) % 60)}:${p(Math.floor(m / 1000) % 60)}.${p(m % 1000, 3)}`;
};
const chunk = (text) => {
  const out = [];
  let cur = [];
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    cur.push(w);
    const s = cur.join(" ");
    if ((/[.،:؛؟!]$/.test(w) && s.length > 25) || s.length > 62) { out.push(s); cur = []; }
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
};
const cues = [];
for (const s of voiced) {
  const text = s.kind === "intro" ? s.text : s.kind === "url" ? spec.urlSay || `نفتح الأداة من الرابط ${url}` : s.cap;
  const parts = chunk(text);
  const total = parts.reduce((n, p) => n + p.length, 0) || 1;
  let x = s.start + LEAD;
  for (const p of parts) {
    const d = (s.audio.dur * p.length) / total;
    cues.push([x, x + d, p]);
    x += d;
  }
}
writeFileSync(`${OUT}.ar.vtt`, "WEBVTT\n\n" + cues.map(([a, b, p], i) => `${i + 1}\n${fmt(a)} --> ${fmt(b)}\n${p}\n`).join("\n"));
console.log("تم:", `${OUT}.mp4`);
