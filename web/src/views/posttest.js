import { XP } from "../engine.js";
// الاختبار البعدي: يُصحَّح في الخادم، ويفتح المهارة التالية عند الاجتياز.
import { FREE_PLAN, auth, callSubmitPostTest } from "../firebase.js";
import { POINTS, loadCourses, loadPublicSettings, loadSettings, loadSkillKeys, missingTasks, missingVideos, saveProgress, serverAwardedXp, skillPassScore, skillStatuses, state } from "../store.js";
import { ar, errorMessage, esc, go, spinner, toast } from "../ui.js";
import { blockedInViewAs } from "../viewas.js";
import { actsAsVisitor, visitorCard } from "../visitor.js";
import { gapsHtml, loadWaiting, skillGaps } from "../skill-gaps.js";

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const POSTTEST_XP = XP.postTest;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function render(el, { courseId }) {
  el.innerHTML = spinner();
  const [skills, settings] = await Promise.all([loadCourses(), loadSettings(true)]);
  const skill = skills.find((s) => s.id === courseId);
  const st = skill && skillStatuses(skills, state.progress, settings, state.isAdmin).get(courseId);
  if (!skill || !st || st.status === "locked" || st.status === "soon") return go(`/course/${courseId}`);
  if (actsAsVisitor()) {
    el.innerHTML = `<a class="back" href="#/course/${esc(courseId)}">→ ${esc(skill.title)}</a>${visitorCard("الاختبار البعدي والشهادة")}`;
    return;
  }
  const questions = shuffle(skill.postTest?.questions || []);
  const passScore = skillPassScore(skill, settings);
  // الإجابات تُحفظ على الجهاز حتى يُصحَّح الاختبار، فلا تضيع إن تعذّر التسليم أو أُغلقت الصفحة
  const draftKey = `smart-ai:pt:${state.user?.uid}:${courseId}`;
  const answers = {};
  if (!state.viewAs)
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || "{}");
      for (const q of questions) if (Number.isInteger(saved[q.id]) && saved[q.id] >= 0 && saved[q.id] < q.options.length) answers[q.id] = saved[q.id];
    } catch {
      /* لا تخزين */
    }

  el.innerHTML = `
    <a class="back" href="#/course/${esc(courseId)}">→ ${esc(skill.title)}</a>
    <section class="card posttest-intro">
      <p class="hero-kicker">الاختبار البعدي · المهارة ${ar(skill.number ?? skill.order)}</p>
      <h1>${esc(skill.title)}</h1>
      <p>${ar(questions.length)} أسئلة · نسبة الاجتياز <b>${ar(passScore)}%</b> · يمكنك إعادة الاختبار إن لم تجتزه.</p>
      ${progressHtml(0, questions.length)}
    </section>
    <form id="pt-form" class="pt-form">
      ${questions
        .map(
          (q, i) => `<fieldset class="card pt-q" data-q="${esc(q.id)}">
            <legend><span class="pt-n">${ar(i + 1)}</span>${esc(q.q)}</legend>
            <div class="options">${q.options
              .map(
                (o, oi) => `<label class="option pt-opt"><input type="radio" name="${esc(q.id)}" value="${oi}" ${answers[q.id] === oi ? "checked" : ""} /><span class="letter">${
                  LETTERS[oi]
                }</span><span>${esc(o)}</span></label>`,
              )
              .join("")}</div>
            <div class="pt-feedback" hidden></div>
          </fieldset>`,
        )
        .join("")}
      <div class="save-bar"><p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">سلّم الاختبار</button>
        <span class="muted small" id="pt-count"></span></div>
    </form>
    <div id="pt-result"></div>`;

  const form = el.querySelector("#pt-form");
  const count = el.querySelector("#pt-count");
  const updateCount = () => {
    const n = Object.keys(answers).length;
    count.textContent = `أجبت عن ${ar(n)} من ${ar(questions.length)}`;
    el.querySelector(".posttest-intro .bar").outerHTML = progressHtml(n, questions.length);
  };
  updateCount();
  form.addEventListener("change", (e) => {
    if (e.target.name) {
      answers[e.target.name] = Number(e.target.value);
      if (!state.viewAs)
        try {
          localStorage.setItem(draftKey, JSON.stringify(answers));
        } catch {
          /* لا تخزين */
        }
      updateCount();
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = form.querySelector(".form-error");
    if (blockedInViewAs(errorEl)) return;
    const missing = questions.length - Object.keys(answers).length;
    if (missing > 0 && !confirm(`لم تُجب عن ${ar(missing)} أسئلة، وستُحسب خطأ. هل تريد التسليم؟`)) return;
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    btn.textContent = "نصحّح…";
    try {
      let data;
      let inBrowser = false; // صُحّح في المتصفح: النقاط تُضاف من هنا، وإلا أضافها الخادم
      if (!FREE_PLAN) data = (await callSubmitPostTest({ courseId, answers })).data;
      else if (settings.secureTests) data = await gradeOnServer(courseId, answers);
      else {
        try {
          data = await gradeInBrowser(skill, passScore, answers);
          inBrowser = true;
        } catch (er) {
          // فعّل المشرف التصحيح في الخادم بعد فتح هذه الصفحة: نصحّح في الخادم مباشرة
          if (er?.code !== "permission-denied" || !(await loadSettings(true)).secureTests) throw er;
          settings.secureTests = true;
          data = await gradeOnServer(courseId, answers);
        }
      }
      // نحدّث النسخة المحلية بنتيجة الخادم
      const tests = { ...(state.progress.postTests || {}) };
      const prev = tests[courseId];
      tests[courseId] = { best: Math.max(prev?.best ?? 0, data.pct), passed: Boolean(prev?.passed) || data.passed, attempts: (prev?.attempts ?? 0) + 1, lastAt: Date.now(), ...(prev?.passed ? { passedAt: prev.passedAt ?? prev.lastAt } : data.passed ? { passedAt: Date.now() } : {}) };
      if (inBrowser) saveProgress({ ...state.progress, postTests: tests, xp: state.progress.xp + (data.firstPass ? POSTTEST_XP : 0) });
      else {
        if (data.firstPass) serverAwardedXp(POSTTEST_XP);
        state.progress = { ...state.progress, postTests: tests };
        window.dispatchEvent(new Event("progress-changed"));
      }
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* لا تخزين */
      }
      showResult(el, skill, skills, data);
    } catch (err) {
      errorEl.textContent = errorMessage(err);
      btn.disabled = false;
      btn.textContent = "سلّم الاختبار";
    }
  });
}

