// إعدادات المنصة (الإدارة): أقسام مغلقة عند الدخول، وفي عنوان كل قسم قيمته الحالية، فلا يُفتح إلا ما يُراد تغييره.
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { STRICTNESS } from "../gemini-grade.js";
import { isOptional } from "../engine.js";
import { icon } from "../icons.js";
import { gradingPolicy, loadCourses, loadSettings, resultView } from "../store.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { videoRule, videoWeight } from "../video-watch.js";

const fold = (id, ico, title) => `<details class="card set-fold" id="set-${id}"><summary><span class="tile-icon">${icon(ico)}</span><span class="set-t"><b>${title}</b><small data-now="${id}"></small></span></summary><div class="setting-card">`;

/** القيمة الحالية لكل قسم، تُقرأ من النموذج نفسه فتتغيّر مع كل اختيار. */
const MAIL_KINDS = [
  ["graded", "عند تصحيح مهمة"],
  ["deadline", "قبل انتهاء التدريب بثلاثة أيام، ثم قبله بيوم"],
  ["idle", "عند الانقطاع سبعة أيام"],
  ["cert", "عند اعتماد الشهادة"],
];
/** قيم قسم البريد في النموذج. */
const mailOf = (f) => ({ on: f.mailOn.checked, ...Object.fromEntries(MAIL_KINDS.map(([k]) => [k, f[`mail-${k}`].checked])) });

