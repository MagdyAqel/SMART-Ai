// «نظام التدريب»: ما يحدّده المدرّب في لوحة التحكم يُعرض للمتدرب كما هو (طلب صاحب المشروع، ديسمبر 2026):
// طريقة التصحيح وموعده والوقت المستغرق، وعدد مرات التسليم، والتشديد، والنجاح، والانتقال بين المهارات، وما يراه من نتيجته.
import { electiveCount } from "./electives.js";
import { STRICTNESS } from "./gemini-grade.js";
import { LEVELS, POINTS, gradingPolicy, requireTasksMode, resultView } from "./store.js";
import { ar, esc } from "./ui.js";
import { videoRule, videoWeight, videosBeforeNextSkill, videosBeforeTask } from "./video-watch.js";

const times = (n) => (n === 1 ? "مرة واحدة" : n === 2 ? "مرتين" : `${ar(n)} مرات`);

/** قواعد التدريب الحالية: [{ icon, title, text }] */
export function trainingRules(settings = {}, pub = {}) {
  const { delayH, maxSub } = gradingPolicy(settings);
  const instant = Boolean(pub.graderUrl);
  const strict = STRICTNESS[settings.strictness] || STRICTNESS.hard;
  const rv = resultView(settings);
  const shown = [
    rv.total && "الدرجة الكلية من ١٠٠",
    rv.pass && "حالة النجاح",
    rv.criteria && "درجة كل معيار",
    rv.reasons && "سبب كل درجة",
    rv.feedback && "ملاحظات المصحّح",
  ].filter(Boolean);
  const req = requireTasksMode(settings);
  return [
    {
      icon: "🤖",
      title: "طريقة التصحيح: آلية",
      text: "يصحّح مهامك مصحّح آلي بالذكاء الاصطناعي (Gemini) وفق معايير التقييم المكتوبة في كل مهمة، فيقيّم المضمون لا الصياغة. ويراجع المدرّب ما يرصده المصحّح للمراجعة، وله أن يعيد التصحيح.",
    },
    {
      icon: "⏱️",
      title: delayH ? `موعد التصحيح: بعد ${ar(delayH)} ساعة من التسليم` : "موعد التصحيح: فوري",
      text: delayH
        ? `لديك مهلة مراجعة ${ar(delayH)} ساعة تبدأ من أول تسليم للمهمة: تعدّل خلالها تسليمك كما تشاء، وكل تعديل يحلّ محل السابق. بعد انتهائها يُصحَّح آخر تعديل مرة واحدة (عادةً خلال نصف ساعة)، ثم لا يمكن تعديله.`
        : instant
        ? "تظهر درجتك عادةً خلال ثوانٍ إلى دقيقة من التسليم، في «تسليماتك» داخل صفحة المهمة."
        : "يُصحَّح تسليمك في الخلفية، وتظهر درجتك عادةً خلال دقائق، وقد تتأخر بضع ساعات في أوقات الضغط.",
    },
    {
      icon: "🔁",
      title: maxSub ? `عدد مرات تسليم المهمة: ${times(maxSub)}` : "عدد مرات تسليم المهمة: غير محدود",
      text: maxSub
        ? `يُسمح لك بتسليم كل مهمة ${times(maxSub)}، وتُحسب المرة حين يُصحَّح التسليم${delayH ? " (التعديل خلال مهلة المراجعة لا يُحسب مرة جديدة)" : ""}. بعد آخر مرة تُغلق المهمة، فراجع الدرس والمهارة جيداً قبل التسليم.`
        : "يمكنك إعادة المهمة حتى تتقنها، ويُصحَّح كل تسليم، وتُحفظ لك أفضل درجة.",
    },
    { icon: "🎚️", title: `مستوى التشديد في التصحيح: ${strict.label}`, text: `${strict.hint}.` },
    {
      icon: "✅",
      title: "اجتياز المهمة، والنقاط والمستوى",
      text: `تنجح المهمة بـ ٧٠٪ أو أكثر (أو النسبة المكتوبة في المهمة). نقاطك من الإنجاز فقط: الدرس المجتاز ${ar(POINTS.lesson)} نقاط، والمهمة الناجحة ${ar(POINTS.task)} نقطة، والاختبار البعدي الناجح ${ar(POINTS.postTest)} نقطة. أسئلة التدريب لا تعطي نقاطاً، والإجابة الخطأ لا تُنقص شيئاً. والمستوى ${ar(LEVELS)} مستويات متساوية للجميع، كل مستوى ١٠٪ من البرنامج، ويظهر شريط تقدّمك في لوحتك؛ أما الدرجات فتقيس جودة أدائك. ومهام الأدوات تحتاج لقطة شاشة من الأداة نفسها، والتسليم المطابق لتسليم سابق يأخذ درجته نفسها.`,
    },
    {
      icon: "📝",
      title: `الاختبار البعدي: النجاح من ${ar(settings.passScore ?? 70)}٪`,
      text: "في نهاية كل مهارة اختبار بعدي بأسئلة مواقف، ويمكنك إعادته إن لم تجتزه. وقد تحدّد بعض المهارات نسبة خاصة تظهر في صفحة الاختبار.",
    },
    {
      icon: "🧭",
      title: settings.sequential !== false ? "الانتقال بين المهارات: بالتسلسل" : "الانتقال بين المهارات: حرّ",
      text:
        (settings.sequential !== false ? "تُفتح المهارة بعد إتمام التي قبلها: " : "المهارات مفتوحة كلها، ويُحسب إتمام كل مهارة بـ: ") +
        ["اجتياز الاختبار البعدي", req === "passed" ? "واجتياز كل مهام المهارة" : req === "graded" ? "وتسليم كل مهام المهارة وتصحيحها" : ""].filter(Boolean).join(" ") +
        ". وتحصل على الشهادة بعد إتمام كل المهارات.",
    },
    electiveCount(settings) && {
      icon: "🎒",
      title: `الدروس الاختيارية: تختار ${ar(electiveCount(settings))} دروس`,
      text: "في البرنامج دروس اختيارية تختار منها ما يناسبك، ومهام ما اخترته مطلوبة للشهادة. ويمكنك تغيير اختيارك في أي وقت من «مهامي»، وما أنجزته منها يُحسب لك دائماً. ولا تؤخّر هذه الدروس فتح المهارة التالية.",
    },
    ...videoRules(settings),
    {
      icon: "👁️",
      title: "ما تراه من نتيجتك",
      text: shown.length ? `يظهر لك بعد التصحيح: ${shown.join("، ")}.` : "يحتفظ المدرّب بتفاصيل النتيجة، ويظهر لك أن المهمة صُحّحت.",
    },
  ].filter(Boolean);
}