/** التصحيح في خادم Apps Script: الخادم يقرأ المفاتيح ويحفظ النتيجة، والمتصفح يعرضها فقط. */
async function gradeOnServer(courseId, answers) {
  const url = (await loadPublicSettings()).graderUrl;
  if (!url) throw new Error("خادم التصحيح غير مضبوط. أبلغ المدرّب.");
  const idToken = await auth.currentUser.getIdToken();
  let d;
  try {
    const r = await fetch(url, { method: "POST", body: JSON.stringify({ idToken, action: "posttest", courseId, answers }) });
    d = await r.json();
  } catch {
    throw new Error("تعذّر الاتصال بخادم التصحيح. تحقّق من الإنترنت وأعد المحاولة؛ إجاباتك ما زالت في الصفحة.");
  }
  if (!d?.ok) throw new Error(d?.error || "تعذّر تصحيح الاختبار. أعد المحاولة.");
  // ردّ بلا نتائج: الخادم المنشور لا يعرف تصحيح الاختبار (نسخة قديمة أو نشر غير مكتمل)
  if (!Array.isArray(d.results)) throw new Error("خادم التصحيح لم يُعِد نتيجة الاختبار. إجاباتك ما زالت في الصفحة؛ أعد المحاولة بعد قليل، وإن تكرر فأبلغ المدرّب.");
  return d;
}

/**
 * الخطة المجانية: التصحيح في المتصفح بالمنطق نفسه الذي يطبّقه الخادم،
 * ولا تُعرض الإجابات الصحيحة عند الرسوب.
 */
async function gradeInBrowser(skill, passScore, answers) {
  const keys = await loadSkillKeys(skill.id);
  const results = (skill.postTest?.questions || []).map((q) => {
    const key = keys[q.id];
    const chosen = answers[q.id] ?? null;
    return { id: q.id, chosen, correct: key != null && chosen === key.answer, answer: key?.answer ?? null, explanation: key?.explanation ?? "" };
  });
  const score = results.filter((r) => r.correct).length;
  const total = results.length;
  const pct = total ? Math.round((score / total) * 100) : 0;
  const passed = total > 0 && pct >= passScore;
  const firstPass = passed && !state.progress.postTests?.[skill.id]?.passed;
  return {
    score, total, pct, passScore, passed, firstPass,
    results: passed ? results : results.map(({ id, chosen, correct }) => ({ id, chosen, correct })),
  };
}

