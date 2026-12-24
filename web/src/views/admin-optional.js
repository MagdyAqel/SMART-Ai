// الدروس الاختيارية (الإدارة): يحدّد المدرّب أي درس من كل المهارات اختياري، للجميع أو لمجموعة بعينها.
// التخزين: settings/platform.optionalLessons = { "skill-16__voice-clone": true|false }، وللمجموعة
// settings/platform.groups[معرّف].overrides.optionalLessons. ما لم يُحدَّد يبقى كما في ملف المهارة. القاعدة: engine.js (isOptional).
import { deleteField, doc, updateDoc } from "firebase/firestore";
import { ELECTIVE_DEFAULT, electiveCount, electivePool } from "../electives.js";
import { isOptional, lessonKey } from "../engine.js";
import { db } from "../firebase.js";
import { effectiveSettings, groupsOf } from "../groups.js";
import { icon } from "../icons.js";
import { loadCourses, loadPlatformSettings } from "../store.js";
import { ar, errorMessage, esc, spinner, toast, foldCards } from "../ui.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, first] = await Promise.all([loadCourses(), loadPlatformSettings(true)]);
  let platform = first;
  let scope = ""; // "" الإعداد العام، أو معرّف مجموعة
  const skills = courses.filter((c) => !c.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  function paint() {
    const groups = groupsOf(platform);
    const ids = Object.keys(groups).sort((a, b) => (groups[a].name || "").localeCompare(groups[b].name || "", "ar"));
    const settings = scope ? effectiveSettings(platform, { group: scope }) : platform;
    let n = 0;
    const pool = new Set(electivePool(skills, settings).map((x) => x.key));
    const need = electiveCount(settings);
    const own = scope ? groups[scope]?.overrides?.electiveCount : platform.electiveCount;
    const html = skills
      .map((s) => {
        const rows = (s.lessons || []).map((l) => {
          const opt = isOptional(settings, s.id, l);
          if (opt) n++;
          return `<li class="task-row"><div class="grow"><b>${esc(l.title)}</b> ${pool.has(lessonKey(s.id, l.id)) ? '<span class="tag opt-tag">🎒 من قائمة الاختيار</span>' : opt ? '<span class="tag opt-tag">اختياري</span>' : ""}</div>
            <button type="button" class="btn small ${opt ? "" : "ghost"}" data-key="${esc(lessonKey(s.id, l.id))}" data-opt="${opt}">${opt ? "اجعله مطلوباً" : "اجعله اختيارياً"}</button></li>`;
        });
        const k = (s.lessons || []).filter((l) => isOptional(settings, s.id, l)).length;
        return rows.length ? `<section class="card task-group" data-fold="${esc(s.id)}"><h2>${ar(s.number ?? s.order)}. ${esc(s.title)} ${k ? `<span class="tag opt-tag">${ar(k)} اختياري</span>` : ""}</h2><ul class="task-list">${rows.join("")}</ul></section>` : "";
      })
      .join("");
    el.innerHTML = `
      <a class="back" href="#/admin">→ لوحة التحكم</a>
      <h1 class="page-title">${icon("book-open")} الدروس الاختيارية</h1>
      <p class="lead">الدرس الاختياري يبقى متاحاً مع مهمته وعليه وسم «اختياري»، ولا يدخل في الشهادة ولا في فتح المهارة التالية ولا في الدرجة النهائية. أما دروس «قائمة الاختيار» فيختار كل متدرب عدداً منها يدخل في شهادته ودرجته.</p>
      <section class="card">
        <label class="field">الاختيار يسري على
          <select id="opt-scope"><option value="">كل المتدربين (الإعداد العام)</option>${ids
            .map((id) => `<option value="${esc(id)}" ${id === scope ? "selected" : ""}>مجموعة: ${esc(groups[id].name)}</option>`)
            .join("")}</select></label>
        <p class="muted small">الاختيارية الآن: <b>${ar(n)}</b>. ${scope ? "ما تغيّره هنا يسري على هذه المجموعة وحدها، وما لم تغيّره يبقى كالإعداد العام." : "وما حدّدته لمجموعة بعينها يتقدّم على الإعداد العام."}</p>
      </section>
      <section class="card">
        <h2>🎒 قائمة الاختيار (${ar(pool.size)} دروس)</h2>
        <label class="field">كم درساً يختار المتدرب منها؟
          <select id="el-count">${scope ? `<option value="" ${own === undefined ? "selected" : ""}>كالإعداد العام</option>` : ""}${Array.from({ length: pool.size + 1 }, (_, i) => i)
            .map((i) => `<option value="${i}" ${(scope ? own === i : need === i) ? "selected" : ""}>${i ? ar(i) : "٠ (كلها اختيارية بلا شرط)"}</option>`)
            .join("")}</select></label>
        <p class="muted small">يختارها المتدرب من صفحة «دروسي الاختيارية»، وما أنجزه منها يُحسب له ولو لم يختره. وإن جعلت درساً منها مطلوباً خرج من القائمة ولزم الجميع.</p>
      </section>
      ${html}`;
    foldCards(el, ".task-group");
    el.querySelector("#opt-scope").addEventListener("change", (e) => {
      scope = e.target.value;
      paint();
    });
    el.querySelector("#el-count").addEventListener("change", async (e) => {
      const v = e.target.value;
      const path = scope ? `groups.${scope}.overrides.electiveCount` : "electiveCount";
      try {
        await updateDoc(doc(db, "settings", "platform"), { [path]: v === "" || (!scope && Number(v) === ELECTIVE_DEFAULT) ? deleteField() : Number(v) });
        platform = await loadPlatformSettings(true);
        paint();
        toast("حُفظ عدد الدروس الاختيارية.", "success");
      } catch (err) {
        paint();
        toast(errorMessage(err), "error");
      }
    });
  }

  // المستمع على حاوية الصفحة الداخلية لا على el، فلا يتكرر عند إعادة فتح الصفحة
  const onClick = async (e) => {
    const b = e.target.closest?.("[data-key][data-opt]");
    if (!b || !el.contains(b)) return;
    b.disabled = true;
    const key = b.dataset.key;
    const value = b.dataset.opt !== "true";
    const base = scope ? `groups.${scope}.overrides.optionalLessons` : "optionalLessons";
    // إعداد المجموعة إن عاد مطابقاً لما هو أعلاه يُحذف، فيبقى تابعاً للعام
    const lesson = skills.flatMap((s) => (s.lessons || []).map((l) => ({ s, l }))).find((x) => lessonKey(x.s.id, x.l.id) === key);
    const inherited = scope ? isOptional({ ...platform, groupName: groupsOf(platform)[scope]?.name }, lesson.s.id, lesson.l) : null;
    try {
      await updateDoc(doc(db, "settings", "platform"), { [`${base}.${key}`]: value === inherited ? deleteField() : value });
      platform = await loadPlatformSettings(true);
      const y = scrollY;
      paint();
      scrollTo(0, y);
      toast(value ? "صار الدرس اختيارياً." : "صار الدرس مطلوباً.", "success");
    } catch (err) {
      b.disabled = false;
      toast(errorMessage(err), "error");
    }
  };
  paint();
  el.addEventListener("click", onClick);
  return () => el.removeEventListener("click", onClick);
}
