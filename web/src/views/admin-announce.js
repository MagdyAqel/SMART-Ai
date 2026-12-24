// الإعلانات (الإدارة): رسالة تصل كل متدرب في «ما الجديد».
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase.js";
import { icon } from "../icons.js";
import { errorMessage, esc, toast } from "../ui.js";
import { BUILTIN, loadUpdates } from "../updates.js";

export async function render(el) {
  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <section class="card" id="announce">
      <h1 class="page-title">${icon("megaphone")} الإعلانات («ما الجديد»)</h1>
      <p class="muted small">يظهر لكل متدرب في نافذة عند فتح المنصة، وفي صفحة «ما الجديد» مع جرس بعدد الجديد. المهارات والدروس والفيديوهات الجديدة أو المحدَّثة تُعلَن تلقائياً مع كل نشر؛ استخدم هذا النموذج لما تريد قوله بنفسك.</p>
      <details class="fold-card inner"><summary><h2>📣 إعلان جديد</h2></summary><form id="announce-form" class="form">
        <label class="field">العنوان<input name="title" maxlength="80" required placeholder="مثال: فيديو جديد في درس Gemini" /></label>
        <label class="field">النص<textarea name="text" rows="3" maxlength="600" required placeholder="ما الذي تغيّر؟ وأين يجده المتدرب؟"></textarea></label>
        <label class="field">رابط داخل المنصة (اختياري)<input name="link" maxlength="200" dir="ltr" placeholder="#/course/skill-04" /></label>
        <p class="form-error" role="alert"></p>
        <button class="btn primary" type="submit">📣 انشر الإعلان</button>
      </form></details>
      <details class="fold-card inner"><summary><h2>الإعلانات الحالية</h2></summary>
      <ul class="upd-admin" id="announce-list"><li class="muted">…</li></ul></details>
    </section>`;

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
}
