// مراجعة الأسماء قبل اعتماد الشهادات: نافذة تعرض من ينتظر الاعتماد، يختار منهم المدرّب ثم يعتمد.
import { loadCertificatePlan, writeCertificates } from "./cert-issue.js";
import { ar, errorMessage, esc } from "./ui.js";

/** يفتح النافذة. onDone(عدد ما كُتب) بعد الاعتماد. */
export async function reviewCertificates(onDone) {
  const plan = await loadCertificatePlan();
  const rows = [...plan.fresh, ...plan.changed];
  const diff = (r) =>
    r.old
      ? [r.old.name !== r.record.name ? `الاسم كان «${esc(r.old.name || "")}»` : "", r.old.pct !== r.record.pct ? `الدرجة كانت ${ar(r.old.pct)}٪` : ""].filter(Boolean).join("، ") || "أُضيفت مهارة"
      : "";
  const item = (r) => `<li><label><input type="checkbox" value="${esc(r.code)}" checked />
    <span class="grow"><b>${esc(r.name)}</b><small class="muted">${esc(r.group)}${r.old ? ` · ${diff(r)}` : ""}</small></span>
    <span class="cv-n"><b>${ar(r.pct)}٪</b><small class="muted">${esc(r.label)}</small></span></label></li>`;
  const block = (title, note, list) => (list.length ? `<h3>${title} (${ar(list.length)})</h3>${note ? `<p class="muted small">${note}</p>` : ""}<ul class="cv-list">${list.map(item).join("")}</ul>` : "");
  const dlg = document.createElement("dialog");
  dlg.className = "cert-review";
  dlg.setAttribute("aria-labelledby", "cv-title");
  dlg.innerHTML = `
    <header><h2 id="cv-title">🎓 مراجعة الأسماء قبل الاعتماد</h2>
      <p class="muted small">${rows.length ? "راجع الأسماء كما ستُكتب في الشهادة، وأزل العلامة عمّن لا تريد اعتماده الآن." : "لا شهادات تنتظر الاعتماد الآن."}</p>
      ${rows.length > 1 ? `<label class="check cv-all"><input type="checkbox" checked /> تحديد الكل</label>` : ""}</header>
    <div class="cv-body">
      ${block("شهادات جديدة", "", plan.fresh)}
      ${block("تحديث شهادات معتمدة", "تغيّر الاسم بعد الاعتماد. الدرجة والتقدير لا يتغيّران.", plan.changed)}
      ${plan.waiting.length ? `<details><summary>أتمّوا البرنامج ولم يقيّموا المنصة بعد (${ar(plan.waiting.length)})</summary><p class="muted small">تظهر أسماؤهم للاعتماد بعد إرسال التقييم.</p><ul>${plan.waiting.map((r) => `<li>${esc(r.name)} <small class="muted">${esc(r.group)}</small></li>`).join("")}</ul></details>` : ""}
    </div>
    <footer>${rows.length ? `<button class="btn primary" type="button" id="cv-ok"></button>` : ""}<button class="btn" type="button" id="cv-close">${rows.length ? "إلغاء" : "إغلاق"}</button><span class="muted small" id="cv-state" role="status"></span></footer>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const boxes = [...dlg.querySelectorAll(".cv-list input")];
  const all = $(".cv-all input");
  let busy = false;
  const paint = () => {
    const n = boxes.filter((b) => b.checked).length;
    const ok = $("#cv-ok");
    if (ok) {
      ok.textContent = n ? `✓ اعتماد المحدد (${ar(n)})` : "حدّد اسماً واحداً على الأقل";
      ok.disabled = !n || busy;
    }
    if (all) {
      all.checked = n === boxes.length;
      all.indeterminate = n > 0 && n < boxes.length;
    }
  };
  all?.addEventListener("change", () => {
    boxes.forEach((b) => (b.checked = all.checked));
    paint();
  });
  boxes.forEach((b) => b.addEventListener("change", paint));
  $("#cv-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("cancel", (e) => busy && e.preventDefault()); // لا إغلاق أثناء الكتابة
  dlg.addEventListener("close", () => dlg.remove());
  // الانتقال إلى صفحة أخرى (زر الرجوع) يغلق النافذة
  window.addEventListener("hashchange", () => dlg.isConnected && dlg.close(), { once: true });
  $("#cv-ok")?.addEventListener("click", async () => {
    const codes = new Set(boxes.filter((b) => b.checked).map((b) => b.value));
    busy = true;
    [...boxes, $("#cv-close"), ...(all ? [all] : [])].forEach((x) => (x.disabled = true));
    paint();
    $("#cv-state").textContent = "يعتمد الشهادات…";
    const { ok, failed } = await writeCertificates(rows.filter((r) => codes.has(r.code)));
    busy = false;
    if (ok) onDone?.(ok);
    if (!failed.length) return dlg.close();
    $("#cv-close").disabled = false;
    $("#cv-ok").hidden = true;
    $("#cv-close").textContent = "إغلاق";
    $("#cv-state").textContent = `اعتُمد ${ar(ok)}، وتعذّر ${ar(failed.length)}: ${failed.map((f) => f.name).join("، ")} (${errorMessage(failed[0].error)})`;
  });
  paint();
  dlg.showModal();
}
