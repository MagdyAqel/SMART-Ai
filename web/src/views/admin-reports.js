// تقارير مرئية للمشرف: مؤشرات عامة، وتوزيع التقدّم، والمهارات المجتازة، والمهام المرفوعة، والنشاط اليومي.
// كل رسم سلسلة واحدة بلون واحد (لا مفتاح ألوان)، والقيمة تظهر عند المرور أو التركيز، ومع كل رسم جدول بياناته.
import { issueCertificates } from "../cert-issue.js";
import { videoCatalog } from "../video-stats.js";
import { loadCourses, loadPlatformSettings } from "../store.js";
import { duration, loadAllUsers, summarize } from "../admin-data.js";
import { exportUsers } from "./admin-users.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { weeklyData, weeklyHtml, weeklyText } from "../weekly-report.js";
import { loadRatings, ratingReportHtml } from "../rating-report.js";
import { ITEMS, deleteRating, stats } from "../rating.js";

// بطاقات التقارير: يُعرض تقرير واحد في كل مرة، ويُحفظ آخر اختيار على الجهاز
const REP_KEY = "smart-ai:report-card";
function savedRep() {
  try {
    return localStorage.getItem(REP_KEY) || "summary";
  } catch {
    return "summary";
  }
}

const DAY = 86_400_000;

/** أعمدة أفقية: تسمية، شريط، قيمة. */
function hbars(items, unit = "") {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<ul class="chart hbars" role="list">${items
    .map(
      (x) => `<li tabindex="0" aria-label="${esc(x.label)}: ${ar(x.value)} ${esc(unit)}">
        <span class="lbl">${esc(x.label)}</span>
        <span class="track"><span class="fill" style="inline-size:${(x.value / max) * 100}%"></span></span>
        <span class="val">${ar(x.value)}</span>
        <span class="tip" role="tooltip">${esc(x.label)}<b>${ar(x.value)} ${esc(unit)}</b></span>
      </li>`,
    )
    .join("")}</ul>`;
}

/** أعمدة رأسية (زمن أو فئات مرتّبة)، بتسميات محور مختارة. */
function vbars(items, unit = "", every = 1) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<div class="chart vbars" role="list" style="--n:${items.length}">${items
    .map(
      (x, i) => `<div class="col" role="listitem" tabindex="0" aria-label="${esc(x.label)}: ${ar(x.value)} ${esc(unit)}">
        <span class="fill" style="block-size:${x.value ? Math.max(2, (x.value / max) * 100) : 0}%"></span>
        <span class="x">${i % every === 0 || i === items.length - 1 ? esc(x.short ?? x.label) : ""}</span>
        <span class="tip" role="tooltip">${esc(x.label)}<b>${ar(x.value)} ${esc(unit)}</b></span>
      </div>`,
    )
    .join("")}</div>`;
}