/** قاعدة مشاهدة الفيديوهات (تظهر حين يفعّلها المدرّب). */
function videoRules(settings) {
  const weight = videoWeight(settings);
  if (videoRule(settings) === "off" && !weight) return [];
  const parts = [
    videosBeforeTask(settings) && "لا تُسلَّم مهمة الدرس إلا بعد مشاهدة فيديوهات المهارة وفيديوهات الدرس كاملة",
    videosBeforeNextSkill(settings) && "ولا تُفتح المهارة التالية إلا بعد مشاهدة كل فيديوهات المهارة",
    weight && `ومشاهدة الفيديوهات معيار في التصحيح: ${ar(weight)}٪ من درجة كل مهمة تأتي من نسبة ما شاهدته من فيديوهات المهارة والدرس، والباقي من معايير المهمة`,
  ].filter(Boolean);
  return [
    {
      icon: "🎬",
      title: "مشاهدة الفيديوهات كاملة",
      text: `${parts.join("، ").replace(/^و/, "")}. يُحسب الفيديو مكتملاً حين تشاهد ٩٠٪ منه على الأقل فعلاً؛ التقديم والقفز لا يُحسبان مشاهدة.`,
    },
  ];
}

/** سطر قصير عن موعد التصحيح ومرات التسليم، يظهر على بطاقة المهمة في صفحة الدرس وفي «مهامي». */
export function policyNoteHtml(settings) {
  const { delayH, maxSub } = gradingPolicy(settings);
  const when = delayH
    ? `⏱️ تُصحَّح بعد <b>${ar(delayH)} ساعة</b> من التسليم: لك خلالها أن تعدّل تسليمك أو تغيّره، ثم يُصحَّح آخر تعديل`
    : "⚡ التصحيح <b>فوري</b> عند التسليم";
  const lock = maxSub === 1 ? "🔒 تُسلَّم <b>مرة واحدة</b>: بعد التصحيح لا تعديل ولا إعادة تسليم" : maxSub ? `🔁 يُسمح بالتسليم ${times(maxSub)}، وبعد التصحيح لا يُعدَّل التسليم` : "بعد التصحيح لا يُعدَّل التسليم، ويمكنك تسليم محاولة جديدة";
  return `<p class="policy-note small">${when}. ${lock}. <a href="#/rules">التفاصيل</a></p>`;
}

/** ملخص في سطر واحد (للوحة المتدرب وصفحة المهام). */
export function rulesSummaryHtml(settings, pub) {
  const { delayH, maxSub } = gradingPolicy(settings);
  const bits = [
    "🤖 تصحيح آلي",
    delayH ? `⏱️ بعد ${ar(delayH)} ساعة (مهلة مراجعة)` : "⏱️ فوري",
    maxSub ? `🔁 ${times(maxSub)} لكل مهمة` : "🔁 تسليم غير محدود",
    `🎚️ ${(STRICTNESS[settings.strictness] || STRICTNESS.hard).label}`,
    videoRule(settings) !== "off" && "🎬 مشاهدة الفيديوهات إلزامية",
    videoWeight(settings) && `🎬 المشاهدة ${ar(videoWeight(settings))}٪ من الدرجة`,
  ].filter(Boolean);
  return `<a class="rules-strip card" href="#/rules"><b>📋 نظام التدريب</b><span>${bits.map((b) => `<span class="chip">${esc(b)}</span>`).join("")}</span><span class="rules-more">التفاصيل ←</span></a>`;
}

export const rulesListHtml = (rules) =>
  `<ul class="upd-list">${rules.map((r) => `<li class="upd-item"><span class="upd-icon" aria-hidden="true">${r.icon}</span><div><b>${esc(r.title)}</b><p>${esc(r.text)}</p></div></li>`).join("")}</ul>`;
