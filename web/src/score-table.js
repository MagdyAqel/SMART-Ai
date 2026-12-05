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
    .join("")}${
    s.watchWeight
      ? `<tr><td><b>🎬 مشاهدة الفيديوهات</b><div class="muted small">شاهدت ${ar(s.watch?.pct ?? 0)}٪ (${ar(s.watch?.done ?? 0)} من ${ar(s.watch?.total ?? 0)} فيديوهات مكتملة) · وزنها ${ar(s.watchWeight)}٪ من الدرجة${
          s.aiPct != null ? ` · درجة المعايير وحدها ${ar(s.aiPct)} / ١٠٠` : ""
        }</div></td><td class="nowrap">${ar(Math.round(((s.watch?.pct ?? 0) * s.watchWeight) / 100))} / ${ar(s.watchWeight)}</td></tr>`
      : ""
  }${view.total ? `<tr><td><b>المجموع</b></td><td class="nowrap"><b>${ar(s.pct)} / ١٠٠</b></td></tr>` : ""}</tbody></table>`;
}
