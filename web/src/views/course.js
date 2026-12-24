// صفحة المهارة: التعريف والأهداف ← الفيديو ← الإنفوجرافيك ← أمثلة واقعية ← الدروس والتطبيق ← الاختبار البعدي.
// ترتيب العرض (مسار رأسي، بطاقات، تبويبات) يحدده قالب العرض الذي اختاره المتدرب.
import { icon } from "../icons.js";
import { toolLinksHtml, toolsIn } from "../tool-links.js";
import { electiveStatus } from "../electives.js";
import { isOptional, lessonKey, requiredLessons } from "../engine.js";
import { lessonTasks, lockReason, missingTasks, missingVideos, requireTasksMode, loadCourses, loadSettings, markStep, resultView, skillPassScore, skillStatuses, state, taskKey } from "../store.js";
import { mountPlaylist, playlistHtml, skillVideos } from "../playlist.js";
import { bindOfflineBox } from "../offline.js";
import { skillRequired } from "../required.js";
import { isVisitor } from "../visitor.js";
import { gapsHtml, loadWaiting, skillGaps } from "../skill-gaps.js";
import { allSkillVideos, videoRule, videoWatch, videoWeight, videosBeforeNextSkill, videosBeforeTask } from "../video-watch.js";
import { ar, esc, progressBar, spinner } from "../ui.js";
import { bindShotViewer, renderGallery } from "../media.js";

const STEPS = [
  { id: "intro", icon: "target", label: "التعريف والأهداف" },
  { id: "video", icon: "clapperboard", label: "الفيديوهات" },
  { id: "infographic", icon: "map", label: "الإنفوجرافيك" },
  { id: "examples", icon: "image", label: "أمثلة واقعية" },
  { id: "lessons", icon: "library", label: "الدروس والتطبيق" },
  { id: "posttest", icon: "flag", label: "الاختبار البعدي" },
];

