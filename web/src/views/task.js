import { icon } from "../icons.js";
import { electiveStatus } from "../electives.js";
import { XP, isOptional, lessonKey } from "../engine.js";
import { ref, uploadBytesResumable } from "firebase/storage";
import { FREE_PLAN, auth, callGradeSubmission, storage } from "../firebase.js";
import { addDoc, collection, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { POINTS, gradingPolicy, submissionState } from "../store.js";
import { db } from "../firebase.js";
import { findLesson, lessonTasks, loadCourses, loadPublicSettings, taskHidden, viewUid, loadSettings, resultView, saveProgress, serverAwardedXp, state, taskKey } from "../store.js";
import { blockedInViewAs } from "../viewas.js";
import { actsAsVisitor, visitorCard } from "../visitor.js";
import { taskNow } from "../required.js";
import { flush as flushVideos } from "../video-stats.js";
import { gapsHtml, loadWaiting, skillGaps } from "../skill-gaps.js";
import { taskVideos, videoWatch, videoWeight, videosBeforeTask } from "../video-watch.js";
import { backupDraft, clearDraft, enableDrop, showFileChip, enableTablePaste, loadDraft, saveDraft } from "../task-helpers.js";
import { DRAFT_V, TASK_FIELDS, composeFields, fieldKeys, migrateDraft } from "../task-fields.js";
import { bindExample, bindSelfCheck, copiesExample, exampleHtml, fairnessHtml, selfCheckHtml, uploadSpecHtml } from "../task-guide.js";
import { celebrateOnce, tasksProgress } from "../celebrate.js";
import { PDF_MAX_MB, checkPdf, submitWithPdf } from "../pdf-store.js";
import { scoresTable } from "../score-table.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { bindCopy, gradeResultHtml } from "./grade-result.js";

const TASK_XP = XP.task;
// الملفات التي يقبلها التصحيح الآلي (تطابق قواعد Storage والخادم)
const ACCEPT = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "image/png": "صورة",
  "image/jpeg": "صورة",
  "image/webp": "صورة",
  "text/plain": "نص",
  "text/markdown": "نص",
};
const MAX_MB = 10;
const drafts = new Map(); // مسودات المتدرب طوال الجلسة
// قالب خطة الفيديو (يظهر في خانة الخطة)
const PLAN_HINT = "الفكرة: ...\nالمشهد ١ (٠:٠٠–٠:١٥): ما يظهر ... · ما يُقال ...\nالمشهد ٢ (٠:١٥–٠:٤٠): ...\nالمشهد ٣ ...\nالأداة التي استخدمتها: ...";

