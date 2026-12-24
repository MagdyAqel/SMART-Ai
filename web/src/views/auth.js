import { tourVideoHtml } from "../tour-video.js";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { FREE_PLAN, auth } from "../firebase.js";
import { loadPublicSettings, state } from "../store.js";
import { errorMessage, esc, toast } from "../ui.js";
import { sitePath } from "../base.js";
import { signupWindow, signupWindowText } from "../signup-window.js";
import { groupSignup } from "../groups.js";
import { BAD_LOGIN, HUMAN_ERROR, mountHuman } from "../human.js";

export async function render(root) {
  let mode = "signin";
  // طرق الدخول التي فعّلها المشرف من لوحة التحكم
  const { auth: opts, groupSignup: gs } = await loadPublicSettings();
  // التسجيل الذاتي مفتوح فقط داخل المدة التي حدّدها المشرف، وفي مدة تسجيل مجموعة المنضمين الجدد (إن حُدّدت)
  const win = signupWindow(opts);
  const gw = gs ? groupSignup(gs) : { ok: true };
  const day = (t) => new Date(t).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" });
  const groupNote = !gs
    ? ""
    : gw.ok
      ? gs.regUntil ? `📝 التسجيل في «${esc(gs.name)}» مفتوح حتى ${day(gs.regUntil - 1)}.` : ""
      : gw.reason === "before" ? `⏳ يُفتح التسجيل في «${esc(gs.name)}» ${day(gw.at)}.` : `انتهى التسجيل في «${esc(gs.name)}».`;
  const signupNow = win.open && gw.ok;
  root.innerHTML = `
  <main class="auth">
    <section class="auth-hero">
      <img class="auth-logo" src="${sitePath("/brand/logo.png")}" alt="شعار منصة التدريب الذكي" width="640" height="491" />
      <h1>منصة التدريب الذكي</h1>
      <p>برنامج تدريبي لتوظيف الذكاء الاصطناعي في التعليم: مهارات متدرّجة بفيديو وإنفوجرافيك وأمثلة واقعية، ومهام تطبيقية تُصحَّح آلياً، وشهادة إنجاز في الختام.</p>
      ${tourVideoHtml({ open: true })}
    </section>
    <section class="card auth-card">
      <div class="tabs" role="tablist" ${signupNow && opts.email ? "" : "hidden"}>
        <button role="tab" data-mode="signin" aria-selected="true">تسجيل الدخول</button>
        <button role="tab" data-mode="signup" aria-selected="false">حساب جديد</button>
      </div>
      ${signupNow ? (win.lastDay ? `<p class="muted small">${signupWindowText(win)}</p>` : "") : `<p class="muted small">${win.state === "before" || win.state === "after" ? `${signupWindowText(win)} ` : ""}${!gw.ok ? `${groupNote} ` : ""}الحسابات ينشئها مشرف المنصة. إن لم يكن لديك حساب فتواصل معه.</p>`}
      ${signupNow && groupNote ? `<p class="muted small">${groupNote}</p>` : ""}
      <form id="auth-form" novalidate ${opts.email ? "" : "hidden"}>
        <label class="field signup-only" hidden>الاسم
          <input name="name" autocomplete="name" maxlength="60" />
        </label>
        <label class="field">البريد الإلكتروني
          <input name="email" type="email" autocomplete="email" dir="ltr" required />
        </label>
        <label class="field">كلمة المرور
          <input name="password" type="password" autocomplete="current-password" dir="ltr" minlength="6" required />
        </label>
        <div id="human"></div>
        <p class="form-error" role="alert"></p>
        <button class="btn primary block" type="submit">دخول</button>
      </form>
      <button class="link" id="reset" ${opts.email ? "" : "hidden"}>نسيت كلمة المرور؟</button>
      <div class="divider" ${opts.email && opts.google ? "" : "hidden"}><span>أو</span></div>
      <button class="btn block" id="google" ${opts.google ? "" : "hidden"}>المتابعة بحساب Google</button>
      ${opts.email || opts.google ? "" : `<p class="form-error">الدخول متوقف مؤقتاً. تواصل مع مشرف المنصة.</p>`}
    </section>
  </main>`;

  const form = root.querySelector("#auth-form");
  const errorEl = root.querySelector(".form-error");
  const submit = form.querySelector("[type=submit]");
  const human = mountHuman(root.querySelector("#human"));
  root.querySelector("#human").addEventListener("human-ok", () => (errorEl.textContent = ""));

  function setMode(next) {
    mode = next;
    root.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === mode)));
    root.querySelector(".signup-only").hidden = mode !== "signup";
    form.password.autocomplete = mode === "signup" ? "new-password" : "current-password";
    submit.textContent = mode === "signup" ? "إنشاء الحساب" : "دخول";
    errorEl.textContent = "";
  }
  root.querySelectorAll("[role=tab]").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    if (!human.ok()) {
      errorEl.textContent = HUMAN_ERROR;
      return;
    }
    const email = form.email.value.trim();
    const password = form.password.value;
    submit.disabled = true;
    try {
      if (mode === "signup") {
        const name = form.name.value.trim();
        if (!name) throw { message: "اكتب اسمك ليظهر في لوحة الصدارة." };
        // onAuthStateChanged ينطلق قبل حفظ الاسم في الملف الشخصي، فنمرّره عبر الحالة.
        state.pendingName = name;
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      errorEl.textContent = errorMessage(err);
      if (BAD_LOGIN.includes(err?.code)) human.failed();
    } finally {
      submit.disabled = false;
    }
  });

  root.querySelector("#google").addEventListener("click", async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      errorEl.textContent = errorMessage(err);
    }
  });

  root.querySelector("#reset").addEventListener("click", async () => {
    const email = form.email.value.trim();
    if (!email) {
      errorEl.textContent = "اكتب بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور».";
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      toast("أرسلنا رابط إعادة التعيين إلى بريدك.", "success");
    } catch (err) {
      errorEl.textContent = errorMessage(err);
    }
  });
}
