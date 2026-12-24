// يُنتج فيديو «عرض عملي» من لقطات شاشة حقيقية وملف خطوات:
//   node render-demo.mjs ../demos/session-chatgpt skill-15__chatgpt-teacher
//
// المدخلات في مجلد الجلسة:
//   raw/<id>__steps.json   { intro, url, steps: [{ img, hold, box, click, cap }] }
//   raw/<img>              اللقطات الخام (مثل skill-15__chatgpt-teacher__01.jpg)
//   audio/<id>__intro.mp3, audio/<id>__url.mp3, audio/<id>__NN.mp3   تعليق كل مقطع (الصوت نفسه في فيديوهات المنصة)
//   خيارات الخطوة: zoom (تكبير أقوى للأرقام الصغيرة) وnote (بطاقة تعيد كتابة القيم الظاهرة بخط كبير)
//                  at (لحظة الضغط من التعليق: 0 = أوله، والمعتاد 0.72 لأن النقر يقود إلى اللقطة التالية؛ و0 لنقرة سبقت اللقطة)
//                  clickBox (الزر الذي يُضاء عند الضغط إن كان خارج box) وafter (لقطة تظهر بعد الضغط، بالمقاس نفسه)
//   cursor.json            مواضع المؤشر الحقيقي في اللقطات القديمة: يمحوه hide-cursor.py وتُستعمل النسخة النظيفة من clean/
//   blur.json              مناطق تُموَّه في كل اللقطات: { "default": [[x,y,w,h]...], "<id>": [...], "<img>": [...] }
// المخرجات في web/public/media/<skill>/:
//   lesson-<lesson>-demo.mp4 و‎-demo.ar.vtt و‎-demo-poster.jpg
//
// مدة كل خطوة على قدر تعليقها (ولا تقل عن hold). الكاميرا تقترب بسلاسة من منطقة box وتعتّم ما حولها،
// ونبضات عند موضع click. وإن كانت اللقطات بلا مؤشر (cursor: "hidden" في المقدمة أو SIM_CURSOR=1) يُرسم مؤشر يتحرك حركة طبيعية إليه ويضغط، وتقترب الكاميرا من مكان الضغط. الرسم حتمي إطاراً إطاراً كما في render-video.mjs.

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
if (!ID) throw new Error("الاستخدام: node render-demo.mjs <مجلد الجلسة> <skill-XX__lesson> [--say]");
const [SKILL, LESSON] = ID.split("__");
const OUT_DIR = resolve(HERE, "../../web/public/media", SKILL);
const OUT = join(OUT_DIR, `lesson-${LESSON}-demo`);
const FPS = Number(process.env.FPS || 25);
const PREVIEW = process.env.PREVIEW; // "3,20" صور عند ثوانٍ محددة بدل الفيديو، أو "clicks" صورة عند كل ضغطة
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

// ملف الخطوات (صيغة build_video.py): أول عنصر intro { skill, title, tool, why[] }، ثم خطوة الرابط (url)، ثم الخطوات
const all = JSON.parse(readFileSync(raw(`${ID}__steps.json`), "utf8"));
const intro = all.find((s) => s.intro)?.intro || all.find((s) => s.why && !s.img) || {};
const urlStep = all.find((s) => s.url && s.img);
const url = urlStep?.url || "";
const steps = all.filter((s) => s.img && s !== urlStep);
const skillJson = JSON.parse(readFileSync(resolve(HERE, `../${SKILL}/skill.json`), "utf8"));
const lessonTitle = intro.title || skillJson.lessons.find((l) => l.id === LESSON)?.title || LESSON;
const WHY = "لماذا تهمّ هذه المهارة في التعليم؟";
// نص التعليق لكل مقطع (يُستخدم لتوليد الصوت وللترجمة)
const introSay = `${WHY} ${(intro.why || []).join("، و")}.`;
// --say: نصوص التعليق لكل مقطع (لتوليد الصوت قبل الرسم)
if (process.argv[4] === "--say") {
  const say = { intro: introSay, url: urlStep?.cap || "" };
  steps.forEach((s, i) => (say[String(i + 1).padStart(2, "0")] = s.cap || s.say || ""));
  console.log(JSON.stringify(say, null, 1));
  process.exit(0);
}

