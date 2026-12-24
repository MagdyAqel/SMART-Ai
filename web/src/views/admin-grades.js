// تقرير درجات المهام: لكل متدرب عدد مهامه المسلّمة والمجتازة ومتوسط درجاته، ومتوسطه في كل مهارة،
// وتفاصيل كل مهمة عند فتح سطره. ويُصدَّر إلى Excel (ملخص + جدول كامل بكل المهام).
import { icon } from "../icons.js";
import { loadAllUsers } from "../admin-data.js";
import { electiveStatus } from "../electives.js";
import { isOptional, lessonKey } from "../engine.js";
import { effectiveSettings } from "../groups.js";
import { lessonTasks, loadCourses, loadSettings, taskKey } from "../store.js";
import { ar, errorMessage, esc, spinner, toast, foldCards } from "../ui.js";

function allTasks(courses, settings) {
  return courses
    .filter((c) => !c.comingSoon)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .flatMap((c, ci) => (c.lessons || []).flatMap((l) => lessonTasks(settings, c.id, l).map((t) => ({ c, ci, l, t, key: taskKey(c.id, l.id, t.id) }))));
}

/** المهام المطلوبة من هذا المتدرب، ومعها مهام ما اختاره من الدروس الاختيارية: بقية المهام الاختيارية (بحسب مجموعته) لا تدخل في عدده ولا متوسطه ولا درجته النهائية. */
const requiredOf = (u, tasks, platform, courses) => {
  const s = effectiveSettings(platform, u);
  const { keys } = electiveStatus(courses, u, s);
  return tasks.filter((x) => !isOptional(s, x.c.id, x.l) || keys.has(lessonKey(x.c.id, x.l.id)));
};

function rowOf(u, allT, skills, platform) {
  const res = u.tasks || {};
  const tasks = requiredOf(u, allT, platform, skills);
  const done = tasks.filter((x) => res[x.key]);
  const scores = done.map((x) => res[x.key].best ?? 0);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const perSkill = skills.map((c) => {
    const s = tasks.filter((x) => x.c.id === c.id && res[x.key]).map((x) => res[x.key].best ?? 0);
    return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
  });
  return {
    u, name: u.name || "متدرب", email: u.email || "", res,
    required: tasks, submitted: done.length, passed: done.filter((x) => res[x.key].passed).length, avg, perSkill,
    // ملاحظة للمراجعة: ثلاث مهام فأكثر وكلها ١٠٠
    allPerfect: scores.length >= 3 && scores.every((s) => s >= 100),
  };
}

// الدرجة النهائية من ١٠٠ للسجل: لكل مهارة = متوسط مهامها (غير المسلّمة صفر) × وزن المهام + أفضل درجة في اختبارها البعدي × وزن الاختبار،
// والمجموع = متوسط درجات المهارات. مهارة بلا مهام تُحسب باختبارها وحده، وبلا اختبار بمهامها وحدها.
const W_KEY = "smart-ai:grade-weights";
function loadWeights() {
  try {
    const w = JSON.parse(localStorage.getItem(W_KEY) || "null");
    if (w && w.tasks >= 0 && w.tasks <= 100) return { tasks: w.tasks, test: 100 - w.tasks };
  } catch {
    /* لا تخزين */
  }
  return { tasks: 70, test: 30 };
}
function finalOf(u, tasks, skills, w) {
  const res = u.tasks || {};
  const tests = u.postTests || {};
  const perSkill = skills.map((c) => {
    const ts = tasks.filter((x) => x.c.id === c.id);
    const tAvg = ts.length ? ts.reduce((a, x) => a + (res[x.key]?.best ?? 0), 0) / ts.length : null;
    const hasTest = Boolean(c.postTest?.questions?.length);
    const pt = hasTest ? tests[c.id]?.best ?? 0 : null;
    if (tAvg == null && pt == null) return null;
    if (tAvg == null) return Math.round(pt);
    if (pt == null) return Math.round(tAvg);
    return Math.round((tAvg * w.tasks + pt * w.test) / 100);
  });
  const vals = perSkill.filter((v) => v != null);
  return { perSkill, total: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : 0 };
}

