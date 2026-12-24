// تقرير الحاصلين على الشهادة (لوحة التقارير): كل شهادة في السجل، ومن أتمّ البرنامج ولم تُعتمد شهادته بعد مع السبب.
import { certCode, verifyUrl } from "./cert-issue.js";
import { groupOf, effectiveSettings } from "./groups.js";
import { isComplete, ratingForCert } from "./rating.js";
import { ar, esc, toast } from "./ui.js";
import { certificateData, gradeLabel } from "./views/certificate.js";

const NO_GROUP = "بلا مجموعة";
const ms = (t) => (typeof t === "number" ? t : t?.toMillis?.() || 0);
const day = (t) => (t ? new Date(t).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" }) : "—");

/** صفوف التقرير. issued: سجل الشهادات (Map برقم الشهادة)، أو null إن تعذّرت قراءته. */
export function certificateRows({ users, courses, platform, ratings = [], issued }) {
  const rated = new Map(ratings.map((r) => [r.uid, r]));
  const seen = new Set();
  const rows = [];
  for (const u of users) {
    const code = certCode(u.uid);
    const rec = issued?.get(code);
    const mine = effectiveSettings(platform || {}, u);
    const c = rec ? null : certificateData(courses, u, mine);
    if (rec) seen.add(code);
    else if (!c.done || u.banned) continue;
    const pct = rec ? rec.pct : c.pct;
    rows.push({
      code,
      name: u.name || rec?.name || "متدرب",
      email: u.email || "",
      group: groupOf(platform || {}, u)?.name || NO_GROUP,
      pct,
      label: rec?.label || gradeLabel(pct),
      completedAt: ms(rec ? rec.completedAt : c.completedAt),
      issuedAt: ms(rec?.issuedAt),
      issued: Boolean(rec),
      why: rec ? "" : !issued ? "تعذّرت قراءة سجل الشهادات" : ratingForCert(mine) && !isComplete(rated.get(u.uid)) ? "لم يقيّم المنصة بعد" : "تنتظر الاعتماد",
    });
  }
  // شهادة في السجل حُذف حساب صاحبها: تبقى في التقرير
  for (const [code, rec] of issued || [])
    if (!seen.has(code))
      rows.push({ code, name: rec.name || "متدرب", email: "", group: "حساب محذوف", pct: rec.pct, label: rec.label || gradeLabel(rec.pct), completedAt: ms(rec.completedAt), issuedAt: ms(rec.issuedAt), issued: true, why: "" });
  return rows;
}

const SORT = {
  date: (a, b) => b.completedAt - a.completedAt,
  grade: (a, b) => b.pct - a.pct || a.completedAt - b.completedAt,
  name: (a, b) => String(a.name).localeCompare(String(b.name), "ar"),
};

export function mountCertReport(box, rows, total) {
  const groups = [...new Set(rows.map((r) => r.group))].sort((a, b) => a.localeCompare(b, "ar"));
  const ok = rows.filter((r) => r.issued);
  const tile = (label, value, note = "") => `<div class="stat-tile"><span class="muted small">${label}</span><b>${value}</b>${note ? `<span class="muted small">${note}</span>` : ""}</div>`;
  box.innerHTML = `
    <section class="stat-row">
      ${tile("حصلوا على الشهادة", ar(ok.length), total ? `من ${ar(total)} متدرباً` : "")}
      ${tile("أتمّوا ولم تُعتمد بعد", ar(rows.length - ok.length))}
      ${tile("متوسط الدرجة", ok.length ? `${ar(Math.round(ok.reduce((n, r) => n + r.pct, 0) / ok.length))}٪` : "—")}
      ${tile("بتقدير ممتاز", ar(ok.filter((r) => r.pct >= 90).length))}
    </section>
    <section class="card">
      <div class="row wrap between"><h2>الحاصلون على الشهادة</h2><span class="row wrap"><button class="btn small" id="cr-copy" type="button">📋 نسخ القائمة</button><button class="btn small" id="cr-export" type="button">⬇️ تصدير Excel</button></span></div>
      <div class="grade-filter" role="search">
        <select id="cr-status" aria-label="الحالة"><option value="issued">شهادة معتمدة</option><option value="pending">أتمّوا ولم تُعتمد بعد</option><option value="">الكل</option></select>
        <select id="cr-group" aria-label="المجموعة"><option value="">كل المجموعات</option>${groups.map((g) => `<option>${esc(g)}</option>`).join("")}</select>
        <select id="cr-sort" aria-label="الترتيب"><option value="date">الأحدث إنجازاً</option><option value="grade">الأعلى درجة</option><option value="name">حسب الاسم</option></select>
        <input id="cr-q" type="search" placeholder="🔎 ابحث بالاسم أو البريد أو رقم الشهادة" aria-label="بحث في الشهادات" />
      </div>
      <p class="muted small" id="cr-count" role="status"></p>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>#</th><th>المتدرب</th><th>المجموعة</th><th>الدرجة</th><th>التقدير</th><th>تاريخ الإنجاز</th><th>رقم الشهادة</th><th>الحالة</th></tr></thead>
        <tbody id="cr-body"></tbody></table></div>
    </section>`;
  const $ = (s) => box.querySelector(s);
  const list = () => {
    const q = $("#cr-q").value.trim().toLowerCase();
    const st = $("#cr-status").value;
    const g = $("#cr-group").value;
    return rows
      .filter((r) => (!st || r.issued === (st === "issued")) && (!g || r.group === g) && (!q || `${r.name} ${r.email} ${r.code}`.toLowerCase().includes(q)))
      .sort(SORT[$("#cr-sort").value]);
  };
  const paint = () => {
    const l = list();
    $("#cr-count").textContent = `${ar(l.length)} من ${ar(rows.length)}`;
    $("#cr-body").innerHTML =
      l
        .map(
          (r, i) => `<tr><td class="muted">${ar(i + 1)}</td><td>${esc(r.name)}${r.email ? `<br><span class="muted small" dir="ltr">${esc(r.email)}</span>` : ""}</td><td class="small">${esc(r.group)}</td><td>${ar(r.pct)}٪</td><td>${esc(r.label)}</td><td class="small">${day(r.completedAt)}</td>
          <td dir="ltr">${r.issued ? `<a href="#/verify/${esc(r.code)}" target="_blank" rel="noopener">${esc(r.code)}</a>` : "—"}</td><td><span class="tag ${r.issued ? "d1" : ""}">${r.issued ? "✓ معتمدة" : esc(r.why)}</span></td></tr>`,
        )
        .join("") || `<tr><td colspan="8" class="muted">${rows.length ? "لا نتائج بهذا الاختيار." : "لم يُتمّ أحد البرنامج بعد."}</td></tr>`;
  };
  box.querySelectorAll("select").forEach((s) => s.addEventListener("change", paint));
  $("#cr-q").addEventListener("input", paint);
  paint();

  $("#cr-copy").addEventListener("click", () => {
    const l = list();
    const text = [`🎓 ${$("#cr-status").selectedOptions[0].text}${$("#cr-group").value ? ` · ${$("#cr-group").value}` : ""} (${ar(l.length)})`, ...l.map((r, i) => `${ar(i + 1)}. ${r.name} · ${ar(r.pct)}٪ ${r.label}`)].join("\n");
    navigator.clipboard.writeText(text).then(
      () => toast("نُسخت القائمة. الصقها في واتساب أو في بريد.", "success"),
      () => toast("تعذّر النسخ من هذا المتصفح.", "error"),
    );
  });
  $("#cr-export").addEventListener("click", async () => {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const H = (value) => ({ value, fontWeight: "bold", backgroundColor: "#E6F4F1" });
    const date = (t) => (t ? { type: Date, value: new Date(t), format: "yyyy-mm-dd" } : null);
    const data = [
      ["المتدرب", "البريد", "المجموعة", "الدرجة %", "التقدير", "تاريخ الإنجاز", "تاريخ الاعتماد", "رقم الشهادة", "الحالة", "رابط التحقق"].map(H),
      ...list().map((r) => [{ value: r.name }, { value: r.email }, { value: r.group }, { type: Number, value: r.pct }, { value: r.label }, date(r.completedAt), date(r.issuedAt), { value: r.issued ? r.code : "" }, { value: r.issued ? "معتمدة" : r.why }, { value: r.issued ? verifyUrl(r.code) : "" }]),
    ];
    await writeXlsxFile(data, { fileName: `الحاصلون-على-الشهادة-${new Date().toISOString().slice(0, 10)}.xlsx`, rightToLeft: true, stickyRowsCount: 1,
      columns: [{ width: 28 }, { width: 30 }, { width: 22 }, { width: 10 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 22 }, { width: 56 }] });
  });
}
