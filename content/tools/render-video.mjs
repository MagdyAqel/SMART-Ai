// يُنتج فيديو إنفوجرافيك متحرك لمهارة من ملف video.json:
//   node render-video.mjs ../skill-01
//
// المدخلات في مجلد المهارة:
//   video.json            المشاهد ونوع كل مشهد وبياناته
//   raw/narration.mp3     التعليق الصوتي
//   raw/words.json        توقيت كل كلمة (من التفريغ الصوتي) لمزامنة المشاهد والترجمة
//   raw/music.wav, raw/whoosh.mp3, raw/*.jpg
// مشاهد اللقطات: focus إطار يضيء منطقة (بلا مؤشر)، وclick {x,y} بالنسبة المئوية = مركز الزر الحقيقي: عنده فقط يُرسم المؤشر ويضغط.
//   لا تضع click على نص أو جدول. راجع المواضع قبل التوليد: PREVIEW=clicks (صورة عند كل ضغطة في raw/_build).
//   raw/shots/cursor.json: مواضع المؤشر الحقيقي في اللقطات القديمة، يمحوه hide-cursor.py إلى raw/shots/clean/.
// المخرجات في web/public/media/<skill>/:
//   intro-video.mp4, intro-video.ar.vtt, poster.jpg
//
// الرسم حتمي: نوقف كل الحركات ونضبط زمنها إطاراً إطاراً، فلا تتأثر الجودة بسرعة الجهاز.

