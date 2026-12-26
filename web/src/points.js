// شرح النقاط والمستوى للمتعلم، مبنيّاً من إعدادات لوحة التحكم نفسها (العام ثم مجموعته)، فلا يخالف الحساب في programProgress.
import { electiveCount, electiveStatus } from "./electives.js";
import { icon } from "./icons.js";
import { LEVELS, POINTS, gradingPolicy, programProgress } from "./store.js";
import { ar, esc } from "./ui.js";
import { videosBeforeNextSkill, videosBeforeTask, videoWeight } from "./video-watch.js";

/** «١٠ نقاط» · «٢٠ نقطة» */
export const pointsWord = (n) => `${ar(n)} ${n >= 3 && n <= 10 ? "نقاط" : "نقطة"}`;
export const pointsTag = (n) => `<span class="tag pts">+${pointsWord(n)}</span>`;

const TASK_MODE = {
  full: "لكل درس مطلوب مهمة",
  medium: "مهمتان من كل مهارة",
  essential: "مهمة أساسية واحدة من كل مهارة",
};

/** جدول النقاط ثم قواعدها بحسب الإعدادات الحالية. */
export function pointsHtml(courses, p, settings) {
  const lvl = programProgress(courses, p, settings);
  const e = electiveStatus(courses, p, settings);
  const { delayH } = gradingPolicy(settings);
  const weight = videoWeight(settings);
  const mode = TASK_MODE[settings?.taskMode] || TASK_MODE.full;
  // المهارات التي لها نسبة نجاح خاصة تُذكر، والبقية بالنسبة العامة
  const special = courses.filter((c) => !c.comingSoon && c.postTest?.questions?.length && c.postTest.passScore != null).length;
  const rows = [
    ["book-open", "درس مكتمل", e.need && !e.locked ? `المطلوبة ${ar(lvl.lessons.total - e.need)}، و${ar(e.need)} من اختيارك` : "الدروس المطلوبة", lvl.lessons, POINTS.lesson],
    ["pin", "مهمة ناجحة", mode, lvl.tasks, POINTS.task],
    ["target", "اختبار بعدي ناجح", `النجاح من ${ar(settings?.passScore ?? 70)}٪${special ? "، ولبعض المهارات نسبة خاصة" : ""}`, lvl.tests, POINTS.postTest],
  ];
  const video = [videosBeforeTask(settings) && "تسليم مهمة الدرس", videosBeforeNextSkill(settings) && "فتح المهارة التالية"].filter(Boolean);
  const notes = [
    `<b>نسبتك</b> = نقاط المطلوب التي نلتها ÷ مجموع نقاط برنامجك: ${ar(lvl.base)} ÷ ${ar(lvl.max)} = <b>${ar(lvl.pct)}٪</b>. وكل ١٠٪ مستوى، فأنت في <b>المستوى ${ar(lvl.level)}</b> من ${ar(LEVELS)}.`,
    e.locked && "<b>شهادتك معتمدة:</b> نقاطك ودرجاتك محسوبة بالقاعدة التي نلتها بها، ولا يغيّرها نظام الدروس الاختيارية الجديد.",
    !e.locked && e.need && `<b>الدروس الاختيارية:</b> يدخل ${ar(e.need)} منها في نسبتك ومستواك. وما تنجزه زيادةً عليها يضيف إلى نقاطك (${pointsWord(POINTS.lesson)} للدرس و${pointsWord(POINTS.task)} لمهمته) دون أن يغيّر نسبتك. <a href="#/electives">دروسي الاختيارية</a>`,
    !e.locked && electiveCount(settings) === 0 && `<b>الدروس الاختيارية:</b> ما تنجزه منها يضيف إلى نقاطك (${pointsWord(POINTS.lesson)} للدرس و${pointsWord(POINTS.task)} لمهمته) دون أن يغيّر نسبتك ومستواك.`,
    `<b>المهمة</b> تُحسب حين تنجح (بنسبة النجاح المكتوبة فيها)${delayH ? `، وتظهر نقاطها بعد التصحيح، أي بعد ${ar(delayH)} ساعة من التسليم` : ""}. والدرجة الأعلى لا تزيد النقاط؛ الدرجات تُحسب وحدها.`,
    video.length && `<b>الفيديوهات</b> لا نقاط لها، لكن إكمالها شرط ل${video.join(" ول")}.`,
    weight && `<b>مشاهدة الفيديوهات</b> تمثّل ${ar(weight)}٪ من درجة المهمة، فقد تؤثر في نجاحها.`,
    "أسئلة التدريب والمراجعة لا تعطي نقاطاً، والخطأ فيها لا يُنقص شيئاً.",
    "هذه القواعد من إعدادات المدرّب لك أو لمجموعتك. إن غيّرها أو أضاف محتوى تغيّر المجموع، فقد تتغيّر نقاطك ونسبتك ومستواك.",
  ].filter(Boolean);
  return `<div class="table-wrap"><table class="xp-table">
      <thead><tr><th>ما تنجزه</th><th>نقاطه</th><th>أنجزت</th><th>مجموعك</th></tr></thead>
      <tbody>${rows
        .map(([i, label, hint, x, each]) => `<tr><td>${icon(i)} <b>${label}</b><br><span class="muted small">${esc(hint)}</span></td><td class="nowrap">${ar(each)}</td><td class="nowrap">${ar(x.done)} من ${ar(x.total)}</td><td class="nowrap"><b>${ar(x.done * each)}</b></td></tr>`)
        .join("")}
        ${lvl.bonus ? `<tr><td colspan="3">${icon("sparkles")} <b>نقاط إضافية</b><br><span class="muted small">دروس اختيارية أنجزتها زيادةً على المطلوب</span></td><td class="nowrap"><b>${ar(lvl.bonus)}</b></td></tr>` : ""}
        <tr class="xp-total"><td colspan="3"><b>${lvl.bonus ? "مجموع نقاطك" : `نقاطك من ${ar(lvl.max)}`}</b></td><td class="nowrap"><b>${ar(lvl.points)}</b></td></tr></tbody></table></div>
    <ul>${notes.map((n) => `<li>${n}</li>`).join("")}</ul>`;
}