export async function render(el, { courseId, lessonId, taskId }) {
  el.innerHTML = spinner();
  const { course, lesson } = await findLesson(courseId, lessonId);
  const settings = await loadSettings();
  const task = lesson?.tasks?.find((t) => t.id === taskId);
  if (!task || (!state.isAdmin && !lessonTasks(settings, courseId, lesson).some((t) => t.id === taskId))) {
    el.innerHTML = `<div class="card">لم نجد هذه المهمة. <a href="#/tasks">عودة إلى «مهامي»</a></div>`;
    return;
  }
  const key = taskKey(courseId, lessonId, taskId);
  const prev = state.progress.tasks?.[key];
  const isPrompt = task.type === "prompt";
  // واجبات تُسلَّم برابط (تصميم صورة، فيديو، ملف) تصحّحها لوحة المدرّب
  const isLink = ["image", "video", "file"].includes(task.type);
  const KIND = { written: "📝 تقرير مكتوب", prompt: "💬 أمر ونتيجته", image: "🖼️ تصميم صورة", video: "🎬 فيديو قصير", file: "📎 ملف" };
  // الخطة المجانية (أو واجب برابط): يُحفظ التسليم بانتظار تصحيح المدرّب
  const manual = FREE_PLAN || isLink;
  // طرق التسليم حسب النوع (بلا Google Drive):
  //   written: كتابة أو PDF · prompt: كتابة · image: رفع صورة · file: رفع PDF أو صورة، أو رابط مشاركة من الأداة · video: رابط YouTube
  const T = task.type || "written";
  // الأمر ونتيجته (مثل خطة درس بجدول): يمكن أيضاً رفع النتيجة PDF أو صورة، لأن الجداول لا تُنسخ جيداً
  // مهام استخدام أداة بعينها (task.evidence): لقطة شاشة من الأداة إلزامية مع الخانات، دليلاً على الاستخدام الفعلي
  const EV = task.evidence && (T === "written" || T === "prompt");
  const upAllow = T === "image" ? ["image"] : T === "file" ? ["pdf", "image", "audio"] : EV ? ["image", "pdf"] : T === "written" ? ["pdf"] : T === "prompt" ? ["pdf", "image"] : [];
  const modes = EV ? ["up"] : T === "image" ? ["up"] : T === "video" ? ["link"] : T === "file" ? ["up", "link"] : T === "written" || T === "prompt" ? ["text", "up"] : ["text"];
  const upLabel = EV ? "📸 لقطة الشاشة والخانات" : T === "image" ? "🖼️ أرفع الصورة" : T === "file" ? "📎 أرفع الملف مباشرة" : T === "prompt" ? "📄 أرفع النتيجة PDF أو صورة" : "📄 أرفع ملف PDF";
  const LABEL = { text: "✍️ أكتب هنا", up: upLabel, link: "▶️ رابط YouTube عام" };
  // خانات خاصة بالمهمة (تطابق «ما تسلّمه»)، وإلا الخانات العامة: الأمر الأول ثم التحسين
  const custom = T === "video" ? null : TASK_FIELDS[`${courseId}/${lessonId}`] || null;
  const fkeys = custom ? fieldKeys(custom) : [];
  const NUM = ["١", "٢", "٣", "٤", "٥", "٦"];
  const customFields = (withFile) => `${custom
    .map(
      (f, i) => `<label class="field">${custom.length > 1 ? `${NUM[i]}. ` : ""}${esc(f.label)}${f.opt ? ' <span class="muted small">(اختياري)</span>' : withFile && f.out ? ' <span class="muted small">(أو في الملف المرفوع)</span>' : ""}
        <textarea name="${fkeys[i]}" rows="${f.rows || 4}" maxlength="4000" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}></textarea></label>`,
    )
    .join("")}`;
  // الأمر قبل التحسين وبعده في خانتين منفصلتين، حتى يعرف المصحّح أيهما الأول وأيهما المحسّن
  const promptFields = (first = "١. الأمر الأول الذي كتبته") => custom ? customFields(first === true) : `
      <label class="field">${first === true ? "١. الأمر الأول الذي كتبته" : first}
        <textarea name="p1" rows="5" maxlength="4000" placeholder="الأمر كما كتبته أول مرة"></textarea>
      </label>
      <label class="field">٢. التحسين: الأمر بعد التحسين، أو طلب التحسين الذي أرسلته في المحادثة
        <textarea name="p2" rows="4" maxlength="4000" placeholder="مثال: «أعد صياغته لطلاب الصف الرابع، وأضف مثالاً من الحياة»"></textarea>
      </label>
      <p class="muted small">إن طلبت المهمة تحسين الأمر فاكتب التحسين في الخانة الثانية؛ وإلا فاتركها فارغة.</p>`;
  /** نموذج التسليم حسب نوع المهمة. */
  const manualForm = () => `<form class="card form" id="manual-form" novalidate>
      <h2>${icon("send")} سلّم مهمتك</h2>
      ${EV ? `<p class="evidence-note">📸 <b>لقطة الشاشة إلزامية:</b> ارفع لقطة شاشة (أو ملف PDF) من <b>${esc(task.evidence)}</b> تُظهر عملك وناتجه الفعلي، ثم املأ الخانات. التسليم دون دليل من الأداة نفسها لا ينال أكثر من نصف درجة معايير استخدامها.</p>` : ""}
      ${
        modes.length > 1
          ? `<div class="seg-toggle" role="radiogroup" aria-label="طريقة التسليم">${modes
              .map((m, i) => `<label><input type="radio" name="how" value="${m}" ${i ? "" : "checked"} /> ${LABEL[m]}</label>`)
              .join("")}</div>`
          : ""
      }
      ${
        modes.includes("up")
          ? `<div data-how="up" hidden>
              <label class="drop">
                <input type="file" name="pdf" accept="${upAllow.map((k) => ({ pdf: "application/pdf,.pdf", image: "image/*", audio: "audio/mpeg,.mp3,audio/wav,.wav" })[k]).join(",")}" />
                <span class="drop-icon" aria-hidden="true">${T === "image" ? "🖼️" : "📄"}</span>
                <span class="drop-text">${EV ? `اختر لقطة الشاشة من ${esc(task.evidence)} (صورة أو PDF)` : T === "image" ? "اختر الصورة" : T === "prompt" ? "اختر ملف PDF أو صورة لنتيجة الأداة" : upAllow.length > 1 ? "اختر ملف PDF أو صورة أو ملفاً صوتياً" : "اختر ملف PDF"}</span>
                <span class="drop-hint small">أو اسحب الملف وأفلته هنا</span>
                <span class="muted small">${[
                  upAllow.includes("pdf") ? `PDF حتى ${ar(PDF_MAX_MB)} ميغابايت` : "",
                  upAllow.includes("audio") ? `صوت MP3 حتى ${ar(PDF_MAX_MB)} ميغابايت` : "",
                  upAllow.includes("image") ? "الصورة تُصغَّر تلقائياً" : "",
                ].filter(Boolean).join(" · ")}</span>
              </label>
              ${T === "file" ? `<p class="muted small">عرض تقديمي أو مستند؟ احفظه بصيغة PDF (ملف ← حفظ باسم ← PDF) ثم ارفعه.</p>` : ""}
              ${T === "prompt" ? `<p class="muted small">نتيجة فيها جدول؟ من ChatGPT أو Gemini: انسخها إلى مستند Word أو Google Docs ثم احفظه PDF، أو التقط صورة للشاشة.</p>` : ""}
              <div class="file-chip" hidden></div>
              ${custom ? customFields(true) : T === "prompt" ? promptFields(true) : T === "image" ? promptFields("١. الأمر الذي كتبته لتوليد الصورة (إن استخدمت أداة ذكاء اصطناعي)") : ""}
              ${
                T === "prompt" || custom
                  ? ""
                  : `<label class="field">${T === "image" ? "وصف قصير لعملك (اختياري)" : "ملاحظة للمدرّب (اختيارية)"}
                <textarea name="note" rows="3" maxlength="2000" placeholder="${T === "image" ? "ماذا صمّمت؟ وبأي أداة؟ وما الذي عدّلته؟" : "مثلاً: الصف الذي طبّقت فيه"}"></textarea>
              </label>`
              }
            </div>`
          : ""
      }
      ${
        modes.includes("link")
          ? `<div data-how="link" hidden><label class="field">رابط الفيديو على YouTube
              <input name="link" type="url" dir="ltr" inputmode="url" placeholder="https://youtu.be/..." />
            </label>
            ${accessWarning(T)}
            ${
              T === "video"
                ? `<label class="field">📝 خطة العمل: المشاهد وما يُقال في كل مشهد
                    <textarea name="answer" rows="9" maxlength="8000" placeholder="${esc(PLAN_HINT)}"></textarea>
                  </label>
                  <p class="muted small">المصحّح الآلي يشاهد الفيديو ويقرأ خطتك هنا معاً، ومعيار «خطة المشاهد» يُقيَّم من هذه الخطة. يمكنك كتابتها، أو لصقها، أو إرفاقها ملفاً:</p>
                  <label class="drop small-drop"><input type="file" name="planfile" accept="application/pdf,.pdf,image/*" />
                    <span class="drop-text">📎 أرفق الخطة PDF أو صورة (اختياري)</span></label>
                  <div class="file-chip plan-chip" hidden></div>`
                : custom
                ? customFields(true)
                : `<label class="field">وصف قصير لعملك
                    <textarea name="answer" rows="4" maxlength="2000" placeholder="ماذا صنعت؟ وبأي أداة؟ وما الذي عدّلته؟"></textarea>
                  </label>`
            }</div>`
          : ""
      }
      ${
        modes.includes("text")
          ? `<div data-how="text" hidden>${
              custom
                ? customFields(false)
                : isPrompt
                ? promptFields()
                : `<label class="field">إجابتك (التقرير)<textarea name="answer" rows="12" maxlength="8000"></textarea></label>`
            }
            ${isPrompt && !custom ? `<label class="field">٣. نتيجة الأداة (الصقها كما ظهرت، بعد التحسين)<textarea name="output" rows="8" maxlength="8000"></textarea></label>` : ""}</div>`
          : ""
      }
      ${selfCheckHtml(task.rubric)}
      <p class="form-error" role="alert"></p>
      <button class="btn primary" type="submit">تسليم المهمة</button>
      <p class="muted small">يصحّح المصحّح الآلي مهمتك وفق المعايير أعلاه وحدها، وتظهر هنا درجة كل معيار من 100 وملاحظاته. وقد يستغرق ذلك بعض الوقت.</p>
    </form>`;

  el.innerHTML = `
    <a class="back" href="#/lesson/${esc(courseId)}/${esc(lessonId)}">→ ${esc(lesson.title)}</a>
    <section class="card">
      <p class="task-where"><span class="tag d2">المهارة ${ar(course.number ?? course.order)}</span> <span class="tag">الدرس ${ar(course.lessons.indexOf(lesson) + 1)} من ${ar(course.lessons.length)}</span> <span class="muted small">${KIND[task.type] || "📝 مهمة"}</span></p>
      <p class="muted small">${esc(course.title)} ← ${esc(lesson.title)}</p>
      <h1>${esc(task.title)}</h1>
      <div id="task-now"></div>
      <h2 class="small-h">المطلوب</h2>
      <p>${esc(task.instructions).replace(/\n/g, "<br>")}</p>
      ${task.deliver ? `<h2 class="small-h">ما تسلّمه</h2><p>${esc(task.deliver).replace(/\n/g, "<br>")}</p>` : ""}
      ${uploadSpecHtml(task)}
      ${exampleHtml()}
      ${task.material ? `<details class="material" open><summary>المادة المرفقة</summary><p>${esc(task.material).replace(/\n/g, "<br>")}</p></details>` : ""}
      <details class="rubric" open><summary>معايير التقييم (${ar(task.rubric.length)}) · النجاح من ${ar(task.passScore || 70)}%</summary>
        <ul>${task.rubric.map((c) => `<li><b>${esc(c.criterion)}</b> — ${ar(c.points)} درجة${c.description ? `<br><span class="muted">${esc(c.description)}</span>` : ""}</li>`).join("")}</ul>
        ${fairnessHtml(settings)}
      </details>
      ${prev ? `<p class="muted">محاولاتك: ${ar(prev.attempts)} · أفضل نتيجة ${ar(prev.best)}%${prev.passed ? " · ✓ اجتزت" : ""}</p>` : ""}
    </section>
    <section id="mine"></section>
    <div id="video-gate"></div>
    <div id="policy"></div>
    ${manual ? manualForm() : ""}
    <form class="card" id="submit-form" ${manual ? "hidden" : ""}>
      ${
        isPrompt
          ? ""
          : `<div class="seg-toggle" role="radiogroup" aria-label="طريقة التسليم">
              <label><input type="radio" name="mode" value="text" checked /> ✍️ أكتب الإجابة هنا</label>
              <label><input type="radio" name="mode" value="file" /> 📎 أرفع ملف المهمة</label>
            </div>
            <div class="upload-box" data-mode="file" hidden>
              <label class="drop">
                <input type="file" name="file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt,.md" />
                <span class="drop-icon" aria-hidden="true">📄</span>
                <span class="drop-text">اختر ملف المهمة أو اسحبه هنا</span>
                <span class="muted small">PDF أو Word أو صورة أو نص · حتى ${ar(MAX_MB)} ميغابايت</span>
              </label>
              <div class="file-chip" hidden></div>
              <progress class="up-progress" max="100" value="0" hidden></progress>
            </div>`
      }
      <label class="field" data-mode="text">${isPrompt ? "اكتب برومبتك" : "إجابتك"}
        <textarea name="answer" rows="${isPrompt ? 8 : 12}" maxlength="8000" placeholder="${
          isPrompt ? "أنت معلم... اكتب..." : "اكتب إجابتك هنا"
        }"></textarea>
      </label>
      <label class="field" data-mode="file" hidden>ملاحظة للمصحّح (اختيارية)
        <textarea name="note" rows="3" maxlength="1000" placeholder="مثلاً: الصف الذي طبّقت فيه، أو ما تريد التركيز عليه"></textarea>
      </label>
      <div class="row wrap"><span class="muted small" id="count"></span></div>
      <p class="form-error" role="alert"></p>
      <button class="btn primary" type="submit">${isPrompt ? "شغّل البرومبت وصحّحه" : "صحّح إجابتي"}</button>
    </form>
    <div id="result"></div>`;

  bindExample(el, `${courseId}/${lessonId}`);
  // الزائر: يقرأ المهمة ومعاييرها، ولا يسلّم
  if (actsAsVisitor()) {
    for (const s of ["#manual-form", "#submit-form", "#video-gate", "#mine", "#result"]) el.querySelector(s)?.remove();
    el.querySelector("#policy").innerHTML = visitorCard("تسليم المهام");
    return;
  }

  // ---------- التسليم للتصحيح من المدرّب
  const mine = el.querySelector("#mine");
  const showMine = async () => {
    try {
      const snap = await getDocs(query(collection(db, "users", viewUid(), "submissions"), where("taskKey", "==", key)));
      const list = snap.docs.map((d) => ({ ...d.data(), ref: d.ref })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      // ما سمح المشرف بإظهاره من النتيجة
      const settings = await loadSettings();
      const v = resultView(settings);
      const policy = gradingPolicy(settings);
      const st = submissionState(list, policy);
      paintPolicy(policy, st);
      const when = (ms) => new Date(ms).toLocaleString("ar-EG", { weekday: "long", hour: "numeric", minute: "2-digit" });
      const head = (x) =>
        x.retryGranted
          ? `🎁 منحك المدرّب محاولة إضافية${v.total && x.pct != null ? ` · كانت درجتك ${ar(x.pct)} / ١٠٠` : ""}`
          : x.status === "superseded"
          ? "↩︎ استُبدل بتسليم أحدث"
          : x.status === "closed"
          ? "🔒 لم يُصحَّح: استُنفدت مرات التسليم"
          : x.status !== "graded"
          ? policy.delayH && st.gradeAt && !st.due
            ? x === st.latest ? `⏳ يُصحَّح ${when(st.gradeAt)}` : "↩︎ سيحلّ محله تعديلك الأحدث"
            : x.gradeError
            ? "⏳ بانتظار التصحيح (تعذّر مؤقتاً، ويُعاد تلقائياً)"
            : "⏳ بانتظار التصحيح الآلي"
          : [v.total ? `${ar(x.pct)} / ١٠٠` : "", v.pass ? (x.passed ? "✓ ناجح" : "· أعد المحاولة") : "✓ صُحّحت"].filter(Boolean).join(" ");
      mine.innerHTML = list.length
        ? `<div class="card"><h2>تسليماتك</h2><ul class="sub-list">${list
            .map(
              (x) => `<li><span class="tag ${x.status === "graded" && v.pass ? (x.passed ? "d1" : "d3") : ""}">${head(x)}</span> <span class="muted small">${x.createdAt?.toDate ? x.createdAt.toDate().toLocaleDateString("ar-EG") : ""}${x.file ? ` · 📄 ${esc(x.file.name)}` : ""}</span>${
                x.status === "graded" ? scoresTable(task.rubric, x, v) : x.status === "submitted" && x.gradeError ? `<p class="muted small">سبب التأخير: ${esc(x.gradeError)}</p>` : ""
              }${
                (v.feedback || x.gradeFailed) && x.feedback ? `<p><b>${x.gradedBy === "ai" ? "🤖 ملاحظات المصحّح الآلي" : "ملاحظات المدرّب"}:</b> ${esc(x.feedback).replace(/\n/g, "<br>")}</p>` : ""
              }</li>`,
            )
            .join("")}</ul>${await nextTaskHtml()}</div>`
        : "";
      if (list.some((x) => x.status === "graded")) checkAllDone().catch(() => {});
      // انتهت مهلة المراجعة ولم يُصحَّح بعد: نطلب تصحيح آخر تعديل الآن (مرة في كل فتح للصفحة)
      // وفي التصحيح الفوري: تسليم بقي بانتظار التصحيح أكثر من عشر دقائق (تعذّر لحظة التسليم) يُعاد طلبه
      const stuck = !policy.delayH && st.latest && (st.latest.createdAt?.toMillis?.() || Date.now()) < Date.now() - 10 * 60_000;
      if (((policy.delayH && st.due) || stuck) && st.latest && !askedDue && !state.viewAs) {
        askedDue = true;
        instantGrade(st.latest.ref);
      }
    } catch {}
  };
  let askedDue = false;
  // بطاقة سياسة التسليم فوق النموذج: المهلة، والمرات المتبقية، وقفل التسليم عند انتهائها
  const policyEl = el.querySelector("#policy");
  let canSubmit = true;
  let delayedNow = false;
  // شرط المدرّب: لا تُسلَّم مهمة الدرس قبل إكمال مشاهدة فيديوهات المهارة والدرس
  let videoBlocked = false;
  const paintVideoGate = () => {
    const gate = el.querySelector("#video-gate");
    if (!gate) return;
    const w = videoWatch(taskVideos(course, lesson), state.progress);
    const weight = videoWeight(settings);
    videoBlocked = !state.isAdmin && videosBeforeTask(settings) && w.missing.length > 0;
    const f = el.querySelector("#manual-form");
    if (f && videoBlocked) f.hidden = true;
    const link = (v) => `<a href="${v.where === "skill" ? `#/course/${esc(courseId)}` : `#/lesson/${esc(courseId)}/${esc(v.where)}`}">${esc(v.title)}</a>`;
    gate.innerHTML = videoBlocked
      ? `<div class="card alert-important watch-gate"><p><b>🎬 أكمل مشاهدة الفيديوهات أولاً</b></p>
          <p>يشترط المدرّب مشاهدة فيديوهات المهارة وفيديوهات هذا الدرس كاملة قبل تسليم المهمة. بقي ${ar(w.missing.length)} من ${ar(w.total)}:</p>
          <ul class="watch-list">${w.missing.map((v) => `<li>${link(v)} <span class="muted small">· شوهد ${ar(v.pct)}٪</span></li>`).join("")}</ul>
          <p class="muted small">يُحسب الفيديو مكتملاً حين تشاهد ٩٠٪ منه على الأقل دون تقديم. بعد إكمالها عُد إلى هذه الصفحة فيظهر نموذج التسليم.</p></div>`
      : weight && w.total
      ? `<div class="card notice-card"><p>🎬 مشاهدة الفيديوهات معيار في درجة هذه المهمة (${ar(weight)}٪ منها). مشاهدتك الآن: <b>${ar(w.pct)}٪</b> (${ar(w.done)} من ${ar(w.total)} مكتملة)${
          w.missing.length ? ` · الباقي: ${w.missing.map(link).join("، ")}` : ""
        }.</p></div>`
      : "";
  };
  // سطر في أعلى المهمة: ما على المتعلم الآن (يُسلّم، أو يعيد، أو ينتظر، أو انتهى)
  const paintNow = (policy, st) => {
    const at = el.querySelector("#task-now");
    if (!at || (state.isAdmin && !state.viewAs)) return;
    const v = resultView(settings);
    const r = state.progress.tasks?.[key];
    const go = (label) => `<button type="button" class="btn small primary" id="to-form">${label} ↓</button>`;
    at.innerHTML =
      r && (r.passed || !v.pass) && !st.pending.length ? taskNow("done", v.pass ? "اجتزت هذه المهمة، ولا يلزمك فيها شيء." : "صُحّحت مهمتك، ولا يلزمك فيها شيء.")
      : st.pending.length ? taskNow("wait", policy.delayH && !st.due ? "سلّمت المهمة. يمكنك تعديلها قبل موعد التصحيح، ولا يلزمك غير ذلك." : "سلّمت المهمة، وهي بانتظار التصحيح.")
      : videoBlocked ? taskNow("todo", "المطلوب الآن: أكمل مشاهدة الفيديوهات، ثم سلّم المهمة.")
      : !st.canSubmit ? taskNow("info", "انتهت مرات التسليم المتاحة لهذه المهمة.")
      : r ? taskNow("todo", "المطلوب الآن: راجع الملاحظات، ثم أعد التسليم.", go("إلى التسليم"))
      : taskNow("todo", "المطلوب الآن: نفّذ الخطوات التالية، ثم سلّم المهمة.", go("إلى التسليم"));
    at.querySelector("#to-form")?.addEventListener("click", () => el.querySelector("#manual-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const paintPolicy = (policy, st) => {
    canSubmit = st.canSubmit;
    delayedNow = policy.delayH > 0;
    const when = (ms) => new Date(ms).toLocaleString("ar-EG", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
    const lines = [];
    if (policy.delayH && st.pending.length && !st.due)
      lines.push(`⏳ <b>تسليمك محفوظ، ويُصحَّح ${when(st.gradeAt)}</b>. حتى ذلك الوقت يمكنك مراجعته وتعديله: عدّل الخانات أدناه وسلّم من جديد، فيحلّ التعديل محل السابق ويُصحَّح آخر تسليم وحده مرة واحدة.`);
    else if (policy.delayH && !st.pending.length && st.canSubmit)
      lines.push(`⏱️ <b>لا يبدأ التصحيح فور التسليم</b>: تُصحَّح المهمة بعد ${ar(policy.delayH)} ساعة من تسليمها، فلديك هذه المهلة لمراجعة عملك وتعديله أو تغيير تسليمك كما تشاء. بعد التصحيح لا يمكن تعديل التسليم.`);
    else if (!policy.delayH && st.canSubmit) lines.push("⚡ التصحيح فوري: تظهر نتيجتك خلال ثوانٍ من التسليم، ولا يمكن تعديل التسليم بعد تصحيحه، فراجع عملك قبل الضغط على «تسليم المهمة».");
    if (policy.maxSub)
      lines.push(
        st.canSubmit
          ? policy.maxSub === 1
            ? "🔒 <b>تُسلَّم هذه المهمة مرة واحدة</b>: بعد تصحيحها تُقفل، فلا تعديل ولا إعادة تسليم."
            : `🔁 مرات التسليم المصحَّحة: ${ar(st.used)} من ${ar(policy.maxSub)}${Number.isFinite(st.left) ? ` · المتبقي ${ar(st.left)}` : ""}${st.left === 1 ? " (هذه آخر فرصة: بعد تصحيحها تُقفل المهمة)" : ""}.`
          : `🔒 <b>استخدمت كل مرات التسليم المسموح بها لهذه المهمة (${ar(policy.maxSub)})</b>. صُحّحت مهمتك ولا يمكن تعديلها أو إعادة تسليمها.`,
      );
    policyEl.innerHTML = lines.length ? `<div class="card notice-card policy-card">${lines.map((l) => `<p>${l}</p>`).join("")}<p class="small"><a href="#/rules">📋 نظام التدريب كاملاً ←</a></p></div>` : "";
    const f = el.querySelector("#manual-form");
    if (f) f.hidden = !st.canSubmit || videoBlocked;
    paintNow(policy, st);
    const sb = f?.querySelector("[type=submit]");
    if (sb && !sb.disabled) sb.textContent = policy.delayH && st.pending.length ? "حفظ التعديل (يحلّ محل تسليمك السابق)" : "تسليم المهمة";
  };
  // آخر مهمة: إن صارت كل المهام منجزة، احتفالية الإنجاز (مرة واحدة)
  const checkAllDone = async () => {
    if (state.viewAs) return;
    const [skills, settings] = await Promise.all([loadCourses(), loadSettings()]);
    const { done, total } = tasksProgress(skills, state.progress, settings);
    if (total && done === total) {
      const first = (state.progress?.name || "").split(" ")[0];
      celebrateOnce(state.user.uid, "all-tasks", { title: `مبروك${first ? ` يا ${first}` : ""}! 🎉`, text: `أنجزت ${ar(total)} مهمة من ${ar(total)}. إنجاز رائع يستحق الاحتفال!` });
    }
  };
  // بعد صدور النتيجة: زر الانتقال إلى مهمة الدرس التالي (أو الاختبار البعدي بعد آخر مهمة في المهارة)
  const nextTaskHtml = async () => {
    const settings = await loadSettings();
    const all = (course.lessons || []).flatMap((l) => lessonTasks(settings, course.id, l).map((t) => ({ l, t })));
    const i = all.findIndex((x) => x.l.id === lessonId && x.t.id === taskId);
    const { keys } = electiveStatus(state.courses || [course], state.progress, settings);
    const nx = all.slice(i + 1).find((x) => !isOptional(settings, course.id, x.l) || keys.has(lessonKey(course.id, x.l.id)));
    return nx
      ? `<div class="next-task row wrap between"><span class="muted">المهمة التالية: <b>${esc(nx.t.title)}</b> · ${esc(nx.l.title)}</span>
          <span class="row wrap"><a class="btn" href="#/lesson/${esc(course.id)}/${esc(nx.l.id)}">ادرس الدرس التالي</a>
          <a class="btn primary" href="#/task/${esc(course.id)}/${esc(nx.l.id)}/${esc(nx.t.id)}">المهمة التالية ←</a></span></div>`
      : `<div class="next-task row wrap between"><span class="muted">هذه آخر مهمة في المهارة. تابع مهامك أو انتقل إلى الاختبار البعدي.</span>
          <span class="row wrap"><a class="btn" href="#/tasks">📌 مهامي</a><a class="btn primary" href="#/course/${esc(course.id)}">المهارة والاختبار البعدي ←</a></span></div>
          ${gapsHtml(course, skillGaps(course, state.progress, settings, await loadWaiting()), settings)}`;
  };
  paintVideoGate();
  showMine();
  // التصحيح الفوري (خادم Google Apps Script إن فعّله المشرف): تظهر الدرجة خلال ثوانٍ
  const instantGrade = async (ref) => {
    const url = (await loadPublicSettings()).graderUrl;
    if (!url) return;
    mine.insertAdjacentHTML("afterbegin", `<p class="card notice-card" id="grading-now"><span class="spin" aria-hidden="true"></span> يصحّح المصحّح الآلي مهمتك الآن…</p>`);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const r = await fetch(url, { method: "POST", body: JSON.stringify({ idToken, path: ref.path }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok && typeof d.pct === "number") {
        const v = resultView(await loadSettings());
        toast(`صُحّحت مهمتك${v.total ? `: ${d.pct} من 100` : ""}${v.pass && d.passed ? " · ناجح" : ""}`, v.pass && d.passed ? "success" : undefined);
        if (d.passed) {
          const tasks = { ...(state.progress.tasks || {}) };
          tasks[key] = { ...(tasks[key] || {}), best: Math.max(tasks[key]?.best ?? 0, d.pct), passed: true };
          state.progress.tasks = tasks;
        }
      }
    } catch {
      // يبقى بانتظار التصحيح، ويصحّحه المصحّح الاحتياطي عند المدرّب
    }
    showMine();
  };
  const mForm = el.querySelector("#manual-form");
  const how = () => mForm?.querySelector("input[name=how]:checked")?.value || modes[0];
  const applyHow = () => mForm?.querySelectorAll("[data-how]").forEach((n) => (n.hidden = n.dataset.how !== how()));
  mForm?.querySelectorAll("input[name=how]").forEach((r) => r.addEventListener("change", applyHow));
  // المسودة: تُستعاد عند العودة، وتُحفظ مع كل تعديل (لا تضيع بالانتقال إلى ChatGPT ثم الرجوع)
  const FIELDS = ["answer", "output", "note", "link", "p1", "p2", ...fkeys];
  const fieldsOf = () => {
    const d = { v: DRAFT_V, how: how() };
    mForm.querySelectorAll("textarea, input[name=link]").forEach((f) => {
      const k = f.closest("[data-how]")?.dataset.how;
      if (FIELDS.includes(f.name)) d[`${k}:${f.name}`] = f.value;
    });
    return d;
  };
  if (mForm && !state.viewAs) {
    const old = loadDraft(state.user.uid, key);
    const { draft: d, moved } = migrateDraft(custom, old);
    // تُحفظ نسخة من المسودة القديمة قبل أول كتابة بالترتيب الجديد
    if (d !== old) backupDraft(state.user.uid, key, old);
    if (d) {
      const r = mForm.querySelector(`input[name=how][value="${d.how}"]`);
      if (r) r.checked = true;
      mForm.querySelectorAll("textarea, input[name=link]").forEach((f) => {
        const v = d[`${f.closest("[data-how]")?.dataset.how}:${f.name}`];
        if (v) f.value = v;
      });
      if (Object.entries(d).some(([k, v]) => k.includes(":") && v)) mForm.querySelector("h2").insertAdjacentHTML("afterend", `<p class="muted small draft-note">💾 استعدنا ما كتبته سابقاً في هذه المهمة.${moved ? " وأعدنا كل نص إلى خانته بعد إضافة خانة «الأداة»، فراجع الخانات قبل التسليم." : ""}</p>`);
    }
    mForm.addEventListener("input", () => saveDraft(state.user.uid, key, fieldsOf()));
    mForm.addEventListener("change", () => saveDraft(state.user.uid, key, fieldsOf()));
    mForm.querySelectorAll("textarea").forEach(enableTablePaste);
  }
  applyHow();
  bindSelfCheck(mForm, task.passScore || 70);
  enableDrop(el);
  mForm?.planfile?.addEventListener("change", () => {
    const f = mForm.planfile.files[0];
    const chip = mForm.querySelector(".plan-chip");
    mForm.querySelector(".form-error").textContent = f ? checkPdf(f, ["pdf", "image"]) : "";
    showFileChip(chip, mForm.planfile, f ? `${/^image\//.test(f.type) ? "🖼️" : "📄"} ${f.name} · ${ar(Math.max(1, Math.round(f.size / 1024)))} ك.ب` : "");
  });
  mForm?.pdf?.addEventListener("change", () => {
    const f = mForm.pdf.files[0];
    const chip = mForm.querySelector(".file-chip");
    const problem = checkPdf(f, upAllow);
    mForm.querySelector(".form-error").textContent = f ? problem : "";
    showFileChip(chip, mForm.pdf, f ? `${/^image\//.test(f.type) ? "🖼️" : "📄"} ${f.name} · ${ar(Math.max(1, Math.round(f.size / 1024)))} ك.ب` : "");
  });
  mForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = mForm.querySelector(".form-error");
    err.textContent = "";
    if (blockedInViewAs(err)) return;
    const mode = how();
    const planFile = mode === "link" ? mForm.planfile?.files?.[0] || null : null;
    const pdf = mode === "up" ? mForm.pdf.files[0] : planFile;
    // الإجابة: الأمر الأول والتحسين بعناوين واضحة (للمصحّح والمدرّب)، ثم الملاحظة أو الإجابة المكتوبة
    const box = mForm.querySelector(`[data-how=${mode}]`);
    const val = (n) => (box?.querySelector(`[name=${n}]`)?.value || "").trim();
    const p1 = val("p1");
    const p2 = val("p2");
    const rest = val("note") || val("answer");
    const fvals = custom ? fkeys.map(val) : [];
    const answer = custom ? composeFields(custom, fvals) : [
      p1 && `الأمر الأول (قبل التحسين):\n${p1}`,
      p2 && `التحسين (الأمر بعد التحسين أو طلب التحسين):\n${p2}`,
      rest && (p1 || p2 ? `ملاحظة:\n${rest}` : rest),
    ].filter(Boolean).join("\n\n");
    const output = (mForm.output?.value || "").trim();
    const link = (mForm.link?.value || "").trim();
    // الخانات الخاصة بالمهمة: كلها مطلوبة، إلا الاختيارية، وإلا ما يمكن أن يكون في الملف المرفوع
    if (custom) {
      const miss = custom.findIndex((f, i) => !f.opt && !(mode !== "text" && f.out) && fvals[i].length < 3);
      if (miss >= 0) return (err.textContent = `املأ خانة «${custom[miss].label}».`);
    }
    if (mode === "up") {
      const problem = checkPdf(pdf, upAllow);
      if (problem) return (err.textContent = problem);
      if (isPrompt && !custom && p1.length < 10) return (err.textContent = "اكتب الأمر الأول الذي استخدمته في الخانة تحت الملف.");
    } else if (mode === "link") {
      if (!/^https:\/\/\S+$/.test(link)) return (err.textContent = "ضع رابطاً صحيحاً يبدأ بـ https://");
      // التسليم إما رفع مباشر وإما فيديو عام على YouTube؛ لا روابط أخرى
      if (!/^https:\/\/((www|m)\.)?(youtube\.com|youtu\.be)\//i.test(link))
        return (err.textContent = "يُقبل رابط YouTube فقط. غير ذلك: ارفع الملف مباشرة (PDF أو صورة أو صوت).");
      if (planFile) {
        const problem = checkPdf(planFile, ["pdf", "image"]);
        if (problem) return (err.textContent = problem);
      }
      if (T === "video" && answer.length < 60 && !planFile)
        return (err.textContent = "اكتب خطة العمل (المشاهد وما يُقال في كل مشهد) في الخانة تحت الرابط، أو أرفقها ملفاً. معيار «خطة المشاهد» يُقيَّم منها.");
    } else {
      if (!custom && isPrompt && p1.length < 10) return (err.textContent = "اكتب الأمر الأول الذي كتبته للأداة.");
      if (!isPrompt && answer.length < 30) return (err.textContent = custom ? "الإجابة قصيرة جداً؛ أكمل الخانات المطلوبة." : "الإجابة قصيرة جداً، اكتب 30 حرفاً على الأقل.");
      if (isPrompt && !custom && output.length < 10) return (err.textContent = "الصق نتيجة الأداة كذلك.");
    }
    if (answer.length > 20000 || output.length > 20000)
      return (err.textContent = `تسليمك طويل جداً (${ar(Math.max(answer.length, output.length))} حرفاً، والحد ${ar(20000)}). اختصر النصوص الطويلة، أو ضعها في ملف PDF وارفعه مع التسليم.`);
    if (await copiesExample(`${courseId}/${lessonId}`, `${answer}\n${output}`))
      return (err.textContent = "في إجابتك نص منقول من المثال المعروض. المثال للاسترشاد فقط: اكتب عملك من صفك ومادتك.");
    paintVideoGate();
    if (videoBlocked) return (err.textContent = "أكمل مشاهدة الفيديوهات المطلوبة أولاً (القائمة أعلى الصفحة).");
    // مرات التسليم: نتحقق من آخر حال قبل الإرسال (قد يكون صُحّح في الأثناء)
    {
      const snap = await getDocs(query(collection(db, "users", state.user.uid, "submissions"), where("taskKey", "==", key)));
      const pol = gradingPolicy(await loadSettings(true));
      const st = submissionState(snap.docs.map((d) => d.data()), pol);
      if (!st.canSubmit) {
        showMine();
        return (err.textContent = "استخدمت كل مرات التسليم المسموح بها لهذه المهمة.");
      }
      // آخر فرصة: تسليم سيُصحَّح ثم تُقفل المهمة (في المهلة يُسأل عند أول تسليم فقط، فالتعديل بعده مسموح)
      const last = pol.maxSub && st.left === 1 && !(pol.delayH && st.pending.length);
      if (
        last &&
        !window.confirm(
          pol.delayH
            ? `تأكيد التسليم\n\nهذه آخر مرة مسموح لك فيها بتسليم هذه المهمة. لديك بعد التسليم ${pol.delayH} ساعة تعدّل فيها تسليمك، ثم يُصحَّح، وبعد التصحيح تُقفل المهمة فلا تعديل ولا إعادة تسليم.\n\nهل تريد التسليم الآن؟`
            : "تأكيد التسليم\n\nهذه آخر مرة مسموح لك فيها بتسليم هذه المهمة. التصحيح فوري، وبعده تُقفل المهمة فلا تعديل ولا إعادة تسليم.\n\nراجع عملك جيداً. هل تريد التسليم الآن؟",
        )
      )
        return;
    }
    const delayed = gradingPolicy(await loadSettings()).delayH > 0;
    const btn = mForm.querySelector("[type=submit]");
    btn.disabled = true;
    btn.textContent = pdf ? "نرفع الملف…" : "نسلّم…";
    try {
      const data = {
        courseId, lessonId, taskId, taskKey: key, type: task.type || "written",
        answer, ...(isPrompt && mode === "text" ? { output } : {}), ...(mode === "link" ? { link } : {}),
        name: String(state.progress.name || "").slice(0, 60),
        status: "submitted", createdAt: serverTimestamp(),
      };
      await Promise.race([flushVideos(), new Promise((r) => setTimeout(r, 3000))]); // المشاهدة قد تدخل في الدرجة
      const ref = pdf ? await submitWithPdf(state.user.uid, data, pdf) : await addDoc(collection(db, "users", state.user.uid, "submissions"), data);
      if (delayed) {
        // مهلة المراجعة: تبقى الخانات كما كتبها ليعدّلها ويسلّم من جديد (الملف المرفوع يُعاد اختياره)
        mForm.querySelector(".draft-note")?.remove();
        if (mForm.pdf) mForm.pdf.value = "";
        if (mForm.planfile) mForm.planfile.value = "";
        mForm.querySelectorAll(".file-chip, .plan-chip").forEach((c) => (c.hidden = true));
        toast("حُفظ تسليمك، ويُصحَّح بعد انتهاء مهلة المراجعة. يمكنك تعديله حتى ذلك الوقت.", "success");
      } else {
        drafts.delete(key);
        clearDraft(state.user.uid, key);
        mForm.querySelector(".draft-note")?.remove();
        instantGrade(ref);
        // نُبقي طريقة التسليم نفسها بعد تفريغ النموذج، ونُظهر خاناتها هي (لا خانات طريقة أخرى)
        const keep = mode;
        mForm.reset();
        const r = mForm.querySelector(`input[name=how][value="${keep}"]`);
        if (r) r.checked = true;
        applyHow();
        mForm.querySelectorAll(".file-chip").forEach((c) => (c.hidden = true));
        toast("سُلّمت المهمة، وسيصحّحها المصحّح الآلي.", "success");
      }
      showMine();
      // تحت زر التسليم مباشرة (حيث يقف المتعلم): انتقل إلى المهمة التالية دون انتظار التصحيح
      mForm.querySelector(".after-submit")?.remove();
      mForm.querySelector("h2").insertAdjacentHTML("afterend", `<div class="after-submit"><p>${delayed ? "✓ حُفظ تسليمك. يُصحَّح بعد انتهاء مهلة المراجعة، وحتى ذلك الوقت يمكنك تعديل الخانات أدناه وتسليمها من جديد. يمكنك الانتقال الآن:" : "✓ سُلّمت مهمتك، وستظهر درجتها في «تسليماتك» أعلى الصفحة. يمكنك الانتقال الآن:"}</p>${await nextTaskHtml()}</div>`);
      mForm.querySelector(".after-submit").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (er) {
      err.textContent = errorMessage(er);
    } finally {
      btn.disabled = false;
      btn.textContent = "تسليم المهمة";
      showMine();
    }
  });

  const form = el.querySelector("#submit-form");
  const area = form.answer;
  const count = el.querySelector("#count");
  const errorEl = form.querySelector(".form-error");
  const result = el.querySelector("#result");
  area.value = drafts.get(key) || "";
  const updateCount = () => {
    drafts.set(key, area.value);
    const words = area.value.trim() ? area.value.trim().split(/\s+/).length : 0;
    count.textContent = `${ar(words)} كلمة · ${ar(area.value.length)} / ${ar(8000)} حرف`;
  };
  area.addEventListener("input", updateCount);
  updateCount();

  // التبديل بين كتابة الإجابة ورفع ملف
  const fileInput = form.file;
  const chip = form.querySelector(".file-chip");
  const bar = form.querySelector(".up-progress");
  const mode = () => (isPrompt ? "text" : form.mode.value);
  const applyMode = () => form.querySelectorAll("[data-mode]").forEach((n) => (n.hidden = n.dataset.mode !== mode()));
  form.querySelectorAll("input[name=mode]").forEach((r) => r.addEventListener("change", applyMode));
  fileInput?.addEventListener("change", () => {
    const f = fileInput.files[0];
    errorEl.textContent = "";
    if (!f) return showFileChip(chip, fileInput, "");
    if (!ACCEPT[f.type]) errorEl.textContent = "نوع الملف غير مدعوم. ارفع PDF أو Word أو صورة أو نصاً.";
    else if (f.size > MAX_MB * 1024 * 1024) errorEl.textContent = `حجم الملف أكبر من ${ar(MAX_MB)} ميغابايت.`;
    showFileChip(chip, fileInput, `${ACCEPT[f.type] || "ملف"} · ${f.name} · ${ar(Math.max(1, Math.round(f.size / 1024)))} ك.ب`);
  });

  // يرفع الملف إلى مجلد المتدرب ويعيد مساره (لا يُرسل الملف نفسه إلى الدالة)
  const uploadFile = (f) =>
    new Promise((resolve, reject) => {
      const safe = f.name.replace(/[^\w.-]+/g, "_").slice(-60);
      const path = `submissions/${auth.currentUser.uid}/${courseId}/${taskId}/${Date.now()}-${safe}`;
      const up = uploadBytesResumable(ref(storage, path), f, { contentType: f.type, customMetadata: { originalName: f.name.slice(0, 120) } });
      bar.hidden = false;
      up.on(
        "state_changed",
        (snap) => (bar.value = Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
        reject,
        () => resolve(path),
      );
    });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    if (blockedInViewAs(errorEl)) return;
    const useFile = mode() === "file";
    const f = useFile ? fileInput.files[0] : null;
    const answer = useFile ? form.note.value.trim() : area.value.trim();
    if (useFile && !f) return (errorEl.textContent = "اختر ملف المهمة أولاً.");
    if (useFile && (!ACCEPT[f.type] || f.size > MAX_MB * 1024 * 1024)) return (errorEl.textContent = "تحقق من نوع الملف وحجمه.");
    if (!useFile && answer.length < 20) {
      errorEl.textContent = "الإجابة قصيرة جداً، اكتب 20 حرفاً على الأقل.";
      return;
    }
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    btn.innerHTML = `<span class="spin" aria-hidden="true"></span> ${isPrompt ? "نشغّل برومبتك ثم نصحّحه…" : useFile ? "نرفع الملف ثم نصحّحه…" : "نصحّح إجابتك…"}`;
    result.innerHTML = "";
    try {
      const filePath = f ? await uploadFile(f) : null;
      const { data } = await callGradeSubmission({ courseId, lessonId, taskId, answer, filePath });
      // نحدّث نسخة التقدّم المحلية بنتيجة الخادم، ونمنح نقاط أول نجاح.
      const tasks = { ...(state.progress.tasks || {}) };
      const old = tasks[key];
      tasks[key] = {
        best: Math.max(old?.best ?? 0, data.pct),
        passed: Boolean(old?.passed) || data.passed,
        attempts: (old?.attempts ?? 0) + 1,
        lastAt: Date.now(),
      };
      // الخادم أضاف نقاط المهمة: نعرضها محلياً دون إرسالها مرة ثانية
      if (data.firstPass) serverAwardedXp(TASK_XP);
      state.progress = { ...state.progress, tasks };
      window.dispatchEvent(new Event("progress-changed"));
      if (data.firstPass) toast(`أحسنت! اجتزت المهمة +${ar(POINTS.task)} نقطة`, "success");
      result.innerHTML = gradeResultHtml(data);
      bindCopy(result, data.improved);
      result.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      errorEl.textContent = errorMessage(err);
    } finally {
      if (bar) bar.hidden = true;
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = isPrompt ? "شغّل البرومبت وصحّحه" : "صحّح إجابتي";
      }
    }
  });
}

/** تنبيه هام لمهام الروابط: بلا صلاحية وصول لا يستطيع المدرّب فتح العمل، فيُعدّ غير مسلَّم. */
export function accessWarning() {
  return `<div class="alert-important" role="note">
    <b>⚠️ تنبيه هام: اجعل الفيديو «عاماً» على YouTube قبل التسليم</b>
    <ul>
      <li>في YouTube Studio ← الفيديو ← «مستوى الظهور» اختر <b>«عام»</b>. الفيديو «الخاص» أو «غير المدرج» لا يستطيع المصحّح الآلي مشاهدته.</li>
      <li>جرّب الرابط في نافذة خاصة (Incognito) قبل التسليم.</li>
    </ul>
    <p>الفيديو الذي لا يُفتح يُعدّ عملاً غير مسلَّم.</p>
  </div>`;
}