import { spawn, execFileSync } from "node:child_process";
import { statSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const HERE = fileURLToPath(new URL(".", import.meta.url));
const SKILL_DIR = resolve(process.argv[2] || "../skill-01");
const SKILL = basename(SKILL_DIR);
// الفيديو الثاني لكل مهارة (الشرح التطبيقي): node render-video.mjs ../skill-04 tutorial
const NAME = process.argv[3] || "intro";
const IS_INTRO = NAME === "intro";
const RAW = (f) => join(SKILL_DIR, "raw", IS_INTRO ? f : `${NAME}-${f}`);
const OUT_DIR = resolve(HERE, "../../web/public/media", SKILL);
const FPS = Number(process.env.FPS || 25);
const W = 1920;
const H = 1080;
const LEAD_IN = 1.4; // ثوانٍ قبل بدء التعليق (افتتاحية)
const TAIL = 3.0; // ثوانٍ بعد انتهاء التعليق (خاتمة)
const PREVIEW = process.env.PREVIEW; // "12,40" لعرض صور عند ثوانٍ محددة بدل الفيديو كاملاً

const spec = JSON.parse(readFileSync(join(SKILL_DIR, IS_INTRO ? "video.json" : `${NAME}.json`), "utf8"));
const words = JSON.parse(readFileSync(RAW("words.json"), "utf8"));
const narrationPath = RAW("narration.mp3");
const narrationDur = Number(
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", narrationPath]).toString(),
);
const TOTAL = LEAD_IN + narrationDur + TAIL;

// ---------- مزامنة المشاهد مع الكلمات ----------

const norm = (s) =>
  String(s)
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const W_ = words.filter((w) => norm(w.text)).map((w) => ({ ...w, n: norm(w.text) }));

/** أول موضع (بعد from) تتطابق فيه الكلمات التالية مع بداية العبارة. */
function findPhrase(phrase, from = 0) {
  const target = norm(phrase).split(" ").slice(0, 3);
  for (let i = from; i < W_.length; i++) {
    if (target.every((t, k) => W_[i + k] && (W_[i + k].n === t || W_[i + k].n.includes(t) || t.includes(W_[i + k].n)))) return i;
  }
  return -1;
}

let cursor = 0;
const scenes = spec.scenes.map((s0) => {
  // صورة غير موجودة بعد (مثل صور ChatGPT المنتظرة): يُعرض المشهد بخلفية التصميم
  const s = s0.image && !existsSync(join(SKILL_DIR, "raw", s0.image)) ? { ...s0, image: null } : s0;
  const idx = findPhrase(s.text, cursor);
  if (idx < 0) throw new Error(`لم أجد بداية المشهد ${s.id} في التفريغ`);
  cursor = idx + 1;
  return { ...s, wordIndex: idx, speechStart: W_[idx].start };
});
scenes.forEach((s, i) => {
  s.start = i === 0 ? 0 : LEAD_IN + s.speechStart - 0.35;
  const next = scenes[i + 1];
  s.end = next ? LEAD_IN + next.speechStart - 0.35 : TOTAL;
  s.lastWord = next ? next.wordIndex - 1 : W_.length - 1;
});

/** زمن نطق كلمة مفتاحية داخل المشهد (مطلق)، أو نسبة من مدة المشهد. */
function cue(scene, key, fallbackRatio = 0.2) {
  if (typeof key === "number") return scene.start + (scene.end - scene.start) * key;
  const i = findPhrase(key, scene.wordIndex);
  if (i >= 0 && i <= scene.lastWord + 2) return LEAD_IN + W_[i].start - 0.15;
  console.warn(`  ! لم أجد «${key}» في المشهد ${scene.id}، أستخدم نسبة تقريبية`);
  return scene.start + (scene.end - scene.start) * fallbackRatio;
}

// ---------- الأصول ----------

const fontDir = join(HERE, "node_modules/@fontsource/ibm-plex-sans-arabic/files");
const font = (w, subset) => `file://${join(fontDir, `ibm-plex-sans-arabic-${subset}-${w}-normal.woff2`)}`;
const icon = (name) =>
  readFileSync(join(HERE, "node_modules/lucide-static/icons", `${name}.svg`), "utf8")
    .replace(/<!--.*?-->/gs, "")
    .replace(/width="24"/, 'width="100%"')
    .replace(/height="24"/, 'height="100%"')
    .replace(/<(path|circle|rect|line|polyline|polygon|ellipse)\b/g, '<$1 pathLength="1"');
const img = (f) => `file://${join(SKILL_DIR, "raw", f)}`;
// لقطات الشاشة الحقيقية: raw/shots/<اسم>؛ إن لم تُرفع بعد يُرسم المشهد التوضيحي المعتاد
// تُحسَّن اللقطة قبل الإدراج: دقة مضاعفة بخوارزمية lanczos وزيادة حدة الحروف، فتبقى النصوص واضحة عند التكبير
const shotFile = (s) => shotSrc(s.shot);
// لقطات قديمة فيها مؤشر حقيقي (raw/shots/cursor.json): نستعمل نسختها النظيفة من clean/ حتى لا يظهر مؤشران
const curFile = join(SKILL_DIR, "raw", "shots", "cursor.json");
const curCfg = existsSync(curFile) ? JSON.parse(readFileSync(curFile, "utf8")) : {};
const shotSrc = (name) => {
  const src = name && join(SKILL_DIR, "raw", "shots", ...(curCfg[name] ? ["clean"] : []), name);
  if (src && curCfg[name] && !existsSync(src)) throw new Error(`لا توجد ${src}: شغّل python3 content/tools/hide-cursor.py`);
  if (!src || !existsSync(src)) return "";
  const dir = join(SKILL_DIR, "raw", "_build", "shots");
  const out = join(dir, name.replace(/\.\w+$/, "") + "@2x.png");
  // تُعاد المعالجة إذا استُبدلت اللقطة الأصلية (نسخة أحدث بدقة أعلى مثلاً)
  if (!existsSync(out) || statSync(out).mtimeMs < statSync(src).mtimeMs) {
    mkdirSync(dir, { recursive: true });
    // اللقطة الصغيرة تُضاعف، والكبيرة (1200 بكسل فأكثر) تُزاد حدّتها فقط
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-vf",
      "scale='if(lt(iw,1200),iw*2,iw)':-1:flags=lanczos,unsharp=5:5:0.6:5:5:0", out]);
  }
  return `file://${out}`;
};
// نسبة عرض اللقطة إلى ارتفاعها، لتُعرض كاملة دون قص ويقع إطار الإبراز على موضعه بدقة
const shotRatio = (name) => {
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0",
    join(SKILL_DIR, "raw", "shots", name)], { encoding: "utf8" }).trim().split(",").map(Number);
  return (out[0] / out[1]).toFixed(4);
};
// طبقات اللقطات في مشهد: shots[] (متتالية، لكل لقطة at توقيتها) أو shot واحدة. المفقود منها يُتجاوز.
const shotLayers = (s) => {
  const list = (s.shots || (s.shot ? [{ shot: s.shot, focus: s.focus, focusAt: s.focusAt, click: s.click, caption: s.caption }] : []))
    .filter((L) => shotSrc(L.shot));
  const layers = list.map((L, i) => ({ ...L, src: shotSrc(L.shot), ratio: shotRatio(L.shot),
    t0: i === 0 ? s.start + 0.35 : cue(s, L.at ?? (i / list.length), i / list.length) }));
  layers.forEach((L, i) => (L.t1 = layers[i + 1] ? layers[i + 1].t0 : s.end));
  return layers;
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const at = (t) => `style="--d:${t.toFixed(2)}s"`;

// ---------- روابط المواقع (ديسمبر 2026: طلب صاحب المشروع) ----------
// كل مشهد نافذة لأداة معروفة يُظهر رابطها في شريط العنوان وبجانب عنوان المشهد قبل شرح اللقطة،
// وكل بطاقة عنوانها اسم أداة تُظهر رابطها. الترتيب مهم: الأدق أولاً. يمكن تجاوزه بالحقل url في المشهد (null لإخفائه).
const SITES = [
  [/Gemini Notebook|NotebookLM|دفتر Gemini|الاستوديو|الملخّص الصوتي|الملخص الصوتي/i, "notebooklm.google.com"],
  [/مستندات Google|Google Docs/i, "docs.google.com"],
  [/PowerPoint/i, "office.com"],
  [/Reading Progress|Reading Coach/i, "teams.microsoft.com"],
  [/Storybook/i, "gemini.google.com"],
  [/Gemini|جيميناي/i, "gemini.google.com"],
  [/ChatGPT|\bGPTs?\b|\bDots?\b/i, "chatgpt.com"],
  [/Copilot/i, "copilot.microsoft.com"],
  [/Microsoft Learn/i, "learn.microsoft.com"],
  [/Consensus/i, "consensus.app"],
  [/Semantic Scholar/i, "semanticscholar.org"],
  [/SciSpace/i, "scispace.com"],
  [/Scite/i, "scite.ai"],
  [/Google Scholar/i, "scholar.google.com"],
  [/MagicSchool/i, "magicschool.ai"],
  [/Khanmigo|Khan Academy|خانميغو/i, "khanmigo.ai"],
  [/Claude/i, "claude.ai"],
  [/Canva/i, "canva.com"],
  [/Google Forms/i, "forms.google.com"],
  [/منصة التدريب الذكي/, "magdyaqel.github.io/SMART-Ai"],
];
const siteOf = (text) => (SITES.find(([re]) => re.test(String(text || ""))) || [])[1] || null;
const sceneUrl = (s) => (s.url !== undefined ? s.url : siteOf(s.window));
const urlPill = (u, d) => (u ? `<div class="url-pill in" ${at(d)}><i>${icon("link")}</i><b>${esc(u)}</b></div>` : "");
// لحظة ذكر الموقع في التعليق: اسم الأداة أو نطاقها أو كلمة «الرابط/الموقع» داخل المشهد؛ وإلا بعد ظهور النافذة بقليل.
// يمكن تحديدها يدوياً بالحقل urlAt (عبارة من التعليق أو نسبة من مدة المشهد).
function urlCue(s, u) {
  if (s.urlAt !== undefined) return cue(s, s.urlAt, 0.1);
  const re = (SITES.find(([, d]) => d === u) || [])[0];
  const label = u.split(".")[0].toLowerCase();
  for (let i = s.wordIndex; i <= s.lastWord && i < W_.length; i++) {
    const w = W_[i].text;
    if ((re && re.test(w)) || w.toLowerCase().includes(label) || /^(ال)?(رابط|موقع)/.test(W_[i].n)) {
      const t = LEAD_IN + W_[i].start - 0.1;
      if (t > s.start + 0.6) return t;
    }
  }
  return s.start + 1.1;
}
// مؤشر فأرة محاكى (اللقطات نفسها بلا مؤشر)
const CURSOR_SVG = `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M4 2.5v17.2l4.6-4.3 2.9 6.6 3.1-1.4-2.9-6.5h6.4z" fill="#fff" stroke="#0b1f1c" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

// ---------- قوالب المشاهد ----------

const templates = {
  hook(s) {
    return `
      ${s.image ? `<div class="photo kb" style="background-image:url('${img(s.image)}');--d:${s.start}s;--len:${s.end - s.start + 1}s"></div>
      <div class="shade"></div>` : ""}
      <div class="hook">
        <div class="kicker in" ${at(s.start + 0.5)}>${esc(s.kicker)}</div>
        <h1 class="in" ${at(s.start + 0.9)}>${esc(s.title)}</h1>
        <p class="in" ${at(cue(s, s.subtitleAt, 0.75))}>${esc(s.subtitle)}</p>
        ${s.credit ? `<div class="credit in" ${at(cue(s, s.creditAt, 0.85))}>${s.logo ? `<img src="${img(s.logo)}" alt="" />` : ""}<span>${esc(s.credit)}</span></div>` : ""}
      </div>`;
  },
  definition(s) {
    return `
      <div class="center col">
        <div class="badge pop" ${at(s.start + 0.3)}>${icon(s.icon)}</div>
        <h2 class="term in" ${at(s.start + 0.5)}>${esc(s.term)}</h2>
        <p class="def in" ${at(s.start + 1.1)}>${esc(s.definition)}</p>
        ${
          s.chips
            ? `<div class="chips">${s.chips
                .map((c) => `<div class="chip pop" ${at(cue(s, c.at, 0.3))}><i>${icon(c.icon)}</i>${esc(c.label)}</div>`)
                .join("")}</div>`
            : ""
        }
        ${
          s.branch
            ? `<div class="branch in" ${at(cue(s, s.branch.at, 0.55))}>
                <div class="branch-title"><i>${icon("sparkles")}</i>${esc(s.branch.title)}</div>
                <div class="chips small">${s.branch.items
                  .map((c) => `<div class="chip alt pop" ${at(cue(s, c.at, 0.7))}><i>${icon(c.icon)}</i>${esc(c.label)}</div>`)
                  .join("")}</div>
              </div>`
            : ""
        }
      </div>`;
  },
  tokens(s) {
    const t0 = cue(s, s.buildAt, 0.35);
    const span = Math.max(4, cue(s, s.doneAt, 0.85) - t0);
    const step = span / s.sentence.length;
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon("brain")}</i>${esc(s.title)}</h2>
        <div class="corpus in" ${at(s.start + 0.8)}>${Array.from({ length: 36 }, (_, i) => `<span style="--k:${i}"></span>`).join("")}</div>
        <div class="sentence">${s.sentence
          .map((w, i) => `<span class="word ${i === s.sentence.length - 1 ? "last" : ""} pop" ${at(t0 + i * step)}>${esc(w)}</span>`)
          .join("")}<span class="caret" ${at(t0)}></span></div>
        <div class="candidates in" ${at(t0 + step * (s.sentence.length - 2))}>
          <div class="cand-title">الكلمة التالية الأنسب؟</div>
          ${s.candidates
            .map(
              (c, i) => `<div class="cand ${i === 0 ? "best" : ""}"><span>${esc(c.word)}</span><b class="grow-x" style="--d:${(
                t0 + step * (s.sentence.length - 2) + 0.3 + i * 0.15
              ).toFixed(2)}s;--w:${c.p}%"></b><em>${c.p}%</em></div>`,
            )
            .join("")}
        </div>
      </div>`;
  },
  cards(s) {
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon(s.icon)}</i>${esc(s.title)}</h2>
        <div class="cards ${s.cards.length > 3 ? "many" : ""}">${s.cards
          .map(
            (c) => `<div class="card pop ${c.tone || ""}" ${at(cue(s, c.at, 0.3))}>
              <div class="card-icon">${icon(c.icon)}</div><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p>${
                (c.url !== undefined ? c.url : siteOf(c.title)) ? `<div class="card-url">${icon("link")}<span>${esc(c.url !== undefined ? c.url : siteOf(c.title))}</span></div>` : ""
              }</div>`,
          )
          .join("")}</div>
      </div>`;
  },
  pillars(s) {
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon("target")}</i>${esc(s.title)}</h2>
        <div class="pillars">${s.pillars
          .map(
            (p, i) => `<div class="pillar pop" style="--c:${p.color};--d:${cue(s, p.at, 0.15 + i * 0.16).toFixed(2)}s">
              <div class="p-num">${i + 1}</div><div class="p-icon">${icon(p.icon)}</div>
              <h3>${esc(p.name)}</h3><p>${esc(p.example)}</p></div>`,
          )
          .join("")}</div>
      </div>`;
  },
  compare(s) {
    const strongAt = cue(s, s.strong.at, 0.35);
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon("scale")}</i>${esc(s.title)}</h2>
        <div class="compare">
          <div class="pcard weak pop" ${at(cue(s, s.weak.at, 0.12))}>
            <div class="pc-head"><i>${icon("x")}</i>${esc(s.weak.label)}</div>
            <p class="prompt">«${esc(s.weak.text)}»</p>
          </div>
          <div class="pcard strong pop" ${at(strongAt)}>
            <div class="pc-head"><i>${icon("check")}</i>${esc(s.strong.label)}</div>
            <p class="prompt">«${s.strong.parts
              .map((p, i) => `<span class="seg hl" style="--c:${p.color};--d:${(strongAt + 0.6 + i * 1.6).toFixed(2)}s">${esc(p.text)}</span>`)
              .join(" ")}»</p>
            <div class="legend">${s.strong.parts
              .filter((p) => p.tag)
              .map((p, i) => `<span class="fade" style="--c:${p.color};--d:${(strongAt + 0.6 + i * 1.6).toFixed(2)}s">${esc(p.tag)}</span>`)
              .join("")}</div>
          </div>
        </div>
        <div class="moral in" ${at(cue(s, s.moralAt, 0.85))}>${esc(s.moral)}</div>
      </div>`;
  },
  steps(s) {
    const items = s.steps.map((st, i) => ({ ...st, t: cue(s, st.at, 0.15 + i * (0.75 / s.steps.length)) }));
    const first = items[0].t;
    const last = items.at(-1).t;
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon(s.icon || "list-checks")}</i>${esc(s.title)}</h2>
        <div class="flow" style="--n:${items.length}">
          <div class="flow-line"><b style="--d:${first.toFixed(2)}s;--len:${Math.max(0.5, last - first + 0.6).toFixed(2)}s"></b></div>
          ${items
            .map(
              (st, i) => `<div class="fstep pop" style="--d:${st.t.toFixed(2)}s;--c:${st.color || "#2dd4bf"}">
                <div class="fnum">${i + 1}</div>
                <div class="ficon">${icon(st.icon)}</div>
                <h3>${esc(st.title)}</h3><p>${esc(st.text)}</p>
              </div>`,
            )
            .join("")}
        </div>
      </div>`;
  },
  screen(s) {
    // نافذة مساعد ذكي: يُكتب الأمر حرفاً حرفاً ثم تظهر الإجابة سطراً سطراً
    const typeAt = s.prompt ? cue(s, s.typeAt ?? 0.18, 0.18) : s.start;
    const chars = [...(s.prompt || "")];
    const typeLen = Math.min(chars.length * 0.045, Math.max(2, (s.end - typeAt) * 0.4));
    const outAt = cue(s, s.outputAt ?? 0.55, 0.55);
    const outs = s.output || [];
    const outStep = outs.length ? Math.min(1.6, Math.max(0.5, (s.end - outAt - 1.5) / outs.length)) : 0;
    return `
      <div class="tut${shotLayers(s).length ? " has-shot" : ""}">
        <aside class="tut-side">
          <div class="tut-num pop" ${at(s.start + 0.2)}>${esc(s.stepLabel || s.step)}</div>
          <div class="tut-icon pop" ${at(s.start + 0.5)}>${icon(s.icon || "sparkles")}</div>
          <h2 class="in" ${at(s.start + 0.6)}>${esc(s.title)}</h2>
          ${s.tip ? `<p class="in" ${at(s.start + 1.1)}>${esc(s.tip)}</p>` : ""}
          ${urlPill(sceneUrl(s), s.start + 0.8)}
        </aside>
        <div class="win in" ${at(s.start + 0.35)}>
          <div class="win-bar"><span></span><span></span><span></span>${
            sceneUrl(s)
              ? `<div class="addr addr-hl" style="--d:${urlCue(s, sceneUrl(s)).toFixed(2)}s"><i>${icon("lock")}</i>${esc(sceneUrl(s))}<b class="addr-ring"></b></div><em class="win-label">${esc(s.window || "")}</em>`
              : `<em>${esc(s.window || "مساعد الذكاء الاصطناعي")}</em>`
          }</div>
          ${
            shotLayers(s).length
              ? // لقطات شاشة حقيقية متتالية: كل لقطة تظهر عند ذكر خطوتها، مع تقريب بطيء وإطار يبرز الجزء المهم
                `<div class="shot">${shotLayers(s)
                  .map((L, li, all) => {
                    const fz = L.focus;
                    const zoom = fz ? Math.max(1.06, Math.min(1.6, 80 / fz.w)).toFixed(2) : 1.1;
                    let fAt = L.focusAt ? cue(s, L.focusAt, 0.4) : L.t0 + 1;
                    // المؤشر: يظهر بعد ظهور اللقطة، ينتقل إلى موضع النقر (click) ثم ينقر، وبعدها يُرسم الإطار.
                    // بلا click لا مؤشر ولا نقر، بل إطار فقط: كان النقر في مركز الإطار يقع على جدول أو نص لا يُضغط (24 ديسمبر 2026)
                    const tgt = fz && L.click ? L.click : null;
                    const prevT = (li > 0 && all[li - 1].click) || null;
                    const from = prevT || { x: tgt ? (tgt.x > 50 ? tgt.x - 30 : tgt.x + 30) : 50, y: tgt ? Math.min(92, tgt.y + 30) : 80 };
                    const appear = L.t0 + 0.45;
                    if (fz) fAt = Math.max(fAt, appear + 1.1);
                    const mv = Math.min(1.0, Math.max(0.55, fAt - 0.2 - appear - 0.25));
                    const mv0 = fAt - 0.2 - mv;
                    const cursorHtml = tgt
                      ? `<div class="cur" style="--d:${appear.toFixed(2)}s;--m0:${mv0.toFixed(2)}s;--mv:${mv.toFixed(2)}s;--c:${(fAt - 0.2).toFixed(2)}s;--sx:${from.x}%;--sy:${from.y}%;--ex:${tgt.x}%;--ey:${tgt.y}%">${CURSOR_SVG}</div><div class="click-ring" style="--c:${(fAt - 0.15).toFixed(2)}s;left:${tgt.x}%;top:${tgt.y}%"></div><div class="click-ring r2" style="--c:${(fAt + 0.15).toFixed(2)}s;left:${tgt.x}%;top:${tgt.y}%"></div>`
                      : "";
                    return `<div class="shot-layer fade" style="--d:${L.t0.toFixed(2)}s"><div class="shot-inner" style="--z:${zoom};--ar:${L.ratio};--d:${L.t0.toFixed(2)}s;--len:${(L.t1 - L.t0).toFixed(2)}s;--fx:${((fz ? fz.x + fz.w / 2 : 50) / 100).toFixed(3)};--fy:${((fz ? fz.y + fz.h / 2 : 50) / 100).toFixed(3)}"><img class="shot-img" src="${L.src}" />${
                      fz ? `<div class="shot-focus" style="--d:${fAt.toFixed(2)}s;left:${fz.x}%;top:${fz.y}%;width:${fz.w}%;height:${fz.h}%"></div>` : ""
                    }${cursorHtml}</div>${L.caption ? `<div class="shot-cap in" ${at(Math.max(L.t0 + 0.3, fAt + 0.3))}>${esc(L.caption)}</div>` : ""}</div>`;
                  })
                  .join("")}</div>
        </div>
      </div>`
              : ""
          }${shotLayers(s).length ? "" : `
          <div class="win-body">
            ${
              s.prompt
                ? `<div class="msg user fade" ${at(typeAt - 0.2)}><i>${icon("user")}</i><p>${chars
                    .map((c, k) => `<span class="ch" style="--d:${(typeAt + (k / chars.length) * typeLen).toFixed(2)}s">${esc(c)}</span>`)
                    .join("")}</p></div>`
                : ""
            }
            ${
              outs.length
                ? `<div class="msg bot fade" ${at(outAt - 0.3)}><i>${icon(s.botIcon || "sparkles")}</i><div class="out">${outs
                    .map((o, k) => {
                      const o2 = typeof o === "string" ? { text: o } : o;
                      const t = outAt + k * outStep;
                      const mark = o2.mark
                        ? `<b class="mark ${o2.mark} pop" ${at(cue(s, o2.markAt ?? 0.85, 0.85) + k * 0.25)}>${icon(o2.mark === "ok" ? "check" : o2.mark === "fix" ? "x" : "pencil")}</b>`
                        : "";
                      return `<div class="oline ${o2.head ? "head" : ""} in" ${at(t)}>${mark}<span>${esc(o2.text)}</span></div>`;
                    })
                    .join("")}</div></div>`
                : ""
            }
          </div>
          <div class="win-input"><span>${s.prompt ? "" : esc(s.inputHint || "")}</span><b>${icon("send")}</b></div>
        </div>
      </div>`}`;
  },
  nested(s) {
    // دوائر متداخلة: الأكبر في الخارج، وكل طبقة تظهر عند نطق اسمها، مع شرح قصير بجانبها
    const L = s.layers.map((l, i) => ({ ...l, t: cue(s, l.at, 0.15 + i * 0.18) }));
    const n = L.length;
    return `
      <div class="nest-wrap">
        <div class="nest-stage">${L.map(
          (l, i) => `<div class="nest pop" style="--d:${l.t.toFixed(2)}s;--c:${l.color};--k:${i};--n:${n}"><span>${esc(l.name)}</span></div>`,
        ).join("")}</div>
        <div class="nest-side">
          <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon(s.icon || "layers")}</i>${esc(s.title)}</h2>
          ${L.map(
            (l) => `<div class="nest-note in" style="--d:${(l.t + 0.2).toFixed(2)}s;--c:${l.color}"><b>${esc(l.name)}</b><span>${esc(l.text)}</span></div>`,
          ).join("")}
        </div>
      </div>`;
  },
  checklist(s) {
    return `
      <div class="center col">
        <h2 class="title in" ${at(s.start + 0.3)}><i class="ti">${icon(s.icon || "list-checks")}</i>${esc(s.title)}</h2>
        <div class="checks">${s.items
          .map(
            (it, i) => `<div class="check pop" ${at(cue(s, it.at, 0.15 + i * (0.75 / s.items.length)))}>
              <b>${icon("check")}</b><span>${esc(it.text)}</span></div>`,
          )
          .join("")}</div>
      </div>`;
  },
  closing(s) {
    return `
      ${s.image ? `<div class="photo kb dim" style="background-image:url('${img(s.image)}');--d:${s.start}s;--len:${s.end - s.start + 1}s"></div><div class="shade"></div>` : ""}
      <div class="center col">
        <h2 class="big in" ${at(s.start + 0.4)}>${esc(s.title)}</h2>
        <div class="steps">${s.steps
          .map(
            (st, i) => `${i ? `<div class="arrow in" ${at(cue(s, st.at, 0.5 + i * 0.12) - 0.2)}>←</div>` : ""}
            <div class="step pop" ${at(cue(s, st.at, 0.5 + i * 0.12))}><i>${icon(st.icon)}</i><span>${esc(st.label)}</span></div>`,
          )
          .join("")}</div>
        ${s.credit ? `<div class="credit end in" ${at(cue(s, s.creditAt, 0.7))}>${s.logo ? `<img src="${img(s.logo)}" alt="" />` : ""}<span>${esc(s.credit)}</span></div>` : ""}
        <div class="brand-end in" ${at(TOTAL - 2.6)}><span class="logo">◆</span> منصة التدريب الذكي</div>
      </div>`;
  },
};

function sceneHtml(s, i) {
  const fadeOut = i === scenes.length - 1 ? TOTAL + 10 : s.end - 0.35;
  return `<section class="scene t-${s.type}" style="--in:${s.start.toFixed(2)}s;--out:${fadeOut.toFixed(2)}s">${templates[s.type](s)}</section>`;
}

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Plex;font-weight:400;src:url(${font(400, "arabic")})}
@font-face{font-family:Plex;font-weight:500;src:url(${font(500, "arabic")})}
@font-face{font-family:Plex;font-weight:700;src:url(${font(700, "arabic")})}
@font-face{font-family:Plex;font-weight:400;src:url(${font(400, "latin")});unicode-range:U+0000-00FF}
@font-face{font-family:Plex;font-weight:700;src:url(${font(700, "latin")});unicode-range:U+0000-00FF}
:root{--bg1:#06201f;--bg2:#0b3b36;--teal:#2dd4bf;--amber:#fbbf24;--coral:#f87171;--green:#4ade80;--ink:#ecfdf9;--muted:#9fc9c1}
*{box-sizing:border-box;margin:0}
*,*::before,*::after{animation-play-state:paused!important}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:var(--bg1);font-family:Plex,sans-serif;color:var(--ink)}
.stage{position:relative;width:${W}px;height:${H}px;overflow:hidden;
  background:radial-gradient(1200px 700px at 80% 10%,#0f5a52 0%,transparent 60%),radial-gradient(900px 600px at 10% 100%,#0a4a5c 0%,transparent 55%),linear-gradient(160deg,var(--bg1),var(--bg2))}
.grid{position:absolute;inset:-40px;background-image:radial-gradient(rgba(45,212,191,.18) 1.5px,transparent 1.6px);background-size:44px 44px;
  animation:drift ${TOTAL}s linear both}
@keyframes drift{to{transform:translate(-44px,-88px)}}
.scene{position:absolute;inset:0;opacity:0;animation:sIn .5s ease var(--in) both,sOut .45s ease var(--out) forwards}
@keyframes sIn{from{opacity:0}to{opacity:1}} @keyframes sOut{from{opacity:1}to{opacity:0}}
.in{opacity:0;animation:fadeUp .7s cubic-bezier(.2,.8,.2,1) var(--d) both}
@keyframes fadeUp{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
.pop{opacity:0;animation:pop .6s cubic-bezier(.3,1.5,.5,1) var(--d) both}
@keyframes pop{from{opacity:0;transform:scale(.82) translateY(16px)}to{opacity:1;transform:none}}
.fade{opacity:0;animation:fade .5s ease var(--d) both} @keyframes fade{to{opacity:1}}
.kb{animation:kb var(--len) linear var(--d) both} @keyframes kb{from{transform:scale(1.02)}to{transform:scale(1.14) translateX(-30px)}}
.photo{position:absolute;inset:0;background-size:cover;background-position:center;filter:saturate(1.05)}
.photo.dim{filter:saturate(.8) brightness(.75)}
.shade{position:absolute;inset:0;background:linear-gradient(270deg,rgba(4,28,26,.92) 0%,rgba(4,28,26,.75) 42%,rgba(4,28,26,.15) 75%)}
.t-closing .shade{background:rgba(4,28,26,.72)}
.center{position:absolute;inset:120px 140px 110px;display:flex;align-items:center;justify-content:center}
.col{flex-direction:column;gap:34px;text-align:center}
svg{display:block}
/* إعداد (اسم المؤلف مع الشعار) */
.credit{display:inline-flex;align-items:center;gap:22px;margin-top:34px;padding:16px 30px 16px 26px;border-radius:24px;background:rgba(255,255,255,.1);border:1.5px solid rgba(255,255,255,.25);font-size:40px;font-weight:700;color:#fff}
.credit img{height:78px;width:auto;background:#fff;border-radius:16px;padding:6px}
.credit.end{margin-top:10px;font-size:44px}
/* hook */
.hook{position:absolute;right:150px;top:50%;transform:translateY(-50%);width:880px}
.kicker{display:inline-block;color:var(--bg1);background:var(--teal);font-weight:700;font-size:30px;padding:8px 26px;border-radius:99px;margin-bottom:28px}
.hook h1{font-size:104px;font-weight:700;line-height:1.15;margin-bottom:26px;text-shadow:0 4px 30px rgba(0,0,0,.4)}
.hook p{font-size:46px;line-height:1.5;color:#d8f3ee}
/* headings */
.title{font-size:68px;font-weight:700;display:flex;align-items:center;gap:22px}
.ti{width:72px;height:72px;color:var(--teal);display:inline-block}
.big{font-size:84px;font-weight:700;line-height:1.3;max-width:1400px}
.badge{width:132px;height:132px;padding:30px;border-radius:36px;background:rgba(45,212,191,.14);border:2px solid rgba(45,212,191,.5);color:var(--teal)}
.term{font-size:96px;font-weight:700;background:linear-gradient(90deg,var(--teal),#a7f3d0);-webkit-background-clip:text;color:transparent;padding-bottom:6px}
.def{font-size:44px;line-height:1.6;max-width:1350px;color:#d7efea}
.chips{display:flex;gap:24px;justify-content:center;flex-wrap:wrap}
.chip{display:flex;align-items:center;gap:14px;font-size:38px;font-weight:500;padding:16px 32px;border-radius:22px;background:rgba(255,255,255,.07);border:1.5px solid rgba(255,255,255,.18)}
.chip i{width:42px;height:42px;color:var(--teal)}
.chips.small .chip{font-size:34px;padding:12px 26px}
.chip.alt i{color:var(--amber)}
.branch{display:flex;flex-direction:column;gap:20px;align-items:center;padding:26px 40px;border-radius:30px;border:2px dashed rgba(251,191,36,.55);background:rgba(251,191,36,.06)}
.branch-title{display:flex;gap:14px;align-items:center;font-size:42px;font-weight:700;color:var(--amber)}
.branch-title i{width:44px;height:44px}
/* tokens */
.corpus{display:grid;grid-template-columns:repeat(18,1fr);gap:10px;width:900px;opacity:.9}
.corpus span{height:12px;border-radius:6px;background:rgba(159,201,193,.25)}
.corpus span:nth-child(3n){background:rgba(45,212,191,.35)} .corpus span:nth-child(5n){width:60%}
.sentence{display:flex;flex-wrap:wrap;gap:18px;justify-content:center;font-size:64px;font-weight:700;min-height:100px;align-items:center;max-width:1500px}
.word{padding:6px 22px;border-radius:16px;background:rgba(255,255,255,.08)}
.word.last{background:var(--teal);color:var(--bg1)}
.caret{width:6px;height:70px;background:var(--teal);opacity:0;animation:blink 1s steps(2) var(--d) 40 both}
@keyframes blink{0%{opacity:1}50%{opacity:0}}
.candidates{width:760px;padding:26px 34px;border-radius:26px;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.15);text-align:right}
.cand-title{font-size:32px;color:var(--muted);margin-bottom:14px}
.cand{display:grid;grid-template-columns:200px 1fr 90px;align-items:center;gap:18px;font-size:38px;margin:10px 0}
.cand b{height:20px;border-radius:10px;background:rgba(159,201,193,.45);width:var(--w);transform-origin:right;animation:growX .9s ease var(--d) both}
.cand.best b{background:var(--teal)} .cand.best span{color:var(--teal);font-weight:700}
.cand em{font-style:normal;color:var(--muted);font-size:32px}
@keyframes growX{from{transform:scaleX(0)}to{transform:scaleX(1)}}
/* cards */
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:40px;width:1560px}
.card{padding:44px 38px;border-radius:32px;background:rgba(255,255,255,.07);border:2px solid rgba(255,255,255,.14);text-align:right}
.card-icon{width:84px;height:84px;padding:18px;border-radius:24px;background:rgba(248,113,113,.15);color:var(--coral);margin-bottom:24px}
.card.amber .card-icon{background:rgba(251,191,36,.15);color:var(--amber)}
.card.teal .card-icon{background:rgba(45,212,191,.15);color:var(--teal)}
.card h3{font-size:46px;margin-bottom:12px} .card p{font-size:34px;line-height:1.55;color:#cfe8e3}
/* pillars */
.pillars{display:grid;grid-template-columns:repeat(5,1fr);gap:26px;width:1660px}
.pillar{position:relative;padding:40px 22px 34px;border-radius:30px;background:rgba(255,255,255,.06);border:2px solid color-mix(in srgb,var(--c) 70%,transparent);text-align:center}
.pillar::after{content:"";position:absolute;inset:-2px;border-radius:30px;box-shadow:0 0 0 6px color-mix(in srgb,var(--c) 40%,transparent);opacity:0;animation:glow 1.6s ease var(--d) both}
@keyframes glow{0%{opacity:0}25%{opacity:1}100%{opacity:0}}
.p-num{position:absolute;top:-26px;right:50%;transform:translateX(50%);width:52px;height:52px;border-radius:50%;background:var(--c);color:var(--bg1);font-weight:700;font-size:30px;display:grid;place-items:center}
.p-icon{width:74px;height:74px;margin:6px auto 16px;color:var(--c)}
.pillar h3{font-size:46px;color:var(--c);margin-bottom:12px} .pillar p{font-size:28px;line-height:1.5;color:#d4ece7}
/* compare */
.compare{display:grid;grid-template-columns:1fr 1.7fr;gap:44px;width:1640px;align-items:stretch}
.pcard{padding:36px 40px;border-radius:30px;text-align:right;background:rgba(255,255,255,.06);border:2px solid}
.pcard.weak{border-color:rgba(248,113,113,.6)} .pcard.strong{border-color:rgba(74,222,128,.6)}
.pc-head{display:flex;align-items:center;gap:14px;font-size:36px;font-weight:700;margin-bottom:20px}
.pc-head i{width:46px;height:46px;padding:6px;border-radius:50%}
.weak .pc-head{color:var(--coral)} .weak .pc-head i{background:rgba(248,113,113,.2)}
.strong .pc-head{color:var(--green)} .strong .pc-head i{background:rgba(74,222,128,.2)}
.prompt{font-size:38px;line-height:1.75}
.seg{border-radius:10px;padding:2px 6px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.hl{animation:hl .6s ease var(--d) both} @keyframes hl{from{background:transparent}to{background:color-mix(in srgb,var(--c) 32%,transparent)}}
.legend{display:flex;gap:14px;flex-wrap:wrap;margin-top:22px}
.legend span{font-size:26px;padding:6px 16px;border-radius:99px;background:color-mix(in srgb,var(--c) 30%,transparent);border:1.5px solid var(--c)}
.moral{font-size:48px;font-weight:700;color:var(--amber)}
/* closing */
.steps{display:flex;align-items:center;gap:26px}
.step{display:flex;align-items:center;gap:16px;font-size:42px;font-weight:700;padding:22px 36px;border-radius:24px;background:rgba(45,212,191,.16);border:2px solid rgba(45,212,191,.6)}
.step i{width:50px;height:50px;color:var(--teal)}
.arrow{font-size:56px;color:var(--teal)}
.brand-end{font-size:40px;font-weight:700;color:var(--muted);margin-top:20px} .logo{color:var(--teal)}
/* رموز متحركة: ترسم نفسها ثم تطفو بهدوء */
.scene svg [pathLength]{stroke-dasharray:1;stroke-dashoffset:1;animation:draw 1.1s cubic-bezier(.6,.1,.3,1) calc(var(--d, 0s) + .2s) both}
@keyframes draw{to{stroke-dashoffset:0}}
.card-icon,.p-icon,.ficon{animation:floaty 3.2s ease-in-out calc(var(--d, 0s) + 1.3s) infinite both}
.badge.pop{animation:pop .6s cubic-bezier(.3,1.5,.5,1) var(--d) both,floaty 3.2s ease-in-out calc(var(--d) + 1.3s) infinite}
@keyframes floaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
.ti svg{animation:spinIn .9s cubic-bezier(.3,1.4,.5,1) var(--d, 0s) both}
@keyframes spinIn{from{transform:rotate(-90deg) scale(.4);opacity:0}to{transform:none;opacity:1}}
/* steps */
.flow{position:relative;display:grid;grid-template-columns:repeat(var(--n),1fr);gap:26px;width:1660px;padding-top:30px}
.flow-line{position:absolute;top:66px;left:calc(100% / (2 * var(--n)));right:calc(100% / (2 * var(--n)));height:6px;border-radius:6px;background:rgba(255,255,255,.12)}
.flow-line b{display:block;height:100%;border-radius:inherit;background:linear-gradient(270deg,var(--teal),var(--amber));transform-origin:right;animation:growX var(--len) linear var(--d) both}
.fstep{position:relative;z-index:1;text-align:center;padding:0 10px}
.fnum{width:72px;height:72px;margin:0 auto 18px;border-radius:50%;display:grid;place-items:center;font-size:36px;font-weight:700;color:var(--bg1);background:var(--c);box-shadow:0 0 0 10px rgba(6,32,31,.9),0 0 30px color-mix(in srgb,var(--c) 60%,transparent)}
.ficon{width:76px;height:76px;margin:0 auto 14px;padding:16px;border-radius:22px;color:var(--c);background:color-mix(in srgb,var(--c) 15%,transparent);border:2px solid color-mix(in srgb,var(--c) 45%,transparent)}
.fstep h3{font-size:40px;margin-bottom:10px;color:var(--c)}
.fstep p{font-size:28px;line-height:1.5;color:#d4ece7}
/* screen: شرح تطبيقي */
.tut{position:absolute;inset:130px 110px 90px;display:grid;grid-template-columns:520px 1fr;gap:56px;align-items:center}
.tut-side{text-align:right}
/* مع لقطة شاشة حقيقية: نافذة أوسع وعمود جانبي أضيق ليكبر نص اللقطة */
.tut.has-shot{inset:118px 64px 64px;grid-template-columns:330px 1fr;gap:40px}
.tut.has-shot .tut-side h2{font-size:46px}.tut.has-shot .tut-side p{font-size:28px}
.tut.has-shot .win{max-height:none}
.tut-num{display:inline-block;font-size:34px;font-weight:700;color:var(--bg1);background:var(--amber);padding:8px 26px;border-radius:99px;margin-bottom:26px}
.tut-icon{width:96px;height:96px;padding:20px;border-radius:28px;color:var(--teal);background:rgba(45,212,191,.14);border:2px solid rgba(45,212,191,.5);margin-bottom:24px;animation:pop .6s cubic-bezier(.3,1.5,.5,1) var(--d) both,floaty 3.2s ease-in-out calc(var(--d) + 1.3s) infinite}
.tut-side h2{font-size:58px;font-weight:700;line-height:1.3;margin-bottom:18px}
.tut-side p{font-size:34px;line-height:1.6;color:#cfe8e3}
.win{height:100%;max-height:800px;display:flex;flex-direction:column;border-radius:28px;overflow:hidden;background:#f6faf9;color:#13312e;box-shadow:0 30px 80px rgba(0,0,0,.45);border:2px solid rgba(255,255,255,.25)}
.win-bar{display:flex;align-items:center;gap:10px;padding:16px 24px;background:#e3efec;direction:ltr}
.win-bar span{width:16px;height:16px;border-radius:50%;background:#f87171} .win-bar span:nth-child(2){background:#fbbf24} .win-bar span:nth-child(3){background:#4ade80}
.win-bar em{font-style:normal;margin:0 auto;font-size:24px;color:#4b6b66;direction:rtl}
.addr{display:flex;align-items:center;gap:10px;margin-inline-start:18px;flex:0 1 auto;min-width:420px;padding:8px 22px;border-radius:999px;background:#fff;color:#0f3b35;font-size:26px;font-weight:700;direction:ltr;box-shadow:inset 0 0 0 2px #bfd8d2}
.addr i{display:inline-flex;width:24px;height:24px;color:#0f9d8a} .addr i svg{width:24px;height:24px}
.win-bar em.win-label{margin:0 0 0 auto;font-size:22px}
.url-pill{display:inline-flex;align-items:center;gap:12px;margin-top:22px;padding:12px 24px;border-radius:999px;background:#fbbf24;color:#1b1206;font-size:34px;font-weight:700;direction:ltr}
.url-pill i{display:inline-flex;width:34px;height:34px} .url-pill i svg{width:34px;height:34px}
.card-url{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:14px;font-size:28px;font-weight:700;color:#fbbf24;direction:ltr}
.card-url svg{width:28px;height:28px}
.cards.many .card-url{font-size:24px;margin-top:8px}
.shot{position:relative;flex:1;overflow:hidden;background:#e9eeec;container-type:size}
/* تكبير حقيقي (لا تحجيم صورة مسطّحة): يتغير حجم اللقطة فعلاً في كل إطار، مع بقاء الجزء المُبرز في مكانه */
@property --zz{syntax:"<number>";inherits:false;initial-value:1}
.shot-layer{position:absolute;inset:0;background:#e9eeec}
.shot-inner{position:absolute;--w0:min(100cqw,calc(100cqh * var(--ar)));--h0:calc(var(--w0) / var(--ar));
  width:calc(var(--w0) * var(--zz));height:calc(var(--h0) * var(--zz));
  left:calc((100cqw - var(--w0)) / 2 + var(--fx) * var(--w0) * (1 - var(--zz)));
  top:calc((100cqh - var(--h0)) / 2 + var(--fy) * var(--h0) * (1 - var(--zz)));
  animation:shotZoom var(--len) ease-in-out var(--d) both}
.shot-img{position:absolute;inset:0;width:100%;height:100%;display:block}
@keyframes shotZoom{0%,35%{--zz:1}70%,100%{--zz:var(--z)}}
.shot-focus{position:absolute;border:4px solid #fbbf24;border-radius:14px;box-shadow:0 0 0 2000px rgba(8,20,18,.38),0 0 28px rgba(251,191,36,.7);opacity:0;animation:focusIn .55s cubic-bezier(.2,.8,.2,1) var(--d) both,focusPulse 1.1s ease-in-out calc(var(--d) + .55s) 2}
@keyframes focusIn{from{opacity:0;transform:scale(1.18)}to{opacity:1;transform:none}}
@keyframes focusPulse{0%,100%{box-shadow:0 0 0 2000px rgba(8,20,18,.38),0 0 28px rgba(251,191,36,.7)}50%{box-shadow:0 0 0 2000px rgba(8,20,18,.38),0 0 0 10px rgba(251,191,36,.35),0 0 46px rgba(251,191,36,.95)}}
/* مؤشر الفأرة: يظهر، ثم ينتقل بسلاسة إلى الهدف، ثم ينقر (ينضغط قليلاً) مع حلقتين متسعتين */
.cur{position:absolute;width:46px;height:46px;margin:-3px 0 0 -9px;z-index:3;filter:drop-shadow(0 4px 6px rgba(0,0,0,.45));left:var(--sx);top:var(--sy);opacity:0;
  animation:fade .35s ease var(--d) both,curMove var(--mv) cubic-bezier(.45,0,.2,1) var(--m0) both,curClick .3s ease var(--c) both}
@keyframes curMove{from{left:var(--sx);top:var(--sy)}to{left:var(--ex);top:var(--ey)}}
@keyframes curClick{0%,100%{transform:none}45%{transform:scale(.8)}}
.click-ring{position:absolute;z-index:2;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:5px solid #fbbf24;opacity:0;animation:ring .75s ease-out var(--c) both}
.click-ring.r2{border-color:#fff}
@keyframes ring{0%{opacity:1;transform:scale(.4)}100%{opacity:0;transform:scale(4.2)}}
/* إبراز شريط العنوان عند ذكر الموقع */
.addr-hl{position:relative;animation:addrHl 2.6s ease var(--d) both}
@keyframes addrHl{0%{box-shadow:inset 0 0 0 2px #bfd8d2}12%,80%{box-shadow:inset 0 0 0 3px #fbbf24,0 0 0 7px rgba(251,191,36,.38),0 0 26px rgba(251,191,36,.75);background:#fffbea}100%{box-shadow:inset 0 0 0 3px #fbbf24,0 0 0 3px rgba(251,191,36,.25)}}
.addr-ring{position:absolute;inset:-6px;border-radius:999px;border:4px solid #fbbf24;opacity:0;animation:addrRing 1.2s ease-out var(--d) 2}
@keyframes addrRing{0%{opacity:.95;transform:scale(1)}100%{opacity:0;transform:scale(1.12,1.6)}}
.shot-cap{position:absolute;bottom:18px;inset-inline:18px;background:rgba(8,20,18,.86);color:#fff;font-size:26px;font-weight:600;padding:12px 18px;border-radius:12px;text-align:center}
.win-body{flex:1;padding:30px 34px;display:flex;flex-direction:column;gap:24px;overflow:hidden}
.msg{display:flex;gap:18px;align-items:flex-start}
.msg>i{flex:none;width:58px;height:58px;padding:13px;border-radius:50%;color:#fff;background:#0f766e}
.msg.bot>i{background:linear-gradient(135deg,#0d9488,#f59e0b)}
.msg.user p{font-size:36px;line-height:1.65;padding:18px 26px;border-radius:22px 6px 22px 22px;background:#d9f2ee;max-width:1000px}
.ch{opacity:0;animation:fade .05s linear var(--d) both}
.out{flex:1;padding:18px 26px;border-radius:6px 22px 22px 22px;background:#fff;border:1.5px solid #d6e6e2}
.oline{display:flex;align-items:center;gap:16px;font-size:35px;line-height:1.55;padding:7px 0}
.oline.head{font-weight:700;color:#0f766e;font-size:38px}
.mark{flex:none;width:50px;height:50px;padding:10px;border-radius:50%;color:#fff}
.mark.ok{background:#16a34a} .mark.fix{background:#dc2626} .mark.edit{background:#d97706}
.win-input{display:flex;align-items:center;gap:14px;margin:0 30px 26px;padding:14px 20px;border-radius:18px;border:1.5px solid #c9dcd8;background:#fff;font-size:26px;color:#7a948f}
.win-input span{flex:1} .win-input b{width:44px;height:44px;padding:9px;border-radius:12px;background:#0f766e;color:#fff}
/* cards: عدد كبير */
.cards.many{gap:28px 32px}
.cards.many .card{padding:26px 28px}
.cards.many .card-icon{width:64px;height:64px;padding:14px;margin-bottom:14px}
.cards.many .card h3{font-size:38px;margin-bottom:6px}
.cards.many .card p{font-size:28px;line-height:1.45}
/* nested: دوائر متداخلة */
.nest-wrap{position:absolute;inset:120px 110px 100px;display:grid;grid-template-columns:1fr 820px;gap:50px;align-items:center}
.nest-stage{position:relative;height:820px}
.nest{position:absolute;left:50%;top:50%;width:calc(820px - var(--k) * 190px);height:calc(820px - var(--k) * 190px);
  margin-left:calc((820px - var(--k) * 190px) / -2);margin-top:calc((820px - var(--k) * 190px) / -2 + var(--k) * 30px);
  border-radius:50%;border:4px solid var(--c);background:color-mix(in srgb,var(--c) 16%,transparent);
  display:flex;justify-content:center;padding-top:34px;box-shadow:0 0 40px color-mix(in srgb,var(--c) 35%,transparent)}
.nest span{font-size:36px;font-weight:700;color:var(--c);text-align:center;max-width:80%}
.nest:last-child{align-items:center;padding-top:0}
.nest:last-child span{color:var(--ink);font-size:34px}
.nest-side{display:grid;gap:22px;text-align:right}
.nest-side .title{font-size:56px;margin-bottom:8px}
.nest-note{display:grid;gap:4px;padding:16px 24px;border-radius:20px;background:rgba(255,255,255,.06);border-inline-start:8px solid var(--c)}
.nest-note b{font-size:36px;color:var(--c)}
.nest-note span{font-size:29px;line-height:1.5;color:#d4ece7}
/* checklist */
.checks{display:grid;grid-template-columns:1fr 1fr;gap:26px 40px;width:1560px;text-align:right}
.check{display:flex;align-items:center;gap:22px;font-size:38px;font-weight:500;padding:24px 30px;border-radius:24px;background:rgba(255,255,255,.07);border:2px solid rgba(74,222,128,.45)}
.check b{flex:none;width:58px;height:58px;padding:12px;border-radius:50%;background:rgba(74,222,128,.2);color:var(--green)}
/* chrome */
.top{position:absolute;top:44px;left:60px;right:60px;display:flex;justify-content:space-between;align-items:center;font-size:28px;z-index:5}
.top .brand{font-weight:700;color:#d8f3ee} .top .skill{padding:6px 22px;border-radius:99px;border:1.5px solid rgba(255,255,255,.3);color:#d8f3ee}
.progress{position:absolute;left:0;right:0;bottom:0;height:8px;background:rgba(255,255,255,.08);z-index:5}
.progress b{display:block;height:100%;background:linear-gradient(90deg,var(--teal),var(--amber));transform-origin:right;animation:growX ${TOTAL}s linear 0s both}
.intro-sting{position:absolute;inset:0;display:grid;place-items:center;z-index:6;background:var(--bg1);animation:sting 1.4s ease 0s both}
.intro-sting div{font-size:64px;font-weight:700;color:var(--teal);animation:pop .8s cubic-bezier(.3,1.5,.5,1) .1s both}
@keyframes sting{0%,70%{opacity:1}100%{opacity:0;visibility:hidden}}
</style></head><body><div class="stage"><div class="grid"></div>
${scenes.map(sceneHtml).join("\n")}
<div class="top"><span class="brand"><span class="logo">◆</span> منصة التدريب الذكي</span><span class="skill">${esc(spec.badge)}</span></div>
<div class="progress"><b></b></div>
<div class="intro-sting"><div>${esc(spec.sting)}</div></div>
</div></body></html>`;

