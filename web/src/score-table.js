// جدول درجات المعايير وأسبابها: يراه المدرّب في صفحة التصحيح، والمتعلم في صفحة مهمته.
import { ar, esc } from "./ui.js";

/** view: { criteria, reasons, total } لإخفاء ما لا يريد المشرف إظهاره للمتعلم (الافتراضي: الكل). */
export function scoresTable(rubric, s, view = { criteria: true, reasons: true, total: true }) {
  if (!rubric?.length || !s.scores || !view.criteria) return "";
  return `<table class="data-table rubric-table"><thead><tr><th>المعيار</th><th>الدرجة</th></tr></thead><tbody>${rubric
    .map(
      (r, k) => `<tr><td><b>${esc(r.criterion)}</b>${view.reasons && s.reasons?.[k] ? `<div class="muted small">${esc(s.reasons[k])}</div>` : ""}</td>
        <td class="nowrap">${ar(s.scores[k] ?? 0)} / ${ar(r.points)}</td></tr>`,
    )
    .join("")}${view.total ? `<tr><td><b>المجموع</b></td><td class="nowrap"><b>${ar(s.pct)} / ١٠٠</b></td></tr>` : ""}</tbody></table>`;
}
