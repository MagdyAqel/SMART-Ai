// «المطلوب منك»: ما يلزم المتعلم الآن في كل صفحة، في أعلاها وبالشكل نفسه (طلب صاحب المشروع، ديسمبر 2026).
//   الرئيسية: ما بقي للشهادة كلها · صفحة المهارة: ما بقي فيها · صفحة الدرس: خطواته · صفحة المهمة: ما عليك فيها الآن.
import { electiveStatus } from "./electives.js";
import { lessonKey } from "./engine.js";
import { countWord, gapsListHtml, skillGaps } from "./skill-gaps.js";
import { POINTS, lessonTasks, resultView, skillStatuses, taskKey } from "./store.js";
import { pointsTag } from "./points.js";
import { ar, esc } from "./ui.js";

const MARK = { done: "✓", wait: "⏳", todo: "○", info: "•" };
const row = (state, html) => `<li class="rq-${state}"><span class="rq-mark" aria-hidden="true">${MARK[state]}</span><span>${html}</span></li>`;
const box = (title, note, rows, { extra = "", cls = "" } = {}) =>
  `<section class="card rq ${cls}" aria-label="${esc(title)}"><h2>📋 ${esc(title)}</h2>${note ? `<p class="rq-note">${note}</p>` : ""}${rows.length ? `<ul class="rq-list">${rows.join("")}</ul>` : ""}${extra}</section>`;
const taskHref = (sid, l, t) => `#/task/${esc(sid)}/${esc(l.id)}/${esc(t.id)}`;

/** الرئيسية: المهارة الحالية، ثم الدروس الاختيارية، ثم ما بقي للشهادة. */
export function homeRequired(courses, p, settings, waiting) {
  const statuses = skillStatuses(courses, p, settings, false);
  const list = [...courses].filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const gaps = list.map((c) => ({ c, st: statuses.get(c.id)?.status, g: skillGaps(c, p, settings, waiting) }));
  const e = electiveStatus(courses, p, settings);
  const rows = [];
  const open = gaps.filter((x) => x.st !== "locked" && x.g.count);
  for (const { c, g } of open.slice(0, 3)) {
    const parts = [
      g.lessons.length && countWord(g.lessons.length, "درس واحد", "درسان", "دروس"),
      g.todo && countWord(g.todo, "مهمة واحدة", "مهمتان", "مهام"),
      g.videos.length && countWord(g.videos.length, "فيديو واحد", "فيديوهان", "فيديوهات"),
      g.testMissing && "الاختبار البعدي",
    ].filter(Boolean);
    rows.push(row("todo", `<a href="#/course/${esc(c.id)}">المهارة ${ar(c.number ?? c.order)}: ${esc(c.title)}</a> بقي فيها: <b>${parts.join("، ")}</b>`));
  }
  if (open.length > 3) rows.push(row("todo", `<a href="#/courses">ومهارات أخرى مفتوحة لم تكتمل: ${ar(open.length - 3)}</a>`));
  if (!e.locked && e.need && !e.ok)
    rows.push(
      row("todo", e.left
        ? `<a href="#/electives">اختر دروسك الاختيارية</a> بقي أن تختار <b>${ar(e.left)}</b> من ${ar(e.need)}`
        : `<a href="#/electives">دروسك الاختيارية</a> أنجزت <b>${ar(e.doneCount)}</b> من ${ar(e.need)}`),
    );
  const waitN = gaps.reduce((n, x) => n + x.g.tasks.length - x.g.todo, 0);
  if (waitN) rows.push(row("wait", `${countWord(waitN, "مهمة واحدة", "مهمتان", "مهام")} بانتظار التصحيح، ولا يلزمك فيها شيء الآن`));
  const locked = gaps.filter((x) => x.st === "locked").length;
  if (locked) rows.push(row("info", `بعدها ${countWord(locked, "مهارة واحدة", "مهارتان", locked > 10 ? "مهارة" : "مهارات")} تُفتح بالتتابع`));
  if (!rows.length) return box("المطلوب منك", "✅ أنجزت كل المطلوب.", [], { cls: "ok", extra: `<a class="btn small" href="#/certificate">شهادتي ←</a>` });
  return box("المطلوب منك", "لتحصل على الشهادة: أكمل مهام المهارات واختباراتها البعدية ودروسك الاختيارية.", rows, { extra: `<p class="rq-foot"><a href="#/tasks">كل مهامي ←</a></p>` });
}