// ---------- الترجمة المصاحبة (WebVTT) ----------

function vtt() {
  const fmt = (t) => {
    const ms = Math.round(t * 1000);
    const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
    const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
    const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
    return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, "0")}`;
  };
  const cues = [];
  let cur = [];
  for (const w of words.filter((x) => x.type !== "spacing" && String(x.text).trim())) {
    cur.push(w);
    const text = cur.map((x) => x.text.trim()).join(" ");
    if (/[.،:؛؟!]$/.test(w.text.trim()) || cur.length >= 9 || text.length > 60) {
      cues.push(cur);
      cur = [];
    }
  }
  if (cur.length) cues.push(cur);
  return (
    "WEBVTT\n\n" +
    cues
      .map((c, i) => {
        const end = Math.min(c.at(-1).end + 0.2, cues[i + 1]?.[0].start ?? Infinity);
        return `${i + 1}\n${fmt(LEAD_IN + c[0].start)} --> ${fmt(LEAD_IN + end)}\n${c.map((x) => x.text.trim()).join(" ")}\n`;
      })
      .join("\n")
  );
}

// ---------- التشغيل ----------

mkdirSync(OUT_DIR, { recursive: true });
const tmp = join(SKILL_DIR, "raw/_build");
mkdirSync(tmp, { recursive: true });
const HTML_FILE = join(tmp, `${NAME}.html`);
writeFileSync(HTML_FILE, html);
console.log(`المدة: ${TOTAL.toFixed(1)} ث · ${scenes.length} مشاهد`);
scenes.forEach((s) => console.log(`  ${s.id} ${s.type.padEnd(10)} ${s.start.toFixed(1)} → ${s.end.toFixed(1)}`));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto(`file://${HTML_FILE}`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
const seek = (t) => page.evaluate((ms) => document.getAnimations().forEach((a) => (a.currentTime = ms)), t * 1000);

