// صفحة التسجيل برابط المجموعة: تعمل قبل تسجيل الدخول (حساب جديد)، ولمن له حساب بلا مجموعة. انظر join.js وpledge.js.
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile,
} from "firebase/auth";
import { sitePath } from "../base.js";
import { auth } from "../firebase.js";
import { groupSignup } from "../groups.js";
import { BAD_LOGIN, HUMAN_ERROR, mountHuman } from "../human.js";
import { icon } from "../icons.js";
import { JOIN_FIELDS, infoError, joinExisting, loadJoin } from "../join.js";
import { PLEDGE_TITLE, pledgeHtml } from "../pledge.js";
import { loadPublicSettings, state } from "../store.js";
import { errorMessage, esc, go, spinner, toast } from "../ui.js";
import { nameError } from "./profile.js";

const day = (t) => new Date(t).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const clean = (v) => String(v || "").trim().replace(/\s+/g, " ");

const head = `<img class="verify-logo" src="${sitePath("/brand/logo.png")}" alt="شعار منصة التدريب الذكي" /><p class="verify-org">منصة التدريب الذكي</p>`;

function statusHtml(link) {
  const s = groupSignup(link);
  if (s.ok) return { ok: true, html: `<p class="join-when">${icon("calendar")} التسجيل مفتوح${s.until ? ` حتى نهاية ${day(s.until - 1)}` : ""}.</p>` };
  const t = s.reason === "before" ? `يبدأ التسجيل في هذه المجموعة ${day(s.at)}. احفظ الرابط وعُد إليه في موعده.`
    : s.reason === "after" ? `انتهى التسجيل في هذه المجموعة ${day(s.at - 1)}. تواصل مع المدرّب إن فاتك.`
    : "التسجيل في هذه المجموعة مغلق الآن. تواصل مع المدرّب.";
  return { ok: false, html: `<p class="join-when off">${icon("lock")} ${t}</p>` };
}

const fieldsHtml = (link) =>
  (link.fields || []).filter((k) => JOIN_FIELDS[k]).map((k) => {
    const f = JOIN_FIELDS[k];
    return `<label class="field">${f.label}<input name="i-${k}" maxlength="${f.max}" ${f.dir ? `dir="${f.dir}"` : ""} ${f.mode ? `inputmode="${f.mode}"` : ""} required /></label>`;
  }).join("");

const pledgeBlock = (link) => `
  <fieldset class="g-win"><legend>${PLEDGE_TITLE}</legend>
    ${pledgeHtml(link.terms)}
    <label class="check"><input type="checkbox" name="agree" /> <span>قرأت الشروط والتعهّد كاملين، وأوافق عليهما وألتزم بهما.</span></label>
  </fieldset>`;

const readInfo = (form, link) => Object.fromEntries((link.fields || []).filter((k) => form[`i-${k}`]).map((k) => [k, clean(form[`i-${k}`].value)]));

/**
 * user: المستخدم الداخل (أو null)، وprofile: ملفه (أو null إن لم يُنشأ له ملف بعد).
 * retry(): يعيد تجهيز الحساب بعد كتابة state.pendingJoin (لمن له حساب دخول بلا ملف في المنصة).
 */