const table = (head, rows) => `<details class="chart-table"><summary>عرض البيانات جدولاً</summary>
  <table class="data-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;

const tile = (label, value, note = "") =>
  `<div class="stat-tile"><span class="muted small">${esc(label)}</span><b>${value}</b>${note ? `<span class="muted small">${esc(note)}</span>` : ""}</div>`;

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, users, ratings, platform] = await Promise.all([loadCourses(true), loadAllUsers(), loadRatings().catch(() => []), loadPlatformSettings(true)]);
  const ratingAll = stats(ratings.filter((r) => r.answers), ITEMS.map((i) => i.id));
  const rows = users.map((u) => summarize(u, courses));
  const live = courses.filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const now = Date.now();
  const n = rows.length;
  const active7 = rows.filter((r) => r.lastSeen && now - r.lastSeen.getTime() < 7 * DAY).length;
  const avg = n ? Math.round(rows.reduce((s, r) => s + r.progress, 0) / n) : 0;
  const passedTotal = rows.reduce((s, r) => s + r.skillsPassed, 0);
  const tasksTotal = rows.reduce((s, r) => s + r.tasksSubmitted, 0);
  const activeTotal = rows.reduce((s, r) => s + r.activeSeconds, 0);

  // توزيع نسب التقدّم
  const buckets = [
    ["لم يبدأ", (p) => p === 0],
    ["١–٢٥٪", (p) => p > 0 && p <= 25],
    ["٢٦–٥٠٪", (p) => p > 25 && p <= 50],
    ["٥١–٧٥٪", (p) => p > 50 && p <= 75],
    ["٧٦–٩٩٪", (p) => p > 75 && p < 100],
    ["أنهى كل الدروس", (p) => p === 100],
  ].map(([label, f]) => ({ label, value: rows.filter((r) => f(r.progress)).length }));

  // اجتياز كل مهارة، بترتيب المسار
  const skillPass = live.map((c) => ({
    label: `${c.number ?? c.order}. ${c.title}`,
    value: rows.filter((r) => r.passedIds.includes(c.id)).length,
  }));

  // المهام المرفوعة لكل مهارة (مفتاح المهمة يبدأ بمعرّف المهارة)
  const taskBySkill = live
    .map((c) => ({
      label: `${c.number ?? c.order}. ${c.title}`,
      value: users.reduce((s, u) => s + Object.keys(u.tasks || {}).filter((k) => k.startsWith(`${c.id}__`)).length, 0),
    }))
    .filter((x) => x.value > 0);

  // النشاط اليومي لآخر ٣٠ يوماً (دقائق)
  const days = Array.from({ length: 30 }, (_, i) => new Date(now - (29 - i) * DAY));
  const daily = days.map((d) => {
    const key = d.toISOString().slice(0, 10);
    const secs = rows.reduce((s, r) => s + (r.daily[key] || 0), 0);
    return {
      label: d.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "short" }),
      short: d.toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" }),
      value: Math.round(secs / 60),
    };
  });


  const weekly = weeklyData(users, rows, now);
  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <div class="row wrap between">
      <h1 class="page-title">📊 تقارير المتدربين</h1>
      <span class="row"><a class="btn small" href="#/admin/users">👥 المستخدمون</a><button class="btn primary small" id="export">⬇️ تصدير Excel</button><button class="btn small" id="issue-certs" title="اعتماد شهادات من أتمّوا البرنامج في السجل العام للتحقق">🎓 اعتماد الشهادات</button></span>
      <span class="muted small" id="certs-status" role="status"></span>
    </div>

    <nav class="rep-cards" aria-label="التقارير">${[
      ["summary", "🧾", "الملخص والأسبوع", `${ar(n)} متدرباً`],
      ["daily", "📅", "النشاط اليومي", duration(activeTotal)],
      ["progress", "📈", "التقدّم والمهارات", `${ar(avg)}٪ متوسط`],
      ["tasks", "📝", "المهام المرفوعة", `${ar(tasksTotal)} مهمة`],
      ["videos", "🎬", "مشاهدة الفيديوهات", "لكل متدرب وفيديو"],
      ["learners", "👥", "المتدربون", "الأعلى والأقل تقدّماً"],
      ["ratings", "⭐", "تقييم المنصة", ratingAll.n ? `${ar(ratingAll.pct)}٪ · ${ar(ratings.length)} مقيّماً` : "لا تقييمات بعد"],
    ]
      .map(([id, icon, title, note]) => `<button type="button" class="rep-card" data-rep="${id}" aria-pressed="false"><span class="ico" aria-hidden="true">${icon}</span><b>${title}</b><small>${note}</small></button>`)
      .join("")}</nav>

    <div class="rep-panel" data-rep="summary" hidden>

    <section class="stat-row">
      ${tile("المتدربون", ar(n))}
      ${tile("نشطون آخر ٧ أيام", ar(active7), n ? `${ar(Math.round((active7 / n) * 100))}% منهم` : "")}
      ${tile("متوسط التقدّم", `${ar(avg)}%`, "من الدروس المنشورة")}
      ${tile("اجتيازات المهارات", ar(passedTotal))}
      ${tile("المهام المرفوعة", ar(tasksTotal))}
      ${tile("مجموع النشاط", duration(activeTotal))}
    </section>

    ${weeklyHtml(weekly)}
    </div>
    <div class="rep-panel" data-rep="daily" hidden>

    <section class="card">
      <h2>النشاط اليومي: دقائق الاستخدام في آخر ٣٠ يوماً</h2>
      ${daily.some((d) => d.value) ? vbars(daily, "دقيقة", 5) : `<p class="muted">لا نشاط مسجّل بعد. يبدأ القياس من آخر تحديث للمنصة.</p>`}
      ${table(["اليوم", "دقائق"], daily.map((d) => [d.label, d.value]))}
    </section>

    </div>
    <div class="rep-panel" data-rep="progress" hidden>
    <div class="grid-2">
      <section class="card">
        <h2>توزيع التقدّم: عدد المتدربين في كل شريحة</h2>
        ${vbars(buckets, "متدرب")}
        ${table(["الشريحة", "المتدربون"], buckets.map((b) => [b.label, b.value]))}
      </section>
      <section class="card">
        <h2>المهارات المجتازة: عدد المتدربين لكل مهارة</h2>
        ${hbars(skillPass, "متدرب")}
        ${table(["المهارة", "اجتازها"], skillPass.map((s) => [s.label, s.value]))}
      </section>
    </div>

    </div>
    <div class="rep-panel" data-rep="tasks" hidden>
    <section class="card">
      <h2>المهام المرفوعة حسب المهارة</h2>
      ${taskBySkill.length ? hbars(taskBySkill, "مهمة") : `<p class="muted">لا مهام مرفوعة بعد. رفع المهام وتصحيحها الآلي يعملان بعد تفعيل خطة Blaze.</p>`}
      ${taskBySkill.length ? table(["المهارة", "المهام"], taskBySkill.map((s) => [s.label, s.value])) : ""}
    </section>

    </div>
    <div class="rep-panel" data-rep="videos" hidden>
    <section class="card" id="videos-report">
      <div class="row wrap between"><h2>🎬 مشاهدة الفيديوهات</h2><button class="btn small" id="vr-export" type="button">⬇️ تصدير Excel</button></div>
      <p class="muted small">المدة التي شاهدها كل متدرب فعلاً من كل فيديو، ونسبتها من مدة الفيديو (لا يُحسب التقديم والقفز). اضغط على متدرب لترى فيديوهاته واحداً واحداً. تُسجَّل المشاهدة من الآن فصاعداً.</p>
      <div class="grade-filter" role="search">
        <select id="vr-user" aria-label="المتدرب"><option value="">كل المتدربين (ملخص)</option>${[...users]
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"))
          .map((u) => `<option value="${esc(u.uid)}">${esc(u.name || u.email || "متدرب")}</option>`)
          .join("")}</select>
        <select id="vr-skill" aria-label="المهارة"><option value="">كل المهارات</option>${live
          .map((c) => `<option value="${esc(c.id)}">${esc(`${c.number ?? c.order}. ${c.title}`)}</option>`)
          .join("")}</select>
      </div>
      <div class="table-wrap"><table class="data-table vr-table"><thead id="vr-head"></thead><tbody id="vr-body"></tbody></table></div>
    </section>

    </div>
    <div class="rep-panel" data-rep="learners" hidden>
    <section class="card" id="learners">
      <div class="row wrap between"><h2 id="lr-title">المتدربون</h2><span class="muted small" id="lr-count" role="status"></span></div>
      <div class="grade-filter lr-filter" role="search">
        <select id="lr-view" aria-label="العرض">
          <option value="top">الأعلى تقدّماً (١٠)</option>
          <option value="bottom">الأقل تقدّماً (١٠): يحتاجون متابعة</option>
          <option value="all">الجميع</option>
        </select>
        <select id="lr-sort" aria-label="الترتيب">
          <option value="progress">ترتيب حسب التقدّم</option>
          <option value="skills">حسب المهارات المجتازة</option>
          <option value="visits">حسب مرات الفتح</option>
          <option value="active">حسب مدة النشاط</option>
          <option value="name">حسب الاسم</option>
        </select>
        <input id="lr-q" type="search" placeholder="🔎 ابحث بالاسم أو البريد" aria-label="بحث عن متدرب" />
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>#</th><th>المتدرب</th><th>التقدّم</th><th>المهارات</th><th>مرات الفتح</th><th>النشاط</th></tr></thead>
        <tbody id="lr-body"></tbody>
      </table></div>
    </section>
    </div>
    <div class="rep-panel" data-rep="ratings" hidden>
      <section class="card" id="ratings-report"><h2>⭐ تقييم المنصة</h2><div id="rr-body"></div></section>
    </div>`;

  // التنقّل بين بطاقات التقارير
  const showRep = (id) => {
    if (!el.querySelector(`.rep-panel[data-rep="${id}"]`)) id = "summary";
    el.querySelectorAll(".rep-panel").forEach((p) => (p.hidden = p.dataset.rep !== id));
    el.querySelectorAll(".rep-card").forEach((b) => {
      const on = b.dataset.rep === id;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    try {
      localStorage.setItem(REP_KEY, id);
    } catch {
      /* لا تخزين */
    }
  };
  el.querySelectorAll(".rep-card").forEach((b) => b.addEventListener("click", () => {
    showRep(b.dataset.rep);
    el.querySelector(`.rep-panel[data-rep="${b.dataset.rep}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  showRep(savedRep());

  // تقرير التقييم (مع تصفية بالمجموعة)
  const paintRatings = (g = "") => {
    const box = el.querySelector("#rr-body");
    box.innerHTML = ratingReportHtml(ratings, users, platform.groups || {}, g);
    box.querySelector("#rr-group")?.addEventListener("change", (e) => paintRatings(e.target.value));
    box.querySelectorAll(".rr-del").forEach((b) =>
      b.addEventListener("click", async () => {
        const name = users.find((u) => u.uid === b.dataset.uid)?.name || "هذا المتدرب";
        if (!confirm(`حذف تقييم ${name}؟\nيُحذف من التقرير، ويستطيع أن يقيّم المنصة من جديد.`)) return;
        try {
          await deleteRating(b.dataset.uid);
          ratings.splice(ratings.findIndex((r) => r.uid === b.dataset.uid), 1);
          toast("حُذف التقييم.", "success");
          paintRatings(g);
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      }),
    );
  };
  paintRatings();

  el.querySelector("#export").addEventListener("click", () => exportUsers(rows, courses));
  el.querySelector("#wk-copy").addEventListener("click", () =>
    navigator.clipboard.writeText(weeklyText(weekly)).then(
      () => toast("نُسخ التقرير. الصقه في واتساب أو في بريد.", "success"),
      () => toast("تعذّر النسخ من هذا المتصفح.", "error"),
    ),
  );
  el.querySelector("#issue-certs").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const st = el.querySelector("#certs-status");
    btn.disabled = true;
    st.textContent = "يعتمد الشهادات…";
    try {
      const { written, certified } = await issueCertificates();
      st.textContent = `✓ أتمّ البرنامج ${ar(certified)} متدرباً، واعتُمدت أو حُدّثت ${ar(written)} شهادة الآن.`;
    } catch (er) {
      st.textContent = `تعذّر: ${errorMessage(er)}`;
    }
    btn.disabled = false;
  });

  // ---- تقرير مشاهدة الفيديوهات
  const catalog = videoCatalog(courses);
  const vSecs = (n) => {
    const t = Math.round(n || 0);
    if (!t) return "—";
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
    return h ? `${ar(h)} س ${ar(m)} د` : m ? `${ar(m)} د ${ar(sec)} ث` : `${ar(sec)} ث`;
  };
  // ما شوهد فعلاً = ثواني المشاهدة ÷ مدة الفيديو (القفز لا يُحسب؛ الإعادة قد تتجاوز ١٠٠٪ فنقف عندها)
  const vPct = (w) => (w?.dur ? Math.min(100, Math.round(((w.sec || 0) / w.dur) * 100)) : 0);
  const vUser = el.querySelector("#vr-user");
  const vSkill = el.querySelector("#vr-skill");
  const paintVideos = () => {
    const list = catalog.filter((v) => !vSkill.value || v.skillId === vSkill.value);
    const head = el.querySelector("#vr-head");
    const body = el.querySelector("#vr-body");
    if (!vUser.value) {
      head.innerHTML = `<tr><th>المتدرب</th><th>الفيديوهات التي شاهدها</th><th>إجمالي المشاهدة</th><th>متوسط ما شوهد</th><th>آخر مشاهدة</th></tr>`;
      const sum = users
        .map((u) => {
          const w = list.map((v) => u.videos?.[v.key]).filter((x) => x?.sec);
          return { u, n: w.length, sec: w.reduce((a, x) => a + (x.sec || 0), 0), pct: w.length ? Math.round(w.reduce((a, x) => a + vPct(x), 0) / w.length) : 0, at: Math.max(0, ...w.map((x) => x.at || 0)) };
        })
        .sort((a, b) => b.sec - a.sec);
      body.innerHTML = sum
        .map(
          (r) => `<tr class="vr-row" data-uid="${esc(r.u.uid)}" tabindex="0"><td>${esc(r.u.name || "متدرب")}</td><td>${ar(r.n)} من ${ar(list.length)}</td><td>${vSecs(r.sec)}</td><td>${r.n ? `${ar(r.pct)}٪` : "—"}</td><td class="small">${r.at ? new Date(r.at).toLocaleDateString("ar-EG") : "—"}</td></tr>`,
        )
        .join("") || `<tr><td colspan="5" class="muted">لا متدربين بعد.</td></tr>`;
      return;
    }
    const u = users.find((x) => x.uid === vUser.value);
    head.innerHTML = `<tr><th>المهارة</th><th>الفيديو</th><th>مدته</th><th>مدة المشاهدة</th><th>ما شوهد منه</th><th>آخر مشاهدة</th></tr>`;
    body.innerHTML = list
      .map((v) => {
        const w = u?.videos?.[v.key];
        const pct = vPct(w);
        return `<tr><td class="small">${ar(v.skillNo)}</td><td>${esc(v.title)}</td><td>${w?.dur ? vSecs(w.dur) : "—"}</td><td>${w?.sec ? vSecs(w.sec) : `<span class="muted">لم يُشاهَد</span>`}</td>
          <td>${w?.sec ? `<span class="vr-bar" style="--p:${pct}%"><i></i></span> ${ar(pct)}٪` : "—"}</td><td class="small">${w?.at ? new Date(w.at).toLocaleDateString("ar-EG") : "—"}</td></tr>`;
      })
      .join("");
  };
  vUser.addEventListener("change", paintVideos);
  vSkill.addEventListener("change", paintVideos);
  el.querySelector("#vr-body").addEventListener("click", (e) => {
    const r = e.target.closest(".vr-row");
    if (r) {
      vUser.value = r.dataset.uid;
      paintVideos();
    }
  });
  paintVideos();
  el.querySelector("#vr-export").addEventListener("click", async () => {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const H = (value) => ({ value, fontWeight: "bold", backgroundColor: "#E6F4F1" });
    const num = (v) => ({ type: Number, value: v });
    const data = [[H("المتدرب"), H("البريد"), H("المهارة"), H("الفيديو"), H("مدة الفيديو (دقيقة)"), H("مدة المشاهدة (دقيقة)"), H("ما شوهد منه %"), H("آخر مشاهدة")]];
    for (const u of users)
      for (const v of catalog) {
        const w = u.videos?.[v.key];
        data.push([{ value: u.name || "" }, { value: u.email || "" }, num(v.skillNo), { value: v.title }, w?.dur ? num(Math.round((w.dur / 60) * 10) / 10) : null,
          num(Math.round(((w?.sec || 0) / 60) * 10) / 10), num(vPct(w)), w?.at ? { type: Date, value: new Date(w.at), format: "yyyy-mm-dd" } : null]);
      }
    await writeXlsxFile(data, { fileName: `مشاهدة-الفيديوهات-${new Date().toISOString().slice(0, 10)}.xlsx`, rightToLeft: true, stickyRowsCount: 1,
      columns: [{ width: 24 }, { width: 28 }, { width: 8 }, { width: 46 }, { width: 14 }, { width: 14 }, { width: 12 }, { width: 14 }] });
  });

  // جدول المتدربين: الأعلى تقدّماً، أو الأقل تقدّماً، أو الجميع، مع ترتيب وبحث (يبقى الاختيار على الجهاز)
  const vSel = el.querySelector("#lr-view");
  const sSel = el.querySelector("#lr-sort");
  const qIn = el.querySelector("#lr-q");
  try {
    const saved = JSON.parse(localStorage.getItem("smart-ai:report-learners") || "{}");
    if (saved.view) vSel.value = saved.view;
    if (saved.sort) sSel.value = saved.sort;
  } catch {
    /* لا تخزين */
  }
  const SORT = {
    progress: (a, b) => b.progress - a.progress || b.activeSeconds - a.activeSeconds,
    skills: (a, b) => b.skillsPassed - a.skillsPassed || b.progress - a.progress,
    visits: (a, b) => b.visits - a.visits,
    active: (a, b) => b.activeSeconds - a.activeSeconds,
    name: (a, b) => String(a.name).localeCompare(String(b.name), "ar"),
  };
  const paint = () => {
    const q = qIn.value.trim().toLowerCase();
    let list = rows.filter((r) => !q || String(r.name).toLowerCase().includes(q) || String(r.email).toLowerCase().includes(q));
    const byProgress = [...list].sort(SORT.progress);
    if (!q && vSel.value === "top") list = byProgress.slice(0, 10);
    else if (!q && vSel.value === "bottom") list = byProgress.reverse().slice(0, 10);
    list = [...list].sort(vSel.value === "bottom" && sSel.value === "progress" && !q ? (a, b) => -SORT.progress(a, b) : SORT[sSel.value]);
    el.querySelector("#lr-title").textContent = q ? "نتائج البحث" : { top: "الأعلى تقدّماً", bottom: "الأقل تقدّماً", all: "كل المتدربين" }[vSel.value];
    el.querySelector("#lr-count").textContent = `${ar(list.length)} من ${ar(rows.length)} متدرباً`;
    el.querySelector("#lr-body").innerHTML =
      list
        .map(
          (r, i) => `<tr><td class="muted">${ar(i + 1)}</td><td>${esc(r.name)}${r.banned ? ' <span class="tag d3">محظور</span>' : ""}</td><td>${ar(r.progress)}%</td><td>${ar(r.skillsPassed)}/${ar(r.totalSkills)}</td><td>${ar(r.visits)}</td><td>${duration(r.activeSeconds)}</td></tr>`,
        )
        .join("") || `<tr><td colspan="6" class="muted">${rows.length ? "لا نتائج." : "لا متدربين بعد."}</td></tr>`;
    try {
      localStorage.setItem("smart-ai:report-learners", JSON.stringify({ view: vSel.value, sort: sSel.value }));
    } catch {
      /* لا تخزين */
    }
  };
  vSel.addEventListener("change", paint);
  sSel.addEventListener("change", paint);
  qIn.addEventListener("input", paint);
  paint();
}
