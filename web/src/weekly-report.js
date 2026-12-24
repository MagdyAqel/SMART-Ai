// تقرير الأسبوع للمدرّب (اقتراح ٧، ديسمبر 2026): من توقّف عن التقدّم، ومن لم يبدأ، ومن تعثّر في مهامه،
// ومن أنجز هذا الأسبوع؛ ليتدخّل المدرّب مبكراً. يُحسب في المتصفح من ملفات المتدربين نفسها (لا قراءات إضافية).
import { icon } from "./icons.js";
import { ar, esc } from "./ui.js";
import { duration } from "./admin-data.js";

const DAY = 86_400_000;
const NEAR = 80; // نسبة الدروس التي يُعدّ المتدرب عندها قريباً من الإنهاء
const ms = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : t ? Date.parse(t) || 0 : 0);
const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

/** ما بقي على المتدرب ليحصل على شهادته: «مهمتان واختبار واحد» ("" إن لم يبقَ شيء). */
export function leftToFinish(c) {
  const unit = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : `${ar(n)} ${n <= 10 ? few : many}`);
  return [
    c?.tasksLeft ? unit(c.tasksLeft, "مهمة واحدة", "مهمتان", "مهام", "مهمة") : "",
    c?.testsLeft ? unit(c.testsLeft, "اختبار واحد", "اختباران", "اختبارات", "اختباراً") : "",
  ].filter(Boolean).join(" و");
}

/** أرقام الأسبوع لكل متدرب: دقائق النشاط، والدروس والمهام المنجزة، والمهام المتعثرة.
 *  done: Map من completion.js؛ من أنهى البرنامج لا يُحسب منقطعاً ولا متعثراً مهما كانت نسبة دروسه. */
export function weeklyData(users, rows, now = Date.now(), done = new Map()) {
  const week = Array.from({ length: 7 }, (_, i) => dayKey(now - i * DAY));
  const prev = Array.from({ length: 7 }, (_, i) => dayKey(now - (i + 7) * DAY));
  const byUid = new Map(users.map((u) => [u.uid, u]));
  const list = rows
    .filter((r) => r.role === "trainee" && !r.banned)
    .map((r) => {
      const u = byUid.get(r.uid) || {};
      const secs = week.reduce((s, k) => s + (r.daily[k] || 0), 0);
      const prevSecs = prev.reduce((s, k) => s + (r.daily[k] || 0), 0);
      const lessons = Object.values(u.completed || {}).filter((c) => now - ms(c?.at) < 7 * DAY).length;
      const tasks = Object.values(u.tasks || {});
      const tasksWeek = tasks.filter((t) => now - ms(t?.lastAt ?? t?.at) < 7 * DAY).length;
      const failing = tasks.filter((t) => !t?.passed && (t?.attempts || 0) >= 1).length;
      const seen = r.lastSeen ? r.lastSeen.getTime() : 0;
      const idleDays = seen ? Math.floor((now - seen) / DAY) : null;
      const age = r.createdAt ? Math.floor((now - r.createdAt.getTime()) / DAY) : null;
      const c = done.get(r.uid) || null;
      return { ...r, completion: c, finished: Boolean(c?.finished), secs, prevSecs, lessonsWeek: lessons, tasksWeek, failing, idleDays, age };
    });
  const open = list.filter((x) => !x.finished);
  const idle = open.filter((x) => x.lessonsDone > 0 && x.progress < 100 && x.idleDays !== null && x.idleDays >= 7).sort((a, b) => b.idleDays - a.idleDays);
  const near = (x) => x.progress >= NEAR;
  return {
    list,
    // أنهوا البرنامج بشروط الشهادة أو لهم شهادة معتمدة
    finished: list.filter((x) => x.finished),
    // توقفوا وقد قاربوا الإنهاء: الأولى بالتذكير
    nearly: idle.filter(near).sort((a, b) => b.progress - a.progress),
    active: list.filter((x) => x.secs > 0),
    // كان نشطاً ثم انقطع أسبوعاً أو أكثر، ولم يُنهِ البرنامج
    stopped: idle.filter((x) => !near(x)),
    // سجّل منذ ٣ أيام أو أكثر ولم يُنهِ درساً واحداً
    notStarted: open.filter((x) => x.lessonsDone === 0 && (x.age === null || x.age >= 3)).sort((a, b) => (b.age || 0) - (a.age || 0)),
    // مهام لم يجتزها بعد
    struggling: open.filter((x) => x.failing > 0).sort((a, b) => b.failing - a.failing),
    // الأكثر إنجازاً هذا الأسبوع
    stars: list.filter((x) => x.lessonsWeek + x.tasksWeek > 0).sort((a, b) => b.lessonsWeek + b.tasksWeek * 2 - (a.lessonsWeek + a.tasksWeek * 2)).slice(0, 5),
    secs: list.reduce((s, x) => s + x.secs, 0),
    prevSecs: list.reduce((s, x) => s + x.prevSecs, 0),
    lessons: list.reduce((s, x) => s + x.lessonsWeek, 0),
    tasks: list.reduce((s, x) => s + x.tasksWeek, 0),
  };
}

