import "./import-drafts.js"; // أولاً: قبل قراءة الصفحة المطلوبة من الرابط
import { icon } from "./icons.js";
import "./styles.css";
import { applyMotion } from "./depth.js";
import { applyTheme, savedThemeId } from "./themes.js";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { FREE_PLAN, auth, db, isConfigured } from "./firebase.js";
import { collection, getDocs, query, where } from "firebase/firestore";
import { dueReviews } from "./engine.js";
import { announceBadges } from "./badges.js";
import { gradingPolicy, loadCourses, loadPlatformSettings, loadProgress, loadPublicSettings, loadSettings, startProgressSync, state, stopProgressSync, syncLeaderboard } from "./store.js";
import { groupAccess, groupOf, pageOpen } from "./groups.js";
import { notifyTimer } from "./group-timer.js";
import { startActivity, stopActivity } from "./activity.js";
import { startAutoGrader, stopAutoGrader, stopSubmissions } from "./grading.js";
import { errorMessage, esc, go, toast } from "./ui.js";
import * as authView from "./views/auth.js";
import * as dashboard from "./views/dashboard.js";
import * as courses from "./views/courses.js";
import * as course from "./views/course.js";
import * as lesson from "./views/lesson.js";
import * as quiz from "./views/quiz.js";
import * as review from "./views/review.js";
import * as generate from "./views/generate.js";
import * as tutor from "./views/tutor.js";
import * as admin from "./views/admin.js";
import * as adminCourse from "./views/admin-course.js";
import * as task from "./views/task.js";
import * as performance from "./views/performance.js";
import * as posttest from "./views/posttest.js";
import * as themes from "./views/themes.js";
import * as changePassword from "./views/change-password.js";
import * as adminUsers from "./views/admin-users.js";
import * as adminGroups from "./views/admin-groups.js";
import * as rateView from "./views/rate.js";
import { isComplete, loadMyRating, ratingProgress, ratingRequired } from "./rating.js";
import * as adminReports from "./views/admin-reports.js";
import * as adminGrading from "./views/admin-grading.js";
import * as profile from "./views/profile.js";
import { paintViewBar } from "./viewas.js";
import * as verifyView from "./views/verify.js";
import * as joinView from "./views/join.js";
import { joinCodeOf } from "./join.js";
import { startMediaResume } from "./media-resume.js";
import { startUpdateCheck } from "./app-update.js";
import { startVideoStats, stopVideoStats } from "./video-stats.js";
import { installQuality } from "./quality.js";
installQuality();

// وصلنا بتحويل من الرابط القديم (عامل خدمة سابق)، أو إلى الاحتياطي لأن الأساسي متوقف: نُعلم المتعلم ونُنظّف الرابط
const arrival = new URLSearchParams(location.search);
if (arrival.get("from") === "firebase" || arrival.has("stay")) {
  history.replaceState(null, "", location.pathname + location.hash);
  const text = arrival.has("stay") ? "الرابط الأساسي متوقف مؤقتاً، وهذه النسخة الاحتياطية." : "هذا هو الرابط الأساسي للمنصة الآن. احفظه في المفضلة.";
  setTimeout(() => toast(`${text} حسابك وتقدّمك كما هما؛ ادخل بالبريد وكلمة المرور نفسيهما.`, "info", 12000), 800);
}
import { lastPlace, rememberPlace } from "./last-place.js";
import { newRequired, showNewContentOnce } from "./new-content.js";
import * as tasksView from "./views/tasks.js";
import * as adminSettings from "./views/admin-settings.js";
import * as adminAnnounce from "./views/admin-announce.js";
import * as adminSkills from "./views/admin-skills.js";
import * as adminTasks from "./views/admin-tasks.js";
import * as adminOptional from "./views/admin-optional.js";
import * as electivesView from "./views/electives.js";
import * as adminGrades from "./views/admin-grades.js";
import * as certificate from "./views/certificate.js";
import * as updatesView from "./views/updates.js";
import * as rulesView from "./views/rules.js";
import { loadUpdates, showUpdatesOnce, unreadCount } from "./updates.js";
import { sitePath } from "./base.js";

