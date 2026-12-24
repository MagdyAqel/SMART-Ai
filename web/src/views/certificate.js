// «شهادتي»: حين يجتاز المتدرب كل مهام الدروس والاختبارات البعدية للمهارات المطلوبة، يطبع شهادة إنجاز
// بأسماء المهارات ودرجة كل منها وتقديرها، والتقدير العام. قبل ذلك تعرض الصفحة ما بقي عليه.
import { bindTilt } from "../depth.js";
import { countedIn, electiveStatus } from "../electives.js";
import { requiredLessons } from "../engine.js";
import { icon } from "../icons.js";
import { lessonTasks, viewUid, loadCourses, loadSettings, resultView, state, taskKey } from "../store.js";
import { esc, spinner } from "../ui.js";
import QRCode from "qrcode";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { certCode, verifyUrl } from "../cert-issue.js";
import { celebrateOnce } from "../celebrate.js";
import { sitePath } from "../base.js";
import { isComplete, loadMyRating, ratingForCert } from "../rating.js";

const ar = (n) => Number(n).toLocaleString("ar-EG");

/** التقدير من الدرجة (الاجتياز من ٧٠). */
export function gradeLabel(pct) {
  return pct >= 90 ? "ممتاز" : pct >= 80 ? "جيد جداً" : "جيد";
}

/** درجة المهارة = متوسط درجة اختبارها البعدي ومتوسط درجات مهامها. */
export function certificateData(skills, progress, settings) {
  const tests = progress?.postTests || {};
  const results = progress?.tasks || {};
  const rows = [];
  const electives = electiveStatus(skills, progress, settings);
  for (const s of [...skills].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    if (s.comingSoon) continue;
    const tasks = [...requiredLessons(s, settings), ...countedIn(electives, s.id)].flatMap((l) => lessonTasks(settings, s.id, l).map((t) => ({ t, l, r: results[taskKey(s.id, l.id, t.id)] })));
    const test = tests[s.id];
    const missingTasks = tasks.filter((x) => !x.r?.passed);
    const testScore = test?.best ?? 0;
    const taskAvg = tasks.length ? Math.round(tasks.reduce((a, x) => a + (x.r?.best ?? 0), 0) / tasks.length) : null;
    const pct = Math.round(taskAvg == null ? testScore : (testScore + taskAvg) / 2);
    rows.push({ skill: s, test, testScore, taskAvg, tasksTotal: tasks.length, taskTimes: tasks.map((x) => x.r?.lastAt || 0), missingTasks, done: Boolean(test?.passed) && !missingTasks.length, pct });
  }
  const done = rows.length > 0 && rows.every((r) => r.done) && electives.ok;
  const pct = rows.length ? Math.round(rows.reduce((a, r) => a + r.pct, 0) / rows.length) : 0;
  const times = Object.values(tests).map((x) => x.lastAt || 0).concat(rows.flatMap((r) => r.taskTimes));
  return { rows, done, pct, electives, completedAt: Math.max(0, ...times) || Date.now() };
}

/** سطر الدروس الاختيارية في «ما بقي عليك». */
const electiveRowHtml = (e) =>
  !e.need || e.locked
    ? ""
    : `<li class="task-row"><div class="grow"><b>دروسك الاختيارية</b>
        <p class="muted small">أنجزت ${ar(e.doneCount)} من ${ar(e.need)}${e.left ? ` · بقي أن تختار ${ar(e.left)}` : ""}</p></div>
        <span class="tag ${e.ok ? "d1" : ""}">${e.ok ? "✓ منجزة" : "لم تكتمل"}</span>
        ${e.ok ? "" : `<a class="btn small" href="#/electives">${e.left ? "اختر دروسك" : "افتح دروسي الاختيارية"}</a>`}</li>`;