if (PREVIEW) {
  // PREVIEW=clicks: صورة عند كل ضغطة (لمراجعة مواضع النقر)
  const times = PREVIEW === "clicks"
    ? await page.evaluate(() => [...document.querySelectorAll(".cur")].map((el, i) => [`click-${i + 1}`, parseFloat(el.style.getPropertyValue("--c")) + 0.3]))
    : PREVIEW.split(",").map((x) => [x, Number(x)]);
  for (const [name, t] of times) {
    await seek(t);
    await page.screenshot({ path: join(tmp, `preview-${NAME}-${name}.jpg`), type: "jpeg", quality: 85 });
  }
  console.log("معاينة:", tmp);
  await browser.close();
  process.exit(0);
}

for (const f of ["raw/music.wav", "raw/whoosh.mp3"]) if (!existsSync(join(SKILL_DIR, f))) { console.error(`✗ ينقص ${f} (غير محفوظ في المستودع): أعده قبل الرسم`); process.exit(1); }
// الصور إلى ffmpeg مباشرة
const silent = join(tmp, `${NAME}-silent.mp4`);
// REUSE_SILENT=1: إعادة مزج الصوت فقط من الصورة المرسومة سابقاً (دون رسم الإطارات والغلاف)
if (!process.env.REUSE_SILENT || !existsSync(silent)) {
const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", silent], { stdio: ["pipe", "inherit", "inherit"] });
const frames = Math.ceil(TOTAL * FPS);
const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  await seek(f / FPS);
  const buf = await page.screenshot({ type: "jpeg", quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (f % (FPS * 10) === 0) process.stdout.write(`\r  إطار ${f}/${frames} (${Math.round((Date.now() - t0) / 1000)} ث)`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await seek(spec.posterAt ?? 4);
await page.screenshot({ path: join(OUT_DIR, IS_INTRO ? "poster.jpg" : `${NAME}-poster.jpg`), type: "jpeg", quality: 88 });
}
await browser.close();
console.log("\n  تم رسم الصورة");

// مزج الصوت: التعليق + موسيقى تنخفض تحت الصوت + مؤثر انتقال عند كل مشهد
const whooshAt = scenes.slice(1).map((s) => s.start);
const music = join(SKILL_DIR, "raw/music.wav");
const whoosh = join(SKILL_DIR, "raw/whoosh.mp3");
const inputs = ["-i", silent, "-i", narrationPath, "-stream_loop", "-1", "-i", music];
whooshAt.forEach(() => inputs.push("-i", whoosh));
const wh = whooshAt
  .map((t, i) => `[${3 + i}:a]volume=0.22,adelay=${Math.round(Math.max(0, t - 0.25) * 1000)}|${Math.round(Math.max(0, t - 0.25) * 1000)}[w${i}]`)
  .join(";");
const filter = [
  `[1:a]adelay=${LEAD_IN * 1000}|${LEAD_IN * 1000},apad=whole_dur=${TOTAL},volume=1.0,asplit=2[voice][key]`,
  `[2:a]atrim=0:${TOTAL},volume=0.30,afade=t=in:d=1.2,afade=t=out:st=${TOTAL - 2.5}:d=2.5[mus]`,
  `[mus][key]sidechaincompress=threshold=0.03:ratio=7:attack=30:release=600[ducked]`,
  wh,
  `[voice][ducked]${whooshAt.map((_, i) => `[w${i}]`).join("")}amix=inputs=${2 + whooshAt.length}:normalize=0:duration=first,alimiter=limit=0.95,loudnorm=I=-16:TP=-1.5:LRA=11[a]`,
]
  .filter(Boolean)
  .join(";");
execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", String(TOTAL), "-movflags", "+faststart",
  join(OUT_DIR, `${NAME}-video.mp4`)], { stdio: "inherit" });
writeFileSync(join(OUT_DIR, `${NAME}-video.ar.vtt`), vtt());
console.log("تم:", OUT_DIR);