const probe = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const size = (f) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f])
  .toString().trim().split(",").map(Number);

// ---------- التمويه: نسخ مموّهة من اللقطات قبل الرسم ----------
const blurCfg = existsSync(join(DIR, "blur.json")) ? JSON.parse(readFileSync(join(DIR, "blur.json"), "utf8")) : {};
const SIM = intro.cursor === "hidden" || process.env.SIM_CURSOR === "1";
const curCfg = SIM && existsSync(join(DIR, "cursor.json")) ? JSON.parse(readFileSync(join(DIR, "cursor.json"), "utf8")) : {};
const imgs = {};
for (const s of [urlStep, ...steps, ...steps.filter((x) => x.after).map((x) => ({ img: x.after }))].filter(Boolean)) {
  if (imgs[s.img]) continue;
  // لقطة قديمة فيها مؤشر حقيقي: نستعمل نسختها النظيفة حتى لا يظهر مؤشران
  const src = curCfg[s.img] ? join(DIR, "clean", s.img) : raw(s.img);
  if (!existsSync(src)) throw new Error(`لا توجد ${src}: شغّل python3 content/tools/hide-cursor.py`);
  const [iw, ih] = size(src);
  const regions = [...(blurCfg.default || []), ...(blurCfg[ID] || []), ...(blurCfg[s.img] || [])];
  const out = join(build, s.img.replace(/\.\w+$/, ".png"));
  if (regions.length) {
    // كل منطقة: قص ← تمويه قوي ← لصق في مكانها
    const parts = [];
    let last = "0:v";
    regions.forEach(([x, y, w, h], i) => {
      parts.push(`[0:v]crop=${w}:${h}:${x}:${y},gblur=sigma=14:steps=3[b${i}]`, `[${last}][b${i}]overlay=${x}:${y}[o${i}]`);
      last = `o${i}`;
    });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-filter_complex", parts.join(";"), "-map", `[${last}]`, out]);
  } else execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, out]);
  imgs[s.img] = { file: out, w: iw, h: ih };
}

// المربع بصيغة build_video.py: [x0,y0,x1,y1]
const asBox = (b) => (b ? { x: b[0], y: b[1], w: Math.max(b[2] - b[0], 10), h: Math.max(b[3] - b[1], 10) } : null);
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
  segs.push({ ...seg, say: seg.audio?.dur || 0, start: t, end: t + dur });
  t += dur;
};
push({ kind: "intro", audio: audio("intro"), text: introSay });
push({ kind: "url", audio: audio("url"), img: (urlStep || steps[0]).img, cap: urlStep?.cap || "", addr: url });
let curAddr = url;
steps.forEach((s, i) => {
  if (s.url) curAddr = s.url; // عنوان الأداة يتبع الخطوة عند الانتقال إلى أداة أخرى
  push({ kind: "step", n: i + 1, addr: curAddr, img: s.img, box: asBox(s.box), click: asPt(s.click), cap: s.cap || s.say || "", after: s.after || "", at: s.at ?? 0.72, clickBox: asBox(s.clickBox), note: s.note || "", zoom: Number(s.zoom) || 0,
    hold: Number(s.hold) || 0, audio: audio(String(i + 1).padStart(2, "0")) });
});
push({ kind: "end", hold: END });
const TOTAL = t;

