// تصحيح المهام آلياً فقط: يصحّح Gemini (بمفتاح مجاني في متصفح المدرّب) كل تسليم وفق معايير مهمته،
// ويحفظ الدرجة وملاحظاته مباشرة فيراها المتعلم. يعمل تلقائياً كل خمس دقائق ما دامت المنصة مفتوحة
// عند المدرّب، وبزر «صحّح الآن». ويعرض المدرّب هنا النتائج، ويحذف التسليمات لتوفير المساحة.
import { icon } from "../icons.js";
import { deleteDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { loadCourses, loadPublicSettings, loadSettings } from "../store.js";
import { deletePdfChunks, pdfUrl } from "../pdf-store.js";
import { DEFAULT_MODEL, strictnessOf, geminiKey, geminiModel, geminiUsage, resetTimeLabel, saveGemini, setDailyLimit, youtubeUrl } from "../gemini-grade.js";
import { gradeAndSave, gradePending, grader, loadSubmissions, taskOf } from "../grading.js";
import { scoresTable } from "../score-table.js";

const KIND = { written: "📝 تقرير", prompt: "💬 أمر ونتيجته", image: "🖼️ صورة", video: "🎬 فيديو", file: "📎 ملف" };
const when = (t) => (t?.toDate ? t.toDate().toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "");
const isImg = (s) => /^image\//.test(s.file?.type || "");
const isAudio = (s) => /^audio\//.test(s.file?.type || "");

export async function render(el, _params, qs) {
  el.innerHTML = spinner();
  const [courses, all] = await Promise.all([loadCourses(true), loadSubmissions()]);
  const tab = ["graded", "flagged", "sample"].includes(qs?.get("tab")) ? qs.get("tab") : "pending";
  const pending = all.filter((s) => s.status === "submitted");
  const graded = all.filter((s) => s.status === "graded");
  // المعلَّمة: محاولة تلاعب أو عبارة مريبة لم يراجعها المدرّب بعد
  const flagged = all.filter((s) => s.flagged && !s.reviewed);
  // عيّنة عشوائية من التصحيحات التي لم يراجعها المدرّب، لضبط جودة المصحّح الآلي
  const sample = graded.filter((s) => !s.reviewed).sort(() => Math.random() - 0.5).slice(0, 5);
  const list = { graded, flagged, sample, pending }[tab];
  // الدرجات الكاملة المصحّحة قبل قاعدة «لا درجة كاملة مع نقص»: تُعاد بالقواعد الجديدة
  const perfect = graded.filter((s) => s.pct >= 100 && s.gradedBy === "ai" && !s.reviewed);
  const key = geminiKey();
  const graderUrl = (await loadPublicSettings()).graderUrl || "";
  const platform = await loadSettings(true);
  const level = platform.strictness || "hard";
  const secure = Boolean(platform.secureTests);

  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <h1 class="page-title">${icon("circle-check")} تصحيح المهام (آلي)</h1>
    <nav class="row wrap tabs-row" aria-label="التسليمات">
      <a class="btn ${tab === "pending" ? "primary" : ""} small" href="#/admin/grading">بانتظار التصحيح (${ar(pending.length)})</a>
      <a class="btn ${tab === "graded" ? "primary" : ""} small" href="#/admin/grading?tab=graded">المصحّحة (${ar(graded.length)})</a>
      <a class="btn ${tab === "flagged" ? "primary" : ""} small ${flagged.length ? "danger" : ""}" href="#/admin/grading?tab=flagged">🚩 للمراجعة (${ar(flagged.length)})</a>
      <a class="btn ${tab === "sample" ? "primary" : ""} small" href="#/admin/grading?tab=sample&r=${Date.now()}" title="خمسة تصحيحات عشوائية لم تراجعها بعد">🎲 عيّنة عشوائية</a>
      ${tab === "graded" && perfect.length && key ? `<button type="button" class="btn small" id="regrade-perfect" title="يعيد تصحيح كل تسليم نال ١٠٠ بالقواعد الجديدة (يستهلك من الرصيد اليومي)">🔁 أعد تصحيح الدرجات الكاملة (${ar(perfect.length)})</button> <span class="muted small" id="perfect-status" role="status"></span>` : ""}
    </nav>
    ${
      key
        ? `<section class="card ai-quota" aria-live="polite">
            <div class="quota-row"><span>🤖 رصيد التصحيح الآلي اليوم</span><b class="q-num">…</b></div>
            <div class="bar" role="progressbar" aria-label="الرصيد المتبقي" aria-valuemin="0" aria-valuemax="100"><span class="q-bar" style="width:0%"></span></div>
            <p class="muted small q-note"></p>
            <p class="small">🎚️ مقدار التشديد: <b>${esc(strictnessOf(level).label)}</b> · <a href="#/admin/settings">تغييره من الإعدادات</a></p>
            <p class="small">المصحّح الآلي يعمل تلقائياً كل خمس دقائق ما دامت المنصة مفتوحة في متصفحك، ويحفظ الدرجة فيراها المتعلم فوراً.</p>
            <p><button class="btn primary" id="grade-now" ${pending.length ? "" : "disabled"}>🤖 صحّح الآن (${ar(pending.length)})</button>
              <span class="muted small" id="now-status" role="status"></span></p>
            <p class="grader-error alert-important" hidden></p>
          </section>`
        : `<div class="alert-important"><b>⚠️ التصحيح الآلي غير مفعّل في هذا المتصفح.</b><p>أضف مفتاح Gemini أدناه ليبدأ تصحيح المهام.</p></div>`
    }
    <details class="card instant">
      <summary><b>⚡ التصحيح الفوري لحظة التسليم (Google Apps Script)</b> <span class="tag ${graderUrl ? "d1" : ""}">${graderUrl ? "مفعّل" : "غير مفعّل"}</span></summary>
      <p class="small">خادم مجاني بحساب Google: يصحّح كل مهمة خلال ثوانٍ من تسليمها، حتى لو كانت المنصة مغلقة عندك. اتبع دليل الإعداد مرة واحدة، ثم الصق رابط النشر هنا.</p>
      <form class="row wrap" id="grader-form">
        <input name="url" type="url" dir="ltr" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(graderUrl)}" style="flex:1;min-width:260px" aria-label="رابط خادم التصحيح" />
        <button class="btn primary small" type="submit">حفظ</button>
        <button class="btn small" type="button" id="grader-test">اختبار الاتصال</button>
      </form>
      <p class="muted small" id="grader-status" role="status"></p>
      <p class="muted small">يبقى المصحّح الاحتياطي في متصفحك يعمل أيضاً: يصحّح ما فات الخادمَ (مثلاً عند ضغط Gemini).</p>
      <hr />
      <label class="check"><input type="checkbox" id="secure-tests" ${secure ? "checked" : ""} ${graderUrl ? "" : "disabled"} />
        <b>🔒 صحّح الاختبارات البعدية في الخادم أيضاً</b> <span class="tag ${secure ? "d1" : "d3"}">${secure ? "مفعّل" : "غير مفعّل"}</span></label>
      <p class="small">موصى به لحماية الشهادة: يصحّح الخادم الاختبار ويحفظ نتيجته وحده، ولا تصل مفاتيح الإجابات إلى متصفح المتعلم، فلا يمكن تزوير الدرجة. يحتاج إلى النسخة الأحدث من <code dir="ltr">Code.gs</code>.</p>
      <p class="muted small" id="secure-status" role="status"></p>
    </details>
    <details class="card ai-key">
      <summary><b>🔑 إعدادات Gemini</b> <span class="tag ${key ? "d1" : ""}">${key ? "مفعّل في هذا المتصفح" : "غير مفعّل"}</span></summary>
      <ol class="small">
        <li>افتح <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> بحساب Google، واضغط «Create API key». لا يطلب بطاقة دفع.</li>
        <li>انسخ المفتاح والصقه هنا. يُحفظ في هذا المتصفح فقط، ولا يراه المتعلمون.</li>
      </ol>
      <form class="row wrap" id="key-form">
        <input type="password" name="key" dir="ltr" autocomplete="off" placeholder="AIza..." value="${esc(key)}" aria-label="مفتاح Gemini" style="flex:1;min-width:220px" />
        <input name="model" dir="ltr" value="${esc(geminiModel())}" aria-label="اسم النموذج" style="width:180px" />
        <button class="btn primary small" type="submit">حفظ</button>
        ${key ? `<button class="btn ghost small" type="button" id="key-clear">حذف المفتاح</button>` : ""}
      </form>
      <form class="row wrap" id="limit-form"><label class="small">الحدّ اليومي للتصحيحات
        <input type="number" name="limit" min="1" max="100000" style="width:110px" /></label>
        <button class="btn small" type="submit">حفظ الحدّ</button>
        <a class="small" href="https://aistudio.google.com/usage" target="_blank" rel="noopener noreferrer">عرض الحدّ الفعلي في Google AI Studio ↗</a></form>
      <p class="muted small">يُرسل إلى Gemini نص المهمة ومعاييرها وتسليم المتعلم فقط، دون اسمه أو بريده. التصحيح صارم: الدرجة الكاملة لمعيار تحقق تماماً، وعند الشك الأقل. في الخطة المجانية حدّ يومي للطلبات، وقد تستخدم Google المحتوى لتحسين خدماتها.</p>
    </details>
    <details class="card cleanup">
      <summary><b>🧹 تنظيف قاعدة البيانات</b> <span class="muted small">${ar(all.length)} تسليماً · ${ar(all.filter((x) => x.file && !x.file.removed).length)} ملفاً (${mb(all)} م.ب)</span></summary>
      <p class="muted small">الحذف لا يمس درجات المتدربين ولا تقدّمهم؛ تبقى الدرجة محفوظة في ملف كل متدرب. لكن لا يمكن التراجع عن الحذف.</p>
      <div class="row wrap">
        <button class="btn small" type="button" id="clean-pdf">حذف الملفات المرفوعة للمهام المصحّحة فقط</button>
        <span class="row"><button class="btn small" type="button" id="clean-old">حذف التسليمات المصحّحة الأقدم من</button>
          <input type="number" id="old-days" min="0" value="30" style="width:70px" aria-label="عدد الأيام" /> <span class="small">يوماً</span></span>
      </div>
      <p class="muted small" id="clean-status" role="status"></p>
    </details>
    ${
      list.length
        ? `${list.length > 1 ? filterBar(list, courses, tab) : ""}<div id="cards">${list.map((s, i) => card(s, i, taskOf(courses, s), key)).join("")}</div>
          <p class="muted" id="f-empty" hidden>لا نتائج تطابق البحث.</p>`
        : `<div class="card"><p class="muted">${{ graded: "لا مهام مصحّحة بعد.", flagged: "لا تسليمات معلَّمة للمراجعة. ✓", sample: "راجعتَ كل التصحيحات. ✓", pending: "لا مهام بانتظار التصحيح. 🎉" }[tab]}</p></div>`
    }`;

  // ---- البحث والفلترة (يبقى الاختيار عند إعادة عرض الصفحة بعد التصحيح)
  const fq = el.querySelector("#f-q");
  if (fq) {
    const fs = el.querySelector("#f-skill");
    const fr = el.querySelector("#f-res");
    const saved = (() => {
      try {
        return JSON.parse(sessionStorage.getItem("smart-ai:grade-filter") || "{}");
      } catch {
        return {};
      }
    })();
    fq.value = saved.q || "";
    if ([...fs.options].some((o) => o.value === saved.skill)) fs.value = saved.skill || "";
    if (fr) fr.value = saved.res || "";
    const apply = () => {
      const words = fq.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      const cards = el.querySelectorAll("#cards .grade-card");
      cards.forEach((c) => {
        const ok = words.every((w) => c.dataset.q.includes(w)) && (!fs.value || c.dataset.skill === fs.value) && (!fr?.value || c.dataset.res === fr.value);
        c.hidden = !ok;
        if (ok) n++;
      });
      el.querySelector("#f-count").textContent = `${ar(n)} من ${ar(cards.length)}`;
      el.querySelector("#f-empty").hidden = n > 0;
      try {
        sessionStorage.setItem("smart-ai:grade-filter", JSON.stringify({ q: fq.value, skill: fs.value, res: fr?.value || "" }));
      } catch {
        /* لا تخزين */
      }
    };
    fq.addEventListener("input", apply);
    fs.addEventListener("change", apply);
    fr?.addEventListener("change", apply);
    apply();
  }

  // ---- خادم التصحيح الفوري
  const gForm = el.querySelector("#grader-form");
  const gStatus = el.querySelector("#grader-status");
  const testGrader = async (url) => {
    const r = await fetch(url, { method: "GET" });
    const d = await r.json();
    if (!d.ok || d.service !== "smart-ai-grader") throw new Error("الرابط لا يعود إلى خادم التصحيح.");
  };
  gForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = gForm.url.value.trim();
    if (url && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url))
      return (gStatus.textContent = "الرابط يجب أن يكون رابط نشر Apps Script وينتهي بـ /exec");
    try {
      if (url) await testGrader(url);
      await setDoc(doc(db, "settings", "public"), { graderUrl: url }, { merge: true });
      // بلا خادم لا يمكن تصحيح الاختبارات فيه: نعيدها إلى المتصفح حتى لا تتعطل
      if (!url && secure) await setDoc(doc(db, "settings", "platform"), { secureTests: false }, { merge: true });
      toast(url ? "فُعّل التصحيح الفوري." : "أُوقف التصحيح الفوري.", "success");
      render(el, _params, qs);
    } catch (er) {
      gStatus.textContent = `تعذّر: ${errorMessage(er)}`;
    }
  });
  el.querySelector("#grader-test").addEventListener("click", async () => {
    const url = gForm.url.value.trim();
    gStatus.textContent = "يختبر…";
    try {
      await testGrader(url);
      gStatus.textContent = "✓ الخادم يعمل.";
    } catch (er) {
      gStatus.textContent = `✗ ${errorMessage(er)}`;
    }
  });

  // ---- تصحيح الاختبارات البعدية في الخادم
  el.querySelector("#secure-tests")?.addEventListener("change", async (e) => {
    const box = e.currentTarget;
    const on = box.checked;
    const st = el.querySelector("#secure-status");
    box.disabled = true;
    st.textContent = on ? "يتحقق من أن الخادم يدعم تصحيح الاختبارات…" : "";
    try {
      if (on) {
        const d = await (await fetch(graderUrl, { method: "GET" })).json();
        if (!(d.features || []).includes("posttest"))
          throw new Error("الخادم يعمل بنسخة قديمة من Code.gs. الصق النسخة الجديدة في Apps Script وانشر إصداراً جديداً، ثم أعد المحاولة.");
      }
      await setDoc(doc(db, "settings", "platform"), { secureTests: on }, { merge: true });
      await loadSettings(true);
      toast(on ? "صارت الاختبارات البعدية تُصحَّح في الخادم." : "عادت الاختبارات البعدية تُصحَّح في المتصفح.", "success");
      render(el, _params, qs);
    } catch (er) {
      box.checked = !on;
      box.disabled = false;
      st.textContent = `✗ ${errorMessage(er)}`;
    }
  });

  // ---- إعدادات المفتاح والحدّ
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
      u.exhausted ? " أبلغت Google أن الحدّ اليومي نفد؛ يُستأنف التصحيح بعد التجدد." : ""
    } الرقم تقديري، والحدّ الفعلي في AI Studio.`;
  };
  paintQuota();
  el.querySelector("#limit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await setDailyLimit(Number(e.currentTarget.limit.value) || 250);
      toast("حُفظ الحدّ اليومي.", "success");
      paintQuota();
    } catch (er) {
      toast(errorMessage(er));
    }
  });

  // ---- حالة المصحّح، وصحّح الآن
  const paintGrader = () => {
    const st = el.querySelector("#now-status");
    const errBox = el.querySelector(".grader-error");
    const btn = el.querySelector("#grade-now");
    if (!st) return;
    if (grader.running) {
      st.textContent = `⏳ المصحّح يعمل الآن: صُحّح ${ar(grader.done)} من ${ar(grader.total)}…`;
      if (btn) btn.disabled = true;
    } else if (btn) btn.disabled = !pending.length;
    if (errBox) {
      errBox.hidden = !grader.lastError;
      if (grader.lastError) errBox.innerHTML = `<b>⚠️ توقف المصحّح الآلي:</b> ${esc(errorMessage(grader.lastError))}`;
    }
  };
  paintGrader();
  const onGrader = () => el.isConnected && paintGrader();
  window.addEventListener("grader-status", onGrader);
  el.querySelector("#grade-now")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const st = el.querySelector("#now-status");
    btn.disabled = true;
    const r = await gradePending((d, n) => (st.textContent = n ? `صُحّح ${ar(d)} من ${ar(n)}…` : ""), { retryErrors: true });
    if (r.busy) return paintGrader();
    st.textContent = r.error
      ? `توقف بعد ${ar(r.done)} من ${ar(r.total)}.`
      : r.total
        ? `صُحّح ${ar(r.done)} من ${ar(r.total)}.`
        : `لا شيء ينتظر التصحيح الآلي.`;
    paintGrader();
    if (r.done) setTimeout(() => el.isConnected && render(el, _params, qs), 1500);
    else btn.disabled = false;
  });
  // تحديث الصفحة حين يُنهي المصحّح الخلفي تسليماً
  let refresh = null;
  const onGraded = () => {
    clearTimeout(refresh);
    refresh = setTimeout(() => el.isConnected && tab === "pending" && render(el, _params, qs), 1500);
  };
  window.addEventListener("grading-changed", onGraded);
  const onUsage = () => el.isConnected && paintQuota();
  window.addEventListener("ai-usage-changed", onUsage);

  // ---- إعادة تصحيح كل الدرجات الكاملة
  el.querySelector("#regrade-perfect")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const st = el.querySelector("#perfect-status");
    btn.disabled = true;
    let done = 0;
    for (const s of perfect) {
      st.textContent = `يعيد التصحيح: ${ar(done + 1)} من ${ar(perfect.length)}…`;
      try {
        await gradeAndSave(s, taskOf(courses, s).t);
        done++;
      } catch (er) {
        st.textContent = `توقف بعد ${ar(done)} من ${ar(perfect.length)}: ${errorMessage(er)}`;
        btn.disabled = false;
        return;
      }
      await new Promise((r) => setTimeout(r, 6000));
    }
    st.textContent = `أُعيد تصحيح ${ar(done)} تسليمات.`;
    setTimeout(() => el.isConnected && render(el, _params, qs), 1500);
  });

  // ---- البطاقات
  el.querySelectorAll(".grade-card").forEach((node) => {
    const s = list[Number(node.dataset.i)];
    const { t } = taskOf(courses, s);
    node.querySelector(".regrade")?.addEventListener("click", async (e) => {
      const b = e.currentTarget;
      const st = node.querySelector(".ai-status");
      b.disabled = true;
      st.textContent = "يصحّح Gemini…";
      try {
        const r = await gradeAndSave(s, t);
        toast(`الدرجة: ${r.pct} من 100`, "success");
        render(el, _params, qs);
      } catch (er) {
        st.textContent = errorMessage(er);
        b.disabled = false;
      }
    });
    node.querySelector(".reviewed")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await updateDoc(s.ref, { reviewed: true });
        s.reviewed = true;
        btn.replaceWith(Object.assign(document.createElement("span"), { className: "muted small", textContent: "✓ راجعتَه" }));
      } catch (er) {
        btn.disabled = false;
        toast(errorMessage(er));
      }
    });
    // محاولة إضافية لهذا المتدرب في هذه المهمة: لا يُحسب هذا التسليم من المرات، وتبقى درجته وأفضل نتيجة في ملفه
    node.querySelector(".grant")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      if (!confirm(`منح ${s.name || "المتدرب"} محاولة تسليم إضافية في هذه المهمة؟ تبقى درجة هذا التسليم ظاهرة له، لكنه لا يُحسب من مرات التسليم.`)) return;
      btn.disabled = true;
      try {
        await updateDoc(s.ref, { status: "superseded", retryGranted: true });
        s.status = "superseded";
        btn.replaceWith(Object.assign(document.createElement("span"), { className: "muted small", textContent: "✓ مُنح محاولة إضافية" }));
      } catch (er) {
        btn.disabled = false;
        toast(errorMessage(er));
      }
    });
    node.querySelector(".del").addEventListener("click", async () => {
      if (!confirm(`حذف تسليم ${s.name || "المتدرب"} نهائياً؟${s.status === "graded" ? " الدرجة المحفوظة في ملفه تبقى." : " لم يُصحَّح بعد، وسيحتاج المتدرب إلى إعادة التسليم."}`)) return;
      try {
        await removeSubmission(s);
        node.innerHTML = `<p class="muted">🗑️ حُذف التسليم.</p>`;
      } catch (er) {
        toast(errorMessage(er));
      }
    });
    const openBtn = node.querySelector(".open-pdf");
    openBtn?.addEventListener("click", async () => {
      openBtn.disabled = true;
      try {
        const url = await pdfUrl(s.ref, s.file.type || "application/pdf");
        openBtn.insertAdjacentHTML(
          "afterend",
          `<span class="pdf-view"><a class="btn small" href="${url}" download="${esc(s.file.name)}">⬇️ تنزيل</a>
            ${
              isImg(s)
                ? `<img src="${url}" alt="${esc(s.file.name)}" />`
                : isAudio(s)
                  ? `<audio controls src="${url}"></audio>`
                  : `<a class="btn small" href="${url}" target="_blank" rel="noopener">↗ فتح في نافذة</a><iframe src="${url}" title="${esc(s.file.name)}"></iframe>`
            }</span>`,
        );
        openBtn.remove();
      } catch (er) {
        toast(errorMessage(er));
        openBtn.disabled = false;
      }
    });
  });

  // ---- التنظيف الجماعي
  const cleanStatus = el.querySelector("#clean-status");
  el.querySelector("#clean-pdf").addEventListener("click", async () => {
    const targets = graded.filter((x) => x.file && !x.file.removed);
    if (!targets.length) return (cleanStatus.textContent = "لا ملفات مرفوعة في المهام المصحّحة.");
    if (!confirm(`حذف ${targets.length} ملفاً من المهام المصحّحة؟ تبقى الدرجات والملاحظات.`)) return;
    try {
      let n = 0;
      for (const x of targets) {
        cleanStatus.textContent = `يحذف ${ar(++n)} من ${ar(targets.length)}…`;
        await deletePdfChunks(x.ref);
        await updateDoc(x.ref, { "file.removed": true, "file.chunks": 0 });
      }
      toast(`حُذف ${targets.length} ملفاً.`, "success");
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

  return () => {
    window.removeEventListener("grader-status", onGrader);
    window.removeEventListener("grading-changed", onGraded);
    window.removeEventListener("ai-usage-changed", onUsage);
  };
}

/** شريط البحث والفلترة: بالاسم أو المهمة، وبالمهارة، وبالنتيجة. */
function filterBar(list, courses, tab) {
  const skills = [...new Set(list.map((s) => s.courseId))]
    .map((id) => courses.find((c) => c.id === id))
    .filter(Boolean)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return `<div class="card grade-filter" role="search">
    <input id="f-q" type="search" placeholder="🔎 ابحث باسم المتدرب أو المهمة أو الدرس" aria-label="بحث في التسليمات" />
    <select id="f-skill" aria-label="المهارة"><option value="">كل المهارات</option>${skills
      .map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`)
      .join("")}</select>
    ${
      tab === "pending"
        ? ""
        : `<select id="f-res" aria-label="النتيجة"><option value="">كل النتائج</option><option value="passed">ناجح</option><option value="failed">لم يجتز</option><option value="zero">صفر (تعذّر التصحيح)</option></select>`
    }
    <span class="muted small" id="f-count" role="status"></span>
  </div>`;
}

/** بطاقة تسليم: المحتوى، ونتيجة المصحّح الآلي لكل معيار (أو حالة الانتظار). */
function card(s, i, { c, l, t }, key) {
  const rubric = t?.rubric || [];
  const res = s.status !== "graded" ? "pending" : s.gradeFailed ? "zero" : s.passed ? "passed" : "failed";
  const q = [s.name, t?.title, l?.title, c?.title].filter(Boolean).join(" ").toLowerCase();
  return `<section class="card grade-card" data-i="${i}" data-q="${esc(q)}" data-skill="${esc(s.courseId)}" data-res="${res}">
    <details class="grade-fold"><summary><span class="row wrap between">
      <span><b>${esc(s.name || "متدرب")}</b> <span class="muted small">· ${esc(when(s.createdAt))} · ${esc(t?.title || "مهمة")}</span></span>
      ${
        s.status === "graded"
          ? `<span class="tag ${s.passed ? "d1" : "d3"}">${ar(s.pct)} / ١٠٠ ${s.passed ? "· ناجح" : "· لم يجتز"}</span>`
          : s.retryGranted
          ? `<span class="tag">➕ مُنح محاولة إضافية${s.pct != null ? ` · كانت ${ar(s.pct)} / ١٠٠` : ""}</span>`
          : s.status === "superseded"
          ? `<span class="tag">↩︎ استُبدل بتسليم أحدث</span>`
          : s.status === "closed"
          ? `<span class="tag">🔒 لم يُصحَّح: استُنفدت المرات</span>`
          : `<span class="tag">⏳ بانتظار التصحيح الآلي</span>`
      }${s.flagged && !s.reviewed ? ' <span class="tag d3">🚩</span>' : ""}
    </span></summary>
    <p class="muted small">${c ? `المهارة ${ar(c.number ?? c.order)} · ` : ""}${esc(c?.title || s.courseId)} ← ${l && c ? `الدرس ${ar(c.lessons.indexOf(l) + 1)}: ` : ""}${esc(l?.title || s.lessonId)}</p>
    <h2>${KIND[s.type] || ""} ${esc(t?.title || "مهمة")}</h2>
    <details><summary>المطلوب من المتدرب</summary><p>${esc(t?.instructions || "").replace(/\n/g, "<br>")}</p>${t?.deliver ? `<p class="muted">يسلّم:<br>${esc(t.deliver).replace(/\n/g, "<br>")}</p>` : ""}</details>
    ${s.file?.removed ? `<p class="muted small">📎 ${esc(s.file.name)} (حُذف الملف لتوفير المساحة)</p>` : ""}
    ${
      s.file && !s.file.removed
        ? `<p><button class="btn small open-pdf" type="button">${isImg(s) ? "🖼️ عرض الصورة" : isAudio(s) ? "🎵 تشغيل الملف الصوتي" : "📄 عرض ملف PDF"}: ${esc(s.file.name)}</button>
            <span class="muted small">${ar(Math.max(1, Math.round(s.file.size / 1024)))} ك.ب</span></p>`
        : ""
    }
    ${s.link ? `<p>▶️ <a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(s.link)}</a></p>` : ""}
    ${s.answer ? `<div class="sub-answer"><b>${s.type === "prompt" ? "الأمر" : s.link || s.file ? "ملاحظة المتعلم" : "الإجابة"}:</b><p>${esc(s.answer).replace(/\n/g, "<br>")}</p></div>` : ""}
    ${s.output ? `<div class="sub-answer"><b>نتيجة الأداة:</b><p>${esc(s.output).replace(/\n/g, "<br>")}</p></div>` : ""}
    ${s.gradeError && s.status !== "graded" ? `<p class="alert-important small-alert">⚠️ تعذّر تصحيحه آلياً (المحاولة ${ar(s.gradeTries || 1)} من ٣، يُعاد تلقائياً): ${esc(s.gradeError)}</p>` : ""}${s.gradeFailed && s.status === "graded" ? `<p class="alert-important small-alert">⚠️ رُصد صفراً لتعذّر تصحيحه آلياً: ${esc(s.gradeError || "")}</p>` : ""}
    ${
      s.flagged === "manipulation"
        ? `<p class="alert-important small-alert">🚩 <b>محاولة تلاعب بالمصحّح:</b> رُصد صفراً${s.flagNote ? `. العبارة: «${esc(s.flagNote)}»` : ""}. راجع العمل؛ إن رأيته سليماً فاضغط «إعادة التصحيح».</p>`
        : s.flagged === "suspect"
        ? `<p class="alert-important small-alert">🚩 في التسليم عبارة قد تكون موجّهة إلى المصحّح، ولم يعدّها تلاعباً. تحقّق من الدرجة.</p>`
        : ""
    }${s.reviewed ? `<p class="muted small">✓ راجعتَ هذا التصحيح.</p>` : ""}
    ${s.status === "graded" ? scoresTable(rubric, s) : ""}
    ${s.feedback ? `<div class="sub-answer"><b>🤖 ملاحظات المصحّح الآلي:</b><p>${esc(s.feedback).replace(/\n/g, "<br>")}</p></div>` : ""}
    <div class="row wrap">
      <button class="btn small regrade" type="button" ${key && (!s.link || youtubeUrl(s.link)) ? "" : "disabled"}>🤖 ${s.status === "graded" ? "إعادة التصحيح" : "صحّح الآن"}</button>
      ${s.status === "graded" && !s.reviewed ? `<button class="btn small reviewed" type="button">✓ راجعتُه</button>` : ""}
      ${s.status === "graded" && !s.gradeFailed ? `<button class="btn small grant" type="button" title="تبقى الدرجة، ولا يُحسب هذا التسليم من مرات التسليم">➕ منح محاولة إضافية</button>` : ""}
      <button class="btn ghost small del" type="button">🗑️ حذف</button>
      <span class="muted small ai-status" role="status"></span>
    </div></details>
  </section>`;
}

async function removeSubmission(s) {
  if (s.file && !s.file.removed) await deletePdfChunks(s.ref);
  await deleteDoc(s.ref);
}

function mb(all) {
  const bytes = all.filter((x) => x.file && !x.file.removed).reduce((a, x) => a + (x.file.size || 0), 0);
  return (bytes / 1048576).toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}