const routes = [
  { re: /^\/$/, view: dashboard, nav: "home" },
  { re: /^\/courses$/, view: courses, nav: "courses" },
  { re: /^\/course\/([\w-]+)$/, view: course, nav: "courses", keys: ["courseId"] },
  { re: /^\/lesson\/([\w-]+)\/([\w-]+)$/, view: lesson, nav: "courses", keys: ["courseId", "lessonId"] },
  { re: /^\/quiz$/, view: quiz, nav: null },
  { re: /^\/review$/, view: review, nav: "review" },
  { re: /^\/generate$/, view: generate, nav: "generate", ai: true },
  { re: /^\/tutor$/, view: tutor, nav: "tutor", ai: true },
  { re: /^\/task\/([\w-]+)\/([\w-]+)\/([\w-]+)$/, view: task, nav: "courses", keys: ["courseId", "lessonId", "taskId"] },
  { re: /^\/performance$/, view: performance, nav: "performance" },
  { re: /^\/posttest\/([\w-]+)$/, view: posttest, nav: "courses", keys: ["courseId"] },
  { re: /^\/themes$/, view: themes, nav: null },
  { re: /^\/profile$/, view: profile, nav: null },
  { re: /^\/tasks$/, view: tasksView, nav: "tasks" },
  { re: /^\/electives$/, view: electivesView, nav: "tasks" },
  { re: /^\/certificate$/, view: certificate, nav: "certificate" },
  { re: /^\/updates$/, view: updatesView, nav: "updates" },
  { re: /^\/rules$/, view: rulesView, nav: "tasks" },
  { re: /^\/rate$/, view: rateView, nav: "rate" },
  { re: /^\/admin\/tasks$/, view: adminTasks, nav: "admin", admin: true },
  { re: /^\/admin\/optional$/, view: adminOptional, nav: "admin", admin: true },
  { re: /^\/admin\/grades$/, view: adminGrades, nav: "admin", admin: true },
  { re: /^\/admin$/, view: admin, nav: "admin", admin: true },
  { re: /^\/admin\/settings$/, view: adminSettings, nav: "admin", admin: true },
  { re: /^\/admin\/announce$/, view: adminAnnounce, nav: "admin", admin: true },
  { re: /^\/admin\/skills$/, view: adminSkills, nav: "admin", admin: true },
  { re: /^\/admin\/users$/, view: adminUsers, nav: "admin", admin: true },
  { re: /^\/join\/([\w-]+)$/, view: joinView, nav: "home", keys: ["code"] },
  { re: /^\/admin\/groups$/, view: adminGroups, nav: "admin", admin: true },
  { re: /^\/admin\/reports$/, view: adminReports, nav: "reports", admin: true },
  { re: /^\/admin\/reports\/([a-z]+)$/, view: adminReports, nav: "reports", admin: true, keys: ["card"] },
  { re: /^\/admin\/grading$/, view: adminGrading, nav: "admin", admin: true },
  { re: /^\/admin\/course\/([\w-]+)$/, view: adminCourse, nav: "admin", admin: true, keys: ["courseId"] },
];

const NAV = [
  { id: "home", href: "/", icon: "house", label: "الرئيسية" },
  { id: "courses", href: "/courses", icon: "compass", label: "المهارات" },
  { id: "tasks", href: "/tasks", icon: "pin", label: "مهامي" },
  { id: "review", href: "/review", icon: "repeat", label: "المراجعة" },
  { id: "performance", href: "/performance", icon: "chart-line", label: "أدائي" },
  { id: "certificate", href: "/certificate", icon: "graduation-cap", label: "شهادتي" },
  { id: "updates", href: "/updates", icon: "bell", label: "ما الجديد" },
  { id: "rate", href: "/rate", icon: "star", label: "تقييم المنصة", learner: true },
  { id: "generate", href: "/generate", icon: "sparkles", label: "اختبار ذكي", ai: true },
  { id: "tutor", href: "/tutor", icon: "bot", label: "المدرّب", ai: true },
  { id: "reports", href: "/admin/reports", icon: "chart-column", label: "التقارير", admin: true },
  { id: "admin", href: "/admin", icon: "settings", label: "الإدارة", admin: true },
];

const root = document.getElementById("app");
let cleanup = null;
let currentNav = null;
window.addEventListener("progress-changed", () => {
  renderNav(currentNav);
  announceBadges(state.courses); // شارة جديدة بعد درس أو مهمة أو اختبار
});
// وصلت نسخة أحدث من المهارات من الخادم: نعيد عرض صفحات التصفّح فقط (لا نقطع درساً أو اختباراً جارياً)
window.addEventListener("courses-changed", () => {
  const path = location.hash.slice(1).split("?")[0] || "/";
  const browsing = path === "/" || path === "/courses" || path.startsWith("/course/");
  // صفحة الدرس: نحدّثها (مثلاً فيديو أُعيد إنتاجه) ما لم يبدأ المتدرب المشاهدة
  const idleLesson = path.startsWith("/lesson/") && ![...document.querySelectorAll("video")].some((v) => v.currentTime > 0);
  if (browsing || idleLesson) route();
});

