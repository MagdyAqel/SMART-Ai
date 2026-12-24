// تقرير تقييم المنصة للمدرّب: عدد المقيّمين، والمتوسط العام ونسبته، ومتوسط كل مجال وكل عبارة،
// وتوزيع الإجابات على الوجوه الخمسة، ومقترحات تطوير مبنية على أضعف العبارات وعلى آراء المتدربين المكتوبة.
import { icon } from "./icons.js";
import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase.js";
import { DOMAINS, ITEMS, SCALE, level, stats } from "./rating.js";
import { ar, esc } from "./ui.js";

export async function loadRatings() {
  const snap = await getDocs(collection(db, "ratings"));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

const fmt = (m) => (m ? m.toLocaleString("ar-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");

/** كلمات تتكرر في الاقتراحات المكتوبة (لإبراز ما يطلبه المتدربون أكثر). */
const THEMES = [
  ["الفيديو", /فيديو|مقطع|صوت|تحميل/],
  ["المهام والتصحيح", /مهم|تصحيح|درج|تسليم/],
  ["الوقت والمدة", /وقت|مد[ةه]|طويل|ضغط/],
  ["الهاتف والتطبيق", /جوال|هاتف|موبايل|تطبيق/],
  ["الأدوات والمنصات الخارجية", /أدا[ةه]|أدوات|ماجيك|magic|gemini|chatgpt|منص[ةه] /i],
  ["الشرح والأمثلة", /شرح|مثال|أمثل|توضيح/],
  ["التواصل مع المدرّب", /مدرب|تواصل|دعم|مساعد/],
];

function themeCounts(texts) {
  return THEMES.map(([label, re]) => ({ label, n: texts.filter((t) => re.test(t)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
}

/** مقترحات التطوير: العبارات الأضعف (متوسطها أقل من ٣٫٤ أو الأقل ثلاثاً) مع مقترح كل منها. */
export function suggestions(ratings) {
  const rows = ITEMS.map((i) => ({ ...i, ...stats(ratings, [i.id]) })).filter((r) => r.n);
  const weak = rows.filter((r) => r.mean < 3.4).sort((a, b) => a.mean - b.mean);
  const list = weak.length ? weak : rows.sort((a, b) => a.mean - b.mean).slice(0, 3);
  return { weak: weak.length > 0, list };
}

function bar(pct, color) {
  return `<span class="rr-track"><span class="rr-fill" style="inline-size:${pct}%;background:${color}"></span></span>`;
}

function distBar(dist) {
  const n = dist.reduce((a, b) => a + b, 0) || 1;
  const colors = ["#dc2626", "#f97316", "#a3a3a3", "#22c55e", "#15803d"];
  return `<span class="rr-dist" role="img" aria-label="${SCALE.map((s, i) => `${s.label}: ${ar(dist[i])}`).join("، ")}">${dist
    .map((c, i) => (c ? `<span style="inline-size:${(c / n) * 100}%;background:${colors[i]}" title="${SCALE[i].emoji} ${SCALE[i].label}: ${ar(c)}"></span>` : ""))
    .join("")}</span>`;
}

/** محتوى التقرير. users: ملفات المتدربين (للمجموعة ونسبة الاستجابة)، groups: مجموعات المنصة. */
export function ratingReportHtml(allRatings, users, groups, groupId = "") {
  const inGroup = (uid) => !groupId || users.find((u) => u.uid === uid)?.group === groupId;
  const ratings = allRatings.filter((r) => r.answers && inGroup(r.uid));
  const pool = users.filter((u) => !groupId || u.group === groupId);
  const all = stats(ratings, ITEMS.map((i) => i.id));
  const lv = level(all.mean);
  const sug = suggestions(ratings);
  const texts = ratings.flatMap((r) => [r.suggest].filter((t) => t && t.trim()));
  const likes = ratings.flatMap((r) => [r.liked].filter((t) => t && t.trim()));
  const themes = themeCounts(texts);
  const nameOf = (uid) => users.find((u) => u.uid === uid)?.name || "متدرب";
  const gIds = Object.keys(groups || {});

  const filter = gIds.length
    ? `<label class="rr-filter">المجموعة: <select id="rr-group"><option value="">الكل</option>${gIds
        .map((id) => `<option value="${esc(id)}" ${id === groupId ? "selected" : ""}>${esc(groups[id].name)}</option>`)
        .join("")}</select></label>`
    : "";

  if (!ratings.length)
    return `${filter}<p class="muted">لا تقييمات بعد${groupId ? " في هذه المجموعة" : ""}. يظهر للمتدربين بند «⭐ تقييم المنصة» في القائمة، ويمكنك جعله إلزامياً من لوحة التحكم.</p>`;

  return `
    ${filter}
    <div class="stat-row">
      <div class="stat-tile"><span class="muted small">المقيّمون</span><b>${ar(ratings.length)}</b><span class="muted small">${pool.length ? `${ar(Math.round((ratings.length / pool.length) * 100))}٪ من ${ar(pool.length)}` : ""}</span></div>
      <div class="stat-tile"><span class="muted small">المتوسط العام (من ٥)</span><b>${fmt(all.mean)}</b><span class="muted small tone-${lv.tone}">${lv.label}</span></div>
      <div class="stat-tile"><span class="muted small">النسبة المئوية</span><b>${ar(all.pct)}٪</b><span class="muted small">المتوسط ÷ ٥</span></div>
      <div class="stat-tile"><span class="muted small">نسبة الموافقة</span><b>${ar(all.agree)}٪</b><span class="muted small">🙂 أوافق + 🤩 أوافق بشدة</span></div>
    </div>

    <h3>المجالات</h3>
    <ul class="rr-list">${DOMAINS.map((d) => {
      const s = stats(ratings, d.items.map(([id]) => id));
      const l = level(s.mean);
      return `<li><span class="rr-lbl">${d.icon} ${esc(d.title)}</span>${bar(s.pct, d.color)}<b>${ar(s.pct)}٪</b><small class="muted">${fmt(s.mean)} · ${l.label}</small></li>`;
    }).join("")}</ul>

    <details class="rr-items" open>
      <summary><b>العبارات العشرون</b> <small class="muted">(المتوسط، والنسبة، وتوزيع الإجابات من 😣 إلى 🤩)</small></summary>
      ${DOMAINS.map(
        (d) => `<h4 style="color:${d.color}">${d.icon} ${esc(d.title)}</h4>
        <ul class="rr-list">${d.items
          .map(([id, text]) => {
            const s = stats(ratings, [id]);
            return `<li><span class="rr-lbl">${esc(text)}</span>${distBar(s.dist)}<b>${ar(s.pct)}٪</b><small class="muted">${fmt(s.mean)}</small></li>`;
          })
          .join("")}</ul>`,
      ).join("")}
      <p class="muted small rr-legend">${SCALE.map((s) => `${s.emoji} ${s.label}`).join(" · ")}</p>
    </details>

    <section class="rr-suggest">
      <h3>${icon("wrench")} مقترحات التطوير بناءً على الآراء</h3>
      <p class="muted small">${sug.weak ? "العبارات التي قلّ متوسطها عن ٣٫٤ (أقل من «مرتفع»)، من الأضعف:" : "لا عبارة دون مستوى «مرتفع». هذه الأقل نسبياً، للتحسين المستمر:"}</p>
      <ol>${sug.list.map((r) => `<li><b>${r.domain.icon} ${esc(r.text)}</b> <small class="muted">(${fmt(r.mean)} · ${ar(r.pct)}٪)</small><br />${esc(r.tip)}</li>`).join("")}</ol>
      ${themes.length ? `<p><b>أكثر ما يتكرر في اقتراحات المتدربين:</b> ${themes.map((t) => `<span class="gchip">${esc(t.label)} (${ar(t.n)})</span>`).join(" ")}</p>` : ""}
    </section>

    <details class="rr-texts"><summary><b>المقيّمون</b> <small class="muted">(${ar(ratings.length)} · احذف تقييم متدرب ليستطيع أن يقيّم من جديد)</small></summary>
      <ul class="member-list">${ratings
        .map((r) => {
          const s = stats([r], ITEMS.map((i) => i.id));
          const at = r.createdAt?.toDate ? r.createdAt.toDate() : null;
          return `<li><span>${esc(nameOf(r.uid))} <small class="muted">${at ? at.toLocaleDateString("ar-EG") + " · " : ""}${ar(s.pct)}٪</small></span>
            <button class="btn ghost small rr-del" type="button" data-uid="${esc(r.uid)}">🗑️ حذف التقييم</button></li>`;
        })
        .join("")}</ul>
    </details>

    ${
      texts.length || likes.length
        ? `<details class="rr-texts"><summary><b>آراء المتدربين المكتوبة</b> <small class="muted">(${ar(texts.length)} اقتراحاً · ${ar(likes.length)} إعجاباً)</small></summary>
      <div class="grid-2">
        <div><h4>${icon("wrench")} اقتراحاتهم</h4><ul class="rr-quotes">${ratings.filter((r) => r.suggest?.trim()).map((r) => `<li>«${esc(r.suggest)}» <small class="muted">— ${esc(nameOf(r.uid))}</small></li>`).join("") || "<li class='muted'>لا شيء</li>"}</ul></div>
        <div><h4>${icon("award")} ما أعجبهم</h4><ul class="rr-quotes">${ratings.filter((r) => r.liked?.trim()).map((r) => `<li>«${esc(r.liked)}» <small class="muted">— ${esc(nameOf(r.uid))}</small></li>`).join("") || "<li class='muted'>لا شيء</li>"}</ul></div>
      </div></details>`
        : ""
    }`;
}
