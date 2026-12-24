// لوحة المدرّب في صفحة «الإدارة»: مؤشرات سريعة، ومن يحتاج متابعة، والنشاط، واجتياز كل مهارة.
// تُحسب من ملفات المتدربين والتسليمات التي تحمّلها الصفحة أصلاً (لا قراءات إضافية من قاعدة البيانات).
import { duration, summarize } from "./admin-data.js";
import { completionMap } from "./completion.js";
import { hbars, vbars } from "./charts.js";
import { groupOf } from "./groups.js";
import { icon } from "./icons.js";
import { leftToFinish, weeklyData } from "./weekly-report.js";
import { ar, dayCount, esc } from "./ui.js";

const DAY = 86_400_000;
const who = (x) => esc(x.name || x.email || "متدرب");
const kpi = (ic, label, value, note = "", href = "") =>
  `<${href ? `a href="${href}"` : "div"} class="kpi"><span class="kpi-i">${icon(ic)}</span><span class="kpi-l">${label}</span><b>${value}</b><small>${note || "&nbsp;"}</small></${href ? "a" : "div"}>`;

/** الأرقام كلها لمجموعة واحدة أو للجميع. */
export function boardData({ users, subs, courses, platform, issued = null, done = completionMap(users, courses, platform, issued), group = "", now = Date.now() }) {
  const trainees = users.filter((u) => u.role !== "visitor" && !u.banned && (!group || groupOf(platform, u)?.id === group));
  const live = courses.filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rows = trainees.map((u) => summarize(u, courses, platform));
  const uids = new Set(trainees.map((u) => u.uid));
  const mine = subs ? subs.filter((s) => uids.has(s.uid)) : null;
  const week = weeklyData(trainees, rows, now, done);
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY);
    const key = d.toISOString().slice(0, 10);
    return {
      label: d.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" }),
      short: d.toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" }),
      value: Math.round(rows.reduce((s, r) => s + (r.daily[key] || 0), 0) / 60),
    };
  });
  return {
    n: rows.length,
    week,
    daily,
    avg: rows.length ? Math.round(rows.reduce((s, r) => s + r.progress, 0) / rows.length) : 0,
    finished: week.finished.length,
    pending: mine ? mine.filter((s) => s.status === "submitted").length : null,
    flagged: mine ? mine.filter((s) => s.flagged && !s.reviewed).length : 0,
    skills: live.map((c) => ({ label: `${ar(c.number ?? c.order)}. ${c.title}`, value: rows.filter((r) => r.passedIds.includes(c.id)).length })),
  };
}

/** قائمة المتابعة: لكل متدرب سبب واحد، الأهم أولاً (قارب الإنهاء، ثم انقطع، ثم لم يبدأ، ثم تعثّر). */
export function followUps(week) {
  const seen = new Set();
  const out = [];
  const add = (list, kind, why) =>
    list.forEach((x) => {
      if (seen.has(x.uid)) return;
      seen.add(x.uid);
      out.push({ ...x, kind, why: why(x) });
    });
  add(week.nearly, "قارب الإنهاء", (x) => `${leftToFinish(x.completion) ? `بقي للشهادة: ${leftToFinish(x.completion)}. ` : ""}آخر دخول قبل ${dayCount(x.idleDays)}، ودروسه ${ar(x.progress)}٪`);
  add(week.stopped, "انقطع", (x) => `آخر دخول قبل ${dayCount(x.idleDays)}، وأنجز ${ar(x.progress)}٪ من الدروس`);
  add(week.notStarted, "لم يبدأ", (x) => (x.age === null ? "لم يُنهِ درساً بعد" : `سجّل قبل ${dayCount(x.age)} ولم يُنهِ درساً`));
  add(week.struggling, "تعثّر", (x) => `مهام لم يجتزها بعد: ${ar(x.failing)}`);
  return out;
}

const SHOW = 6;
function kpisHtml(d) {
  const w = d.week;
  const trend = w.prevSecs ? Math.round(((w.secs - w.prevSecs) / w.prevSecs) * 100) : null;
  const share = d.n ? Math.round((w.active.length / d.n) * 100) : 0;
  return `
    <div class="kpis">
      ${kpi("users", "المتدربون", ar(d.n), `أنهى البرنامج: ${ar(d.finished)}`, "#/admin/users")}
      ${kpi("activity", "نشطون هذا الأسبوع", ar(w.active.length), d.n ? `${ar(share)}٪ من المتدربين` : "", "#/admin/reports")}
      ${kpi("chart-line", "متوسط التقدّم", `${ar(d.avg)}٪`, "من الدروس المنشورة", "#/admin/reports")}
      ${kpi("clock", "وقت التعلّم هذا الأسبوع", duration(w.secs), trend === null ? "" : `${trend > 0 ? "▲" : trend < 0 ? "▼" : ""} ${ar(Math.abs(trend))}٪ عن الأسبوع السابق`)}
      ${kpi("list-checks", "بانتظار التصحيح", d.pending == null ? "—" : ar(d.pending), d.flagged ? `${ar(d.flagged)} للمراجعة` : "لا شيء للمراجعة", "#/admin/grading")}
    </div>`;
}