export async function render(el) {
  el.innerHTML = spinner();
  const [skills, settings] = await Promise.all([loadCourses(), loadSettings()]);
  const v = resultView(settings);
  const p = state.progress || {};
  const code = certCode(viewUid());
  const now = certificateData(skills, p, settings);
  // سجل الشهادات المعتمدة: من اعتُمدت شهادته تبقى له كما هي، ولو أُضيفت بعدها دروس لم يُكملها
  const rec = await getDoc(doc(db, "certificates", code)).then((d) => (d.exists() ? d.data() : null)).catch(() => null);
  const kept = !now.done && Boolean(rec?.skills?.length);
  const { rows, done, pct, completedAt } = kept
    ? { rows: rec.skills.map((s) => ({ skill: { title: s.title }, pct: s.pct })), done: true, pct: rec.pct, completedAt: rec.completedAt?.toMillis?.() || Number(rec.completedAt) || Date.now() }
    : now;
  const doneCount = rows.filter((r) => r.done).length;

  if (!done) {
    el.innerHTML = `
      <h1 class="page-title">${icon("graduation-cap")} شهادتي</h1>
      <p class="lead">تُتاح شهادة الإنجاز حين تجتاز <b>كل مهام الدروس المطلوبة</b> و<b>الاختبار البعدي لكل مهارة</b>${now.electives.need ? ` و<b>${ar(now.electives.need)} من الدروس الاختيارية</b> تختارها أنت` : ""}. أنجزت حتى الآن ${ar(doneCount)} من ${ar(rows.length)} مهارة.</p>
      <div class="card"><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((doneCount / (rows.length || 1)) * 100)}" aria-label="المهارات المنجزة"><span style="width:${(doneCount / (rows.length || 1)) * 100}%"></span></div></div>
      <section class="card"><h2>ما بقي عليك</h2><ul class="task-list">${rows
        .map(
          (r) => `<li class="task-row"><div class="grow"><b>${esc(r.skill.title)}</b>
            <p class="muted small">${
              r.done
                ? "✓ مكتملة"
                : [
                    r.test?.passed ? "" : "الاختبار البعدي لم يُجتز بعد",
                    r.missingTasks.length ? `${ar(r.missingTasks.length)} من ${ar(r.tasksTotal)} مهام لم تُجتز بعد` : "",
                  ].filter(Boolean).join(" · ")
            }</p></div>
            <span class="tag ${r.done ? "d1" : ""}">${r.done ? "✓ منجزة" : "لم تكتمل"}</span>
            ${r.done ? "" : `<a class="btn small" href="#/course/${esc(r.skill.id)}">افتح المهارة</a>`}</li>`,
        )
        .join("")}${electiveRowHtml(now.electives)}</ul>
        <p class="small"><a href="#/tasks">📌 افتح «مهامي»</a> لترى المهام المطلوبة.</p></section>`;
    return;
  }
  // الشهادة مشروطة بتقييم المنصة (إعداد المدرّب): يُطلب التقييم أولاً
  if (!state.isAdmin && !state.viewAs && ratingForCert(settings) && !isComplete(await loadMyRating())) {
    el.innerHTML = `
      <h1 class="page-title">${icon("graduation-cap")} شهادتي</h1>
      <section class="card rate-cert">
        <div class="big" aria-hidden="true">🏁</div>
        <h2>أحسنت! أتممت البرنامج كله</h2>
        <p class="lead">بقيت خطوة واحدة لتظهر شهادتك: قيّم المنصة في دقيقتين.</p>
        <a class="btn primary" href="#/rate">⭐ قيّم المنصة الآن</a>
      </section>`;
    return;
  }

  // رمز QR يفتح صفحة التحقق العامة
  const qr = await QRCode.toDataURL(verifyUrl(code), { margin: 0, width: 220, color: { dark: "#0f2e63", light: "#ffffff" } }).catch(() => "");
  const issued = Boolean(rec); // هل اعتمد المدرّب الشهادة في السجل العام بعد؟
  const date = new Date(completedAt).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });
  el.innerHTML = `
    <div class="no-print cert-tools">
      <h1 class="page-title">${icon("graduation-cap")} شهادتي</h1>
      <p class="lead">مبارك! أنجزت كل المهارات المطلوبة. تأكّد أن اسمك مكتوب بالعربية كما تريده في الشهادة، ثم اطبعها أو احفظها PDF من نافذة الطباعة.</p>
      <p class="small ${issued ? "" : "muted"}">${
        issued
          ? `✓ شهادتك معتمدة في سجل المنصة. يمكن لأي جهة التحقق منها برمز QR على الشهادة أو عبر الرابط: <a href="#/verify/${esc(code)}" dir="ltr">${esc(code)}</a>`
          : "⏳ سيعتمد المدرّب شهادتك في سجل المنصة قريباً، فيصبح رمز التحقق المطبوع عليها فعّالاً. يمكنك طباعتها الآن."
      }</p>
      ${kept ? `<p class="small">🆕 أُضيفت دروس جديدة بعد اعتماد شهادتك. شهادتك محفوظة كما هي، ويمكنك الاستفادة من الجديد في <a href="#/tasks">مهامي</a>.</p>` : ""}
      <div class="row wrap"><button class="btn primary" id="print-cert" type="button">🖨️ طباعة الشهادة</button>
        <a class="btn" href="#/profile">✏️ تعديل الاسم</a></div>
    </div>
    <div class="cert-stage"><article class="certificate" data-tilt aria-label="شهادة الإنجاز">
      <div class="cert-frame">
        <div class="cert-head"><img class="cert-logo" src="${sitePath("/cert/logo.png")}" alt="شعار منصة التدريب الذكي" /><p class="cert-org">منصة التدريب الذكي</p></div>
        <h2 class="cert-title">شهادة إنجاز</h2>
        <p class="cert-line">تشهد منصة التدريب الذكي بإتمام</p>
        <p class="cert-name">${esc((kept && rec.name) || p.name || "")}</p>
        <p class="cert-line">بنجاح جميع المهارات المطلوبة، باجتياز مهام الدروس والاختبارات البعدية، بتقدير عام <b>«${gradeLabel(pct)}»</b>${v.total ? ` ونسبة <b>${ar(pct)}٪</b>` : ""}.</p>
        <table class="cert-table">
          <thead><tr><th>المهارة</th>${v.total ? "<th>الدرجة</th>" : ""}<th>التقدير</th></tr></thead>
          <tbody>${rows
            .map((r) => `<tr><td>${esc(r.skill.title)}</td>${v.total ? `<td>${ar(r.pct)}٪</td>` : ""}<td>${gradeLabel(r.pct)}</td></tr>`)
            .join("")}</tbody>
        </table>
        <div class="cert-foot">
          <div><span class="muted">تاريخ الإنجاز</span><b>${date}</b></div>
          <div class="cert-sign"><span class="muted">مدرّب البرنامج</span>
            <img class="cert-signature" src="${sitePath("/cert/signature.png")}" alt="توقيع أ.د. مجدي سعيد عقل" />
            <b>أ.د. مجدي سعيد عقل</b></div>
          <div class="cert-verify"><img class="cert-qr" alt="رمز التحقق من الشهادة" src="${qr}" /><span class="muted">رقم الشهادة</span><b dir="ltr">${esc(code)}</b>
            <span class="cert-url" dir="ltr">${esc(verifyUrl(code).replace(/^https?:\/\//, ""))}</span></div>
        </div>
        <p class="cert-note muted">درجة كل مهارة متوسط درجة اختبارها البعدي ومتوسط درجات مهامها · التقدير: ممتاز ٩٠ فأكثر، جيد جداً ٨٠ فأكثر، جيد ٧٠ فأكثر.</p>
      </div>
      <span class="cert-seal no-print" aria-hidden="true">${icon("graduation-cap")}</span>
      <span class="cert-sheen no-print" aria-hidden="true"></span>
    </article></div>`;
  const untilt = bindTilt(el);
  // احتفالية إتمام البرنامج (مرة واحدة على الجهاز)
  if (!state.viewAs) celebrateOnce(viewUid(), "certificate", { title: "مبروك! أتممت البرنامج 🎓", text: `شهادتك جاهزة بتقدير «${gradeLabel(pct)}». اطبعها واحتفظ بها.` });
  // ننتظر تحميل الشعار والتوقيع قبل فتح نافذة الطباعة
  el.querySelector("#print-cert").addEventListener("click", async () => {
    await Promise.all([...el.querySelectorAll(".certificate img")].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)))));
    window.print();
  });
  return untilt;
}
