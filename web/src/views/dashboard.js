import { icon } from "../icons.js";
import { bindTilt, ringHtml } from "../depth.js";
import { startTimer, timerHtml } from "../group-timer.js";
import { tourVideoHtml } from "../tour-video.js";
import { announceBadges, badgesHtml, bindMedals } from "../badges.js";
import { newContentBanner, newRequired } from "../new-content.js";
import { rulesSummaryHtml } from "../training-rules.js";
import { loadPublicSettings } from "../store.js";
import { lastLesson } from "../last-place.js";
import { loadWaiting, skillGaps } from "../skill-gaps.js";
import { homeRequired } from "../required.js";
import { activeStreak, courseCompletion, dueReviews, mastery, recommendNext } from "../engine.js";
import { LEVELS, POINTS, loadCourses, loadLeaderboard, loadSettings, myLeaderboardRank, programProgress, skillLabels, skillStatuses, state } from "../store.js";
import { ar, esc, progressBar, spinner } from "../ui.js";
import { actsAsVisitor, isVisitor, visitorCard } from "../visitor.js";

const REASON = {
  weak: "إتقانك لهذه المهارة منخفض؛ مراجعتها الآن ستثبّتها.",
  continue: "تابع من حيث توقفت.",
  start: "ابدأ رحلتك بهذا الدرس.",
};