const who = (x) => esc(x.name || x.email || "متدرب");
const group = (title, items, line, empty) => `<details class="wk-group" ${items.length ? "open" : ""}>
  <summary><b>${title}</b> <span class="tag ${items.length ? "d3" : "d1"}">${ar(items.length)}</span></summary>
  ${items.length ? `<ul class="wk-list">${items.slice(0, 30).map((x) => `<li>${line(x)}</li>`).join("")}</ul>${items.length > 30 ? `<p class="muted small">و${ar(items.length - 30)} غيرهم (في ملف Excel).</p>` : ""}` : `<p class="muted small">${empty}</p>`}
</details>`;

export function weeklyHtml(d) {
  const trend = d.prevSecs ? Math.round(((d.secs - d.prevSecs) / d.prevSecs) * 100) : null;
  return `<section class="card weekly" id="weekly">
    <div class="row wrap between"><h2>${icon("clipboard-list")} تقرير الأسبوع: آخر ٧ أيام</h2>
      <button class="btn small" id="wk-copy" type="button">📋 نسخ التقرير نصاً</button></div>
    <p class="muted small">نشط هذا الأسبوع: <b>${ar(d.active.length)}</b> من ${ar(d.list.length)} متدرباً ·
      النشاط: <b>${duration(d.secs)}</b>${trend === null ? "" : ` (${trend >= 0 ? "▲" : "▼"} ${ar(Math.abs(trend))}% عن الأسبوع السابق)`} ·
      دروس أُنجزت: <b>${ar(d.lessons)}</b> · مهام سُلّمت: <b>${ar(d.tasks)}</b></p>
    ${group("🏁 قاربوا الإنهاء ثم توقفوا", d.nearly, (x) => `${who(x)} <span class="muted small">· آخر دخول قبل ${ar(x.idleDays)} يوماً · الدروس ${ar(x.progress)}%${leftToFinish(x.completion) ? ` · بقي للشهادة: ${leftToFinish(x.completion)}` : ""}</span>`, "لا أحد.")}
    ${group("⏸️ توقّفوا عن التقدّم (أسبوع أو أكثر)", d.stopped, (x) => `${who(x)} <span class="muted small">· آخر دخول قبل ${ar(x.idleDays)} يوماً · التقدّم ${ar(x.progress)}%</span>`, "لا أحد: كل من بدأ ما زال نشطاً 👏")}
    ${group("🚪 لم يبدؤوا بعد", d.notStarted, (x) => `${who(x)} <span class="muted small">${x.age === null ? "" : `· سجّل قبل ${ar(x.age)} يوماً`}${x.lastSeen ? "" : " · لم يدخل أبداً"}</span>`, "كل المتدربين بدؤوا.")}
    ${group("🧗 تعثّروا في مهام", d.struggling, (x) => `${who(x)} <span class="muted small">· ${ar(x.failing)} مهمة لم يجتزها بعد</span>`, "لا مهام متعثرة.")}
    ${group("🎓 أنهوا البرنامج", d.finished, (x) => `${who(x)} <span class="muted small">· ${x.completion?.issued ? "شهادته معتمدة" : "أتمّ المطلوب، والشهادة لم تُعتمد بعد"}</span>`, "لم يُنهِ أحد البرنامج بعد.")}
    ${group("🌟 الأكثر إنجازاً هذا الأسبوع", d.stars, (x) => `${who(x)} <span class="muted small">· ${ar(x.lessonsWeek)} درس · ${ar(x.tasksWeek)} مهمة · ${duration(x.secs)}</span>`, "لا إنجازات مسجّلة هذا الأسبوع بعد.")}
  </section>`;
}

/** نص التقرير للنسخ (واتساب أو بريد). */
export function weeklyText(d) {
  const names = (xs, f) => xs.slice(0, 30).map((x) => `- ${x.name || x.email}${f ? ` (${f(x)})` : ""}`).join("\n") || "- لا أحد";
  return [
    `📋 تقرير الأسبوع (${new Date().toLocaleDateString("ar-EG")})`,
    `نشطون: ${d.active.length} من ${d.list.length} · دروس: ${d.lessons} · مهام: ${d.tasks}`,
    "",
    `🎓 أنهوا البرنامج: ${d.finished.length}`,
    "",
    `🏁 قاربوا الإنهاء ثم توقفوا (${d.nearly.length}):`,
    names(d.nearly, (x) => `${x.progress}%، بقي للشهادة: ${leftToFinish(x.completion) || "—"}`),
    "",
    `⏸️ توقّفوا عن التقدّم (${d.stopped.length}):`,
    names(d.stopped, (x) => `منذ ${x.idleDays} يوماً، ${x.progress}%`),
    "",
    `🚪 لم يبدؤوا بعد (${d.notStarted.length}):`,
    names(d.notStarted),
    "",
    `🧗 تعثّروا في مهام (${d.struggling.length}):`,
    names(d.struggling, (x) => `${x.failing} مهمة`),
    "",
    `🌟 الأكثر إنجازاً:`,
    names(d.stars, (x) => `${x.lessonsWeek} درس، ${x.tasksWeek} مهمة`),
  ].join("\n");
}