/** تفاصيل مطوية أسفل الصفحة. */
function moreHtml(d) {
  const w = d.week;
  const follow = followUps(w);
  const sum = (ic, title, note) => `<summary>${icon(ic)} <b>${title}</b> ${note}</summary>`;
  return `
    <details class="card fold board-follow" data-k="follow">${sum("triangle-alert", "يحتاجون متابعة", `<span class="tag">${ar(follow.length)}</span>`)}
        ${
          follow.length
            ? `<ul>${follow
                .slice(0, SHOW)
                .map((x) => `<li><span><b>${who(x)}</b><small class="muted">${x.why}</small></span><span class="tag">${x.kind}</span></li>`)
                .join("")}</ul>${follow.length > SHOW ? `<p class="small"><a href="#/admin/reports">اعرض الجميع (${ar(follow.length)}) في التقارير</a></p>` : ""}`
            : `<p class="muted">لا أحد الآن: كل من بدأ ما زال نشطاً، ولا مهام متعثرة.</p>`
        }
    </details>
    <details class="card fold board-follow" data-k="done">${sum("graduation-cap", "أنهوا البرنامج", `<span class="tag d1">${ar(w.finished.length)}</span>`)}
          ${w.finished.length ? `<ul>${w.finished.map((x) => `<li><span><b>${who(x)}</b></span><span class="tag ${x.completion.issued ? "d1" : ""}">${x.completion.issued ? "شهادته معتمدة" : "أتمّ المطلوب"}</span></li>`).join("")}</ul>` : `<p class="muted small">لم يُنهِ أحد البرنامج بعد.</p>`}
          <p class="muted small">من أنهى لا يظهر في قائمة المتابعة، ولو قلّت نسبة دروسه عن ١٠٠٪ أو توقف عن الدخول.</p></details>
    <details class="card fold" data-k="activity">${sum("activity", "النشاط في آخر ١٤ يوماً", "")}
        <p class="muted small">مجموع دقائق التعلّم في كل يوم${w.lessons || w.tasks ? ` · هذا الأسبوع: دروس مكتملة ${ar(w.lessons)}، ومهام مسلّمة ${ar(w.tasks)}` : ""}</p>
        ${d.daily.some((x) => x.value) ? vbars(d.daily, "دقيقة", 3) : `<p class="muted">لا نشاط مسجّل في هذه المدة.</p>`}
    </details>
    <details class="card fold board-skills" data-k="skills"><summary>${icon("chart-line")} <b>أين وصل المتدربون؟</b> <span class="muted small">عدد من اجتاز كل مهارة، بترتيب البرنامج</span></summary>
      ${hbars(d.skills, "متدرباً")}
    </details>`;
}

/** يرسم اللوحة ويعيد رسمها عند اختيار مجموعة. */
export function mountBoard(root, src) {
  const groups = Object.entries(src.platform?.groups || {});
  if (!src.users) {
    root.innerHTML = `<p class="card muted">تعذّر تحميل بيانات المتدربين الآن. أعد فتح الصفحة لعرض المؤشرات.</p>`;
    return;
  }
  root.innerHTML = `${
    groups.length
      ? `<label class="board-filter">المجموعة <select id="board-group"><option value="">كل المتدربين</option>${groups.map(([id, g]) => `<option value="${esc(id)}">${esc(g.name || id)}</option>`).join("")}</select></label>`
      : ""
  }<div class="board-body"></div>`;
  const done = completionMap(src.users, src.courses, src.platform, src.issued);
  const paint = (group) => {
    const d = boardData({ ...src, done, group });
    const open = [...src.more.querySelectorAll("details[open]")].map((x) => x.dataset.k);
    root.querySelector(".board-body").innerHTML = kpisHtml(d);
    src.more.innerHTML = moreHtml(d);
    src.more.querySelectorAll("details[data-k]").forEach((x) => (x.open = open.includes(x.dataset.k)));
  };
  paint("");
  root.querySelector("#board-group")?.addEventListener("change", (e) => paint(e.target.value));
}