function progressHtml(n, total) {
  const v = total ? Math.round((n / total) * 100) : 0;
  return `<div class="bar" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" aria-label="الأسئلة المُجاب عنها"><span style="width:${v}%"></span></div>`;
}

function showResult(el, skill, skills, r) {
  const byId = new Map(r.results.map((x) => [x.id, x]));
  el.querySelectorAll(".pt-q").forEach((fs) => {
    const res = byId.get(fs.dataset.q);
    fs.classList.add(res?.correct ? "right" : "wrong");
    fs.querySelectorAll("input").forEach((i) => (i.disabled = true));
    if (r.passed && res) {
      fs.querySelectorAll(".pt-opt").forEach((lab, oi) => {
        if (oi === res.answer) lab.classList.add("correct");
        else if (oi === res.chosen) lab.classList.add("wrong");
      });
      if (res.explanation) {
        const fb = fs.querySelector(".pt-feedback");
        fb.hidden = false;
        fb.textContent = res.explanation;
      }
    }
  });
  el.querySelector(".save-bar").remove();
  const ordered = skills.filter((s) => !s.comingSoon).sort((a, b) => a.order - b.order);
  const next = ordered[ordered.indexOf(skill) + 1];
  const wrong = r.results.filter((x) => !x.correct).length;
  if (r.firstPass) toast(`مبارك! اجتزت المهارة +${ar(POINTS.postTest)} نقطة`, "success");
  const box = el.querySelector("#pt-result");
  const blockedNext =
    state.settings?.sequential !== false && Boolean(missingTasks(skill, state.progress, state.settings, true) || missingVideos(skill, state.progress, state.settings, true));
  box.innerHTML = `<section class="card summary">
    <h1>${r.passed ? "🎉 اجتزت المهارة" : "لم تصل إلى نسبة الاجتياز بعد"}</h1>
    <div class="score-ring" style="--p:${r.pct}"><span>${ar(r.pct)}%</span></div>
    <p>${ar(r.score)} إجابات صحيحة من ${ar(r.total)} · نسبة الاجتياز ${ar(r.passScore)}%</p>
    ${
      r.passed
        ? blockedNext
          ? `<p>اجتزت الاختبار. لتُفتح المهارة التالية ${[
              missingTasks(skill, state.progress, state.settings, true) && `أنجز مهام هذه المهارة الباقية (${ar(missingTasks(skill, state.progress, state.settings, true))}) من <a href="#/tasks">«مهامي»</a>`,
              missingVideos(skill, state.progress, state.settings, true) && `أكمل مشاهدة فيديوهاتها الباقية (${ar(missingVideos(skill, state.progress, state.settings, true))}) من <a href="#/course/${esc(skill.id)}">صفحة المهارة</a>`,
            ].filter(Boolean).join("، و")}. راجع الشرح تحت كل سؤال.</p>`
          : `<p>أصبحت المهارة التالية متاحة لك. راجع الشرح تحت كل سؤال.</p>`
        : `<p>أخطأت في ${ar(wrong)} أسئلة (مُعلّمة باللون الأحمر). راجع الدروس والإنفوجرافيك، ثم أعد المحاولة؛ تتغيّر ترتيب الأسئلة في كل محاولة.</p>`
    }
    <div class="actions center">
      ${r.passed && next && !blockedNext ? `<a class="btn primary" href="#/course/${esc(next.id)}">المهارة التالية: ${esc(next.title)} ←</a>` : ""}
      ${r.passed ? "" : `<a class="btn primary" href="#/course/${esc(skill.id)}">راجع المهارة</a><a class="btn" href="#/posttest/${esc(skill.id)}" id="retry">أعد الاختبار</a>`}
    </div>
    <div id="pt-gaps"></div>
  </section>`;
  // ما بقي في المهارة غير الاختبار (مهام ودروس وفيديوهات)
  loadWaiting().then((waiting) => {
    const g = el.querySelector("#pt-gaps");
    if (g) g.innerHTML = gapsHtml(skill, skillGaps(skill, state.progress, state.settings, waiting), state.settings, { test: false });
  });
  box.querySelector("#retry")?.addEventListener("click", (e) => {
    e.preventDefault();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  box.scrollIntoView({ behavior: "smooth" });
}
