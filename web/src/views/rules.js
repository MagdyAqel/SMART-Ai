// صفحة «نظام التدريب»: القواعد كما ضبطها المدرّب الآن
import { icon } from "../icons.js";
import { loadPublicSettings, loadSettings } from "../store.js";
import { trainingRules, rulesListHtml } from "../training-rules.js";
import { spinner } from "../ui.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [settings, pub] = await Promise.all([loadSettings(true), loadPublicSettings()]);
  el.innerHTML = `
    <h1 class="page-title">${icon("clipboard-list")} نظام التدريب</h1>
    <p class="muted">هكذا تسير المنصة الآن كما ضبطها المدرّب: التصحيح وموعده، وعدد مرات التسليم، والنجاح والانتقال بين المهارات. وإن غيّر المدرّب شيئاً تصلك رسالة في «🔔 ما الجديد».</p>
    <section class="card">${rulesListHtml(trainingRules(settings, pub))}</section>`;
}
