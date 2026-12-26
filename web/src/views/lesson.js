import { electiveStatus } from "../electives.js";
import { isOptional, lessonKey } from "../engine.js";
import { icon } from "../icons.js";
import { FREE_PLAN } from "../firebase.js";
import { bindMediaTabs, bindShotViewer, renderMediaList } from "../media.js";
import { toolLinksHtml, toolsIn } from "../tool-links.js";
import { findLesson, lessonTasks, loadCourses, loadSettings, loadWaiting, resultView, skillStatuses, state, taskKey } from "../store.js";
import { ar, esc, go, spinner } from "../ui.js";
import { startLessonQuiz } from "./quiz.js";
import { lessonRequired } from "../required.js";
import { policyNoteHtml } from "../training-rules.js";
import { isVisitor } from "../visitor.js";

export async function render(el, { courseId, lessonId }) {
  el.innerHTML = spinner();
  const { course, lesson } = await findLesson(courseId, lessonId);
  if (!lesson) {
    el.innerHTML = `<div class="card">لم نجد هذا الدرس. <a href="#/courses">عودة للدورات</a></div>`;
    return;
  }
  const settings = await loadSettings();
  const st = skillStatuses(await loadCourses(), state.progress, settings, state.isAdmin).get(course.id);
  if (st?.status === "locked" || st?.status === "soon") return go(`/course/${course.id}`);
  const idx = course.lessons.indexOf(lesson);
  const next = course.lessons[idx + 1];
  const chosen = electiveStatus(await loadCourses(), state.progress, settings);
  const counted = chosen.keys.has(lessonKey(course.id, lesson.id));
  const elective = Boolean(chosen.need) && chosen.pool.some((x) => x.key === lessonKey(course.id, lesson.id)) && !isVisitor();
  const optional = isOptional(settings, course.id, lesson) && !counted;
  const tasks = lessonTasks(settings, course.id, lesson);
  const results = state.progress.tasks || {};
  // التسليمات التي تنتظر التصحيح (لم تصدر نتيجتها بعد): تظهر «سُلّمت» بدل «لم تُسلَّم بعد»
  const waiting = tasks.length ? await loadWaiting() : new Set();
  const note = elective
    ? `${
        counted
          ? "اخترته ضمن دروسك الاختيارية، فمهمته مطلوبة لشهادتك. ولا يؤخّر فتح المهارة التالية."
          : `هو من ${ar(chosen.pool.length)} دروس تختار منها ${ar(chosen.need)} لشهادتك. ${chosen.left ? `بقي أن تختار ${ar(chosen.left)}.` : "اكتمل اختيارك، ويمكنك دراسته للفائدة أو تبديله بغيره."}`
      } <a href="#/electives">دروسي الاختيارية ←</a>`
    : optional
      ? "لا يؤثر تركه في شهادتك ولا في فتح المهارة التالية. وقد يرد عنه سؤال في الاختبار البعدي، فيفيدك أن تطّلع عليه."
      : "";
  // نقاط الدرس بحسب إعدادات المدرّب: المحسوب من الاختيارية في النسبة عددٌ محدد، وما زاد نقاط إضافية
  const openElective = elective && !counted && chosen.doneCount < chosen.need;
  const pointsNote = !optional ? "" : state.progress?.certifiedBefore ? " شهادتك معتمدة، فلا يغيّر نقاطك." : openElective ? " إن أنجزت مهمته حُسبت لك نقاطه." : " يضيف إلى نقاطك إن أنجزته، ولا يغيّر نسبتك.";
  const required = (state.isAdmin && !state.viewAs) || isVisitor()
    ? note && `<p class="muted small opt-note">${note}</p>`
    : lessonRequired(course, lesson, state.progress, settings, waiting, { optional, points: !optional || openElective, note: note + pointsNote, hasVideo: (lesson.media || []).some((m) => m.type === "video" || /\.(mp4|webm)/.test(m.url || "")) });
  el.innerHTML = `
    <a class="back" href="#/course/${esc(course.id)}">→ المهارة: ${esc(course.title)}</a>
    <article class="card lesson">
      <p class="muted">المهارة ${ar(course.number ?? course.order)} · الدرس ${ar(idx + 1)} من ${ar(course.lessons.length)}${counted && !chosen.locked ? ' <span class="tag opt-tag">من دروسك الاختيارية</span>' : optional ? ' <span class="tag opt-tag">درس اختياري</span>' : ""}</p>
      <h1>${esc(lesson.title)}</h1>
      ${required}
      ${renderMediaList(lesson.media || [])}
      ${(lesson.media || []).some((m) => m.type === "gallery") ? "" : renderSteps(lesson.steps)}
      ${(lesson.content || []).map((para) => `<p>${esc(para)}</p>`).join("")}
      ${toolLinksHtml(toolsIn(lesson.title, lesson.content, (lesson.media || []).map((m) => m.caption), tasks.map((t) => [t.title, t.instructions, t.evidence])))}
    </article>
    <dialog class="shot-viewer" aria-label="عرض اللقطة مكبّرة">
      <button class="btn ghost small close" aria-label="إغلاق">✕</button>
      <img alt="" /><p class="cap"></p>
    </dialog>
    ${
      tasks.length
        ? tasks
            .map((t) => {
              const r = results[taskKey(course.id, lesson.id, t.id)];
              const kind = { written: "📝 تقرير مكتوب", prompt: "💬 أمر ونتيجته", image: "🖼️ تصميم صورة", video: "🎬 فيديو قصير", file: "📎 ملف" }[t.type] || "📝 مهمة";
              const v = resultView(settings);
              const num = v.total ? ` · ${ar(r?.best ?? 0)} / ١٠٠` : "";
              const status = r
                ? !v.pass
                  ? `<span class="tag">✓ صُحّحت${num}</span>`
                  : r.passed
                  ? `<span class="tag d1">✓ اجتزت${num}</span>`
                  : `<span class="tag d3">لم تجتز بعد${num}</span>`
                : waiting.has(taskKey(course.id, lesson.id, t.id))
                ? `<span class="tag d2">⏳ سُلّمت · بانتظار التصحيح</span>`
                : `<span class="tag">لم تُسلَّم بعد</span>`;
              return `<section class="card task-card ${r?.passed ? "done" : ""}" id="lesson-task">
                <div class="task-head"><span class="task-icon" aria-hidden="true">📌</span>
                  <div><p class="task-kicker">${optional ? "مهمة اختيارية" : "مهمة الدرس"} · ${kind}</p><h2>${esc(t.title)}</h2></div></div>
                <p>${esc(t.instructions).replace(/\n/g, "<br>")}</p>
                ${r ? "" : policyNoteHtml(settings)}
                ${t.deliver ? `<p class="task-deliver"><b>ما تسلّمه:</b><br>${esc(t.deliver).replace(/\n/g, "<br>")}</p>` : ""}
                ${["video", "file"].includes(t.type) ? `<p class="alert-important small-alert">⚠️ <b>تنبيه هام:</b> سلّم برفع الملف مباشرة${t.type === "video" ? "، أو بفيديو <b>«عام»</b> على YouTube" : "، أو بفيديو «عام» على YouTube"}. الفيديو الخاص أو غير المدرج لا يستطيع المصحّح الآلي مشاهدته.</p>` : ""}
                <div class="row wrap between task-foot">${status}
                  <a class="btn ${r?.passed ? "" : "primary"} task-go" href="#/task/${esc(course.id)}/${esc(lesson.id)}/${esc(t.id)}">${
                    r || waiting.has(taskKey(course.id, lesson.id, t.id)) ? "افتح المهمة" : "ابدأ المهمة ←"
                  }</a></div>
              </section>`;
            })
            .join("")
        : ""
    }
    <div class="actions">
      ${lesson.questions?.length ? `<button class="btn primary" id="quiz">🎯 ابدأ الاختبار التكيّفي</button>` : ""}
      ${FREE_PLAN ? "" : `<button class="btn" id="ask">🤖 اسأل المدرّب عن هذا الدرس</button>`}
      ${next ? `<a class="btn ghost" href="#/lesson/${esc(course.id)}/${esc(next.id)}">الدرس التالي ←</a>` : ""}
    </div>`;
  // تكبير لقطة الخطوة: نافذة بالحجم الكامل، وتُغلق بالضغط أو بزر Esc
  bindShotViewer(el);
  bindMediaTabs(el);
  el.querySelector("[data-rq=quiz]")?.addEventListener("click", () => startLessonQuiz(course, lesson));
  el.querySelector("#quiz")?.addEventListener("click", () => startLessonQuiz(course, lesson));
  el.querySelector("#ask")?.addEventListener("click", () => {
    state.tutorPrefill = null;
    go(`/tutor?course=${encodeURIComponent(course.id)}&lesson=${encodeURIComponent(lesson.id)}`);
  });
}

/** خطوات العمل بلقطات حقيقية من الأداة نفسها، مرقّمة، وتُكبَّر بالضغط. */
export function renderSteps(steps) {
  const list = (steps || []).filter((s) => /^\/(?!\/)|^https:\/\//.test(String(s.url || "")));
  if (!list.length) return "";
  return `<section class="steps-gallery" aria-label="خطوات العمل بالصور">
    <h2>${icon("image")} الخطوات بلقطات حقيقية من الأداة</h2>
    <p class="muted small">اضغط أي لقطة لتكبيرها.</p>
    <ol>${list
      .map(
        (s, i) => `<li>
          <button class="step-shot" data-src="${esc(s.url)}" data-caption="${esc(s.caption || "")}" aria-label="تكبير: ${esc(s.caption || "")}">
            <img src="${esc(s.url)}" alt="${esc(s.caption || "")}" loading="lazy" decoding="async"
              ${s.width && s.height ? `width="${Number(s.width)}" height="${Number(s.height)}"` : ""} />
          </button>
          <p><b class="step-num">${ar(i + 1)}</b> ${esc(s.caption || "")}</p>
        </li>`,
      )
      .join("")}</ol>
  </section>`;
}