const cls = (v) => (v == null ? "" : v >= 70 ? "g-ok" : "g-bad");

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, users, settings] = await Promise.all([loadCourses(), loadAllUsers(), loadSettings(true)]);
  const tasks = allTasks(courses, settings);
  const skills = courses.filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rows = users.filter((u) => !u.admin).map((u) => rowOf(u, tasks, skills, settings)).sort((a, b) => b.submitted - a.submitted || a.name.localeCompare(b.name, "ar"));
  let w = loadWeights();
  const finals = () => rows.forEach((r) => (r.final = finalOf(r.u, r.required, skills, w)));
  finals();
  const graded = rows.filter((r) => r.avg != null);
  const overall = graded.length ? Math.round(graded.reduce((a, r) => a + r.avg, 0) / graded.length) : null;

  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <h1 class="page-title">${icon("clipboard-list")} درجات المهام</h1>
    <p class="lead">أفضل درجة لكل متدرب في كل مهمة (من ١٠٠). عدد المهام الفعّالة: ${ar(tasks.length)}. افتح سطر المتدرب لترى درجاته مهمةً مهمة.</p>
    <div class="task-summary">
      <div class="card"><b>${ar(rows.length)}</b><span>متدرباً</span></div>
      <div class="card"><b>${ar(rows.reduce((a, r) => a + r.submitted, 0))}</b><span>مهمة مصحّحة</span></div>
      <div class="card"><b>${overall == null ? "—" : ar(overall)}</b><span>متوسط الدرجات</span></div>
      <div class="card"><b>${ar(rows.filter((r) => r.allPerfect).length)}</b><span>كل درجاتهم ١٠٠ (راجعها)</span></div>
    </div>
    <div class="row wrap between">
      <input id="g-q" type="search" placeholder="ابحث بالاسم أو البريد" aria-label="بحث" style="flex:1;min-width:220px" />
      <button class="btn primary" id="g-export" type="button">⬇️ تصدير Excel</button>
    </div>
    <section class="card" id="g-weights">
      <h2>${icon("graduation-cap")} الدرجة النهائية من ١٠٠ (للسجل الجامعي)</h2>
      <p class="small">درجة كل مهارة = متوسط مهامها، والمهمة المطلوبة غير المسلّمة صفر (والاختيارية لا تُحسب إن لم تُسلَّم)، × <b>وزن المهام</b> + أفضل درجة في اختبارها البعدي × <b>وزن الاختبار</b>.
        المجموع من ١٠٠ = متوسط درجات المهارات كلها. تظهر في عمود «النهائية» وفي أول ورقة من ملف Excel.</p>
      <label class="row wrap">وزن المهام ٪ <input id="g-wt" type="number" min="0" max="100" step="5" value="${w.tasks}" style="width:6rem" />
        <span class="muted">ووزن الاختبار البعدي <b id="g-wp">${ar(w.test)}</b>٪</span></label>
    </section>
    <section class="card" id="g-table"><h2>${icon("clipboard-list")} درجات المتدربين (${ar(rows.length)})</h2>
    <div class="table-wrap"><table class="data-table grades-table">
      <thead><tr><th>المتدرب</th><th>المسلّمة</th><th>المجتازة</th><th>المتوسط</th><th title="الدرجة النهائية من ١٠٠">النهائية</th>${skills
        .map((c, i) => `<th title="${esc(c.title)}">م${ar(i + 1)}</th>`)
        .join("")}</tr></thead>
      <tbody>${rows
        .map(
          (r, i) => `<tr class="g-row" data-i="${i}" tabindex="0" aria-expanded="false">
            <td><b>${esc(r.name)}</b>${r.allPerfect ? ` <span class="tag d3" title="كل درجاته ١٠٠: راجع تسليماته">⚠️ ١٠٠ دائماً</span>` : ""}<div class="muted small" dir="ltr">${esc(r.email)}</div></td>
            <td>${ar(r.submitted)} / ${ar(r.required.length)}</td>
            <td>${ar(r.passed)}</td>
            <td class="${cls(r.avg)}"><b>${r.avg == null ? "—" : ar(r.avg)}</b></td>
            <td class="g-final ${cls(r.final.total)}"><b>${ar(r.final.total)}</b></td>
            ${r.perSkill.map((v) => `<td class="${cls(v)}">${v == null ? "—" : ar(v)}</td>`).join("")}
          </tr>
          <tr class="g-detail" data-for="${i}" hidden><td colspan="${5 + skills.length}">${detail(r, tasks)}</td></tr>`,
        )
        .join("")}</tbody>
    </table></div>
    <p class="muted small">م١، م٢… أرقام المهارات بترتيبها؛ مرّر المؤشر على الرقم لترى اسم المهارة. الأخضر ٧٠ فأكثر.</p></section>`;
  foldCards(el, "#g-weights, #g-table");
  // البحث يفتح جدول الدرجات
  el.querySelector("#g-q").addEventListener("input", () => (el.querySelector("#g-table").closest("details").open = true));

  const tbody = el.querySelector("tbody");
  const toggle = (tr) => {
    const d = tbody.querySelector(`.g-detail[data-for="${tr.dataset.i}"]`);
    d.hidden = !d.hidden;
    tr.setAttribute("aria-expanded", String(!d.hidden));
  };
  tbody.addEventListener("click", (e) => {
    const tr = e.target.closest(".g-row");
    if (tr) toggle(tr);
  });
  tbody.addEventListener("keydown", (e) => {
    const tr = e.target.closest(".g-row");
    if (tr && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      toggle(tr);
    }
  });
  el.querySelector("#g-q").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    rows.forEach((r, i) => {
      const hit = !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q);
      tbody.querySelector(`.g-row[data-i="${i}"]`).hidden = !hit;
      if (!hit) tbody.querySelector(`.g-detail[data-for="${i}"]`).hidden = true;
    });
  });
  el.querySelector("#g-wt").addEventListener("change", (e) => {
    const t = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
    e.target.value = t;
    w = { tasks: t, test: 100 - t };
    try {
      localStorage.setItem(W_KEY, JSON.stringify(w));
    } catch {
      /* لا تخزين */
    }
    el.querySelector("#g-wp").textContent = ar(w.test);
    finals();
    rows.forEach((r, i) => {
      const td = tbody.querySelector(`.g-row[data-i="${i}"] .g-final`);
      td.className = `g-final ${cls(r.final.total)}`;
      td.innerHTML = `<b>${ar(r.final.total)}</b>`;
    });
  });
  el.querySelector("#g-export").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      await exportGrades(rows, tasks, skills, w);
    } catch (er) {
      toast(errorMessage(er));
    }
    el.querySelector("#g-export").disabled = false;
  });
}

function detail(r, tasks) {
  const items = tasks
    .map((x) => {
      const v = r.res[x.key];
      return `<li><span class="muted small">م${ar(x.ci + 1)}</span> ${esc(x.t.title)} ${
        v ? `<span class="tag ${v.passed ? "d1" : "d3"}">${ar(v.best ?? 0)} / ١٠٠ · ${ar(v.attempts || 1)} محاولة</span>` : `<span class="muted small">لم تُسلَّم</span>`
      }</li>`;
    })
    .join("");
  return `<ul class="grade-detail">${items}</ul>`;
}

async function exportGrades(rows, tasks, skills, w) {
  const { default: writeXlsxFile } = await import("write-excel-file");
  const H = (value) => ({ value, fontWeight: "bold", backgroundColor: "#E6F4F1" });
  const num = (v) => (v == null ? null : { type: Number, value: v });
  const finalSheet = [
    [H("الاسم"), H("البريد الإلكتروني"), ...skills.map((c, i) => H(`${i + 1}. ${c.title}`)), H("المجموع من ١٠٠")],
    ...rows.map((r) => [{ value: r.name }, { value: r.email }, ...r.final.perSkill.map(num), { type: Number, value: r.final.total, fontWeight: "bold" }]),
    [null],
    [{ value: `طريقة الحساب: درجة المهارة = متوسط مهامها (المطلوبة غير المسلّمة صفر، والاختيارية لا تُحسب إن لم تُسلَّم) × ${w.tasks}٪ + أفضل درجة في الاختبار البعدي × ${w.test}٪. المجموع = متوسط درجات المهارات.` }],
  ];
  const summary = [
    [H("الاسم"), H("البريد الإلكتروني"), H("المهام المصحّحة"), H("المجتازة"), H("المتوسط"), ...skills.map((c, i) => H(`${i + 1}. ${c.title}`))],
    ...rows.map((r) => [{ value: r.name }, { value: r.email }, num(r.submitted), num(r.passed), num(r.avg), ...r.perSkill.map(num)]),
  ];
  const all = [
    [H("الاسم"), H("البريد الإلكتروني"), ...tasks.map((x) => H(`م${x.ci + 1} · ${x.t.title}`))],
    ...rows.map((r) => [{ value: r.name }, { value: r.email }, ...tasks.map((x) => num(r.res[x.key]?.best ?? null))]),
  ];
  await writeXlsxFile([finalSheet, summary, all], {
    sheets: ["الدرجة النهائية من ١٠٠", "ملخص الدرجات", "درجات كل المهام"],
    columns: [
      [{ width: 26 }, { width: 32 }, ...skills.map(() => ({ width: 20 })), { width: 16 }],
      [{ width: 26 }, { width: 32 }, { width: 14 }, { width: 12 }, { width: 12 }, ...skills.map(() => ({ width: 24 }))],
      [{ width: 26 }, { width: 32 }, ...tasks.map(() => ({ width: 22 }))],
    ],
    fileName: `درجات-المهام-${new Date().toISOString().slice(0, 10)}.xlsx`,
    rightToLeft: true,
    stickyRowsCount: 1,
  });
}
