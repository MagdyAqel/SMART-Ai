import { tourVideoHtml } from "../tour-video.js";
import { newContentBanner, newRequired } from "../new-content.js";
import { rulesSummaryHtml } from "../training-rules.js";
import { loadPublicSettings } from "../store.js";
import { lastLesson } from "../last-place.js";
import { XP, activeStreak, xpBreakdown, courseCompletion, dueReviews, levelProgress, mastery, recommendNext, xpForAnswer } from "../engine.js";
import { loadCourses, loadLeaderboard, loadSettings, skillLabels, skillStatuses, state } from "../store.js";
import { ar, esc, progressBar, spinner } from "../ui.js";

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
  const lvl = levelProgress(p.xp);
  const due = dueReviews(p.review, Date.now()).length;
  const rec = recommendNext(courses, p, state.viewAs ? null : lastLesson(state.user.uid));
  const passedSkills = visible.filter((c) => p.postTests?.[c.id]?.passed).length;
  const streak = activeStreak(p);
  const skills = Object.entries(p.skills)
    .map(([id, s]) => ({ id, label: labels[id] || id, m: mastery(s), attempts: s.attempts }))
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 8);
  const firstName = (p.name || "").split(" ")[0];

  el.innerHTML = `
    <h1 class="page-title">أهلاً ${esc(firstName)} 👋</h1>
    ${state.isAdmin && !state.viewAs ? "" : newContentBanner(newRequired(allSkills, p, settings))}
    ${tourVideoHtml()}
    ${state.isAdmin && !state.viewAs ? "" : rulesSummaryHtml(settings, await loadPublicSettings())}
    <section class="stats" aria-label="إحصاءاتك">
      <div class="stat">
        <span class="stat-label">المستوى</span>
        <span class="stat-value">${ar(lvl.level)}</span>
        ${progressBar(lvl.pct, "التقدّم نحو المستوى التالي")}
        <span class="stat-note">${ar(p.xp)} / ${ar(lvl.next)} نقطة</span>
        <span class="stat-note">باقٍ <b>${ar(Math.max(0, lvl.next - (p.xp || 0)))}</b> نقطة للمستوى ${ar(lvl.level + 1)}</span>
        <button type="button" class="stat-note xp-link">من أين جاءت نقاطك؟ ↓</button>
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
        <section class="card xp-card" id="xp-card"><h2>⭐ نقاطك ومستواك</h2>
          <table class="xp-table"><tbody>${xpBreakdown(p)
            .map(
              (r) => `<tr><td>${r.icon} ${r.label}</td><td class="nowrap">${
                r.each ? `${ar(r.count)} × ${ar(r.each)}` : `${ar(r.count)} إجابة (${ar(r.correct)} صحيحة)`
              }</td><td class="nowrap"><b>${ar(r.xp)}</b></td></tr>`,
            )
            .join("")}<tr class="xp-total"><td>المجموع</td><td></td><td class="nowrap"><b>${ar(p.xp || 0)}</b></td></tr></tbody></table>
          <ul>
            <li>المهمة الناجحة <b>${ar(XP.task)}</b> نقطة مرة واحدة (أول نجاح فقط)، والاختبار البعدي الناجح <b>${ar(XP.postTest)}</b>، والدرس المكتمل <b>${ar(XP.lesson)}</b>.</li>
            <li>كل إجابة صحيحة في أسئلة الدروس والاختبارات التكيفية و«المراجعة»: <b>${ar(xpForAnswer(1, true))}–${ar(xpForAnswer(3, true))}</b> حسب صعوبة السؤال، والخاطئة نقطة واحدة. وتتكرر مع كل جولة.</li>
            <li>كل مستوى يحتاج نقاطاً أكثر مما قبله: المستوى ${ar(lvl.level)} يبدأ عند ${ar(lvl.start)} نقطة، والمستوى ${ar(lvl.level + 1)} عند ${ar(lvl.next)}.</li>
          </ul>
          <p class="muted small">المستوى يقيس مقدار نشاطك وتدرّبك، لا درجاتك. جودة أدائك تظهر في درجات المهام والاختبارات وفي «أدائي» والشهادة.</p>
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
            : courses.length
              ? `<p>أتممت دروس المهارات المتاحة 🎉 اجتز <a href="#/courses">الاختبار البعدي</a> لتنتقل إلى المهارة التالية.</p>`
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
            const s = statuses.get(c.id)?.status;
            const label = s === "passed" ? "✓ مجتازة" : s === "locked" ? "🔒" : `${ar(cc.done)}/${ar(cc.total)}`;
  el.querySelector(".xp-link")?.addEventListener("click", () => el.querySelector("#xp-card")?.scrollIntoView({ behavior: "smooth", block: "start" }));
            const num = c.number ?? c.order;
            return `<li><a href="#/course/${esc(c.id)}" title="${esc(c.title)}"><span class="cp-icon" aria-hidden="true">${esc(c.icon || "📘")}</span><span class="cp-name">${num ? `<b class="cp-num">${ar(num)}.</b> ` : ""}${esc(c.title)}</span></a>${progressBar(s === "passed" ? 100 : cc.pct, c.title)}<span class="cp-count">${label}</span></li>`;
          })
          .join("")}</ul>
      </section>

      <section class="card">
        <h2>لوحة الصدارة</h2>
        <div id="leaderboard">${spinner()}</div>
      </section>
    </div>`;

  loadLeaderboard()
    .then((rows) => {
      const box = el.querySelector("#leaderboard");
      if (!box) return;
      box.innerHTML = rows.length
        ? `<ol class="leaders">${rows
            .map(
              (r, i) => `<li class="${r.uid === (state.viewAs?.uid || state.user.uid) ? "me" : ""}"><span class="rank">${ar(i + 1)}</span><span>${esc(
                r.name,
              )}</span><span class="muted">مستوى ${ar(r.level)}</span><b>${ar(r.xp)}</b></li>`,
            )
            .join("")}</ol>`
        : `<p class="muted">كن أول من يتصدّر!</p>`;
    })
    .catch(() => {
      const box = el.querySelector("#leaderboard");
      if (box) box.innerHTML = `<p class="muted">تعذّر تحميل لوحة الصدارة.</p>`;
    });
}