function shell() {
  root.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#/"><img class="brand-logo" src="${sitePath("/brand/logo.png")}" alt="" width="40" height="31" /> منصة التدريب الذكي</a>
      <div class="user">
        <a class="btn ghost small" href="#/profile" title="ملفي الشخصي: تعديل الاسم">${icon("user")} <span class="user-name">${esc(state.progress?.name || "")}</span></a>
        <a class="btn ghost small" href="#/themes" title="قالب العرض" aria-label="قالب العرض">${icon("palette")} <span class="user-name">القالب</span></a>
        <button class="btn ghost small" id="sign-out">خروج</button>
      </div>
    </header>
    <nav class="nav" aria-label="القائمة الرئيسية"></nav>
    <main id="view" tabindex="-1"></main>`;
  root.querySelector("#sign-out").addEventListener("click", () => signOut(auth));
}

function renderNav(active) {
  currentNav = active;
  const nav = root.querySelector(".nav");
  if (!nav) return;
  const due = state.progress ? dueReviews(state.progress.review, Date.now()).length : 0;
  const news = state.progress && !state.isAdmin ? unreadCount() : 0;
  const items = NAV.filter((n) => (!n.admin || state.isAdmin) && !(n.learner && state.isAdmin && !state.viewAs) && !(n.id === "rate" && !state.isAdmin && !state.rating && !ratingProgress(state.courses, state.progress).open) && !(n.ai && FREE_PLAN));
  const link = (n) => `<a href="#${n.href}" class="${n.id === active ? "active" : ""}" ${n.id === active ? 'aria-current="page"' : ""}>
        <span class="nav-i">${icon(n.icon)}</span><span>${n.label}</span>${
          n.id === "review" && due
            ? `<b class="badge" aria-label="${due} أسئلة مستحقة">${due}</b>`
            : n.id === "updates" && news
              ? `<b class="badge" aria-label="${news} تحديثات جديدة">${news}</b>`
              : ""
        }</a>`;
  // على الهاتف: أربعة أبواب رئيسية وزر «المزيد» لبقيتها (تسعة عناصر في سطر واحد كانت صغيرة يصعب ضغطها وقراءتها)
  const main = state.isAdmin && !state.viewAs ? ["home", "courses", "reports", "admin"] : ["home", "courses", "tasks", "review"];
  const rest = items.filter((n) => !main.includes(n.id));
  const inRest = rest.some((n) => n.id === active);
  nav.classList.remove("open");
  nav.innerHTML = `${items.map((n) => (main.includes(n.id) ? link(n) : `<span class="nav-dup">${link(n)}</span>`)).join("")}
    <button type="button" class="nav-more ${inRest ? "active" : ""}" aria-expanded="false" aria-controls="nav-rest"><span class="nav-i">${icon("menu")}</span><span>المزيد</span>${news ? `<b class="badge" aria-label="${news} تحديثات جديدة">${news}</b>` : ""}</button>
    <div class="nav-rest" id="nav-rest">${rest.map(link).join("")}</div>`;
  const more = nav.querySelector(".nav-more");
  const set = (on) => {
    nav.classList.toggle("open", on);
    more.setAttribute("aria-expanded", String(on));
  };
  more.addEventListener("click", () => set(!nav.classList.contains("open")));
  nav.onclick = (e) => e.target.closest("a") && set(false);
  nav.onkeydown = (e) => {
    if (e.key === "Escape" && nav.classList.contains("open")) {
      set(false);
      more.focus();
    }
  };
}
document.addEventListener("click", (e) => {
  const nav = root.querySelector(".nav.open");
  if (nav && !nav.contains(e.target)) {
    nav.classList.remove("open");
    nav.querySelector(".nav-more")?.setAttribute("aria-expanded", "false");
  }
});

// صفحة التحقق من الشهادة: عامة، تعمل دون تسجيل دخول وبلا قوائم المنصة
const verifyCode = () => (location.hash.match(/^#\/verify\/([\w-]+)/) || [])[1];
let onVerify = false;
function showVerify() {
  const code = verifyCode();
  if (!code) return false;
  onVerify = true;
  verifyView.render(root, code);
  return true;
}

let lastPath = null;
let lastDepth = 0;
let enterTimer = 0;
let resumed = false;
async function route() {
  // ننتظر تحميل تقدّم المتدرب قبل عرض أي صفحة (أثناء تسجيل الدخول)
  if (!state.user || !state.progress) return;
  const [path, qs] = (location.hash.slice(1) || "/").split("?");
  // أول عرض بعد فتح المنصة على صفحتها الرئيسية: نعيد المتعلم إلى آخر درس أو مهمة كان فيها
  if (!resumed) {
    resumed = true;
    const last = !state.viewAs && path === "/" && lastPlace(state.user.uid);
    if (last) {
      toast("عدنا بك إلى حيث توقفت");
      return go(last.path);
    }
  }
  if (!state.viewAs) rememberPlace(state.user.uid, path);
  const match = routes.map((r) => ({ r, m: path.match(r.re) })).find((x) => x.m);
  if (!match || (match.r.admin && !state.isAdmin) || (match.r.ai && FREE_PLAN)) return go("/");
  const params = Object.fromEntries((match.r.keys || []).map((k, i) => [k, decodeURIComponent(match.m[i + 1])]));
  if (typeof cleanup === "function") cleanup();
  cleanup = null;
  // مجموعة المتدرب مغلقة أو خارج فترة إتاحتها: صفحة تنبيه بدل المحتوى (ما يبقى متاحاً في groups.js: pageOpen)
  if (!state.isAdmin && !state.platform) await loadPlatformSettings().catch(() => {});
  const access = state.isAdmin ? { ok: true } : groupAccess(groupOf(state.platform, state.progress));
  if (!pageOpen(access, path)) {
    renderNav(null);
    const g = groupOf(state.platform, state.progress);
    const day = (ms) => new Date(ms).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const msg = {
      closed: "مجموعتك مغلقة حالياً. سيُعلمك المدرّب حين تُفتح.",
      before: `تُفتح مجموعتك ${access.at ? day(access.at) : "قريباً"}. ننتظرك!`,
      after: `انتهت فترة إتاحة مجموعتك ${access.at ? `(كان آخر يوم ${day(access.at - 1)})` : ""}. تواصل مع المدرّب إن احتجت إلى تمديدها.`,
    }[access.reason];
    const old = document.getElementById("view");
    const view = old.cloneNode(false);
    old.replaceWith(view);
    view.innerHTML = `<div class="card narrow group-gate"><h1>${icon("puzzle")} ${esc(g?.name || "مجموعتك")}</h1><p>${esc(msg)}</p>${
      pageOpen(access, "/certificate")
        ? `<p class="muted small">تبقى صفحتا الشهادة وتقييم المنصة متاحتين لك. وإن سلّمت مهمة قبل الإغلاق فستُحتسب درجتها حين تُصحَّح.</p>
          <p class="row wrap"><a class="btn primary" href="#/certificate">${icon("graduation-cap")} شهادتي</a><a class="btn" href="#/rate">${icon("star")} تقييم المنصة</a></p>`
        : ""
    }</div>`;
    return;
  }
  // تقييم المنصة يظهر تلقائياً بعد اجتياز أكثر من نصف المهارات: يُفتح مرة واحدة،
  // وإن كان إلزامياً (لوحة التحكم أو إعداد المجموعة) تُقفل المنصة حتى يرسل المتدرب تقييمه
  if (!state.isAdmin && !state.viewAs && !["/rate", "/profile", "/themes"].includes(path)) {
    const rp = ratingProgress(await loadCourses().catch(() => state.courses), state.progress);
    if (rp.open && !isComplete(await loadMyRating())) {
      const key = `smart-ai:rate-shown:${state.user.uid}`;
      let shown = false;
      try {
        shown = Boolean(localStorage.getItem(key));
        localStorage.setItem(key, "1");
      } catch {
        /* لا تخزين */
      }
      if (ratingRequired(state.settings)) {
        toast("⭐ قيّم المنصة أولاً، ثم تُفتح لك.");
        return go("/rate");
      }
      if (!shown) {
        toast("🎉 اجتزت أكثر من نصف المهارات! شاركنا رأيك في المنصة.", "success", 6000);
        return go("/rate");
      }
    }
  }
  renderNav(match.r.nav);
  // عنصر جديد لكل صفحة حتى لا تبقى مستمعات الأحداث من الصفحة السابقة.
  const old = document.getElementById("view");
  const view = old.cloneNode(false);
  old.replaceWith(view);
  window.scrollTo(0, 0);
  // انتقال بين الصفحات: الدخول إلى صفحة أعمق من جهة، والرجوع من الجهة الأخرى
  const depth = path.split("/").filter(Boolean).length;
  if (lastPath !== null && lastPath !== path) view.classList.add(depth < lastDepth ? "page-back" : "page-in");
  lastPath = path;
  lastDepth = depth;
  clearTimeout(enterTimer);
  try {
    cleanup = await match.r.view.render(view, params, new URLSearchParams(qs || ""));
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="card error">تعذّر عرض الصفحة: ${esc(errorMessage(err))}</div>`;
  }
  view.focus({ preventScroll: true });
  enterTimer = setTimeout(() => view.classList.remove("page-in", "page-back"), 500);
}

