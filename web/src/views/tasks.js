// «مهامي»: كل مهام الدروس في مكان واحد، مع حالة كل منها: مطلوبة، أو بانتظار التصحيح، أو منجزة، أو مقفلة.
import { electiveStatus } from "../electives.js";
import { electivesLine } from "./electives.js";
import { isOptional, lessonKey } from "../engine.js";
import { icon } from "../icons.js";
import { lessonTasks, lockReason, loadCourses, loadSettings, loadSubmissions, resultView, skillStatuses, state, taskKey, waitingKeys } from "../store.js";
import { ar, esc, spinner } from "../ui.js";
import { celebrate, celebrateOnce } from "../celebrate.js";
import { newContentBanner, newRequired } from "../new-content.js";
import { policyNoteHtml, rulesSummaryHtml } from "../training-rules.js";
import { loadPublicSettings } from "../store.js";
import { countWord, gapsSummary, skillGaps } from "../skill-gaps.js";
import { isVisitor, visitorCard } from "../visitor.js";

const KIND = { written: "📝 تقرير مكتوب", prompt: "💬 أمر ونتيجته", image: "🖼️ تصميم صورة", video: "🎬 فيديو", file: "📎 ملف" };
const FILTERS = [
  { id: "all", label: "الكل" },
  { id: "todo", label: "المطلوبة" },
  { id: "wait", label: "بانتظار التصحيح" },
  { id: "done", label: "المنجزة" },
  { id: "locked", label: "المقفلة" },
  { id: "opt", label: "الاختيارية" },
];

