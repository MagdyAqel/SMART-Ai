// الشارات والإنجازات (اقتراح ٦، ديسمبر 2026): شارات صغيرة تُحسب من تقدّم المتدرب نفسه (لا تُخزَّن في الخادم)،
// تظهر في «الرئيسية» مع الشارة التالية الأقرب، ويُهنَّأ المتدرب بإشعار حين يكسب شارة جديدة.
import { icon } from "./icons.js";
import { activeStreak } from "./engine.js";
import { state } from "./store.js";
import { watchedPct } from "./video-watch.js";
import { ar, esc, toast } from "./ui.js";

/** تعريف الشارات: ما يُعدّ لكل شارة، والهدف. */
const DEFS = [
  { id: "first-lesson", icon: "🚀", art: "rocket", tier: "bronze", title: "الانطلاقة", desc: "أنهيت أول درس", of: "lessons", goal: 1 },
  { id: "lessons-10", icon: "📚", art: "book-open", tier: "silver", title: "قارئ نَهِم", desc: "أنهيت ١٠ دروس", of: "lessons", goal: 10 },
  { id: "lessons-30", icon: "🧠", art: "brain", tier: "gold", title: "باحث متعمّق", desc: "أنهيت ٣٠ درساً", of: "lessons", goal: 30 },
  { id: "first-task", icon: "📌", art: "pin", tier: "bronze", title: "أول مهمة", desc: "اجتزت أول مهمة تطبيقية", of: "tasksPassed", goal: 1 },
  { id: "tasks-10", icon: "🛠️", art: "hammer", tier: "silver", title: "يد ماهرة", desc: "اجتزت ١٠ مهام", of: "tasksPassed", goal: 10 },
  { id: "perfect-1", icon: "💯", art: "badge-check", tier: "silver", title: "درجة كاملة", desc: "حصلت على ١٠٠ في مهمة", of: "perfect", goal: 1 },
  { id: "perfect-5", icon: "⭐", art: "star", tier: "gold", title: "نجم المهام", desc: "خمس مهام بدرجة كاملة", of: "perfect", goal: 5 },
  { id: "skill-1", icon: "🎓", art: "graduation-cap", tier: "bronze", title: "أول مهارة", desc: "اجتزت أول اختبار بعدي", of: "skills", goal: 1 },
  { id: "skill-3", icon: "🏅", art: "medal", tier: "silver", title: "ثلاث مهارات", desc: "اجتزت ٣ مهارات", of: "skills", goal: 3 },
  { id: "skill-half", icon: "🏆", art: "trophy", tier: "gold", title: "نصف الطريق", desc: "اجتزت نصف المهارات", of: "skills", goal: "half" },
  { id: "skill-all", icon: "👑", art: "crown", tier: "diamond", title: "المسار كاملاً", desc: "اجتزت كل المهارات", of: "skills", goal: "all" },
  { id: "streak-3", icon: "🔥", art: "flame", tier: "bronze", title: "ثلاثة أيام متتالية", desc: "تعلّمت ٣ أيام متتالية", of: "streak", goal: 3 },
  { id: "streak-7", icon: "☄️", art: "zap", tier: "gold", title: "أسبوع بلا انقطاع", desc: "تعلّمت ٧ أيام متتالية", of: "streak", goal: 7 },
  { id: "videos-10", icon: "🎬", art: "clapperboard", tier: "silver", title: "مشاهد مثابر", desc: "شاهدت ١٠ فيديوهات كاملة", of: "videos", goal: 10 },
];

/** الأعداد الحالية للمتدرب. */
function counts(skills, p) {
  const live = (skills || []).filter((c) => !c.comingSoon);
  const tasks = Object.values(p?.tasks || {});
  return {
    lessons: Object.keys(p?.completed || {}).length,
    tasksPassed: tasks.filter((t) => t?.passed).length,
    perfect: tasks.filter((t) => (t?.best || 0) >= 100).length,
    skills: live.filter((c) => p?.postTests?.[c.id]?.passed).length,
    streak: Math.max(p?.streak || 0, activeStreak(p || {})),
    videos: Object.values(p?.videos || {}).filter((w) => watchedPct(w) >= 90).length,
    total: live.length,
  };
}

