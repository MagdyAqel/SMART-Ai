// إشعار «محتوى جديد مطلوب» للمتعلمين الذين أنهوا المهارات السابقة.
// المحتوى الجديد يُعلَّم في ملفات المهارات بالحقل added (تاريخ الإضافة) على المهارة أو الدرس:
//   • درس جديد داخل مهارة اجتازها المتعلم ولم يسلّم مهمته بعد
//   • مهارة جديدة لم يجتزها، متى اجتاز كل المهارات السابقة لها
import { isOptional } from "./engine.js";
import { icon } from "./icons.js";
import { lessonTasks, resultView, skillStatuses, taskKey } from "./store.js";
import { esc } from "./ui.js";

/** قائمة المطلوب الجديد للمتعلم الحالي (فارغة إن لم يكن فيه شيء). */
export function newRequired(skills, progress, settings) {
  const statuses = skillStatuses(skills, progress, settings, false);
  const res = progress?.tasks || {};
  const v = resultView(settings);
  const done = (sid, l) => lessonTasks(settings, sid, l).every((t) => {
    const r = res[taskKey(sid, l.id, t.id)];
    return r && (r.passed || !v.pass);
  });
  const ordered = [...skills].filter((s) => !s.comingSoon).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const items = [];
  let allBeforePassed = true;
  for (const s of ordered) {
    const st = statuses.get(s.id)?.status;
    if (s.added && st !== "passed") {
      if (allBeforePassed) items.push({ kind: "skill", skill: s, added: s.added });
    } else if (st === "passed") {
      // تشمل المهارة المضافة حديثاً إن اجتازها المتعلم ثم زيد فيها درس
      for (const l of s.lessons || []) {
        // addedOn: تاريخ الإضافة الحقيقي لدرس لا يقفل المهارة التالية على أحد (added فيه تاريخ بعيد)
        if (l.added && !isOptional(settings, s.id, l) && !done(s.id, l)) items.push({ kind: "lesson", skill: s, lesson: l, added: l.addedOn || l.added });
      }
    }
    if (!s.added && st !== "passed") allBeforePassed = false;
  }
  return items;
}

const itemHtml = (it) =>
  it.kind === "skill"
    ? `<li>🆕 مهارة جديدة: <a href="#/course/${esc(it.skill.id)}">${esc(it.skill.icon || "")} المهارة ${esc(it.skill.number ?? it.skill.order)}: ${esc(it.skill.title)}</a></li>`
    : `<li>🆕 درس جديد في مهارة «${esc(it.skill.title)}»: <a href="#/lesson/${esc(it.skill.id)}/${esc(it.lesson.id)}">${esc(it.lesson.title)}</a> (ومهمته)</li>`;

/** بطاقة الإشعار في الرئيسية و«مهامي». */
export function newContentBanner(items) {
  if (!items.length) return "";
  return `<section class="card new-content" role="status">
    <h2>${icon("bell")} أُضيف محتوى جديد مطلوب</h2>
    <p>أُضيفت إلى البرنامج مهارات ودروس جديدة إلزامية لإكمال البرنامج والحصول على الشهادة. أكمِل ما يلي:</p>
    <ul>${items.map(itemHtml).join("")}</ul>
  </section>`;
}

const seenKey = (uid, stamp) => `smart-ai:new-content:${stamp}:${uid}`;

/** نافذة تظهر مرة واحدة لكل دفعة محتوى جديدة (حسب تاريخ الإضافة) عند فتح المنصة. */
export function showNewContentOnce(uid, items) {
  if (!items.length || document.querySelector(".new-content-modal")) return;
  const stamp = items.map((i) => i.added).sort().pop();
  try {
    if (localStorage.getItem(seenKey(uid, stamp)) === "1") return;
  } catch {
    /* التخزين غير متاح: نعرضها */
  }
  const box = document.createElement("div");
  box.className = "celebrate new-content-modal";
  box.innerHTML = `<div class="celebrate-card" role="dialog" aria-modal="true" aria-labelledby="nc-title">
    <div class="celebrate-emoji" aria-hidden="true">🔔</div>
    <h2 id="nc-title">محتوى جديد مطلوب</h2>
    <p>أُضيفت إلى البرنامج مهارات ودروس جديدة إلزامية للحصول على الشهادة:</p>
    <ul class="nc-list">${items.slice(0, 6).map(itemHtml).join("")}</ul>
    <button class="btn primary" type="button">حسناً، سأكملها</button>
  </div>`;
  const close = () => {
    try {
      localStorage.setItem(seenKey(uid, stamp), "1");
    } catch {
      /* لا شيء */
    }
    box.remove();
  };
  box.querySelector("button").addEventListener("click", close);
  box.querySelectorAll("a").forEach((a) => a.addEventListener("click", close));
  box.addEventListener("click", (e) => e.target === box && close());
  document.body.appendChild(box);
}