export async function render(el, { courseId }) {
  el.innerHTML = spinner();
  const [skills, settings] = await Promise.all([loadCourses(), loadSettings()]);
  const skill = skills.find((c) => c.id === courseId);
  if (!skill) {
    el.innerHTML = `<div class="card">لم نجد هذه المهارة. <a href="#/courses">عودة للمهارات</a></div>`;
    return;
  }
  const st = skillStatuses(skills, state.progress, settings, state.isAdmin).get(skill.id);
  if (st.status === "locked" || st.status === "soon") {
    el.innerHTML = `<a class="back" href="#/courses">→ المهارات</a>
      <section class="card lock-card"><span class="lock-icon" aria-hidden="true">${st.status === "soon" ? "⏳" : "🔒"}</span>
        <h1>${esc(skill.title)}</h1>
        <p>${
          st.status === "soon"
            ? "يُضاف محتوى هذه المهارة قريباً."
            : esc(lockReason(st, settings))
        }</p>
        ${st.requires ? `<a class="btn primary" href="#/course/${esc(st.requires.id)}">اذهب إلى المهارة المطلوبة</a>` : ""}
      </section>`;
    return;
  }

  const p = state.progress;
  const seen = p.steps?.[skill.id] || {};
  const lessons = skill.lessons || [];
  const required = requiredLessons(skill, settings);
  const el5 = electiveStatus(skills, p, settings); // دروس يختار منها المتعلم
  const lessonsDone = required.filter((l) => p.completed[lessonKey(skill.id, l.id)]).length;
  const passScore = skillPassScore(skill, settings);
  const test = p.postTests?.[skill.id];
  const done = {
    intro: Boolean(seen.intro),
    video: Boolean(seen.video),
    infographic: Boolean(seen.infographic),
    examples: Boolean(seen.examples),
    lessons: required.length > 0 && lessonsDone === required.length,
    posttest: Boolean(test?.passed),
  };
  const doneCount = Object.values(done).filter(Boolean).length;
  const ordered = [...skills].filter((s) => !s.comingSoon).sort((a, b) => a.order - b.order);
  const next = ordered[ordered.indexOf(skill) + 1];
  const intro = skill.intro || {};
  const videos = skillVideos(skill);

  const sections = {
    intro: `
      <div class="definition"><span class="def-label">تعريف المهارة</span><p>${esc(intro.definition || skill.description)}</p></div>
      ${toolLinksHtml(toolsIn(skill.title, skill.description, intro.definition, lessons.map((l) => [l.title, l.content])), "🔗 روابط الأدوات المستخدمة في هذه المهارة")}
      ${intro.why ? `<h3>لماذا تهمّك؟</h3><p>${esc(intro.why)}</p>` : ""}
      ${
        intro.objectives?.length
          ? `<h3>بعد إتمام المهارة ستكون قادراً على أن:</h3><ol class="objectives">${intro.objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ol>`
          : ""
      }
      <p class="muted small">⏱️ المدة التقديرية: ${ar(intro.minutes || 30)} دقيقة · ${ar(lessons.length)} دروس · اختبار بعدي من ${ar(
        skill.postTest?.questions?.length || 0,
      )} أسئلة</p>`,
    video: playlistHtml(videos) + `<div id="offline-slot"></div>` + (skill.tutorialGallery ? renderGallery(skill.tutorialGallery) : "") + `<div id="watch-box">${watchBoxHtml(skill, p, settings)}</div>`,
    infographic: skill.infographic?.url
      ? `<figure class="infographic">
          <a href="${esc(skill.infographic.url)}" target="_blank" rel="noopener"><img src="${esc(skill.infographic.url)}" alt="${esc(
            skill.infographic.alt || "",
          )}" loading="lazy" /></a>
          <figcaption><a class="btn small" href="${esc(skill.infographic.url)}" download>⬇ تنزيل الإنفوجرافيك</a>
          <span class="muted small">اضغط الصورة لعرضها بالحجم الكامل</span></figcaption>
        </figure>`
      : `<p class="muted">سيُضاف الإنفوجرافيك قريباً.</p>`,
    examples: (skill.examples || []).length
      ? `<div class="examples">${skill.examples
          .map(
            (x) => `<figure class="example"><img src="${esc(x.url)}" alt="${esc(x.caption)}" loading="lazy" />
              <figcaption><b>${esc(x.caption)}</b>${x.note ? `<p>${esc(x.note)}</p>` : ""}</figcaption></figure>`,
          )
          .join("")}</div>`
      : `<p class="muted">ستُضاف الأمثلة قريباً.</p>`,
    lessons: `
      <ol class="lesson-steps">${lessons
        .map((l, i) => {
          const d = p.completed[lessonKey(skill.id, l.id)];
          const counted = el5.keys.has(lessonKey(skill.id, l.id));
          const opt = isOptional(settings, skill.id, l) && !counted;
          const tasks = lessonTasks(settings, skill.id, l)
            .map((t) => {
              const r = p.tasks?.[taskKey(skill.id, l.id, t.id)];
              return `<a class="task-chip ${r?.passed ? "ok" : ""}" href="#/task/${esc(skill.id)}/${esc(l.id)}/${esc(t.id)}">📌 ${opt ? "مهمة اختيارية" : "مهمة"}: ${esc(t.title)}${
                r ? ` · ${resultView(state.settings).pass && r.passed ? "✓ " : ""}${resultView(state.settings).total ? `${ar(r.best)} / ١٠٠` : "صُحّحت"}` : ""
              }</a>`;
            })
            .join("");
          return `<li class="${d ? "done" : ""}">
            <span class="num" aria-hidden="true">${d ? "✓" : ar(i + 1)}</span>
            <div class="grow"><a class="lesson-link" href="#/lesson/${esc(skill.id)}/${esc(l.id)}">${esc(l.title)}</a>${counted ? el5.locked ? "" : ' <a class="tag opt-tag" href="#/electives">من اختيارك ✓</a>' : opt ? (l.elective && el5.need ? ' <a class="tag opt-tag" href="#/electives">اختياري · يمكنك اختياره</a>' : ' <span class="tag opt-tag">اختياري</span>') : ""}
              <p class="muted small">${ar(l.minutes || 10)} دقيقة${d ? ` · أفضل نتيجة ${ar(d.best)}%` : ""}</p>
              ${tasks ? `<div class="task-chips">${tasks}</div>` : ""}</div>
            <a class="btn small ${d ? "" : "primary"}" href="#/lesson/${esc(skill.id)}/${esc(l.id)}">${d ? "مراجعة" : "ابدأ"}</a>
          </li>`;
        })
        .join("")}</ol>`,
    posttest: `
      <div id="skill-gaps"></div>
      <div class="posttest-card ${test?.passed ? "passed" : ""}">
        <div>
          <p>${ar(skill.postTest?.questions?.length || 0)} أسئلة تقيس أهداف المهارة. نسبة الاجتياز: <b>${ar(passScore)}%</b></p>
          ${
            test
              ? `<p class="muted">محاولاتك: ${ar(test.attempts)} · أفضل نتيجة: <b>${ar(test.best)}%</b></p>`
              : `<p class="muted">ننصحك بإنهاء الدروس والمهام التطبيقية قبل الاختبار.</p>`
          }
        </div>
        ${
          test?.passed
            ? (missingTasks(skill, p, settings, true) || missingVideos(skill, p, settings, true)) && settings.sequential !== false
              ? `<div class="alert-important small-alert">✅ اجتزت الاختبار البعدي. ${[
                  missingTasks(skill, p, settings, true) &&
                    `بقي ${ar(missingTasks(skill, p, settings, true))} من مهام هذه المهارة ${requireTasksMode(settings) === "passed" ? "لم تجتزها" : "لم تسلّمها"} بعد. <a href="#/tasks">📌 افتح «مهامي»</a>`,
                  missingVideos(skill, p, settings, true) && `بقي ${ar(missingVideos(skill, p, settings, true))} من فيديوهات المهارة لم تكمل مشاهدتها (انظر قائمة الفيديوهات أعلاه).`,
                ].filter(Boolean).join(" ")} أنجز ذلك لتُفتح المهارة التالية.</div>`
              : `<div class="passed-box">✅ اجتزت هذه المهارة${next ? `<a class="btn primary" href="#/course/${esc(next.id)}">المهارة التالية ←</a>` : ""}</div>`
            : skill.postTest?.questions?.length
              ? `<a class="btn primary" href="#/posttest/${esc(skill.id)}">${test ? "أعد الاختبار" : "ابدأ الاختبار البعدي"}</a>`
              : `<p class="muted">سيُضاف الاختبار قريباً.</p>`
        }
      </div>`,
  };

  el.innerHTML = `
    <a class="back" href="#/courses">→ المهارات</a>
    <header class="skill-hero ${skill.cover ? "has-cover" : ""}" ${skill.cover ? `style="--cover:url('${esc(skill.cover)}')"` : ""}>
      <span class="hero-icon" aria-hidden="true">${esc(skill.icon || "📘")}</span>
      <div class="grow">
        <p class="hero-kicker">المهارة ${ar(skill.number ?? skill.order)}</p>
        <h1>${esc(skill.title)}</h1>
        <p class="muted">${esc(skill.description || "")}</p>
        <div class="row">${progressBar((doneCount / STEPS.length) * 100, "تقدّمك في المهارة")}<span class="small">${ar(doneCount)} من ${ar(
          STEPS.length,
        )} مراحل</span></div>
      </div>
    </header>
    <div id="skill-required"></div>
    <nav class="step-tabs" role="tablist" aria-label="مراحل المهارة">${STEPS.map(
      (s, i) => `<button role="tab" id="tab-${s.id}" aria-controls="step-${s.id}" aria-selected="${i === 0}" data-step="${s.id}" class="${
        done[s.id] ? "done" : ""
      }"><span aria-hidden="true">${done[s.id] ? "✓" : icon(s.icon)}</span> ${s.label}</button>`,
    ).join("")}</nav>
    <div class="skill-steps">${STEPS.map(
      (s, i) => `<section class="skill-step ${done[s.id] ? "done" : ""} step-${s.id}" id="step-${s.id}" role="tabpanel" aria-labelledby="tab-${s.id}" data-step="${s.id}" ${
        i === 0 ? "" : 'data-inactive=""'
      }>
        <h2><span class="step-num" aria-hidden="true">${done[s.id] ? "✓" : ar(i + 1)}</span><span aria-hidden="true">${icon(s.icon)}</span> ${s.label}</h2>
        <div class="step-body">${sections[s.id]}</div>
      </section>`,
    ).join("")}</div>`;

  // التبويبات (في القوالب التي تعرض المهارة كتبويبات)
  const show = (id) => {
    el.querySelectorAll(".step-tabs [role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.step === id)));
    el.querySelectorAll(".skill-step").forEach((s) => (s.dataset.step === id ? s.removeAttribute("data-inactive") : s.setAttribute("data-inactive", "")));
    if (id === "infographic" || id === "examples" || id === "intro") markStep(skill.id, id);
  };
  el.querySelector(".step-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]");
    if (b) show(b.dataset.step);
  });

  // تسجيل المراحل التي اطّلع عليها المتدرب
  markStep(skill.id, "intro");
  mountPlaylist(el.querySelector(".step-video"), videos, { onWatched: () => markStep(skill.id, "video") });
  bindOfflineBox(el, skill); // «احفظ المهارة للمشاهدة دون إنترنت»
  bindShotViewer(el);
  // انتهى فيديو: يتحدّث مربع المشاهدة فوراً
  const repaintWatch = () => {
    const box = el.querySelector("#watch-box");
    if (!box?.isConnected) return window.removeEventListener("videos-watched", repaintWatch);
    box.innerHTML = watchBoxHtml(skill, state.progress, settings);
  };
  window.addEventListener("videos-watched", repaintWatch);
  // نهاية المهارة: تذكير واضح بما لم يُنجز بعد
  loadWaiting().then((waiting) => {
    const box = el.querySelector("#skill-gaps");
    if (!box || (state.isAdmin && !state.viewAs) || isVisitor()) return;
    const g = skillGaps(skill, state.progress, settings, waiting);
    box.innerHTML = gapsHtml(skill, g, settings, { test: false });
    el.querySelector("#skill-required").innerHTML = skillRequired(skill, g, state.progress, settings, required.length + el5.counted.filter((x) => x.c.id === skill.id).length);
  });
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting && document.documentElement.dataset.layout !== "tabs") markStep(skill.id, en.target.dataset.step);
      }),
    { threshold: 0.4 },
  );
  el.querySelectorAll(".step-infographic, .step-examples").forEach((s) => io.observe(s));
  return () => io.disconnect();
}

/** مربع «مشاهدة فيديوهات المهارة»: يظهر حين يشترط المدرّب المشاهدة أو يجعلها معياراً في الدرجة. */
function watchBoxHtml(skill, p, settings) {
  const weight = videoWeight(settings);
  if (videoRule(settings) === "off" && !weight) return "";
  const w = videoWatch(allSkillVideos(skill, settings), p);
  if (!w.total) return "";
  const why = [
    videosBeforeTask(settings) && "تُفتح مهمة كل درس بعد مشاهدة فيديوهات المهارة وفيديوهات الدرس كاملة",
    videosBeforeNextSkill(settings) && "تُفتح المهارة التالية بعد مشاهدة كل فيديوهات هذه المهارة",
    weight && `المشاهدة تُحتسب ${ar(weight)}٪ من درجة كل مهمة`,
  ].filter(Boolean);
  const done = w.done === w.total;
  return `<div class="watch-box ${done ? "ok" : ""}">
    <p><b>${done ? "✅ أكملت مشاهدة كل فيديوهات المهارة" : `🎬 شاهدت ${ar(w.done)} من ${ar(w.total)} فيديوهات كاملةً`}</b></p>
    <p class="muted small">${esc(why.join(" · "))}. يُحسب الفيديو مكتملاً حين تشاهد ٩٠٪ منه على الأقل دون تقديم.</p>
    ${
      done
        ? ""
        : `<ul class="watch-list">${w.missing
            .map((v) => `<li>${v.where === "skill" ? esc(v.title) : `<a href="#/lesson/${esc(skill.id)}/${esc(v.where)}">${esc(v.title)}</a>`} <span class="muted small">· شوهد ${ar(v.pct)}٪</span></li>`)
            .join("")}</ul>`
    }
  </div>`;
}
