// لوحة التحكم: مؤشرات سريعة، ثم أقسام الإدارة، ثم تفاصيل مطوية. الإعدادات والإعلانات والمهارات صفحات مستقلة.
import { loadAllUsers } from "../admin-data.js";
import { completionMap, loadIssued } from "../completion.js";
import { loadSubmissions } from "../grading.js";
import { isOptional } from "../engine.js";
import { icon } from "../icons.js";
import { lessonTasks, loadCourses, loadSettings, taskKey } from "../store.js";
import { mountBoard } from "../trainer-board.js";
import { ar, esc, spinner } from "../ui.js";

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
  // أتمّوا البرنامج ولم تُعتمد شهاداتهم بعد (منهم من لم يقيّم المنصة)
  const toCertify = users && issuedR.value ? [...completionMap(users.filter((u) => !u.banned), courses, settings, issuedR.value).values()].filter((c) => c.finished && !c.issued).length : 0;
  const num = (v) => (v == null ? "—" : ar(v));
  const tile = (href, ico, title, desc, stat, note = "", alert = false) => `
    <a class="adm-link ${alert ? "alert" : ""}" href="${href}">
      <span class="tile-icon">${icon(ico)}</span>
      <span class="adm-t"><b>${title}</b><small class="muted">${desc}</small></span>
      <span class="adm-n">${stat ? `<b>${stat}</b>` : ""}${note ? `<small>${note}</small>` : ""}</span>
    </a>`;
  const group = (title, tiles) => `<section class="card adm-group"><h2>${title}</h2>${tiles.join("")}</section>`;

  el.innerHTML = `
    <header class="admin-head"><h1 class="page-title">${icon("wrench")} لوحة التحكم</h1></header>
    <div id="board" class="board"></div>
    <nav class="adm-groups" aria-label="أقسام الإدارة">
      ${group("المتدربون", [
        tile("#/admin/users", "users", "المستخدمون", "إضافة واستيراد، وخيارات الدخول، والحظر", num(learners), "متدرباً"),
        tile("#/admin/groups", "puzzle", "المجموعات", "إعدادات خاصة لكل مجموعة ومواعيدها", num(Object.keys(settings.groups || {}).length), "مجموعة"),
        tile(toCertify ? "#/admin/reports/certs" : "#/admin/reports", "chart-column", "التقارير", "التقدّم والنشاط والشهادات والتقييم", toCertify ? ar(toCertify) : "", toCertify ? "🎓 بلا اعتماد" : "", toCertify > 0),
      ])}
      ${group("المهام والتصحيح", [
        tile("#/admin/grading", "circle-check", "تصحيح المهام", "المصحّح الآلي والمراجعة", num(pending), flagged ? `بالانتظار · 🚩 ${ar(flagged)}` : "بالانتظار", Boolean(pending || flagged)),
        tile("#/admin/grades", "clipboard-list", "درجات المهام", "درجة كل متدرب في كل مهمة", avg == null ? "—" : `${ar(avg)}٪`, "المتوسط"),
        tile("#/admin/tasks", "pin", "إدارة المهام", "حذف مهمة عن المتعلمين أو استرجاعها", `${ar(activeTasks)}/${ar(allTasks.length)}`, "فعّالة"),
      ])}
      ${group("المحتوى والإعدادات", [
        tile("#/admin/settings", "settings", "الإعدادات", "شروط الانتقال، والتصحيح، والفيديوهات", `${ar(settings.passScore)}٪`, "للنجاح"),
        tile("#/admin/skills", "library", "المهارات", "محتوى المهارات وتعديلها", num(live.length), "مهارة"),
        tile("#/admin/optional", "book-open", "الدروس الاختيارية", "لكل المتدربين أو لمجموعة", ar(live.reduce((n, c) => n + (c.lessons || []).filter((l) => isOptional(settings, c.id, l)).length, 0)), "درساً"),
        tile("#/admin/announce", "megaphone", "الإعلانات", "رسالة تصل كل متدرب في «ما الجديد»", "", ""),
      ])}
    </nav>
    <div id="board-more" class="board-more"></div>
    <p class="muted small adm-build">إصدار المنصة المنشور: <b dir="ltr">${esc(__BUILD__.sha)}</b> · بُني في ${esc(new Date(__BUILD__.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }))}</p>`;

  mountBoard(el.querySelector("#board"), { users, subs, courses, platform: settings, issued: issuedR.value || null, more: el.querySelector("#board-more") });
}
