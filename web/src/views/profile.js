// الملف الشخصي: يعدّل المتدرب اسمه بالعربية (يظهر في الشريط العلوي ولوحة الصدارة وتقارير المدرّب وشهاداته).
import { icon } from "../icons.js";
import { updateProfile } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase.js";
import { loadSettings, saveProgress, state } from "../store.js";
import { esc, toast } from "../ui.js";
import { blockedInViewAs } from "../viewas.js";

// حروف عربية وحركات ومسافات فقط
const ARABIC = /^[ء-غـ-ْٰٱ-ۓ\s]+$/;

/** يعيد رسالة الخطأ أو "" إن كان الاسم صالحاً. */
export function nameError(name) {
  if (!name) return "اكتب اسمك.";
  if (!ARABIC.test(name)) return "اكتب الاسم بالحروف العربية فقط، دون أرقام أو حروف إنجليزية أو رموز.";
  if (name.split(" ").length < 2) return "اكتب اسمك الأول واسم العائلة على الأقل.";
  if (name.length > 40) return "الاسم أطول من ٤٠ حرفاً.";
  return "";
}

export async function render(el) {
  const p = state.progress || {};
  el.innerHTML = `
    <h1 class="page-title">${icon("user")} ملفي الشخصي</h1>
    <form class="card narrow form" id="profile-form" novalidate>
      <label class="field">الاسم بالعربية
        <input id="profile-name" name="name" type="text" dir="rtl" lang="ar" autocomplete="name" maxlength="40" required value="${esc(p.name || "")}" placeholder="مثال: سارة أحمد العلي" />
      </label>
      <p class="muted small">يظهر هذا الاسم في أعلى المنصة، وفي لوحة الصدارة، وعند المدرّب في التقارير وتصحيح المهام. اكتبه بالحروف العربية، الاسم الأول واسم العائلة على الأقل.</p>
      <p class="form-error" id="profile-err" role="alert"></p>
      <div class="row"><button class="btn primary" type="submit">حفظ الاسم</button></div>
      <label class="check" id="mail-pref" hidden><input type="checkbox" name="mail" ${p.mailOff === true ? "" : "checked"} /> تنبيهات البريد: أرسلوا إليّ عند تصحيح مهامي، وقرب انتهاء التدريب، واعتماد شهادتي</label>
      <p class="muted small">البريد الإلكتروني: <span dir="ltr">${esc(state.user?.email || "")}</span></p>
    </form>`;
  const form = el.querySelector("#profile-form");
  const err = el.querySelector("#profile-err");
  // تظهر بعد أن يشغّل المدرّب خادم البريد
  Promise.all([getDoc(doc(db, "settings", "mailStatus")), loadSettings()])
    .then(([d, s]) => (el.querySelector("#mail-pref").hidden = !d.exists() || s?.mail?.on === false || p.role === "visitor"))
    .catch(() => {});
  form.mail.addEventListener("change", async () => {
    const off = !form.mail.checked;
    if (blockedInViewAs(err)) return void (form.mail.checked = off);
    form.mail.disabled = true;
    try {
      await setDoc(doc(db, "users", state.user.uid), { mailOff: off }, { merge: true });
      state.progress = { ...state.progress, mailOff: off };
      toast(off ? "أُوقفت تنبيهات البريد" : "ستصلك تنبيهات البريد", "success");
    } catch {
      form.mail.checked = off;
      err.textContent = "تعذّر الحفظ. تحقّق من الاتصال وحاول مرة أخرى.";
    } finally {
      form.mail.disabled = false;
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = form.name.value.trim().replace(/\s+/g, " ");
    if (blockedInViewAs(err)) return;
    const msg = nameError(name);
    err.textContent = msg;
    if (msg) return form.name.focus();
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await saveProgress({ ...state.progress, name });
      if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name }).catch(() => {});
      document.querySelectorAll(".topbar .user-name").forEach((n) => (n.textContent = name));
      form.name.value = name;
      toast("حُفظ اسمك", "success");
    } catch {
      err.textContent = "تعذّر حفظ الاسم. تحقّق من الاتصال وحاول مرة أخرى.";
    } finally {
      btn.disabled = false;
    }
  });
}
