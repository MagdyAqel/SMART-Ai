// صفحة «ما الجديد»: التحديثات مختصرة (سطر لكل تحديث يُفتح عند الضغط)، مجمّعة حسب التاريخ،
// ويظهر أحدثها فقط والباقي تحت زر «عرض الكل» (طلب صاحب المشروع، ديسمبر 2026).
import { icon } from "../icons.js";
import { groupUpdates, loadUpdates, markUpdatesSeen, unreadUpdates, updateItemHtml } from "../updates.js";
import { spinner } from "../ui.js";

const FIRST = 5; // ما يظهر قبل «عرض الكل» (ويظهر كل غير المقروء وإن زاد)

export async function render(el) {
  el.innerHTML = spinner();
  const list = await loadUpdates(true);
  const unread = new Set(unreadUpdates(list).map((u) => u.id));
  const shown = Math.max(FIRST, unread.size);
  const section = (items) =>
    groupUpdates(items)
      .map(([label, us]) => `<h2 class="upd-group">${label}</h2><ul class="upd-list">${us.map((u) => updateItemHtml(u, unread.has(u.id))).join("")}</ul>`)
      .join("");
  el.innerHTML = `
    <h1 class="page-title">${icon("bell")} ما الجديد</h1>
    <p class="muted">الأحدث أولاً. اضغط أي تحديث لتقرأ تفاصيله.</p>
    <section class="card">
      ${list.length ? section(list.slice(0, shown)) : `<p class="muted">لا تحديثات بعد.</p>`}
      ${list.length > shown ? `<div id="upd-more" hidden>${section(list.slice(shown))}</div>
        <button class="btn" type="button" id="upd-all">عرض الكل (${(list.length - shown).toLocaleString("ar-EG")} تحديثاً أقدم)</button>` : ""}
    </section>`;
  el.querySelector("#upd-all")?.addEventListener("click", (e) => {
    el.querySelector("#upd-more").hidden = false;
    e.currentTarget.remove();
  });
  markUpdatesSeen();
  window.dispatchEvent(new Event("progress-changed"));
}