function notConfigured() {
  root.innerHTML = `<main class="center"><div class="card narrow">
    <h1>إعداد Firebase مطلوب</h1>
    <p>انسخ الملف <code>web/.env.example</code> إلى <code>web/.env.local</code> واملأه ببيانات تطبيق الويب من Firebase Console، ثم أعد تشغيل الخادم.</p>
    <p class="muted">للتجربة المحلية دون مشروع حقيقي: ضع <code>VITE_USE_EMULATORS=true</code> وشغّل محاكيات Firebase.</p>
  </div></main>`;
}

applyTheme(savedThemeId());
applyMotion();
startMediaResume();
startUpdateCheck();

// تطبيق قابل للتثبيت: عامل الخدمة يحفظ الواجهة والصور على الجهاز (في النسخة المنشورة فقط)
// يعمل على الرابط الأساسي (GitHub Pages، المسار /SMART-Ai/) وعلى الاحتياطي (Firebase، المسار /)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  const base = import.meta.env.BASE_URL;
  const register = () => navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register);
}

if (!isConfigured) {
  notConfigured();
} else {
  window.addEventListener("hashchange", () => {
    if (showVerify()) return;
    // خرج من صفحة التحقق: نعيد بناء الواجهة
    if (onVerify) return location.reload();
    // غير المسجّل: ينتقل بين صفحة الدخول وصفحة التسجيل برابط مجموعة
    if (authReady && !state.user) return showSignedOut();
    route();
  });
  let authReady = false;
  const showSignedOut = async () => {
    const code = joinCodeOf();
    cleanup = code ? await joinView.renderJoin(root, code) : await authView.render(root);
  };
  const onUser = async (user) => {
    authReady = true;
    if (showVerify()) return;
    if (typeof cleanup === "function") cleanup();
    cleanup = null;
    state.user = user;
    state.viewAs = null;
    resumed = false;
    paintViewBar();
    state.progress = null;
    state.courses = null;
    state.quiz = null;
    state.settings = null;
    if (!user) {
      state.pendingName = null;
      stopActivity();
      stopVideoStats();
      stopProgressSync();
      stopAutoGrader();
      stopSubmissions();
      state.isAdmin = false;
      await showSignedOut();
      return;
    }
    root.innerHTML = `<main class="center">${'<div class="loading"><span class="spin"></span>جارٍ تجهيز حسابك…</div>'}</main>`;
    try {
      const token = await user.getIdTokenResult();
      state.isAdmin = token.claims.admin === true;
      await loadProgress(user);
      // قالب العرض المحفوظ في الحساب يتبع المتدرب على كل أجهزته
      if (state.progress.theme) applyTheme(state.progress.theme);
    } catch (err) {
      // حساب دخول بلا ملف فتح رابط مجموعة: يكمل بياناته ويوافق على التعهّد، ثم نعيد تجهيز حسابه
      if (err?.code === "app/join-needed" && joinCodeOf()) return joinView.renderJoin(root, joinCodeOf(), { user, retry: () => onUser(user) });
      root.innerHTML = `<main class="center"><div class="card error narrow">${
        String(err?.code || "").startsWith("app/") ? "" : "تعذّر تحميل حسابك: "
      }${esc(errorMessage(err))}${
        String(err?.code || "").startsWith("app/") ? "" : `<p class="muted small" dir="ltr" style="word-break:break-all">${esc(`${err?.code || ""} ${err?.message || ""}`.trim().slice(0, 300))}</p>`
      }<p><button class="btn" id="out">خروج</button></p></div></main>`;
      root.querySelector("#out").addEventListener("click", () => signOut(auth));
      return;
    }
    startActivity(user.uid);
    startVideoStats(user.uid);
    startProgressSync(user.uid);
    // المصحّح الآلي الخلفي: يعمل في متصفح المدرّب (إن أضاف مفتاح Gemini) ما دامت المنصة مفتوحة
    if (state.isAdmin) startAutoGrader();
    const enter = () => {
      // انضم الآن برابط مجموعته: نبدأ من الرئيسية
      if (state.joined) {
        toast(`انضممت إلى «${state.joined}». أهلاً بك!`, "success", 6000);
        state.joined = null;
        history.replaceState(null, "", "#/");
      }
      shell();
      paintViewBar();
      // إشعار بالوقت الباقي على انتهاء التدريب في مجموعة المتدرب، في كل مرة يفتح المنصة
      route().then(() => {
        if (!state.isAdmin && !state.viewAs && state.user?.uid === user.uid) setTimeout(notifyTimer, 1200);
      });
      // إشعار «محتوى جديد مطلوب» مرة واحدة لكل دفعة، لمن أنهى المهارات السابقة
      if (!state.isAdmin)
        Promise.all([loadCourses(), loadSettings()])
          .then(([skills, settings]) => {
            if (state.user?.uid !== user.uid) return;
            // صف لوحة الصدارة بالنظام الموحّد (نقاط الإنجاز والمستوى من ١٠)
            syncLeaderboard();
            showNewContentOnce(user.uid, newRequired(skills, state.progress, settings));
          })
          .catch(() => {})
          // ثم «ما الجديد»: الجرس بعدد التحديثات، ونافذتها إن لم تظهر نافذة المحتوى المطلوب
          .then(() => loadUpdates())
          .then((list) => {
            if (state.user?.uid !== user.uid) return;
            renderNav(currentNav);
            if (!document.querySelector(".new-content-modal")) showUpdatesOnce(list);
          })
          .catch(() => {});
      // مهلة المراجعة: ما انتهت مهلته من تسليمات المتعلم يُصحَّح الآن عند فتحه المنصة
      if (!state.isAdmin && !state.viewAs) gradeMyDue().catch(() => {});
    };
    // حساب أنشأه المشرف بكلمة مرور مؤقتة: يغيّرها أولاً
    if (state.progress.mustChangePassword && user.providerData.some((p) => p.providerId === "password")) {
      changePassword.render(root, enter);
      return;
    }
    enter();
  };
  onAuthStateChanged(auth, onUser);
}