export async function renderJoin(root, code, { user = null, profile = null, isAdmin = false, retry = null, inApp = false } = {}) {
  const wrap = (html) => (inApp ? `<section class="card join-card">${html}</section>` : `<main class="verify-page join-page"><section class="card join-card">${head}${html}</section></main>`);
  root.innerHTML = wrap(spinner("نجهّز صفحة التسجيل…"));
  let link, opts;
  try {
    [link, { auth: opts }] = await Promise.all([loadJoin(code), loadPublicSettings()]);
  } catch {
    root.innerHTML = wrap(`<h1>تعذّر فتح الرابط الآن</h1><p>تحقّق من اتصالك بالإنترنت وأعد المحاولة.</p><button class="btn primary" id="again">إعادة المحاولة</button>`);
    root.querySelector("#again").addEventListener("click", () => renderJoin(root, code, { user, profile, isAdmin, retry, inApp }));
    return;
  }
  const home = `<p class="muted small"><a href="#/">← الذهاب إلى المنصة</a></p>`;
  if (!link) {
    root.innerHTML = wrap(`<h1>رابط التسجيل غير صالح</h1><p>قد يكون المدرّب أصدر رابطاً جديداً لهذه المجموعة. اطلب منه الرابط الأحدث.</p>${home}`);
    return;
  }
  const st = statusHtml(link);
  const title = `<h1>التسجيل في «${esc(link.name)}»</h1>`;
  if (isAdmin) {
    root.innerHTML = wrap(`${title}${st.html}<p class="muted">أنت داخل بحساب المدرّب، وهذه معاينة لما يوافق عليه الطالب. لتجربة التسجيل نفسه افتح الرابط في نافذة خاصة.</p>
      <p>البيانات المطلوبة: الاسم والبريد${(link.fields || []).map((k) => JOIN_FIELDS[k] && ` · ${JOIN_FIELDS[k].label}`).filter(Boolean).join("")}</p>
      <h2>${PLEDGE_TITLE}</h2>${pledgeHtml(link.terms)}<p><a class="btn" href="#/admin/groups">→ المجموعات</a></p>`);
    return;
  }
  if (profile) {
    if (profile.group === link.group && profile.pledge) {
      root.innerHTML = wrap(`${title}<p>${icon("circle-check")} أنت عضو في هذه المجموعة، ووافقت على التعهّد. لا يلزمك شيء آخر.</p><a class="btn primary" href="#/">ابدأ التدريب</a>`);
      return;
    }
    if (profile.group && profile.group !== link.group) {
      root.innerHTML = wrap(`${title}<p>حسابك مسجّل في مجموعة أخرى، فلا ينقلك هذا الرابط. إن كان عليك الانتقال فتواصل مع المدرّب.</p><a class="btn primary" href="#/">الذهاب إلى المنصة</a>`);
      return;
    }
  }
  if (!st.ok) {
    root.innerHTML = wrap(`${title}${st.html}${home}`);
    return;
  }

  // ---- من دخل بحسابه: يكمل البيانات ويوافق
  if (user) {
    root.innerHTML = wrap(`${title}${st.html}
      <p class="muted small">أنت داخل بحساب <b dir="ltr">${esc(user.email || "")}</b>. ${inApp ? "" : '<button type="button" class="link" id="out">ليس حسابك؟ خروج</button>'}</p>
      <form id="join-form" novalidate>
        ${profile ? "" : `<label class="field">الاسم بالعربية كما تريده في الشهادة<input name="name" maxlength="40" autocomplete="name" value="${esc(user.displayName || "")}" required /></label>`}
        ${fieldsHtml(link)}${pledgeBlock(link)}
        <p class="form-error" role="alert"></p>
        <button class="btn primary block" type="submit">${profile?.group ? "تأكيد التعهّد" : "الانضمام إلى المجموعة"}</button>
      </form>`);
    root.querySelector("#out")?.addEventListener("click", () => signOut(auth));
    const form = root.querySelector("#join-form"), err = root.querySelector(".form-error"), btn = form.querySelector("[type=submit]");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const info = readInfo(form, link);
      const name = profile ? profile.name || "" : clean(form.name.value);
      err.textContent = (profile ? "" : nameError(name)) || infoError(link.fields, info) || (form.agree.checked ? "" : "اقرأ التعهّد ثم ضع علامة الموافقة عليه.");
      if (err.textContent) return;
      btn.disabled = true;
      try {
        if (profile) {
          await joinExisting(user.uid, { link, info, name });
          toast(`انضممت إلى «${link.name}». أهلاً بك!`, "success", 6000);
          location.hash = "#/";
          location.reload();
        } else {
          state.pendingJoin = { link, info, name };
          await retry();
        }
      } catch (e2) {
        err.textContent = e2?.code === "permission-denied" ? errorMessage({ code: "app/join-closed" }) : errorMessage(e2);
        btn.disabled = false;
      }
    });
    return;
  }

  // ---- حساب جديد (أو دخول من له حساب)
  root.innerHTML = wrap(`${title}${st.html}
    <div class="tabs" role="tablist">
      <button type="button" role="tab" data-mode="signup" aria-selected="true">حساب جديد</button>
      <button type="button" role="tab" data-mode="signin" aria-selected="false">لدي حساب</button>
    </div>
    <form id="join-form" novalidate>
      <div class="new-only">
        <label class="field">الاسم بالعربية كما تريده في الشهادة<input name="name" maxlength="40" autocomplete="name" placeholder="الاسم الأول واسم العائلة على الأقل" required /></label>
        ${fieldsHtml(link)}
      </div>
      <div ${opts.email ? "" : "hidden"}>
        <label class="field">البريد الإلكتروني<input name="email" type="email" autocomplete="email" dir="ltr" required /></label>
        <label class="field">كلمة المرور <span class="muted small new-only">(٦ أحرف على الأقل)</span><input name="password" type="password" autocomplete="new-password" dir="ltr" minlength="6" required /></label>
      </div>
      <div class="new-only">${pledgeBlock(link)}</div>
      <div id="human" ${opts.email ? "" : "hidden"}></div>
      <p class="muted small old-only" hidden>بعد الدخول تكمل بياناتك وتوافق على التعهّد.</p>
      <p class="form-error" role="alert"></p>
      <button class="btn primary block" type="submit" ${opts.email ? "" : "hidden"}>إنشاء الحساب والانضمام</button>
    </form>
    <div class="divider" ${opts.email && opts.google ? "" : "hidden"}><span>أو</span></div>
    <button class="btn block" id="google" type="button" ${opts.google ? "" : "hidden"}>المتابعة بحساب Google</button>`);
  const form = root.querySelector("#join-form"), err = root.querySelector(".form-error"), btn = form.querySelector("[type=submit]");
  const human = mountHuman(root.querySelector("#human"));
  root.querySelector("#human").addEventListener("human-ok", () => (err.textContent = ""));
  let mode = "signup";
  const setMode = (m) => {
    mode = m;
    root.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === m)));
    root.querySelectorAll(".new-only").forEach((x) => (x.hidden = m !== "signup"));
    root.querySelector(".old-only").hidden = m === "signup";
    form.password.autocomplete = m === "signup" ? "new-password" : "current-password";
    btn.textContent = m === "signup" ? "إنشاء الحساب والانضمام" : "دخول";
    err.textContent = "";
  };
  root.querySelectorAll("[role=tab]").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  /** يتحقق من بيانات الحساب الجديد ويعيدها، أو null مع رسالة الخطأ. */
  const collect = () => {
    const info = readInfo(form, link), name = clean(form.name.value);
    err.textContent = nameError(name) || infoError(link.fields, info) || (form.agree.checked ? "" : "اقرأ التعهّد ثم ضع علامة الموافقة عليه.");
    return err.textContent ? null : { link, info, name };
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const email = form.email.value.trim(), password = form.password.value;
    const j = mode === "signup" ? collect() : null;
    if (mode === "signup" && !j) return;
    if (!human.ok()) {
      err.textContent = HUMAN_ERROR;
      return;
    }
    btn.disabled = true;
    try {
      if (j) {
        state.pendingJoin = j; // onAuthStateChanged ينطلق فور إنشاء الحساب، فيقرأ البيانات من الحالة
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: j.name });
      } else await signInWithEmailAndPassword(auth, email, password);
    } catch (e2) {
      state.pendingJoin = null;
      err.textContent = e2?.code === "auth/email-already-in-use" ? "هذا البريد له حساب في المنصة. اختر «لدي حساب» وادخل بكلمة مرورك، ثم أكمل الانضمام." : errorMessage(e2);
      if (BAD_LOGIN.includes(e2?.code)) human.failed();
      btn.disabled = false;
    }
  });
  root.querySelector("#google").addEventListener("click", async () => {
    err.textContent = "";
    const j = mode === "signup" ? collect() : null;
    if (mode === "signup" && !j) return;
    state.pendingJoin = j;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (e2) {
      state.pendingJoin = null;
      err.textContent = errorMessage(e2);
    }
  });
}

/** داخل المنصة (متدرب مسجّل الدخول فتح الرابط). */
export const render = (el, { code }) => {
  if (!/^[a-z0-9]{10,24}$/.test(code)) return go("/");
  return renderJoin(el, code, { user: state.user, profile: state.progress, isAdmin: state.isAdmin, inApp: true });
};