export async function render(el) {
  el.innerHTML = spinner();
  const [skills, settings, subs] = await Promise.all([loadCourses(), loadSettings(), loadSubmissions(300).catch(() => [])]);
  const v = resultView(settings);
  const statuses = skillStatuses(skills, state.progress, settings, state.isAdmin);
  const results = state.progress?.tasks || {};
  const waiting = waitingKeys(subs);
  const groups = [];
  const chosen = electiveStatus(skills, state.progress, settings);
  const count = { todo: 0, wait: 0, done: 0, locked: 0 };
  for (const skill of [...skills].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const st = statuses.get(skill.id);
    if (st?.status === "soon") continue;
    const locked = st?.status === "locked";
    const rows = [];
    for (const l of skill.lessons || []) {
      // درس اختياري اختاره المتعلم يُعامل كالمطلوب
      const optional = isOptional(settings, skill.id, l) && !chosen.keys.has(lessonKey(skill.id, l.id));
      for (const t of lessonTasks(settings, skill.id, l)) {
        const key = taskKey(skill.id, l.id, t.id);
        const r = results[key];
        // المهمة المجتازة منجزة دائماً، ولو بقي لها تسليم أحدث ينتظر التصحيح (إعادة لتحسين الدرجة)
        const passedIt = r && (r.passed || !v.pass);
        const state_ = locked ? "locked" : passedIt ? "done" : waiting.has(key) ? "wait" : optional ? "opt" : "todo";
        // مهام الدروس الاختيارية تُعرض ولا تُحسب في المطلوب ولا في المجموع
        if (!optional) count[state_]++;
        const num = v.total && r ? ` · ${ar(r.best)} / ١٠٠` : "";
        const pill = {
          locked: `<span class="tag">🔒 مقفلة</span>`,
          wait: `<span class="tag">⏳ بانتظار التصحيح</span>`,
          done: v.pass ? `<span class="tag d1">✓ ناجحة${num}</span>` : `<span class="tag d1">✓ صُحّحت${num}</span>`,
          todo: r ? `<span class="tag d3">أعد المحاولة${num}</span>` : `<span class="tag d2">مطلوبة</span>`,
          opt: r ? `<span class="tag">اختيارية · أعد المحاولة${num}</span>` : `<span class="tag opt-tag">اختيارية</span>`,
        }[state_];
        const href = `#/task/${esc(skill.id)}/${esc(l.id)}/${esc(t.id)}`;
        rows.push(`<li class="task-row" data-state="${state_}">
          <div class="grow">
            <b>${locked ? esc(t.title) : `<a href="${href}">${esc(t.title)}</a>`}</b>
            <p class="muted small">المهارة ${ar(skill.number ?? skill.order)} · الدرس ${ar(skill.lessons.indexOf(l) + 1)}: ${esc(l.title)} · ${KIND[t.type] || "📝 مهمة"}</p>
          </div>
          ${pill}
          ${locked ? "" : `<a class="btn small ${state_ === "todo" ? "primary" : ""}" href="${href}">${state_ === "todo" && !r ? "ابدأ" : "افتح"}</a>`}
        </li>`);
      }
    }
    if (!rows.length) continue;
    // تذكير في آخر المجموعة بما بقي في هذه المهارة
    const g = locked ? null : skillGaps(skill, state.progress, settings, waiting);
    const left = g && gapsSummary(g);
    groups.push(`<section class="card task-group ${left?.length ? "has-gaps" : ""}">
      <h2>${esc(skill.title)}</h2>
      ${locked ? `<p class="muted small">${esc(lockReason(st, settings))}</p>` : ""}
      <ul class="task-list">${rows.join("")}</ul>
      ${
        left?.length
          ? `<p class="gaps-line">⚠️ بقي عليك في هذه المهارة: <b>${left.join("، ")}</b> <a href="#/course/${esc(skill.id)}">افتح المهارة ←</a></p>`
          : g && !g.tasks.length
          ? `<p class="gaps-line ok">✅ أنجزت كل ما في هذه المهارة</p>`
          : ""
      }</section>`);
  }
  const total = count.todo + count.wait + count.done + count.locked;
  el.innerHTML = `
    <h1 class="page-title">${icon("pin")} مهامي</h1>
    ${isVisitor() && (!state.isAdmin || state.viewAs) ? visitorCard("تسليم المهام") : ""}
    ${(state.isAdmin && !state.viewAs) || isVisitor() ? "" : newContentBanner(newRequired(skills, state.progress, settings))}
    <p class="lead">${count.todo ? `<b>المطلوب منك الآن: ${countWord(count.todo, "مهمة واحدة", "مهمتان", count.todo > 10 ? "مهمة" : "مهام")}.</b> ` : ""}لكل درس مهمة واحدة، وتُتاح مهام المهارة حين تُفتح لك.</p>
    <div class="task-summary">
      <div class="card"><b>${ar(count.todo)}</b><span>مطلوبة الآن</span></div>
      <div class="card"><b>${ar(count.wait)}</b><span>بانتظار التصحيح</span></div>
      <div class="card"><b>${ar(count.done)}</b><span>منجزة من ${ar(total + chosen.fill.reduce((n, x) => n + lessonTasks(settings, x.c.id, x.l).length, 0))}</span></div>
      <div class="card"><b>${ar(count.locked)}</b><span>مقفلة</span></div>
    </div>
    ${isVisitor() ? "" : electivesLine(chosen)}
    ${rulesSummaryHtml(settings, await loadPublicSettings())}
    ${isVisitor() ? "" : policyNoteHtml(settings)}
    <div class="row wrap task-filters" role="group" aria-label="تصفية المهام">${FILTERS.map(
      (f) => `<button type="button" class="btn small ${f.id === "all" ? "primary" : ""}" data-f="${f.id}" aria-pressed="${f.id === "all"}">${f.label}</button>`,
    ).join("")}</div>
    ${groups.join("") || `<div class="card">لا توجد مهام بعد.</div>`}
    <p class="muted small empty-filter" hidden>لا توجد مهام بهذه الحالة.</p>`;
  // أنجز كل المهام: احتفالية (مرة واحدة على الجهاز)، وزر لإعادتها
  const allDone = total > 0 && count.done === total && !chosen.left;
  if (allDone) {
    const first = (state.progress?.name || "").split(" ")[0];
    const opts = { title: `مبروك${first ? ` يا ${first}` : ""}! 🎉`, text: `أنجزت ${ar(total)} مهمة من ${ar(total)}. إنجاز رائع يستحق الاحتفال!` };
    el.querySelector(".task-summary").insertAdjacentHTML("afterend", `<div class="card all-done"><b>🏆 أنجزت كل المهام!</b> <button type="button" class="btn small" id="party">🎉 احتفل مجدداً</button> <a class="btn small primary" href="#/certificate">🎓 شهادتي</a></div>`);
    el.querySelector("#party").addEventListener("click", () => celebrate(opts));
    if (!state.viewAs) celebrateOnce(state.user.uid, "all-tasks", opts);
  }
  el.querySelector(".task-filters").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    const f = b.dataset.f;
    el.querySelectorAll("[data-f]").forEach((x) => {
      x.classList.toggle("primary", x === b);
      x.setAttribute("aria-pressed", String(x === b));
    });
    el.querySelectorAll(".task-row").forEach((r) => (r.hidden = f !== "all" && r.dataset.state !== f));
    el.querySelectorAll(".task-group").forEach((g) => (g.hidden = !g.querySelector(".task-row:not([hidden])")));
    el.querySelector(".empty-filter").hidden = Boolean(el.querySelector(".task-row:not([hidden])"));
  });
  // على الهاتف القائمة طويلة (٦٠ مهمة): نبدأ بالمطلوبة الآن، و«الكل» بضغطة
  if (count.todo && matchMedia("(max-width: 760px)").matches) el.querySelector('[data-f="todo"]').click();
}