export async function render(el) {
  el.innerHTML = spinner();
  const [allSkills, labels, settings] = await Promise.all([loadCourses(), skillLabels(), loadSettings()]);
  const statuses = skillStatuses(allSkills, state.progress, settings, state.isAdmin);
  // نوصي فقط بالمهارات المتاحة للمتدرب، ونعرض تقدّمه في المهارات ذات المحتوى
  const courses = allSkills.filter((c) => ["open", "passed"].includes(statuses.get(c.id)?.status));
  const visible = allSkills.filter((c) => !c.comingSoon);
  const p = state.progress;
  const lvl = programProgress(allSkills, p, settings);
  const due = dueReviews(p.review, Date.now()).length;
  const rec = recommendNext(courses, p, state.viewAs ? null : lastLesson(state.user.uid), settings);
  // بعد إتمام الدروس: المهام أولاً، ثم الفيديوهات الباقية (إن اشترطها المدرّب)، والاختبار البعدي آخر شيء
  const waiting = await loadWaiting();
  const after = rec ? null : nextAfterLessons(courses, p, settings, waiting);
  const passedSkills = visible.filter((c) => p.postTests?.[c.id]?.passed).length;
  const streak = activeStreak(p);
  const skills = Object.entries(p.skills)
    .map(([id, s]) => ({ id, label: labels[id] || id, m: mastery(s), attempts: s.attempts }))
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 8);
  const firstName = (p.name || "").split(" ")[0];

  el.innerHTML = `
    <h1 class="page-title">أهلاً ${esc(firstName)} 👋</h1>
    <div class="home-lead">
    <div class="home-top">
      ${heroHtml(rec, after, courses, statuses)}
      <section class="card ring-card" aria-label="تقدّمك في البرنامج">
        ${ringHtml(lvl.pct, lvl.done ? "أتممت البرنامج 🎓" : `المستوى ${ar(lvl.level)} من ${ar(LEVELS)}`, "نسبة إنجاز البرنامج")}
        <ul class="ring-facts">
          <li><b>${ar(lvl.lessons.done)}</b><small>من ${ar(lvl.lessons.total)}</small><span>دروس</span></li>
          <li><b>${ar(lvl.tasks.done)}</b><small>من ${ar(lvl.tasks.total)}</small><span>مهام ناجحة</span></li>
          <li><b>${ar(lvl.tests.done)}</b><small>من ${ar(lvl.tests.total)}</small><span>اختبارات بعدية</span></li>
        </ul>
        <p class="muted small">${lvl.done ? "أتممت البرنامج كاملاً" : lvl.level >= LEVELS ? "يكتمل البرنامج عند ١٠٠٪" : `باقٍ <b>${ar(lvl.toNext)}</b> نقطة للمستوى ${ar(lvl.level + 1)}`} · <button type="button" class="xp-link">كيف يُحسب؟</button></p>
      </section>
    </div>
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : homeRequired(allSkills, p, settings, waiting)}
    </div>
    ${timerHtml()}
    ${actsAsVisitor() || (state.viewAs && isVisitor()) ? visitorCard("تسليم المهام والاختبارات البعدية والشهادة") : ""}
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : newContentBanner(newRequired(allSkills, p, settings))}
    ${lvl.points ? "" : tourVideoHtml()}
    <section class="stats" aria-label="إحصاءاتك">
      <div class="stat">
        <span class="stat-label">سلسلة الأيام</span>
        <span class="stat-value">${ar(streak)} ${icon("flame", "hot")}</span>
        <span class="stat-note">${streak ? "أيام متتالية تعلّمت فيها؛ عُد غداً لتطيلها" : "تعلّم اليوم (دقيقة على الأقل) لتبدأ السلسلة"}</span>
      </div>
      <a class="stat link-card" href="#/courses">
        <span class="stat-label">مهارات مكتملة</span>
        <span class="stat-value">${ar(passedSkills)} <small class="muted">/ ${ar(visible.length)}</small></span>
        <span class="stat-note">افتح خريطة المهارات ←</span>
      </a>
      <a class="stat link-card" href="#/review">
        <span class="stat-label">مراجعات مستحقة</span>
        <span class="stat-value">${ar(due)}</span>
        <span class="stat-note">${due ? "ابدأ المراجعة الآن ←" : "تظهر هنا أسئلة أخطأت فيها حين يحين موعد مراجعتها"}</span>
      </a>
    </section>
    <div class="grid-2 home-cols">
      <section class="card">
        <h2>إتقان المهارات</h2>
        ${
          skills.length
            ? `<ul class="skills">${skills
                .map(
                  (s) => `<li><span>${esc(s.label)}</span>${progressBar(s.m, `إتقان ${s.label}`)}<b>${ar(s.m)}%</b></li>`,
                )
                .join("")}</ul>`
            : `<p class="muted">أجب عن أسئلة أي درس لنقيس مستواك في مهاراته.</p>`
        }
      </section>

      <section class="card">
        <h2>لوحة الصدارة</h2>
        <div id="leaderboard">${spinner()}</div>
      </section>
    </div>
    ${state.isAdmin && !state.viewAs ? "" : badgesHtml(allSkills)}
    <details class="card fold"><summary>${icon("compass")} <b>تقدّمك في المهارات</b> <span class="muted small">${ar(passedSkills)} من ${ar(visible.length)} مجتازة، وما بقي في كل مهارة</span></summary>
        <ul class="course-progress">${visible
          .map((c) => {
            const cc = courseCompletion(c, p, settings);
            const st = statuses.get(c.id);
            const s = st?.status;
            // مهارة اجتيز اختبارها وبقي فيها جديد (درس أو مهمة أو فيديو أُضيف لاحقاً) يقفل التالية: يُذكر ذلك بدل «مجتازة» وحدها
            const pend = s === "passed" && st.pending;
            const label = pend ? (st.pending.blocks ? "⚠️ بقي فيها جديد" : "✓ مجتازة · درس جديد") : s === "passed" ? "✓ مجتازة" : s === "locked" ? "🔒" : `${ar(cc.done)}/${ar(cc.total)}`;
            const num = c.number ?? c.order;
            return `<li><a href="#/course/${esc(c.id)}" title="${esc(c.title)}"><span class="cp-icon" aria-hidden="true">${esc(c.icon || "📘")}</span><span class="cp-name">${num ? `<b class="cp-num">${ar(num)}.</b> ` : ""}${esc(c.title)}</span></a>${progressBar(s === "passed" && !pend ? 100 : cc.pct, c.title)}<span class="cp-count">${label}</span></li>`;
          })
          .join("")}</ul>
    </details>
    ${lvl.points ? tourVideoHtml() : ""}
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : `<details class="card fold"><summary>${icon("clipboard-list")} <b>نظام التدريب</b> <span class="muted small">التصحيح ومرات التسليم وشروط الانتقال</span></summary>${rulesSummaryHtml(settings, await loadPublicSettings())}</details>`}
    <details class="card fold xp-card" id="xp-card"><summary>${icon("star")} <b>كيف يُحسب مستواك؟</b> <span class="muted small">نقاط الدروس والمهام والاختبارات</span></summary>
          <p>المستوى يقيس <b>ما أنجزته من البرنامج</b>، وهو موحّد للجميع: ${ar(LEVELS)} مستويات، كل ١٠٪ من البرنامج مستوى، ومن يُنجز كل شيء يصل إلى ١٠٠٪ ويُتمّ البرنامج.</p>
          <table class="xp-table"><tbody>
            ${[
              ["book-open", "دروس مكتملة", lvl.lessons, POINTS.lesson],
              ["pin", "مهام ناجحة (٧٠ فأكثر)", lvl.tasks, POINTS.task],
              ["target", "اختبارات بعدية ناجحة", lvl.tests, POINTS.postTest],
            ]
              .map(([i, label, x, each]) => `<tr><td>${icon(i)} ${label}</td><td class="nowrap">${ar(x.done)} من ${ar(x.total)} × ${ar(each)}</td><td class="nowrap"><b>${ar(x.done * each)}</b></td></tr>`)
              .join("")}
            <tr class="xp-total"><td>المجموع</td><td class="nowrap">من ${ar(lvl.max)}</td><td class="nowrap"><b>${ar(lvl.points)}</b></td></tr>
          </tbody></table>
          <ul>
            <li>نسبتك = نقاطك ÷ نقاط البرنامج كاملاً = <b>${ar(lvl.pct)}٪</b>، فأنت في المستوى ${ar(lvl.level)}.</li>
            <li>أسئلة التدريب والمراجعة لا تمنح نقاطاً، والخطأ فيها لا يُنقص شيئاً: هي لتتعلّم وتتقن، وأثرها يظهر في «إتقان المهارات».</li>
            <li>إذا أُضيف محتوى جديد إلى البرنامج تُحسب النسبة من المحتوى كله، فأكمل الجديد لتعود نسبتك كاملة.</li>
          </ul>
    </details>`;

  bindMedals(el);
  const myUid = state.viewAs?.uid || state.user.uid;
  const row = (r, rank) =>
    `<li class="${r.uid === myUid ? "me" : ""}"><span class="rank">${ar(rank)}</span><span>${esc(
      r.name,
    )}</span><span class="muted">المستوى ${ar(r.level)}</span><b>${ar(r.xp)} نقطة</b></li>`;
  loadLeaderboard()
    .then(async (rows) => {
      const box = el.querySelector("#leaderboard");
      if (!box) return;
      // المتعلم خارج العشرة الأوائل: يظهر سطره بترتيبه الفعلي تحتها
      let mine = "";
      if (!(state.isAdmin && !state.viewAs) && lvl.points > 0 && !rows.some((r) => r.uid === myUid)) {
        const rank = await myLeaderboardRank(lvl.points).catch(() => null);
        if (rank) mine = `<li class="gap" aria-hidden="true">⋯</li>${row({ uid: myUid, name: p.name || "أنت", level: lvl.level, xp: lvl.points }, rank)}`;
      }
      box.innerHTML = rows.length || mine
        ? `<ol class="leaders">${rows.map((r, i) => row(r, i + 1)).join("")}${mine}</ol>`
        : `<p class="muted">كن أول من يتصدّر!</p>`;
    })
    .catch(() => {
      const box = el.querySelector("#leaderboard");
      if (box) box.innerHTML = `<p class="muted">تعذّر تحميل لوحة الصدارة.</p>`;
    });
  announceBadges(allSkills); // تهنئة بشارة جديدة
  el.querySelector(".xp-link")?.addEventListener("click", () => {
    const box = el.querySelector("#xp-card");
    box.open = true;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const stopTilt = bindTilt(el);
  const stopTimer = startTimer(el); // عدّاد انتهاء التدريب في المجموعة (يُوقف عند مغادرة الصفحة)
  return () => {
    stopTilt();
    stopTimer?.();
  };
}

/** أول ما يراه المتدرب: خطوته التالية بغلاف المهارة وزر واحد. */
function heroHtml(rec, after, courses, statuses) {
  const x = rec
    ? {
        course: rec.course, title: rec.lesson.title, cta: "افتح الدرس",
        why: `${REASON[rec.reason]}${rec.reason === "weak" ? ` (الإتقان الحالي ${ar(rec.mastery)}%)` : ""}`,
        href: `#/lesson/${esc(rec.course.id)}/${esc(rec.lesson.id)}`,
      }
    : after;
  if (!x)
    return `<section class="card hero-next plain"><div class="hn-text"><p class="hn-kicker">خطوتك التالية</p>${
      courses.length
        ? `<h2>أنجزت كل المتاح لك 🎉</h2><p>${[...statuses.values()].some((v) => v.status === "locked") ? "تُفتح المهارة التالية حين تكتمل شروطها." : "أحسنت!"}</p><a class="btn primary big-cta" href="#/courses">خريطة المهارات</a>`
        : `<h2>لا توجد مهارات بعد</h2><p>${state.isAdmin ? 'أنشئ دورة من <a href="#/admin">صفحة الإدارة</a>.' : "سيضيفها المشرف قريباً."}</p>`
    }</div></section>`;
  const num = x.course.number ?? x.course.order;
  return `<section class="card hero-next" data-tilt>
    <div class="hn-text">
      <p class="hn-kicker">خطوتك التالية</p>
      <h2>${esc(x.title)}</h2>
      <p class="hn-skill">${num ? `المهارة ${ar(num)}: ` : ""}${esc(x.course.title)}</p>
      <p class="muted">${x.why}</p>
      ${x.href ? `<a class="btn primary big-cta" href="${x.href}">${x.cta}</a>` : ""}
    </div>
    <div class="hn-art" aria-hidden="true"><span class="hn-face">${x.course.cover ? `<img src="${esc(x.course.cover)}" alt="" />` : `<i>${esc(x.course.icon || "📘")}</i>`}</span>${num ? `<b class="hn-num">${ar(num)}</b>` : ""}</div>
  </section>`;
}

/** الخطوة التالية بعد إتمام دروس المهارات المفتوحة: أول مهمة باقية، ثم الفيديوهات، ثم الاختبار البعدي، ثم انتظار التصحيح. */
function nextAfterLessons(courses, p, settings, waiting) {
  const ordered = [...courses].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  let waitOnly = null;
  for (const course of ordered) {
    const g = skillGaps(course, p, settings, waiting);
    const task = g.tasks.find((x) => x.state !== "wait");
    if (task)
      return {
        course, title: `مهمة: ${task.t.title}`, cta: task.state === "retry" ? "أعد المهمة" : "افتح المهمة",
        href: `#/task/${esc(course.id)}/${esc(task.l.id)}/${esc(task.t.id)}`,
        why: task.state === "retry" ? "لم تجتز هذه المهمة بعد؛ أعدها قبل الاختبار البعدي." : "أتممت الدروس؛ أنجز مهام المهارة قبل الاختبار البعدي.",
      };
    if (g.videos.length) {
      const v = g.videos[0];
      return {
        course, title: `فيديو: ${v.title}`, cta: "شاهد الفيديو",
        href: v.where === "skill" ? `#/course/${esc(course.id)}` : `#/lesson/${esc(course.id)}/${esc(v.where)}`,
        why: `أكمل مشاهدة فيديوهات المهارة (بقي ${ar(g.videos.length)}).`,
      };
    }
    if (g.testMissing && !g.tasks.length)
      return { course, title: "الاختبار البعدي", cta: "ابدأ الاختبار", href: `#/posttest/${esc(course.id)}`, why: "أنجزت الدروس والمهام 🎉 بقي الاختبار البعدي، وهو آخر خطوة في المهارة." };
    if (g.tasks.length && !waitOnly) waitOnly = { course, g };
  }
  if (waitOnly)
    return {
      course: waitOnly.course, title: "مهامك بانتظار التصحيح", cta: "📌 مهامي", href: "#/tasks",
      why: `${ar(waitOnly.g.tasks.length)} من مهامك تنتظر التصحيح. بعد صدور درجاتها يأتي دور الاختبار البعدي.`,
    };
  return null;
}