function summaries(f) {
  const pick = (name) => f.querySelector(`input[name="${name}"]:checked`)?.closest("label").querySelector("b")?.textContent || "";
  const shown = ["total", "pass", "criteria", "reasons", "feedback"].filter((k) => f[`rv-${k}`].checked).length;
  return {
    nav: `النجاح من ${ar(Number(f.passScore.value) || 0)}٪ · ${f.sequential.checked ? "متسلسل" : "كل المهارات مفتوحة"} · المهام: ${pick("requireTasks")}`,
    size: pick("taskMode"),
    limit: f.limitMode.value === "custom" ? `${ar(Number(f.maxSubmissions.value) || 1)} مرات` : pick("limitMode"),
    strict: pick("strictness"),
    when: f.delayMode.value === "custom" ? `بعد ${ar(Number(f.delayHours.value) || 1)} ساعة` : pick("delayMode"),
    results: shown === 5 ? "يرى كل شيء" : `يرى ${ar(shown)} من ${ar(5)} عناصر`,
    videos: `الشرط: ${pick("requireVideos")} · الجودة العالية ${f.allowHd.checked ? "متاحة" : "موقوفة"} · التنزيل ${f.allowDownload.checked ? "مسموح" : "موقوف"}`,
    mail: f.mailOn.checked ? `مفعّلة · ${ar(MAIL_KINDS.filter(([k]) => f[`mail-${k}`].checked).length)} من ${ar(4)} أنواع` : "موقوفة",
    rating: [f.ratingRequired.checked ? "إلزامي" : "اختياري", f.ratingForCert.checked ? "شرط للشهادة" : "", f.autoCerts.checked ? "الشهادات تُعتمد تلقائياً" : "الشهادات بعد مراجعتك"].filter(Boolean).join(" · "),
  };
}

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, settings] = await Promise.all([loadCourses(true), loadSettings(true)]);
  const allTasks = courses.filter((c) => !c.comingSoon).reduce((n, c) => n + (c.lessons || []).reduce((m, l) => m + (isOptional(settings, c.id, l) ? 0 : l.tasks?.length || 0), 0), 0);
  const mail = settings.mail || {};
  const { delayH, maxSub } = gradingPolicy(settings);
  const delayMode = delayH === 0 ? "0" : delayH === 12 ? "12" : "custom";
  const limitMode = [0, 1, 2].includes(maxSub) ? String(maxSub) : "custom";

  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <h1 class="page-title">${icon("settings")} الإعدادات</h1>
    <p class="muted">اضغط على القسم الذي تريد تغييره. تحت كل عنوان قيمته الحالية.</p>
    <form id="settings-form" class="settings-form">
      <h2 class="set-group">المهارات والمهام</h2>
        ${fold("nav", "compass", "الانتقال بين المهارات")}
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
        </div></details>
        ${fold("size", "pin", "حجم المهام المطلوبة")}
          <div class="option-list" role="radiogroup" aria-label="حجم المهام">${[
            ["full", "تفصيلية (كما هي الآن)", "مهمة لكل درس: ${ar(allTasks)} مهمة"],
            ["medium", "متوسطة", "مهمتان من كل مهارة: ٣٢ مهمة"],
            ["essential", "الحد الأدنى", "مهمة أساسية واحدة لكل مهارة: ١٦ مهمة، فيقل التصحيح الآلي"],
          ]
            .map(([k, label, hint]) => `<label class="opt"><input type="radio" name="taskMode" value="${k}" ${(settings.taskMode || "full") === k ? "checked" : ""} /><span><b>${label}</b><small>${hint}</small></span></label>`)
            .join("")}</div>
          <p class="muted small">في «متوسطة» و«الحد الأدنى» تختفي بقية المهام عن المتعلمين ولا تُشترط ولا تدخل في الدرجة النهائية، وتبقى درجات ما سلّموه منها محفوظة. ويمكن الرجوع إلى «تفصيلية» في أي وقت.</p>
        </div></details>
        ${fold("limit", "repeat", "عدد مرات تسليم المهمة")}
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
        </div></details>
      <h2 class="set-group">التصحيح والنتائج</h2>
        ${fold("strict", "sliders-horizontal", "التشديد في تصحيح المهام")}
          <div class="option-list" role="radiogroup" aria-label="مقدار التشديد">${Object.entries(STRICTNESS)
            .map(([k, v]) => `<label class="opt"><input type="radio" name="strictness" value="${k}" ${(settings.strictness || "hard") === k ? "checked" : ""} /><span><b>${v.label}</b><small>${esc(v.hint)}</small></span></label>`)
            .join("")}</div>
          <p class="muted small" id="strict-hint" hidden>${esc((STRICTNESS[settings.strictness] || STRICTNESS.hard).hint)}</p>
          <p class="muted small">يُطبَّق على كل تصحيح جديد، ويمكن إعادة تصحيح السابق من «تصحيح المهام».</p>
        </div></details>
        ${fold("when", "clock", "موعد التصحيح الآلي")}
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
        </div></details>
        ${fold("results", "eye", "ما يراه المتعلم من نتيجته")}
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
        </div></details>
      <h2 class="set-group">الفيديوهات والتقييم</h2>
        ${fold("videos", "clapperboard", "مشاهدة الفيديوهات وجودتها")}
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
          <p class="setting-label">الجودة والتنزيل</p>
          <label class="check"><input type="checkbox" name="allowDownload" ${settings.allowDownload !== false ? "checked" : ""} /> السماح للمتعلمين بتنزيل الفيديوهات (زر «⬇ تنزيل» تحت كل فيديو، للمشاهدة دون إنترنت)</label>
          <label class="check"><input type="checkbox" name="allowHd" ${settings.allowHd === true ? "checked" : ""} /> إتاحة الجودة «🎞️ عالية» للمتعلمين</label>
          <p class="muted small">موقوفة افتراضياً، فيشاهد المتعلمون «⚡ خفيفة» أو «🎧 صوت فقط». الفيديو العالي وحده يُحمَّل من Firebase، ونحو ٢٠ مشاهدة منه قد تستنفد حصة التنزيل المجانية ليوم كامل، فتتوقف الجودة العالية والموقع الاحتياطي حتى اليوم التالي. أما الرابط الأساسي فيبقى يعمل.</p>
          <p class="muted small">الفيديو المنزَّل ملف عادي على جهاز المتعلم يمكنه مشاركته مع غيره. إيقاف التنزيل يخفي الزر، لكنه لا يمنع مَن يعرف الطرق التقنية من حفظ الفيديو.</p>
          <p class="muted small">يُحسب الفيديو مكتملاً حين يشاهد المتعلم ٩٠٪ منه فعلاً (التقديم لا يُحسب). تُقاس فيديوهات المنصة فقط، لا روابط YouTube. معيار الدرجة يُطبَّق على كل تصحيح جديد، وفي التصحيح الفوري بعد تحديث <code>Code.gs</code>.</p>
        </div></details>
        ${fold("rating", "star", "تقييم المنصة والشهادة")}
          <p class="muted small">يظهر التقييم للمتدرب تلقائياً بعد اجتيازه أكثر من نصف المهارات، ويُرسل مرة واحدة.</p>
          <label class="check"><input type="checkbox" name="ratingRequired" ${settings.ratingRequired === true ? "checked" : ""} /> التقييم إلزامي: بعد اجتياز نصف المهارات تُقفل المنصة عن المتدرب حتى يرسل تقييمه (ولكل مجموعة أن تغيّر ذلك)</label>
          <label class="check"><input type="checkbox" name="ratingForCert" ${settings.ratingForCert === true ? "checked" : ""} /> لا يحصل المتدرب على الشهادة إلا بعد تقييم المنصة</label>
          <p class="setting-label">🎓 اعتماد الشهادات</p>
          <label class="check"><input type="checkbox" name="autoCerts" ${settings.autoCerts === true ? "checked" : ""} /> اعتماد شهادة كل من يُتمّ البرنامج تلقائياً، دون مراجعتي</label>
          <p class="muted small">موقوف افتراضياً: تراجع الأسماء من <a href="#/admin/reports/certs">التقارير</a> ثم تعتمدها. ويظهر عدد من ينتظرون في لوحة التحكم.</p>
        </div></details>
        ${fold("mail", "bell", "تنبيهات البريد")}
          <p class="muted small" id="mail-state">…</p>
          <label class="check"><input type="checkbox" name="mailOn" ${mail.on !== false ? "checked" : ""} /> إرسال التنبيهات إلى بريد المتدربين بالعربية</label>
          <p class="setting-label">متى تُرسل؟</p>
          ${MAIL_KINDS.map(([k, t]) => `<label class="check"><input type="checkbox" name="mail-${k}" ${mail[k] !== false ? "checked" : ""} /> ${t}</label>`).join("")}
          <p class="muted small">تُجمع تنبيهات المتدرب في رسالة واحدة تُرسل مرة يومياً نحو الخامسة مساءً. ولكل متدرب أن يوقفها من ملفه الشخصي. الزوار والحسابات الموقوفة لا يصلهم شيء.</p>
        </div></details>
      <div class="settings-save"><button class="btn primary" type="submit">💾 حفظ الإعدادات</button><span class="muted small" id="set-state" role="status">لا تغييرات بعد.</span></div>
    </form>`;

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
        { passScore, sequential: sForm.sequential.checked, requireTasks: sForm.requireTasks.value || "graded", taskMode: sForm.taskMode.value || "full", strictness: sForm.strictness.value || "hard", results, gradeDelayHours, maxSubmissions, mail: mailOf(sForm), requireVideos, videoWeight: videoWeightNew, allowDownload: sForm.allowDownload.checked, allowHd: sForm.allowHd.checked, ratingRequired: sForm.ratingRequired.checked, ratingForCert: sForm.ratingForCert.checked, autoCerts: sForm.autoCerts.checked },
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
        Object.assign(settings, { gradeDelayHours, maxSubmissions, strictness: strictNew, passScore, sequential: sForm.sequential.checked, requireTasks: reqNew, taskMode: sForm.taskMode.value || "full", requireVideos, videoWeight: videoWeightNew, allowDownload: sForm.allowDownload.checked, allowHd: sForm.allowHd.checked, ratingRequired: sForm.ratingRequired.checked, ratingForCert: sForm.ratingForCert.checked, autoCerts: sForm.autoCerts.checked });
      }
      await loadSettings(true);
      stateEl.textContent = "✓ حُفظت، وتُطبَّق على كل المتعلمين الآن.";
      stateEl.classList.remove("dirty");
      toast(`حُفظت الإعدادات: نسبة النجاح ${ar(passScore)}% · ${gradeDelayHours ? `التصحيح بعد ${ar(gradeDelayHours)} ساعة` : "تصحيح فوري"} · ${maxSubmissions ? `${ar(maxSubmissions)} مرة للتسليم` : "تسليم غير محدود"}`, "success");
    } catch (err) {
      toast(errorMessage(err));
    }
  });

  // آخر جولة للبريد: يكتبها Mail.gs بعد كل تشغيل
  getDoc(doc(db, "settings", "mailStatus"))
    .then((d) => {
      const s = d.exists() ? d.data() : null;
      const box = el.querySelector("#mail-state");
      if (box) box.textContent = s ? `آخر تشغيل: ${new Date(s.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })} · أُرسلت ${ar(s.sent)} · تعذّرت ${ar(s.failed || 0)} · المتبقي من رصيد اليوم ${ar(s.left)}` : "لم تُسجَّل أي جولة إرسال بعد. إن شغّلت setupMail في Apps Script فالتنبيهات مفعّلة، وتظهر النتيجة هنا بعد أول جولة يومية (نحو الخامسة مساءً). وإن لم تشغّلها فأضف الملف Mail.gs وشغّلها مرة واحدة.";
    })
    .catch(() => {});

  const stateEl = el.querySelector("#set-state");
  const paintNow = () => Object.entries(summaries(sForm)).forEach(([k, v]) => (el.querySelector(`[data-now="${k}"]`).textContent = v));
  sForm.addEventListener("input", () => {
    paintNow();
    stateEl.textContent = "لديك تغييرات لم تُحفظ.";
    stateEl.classList.add("dirty");
  });
  // قيمة غير صالحة داخل قسم مغلق: يُفتح القسم ليظهر الخطأ
  sForm.addEventListener("invalid", (e) => (e.target.closest("details").open = true), true);
  paintNow();
}
