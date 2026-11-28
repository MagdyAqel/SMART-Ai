// تصحيح المهام: يستعرض المدرّب تسليمات المتدربين، ويقيّم كل معيار، ويكتب ملاحظاته،
// فتظهر الدرجة للمتدرب وتُحتسب المهمة في تقدّمه. والتصحيح الآلي المجاني بمفتاح Gemini في متصفح المدرّب.
import { collectionGroup, deleteDoc, doc, getDoc, getDocs, increment, serverTimestamp, updateDoc } from "firebase/firestore";
import { FREE_PLAN, db } from "../firebase.js";
import { loadCourses, state } from "../store.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { deletePdfChunks, loadPdfBase64, pdfUrl } from "../pdf-store.js";
import { DEFAULT_MODEL, youtubeUrl, geminiKey, geminiModel, geminiUsage, gradeWithGemini, resetTimeLabel, saveGemini, setDailyLimit } from "../gemini-grade.js";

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
    <h1 class="page-title">✅ تصحيح المهام</h1>
    <nav class="row wrap tabs-row" aria-label="التسليمات">
      <a class="btn ${tab === "pending" ? "primary" : ""} small" href="#/admin/grading">بانتظار التصحيح (${ar(pending.length)})</a>
      <a class="btn ${tab === "graded" ? "primary" : ""} small" href="#/admin/grading?tab=graded">المصحّحة (${ar(graded.length)})</a>
    </nav>
    <details class="card cleanup">
      <summary><b>🧹 تنظيف قاعدة البيانات</b> <span class="muted small">${ar(all.length)} تسليماً · ${ar(all.filter((x) => x.file && !x.file.removed).length)} ملف PDF (${mb(all)} م.ب)</span></summary>
      <p class="muted small">الحذف لا يمس درجات المتدربين ولا تقدّمهم؛ تبقى الدرجة محفوظة في ملف كل متدرب. لكن لا يمكن التراجع عن الحذف.</p>
      <div class="row wrap">
        <button class="btn small" type="button" id="clean-pdf">حذف ملفات PDF للمهام المصحّحة فقط</button>
        <span class="row"><button class="btn small" type="button" id="clean-old">حذف التسليمات المصحّحة الأقدم من</button>
          <input type="number" id="old-days" min="0" value="30" style="width:70px" aria-label="عدد الأيام" /> <span class="small">يوماً</span></span>
      </div>
      <p class="muted small" id="clean-status" role="status"></p>
    </details>
    ${geminiKey() ? `<section class="card ai-quota" aria-live="polite"><div class="quota-row"><span>🤖 رصيد التصحيح الآلي اليوم</span><b class="q-num">…</b></div>
      <div class="bar" role="progressbar" aria-label="الرصيد المتبقي" aria-valuemin="0" aria-valuemax="100"><span class="q-bar" style="width:0%"></span></div>
      <p class="muted small q-note"></p></section>` : ""}
    <details class="card ai-key" ${geminiKey() ? "" : "open"}>
      <summary><b>🤖 التصحيح الآلي المجاني (Gemini)</b> <span class="tag ${geminiKey() ? "d1" : ""}">${geminiKey() ? "مفعّل في هذا المتصفح" : "غير مفعّل"}</span></summary>
      <ol class="small">
        <li>افتح <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> بحساب Google، واضغط «Create API key». لا يطلب بطاقة دفع.</li>
        <li>انسخ المفتاح والصقه هنا. يُحفظ في هذا المتصفح فقط، ولا يراه المتعلمون.</li>
      </ol>
      <form class="row wrap" id="key-form">
        <input type="password" name="key" dir="ltr" autocomplete="off" placeholder="AIza..." value="${esc(geminiKey())}" aria-label="مفتاح Gemini" style="flex:1;min-width:220px" />
        <input name="model" dir="ltr" value="${esc(geminiModel())}" aria-label="اسم النموذج" title="اسم النموذج (اتركه كما هو)" style="width:180px" />
        <button class="btn primary small" type="submit">حفظ</button>
        ${geminiKey() ? `<button class="btn ghost small" type="button" id="key-clear">حذف المفتاح</button>` : ""}
      </form>
      <form class="row wrap" id="limit-form"><label class="small">الحدّ اليومي للتصحيحات
        <input type="number" name="limit" min="1" max="100000" style="width:110px" /></label>
        <button class="btn small" type="submit">حفظ الحدّ</button>
        <a class="small" href="https://aistudio.google.com/usage" target="_blank" rel="noopener noreferrer">عرض الحدّ الفعلي في Google AI Studio ↗</a></form>
      <p class="muted small">يُرسل إلى Gemini نص المهمة ومعاييرها وإجابة المتعلم فقط، دون اسمه أو بريده. والدرجة المقترحة تراجعها ثم تحفظها بنفسك. في الخطة المجانية حدّ يومي للطلبات، وقد تستخدم Google المحتوى لتحسين خدماتها.</p>
    </details>
    ${tab === "pending" && pending.length > 1 && geminiKey() ? `<p><button class="btn" id="grade-all">🤖 صحّح الكل آلياً (${ar(pending.length)})</button> <span class="muted small" id="all-status"></span></p>` : ""}
    ${
      list.length
        ? list
            .map((s, i) => {
              const { c, l, t } = find(s);
              const rubric = t?.rubric || [];
              return `<form class="card form grade-card" data-i="${i}">
                <div class="row wrap between">
                  <div><b>${esc(s.name || "متدرب")}</b> <span class="muted small">· ${esc(s.createdAt?.toDate ? s.createdAt.toDate().toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "")}</span></div>
                  ${s.status === "graded" ? `<span class="tag ${s.passed ? "d1" : "d3"}">${ar(s.pct)} / ١٠٠</span>` : `<span class="tag">⏳ جديد</span>`}
                </div>
                <p class="muted small">${esc(c?.title || s.courseId)} ← ${esc(l?.title || s.lessonId)}</p>
                <h2>${KIND[s.type] || ""} ${esc(t?.title || "مهمة")}</h2>
                <details><summary>المطلوب من المتدرب</summary><p>${esc(t?.instructions || "")}</p>${t?.deliver ? `<p class="muted">يسلّم: ${esc(t.deliver)}</p>` : ""}</details>
                ${s.file?.removed ? `<p class="muted small">📄 ${esc(s.file.name)} (حُذف الملف لتوفير المساحة)</p>` : ""}
                ${s.file && !s.file.removed ? `<p><button class="btn small open-pdf" type="button">${isImg(s) ? "🖼️ عرض الصورة" : "📄 عرض ملف PDF"}: ${esc(s.file.name)}</button> <span class="muted small">${ar(Math.max(1, Math.round(s.file.size / 1024)))} ك.ب</span></p>` : ""}
                ${s.link ? `<p>🔗 <a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(s.link)}</a></p>` : ""}
                ${s.answer ? `<div class="sub-answer"><b>${s.type === "prompt" ? "الأمر" : s.link ? "الوصف" : s.file ? "ملاحظة المتعلم" : "الإجابة"}:</b><p>${esc(s.answer).replace(/\n/g, "<br>")}</p></div>` : ""}
                ${s.output ? `<div class="sub-answer"><b>نتيجة الأداة:</b><p>${esc(s.output).replace(/\n/g, "<br>")}</p></div>` : ""}
                <table class="data-table rubric-table"><thead><tr><th>المعيار</th><th>الدرجة</th></tr></thead><tbody>
                  ${rubric
                    .map(
                      (r, k) => `<tr><td><b>${esc(r.criterion)}</b>${r.description ? `<div class="muted small">${esc(r.description)}</div>` : ""}</td>
                        <td><input type="number" name="c${k}" min="0" max="${Number(r.points)}" step="1" value="${s.scores?.[k] ?? ""}" required aria-label="${esc(r.criterion)}" /> / ${ar(r.points)}</td></tr>`,
                    )
                    .join("")}
                </tbody></table>
                <p class="total muted">المجموع: <b class="sum">—</b> من ١٠٠ · النجاح من ${ar(t?.passScore || 70)}</p>
                <label class="field">ملاحظات للمتدرب
                  <textarea name="feedback" rows="3" maxlength="2000" placeholder="ما أحسنه، وما يحسّنه بخطوة واضحة">${esc(s.feedback || "")}</textarea>
                </label>
                <p class="form-error" role="alert"></p>
                <div class="row wrap">
                  <button class="btn primary" type="submit">${s.status === "graded" ? "تحديث الدرجة" : "حفظ الدرجة"}</button>
                  <button class="btn auto" type="button" ${geminiKey() ? "" : 'disabled title="أضف مفتاح Gemini أعلى الصفحة"'}>🤖 تصحيح آلي</button>
                  <span class="muted small ai-status" role="status"></span>
                  <button class="btn ghost small del" type="button" title="حذف هذا التسليم من قاعدة البيانات">🗑️ حذف</button>
                </div>
              </form>`;
            })
            .join("")
        : `<div class="card"><p class="muted">${tab === "graded" ? "لا مهام مصحّحة بعد." : "لا مهام بانتظار التصحيح. 🎉"}</p></div>`
    }`;

  // رصيد اليوم: يُعدّ كل تصحيح آلي ناجح، ويتجدد يومياً مع تجدد حدّ Google
  const paintQuota = async () => {
    const box = el.querySelector(".ai-quota");
    const lf = el.querySelector("#limit-form");
    const u = await geminiUsage();
    if (lf && !lf.limit.value) lf.limit.value = u.limit;
    if (!box) return;
    const pct = u.limit ? Math.round((u.remaining / u.limit) * 100) : 0;
    box.querySelector(".q-num").textContent = u.exhausted ? "نفد لليوم" : `${ar(u.remaining)} من ${ar(u.limit)}`;
    const bar = box.querySelector(".q-bar");
    bar.style.width = `${pct}%`;
    bar.parentElement.setAttribute("aria-valuenow", String(pct));
    box.classList.toggle("low", pct <= 15);
    box.querySelector(".q-note").textContent = `استُخدم اليوم ${ar(u.used)} تصحيحاً · يتجدد الرصيد الساعة ${resetTimeLabel()} بتوقيتك.${
      u.exhausted ? " أبلغت Google أن الحدّ اليومي نفد؛ صحّح يدوياً حتى يتجدد." : ""
    } الرقم تقديري يحسبه هذا الموقع، والحدّ الفعلي في AI Studio.`;
  };
  paintQuota();
  const onUsage = () => el.isConnected && paintQuota();
  window.addEventListener("ai-usage-changed", onUsage);
  el.querySelector("#limit-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await setDailyLimit(Number(e.currentTarget.limit.value) || 250);
      toast("حُفظ الحدّ اليومي.", "success");
      paintQuota();
    } catch (er) {
      toast(errorMessage(er));
    }
  });

  const keyForm = el.querySelector("#key-form");
  keyForm.addEventListener("submit", (e) => {
    e.preventDefault();
    saveGemini(keyForm.key.value, keyForm.model.value || DEFAULT_MODEL);
    toast(keyForm.key.value.trim() ? "حُفظ مفتاح Gemini في هذا المتصفح." : "حُذف المفتاح.", "success");
    render(el, _params, qs);
  });
  el.querySelector("#key-clear")?.addEventListener("click", () => {
    saveGemini("", "");
    render(el, _params, qs);
  });
  const autos = [];

  el.querySelectorAll(".grade-card").forEach((form) => {
    const s = list[Number(form.dataset.i)];
    const { t } = find(s);
    const rubric = t?.rubric || [];
    const max = rubric.reduce((a, r) => a + Number(r.points), 0) || 100;
    const sumEl = form.querySelector(".sum");
    const calc = () => {
      const scores = rubric.map((r, k) => Math.max(0, Math.min(Number(r.points), Number(form[`c${k}`].value) || 0)));
      const pct = Math.round((scores.reduce((a, b) => a + b, 0) / max) * 100);
      sumEl.textContent = ar(pct);
      return { scores, pct };
    };
    form.addEventListener("input", calc);
    calc();
    // التصحيح الآلي: يملأ الدرجات والملاحظات مقترحاً، والحفظ بيد المدرّب
    const autoBtn = form.querySelector(".auto");
    const status = form.querySelector(".ai-status");
    const auto = async () => {
      autoBtn.disabled = true;
      status.textContent = "يصحّح Gemini…";
      try {
        const pdf = s.file && !s.file.removed ? await loadPdfBase64(s.ref) : null;
        const { scores, feedback } = await gradeWithGemini(t, s, pdf, s.file?.type);
        scores.forEach((v, k) => (form[`c${k}`].value = v));
        if (!form.feedback.value.trim()) form.feedback.value = feedback;
        calc();
        status.textContent = youtubeUrl(s.link)
          ? "✓ شاهد Gemini الفيديو واقترح الدرجة؛ راجعها ثم احفظ."
          : s.link
          ? "✓ درجة مقترحة من الوصف فقط (لا يفتح Gemini هذا الرابط)؛ افتح الرابط وراجع ثم احفظ."
          : "✓ درجة مقترحة؛ راجعها ثم احفظ.";
        return true;
      } catch (er) {
        status.textContent = errorMessage(er);
        return false;
      } finally {
        autoBtn.disabled = false;
      }
    };
    autoBtn.addEventListener("click", auto);
    // عرض الملف داخل البطاقة مع زر تنزيل (فتح نافذة جديدة بعد التحميل يمنعه بعض المتصفحات)
    form.querySelector(".del").addEventListener("click", async () => {
      if (!confirm(`حذف تسليم ${s.name || "المتدرب"} نهائياً؟${s.status === "graded" ? " الدرجة المحفوظة في ملفه تبقى." : " لم يُصحَّح بعد، وسيحتاج المتدرب إلى إعادة التسليم."}`)) return;
      try {
        await removeSubmission(s);
        form.innerHTML = `<p class="muted">🗑️ حُذف التسليم.</p>`;
      } catch (er) {
        toast(errorMessage(er));
      }
    });
    const openBtn = form.querySelector(".open-pdf");
    openBtn?.addEventListener("click", async () => {
      openBtn.disabled = true;
      try {
        const url = await pdfUrl(s.ref, s.file.type || "application/pdf");
        openBtn.insertAdjacentHTML("afterend", `<span class="pdf-view">
          <a class="btn small" href="${url}" download="${esc(s.file.name)}">⬇️ تنزيل</a>
          <a class="btn small" href="${url}" target="_blank" rel="noopener">↗ فتح في نافذة</a>
          ${isImg(s) ? `<img src="${url}" alt="${esc(s.file.name)}" />` : `<iframe src="${url}" title="${esc(s.file.name)}"></iframe>`}</span>`);
        openBtn.remove();
      } catch (er) {
        toast(errorMessage(er));
        openBtn.disabled = false;
      }
    });
    if (s.status !== "graded") autos.push(auto);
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
        toast(`حُفظت الدرجة: ${pct} من 100`, "success");
        // نُبقي بقية البطاقات كما هي (قد تحمل درجات مقترحة لم تُحفظ بعد)
        form.innerHTML = `<p>✓ حُفظت درجة ${esc(s.name || "المتدرب")}: <b>${ar(pct)} / ١٠٠</b> ${passed ? "· ناجح" : "· لم يجتز"}</p>`;
      } catch (er) {
        err.textContent = errorMessage(er);
        btn.disabled = false;
      }
    });
  });

  // صحّح الكل: بالتتابع وبمهلة بين الطلبات احتراماً لحدّ الاستخدام المجاني
  el.querySelector("#grade-all")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const st = el.querySelector("#all-status");
    btn.disabled = true;
    let ok = 0;
    for (const [i, run] of autos.entries()) {
      st.textContent = `${ar(i + 1)} من ${ar(autos.length)}…`;
      if (await run()) ok++;
      else break; // غالباً حدّ الاستخدام: نتوقف بدل تكرار الخطأ
      await new Promise((r) => setTimeout(r, 4500));
    }
    st.textContent = `اقتُرحت درجات ${ar(ok)} من ${ar(autos.length)}. راجع كل بطاقة واضغط «حفظ الدرجة».`;
    btn.disabled = false;
  });
  // ---------- التنظيف الجماعي
  const cleanStatus = el.querySelector("#clean-status");
  el.querySelector("#clean-pdf").addEventListener("click", async () => {
    const targets = graded.filter((x) => x.file && !x.file.removed);
    if (!targets.length) return (cleanStatus.textContent = "لا ملفات PDF في المهام المصحّحة.");
    if (!confirm(`حذف ${targets.length} ملف PDF من المهام المصحّحة؟ تبقى الدرجات والملاحظات.`)) return;
    try {
      let n = 0;
      for (const x of targets) {
        cleanStatus.textContent = `يحذف ${ar(++n)} من ${ar(targets.length)}…`;
        await deletePdfChunks(x.ref);
        await updateDoc(x.ref, { "file.removed": true, "file.chunks": 0 });
      }
      toast(`حُذف ${targets.length} ملف PDF.`, "success");
      render(el, _params, qs);
    } catch (er) {
      cleanStatus.textContent = errorMessage(er);
    }
  });
  el.querySelector("#clean-old").addEventListener("click", async () => {
    const days = Math.max(0, Number(el.querySelector("#old-days").value) || 0);
    const cutoff = Date.now() / 1000 - days * 86400;
    const targets = graded.filter((x) => (x.gradedAt?.seconds || x.createdAt?.seconds || 0) <= cutoff);
    if (!targets.length) return (cleanStatus.textContent = `لا تسليمات مصحّحة أقدم من ${ar(days)} يوماً.`);
    if (!confirm(`حذف ${targets.length} تسليماً مصحّحاً نهائياً؟ تبقى الدرجات في ملفات المتدربين.`)) return;
    try {
      let n = 0;
      for (const x of targets) {
        cleanStatus.textContent = `يحذف ${ar(++n)} من ${ar(targets.length)}…`;
        await removeSubmission(x);
      }
      toast(`حُذف ${targets.length} تسليماً.`, "success");
      render(el, _params, qs);
    } catch (er) {
      cleanStatus.textContent = errorMessage(er);
    }
  });
  return () => window.removeEventListener("ai-usage-changed", onUsage);
}

/** يحذف التسليم وأجزاء ملفه إن وُجد. */
async function removeSubmission(s) {
  if (s.file && !s.file.removed) await deletePdfChunks(s.ref);
  await deleteDoc(s.ref);
}

/** الحجم التقريبي لملفات PDF المخزّنة بالميغابايت. */
function mb(all) {
  const bytes = all.filter((x) => x.file && !x.file.removed).reduce((a, x) => a + (x.file.size || 0), 0);
  return (bytes / 1048576).toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

const isImg = (s) => /^image\//.test(s.file?.type || "");
