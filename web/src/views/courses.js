// خريطة المهارات: كل المهارات ظاهرة دائماً، والانتقال يكون بعد اجتياز الاختبار البعدي للسابقة.
import { bindTilt } from "../depth.js";
import { mapHtml, mountMap } from "../skill-map3d.js";
import { loadCourses, loadSettings, lockReason, requireTasksMode, skillPassScore, skillStatuses, state } from "../store.js";
import { ar, esc, progressBar, spinner } from "../ui.js";

const LABEL = {
  passed: "مكتملة",
  open: "متاحة",
  locked: "مقفلة",
  soon: "قريباً",
};
const ICON = { passed: "✓", open: "▶", locked: "🔒", soon: "⏳" };

/** طريقة العرض المختارة: خريطة مجسّمة (الأصل) أو بطاقات بترتيب القالب. */
const VIEW_KEY = "smart-ai:skills-view";
const savedView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "map";
  } catch {
    return "map";
  }
};

/** ما بقي في مهارة اجتيز اختبارها البعدي، ويقفل المهارة التالية. */
function pendingNote(p) {
  const parts = [];
  if (p.tasks) parts.push(`${p.mode === "passed" ? "اجتياز" : "تسليم"} ${p.tasks === 1 ? "مهمة واحدة باقية" : `${ar(p.tasks)} مهام باقية`}`);
  if (p.videos) parts.push(`مشاهدة ${p.videos === 1 ? "فيديو واحد باقٍ" : `${ar(p.videos)} فيديوهات باقية`}`);
  return `اجتزت الاختبار البعدي، وبقي ${parts.join(" و")} لتُفتح المهارة التالية.`;
}

export async function render(el) {
  el.innerHTML = spinner();
  const [skills, settings] = await Promise.all([loadCourses(), loadSettings()]);
  const statuses = skillStatuses(skills, state.progress, settings, state.isAdmin);
  const ordered = [...skills].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const active = ordered.filter((s) => !s.comingSoon);
  const passed = active.filter((s) => statuses.get(s.id).status === "passed").length;

  const noteOf = (s, st, pending) =>
    st.status === "locked"
      ? lockReason(st, settings)
      : st.status === "soon"
        ? "يُضاف محتواها قريباً"
        : pending
          ? `${pendingNote(st.pending)} أفضل نتيجة ${ar(st.result.best)}%`
          : st.status === "passed"
            ? `أفضل نتيجة ${ar(st.result.best)}%`
            : st.result
              ? `محاولاتك: ${ar(st.result.attempts)} · أفضل نتيجة ${ar(st.result.best)}%`
              : `${ar(s.lessons?.length || 0)} دروس · ${ar(s.intro?.minutes || 0)} دقيقة`;
  const items = ordered.map((s) => {
    const st = statuses.get(s.id);
    const pending = st.status === "passed" && st.pending;
    const num = s.number ?? s.order;
    return {
      s, st, pending, num,
      note: noteOf(s, st, pending),
      state: pending ? "open" : st.status,
      mark: st.status === "passed" && !pending ? "✓" : ar(num),
      href: st.status === "passed" || st.status === "open" ? `#/course/${esc(s.id)}` : "",
      label: `<span aria-hidden="true">${pending ? "📌" : ICON[st.status]}</span> ${pending ? (st.pending.tasks ? "مهمة باقية" : "فيديو باقٍ") : LABEL[st.status]}`,
    };
  });
  // موضع المتدرب: أول مهارة مفتوحة لم تكتمل
  const here = items.find((x) => x.state === "open") || null;

  const cardsHtml = () => `<ol class="skill-map">${items
    .map(({ s, num, note, state: cls, mark, href, label }) => {
      const tag = href ? "a" : "div";
      return `<li class="skill-node ${cls}">
          <${tag} class="skill-card" ${href ? `href="${href}" data-tilt` : 'aria-disabled="true"'}>
            <span class="skill-num" aria-hidden="true">${mark}</span>
            ${
              s.cover
                ? `<span class="skill-cover"><img src="${esc(s.cover)}" alt="" loading="lazy" /></span>`
                : `<span class="skill-icon" aria-hidden="true">${esc(s.icon || "📘")}</span>`
            }
            <span class="skill-body">
              <span class="skill-kicker">المهارة ${ar(num)}</span>
              <span class="skill-title">${esc(s.title)}</span>
              <span class="skill-desc">${esc(s.description || "")}</span>
              <span class="skill-note">${esc(note)}</span>
            </span>
            <span class="skill-status">${label}</span>
          </${tag}>
        </li>`;
    })
    .join("")}</ol>`;
  const map3dHtml = () =>
    mapHtml(
      items.map((x) => ({
        num: x.num, title: x.s.title, cover: x.s.cover, icon: x.s.icon || "📘",
        state: x.state, current: x === here, mark: x.mark, href: x.href, label: x.label, note: x.note,
      })),
    );

  el.innerHTML = `
    <header class="skills-head">
      <div>
        <h1 class="page-title">مهارات البرنامج</h1>
        <p class="lead">تنتقل إلى المهارة التالية عندما تجتاز الاختبار البعدي للمهارة الحالية بنسبة ${ar(settings.passScore)}% أو أكثر${requireTasksMode(settings) === "off" ? "" : requireTasksMode(settings) === "passed" ? "، وتجتاز مهامها" : "، وتسلّم مهامها"}.</p>
      </div>
      <div class="overall">
        <span class="muted small">إنجازك في البرنامج</span>
        <b>${ar(passed)} من ${ar(ordered.length)} مهارات</b>
        ${progressBar((passed / Math.max(1, ordered.length)) * 100, "إنجازك في البرنامج")}
      </div>
    </header>
    <div class="map-bar">
      ${here ? `<a class="map-here" href="${here.href}"><span class="muted small">موضعك الآن</span><b>المهارة ${ar(here.num)}: ${esc(here.s.title)}</b><span class="small">${esc(here.note)}</span></a>` : "<span></span>"}
      <div class="view-switch" role="group" aria-label="طريقة العرض">
        <button type="button" data-view="map">خريطة</button><button type="button" data-view="cards">بطاقات</button>
      </div>
    </div>
    <div id="skills-view"></div>`;

  const box = el.querySelector("#skills-view");
  let stopMap = () => {};
  const show = (view) => {
    stopMap();
    box.innerHTML = view === "cards" ? cardsHtml() : map3dHtml();
    stopMap = view === "cards" ? () => {} : mountMap(box);
    el.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  };
  show(savedView());
  el.querySelector(".view-switch").addEventListener("click", (e) => {
    const v = e.target.closest("[data-view]")?.dataset.view;
    if (!v) return;
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* لا تخزين */
    }
    show(v);
  });
  const stopTilt = bindTilt(box);
  return () => {
    stopMap();
    stopTilt();
  };
}
