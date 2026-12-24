// صفحة «نظام التدريب»: القواعد كما ضبطها المدرّب الآن
import { icon } from "../icons.js";
import { pointsHtml } from "../points.js";
import { loadCourses, loadPublicSettings, loadSettings, state } from "../store.js";
import { trainingRules, rulesListHtml } from "../training-rules.js";
import { spinner } from "../ui.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [settings, pub, courses] = await Promise.all([loadSettings(true), loadPublicSettings(), loadCourses()]);
  el.innerHTML = `
    <h1 class="page-title">${icon("clipboard-list")} نظام التدريب</h1>
    <p class="muted">هكذا تسير المنصة الآن كما ضبطها المدرّب: التصحيح وموعده، وعدد مرات التسليم، والنجاح والانتقال بين المهارات. وإن غيّر المدرّب شيئاً تصلك رسالة في «🔔 ما الجديد».</p>
    <section class="card">${rulesListHtml(trainingRules(settings, pub))}</section>
    <section class="card xp-card" id="points"><h2>${icon("star")} كيف تُحسب نقاطك ومستواك؟</h2>${pointsHtml(courses, state.progress, settings)}</section>`;
}
