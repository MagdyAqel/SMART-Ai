// تصحيح الواجبات: يستعرض المدرّب تسليمات المتدربين، ويقيّم كل معيار، ويكتب ملاحظاته،
// فتظهر الدرجة للمتدرب ويُحتسب الواجب في تقدّمه. (التصحيح الآلي بالذكاء الاصطناعي يعمل بعد تفعيل Blaze.)
import { collectionGroup, doc, getDoc, getDocs, increment, serverTimestamp, updateDoc } from "firebase/firestore";
import { FREE_PLAN, db } from "../firebase.js";
import { loadCourses, state } from "../store.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";

const TASK_XP = 30;
const KIND = { written: "📝 تقرير", prompt: "💬 أمر ونتيجته", image: "🖼️ صورة", video: "🎬 فيديو", file: "📎 ملف" };

export async function render(el, _params, qs) {
  el.innerHTML = spinner();
  const [courses, snap] = await Promise.all([loadCourses(true), getDocs(collectionGroup(db, "submissions"))]);
  const tab = qs?.get("tab") === "graded" ? "graded" : "pending";
  const find = (s) => {
    const c = courses.find((x) => x.id === s.courseId);
    const l = c?.lessons.find((x) => x.id === s.lessonId);
    return { c, l, t: l?.tasks?.find((x) => x.id === s.taskId) };
  };
  const all = snap.docs
    .map((d) => ({ ...d.data(), id: d.id, ref: d.ref, uid: d.ref.parent.parent.id }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const pending = all.filter((s) => s.status === "submitted");
  const graded = all.filter((s) => s.status === "graded");
  const list = tab === "graded" ? graded : pending;

  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <h1 class="page-title">✅ تصحيح الواجبات</h1>
    <nav class="row wrap tabs-row" aria-label="التسليمات">
      <a class="btn ${tab === "pending" ? "primary" : ""} small" href="#/admin/grading">بانتظار التصحيح (${ar(pending.length)})</a>
      <a class="btn ${tab === "graded" ? "primary" : ""} small" href="#/admin/grading?tab=graded">المصحّحة (${ar(graded.length)})</a>
    </nav>
    ${FREE_PLAN ? `<p class="muted small">التصحيح الآلي بالذكاء الاصطناعي يُفعَّل بعد ترقية المنصة إلى خطة Blaze؛ حتى ذلك الحين صحّح بالمعايير أدناه.</p>` : ""}
    ${
      list.length
        ? list
            .map((s, i) => {
              const { c, l, t } = find(s);
              const rubric = t?.rubric || [];
              return `<form class="card form grade-card" data-i="${i}">
                <div class="row wrap between">
                  <div><b>${esc(s.name || "متدرب")}</b> <span class="muted small">· ${esc(s.createdAt?.toDate ? s.createdAt.toDate().toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "")}</span></div>
                  ${s.status === "graded" ? `<span class="tag ${s.passed ? "d1" : "d3"}">${ar(s.pct)}%</span>` : `<span class="tag">⏳ جديد</span>`}
                </div>
                <p class="muted small">${esc(c?.title || s.courseId)} ← ${esc(l?.title || s.lessonId)}</p>
                <h2>${KIND[s.type] || ""} ${esc(t?.title || "واجب")}</h2>
                <details><summary>المطلوب من المتدرب</summary><p>${esc(t?.instructions || "")}</p>${t?.deliver ? `<p class="muted">يسلّم: ${esc(t.deliver)}</p>` : ""}</details>
                ${s.link ? `<p>🔗 <a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(s.link)}</a></p>` : ""}
                ${s.answer ? `<div class="sub-answer"><b>${s.type === "prompt" ? "الأمر" : s.link ? "الوصف" : "الإجابة"}:</b><p>${esc(s.answer).replace(/\n/g, "<br>")}</p></div>` : ""}
                ${s.output ? `<div class="sub-answer"><b>نتيجة الأداة:</b><p>${esc(s.output).replace(/\n/g, "<br>")}</p></div>` : ""}
                <table class="data-table rubric-table"><thead><tr><th>المعيار</th><th>الدرجة</th></tr></thead><tbody>
                  ${rubric
                    .map(
                      (r, k) => `<tr><td><b>${esc(r.criterion)}</b>${r.description ? `<div class="muted small">${esc(r.description)}</div>` : ""}</td>
                        <td><input type="number" name="c${k}" min="0" max="${Number(r.points)}" step="1" value="${s.scores?.[k] ?? ""}" required aria-label="${esc(r.criterion)}" /> / ${ar(r.points)}</td></tr>`,
                    )
                    .join("")}
                </tbody></table>
                <p class="total muted">المجموع: <b class="sum">—</b> · النجاح من ${ar(t?.passScore || 70)}%</p>
                <label class="field">ملاحظات للمتدرب
                  <textarea name="feedback" rows="3" maxlength="2000" placeholder="ما أحسنه، وما يحسّنه بخطوة واضحة">${esc(s.feedback || "")}</textarea>
                </label>
                <p class="form-error" role="alert"></p>
                <div class="row wrap">
                  <button class="btn primary" type="submit">${s.status === "graded" ? "تحديث الدرجة" : "حفظ الدرجة"}</button>
                  <button class="btn" type="button" disabled title="يعمل بعد تفعيل خطة Blaze">🤖 تصحيح آلي</button>
                </div>
              </form>`;
            })
            .join("")
        : `<div class="card"><p class="muted">${tab === "graded" ? "لا واجبات مصحّحة بعد." : "لا واجبات بانتظار التصحيح. 🎉"}</p></div>`
    }`;

  el.querySelectorAll(".grade-card").forEach((form) => {
    const s = list[Number(form.dataset.i)];
    const { t } = find(s);
    const rubric = t?.rubric || [];
    const max = rubric.reduce((a, r) => a + Number(r.points), 0) || 100;
    const sumEl = form.querySelector(".sum");
    const calc = () => {
      const scores = rubric.map((r, k) => Math.max(0, Math.min(Number(r.points), Number(form[`c${k}`].value) || 0)));
      const pct = Math.round((scores.reduce((a, b) => a + b, 0) / max) * 100);
      sumEl.textContent = `${ar(pct)}%`;
      return { scores, pct };
    };
    form.addEventListener("input", calc);
    calc();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = form.querySelector(".form-error");
      err.textContent = "";
      if (rubric.some((r, k) => form[`c${k}`].value === "")) return (err.textContent = "ضع درجة لكل معيار.");
      const { scores, pct } = calc();
      const passed = pct >= (t?.passScore || 70);
      const btn = form.querySelector("[type=submit]");
      btn.disabled = true;
      try {
        await updateDoc(s.ref, {
          status: "graded", scores, pct, passed,
          feedback: form.feedback.value.trim(), gradedAt: serverTimestamp(), gradedBy: state.user.uid,
        });
        // نتيجة الواجب في ملف المتدرب: أفضل درجة، والاجتياز، ونقاط أول نجاح
        const userRef = doc(db, "users", s.uid);
        const old = (await getDoc(userRef)).data()?.tasks?.[s.taskKey];
        const firstPass = passed && !old?.passed;
        await updateDoc(userRef, {
          [`tasks.${s.taskKey}`]: {
            best: Math.max(old?.best ?? 0, pct),
            passed: Boolean(old?.passed) || passed,
            attempts: (old?.attempts ?? 0) + (s.status === "graded" ? 0 : 1),
            lastAt: Date.now(),
          },
          ...(firstPass ? { xp: increment(TASK_XP) } : {}),
        });
        toast(`حُفظت الدرجة: ${pct}%`, "success");
        render(el, _params, qs);
      } catch (er) {
        err.textContent = errorMessage(er);
        btn.disabled = false;
      }
    });
  });
}
