// «المشاهدة كمتعلم»: يرى المدرّب المنصة كما تظهر لمتعلم بعينه (تقدّمه، ومهامه وتسليماته ودرجاته، وشهادته)
// دون كلمة مروره ودون أن يكتب شيئاً في حسابه. القراءة تتم بصلاحية المدرّب نفسه (قواعد قاعدة البيانات).
import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { emptyProgress } from "./engine.js";
import { applyGroupSettings, loadCertifiedBefore, state } from "./store.js";
import { esc, go } from "./ui.js";

export async function startViewAs(uid) {
  const [snap, certifiedBefore] = await Promise.all([getDoc(doc(db, "users", uid)), loadCertifiedBefore(uid)]);
  if (!snap.exists()) throw new Error("لم نجد ملف هذا المتدرب.");
  const data = snap.data();
  state.viewAs = { uid, name: data.name || "متدرب", adminProgress: state.viewAs?.adminProgress || state.progress };
  state.progress = { ...emptyProgress(), ...data, certifiedBefore };
  state.isAdmin = false; // تظهر الصفحات كما يراها المتعلم (المهارات المقفلة تبقى مقفلة)
  applyGroupSettings(); // وبإعدادات مجموعته
  state.quiz = null;
  paintViewBar();
  go("/");
  window.dispatchEvent(new Event("progress-changed"));
}

export function stopViewAs() {
  if (!state.viewAs) return;
  state.progress = state.viewAs.adminProgress;
  state.viewAs = null;
  state.isAdmin = true;
  applyGroupSettings();
  state.quiz = null;
  paintViewBar();
  go("/admin/users");
  window.dispatchEvent(new Event("progress-changed"));
}

/** شريط ثابت أعلى الصفحة يذكّر المدرّب بأنه في وضع المشاهدة، مع زر الخروج منه. */
export function paintViewBar() {
  document.querySelector(".viewas-bar")?.remove();
  document.body.classList.toggle("viewing-as", Boolean(state.viewAs));
  const name = document.querySelector(".topbar .user-name");
  if (name) name.textContent = state.progress?.name || "";
  if (!state.viewAs) return;
  const bar = document.createElement("div");
  bar.className = "viewas-bar";
  bar.setAttribute("role", "status");
  bar.innerHTML = `<span>👁️ تشاهد المنصة كما يراها <b>${esc(state.viewAs.name)}</b> · قراءة فقط، لا يُحفظ شيء</span>
    <button type="button" class="btn small">إنهاء المشاهدة والعودة إلى حسابي</button>`;
  bar.querySelector("button").addEventListener("click", stopViewAs);
  document.body.prepend(bar);
}

/** يمنع أي إجراء كتابة في وضع المشاهدة، ويعيد true إن كان ممنوعاً. */
export function blockedInViewAs(el) {
  if (!state.viewAs) return false;
  if (el) el.textContent = "أنت في وضع المشاهدة كمتعلم: لا يمكن التسليم أو الحفظ نيابةً عنه.";
  return true;
}
