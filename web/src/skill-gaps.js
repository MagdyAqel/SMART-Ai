// «ما ينقصك في هذه المهارة»: تذكير واضح بما لم يُنجز بعد في نهاية المهارة وفي نهاية مجموعة مهامها
// (اقتراح من إحدى المتدربات، ديسمبر 2026). يجمع: الدروس غير المكتملة، والمهام المطلوبة أو التي لم تُجتز
// أو التي تنتظر التصحيح، والفيديوهات الباقية (إن اشترط المدرّب مشاهدتها)، والاختبار البعدي.
import { countedIn, electiveStatus } from "./electives.js";
import { lessonKey, requiredLessons } from "./engine.js";
import { lessonTasks, loadSubmissions, resultView, skillPassScore, state, taskKey, waitingKeys } from "./store.js";
import { ar, esc } from "./ui.js";
import { allSkillVideos, videoRule, videoWatch } from "./video-watch.js";

/** العدد مع المعدود: مهمة واحدة · مهمتان · ٣ مهام */
export const countWord = (n, one, two, many) => (n === 1 ? one : n === 2 ? two : `${ar(n)} ${many}`);

/** ملخص ما بقي في سطر: «مهمتان، درس واحد، الاختبار البعدي». */
export const gapsSummary = (g, test = true) =>
  [
    g.todo && countWord(g.todo, "مهمة واحدة", "مهمتان", "مهام"),
    g.lessons.length && countWord(g.lessons.length, "درس واحد", "درسان", "دروس"),
    g.videos.length && countWord(g.videos.length, "فيديو واحد", "فيديوهان", "فيديوهات"),
    test && g.testMissing && "الاختبار البعدي",
  ].filter(Boolean);

/** مفاتيح المهام التي تنتظر التصحيح للمتعلم الحالي (لا تمنع العرض إن تعذّرت القراءة). */
export const loadWaiting = async () => waitingKeys(await loadSubmissions(300).catch(() => []));

/** ما ينقص المتعلم في المهارة. */
export function skillGaps(skill, p, settings, waiting = new Set()) {
  const v = resultView(settings);
  // المطلوب من هذه المهارة، ومعه ما اختاره المتعلم من دروسها الاختيارية
  const mine = [...requiredLessons(skill, settings), ...countedIn(electiveStatus(state.courses || [skill], p, settings), skill.id)];
  const lessons = mine.filter((l) => !p?.completed?.[lessonKey(skill.id, l.id)]);
  const tasks = [];
  for (const l of mine)
    for (const t of lessonTasks(settings, skill.id, l)) {
      const key = taskKey(skill.id, l.id, t.id);
      const r = p?.tasks?.[key];
      if (r && (r.passed || !v.pass)) continue;
      tasks.push({ l, t, state: waiting.has(key) ? "wait" : r ? "retry" : "todo", best: r?.best });
    }
  const videos = videoRule(settings) === "off" ? [] : videoWatch(allSkillVideos(skill, settings), p).missing;
  const test = p?.postTests?.[skill.id];
  const hasTest = Boolean(skill.postTest?.questions?.length);
  const testMissing = hasTest && !test?.passed;
  const todo = tasks.filter((x) => x.state !== "wait").length;
  return { lessons, tasks, videos, test, hasTest, testMissing, todo, count: lessons.length + todo + videos.length + (testMissing ? 1 : 0) };
}

/** بنود ما بقي (li) مع روابطها. */
export function gapsListHtml(skill, g, settings, test = true) {
  const v = resultView(settings);
  const items = [];
  for (const x of g.tasks) {
    const href = `#/task/${esc(skill.id)}/${esc(x.l.id)}/${esc(x.t.id)}`;
    const tag = {
      todo: `<span class="tag d2">لم تُسلَّم</span>`,
      retry: `<span class="tag d3">لم تُجتز${v.total && x.best != null ? ` · ${ar(x.best)} / ١٠٠` : ""}</span>`,
      wait: `<span class="tag">⏳ بانتظار التصحيح</span>`,
    }[x.state];
    items.push(`<li class="gap-${x.state}"><span class="gap-ico" aria-hidden="true">📌</span><span class="gap-body"><a href="${href}">مهمة: ${esc(x.t.title)}</a> ${tag}</span></li>`);
  }
  for (const l of g.lessons)
    items.push(`<li><span class="gap-ico" aria-hidden="true">📖</span><span class="gap-body"><a href="#/lesson/${esc(skill.id)}/${esc(l.id)}">درس: ${esc(l.title)}</a> <span class="tag d2">لم يكتمل</span></span></li>`);
  for (const x of g.videos)
    items.push(`<li><span class="gap-ico" aria-hidden="true">🎬</span><span class="gap-body"><a href="${x.where === "skill" ? `#/course/${esc(skill.id)}` : `#/lesson/${esc(skill.id)}/${esc(x.where)}`}">فيديو: ${esc(x.title)}</a> <span class="tag d2">شوهد ${ar(x.pct)}٪</span></span></li>`);
  if (test && g.testMissing)
    items.push(`<li><span class="gap-ico" aria-hidden="true">📝</span><span class="gap-body"><a href="#/posttest/${esc(skill.id)}">الاختبار البعدي</a> <span class="tag d2">${
      g.test ? `لم تجتزه · أفضل نتيجة ${ar(g.test.best)}٪ من ${ar(skillPassScore(skill, settings))}٪` : "لم تؤدِّه بعد"
    }</span></span></li>`);
  return items.join("");
}

/**
 * بطاقة التذكير. opts.test: إظهار سطر الاختبار البعدي (لا داعي له في صفحة نتيجة الاختبار نفسها).
 * opts.title: عنوان البطاقة.
 */
export function gapsHtml(skill, g, settings, { test = true, title = "📋 ما ينقصك في هذه المهارة" } = {}) {
  const v = resultView(settings);
  const waitN = g.tasks.length - g.todo;
  if (!g.count && !waitN)
    return `<div class="gaps-card ok"><b>✅ أنجزت كل ما في هذه المهارة</b><span class="muted small">الدروس والمهام${g.hasTest ? " والاختبار البعدي" : ""} مكتملة.</span></div>`;
  const items = gapsListHtml(skill, g, settings, test);
  const parts = gapsSummary(g, test);
  return `<div class="gaps-card ${g.count ? "" : "wait"}" role="status">
    <b>${esc(title)}</b>
    <p class="small">${
      g.count ? `بقي عليك: <b>${parts.join("، ")}</b>${waitN ? ` · و${countWord(waitN, "مهمة واحدة", "مهمتان", "مهام")} بانتظار التصحيح` : ""}.` : `لم يبقَ عليك شيء؛ ${countWord(waitN, "مهمة واحدة تنتظر", "مهمتان تنتظران", "مهام تنتظر")} التصحيح.`
    }</p>
    <ul class="gaps-list">${items}</ul>
  </div>`;
}
