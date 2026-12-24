// إدارة مهام الدروس: يحذف المشرف أي مهمة فتختفي عن المتعلمين، ويستطيع استرجاعها. الحذف يُحفظ في
// settings/platform.hiddenTasks، فلا يلغيه تحديث المحتوى، وتبقى التسليمات والدرجات السابقة كما هي.
import { icon } from "../icons.js";
import { arrayRemove, arrayUnion, doc, setDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { loadCourses, loadSettings, taskHidden, taskKey } from "../store.js";
import { ar, esc, spinner, toast, foldCards } from "../ui.js";

const KIND = { written: "📝 تقرير", prompt: "💬 أمر", image: "🖼️ صورة", video: "🎬 فيديو", file: "📎 ملف" };

export async function render(el) {
  el.innerHTML = spinner();
  const [skills, settings] = await Promise.all([loadCourses(), loadSettings(true)]);
  let all = 0;
  let hidden = 0;
  const groups = [...skills]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((skill) => {
      const rows = (skill.lessons || []).flatMap((l) =>
        (l.tasks || []).map((t) => {
          const key = taskKey(skill.id, l.id, t.id);
          const off = taskHidden(settings, key);
          all++;
          if (off) hidden++;
          return `<li class="task-row ${off ? "is-off" : ""}">
            <div class="grow"><b>${esc(t.title)}</b> ${off ? `<span class="tag d3">محذوفة</span>` : ""}
              <p class="muted small">الدرس: ${esc(l.title)} · ${KIND[t.type] || "📝"}</p></div>
            <a class="btn small ghost" href="#/task/${esc(skill.id)}/${esc(l.id)}/${esc(t.id)}">عرض</a>
            <button type="button" class="btn small ${off ? "primary" : "danger"}" data-key="${esc(key)}" data-off="${off}">${off ? "↩️ استرجاع" : "🗑️ حذف"}</button>
          </li>`;
        }),
      );
      return rows.length ? `<section class="card task-group" data-fold="${esc(skill.id)}"><h2>${esc(skill.title)} <span class="muted small">(${ar(rows.length)})</span></h2><ul class="task-list">${rows.join("")}</ul></section>` : "";
    })
    .join("");
  el.innerHTML = `
    <a class="back" href="#/admin">→ لوحة التحكم</a>
    <h1 class="page-title">${icon("pin")} إدارة مهام الدروس</h1>
    <p class="lead">المهام الفعّالة: ${ar(all - hidden)} من ${ar(all)}. المهمة المحذوفة تختفي عن المتعلمين من الدرس ومن «مهامي»، وتبقى تسليماتها ودرجاتها السابقة. يمكنك استرجاعها في أي وقت.</p>
    ${groups}`;
  foldCards(el, ".task-group");
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-key]");
    if (!b) return;
    const off = b.dataset.off === "true";
    b.disabled = true;
    try {
      await setDoc(doc(db, "settings", "platform"), { hiddenTasks: off ? arrayRemove(b.dataset.key) : arrayUnion(b.dataset.key) }, { merge: true });
      await loadSettings(true);
      toast(off ? "استُرجعت المهمة وصارت ظاهرة للمتعلمين" : "حُذفت المهمة من عند المتعلمين · يمكنك استرجاعها", "success");
      render(el);
    } catch {
      b.disabled = false;
      toast("تعذّر الحفظ. تحقّق من الاتصال وحاول مرة أخرى.");
    }
  });
}