/** أعلى صفحة المهارة: عدد ما أُنجز من كل نوع، والخطوة التالية، والقائمة كاملة بضغطة. */
export function skillRequired(skill, g, p, settings, lessonsTotal) {
  if (!g.count && !(g.tasks.length - g.todo)) return box("المطلوب منك في هذه المهارة", "✅ أنجزت كل المطلوب هنا.", [], { cls: "ok" });
  const waitN = g.tasks.length - g.todo;
  const task = g.tasks.find((x) => x.state !== "wait");
  const rows = [
    row(g.lessons.length ? "todo" : "done", `الدروس: أكملت <b>${ar(lessonsTotal - g.lessons.length)}</b> من ${ar(lessonsTotal)}`),
    row(g.todo ? "todo" : waitN ? "wait" : "done", g.todo || waitN ? `المهام: ${[g.todo && `بقي أن تنجز <b>${ar(g.todo)}</b>`, waitN && `${ar(waitN)} بانتظار التصحيح`].filter(Boolean).join("، و")}` : "المهام: مكتملة"),
    g.videos.length ? row("todo", `الفيديوهات: بقي أن تكمل مشاهدة <b>${ar(g.videos.length)}</b>`) : "",
    g.hasTest ? row(g.testMissing ? "todo" : "done", g.testMissing ? (g.lessons.length || g.tasks.length || g.videos.length ? "الاختبار البعدي: بعد الدروس والمهام" : "الاختبار البعدي: حان وقته") : "الاختبار البعدي: اجتزته") : "",
  ].filter(Boolean);
  const left = g.lessons.length * POINTS.lesson + g.tasks.length * POINTS.task + (g.testMissing ? POINTS.postTest : 0);
  const next = g.lessons.length
    ? [`#/lesson/${esc(skill.id)}/${esc(g.lessons[0].id)}`, `ابدأ بدرس: ${esc(g.lessons[0].title)}`]
    : task
      ? [taskHref(skill.id, task.l, task.t), `${task.state === "retry" ? "أعد" : "سلّم"} مهمة: ${esc(task.t.title)}`]
      : g.videos.length
        ? null
        : g.testMissing
          ? [`#/posttest/${esc(skill.id)}`, "ابدأ الاختبار البعدي"]
          : null;
  return box("المطلوب منك في هذه المهارة", left ? `بإكمال ما بقي هنا تكسب ${pointsTag(left)} <a href="#/rules">كيف تُحسب النقاط؟</a>` : "", rows, {
    extra: `${next ? `<a class="btn primary rq-next" href="${next[0]}">${next[1]} ←</a>` : ""}<details class="rq-all"><summary>كل ما بقي بالتفصيل</summary><ul class="gaps-list">${gapsListHtml(skill, g, settings)}</ul></details>`,
  });
}

/** أعلى صفحة الدرس: خطواته بالترتيب وحالة كل منها. note: سطر عن الدرس الاختياري. */
export function lessonRequired(course, lesson, p, settings, waiting, { optional = false, note = "", hasVideo = false, points = true } = {}) {
  const v = resultView(settings);
  const done = Boolean(p.completed?.[lessonKey(course.id, lesson.id)]);
  const rows = [row(done ? "done" : "todo", `${hasVideo ? "شاهد الفيديو واقرأ" : "اقرأ"} الدرس`)];
  if (lesson.questions?.length)
    rows.push(row(done ? "done" : "todo", done ? "أجبت عن أسئلة الدرس، فاكتمل الدرس" : `<button type="button" class="linklike" data-rq="quiz">أجب عن أسئلة الدرس</button> ليُحسب مكتملاً ${points ? pointsTag(POINTS.lesson) : ""}`));
  for (const t of lessonTasks(settings, course.id, lesson)) {
    const key = taskKey(course.id, lesson.id, t.id);
    const r = p.tasks?.[key];
    const link = `<a href="${taskHref(course.id, lesson, t)}">${esc(t.title)}</a>`;
    const ok = r && (r.passed || !v.pass);
    rows.push(
      ok ? row("done", `المهمة: ${link} ${v.pass ? "اجتزتها" : "صُحّحت"}`)
        : waiting.has(key) ? row("wait", `المهمة: ${link} سُلّمت، وهي بانتظار التصحيح`)
          : row("todo", `${r ? "أعد تسليم" : "سلّم"} المهمة: ${link} ${points ? pointsTag(POINTS.task) : ""}`),
    );
  }
  return box(optional ? "هذا الدرس اختياري" : "المطلوب منك في هذا الدرس", note, rows, { cls: optional ? "opt" : rows.every((x) => x.includes("rq-done")) ? "ok" : "" });
}

/** أعلى صفحة المهمة: سطر واحد يقول ما على المتعلم الآن. */
export const taskNow = (state, text, btn = "") => `<p class="rq-now ${state}" role="status"><span class="rq-mark" aria-hidden="true">${MARK[state]}</span><span>${text}</span>${btn}</p>`;