/**
 * يطلب من خادم التصحيح تصحيح ما يخص المتعلم ولم يُصحَّح:
 *  - مع مهلة المراجعة: ما انتهت مهلته (الخادم يتحقق من المهلة بنفسه).
 *  - مع التصحيح الفوري: كل تسليم بقي «بانتظار التصحيح» أكثر من عشر دقائق (تعذّر تصحيحه لحظة التسليم:
 *    ضغط لدى Gemini أو انقطاع)، فلا يبقى معلّقاً حتى يفتح المدرّب المنصة.
 */
async function gradeMyDue() {
  const url = (await loadPublicSettings()).graderUrl;
  if (!url || !auth.currentUser) return;
  const post = async (body) => {
    const r = await fetch(url, { method: "POST", body: JSON.stringify({ idToken: await auth.currentUser.getIdToken(), ...body }) });
    return r.json().catch(() => ({}));
  };
  let graded = 0;
  // المنتظر وحده (قراءة واحدة إن لم يوجد)، ولا يُستدعى الخادم إلا إن وُجد ما حان تصحيحه
  const { delayH } = gradingPolicy(await loadSettings());
  const snap = await getDocs(query(collection(db, "users", auth.currentUser.uid, "submissions"), where("status", "==", "submitted")));
  if (snap.empty) return;
  if (delayH) {
    const oldest = Math.min(...snap.docs.map((x) => x.data().createdAt?.toMillis?.() || Date.now()));
    if (Date.now() < oldest + delayH * 3600_000) return;
    const d = await post({ action: "due" });
    graded = d.ok ? d.graded || 0 : 0;
  } else {
    const stuck = snap.docs.filter((x) => (x.data().createdAt?.toMillis?.() || Date.now()) < Date.now() - 10 * 60_000).slice(0, 3);
    for (const x of stuck) {
      const d = await post({ path: x.ref.path }).catch(() => ({}));
      if (d.ok && typeof d.pct === "number") graded++;
    }
  }
  if (graded) toast(graded === 1 ? "صُحّحت مهمة كانت بانتظار التصحيح؛ تجد درجتها في «مهامي»." : `صُحّحت ${graded} مهام كانت بانتظار التصحيح؛ تجد درجاتها في «مهامي».`, "success");
}
