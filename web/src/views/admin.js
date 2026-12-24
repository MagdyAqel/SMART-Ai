import { motionOn } from "../depth.js";
import { icon } from "../icons.js";
import { loadIssued } from "../completion.js";
import { mountBoard } from "../trainer-board.js";
import { callGenerateCourse } from "../firebase.js";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { BUILTIN, loadUpdates } from "../updates.js";
import { FREE_PLAN, db } from "../firebase.js";
import { gradingPolicy, lessonTasks, loadCourses, loadSettings, resultView, taskHidden, taskKey } from "../store.js";
import { loadAllUsers } from "../admin-data.js";
import { loadSubmissions } from "../grading.js";
import { ar, errorMessage, esc, go, spinner, toast } from "../ui.js";
import { STRICTNESS } from "../gemini-grade.js";
import { videoRule, videoWeight } from "../video-watch.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, settings] = await Promise.all([loadCourses(true), loadSettings(true)]);
  // أرقام حيّة لبطاقات الأقسام (لا تمنع عرض الصفحة إن تعذّر أحدها)
  const [usersR, subsR, issuedR] = await Promise.allSettled([loadAllUsers(), loadSubmissions(), loadIssued()]);
  const users = usersR.status === "fulfilled" ? usersR.value : null;
  const subs = subsR.status === "fulfilled" ? subsR.value : null;
  const pending = subs?.filter((x) => x.status === "submitted").length ?? null;
  const flagged = subs?.filter((x) => x.flagged && !x.reviewed).length ?? 0;
  const graded = subs?.filter((x) => x.status === "graded") || [];
  const avg = graded.length ? Math.round(graded.reduce((a, x) => a + (Number(x.pct) || 0), 0) / graded.length) : null;
  const live = courses.filter((c) => !c.comingSoon);
  const allTasks = live.flatMap((c) => (c.lessons || []).flatMap((l) => (l.tasks || []).map((t) => taskKey(c.id, l.id, t.id))));
  const activeTasks = live.reduce((n, c) => n + (c.lessons || []).reduce((m, l) => m + lessonTasks(settings, c.id, l).length, 0), 0);
  const learners = users ? users.filter((u) => !u.banned).length : null;
  const num = (v) => (v == null ? "—" : ar(v));
  const { delayH, maxSub } = gradingPolicy(settings);
  const delayMode = delayH === 0 ? "0" : delayH === 12 ? "12" : "custom";
  const limitMode = [0, 1, 2].includes(maxSub) ? String(maxSub) : "custom";

  const tile = (href, ico, title, desc, stat, note = "", alert = false) => `
    <a class="admin-tile ${alert ? "alert" : ""}" ${href.startsWith("#/") ? `href="${href}"` : `href="#/admin" data-scroll="${href.slice(1)}"`}>
      <span class="tile-icon">${icon(ico)}</span>
      <span class="tile-body"><b>${title}</b><span class="muted small">${desc}</span></span>
      <span class="tile-stat"><b>${stat}</b>${note ? `<span>${note}</span>` : ""}</span>
    </a>`;

  el.innerHTML = `
    <header class="admin-head">
      <h1 class="page-title">${icon("wrench")} لوحة التحكم</h1>
      <p class="muted small">إصدار المنصة المنشور: <b dir="ltr">${esc(__BUILD__.sha)}</b> · بُني في ${esc(new Date(__BUILD__.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }))}</p>
    </header>
    <div id="board" class="board"></div>
    <h2 class="section-title">أقسام الإدارة</h2>
    <nav class="admin-tiles" aria-label="أقسام الإدارة">
      ${tile("#/admin/users", "users", "المستخدمون", "إضافة واستيراد، وخيارات الدخول، والحظر", num(learners), "متدرباً")}
      ${tile("#/admin/groups", "puzzle", "المجموعات", "إعدادات خاصة لكل مجموعة، والمنضمون الجدد، والإتاحة", num(Object.keys(settings.groups || {}).length), "مجموعة")}
      ${tile("#/admin/grading", "circle-check", "تصحيح المهام", "المصحّح الآلي، والمراجعة، والتصحيح الفوري", num(pending), flagged ? `بانتظار التصحيح · 🚩 ${ar(flagged)} للمراجعة` : "بانتظار التصحيح", Boolean(pending || flagged))}
      ${tile("#/admin/grades", "clipboard-list", "درجات المهام", "درجة كل متدرب في كل مهمة، وتصدير Excel", avg == null ? "—" : `${ar(avg)}٪`, "متوسط الدرجات")}
      ${tile("#/admin/reports", "chart-column", "التقارير", "التقدّم والنشاط والمهارات المنجزة بالرسوم", num(graded.length), "مهمة مصحّحة")}
      ${tile("#/admin/tasks", "pin", "إدارة المهام", "حذف مهمة عن المتعلمين أو استرجاعها", `${ar(activeTasks)}/${ar(allTasks.length)}`, "مهمة فعّالة")}
      ${tile("#skills", "library", "المهارات", "محتوى المهارات وتعديلها", num(live.length), "مهارة")}
      ${tile("#settings-form", "settings", "الإعدادات", "شروط الانتقال، والتصحيح، ومرات التسليم، والفيديوهات", `${ar(settings.passScore)}٪`, "نسبة النجاح")}
      ${tile("#announce", "megaphone", "الإعلانات", "رسالة تصل كل متدرب في «ما الجديد»", "+", "إعلان جديد")}
    </nav>

    <form id="settings-form" class="settings-form">
      <h2 class="section-title">${icon("settings")} الإعدادات</h2>
      <div class="settings-grid">
        <section class="card setting-card">
          <h3>${icon("compass")} الانتقال بين المهارات</h3>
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
          <p class="setting-label">📝 حجم المهام المطلوبة</p>
          <div class="option-list" role="radiogroup" aria-label="حجم المهام">${[
            ["full", "تفصيلية (كما هي الآن)", "مهمة لكل درس: ٥٨ مهمة"],
            ["medium", "متوسطة", "مهمتان من كل مهارة: ٣٢ مهمة"],
            ["essential", "الحد الأدنى", "مهمة أساسية واحدة لكل مهارة: ١٦ مهمة، فيقل التصحيح الآلي"],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="taskMode" value="${k}" ${(settings.taskMode || "full") === k ? "checked" : ""} /><span><b>${label}</b><small>${hint}</small></span></label>`)
            .join("")}</div>
          <p class="muted small">في «متوسطة» و«الحد الأدنى» تختفي بقية المهام عن المتعلمين ولا تُشترط ولا تدخل في الدرجة النهائية، وتبقى درجات ما سلّموه منها محفوظة. ويمكن الرجوع إلى «تفصيلية» في أي وقت.</p>
        </section>

        <section class="card setting-card">
          <h3>${icon("sliders-horizontal")} التشديد في تصحيح المهام</h3>
          <div class="option-list" role="radiogroup" aria-label="مقدار التشديد">${Object.entries(STRICTNESS)
            .map(([k, v]) => `<label class="opt"><input type="radio" name="strictness" value="${k}" ${(settings.strictness || "hard") === k ? "checked" : ""} /><span><b>${v.label}</b><small>${esc(v.hint)}</small></span></label>`)
            .join("")}</div>
          <p class="muted small" id="strict-hint" hidden>${esc((STRICTNESS[settings.strictness] || STRICTNESS.hard).hint)}</p>
          <p class="muted small">يُطبَّق على كل تصحيح جديد، ويمكن إعادة تصحيح السابق من «تصحيح المهام».</p>
        </section>

        <section class="card setting-card" id="grading-time">
          <h3>${icon("clock")} موعد التصحيح الآلي</h3>
          <div class="option-list" role="radiogroup" aria-label="موعد التصحيح">${[
            ["0", "تصحيح فوري", "تظهر الدرجة خلال ثوانٍ من التسليم"],
            ["12", "بعد ١٢ ساعة", "مهلة مراجعة: يعدّل المتعلم تسليمه، ثم يُصحَّح آخر تعديل مرة واحدة"],
            ["custom", "بعد عدد ساعات تختاره", "المهلة نفسها بالمدة التي تحدّدها"],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="delayMode" value="${k}" ${delayMode === k ? "checked" : ""} /><span><b>${label}</b><small>${hint}</small></span></label>`)
            .join("")}</div>
          <label class="field" id="delay-hours" ${delayMode === "custom" ? "" : "hidden"}>عدد الساعات (١–١٦٨)
            <input type="number" name="delayHours" min="1" max="168" value="${delayH && delayMode === "custom" ? delayH : 24}" />
          </label>
          <p class="muted small">تُحسب المهلة من أول تسليم للمهمة. بعد التصحيح لا يُعدَّل التسليم؛ وإعادة التسليم بعده تخضع لعدد المرات المسموح بها.</p>
        </section>

        <section class="card setting-card" id="submit-limit">
          <h3>${icon("repeat")} عدد مرات تسليم المهمة</h3>
          <div class="option-list" role="radiogroup" aria-label="عدد مرات التسليم">${[
            ["0", "غير محدود", "يعيد المتعلم المهمة حتى يتقنها، ويُصحَّح كل تسليم"],
            ["1", "مرة واحدة", "تسليم واحد يُصحَّح، ولا إعادة بعده"],
            ["2", "مرتان", "تسليم، ثم إعادة واحدة بعد مراجعة المهارة"],
            ["custom", "عدد تختاره", ""],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="limitMode" value="${k}" ${limitMode === k ? "checked" : ""} /><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ""}</span></label>`)
            .join("")}</div>
          <label class="field" id="limit-count" ${limitMode === "custom" ? "" : "hidden"}>عدد المرات (١–٢٠)
            <input type="number" name="maxSubmissions" min="1" max="20" value="${limitMode === "custom" ? maxSub : 3}" />
          </label>
          <p class="muted small">تُحسب المرة حين يُصحَّح التسليم؛ والتعديل خلال مهلة التصحيح لا يُعدّ مرة جديدة.</p>
        </section>

        <section class="card setting-card" id="videos-setting">
          <h3>${icon("clapperboard")} مشاهدة الفيديوهات</h3>
          <p class="setting-label">إكمال المشاهدة شرطٌ</p>
          <div class="option-list" role="radiogroup" aria-label="شرط المشاهدة">${[
            ["off", "ليست شرطاً", "يتنقّل المتعلم بين المهام والمهارات دون شرط مشاهدة"],
            ["task", "قبل تسليم مهمة الدرس", "لا يظهر نموذج التسليم حتى يشاهد فيديوهات المهارة وفيديوهات الدرس كاملة"],
            ["skill", "لفتح المهارة التالية", "لا تُفتح المهارة التالية حتى يشاهد كل فيديوهات المهارة ودروسها"],
            ["both", "الاثنان معاً", "قبل تسليم كل مهمة، ولفتح المهارة التالية"],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="requireVideos" value="${k}" ${videoRule(settings) === k ? "checked" : ""} /><span><b>${label}</b><small>${hint}</small></span></label>`)
            .join("")}</div>
          <label class="check"><input type="checkbox" name="videoCriterion" ${videoWeight(settings) ? "checked" : ""} /> مشاهدة الفيديوهات معيارٌ في درجة المهمة</label>
          <label class="field" id="video-weight" ${videoWeight(settings) ? "" : "hidden"}>وزنها من درجة المهمة (٪، من ٥ إلى ٥٠)
            <input type="number" name="videoWeight" min="5" max="50" value="${videoWeight(settings) || 10}" />
          </label>
          <p class="setting-label">⭐ تقييم المنصة</p>
          <p class="muted small">يظهر التقييم للمتدرب تلقائياً بعد اجتيازه أكثر من نصف المهارات، ويُرسل مرة واحدة.</p>
          <label class="check"><input type="checkbox" name="ratingRequired" ${settings.ratingRequired === true ? "checked" : ""} /> التقييم إلزامي: بعد اجتياز نصف المهارات تُقفل المنصة عن المتدرب حتى يرسل تقييمه (ولكل مجموعة أن تغيّر ذلك)</label>
          <label class="check"><input type="checkbox" name="ratingForCert" ${settings.ratingForCert === true ? "checked" : ""} /> لا يحصل المتدرب على الشهادة إلا بعد تقييم المنصة</label>
          <label class="check"><input type="checkbox" name="allowDownload" ${settings.allowDownload !== false ? "checked" : ""} /> السماح للمتعلمين بتنزيل الفيديوهات (زر «⬇ تنزيل» تحت كل فيديو، للمشاهدة دون إنترنت)</label>
          <label class="check"><input type="checkbox" name="allowHd" ${settings.allowHd === true ? "checked" : ""} /> إتاحة الجودة «🎞️ عالية» للمتعلمين</label>
          <p class="muted small">موقوفة افتراضياً، فيشاهد المتعلمون «⚡ خفيفة» أو «🎧 صوت فقط». الفيديو العالي وحده يُحمَّل من Firebase، ونحو ٢٠ مشاهدة منه قد تستنفد حصة التنزيل المجانية ليوم كامل، فيتوقف الرابط الأصلي حتى اليوم التالي. ولا تتوفّر الجودة العالية على الرابط الاحتياطي.</p>
          <p class="muted small">الفيديو المنزَّل ملف عادي على جهاز المتعلم يمكنه مشاركته مع غيره. إيقاف التنزيل يخفي الزر، لكنه لا يمنع مَن يعرف الطرق التقنية من حفظ الفيديو.</p>
          <p class="muted small">يُحسب الفيديو مكتملاً حين يشاهد المتعلم ٩٠٪ منه فعلاً (التقديم لا يُحسب). تُقاس فيديوهات المنصة فقط، لا روابط YouTube. معيار الدرجة يُطبَّق على كل تصحيح جديد، وفي التصحيح الفوري بعد تحديث <code>Code.gs</code>.</p>
        </section>

        <section class="card setting-card" id="results-view">
          <h3>${icon("eye")} ما يراه المتعلم من نتيجته</h3>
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

    <section class="card" id="announce">
      <h2>${icon("megaphone")} إعلان للمتدربين («ما الجديد»)</h2>
      <p class="muted small">يظهر لكل متدرب في نافذة عند فتح المنصة، وفي صفحة «ما الجديد» مع جرس بعدد الجديد. المهارات والدروس والفيديوهات الجديدة أو المحدَّثة تُعلَن تلقائياً مع كل نشر؛ استخدم هذا النموذج لما تريد قوله بنفسك.</p>
      <form id="announce-form" class="form">
        <label class="field">العنوان<input name="title" maxlength="80" required placeholder="مثال: فيديو جديد في درس Gemini" /></label>
        <label class="field">النص<textarea name="text" rows="3" maxlength="600" required placeholder="ما الذي تغيّر؟ وأين يجده المتدرب؟"></textarea></label>
        <label class="field">رابط داخل المنصة (اختياري)<input name="link" maxlength="200" dir="ltr" placeholder="#/course/skill-04" /></label>
        <p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">📣 انشر الإعلان</button>
      </form>
      <h3>الإعلانات الحالية</h3>
      <ul class="upd-admin" id="announce-list"><li class="muted">…</li></ul>
    </section>

    <section class="card" id="skills">
      <div class="row wrap between"><h2>${icon("library")} المهارات</h2><a class="btn primary small" href="#/admin/course/new">+ مهارة جديدة</a></div>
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
      <h2>${icon("sparkles")} أنشئ مسودة دورة بالذكاء الاصطناعي</h2>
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

  // إعلانات «ما الجديد»
  const annList = el.querySelector("#announce-list");
  const builtinIds = new Set(BUILTIN.map((u) => u.id));
  const paintAnn = async () => {
    const list = await loadUpdates(true);
    annList.innerHTML = list
      .map(
        (u) => `<li><span>${esc(u.icon || "📣")}</span> <b>${esc(u.title)}</b> <span class="muted small">${esc(new Date(u.date).toLocaleDateString("ar-EG"))}${
          builtinIds.has(u.id) ? " · من تحديثات المنصة" : u.auto ? " · تلقائي من النشر" : ""
        }</span>${u.posted ? ` <button class="btn ghost small" data-del="${esc(u.id)}" type="button">حذف</button>` : ""}</li>`,
      )
      .join("");
  };
  paintAnn().catch(() => (annList.innerHTML = `<li class="muted">تعذّر التحميل.</li>`));
  annList.addEventListener("click", async (e) => {
    const id = e.target.dataset?.del;
    if (!id || !confirm("حذف هذا الإعلان؟")) return;
    await deleteDoc(doc(db, "announcements", id)).catch((err) => toast(errorMessage(err), "error"));
    paintAnn();
  });
  el.querySelector("#announce-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = f.querySelector(".form-error");
    const title = f.title.value.trim();
    const text = f.text.value.trim();
    const link = f.link.value.trim();
    if (title.length < 4 || text.length < 10) return (err.textContent = "اكتب عنواناً ونصاً واضحين.");
    if (link && !/^#\/[\w\-/]*$/.test(link)) return (err.textContent = "الرابط يجب أن يكون داخل المنصة ويبدأ بـ #/ ، مثل #/course/skill-04");
    err.textContent = "";
    try {
      await addDoc(collection(db, "announcements"), { title, text, link, icon: "📣", date: new Date().toISOString(), createdAt: serverTimestamp() });
      f.reset();
      toast("نُشر الإعلان، وسيظهر للمتدربين عند فتح المنصة", "success");
      paintAnn();
    } catch (er) {
      err.textContent = errorMessage(er);
    }
  });

  // بطاقة «المهارات» تنزل إلى قائمتها في الصفحة نفسها (دون تغيير العنوان)
  mountBoard(el.querySelector("#board"), { users, subs, courses, platform: settings, issued: issuedR.value || null });
  el.querySelectorAll("[data-scroll]").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      el.querySelector(`#${a.dataset.scroll}`)?.scrollIntoView({ behavior: motionOn() ? "smooth" : "auto", block: "start" });
    }),
  );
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
  const syncPolicy = () => {
    el.querySelector("#delay-hours").hidden = sForm.delayMode.value !== "custom";
    el.querySelector("#limit-count").hidden = sForm.limitMode.value !== "custom";
  };
  sForm.querySelectorAll("input[name=delayMode], input[name=limitMode]").forEach((r) => r.addEventListener("change", syncPolicy));
  sForm.videoCriterion.addEventListener("change", () => (el.querySelector("#video-weight").hidden = !sForm.videoCriterion.checked));
  sForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const dm = sForm.delayMode.value;
    const gradeDelayHours = dm === "custom" ? Math.min(168, Math.max(1, Math.round(Number(sForm.delayHours.value) || 12))) : Number(dm) || 0;
    const lm = sForm.limitMode.value;
    const maxSubmissions = lm === "custom" ? Math.min(20, Math.max(1, Math.round(Number(sForm.maxSubmissions.value) || 1))) : Number(lm) || 0;
    const passScore = Math.min(100, Math.max(1, Number(sForm.passScore.value) || 70));
    const requireVideos = sForm.requireVideos.value || "off";
    const videoWeightNew = sForm.videoCriterion.checked ? Math.min(50, Math.max(5, Math.round(Number(sForm.videoWeight.value) || 10))) : 0;
    try {
      const results = Object.fromEntries(["total", "pass", "criteria", "reasons", "feedback"].map((k) => [k, sForm[`rv-${k}`].checked]));
      await setDoc(
        doc(db, "settings", "platform"),
        { passScore, sequential: sForm.sequential.checked, requireTasks: sForm.requireTasks.value || "graded", taskMode: sForm.taskMode.value || "full", strictness: sForm.strictness.value || "hard", results, gradeDelayHours, maxSubmissions, requireVideos, videoWeight: videoWeightNew, allowDownload: sForm.allowDownload.checked, allowHd: sForm.allowHd.checked, ratingRequired: sForm.ratingRequired.checked, ratingForCert: sForm.ratingForCert.checked },
        { merge: true },
      );
      // تغيّر شيء من نظام التدريب: إعلان تلقائي للمتعلمين في «ما الجديد» يشرح الجديد
      const old = gradingPolicy(settings);
      const strictNew = sForm.strictness.value || "hard";
      const reqNew = sForm.requireTasks.value || "graded";
      const times = (n) => (n === 1 ? "مرة واحدة" : n === 2 ? "مرتين" : `${n} مرات`);
      const changes = [
        old.delayH !== gradeDelayHours &&
          (gradeDelayHours ? `• التصحيح بعد ${gradeDelayHours} ساعة من التسليم: لك خلالها أن تراجع مهمتك وتعدّلها، ثم يُصحَّح آخر تعديل مرة واحدة.` : "• التصحيح صار فورياً: تظهر الدرجة خلال ثوانٍ من التسليم."),
        old.maxSub !== maxSubmissions &&
          (maxSubmissions ? `• يُسمح بتسليم كل مهمة ${times(maxSubmissions)}، فراجع المهارة جيداً قبل التسليم.` : "• عدد مرات التسليم صار غير محدود: أعد المهمة حتى تتقنها."),
        (settings.strictness || "hard") !== strictNew && `• مستوى التشديد في التصحيح: ${STRICTNESS[strictNew].label} (${STRICTNESS[strictNew].hint}).`,
        Number(settings.passScore ?? 70) !== passScore && `• نسبة النجاح في الاختبار البعدي: ${passScore}٪.`,
        (settings.sequential !== false) !== sForm.sequential.checked && (sForm.sequential.checked ? "• الانتقال بين المهارات صار بالتسلسل: تُفتح المهارة بعد إتمام التي قبلها." : "• المهارات كلها مفتوحة الآن دون تسلسل."),
        (settings.requireTasks || "graded") !== reqNew && `• شرط المهام لإتمام المهارة: ${{ off: "لا شرط غير الاختبار البعدي", graded: "تسليم كل المهام وتصحيحها", passed: "اجتياز كل المهام" }[reqNew]}.`,
        (settings.taskMode || "full") !== (sForm.taskMode.value || "full") &&
          ({ essential: "• المهام المطلوبة صارت مهمة أساسية واحدة لكل مهارة؛ تجدها في صفحة كل مهارة.", medium: "• المهام المطلوبة صارت مهمتين من كل مهارة؛ تجدهما في صفحة كل مهارة." }[sForm.taskMode.value] || "• المهام المطلوبة صارت تفصيلية: مهمة لكل درس."),
        videoRule(settings) !== requireVideos &&
          `• مشاهدة الفيديوهات كاملة: ${{ off: "لم تعد شرطاً", task: "صارت شرطاً قبل تسليم مهمة كل درس", skill: "صارت شرطاً لفتح المهارة التالية", both: "صارت شرطاً قبل تسليم مهمة كل درس ولفتح المهارة التالية" }[requireVideos]}.`,
        (settings.allowDownload !== false) !== sForm.allowDownload.checked &&
          (sForm.allowDownload.checked ? "• صار بإمكانك تنزيل الفيديوهات لمشاهدتها دون إنترنت (زر «⬇ تنزيل» تحت كل فيديو)." : "• أُوقف تنزيل الفيديوهات؛ شاهدها على المنصة، واختر «⚡ خفيفة» أو «🎧 صوت فقط» إن كان الإنترنت ضعيفاً."),
        (settings.allowHd === true) !== sForm.allowHd.checked &&
          (sForm.allowHd.checked ? "• صار بإمكانك اختيار الجودة «🎞️ عالية» تحت كل فيديو (تحتاج إنترنت جيداً)." : "• أُوقفت الجودة العالية للفيديوهات، وتبقى «⚡ خفيفة» و«🎧 صوت فقط»."),
        (settings.ratingRequired === true) !== sForm.ratingRequired.checked && sForm.ratingRequired.checked &&
          "• صار تقييم المنصة مطلوباً: افتح «⭐ تقييم المنصة» وأرسل رأيك في دقيقتين، ثم تتابع التدريب.",
        (settings.ratingForCert === true) !== sForm.ratingForCert.checked && sForm.ratingForCert.checked &&
          "• تُتاح شهادة الإنجاز بعد إرسال تقييم المنصة من «⭐ تقييم المنصة».",
        videoWeight(settings) !== videoWeightNew &&
          (videoWeightNew ? `• مشاهدة الفيديوهات صارت معياراً في التصحيح: ${videoWeightNew}٪ من درجة كل مهمة جديدة.` : "• مشاهدة الفيديوهات لم تعد معياراً في درجة المهام."),
      ].filter(Boolean);
      if (changes.length) {
        await addDoc(collection(db, "announcements"), {
          title: "تحديث في نظام التدريب",
          text: changes.join("\n"),
          link: "#/rules", icon: "📋", date: new Date().toISOString(), auto: true, createdAt: serverTimestamp(),
        }).catch(() => {});
        Object.assign(settings, { gradeDelayHours, maxSubmissions, strictness: strictNew, passScore, sequential: sForm.sequential.checked, requireTasks: reqNew, taskMode: sForm.taskMode.value || "full", requireVideos, videoWeight: videoWeightNew, allowDownload: sForm.allowDownload.checked, allowHd: sForm.allowHd.checked, ratingRequired: sForm.ratingRequired.checked, ratingForCert: sForm.ratingForCert.checked });
      }
      await loadSettings(true);
      toast(`حُفظت الإعدادات: نسبة النجاح ${ar(passScore)}% · ${gradeDelayHours ? `التصحيح بعد ${ar(gradeDelayHours)} ساعة` : "تصحيح فوري"} · ${maxSubmissions ? `${ar(maxSubmissions)} مرة للتسليم` : "تسليم غير محدود"}`, "success");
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
