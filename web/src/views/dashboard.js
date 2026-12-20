import { startTimer, timerHtml } from "../group-timer.js";
import { tourVideoHtml } from "../tour-video.js";
import { announceBadges, badgesHtml } from "../badges.js";
import { newContentBanner, newRequired } from "../new-content.js";
import { rulesSummaryHtml } from "../training-rules.js";
import { loadPublicSettings } from "../store.js";
import { lastLesson } from "../last-place.js";
import { loadWaiting, skillGaps } from "../skill-gaps.js";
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
  const rec = recommendNext(courses, p, state.viewAs ? null : lastLesson(state.user.uid));
  // بعد إتمام الدروس: المهام أولاً، ثم الفيديوهات الباقية (إن اشترطها المدرّب)، والاختبار البعدي آخر شيء
  const after = rec ? null : nextAfterLessons(courses, p, settings, await loadWaiting());
  const passedSkills = visible.filter((c) => p.postTests?.[c.id]?.passed).length;
  const streak = activeStreak(p);
  const skills = Object.entries(p.skills)
    .map(([id, s]) => ({ id, label: labels[id] || id, m: mastery(s), attempts: s.attempts }))
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 8);
  const firstName = (p.name || "").split(" ")[0];

  el.innerHTML = `
    <h1 class="page-title">أهلاً ${esc(firstName)} 👋</h1>
    ${timerHtml()}
    ${actsAsVisitor() || (state.viewAs && isVisitor()) ? visitorCard("تسليم المهام والاختبارات البعدية والشهادة") : ""}
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : newContentBanner(newRequired(allSkills, p, settings))}
    ${tourVideoHtml()}
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : rulesSummaryHtml(settings, await loadPublicSettings())}
    <section class="card program-bar" aria-label="تقدّمك في البرنامج">
      <div class="row between wrap"><b>📈 تقدّمك في البرنامج</b><span><b class="big">${ar(lvl.pct)}٪</b> · ${lvl.done ? "🎓 أتممت البرنامج" : `المستوى ${ar(lvl.level)} من ${ar(LEVELS)}`}</span></div>
      <div class="level-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${lvl.pct}" aria-label="نسبة إنجاز البرنامج">
        <i style="width:${lvl.pct}%"></i>${Array.from({ length: LEVELS - 1 }, (_, k) => `<span class="tick" style="inset-inline-start:${(k + 1) * 10}%"></span>`).join("")}
      </div>
      <p class="muted small">${ar(lvl.lessons.done)}/${ar(lvl.lessons.total)} دروس · ${ar(lvl.tasks.done)}/${ar(lvl.tasks.total)} مهام ناجحة · ${ar(lvl.tests.done)}/${ar(lvl.tests.total)} اختبارات بعدية${
        lvl.done ? "" : lvl.level >= LEVELS ? " · يكتمل البرنامج عند ١٠٠٪" : ` · المستوى التالي عند ${ar(lvl.nextPct)}٪`
      }</p>
    </section>
    <section class="stats" aria-label="إحصاءاتك">
      <div class="stat">
        <span class="stat-label">المستوى</span>
        <span class="stat-value">${lvl.done ? "🎓" : ar(lvl.level)} <small class="muted">/ ${ar(LEVELS)}</small></span>
        <span class="stat-note">${lvl.done ? "أتممت البرنامج كاملاً" : `باقٍ <b>${ar(lvl.toNext)}</b> نقطة ${lvl.level >= LEVELS ? "لإتمام البرنامج" : `للمستوى ${ar(lvl.level + 1)}`}`}</span>
        <button type="button" class="stat-note xp-link">كيف يُحسب؟ ↓</button>
      </div>
      <div class="stat">
        <span class="stat-label">سلسلة الأيام</span>
        <span class="stat-value">${ar(streak)} 🔥</span>
        <span class="stat-note">${streak ? "أيام متتالية تعلّمت فيها؛ عُد غداً لتطيلها" : "تعلّم اليوم (دقيقة على الأقل) لتبدأ السلسلة"}</span>
      </div>
      <div class="stat">
        <span class="stat-label">مهارات مكتملة</span>
        <span class="stat-value">${ar(passedSkills)} <small class="muted">/ ${ar(visible.length)}</small></span>
        <span class="stat-note">اجتزتَ اختبارها البعدي</span>
      </div>
      <a class="stat link-card" href="#/review">
        <span class="stat-label">مراجعات مستحقة</span>
        <span class="stat-value">${ar(due)}</span>
        <span class="stat-note">${due ? "ابدأ المراجعة الآن ←" : "تظهر هنا أسئلة أخطأت فيها حين يحين موعد مراجعتها"}</span>
      </a>
    </section>
    ${state.isAdmin && !state.viewAs ? "" : badgesHtml(allSkills)}
        <section class="card xp-card" id="xp-card"><h2>⭐ كيف يُحسب مستواك؟</h2>
          <p>المستوى يقيس <b>ما أنجزته من البرنامج</b>، وهو موحّد للجميع: ${ar(LEVELS)} مستويات، كل ١٠٪ من البرنامج مستوى، ومن يُنجز كل شيء يصل إلى ١٠٠٪ ويُتمّ البرنامج.</p>
          <table class="xp-table"><tbody>
            ${[
              ["📖", "دروس مكتملة", lvl.lessons, POINTS.lesson],
              ["📝", "مهام ناجحة (٧٠ فأكثر)", lvl.tasks, POINTS.task],
              ["🎯", "اختبارات بعدية ناجحة", lvl.tests, POINTS.postTest],
            ]
              .map(([i, label, x, each]) => `<tr><td>${i} ${label}</td><td class="nowrap">${ar(x.done)} من ${ar(x.total)} × ${ar(each)}</td><td class="nowrap"><b>${ar(x.done * each)}</b></td></tr>`)
              .join("")}
            <tr class="xp-total"><td>المجموع</td><td class="nowrap">من ${ar(lvl.max)}</td><td class="nowrap"><b>${ar(lvl.points)}</b></td></tr>
          </tbody></table>
          <ul>
            <li>نسبتك = نقاطك ÷ نقاط البرنامج كاملاً = <b>${ar(lvl.pct)}٪</b>، فأنت في المستوى ${ar(lvl.level)}.</li>
            <li>أسئلة التدريب والمراجعة لا تمنح نقاطاً، والخطأ فيها لا يُنقص شيئاً: هي لتتعلّم وتتقن، وأثرها يظهر في «إتقان المهارات».</li>
            <li>إذا أُضيف محتوى جديد إلى البرنامج تُحسب النسبة من المحتوى كله، فأكمل الجديد لتعود نسبتك كاملة.</li>
          </ul>
        </section>

    <div class="grid-2">
      <section class="card">
        <h2>الخطوة التالية المقترحة</h2>
        ${
          rec
            ? `<div class="rec">
                <span class="rec-icon" aria-hidden="true">${esc(rec.course.icon || "📘")}</span>
                <div>
                  <p class="muted">${esc(rec.course.title)}</p>
                  <h3>${esc(rec.lesson.title)}</h3>
                  <p>${REASON[rec.reason]}${rec.reason === "weak" ? ` (الإتقان الحالي ${ar(rec.mastery)}%)` : ""}</p>
                  <a class="btn primary" href="#/lesson/${esc(rec.course.id)}/${esc(rec.lesson.id)}">افتح الدرس</a>
                </div>
              </div>`
            : after
              ? `<div class="rec">
                  <span class="rec-icon" aria-hidden="true">${esc(after.course.icon || "📘")}</span>
                  <div>
                    <p class="muted">${esc(after.course.title)}</p>
                    <h3>${esc(after.title)}</h3>
                    <p>${after.why}</p>
                    ${after.href ? `<a class="btn primary" href="${after.href}">${after.cta}</a>` : ""}
                  </div>
                </div>`
            : courses.length
              ? `<p>أنجزت كل ما في المهارات المتاحة لك 🎉 ${statuses && [...statuses.values()].some((x) => x.status === "locked") ? "تُفتح المهارة التالية حين تكتمل شروطها." : "أحسنت!"}</p>`
              : `<p class="muted">لا توجد مهارات بعد. ${state.isAdmin ? 'أنشئ دورة من <a href="#/admin">صفحة الإدارة</a>.' : "سيضيفها المشرف قريباً."}</p>`
        }
      </section>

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
        <h2>تقدّمك في المهارات</h2>
        <ul class="course-progress">${visible
          .map((c) => {
            const cc = courseCompletion(c, p);
            const st = statuses.get(c.id);
            const s = st?.status;
            // مهارة اجتيز اختبارها وبقي فيها جديد (درس أو مهمة أو فيديو أُضيف لاحقاً) يقفل التالية: يُذكر ذلك بدل «مجتازة» وحدها
            const pend = s === "passed" && st.pending;
            const label = pend ? (st.pending.blocks ? "⚠️ بقي فيها جديد" : "✓ مجتازة · درس جديد") : s === "passed" ? "✓ مجتازة" : s === "locked" ? "🔒" : `${ar(cc.done)}/${ar(cc.total)}`;
  el.querySelector(".xp-link")?.addEventListener("click", () => el.querySelector("#xp-card")?.scrollIntoView({ behavior: "smooth", block: "start" }));
            const num = c.number ?? c.order;
            return `<li><a href="#/course/${esc(c.id)}" title="${esc(c.title)}"><span class="cp-icon" aria-hidden="true">${esc(c.icon || "📘")}</span><span class="cp-name">${num ? `<b class="cp-num">${ar(num)}.</b> ` : ""}${esc(c.title)}</span></a>${progressBar(s === "passed" && !pend ? 100 : cc.pct, c.title)}<span class="cp-count">${label}</span></li>`;
          })
          .join("")}</ul>
      </section>

      <section class="card">
        <h2>لوحة الصدارة</h2>
        <div id="leaderboard">${spinner()}</div>
      </section>
    </div>`;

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
  return startTimer(el); // عدّاد انتهاء التدريب في المجموعة (يُوقف عند مغادرة الصفحة)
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