/** كل الشارات مع حالتها: { ...def, goal, have, earned }. */
export function badges(skills, p = state.progress) {
  const n = counts(skills, p);
  return DEFS.map((d) => {
    const goal = d.goal === "half" ? Math.max(1, Math.ceil(n.total / 2)) : d.goal === "all" ? Math.max(1, n.total) : d.goal;
    const have = Math.min(goal, n[d.of] || 0);
    return { ...d, goal, have, earned: have >= goal };
  });
}

const TIERS = { bronze: "برونزية", silver: "فضية", gold: "ذهبية", diamond: "ماسية" };
const EDGE = [-4, -2, 0, 2, 4].map((z) => `<i style="--z:${z}px"></i>`).join("");

/** ميدالية مجسّمة: قرص بسُمك ووجهين. الوجه: الرمز، والظهر: شرط الكسب. غير المكتسبة داكنة بحلقة تبيّن ما أُنجز منها. */
function medalHtml(b) {
  const pct = Math.round((b.have / b.goal) * 100);
  const state = b.earned ? `مكتسبة، ${TIERS[b.tier]}` : `لم تُكسب بعد، ${ar(b.have)} من ${ar(b.goal)}`;
  return `<li><button type="button" class="medal ${b.earned ? `on t-${b.tier}` : "off"}" style="--p:${pct}" aria-pressed="false" aria-label="${esc(`${b.title}: ${b.desc} (${state})`)}">
      <span class="medal-stage"><span class="medal-coin">${EDGE}<span class="mf face">${icon(b.art)}</span><span class="mf rear">${esc(b.desc)}</span></span></span>
      <span class="b-title">${esc(b.title)}</span>
      <span class="b-desc muted small">${b.earned ? TIERS[b.tier] : `${ar(b.have)} / ${ar(b.goal)}`}</span></button></li>`;
}

/** قلب الميداليات بالضغط (تفويض على حاوية الصفحة). */
export function bindMedals(root) {
  root.addEventListener("click", (e) => {
    const m = e.target.closest(".medal");
    if (m) m.setAttribute("aria-pressed", String(m.getAttribute("aria-pressed") !== "true"));
  });
}

/** بطاقة «شاراتي» في الرئيسية. */
export function badgesHtml(skills) {
  const list = badges(skills);
  const got = list.filter((b) => b.earned).length;
  // الشارة التالية الأقرب: أعلى نسبة إنجاز بين غير المكتسبة
  const next = list.filter((b) => !b.earned).sort((a, b) => b.have / b.goal - a.have / a.goal)[0];
  return `<section class="card badges-card" aria-label="شاراتي">
    <div class="row between wrap"><h2>${icon("medal")} شاراتي</h2><span class="muted">${ar(got)} من ${ar(list.length)}</span></div>
    ${
      next
        ? `<p class="badge-next">الشارة التالية: <b>${esc(next.title)}</b> · ${esc(next.desc)}
            <span class="badge-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${next.goal}" aria-valuenow="${next.have}"><i style="width:${Math.round((next.have / next.goal) * 100)}%"></i></span>
            <span class="muted small">${ar(next.have)} / ${ar(next.goal)}</span></p>`
        : `<p class="badge-next">كسبت كل الشارات!</p>`
    }
    <p class="muted small">اضغط أي ميدالية لتقلبها وترى كيف تُكسب.</p>
    <ul class="badge-grid">${list.map(medalHtml).join("")}</ul>
  </section>`;
}

const KEY = (uid) => `smart-ai:badges:${uid}`;
/** يهنّئ المتدرب بالشارات الجديدة منذ آخر مرة (أول مرة: يسجّل الموجود دون إشعارات). */
export function announceBadges(skills) {
  const uid = state.user?.uid;
  if (!uid || state.viewAs || state.isAdmin || !skills?.length || !state.progress) return;
  const earned = badges(skills).filter((b) => b.earned);
  let seen;
  try {
    seen = JSON.parse(localStorage.getItem(KEY(uid)) || "null");
  } catch {
    return;
  }
  const fresh = seen ? earned.filter((b) => !seen.includes(b.id)) : [];
  try {
    localStorage.setItem(KEY(uid), JSON.stringify(earned.map((b) => b.id)));
  } catch {
    /* لا تخزين */
  }
  if (fresh.length === 1) toast(`🏅 شارة جديدة: ${fresh[0].icon} ${fresh[0].title} · ${fresh[0].desc}`, "success", 6000);
  else if (fresh.length > 1) toast(`🏅 كسبت ${ar(fresh.length)} شارات جديدة: ${fresh.map((b) => b.icon).join(" ")}`, "success", 6000);
}
