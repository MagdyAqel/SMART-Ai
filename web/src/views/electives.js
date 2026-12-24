// «دروسي الاختيارية»: يختار المتعلم من القائمة عدداً من الدروس تدخل في شهادته (القواعد في ../electives.js).
import { electiveStatus } from "../electives.js";
import { icon } from "../icons.js";
import { lessonTasks, loadCourses, loadSettings, saveProgress, skillStatuses, state } from "../store.js";
import { ar, esc, progressBar, spinner, toast } from "../ui.js";
import { isVisitor, visitorCard } from "../visitor.js";

const count = (n) => (n === 1 ? "درساً واحداً" : n === 2 ? "درسين" : n <= 10 ? `${ar(n)} دروس` : `${ar(n)} درساً`);

/** سطر التذكير في الرئيسية و«مهامي». quiet: لا يظهر بعد اكتمال الاختيار. */
export function electivesLine(e, quiet = false) {
  if (e.locked || !e.need || (quiet && !e.left)) return "";
  const text = e.left
    ? `اختر ${count(e.need)} من ${ar(e.pool.length)} لشهادتك${e.counted.length ? `، وبقي أن تختار ${ar(e.left)}` : ""}.`
    : e.ok
      ? `أنجزت دروسك الاختيارية: ${ar(e.need)} من ${ar(e.need)}.`
      : `اخترت ${count(e.need)}، وأنجزت منها ${ar(e.doneCount)}.`;
  return `<a class="card el-line ${e.left ? "todo" : ""}" href="#/electives"><b>🎒 دروسي الاختيارية</b><span>${text}</span><span class="rules-more">${e.left ? "اختر الآن" : "عرض وتغيير"} ←</span></a>`;
}

export async function render(el) {
  el.innerHTML = spinner();
  const [courses, settings] = await Promise.all([loadCourses(), loadSettings()]);
  const statuses = skillStatuses(courses, state.progress, settings, state.isAdmin);
  const title = `<a class="back" href="#/tasks">→ مهامي</a><h1 class="page-title">🎒 دروسي الاختيارية</h1>`;
  if (isVisitor() && (!state.isAdmin || state.viewAs)) {
    el.innerHTML = title + visitorCard("اختيار الدروس");
    return;
  }

  function paint() {
    const e = electiveStatus(courses, state.progress, settings);
    if (e.locked) {
      el.innerHTML = `${title}<div class="card"><p>🎓 شهادتك معتمدة، ودرجاتك ونقاطك محفوظة كما هي. لا يلزمك اختيار شيء، والدروس كلها متاحة لك للفائدة.</p><a class="btn" href="#/courses">المهارات ←</a></div>`;
      return;
    }
    if (!e.need) {
      el.innerHTML = `${title}<div class="card"><p>الدروس الاختيارية متاحة لك كلها، ولا يلزمك منها شيء للشهادة.</p><a class="btn" href="#/courses">المهارات ←</a></div>`;
      return;
    }
    const full = e.left === 0;
    el.innerHTML = `${title}
      <p class="lead">اختر ${count(e.need)} من ${ar(e.pool.length)}. ما تختاره يدخل في شهادتك ودرجتك، والباقي متاح لك متى شئت.</p>
      <section class="card el-sum" role="status">
        <p><b>${e.ok ? "✅ أنجزت دروسك الاختيارية" : full ? "اكتمل اختيارك" : `بقي أن تختار ${count(e.left)}`}</b> <span class="muted">المختار ${ar(e.counted.length)} من ${ar(e.need)} · المنجز ${ar(e.doneCount)}</span></p>
        <div class="row">${progressBar((e.counted.length / e.need) * 100, "الدروس المختارة")}</div>
      </section>
      <ul class="el-grid">${e.pool
        .map((x) => {
          const on = e.keys.has(x.key);
          const task = lessonTasks(settings, x.c.id, x.l)[0];
          const st = statuses.get(x.c.id)?.status;
          const locked = st === "locked" || st === "soon";
          const tag = x.done ? '<span class="tag d1">✓ أنجزته</span>' : on ? '<span class="tag d2">✓ اخترته</span>' : "";
          // المنجز يُحسب وحده؛ وما لم يُنجز يُختار أو يُلغى، ولا يزيد المختار على العدد المطلوب
          const btn = x.done
            ? ""
            : `<button type="button" class="btn small ${on ? "" : "primary"}" data-pick="${esc(x.key)}" aria-pressed="${on}" ${!on && full ? "disabled" : ""}>${on ? "ألغِ الاختيار" : "اختر"}</button>`;
          return `<li class="card el-card ${on ? "on" : ""}">
            <p class="muted small">${esc(x.c.icon || "")} المهارة ${ar(x.c.number ?? x.c.order)}: ${esc(x.c.title)}</p>
            <h2>${esc(x.l.title)}</h2>
            <p class="small">⏱️ ${ar(x.l.minutes || 10)} دقيقة${task ? ` · 📌 ${esc(task.title)}` : ""}</p>
            <div class="row wrap between el-foot"><span>${tag}</span><span class="row wrap">${
              locked ? `<span class="muted small">🔒 يُفتح مع مهارته</span>` : `<a class="btn small ghost" href="#/lesson/${esc(x.c.id)}/${esc(x.l.id)}">افتح الدرس</a>`
            }${btn}</span></div>
          </li>`;
        })
        .join("")}</ul>
      ${full && !e.ok ? `<p class="muted small">${icon("repeat")} لتبديل درس، ألغِ اختياره أولاً ثم اختر غيره. الدرس المنجز يبقى محسوباً لك.</p>` : ""}`;
  }

  const onClick = (ev) => {
    const b = ev.target.closest?.("[data-pick]");
    if (!b || !el.contains(b)) return;
    if (state.viewAs) return toast("وضع المشاهدة للقراءة فقط.", "info");
    const key = b.dataset.pick;
    const e = electiveStatus(courses, state.progress, settings);
    const on = e.keys.has(key);
    if (!on && !e.left) return;
    // نحفظ ما يظهر مختاراً الآن (غير المنجز)، فلا يبقى اختيار قديم لا يراه المتعلم
    const picked = e.counted.filter((x) => !x.done && x.key !== key).map((x) => x.key);
    state.progress.electives = on ? picked : [...picked, key];
    saveProgress(state.progress);
    const y = scrollY;
    paint();
    scrollTo(0, y);
    el.querySelector(`[data-pick="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    if (!on && e.left === 1) toast("اكتمل اختيارك. تجد دروسك المختارة في «مهامي» مع المهام المطلوبة.", "success");
  };
  paint();
  el.addEventListener("click", onClick);
  return () => el.removeEventListener("click", onClick);
}
