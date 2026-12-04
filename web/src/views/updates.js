// صفحة «ما الجديد»: كل تحديثات المنصة، مع تمييز ما لم يقرأه المتعلم.
import { loadUpdates, markUpdatesSeen, unreadUpdates, updateItemHtml } from "../updates.js";
import { spinner } from "../ui.js";

export async function render(el) {
  el.innerHTML = spinner();
  const list = await loadUpdates(true);
  const unread = new Set(unreadUpdates(list).map((u) => u.id));
  el.innerHTML = `
    <h1 class="page-title">🔔 ما الجديد</h1>
    <p class="muted">كل ما أضفناه وحسّنّاه في المنصة، الأحدث أولاً.</p>
    <section class="card">
      ${list.length ? `<ul class="upd-list">${list.map((u) => updateItemHtml(u, unread.has(u.id))).join("")}</ul>` : `<p class="muted">لا تحديثات بعد.</p>`}
    </section>`;
  markUpdatesSeen();
  window.dispatchEvent(new Event("progress-changed"));
}
