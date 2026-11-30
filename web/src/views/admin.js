import { callGenerateCourse } from "../firebase.js";
import { doc, setDoc } from "firebase/firestore";
import { FREE_PLAN, db } from "../firebase.js";
import { loadCourses, loadSettings, resultView, taskHidden, taskKey } from "../store.js";
import { loadAllUsers } from "../admin-data.js";
import { loadSubmissions } from "../grading.js";
import { ar, errorMessage, esc, go, spinner, toast } from "../ui.js";
import { STRICTNESS } from "../gemini-grade.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, settings] = await Promise.all([loadCourses(true), loadSettings(true)]);
  // أرقام حيّة لبطاقات الأقسام (لا تمنع عرض الصفحة إن تعذّر أحدها)
  const [usersR, subsR] = await Promise.allSettled([loadAllUsers(), loadSubmissions()]);
  const users = usersR.status === "fulfilled" ? usersR.value : null;
  const subs = subsR.status === "fulfilled" ? subsR.value : null;
  const pending = subs?.filter((x) => x.status === "submitted").length ?? null;
  const flagged = subs?.filter((x) => x.flagged && !x.reviewed).length ?? 0;
  const graded = subs?.filter((x) => x.status === "graded") || [];
  const avg = graded.length ? Math.round(graded.reduce((a, x) => a + (Number(x.pct) || 0), 0) / graded.length) : null;
  const live = courses.filter((c) => !c.comingSoon);
  const allTasks = live.flatMap((c) => (c.lessons || []).flatMap((l) => (l.tasks || []).map((t) => taskKey(c.id, l.id, t.id))));
  const activeTasks = allTasks.filter((k) => !taskHidden(settings, k)).length;
  const learners = users ? users.filter((u) => !u.banned).length : null;
  const num = (v) => (v == null ? "—" : ar(v));

  const tile = (href, icon, title, desc, stat, note = "", alert = false) => `
    <a class="admin-tile ${alert ? "alert" : ""}" ${href.startsWith("#/") ? `href="${href}"` : `href="#/admin" data-scroll="${href.slice(1)}"`}>
      <span class="tile-icon" aria-hidden="true">${icon}</span>
      <span class="tile-body"><b>${title}</b><span class="muted small">${desc}</span></span>
      <span class="tile-stat"><b>${stat}</b>${note ? `<span>${note}</span>` : ""}</span>
    </a>`;

  el.innerHTML = `
    <header class="admin-head">
      <h1 class="page-title">🛠️ لوحة التحكم</h1>
      <p class="muted small">إصدار المنصة المنشور: <b dir="ltr">${esc(__BUILD__.sha)}</b> · بُني في ${esc(new Date(__BUILD__.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }))}</p>
    </header>
    <nav class="admin-tiles" aria-label="أقسام الإدارة">
      ${tile("#/admin/users", "👥", "المستخدمون", "إضافة واستيراد، وخيارات الدخول، والحظر", num(learners), "متدرباً")}
      ${tile("#/admin/grading", "✅", "تصحيح المهام", "المصحّح الآلي، والمراجعة، والتصحيح الفوري", num(pending), flagged ? `بانتظار التصحيح · 🚩 ${ar(flagged)} للمراجعة` : "بانتظار التصحيح", Boolean(pending || flagged))}
      ${tile("#/admin/grades", "📋", "درجات المهام", "درجة كل متدرب في كل مهمة، وتصدير Excel", avg == null ? "—" : `${ar(avg)}٪`, "متوسط الدرجات")}
      ${tile("#/admin/reports", "📊", "التقارير", "التقدّم والنشاط والمهارات المنجزة بالرسوم", num(graded.length), "مهمة مصحّحة")}
      ${tile("#/admin/tasks", "📌", "إدارة المهام", "حذف مهمة عن المتعلمين أو استرجاعها", `${ar(activeTasks)}/${ar(allTasks.length)}`, "مهمة فعّالة")}
      ${tile("#skills", "📚", "المهارات", "محتوى المهارات وتعديلها", num(live.length), "مهارة")}
    </nav>

    <form id="settings-form" class="settings-form">
      <h2 class="section-title">⚙️ الإعدادات</h2>
      <div class="settings-grid">
        <section class="card setting-card">
          <h3>🧭 الانتقال بين المهارات</h3>
          <label class="field">نسبة النجاح في الاختبار البعدي (%)
            <input type="number" name="passScore" min="1" max="100" required value="${settings.passScore}" />
          </label>
          <label class="check"><input type="checkbox" name="sequential" ${settings.sequential !== false ? "checked" : ""} /> انتقال متسلسل: لا تُفتح المهارة إلا بعد التي قبلها</label>
          <p class="setting-label">📌 شرط المهام لفتح المهارة التالية</p>
          <div class="option-list" role="radiogroup" aria-label="شرط المهام">${[
            ["off", "لا شرط", "الاختبار البعدي وحده"],
            ["graded", "تسليم كل المهام", "تُحسب المهمة حين تُسلَّم وتُصحَّح"],
            ["passed", "اجتياز كل المهام", "٧٠ فأكثر في كل مهمة"],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="requireTasks" value="${k}" ${(settings.requireTasks || "graded") === k ? "checked" : ""} /><span><b>${label}</b><small>${hint}</small></span></label>`)
            .join("")}</div>
          <p class="muted small">تنطبق على كل المهارات، إلا مهارة حدّدت لها نسبة خاصة. المهام المحذوفة لا تُحسب.</p>
        </section>

        <section class="card setting-card">
          <h3>🎚️ التشديد في تصحيح المهام</h3>
          <div class="option-list" role="radiogroup" aria-label="مقدار التشديد">${Object.entries(STRICTNESS)
            .map(([k, v]) => `<label class="opt"><input type="radio" name="strictness" value="${k}" ${(settings.strictness || "hard") === k ? "checked" : ""} /><span><b>${v.label}</b><small>${esc(v.hint)}</small></span></label>`)
            .join("")}</div>
          <p class="muted small" id="strict-hint" hidden>${esc((STRICTNESS[settings.strictness] || STRICTNESS.hard).hint)}</p>
          <p class="muted small">يُطبَّق على كل تصحيح جديد، ويمكن إعادة تصحيح السابق من «تصحيح المهام».</p>
        </section>

        <section class="card setting-card" id="results-view">
          <h3>👁️ ما يراه المتعلم من نتيجته</h3>
          ${[
            ["total", "الدرجة الكلية من ١٠٠"],
            ["pass", "حالة النجاح («✓ ناجح» أو «أعد المحاولة»)"],
            ["criteria", "درجة كل معيار"],
            ["reasons", "سبب درجة كل معيار"],
            ["feedback", "ملاحظات المصحّح (التغذية الراجعة)"],
          ]
            .map(([k, label]) => `<label class="check"><input type="checkbox" name="rv-${k}" ${resultView(settings)[k] ? "checked" : ""} /> ${label}</label>`)
            .join("")}
          <p class="muted small">ما تُخفيه هنا لا يظهر للمتعلم، ويبقى كاملاً عندك في التصحيح والتقارير وExcel.</p>
        </section>
      </div>
      <div class="settings-save"><button class="btn primary" type="submit">💾 حفظ الإعدادات</button><span class="muted small">التغييرات تُطبَّق على كل المتعلمين فور الحفظ.</span></div>
    </form>

    <section class="card" id="skills">
      <div class="row wrap between"><h2>📚 المهارات</h2><a class="btn primary small" href="#/admin/course/new">+ مهارة جديدة</a></div>
      ${
        courses.length
          ? `<ul class="review-list">${courses
              .map(
                (c) => `<li><span>${esc(c.icon || "📘")} ${esc(c.title)}${c.comingSoon ? ' <span class="tag">قريباً</span>' : ""}</span><span class="row"><span class="muted small">${ar(c.lessons.length)} دروس · ${ar(
                  c.lessons.reduce((s, l) => s + (l.tasks?.length || 0), 0),
                )} مهام</span><a class="btn small" href="#/admin/course/${esc(c.id)}">تعديل</a></span></li>`,
              )
              .join("")}</ul>`
          : `<p class="muted">لا توجد دورات بعد.</p>`
      }
    </section>

    <form class="card form" id="course-form" ${FREE_PLAN ? "hidden" : ""}>
      <h2>✨ أنشئ مسودة دورة بالذكاء الاصطناعي</h2>
      <p class="muted">يكتب المدرّب الذكي الدروس والأسئلة والمهام التطبيقية ومعايير تصحيحها، ثم تراجعها وتضيف فيديوهاتك من المحرّر.</p>
      <label class="field">موضوع الدورة
        <input name="topic" required minlength="3" maxlength="200" placeholder="مثال: استخدام ChatGPT في تصميم الأنشطة الصفية" />
      </label>
      <label class="field">الفئة المستهدفة (اختياري)
        <input name="audience" maxlength="200" placeholder="مثال: معلمو المرحلة الابتدائية" />
      </label>
      <label class="field">عدد الدروس
        <select name="lessonCount">${[2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${n === 3 ? "selected" : ""}>${ar(n)}</option>`).join("")}</select>
      </label>
      <p class="form-error" role="alert"></p>
      <button class="btn primary" type="submit">أنشئ الدورة</button>
      <p class="muted small">قد يستغرق الإنشاء دقيقة أو أكثر، وتُنشر الدورة مباشرة؛ راجعها بعد إنشائها.</p>
    </form>`;

  // بطاقة «المهارات» تنزل إلى قائمتها في الصفحة نفسها (دون تغيير العنوان)
  el.querySelector("[data-scroll]")?.addEventListener("click", (e) => {
    e.preventDefault();
    el.querySelector(`#${e.currentTarget.dataset.scroll}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const sForm = el.querySelector("#settings-form");
  // سبب كل معيار يظهر داخل جدول المعايير، فلا معنى له إن أُخفي الجدول
  const syncReasons = () => {
    sForm["rv-reasons"].disabled = !sForm["rv-criteria"].checked;
    if (!sForm["rv-criteria"].checked) sForm["rv-reasons"].checked = false;
  };
  sForm["rv-criteria"].addEventListener("change", syncReasons);
  syncReasons();
  sForm.querySelectorAll("input[name=strictness]").forEach((r) =>
    r.addEventListener("change", () => (el.querySelector("#strict-hint").textContent = STRICTNESS[r.value].hint)),
  );
  sForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const passScore = Math.min(100, Math.max(1, Number(sForm.passScore.value) || 70));
    try {
      const results = Object.fromEntries(["total", "pass", "criteria", "reasons", "feedback"].map((k) => [k, sForm[`rv-${k}`].checked]));
      await setDoc(
        doc(db, "settings", "platform"),
        { passScore, sequential: sForm.sequential.checked, requireTasks: sForm.requireTasks.value || "graded", strictness: sForm.strictness.value || "hard", results },
        { merge: true },
      );
      await loadSettings(true);
      toast(`حُفظت الإعدادات: نسبة النجاح ${ar(passScore)}%`, "success");
    } catch (err) {
      toast(errorMessage(err));
    }
  });

  const form = el.querySelector("#course-form");
  const errorEl = form.querySelector(".form-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" aria-hidden="true"></span> يبني المدرّب الدورة…`;
    try {
      const { data } = await callGenerateCourse({
        topic: form.topic.value.trim(),
        audience: form.audience.value.trim(),
        lessonCount: Number(form.lessonCount.value),
      });
      await loadCourses(true);
      toast(`أُنشئت دورة «${data.title}» (${ar(data.lessons)} دروس)`, "success");
      go(`/admin/course/${data.id}`);
    } catch (err) {
      errorEl.textContent = errorMessage(err);
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = "أنشئ الدورة";
      }
    }
  });
}