// ---------- الصفحة ----------
const fontDir = join(HERE, "node_modules/@fontsource/ibm-plex-sans-arabic/files");
const font = (w, sub) => `file://${join(fontDir, `ibm-plex-sans-arabic-${sub}-${w}-normal.woff2`)}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DATA = {
  W, H, MOVE, TOTAL, steps: steps.length,
  // اللقطات بلا مؤشر (cursor: "hidden" في عنصر المقدمة، أو SIM_CURSOR=1): نرسم مؤشراً يتحرك طبيعياً إلى موضع النقر
  sim: SIM, LEAD,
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
.card{position:absolute;inset:90px 150px;display:flex;flex-direction:column;justify-content:center;gap:22px}
.sk{font-size:32px;font-weight:700;color:var(--amber)} .tool{font-size:30px;color:var(--muted);direction:ltr;align-self:flex-end}
.why{margin-top:14px;padding:30px 40px;border-radius:28px;background:rgba(255,255,255,.07);border:1.5px solid rgba(45,212,191,.35);display:flex;flex-direction:column;gap:20px}
.why ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:16px}
.why li{font-size:40px;line-height:1.45;display:flex;gap:18px;align-items:baseline}
.why li::before{content:"";flex:none;width:16px;height:16px;border-radius:50%;background:var(--teal);transform:translateY(-6px)}
.kicker{align-self:flex-start;color:var(--bg1);background:var(--teal);font-weight:700;font-size:34px;padding:10px 30px;border-radius:99px}
.card h1{font-size:70px;line-height:1.25;font-weight:700}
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
.cursor{position:absolute;width:44px;height:44px;margin:-4px 0 0 -6px;transform-origin:6px 4px;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}
/* بطاقة القيم: تعيد كتابة أرقام اللقطة الصغيرة بخط كبير (note في الخطوة) */
.note{position:absolute;top:22px;left:50%;transform:translateX(-50%);padding:10px 34px;border-radius:18px;background:var(--amber);color:var(--bg1);font-size:42px;font-weight:700;white-space:nowrap;box-shadow:0 10px 30px rgba(0,0,0,.4);opacity:0}
.cap{position:absolute;bottom:30px;left:60px;right:60px;min-height:96px;display:flex;align-items:center;gap:22px;padding:14px 30px;border-radius:22px;background:rgba(4,28,26,.86);border:1.5px solid rgba(45,212,191,.4)}
.cap .n{flex:none;width:62px;height:62px;border-radius:50%;display:grid;place-items:center;background:var(--teal);color:var(--bg1);font-size:32px;font-weight:700}
.cap span{font-size:36px;line-height:1.45;font-weight:700}
.end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;text-align:center}
.end h2{font-size:84px;font-weight:700}.end p{font-size:42px;color:#d8f3ee}.brand{font-size:40px;font-weight:700;color:var(--muted)}.brand i{font-style:normal;color:var(--teal)}
</style></head><body><div class="stage"><div class="grid"></div>
<div class="layer" id="intro"><div class="card">
  <span class="sk">${esc(intro.skill || "")}</span>
  <h1>${esc(lessonTitle)}</h1>
  <span class="tool">${esc(String(intro.tool || "").replace(/\s+/g, " "))}</span>
  <div class="why"><span class="kicker">${WHY}</span>
    <ul>${(intro.why || []).map((w, i) => `<li data-i="${i}">${esc(w)}</li>`).join("")}</ul></div>
  <span class="tag">▶ عرض عملي خطوة بخطوة</span>
</div></div>
<div class="layer" id="demo">
  <div class="top"><span class="pill" id="pill">عرض عملي</span><span class="ttl">${esc(lessonTitle)}</span>
    <span class="prog">${steps.map(() => "<i></i>").join("")}</span></div>
  <div class="win"><div class="bar"><b></b><b></b><b></b><span class="addr" id="addr">${esc(url)}</span></div>
    <div class="vp" id="vp"><img class="shot" id="shotA"><img class="shot" id="shotB">
      <div class="spot" id="spot"></div><div class="note" id="note"></div><div class="ring" id="ring"></div>
      <div class="cursor" id="cursor" style="opacity:0"><svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M4 2.5v17.2l4.6-4.3 2.9 6.6 3.1-1.4-2.9-6.5h6.4z" fill="#fff" stroke="#0b1f1c" stroke-width="1.6" stroke-linejoin="round"/></svg></div>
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
  // منطقة الكاميرا: المربع مع موضع النقر، ولا تقل عن حد أدنى حتى لا يضيع السياق
  let x0 = seg.box.x, y0 = seg.box.y, x1 = x0 + seg.box.w, y1 = y0 + seg.box.h;
  if (seg.click) { x0 = Math.min(x0, seg.click.x - 40); y0 = Math.min(y0, seg.click.y - 40); x1 = Math.max(x1, seg.click.x + 40); y1 = Math.max(y1, seg.click.y + 40); }
  // zoom في الخطوة: تكبير أقوى من السقف المعتاد لقراءة أرقام صغيرة
  const MINW = seg.zoom ? 0 : im.w * 0.42, MINH = seg.zoom ? 0 : im.h * 0.42;
  if (x1 - x0 < MINW) { const m = (x0 + x1) / 2; x0 = m - MINW / 2; x1 = m + MINW / 2; }
  if (y1 - y0 < MINH) { const m = (y0 + y1) / 2; y0 = m - MINH / 2; y1 = m + MINH / 2; }
  const b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  let s = Math.min((0.8 * VW) / b.w, (0.8 * VH) / b.h);
  // المقاس يُقرأ من اللقطة نفسها؛ وسقف التكبير المطلق 2.8 حتى لا تتشوّه اللقطات الصغيرة (مثل 800×450)
  s = Math.max(s0, seg.zoom ? Math.min(s, seg.zoom) : Math.min(s, s0 * 2.3, 2.8));
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let x = VW / 2 - cx * s, y = VH / 2 - cy * s;
  x = Math.min(0, Math.max(VW - im.w * s, x)); y = Math.min(0, Math.max(VH - im.h * s, y));
  if (im.w * s < VW) x = (VW - im.w * s) / 2;
  return { s, x, y };
}
// ---------- المؤشر المحاكى ----------
// يبدأ من موضع النقر السابق (أو من نقطة دخول طبيعية)، ويتحرك على قوس خفيف بتسارع ثم تباطؤ،
// يتجاوز الهدف قليلاً ثم يستقر، ثم يضغط؛ والكاميرا تقترب قليلاً من موضع الضغط ثم تعود قبل الخطوة التالية.
const stepsOnly = D.segs.filter((x) => x.kind === "step" || x.kind === "url");
function fromPt(seg) {
  // من موضع النقرة السابقة إن كانت في الخطوة التي قبلها مباشرة، وإلا من نقطة قريبة أسفل الهدف
  const p = stepsOnly[stepsOnly.indexOf(seg) - 1], im = D.imgs[seg.img];
  const at = p && p.click && D.imgs[p.img].w === im.w ? p.click : null;
  if (at) return at;
  const c = seg.click || { x: im.w * 0.5, y: im.h * 0.6 };
  return { x: c.x + im.w * (c.x > im.w / 2 ? -0.16 : 0.16), y: Math.min(im.h * 0.95, c.y + im.h * 0.22) };
}
function timing(seg) {
  const a = fromPt(seg), b = seg.click;
  const dist = b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  const tr = Math.min(1.3, Math.max(0.7, 0.55 + dist / 900));
  // لحظة الضغط: عند موضعها من التعليق (at)، ولا تسبق وصول المؤشر ولا تلاصق نهاية الخطوة
  const min = D.MOVE * 0.55 + tr + 0.12;
  const tc = Math.max(min, Math.min(D.LEAD + seg.say * (seg.at ?? 0.72), seg.end - seg.start - 1.7));
  return { a, b, t0: tc - tr - 0.12, tr, tc };
}
const easeOut = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
function cursorAt(seg, local) {
  if (!D.sim || !seg.img) return null;
  const T = timing(seg);
  if (!T.b) return null; // خطوة بلا نقر: لا مؤشر، حتى لا يبدو أنه يشير إلى شيء
  const u = (local - T.t0) / T.tr;
  if (u <= 0) return { ...T.a, press: 1 };
  // قوس خفيف عمودي على خط الحركة (كحركة اليد)، وتجاوز بسيط في آخره
  const k = u >= 1 ? 1 : ease(u);
  const over = u > 0.82 && u < 1.25 ? Math.sin(((u - 0.82) / 0.43) * Math.PI) * 0.025 : 0;
  const dx = T.b.x - T.a.x, dy = T.b.y - T.a.y, L = Math.hypot(dx, dy) || 1;
  const arc = Math.sin(Math.PI * k) * Math.min(60, L * 0.12);
  const x = T.a.x + dx * (k + over) + (-dy / L) * arc, y = T.a.y + dy * (k + over) + (dx / L) * arc;
  const pc = (local - T.tc) / 0.28;
  const press = pc > 0 && pc < 1 ? 1 - Math.sin(pc * Math.PI) * 0.18 : 1;
  return { x, y, press };
}
function push(seg, local, c) {
  // تقريب خفيف (حتى 12٪) حول موضع الضغط، يعود قبل نهاية الخطوة لتتصل الحركة بالخطوة التالية
  if (!D.sim || !seg.click) return c;
  const T = timing(seg), dur = seg.end - seg.start;
  const inK = easeOut((local - (T.tc - 0.35)) / 0.7), outK = easeOut((local - (dur - 0.9)) / 0.8);
  const m = 1 + 0.12 * Math.max(0, inK - outK);
  const sx = seg.click.x * c.s + c.x, sy = seg.click.y * c.s + c.y;
  return { s: c.s * m, x: sx - seg.click.x * c.s * m, y: sy - seg.click.y * c.s * m };
}
function spotBox(seg, local) {
  const b = seg.box, k = seg.click;
  if (!b || !k || (k.x >= b.x && k.x <= b.x + b.w && k.y >= b.y && k.y <= b.y + b.h)) return b;
  const t = seg.clickBox || { x: k.x - 42, y: k.y - 20, w: 84, h: 40 }, T = timing(seg);
  // نقرة سبقت اللقطة (at صغير): نضيء الزر أولاً ثم ننتقل إلى المنطقة؛ وإلا فالمنطقة أولاً ثم الزر
  const m = seg.at < 0.2 ? 1 - ease((local - T.tc - 0.9) / 0.6) : ease((local - (T.tc - 0.9)) / 0.6);
  return { x: lerp(b.x, t.x, m), y: lerp(b.y, t.y, m), w: lerp(b.w, t.w, m), h: lerp(b.h, t.h, m) };
}
const segAt = (t) => D.segs.findIndex((s) => t >= s.start && t < s.end);

window.render = (t) => {
  let i = segAt(t); if (i < 0) i = D.segs.length - 1;
  const seg = D.segs[i];
  const fadeIn = (s, d = 0.45) => Math.min(1, Math.max(0, (t - s.start) / d));
  const fadeOut = (s, d = 0.4) => Math.min(1, Math.max(0, (s.end - t) / d));
  $("intro").style.opacity = seg.kind === "intro" ? Math.min(fadeIn(seg), fadeOut(seg)) : 0;
  if (seg.kind === "intro") document.querySelectorAll(".why li").forEach((li, j, arr) => {
    const at = seg.start + 1.6 + ((seg.end - seg.start - 2.6) * j) / arr.length;
    const k = Math.min(1, Math.max(0, (t - at) / 0.5));
    li.style.opacity = k; li.style.transform = "translateY(" + (1 - k) * 20 + "px)";
  });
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
  const a = prev && prev.img ? push(prev, prev.end - prev.start, cam(prev)) : cam(cur), b = cam(cur);
  const c = push(cur, local, { s: lerp(a.s, b.s, k), x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
  // تبديل اللقطة بتلاشٍ متقاطع
  const A = $("shotA"), B = $("shotB");
  const pressed = cur.after && cur.click ? local - timing(cur).tc - 0.25 : -1;
  const pImg = pressed > 0 ? cur.img : prev && prev.img ? prev.after || prev.img : cur.img;
  const cImg = pressed > 0 ? cur.after : cur.img;
  B.src = D.imgs[cImg].src; B.style.width = D.imgs[cImg].w + "px";
  A.src = D.imgs[pImg].src; A.style.width = D.imgs[pImg].w + "px";
  const xf = pImg === cImg ? 1 : Math.min(1, (pressed > 0 ? pressed : local) / 0.4);
  B.style.opacity = xf; A.style.opacity = 1;
  for (const el of [A, B]) el.style.transform = "translate(" + c.x + "px," + c.y + "px) scale(" + c.s + ")";
  // التعتيم حول المنطقة بعد انتهاء الحركة
  // وإن كان الزر خارج المنطقة المضاءة ينتقل الإطار إليه عند الضغط، فلا يقع الضغط في منطقة معتمة
  const sp = $("spot");
  const box = spotBox(cur, local);
  if (box) {
    const o = Math.min(1, Math.max(0, (local - D.MOVE * 0.7) / 0.35));
    sp.style.opacity = o;
    sp.style.left = box.x * c.s + c.x - 8 + "px"; sp.style.top = box.y * c.s + c.y - 8 + "px";
    sp.style.width = box.w * c.s + 16 + "px"; sp.style.height = box.h * c.s + 16 + "px";
  } else sp.style.opacity = 0;
  $("note").textContent = cur.note || "";
  $("note").style.opacity = cur.note ? Math.min(1, Math.max(0, (local - D.MOVE) / 0.35)) : 0;
  // موضع النقر: نبضتان متتاليتان بعد استقرار الكاميرا (المؤشر الحقيقي ظاهر في اللقطة نفسها)
  const ring = $("ring");
  if (cur.click) {
    const r0 = (local - (D.sim ? timing(cur).tc : D.MOVE + 0.2)) / 0.8;
    const r = r0 > 1 && r0 < 2.2 ? r0 - 1.2 : r0;
    const on = r > 0 && r < 1;
    ring.style.opacity = on ? 1 - r * 0.85 : 0;
    const sz = 24 + 80 * Math.max(0, Math.min(1, r));
    ring.style.width = ring.style.height = sz + "px"; ring.style.margin = -sz / 2 + "px 0 0 " + -sz / 2 + "px";
    ring.style.left = cur.click.x * c.s + c.x + "px"; ring.style.top = cur.click.y * c.s + c.y + "px";
  } else ring.style.opacity = 0;
  const cu = $("cursor"), p = demo ? cursorAt(cur, local) : null;
  if (p) {
    const pc = prev && prev.click && cur.click && prev.kind === "step"; // متصل بنقرة الخطوة السابقة: يبقى ظاهراً
    cu.style.opacity = cur.kind === "url" ? 0 : pc ? 1 : Math.min(1, Math.max(0, (local - Math.max(0, timing(cur).t0 - 0.4)) / 0.3));
    cu.style.left = p.x * c.s + c.x + "px"; cu.style.top = p.y * c.s + c.y + "px";
    cu.style.transform = "scale(" + p.press + ")";
  } else cu.style.opacity = 0;
  // شريط العنوان والترجمة
  $("addr").classList.toggle("hl", cur.kind === "url");
  if (cur.addr && $("addr").textContent !== cur.addr) $("addr").textContent = cur.addr;
  $("pill").textContent = cur.kind === "url" ? "نفتح الأداة" : "الخطوة " + ar(cur.n) + " من " + ar(D.steps);
  document.querySelectorAll(".prog i").forEach((el, j) => el.classList.toggle("on", cur.kind === "step" && j < cur.n));
  $("cap").style.display = cur.cap ? "flex" : "none";
  $("num").style.display = cur.kind === "step" ? "grid" : "none";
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
  // PREVIEW=clicks: صورة عند لحظة كل ضغطة (لمراجعة مواضع النقر)
  const times = PREVIEW === "clicks"
    ? await page.evaluate(() => D.segs.filter((x) => x.kind === "step" && x.click).map((x) => [`click-${x.n}`, x.start + timing(x).tc + 0.3]))
    : PREVIEW.split(",").map((x) => [x, Number(x)]);
  for (const [name, tt] of times) {
    await draw(tt);
    await page.screenshot({ path: join(build, `preview-${name}.jpg`), type: "jpeg", quality: 85 });
  }
  console.log("معاينة:", build);
  await browser.close();
  process.exit(0);
}

const silent = join(build, "silent.mp4");
// REUSE_SILENT=1: إعادة مزج الصوت فقط من الصورة المرسومة سابقاً
for (const f of ["music.wav", "whoosh.mp3"]) if (!existsSync(resolve(HERE, "../skill-01/raw", f))) { console.error(`✗ ينقص content/skill-01/raw/${f} (غير محفوظ في المستودع): أعده قبل الرسم`); process.exit(1); }
if (!process.env.REUSE_SILENT || !existsSync(silent)) {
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
}
await browser.close();
console.log("\n  تم رسم الصورة");

// ---------- الصوت: التعليق في مواضعه + الموسيقى نفسها تنخفض تحت الصوت + مؤثر انتقال ----------
const voiced = segs.filter((s) => s.audio);
const sayFile = join(DIR, "audio", `${ID}__say.json`);
const SAY = existsSync(sayFile) ? JSON.parse(readFileSync(sayFile, "utf8")) : {};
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
  // النص المنطوق (audio/<id>__say.json) إن وُجد، وإلا نص الخطوة
  const key = s.kind === "intro" ? "intro" : s.kind === "url" ? "url" : String(s.n).padStart(2, "0");
  const text = SAY[key] || (s.kind === "intro" ? s.text : s.cap);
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
