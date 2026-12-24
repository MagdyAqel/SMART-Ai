// الدروس التي يختار منها المتعلم (طلب صاحب المشروع، ديسمبر 2026): في البرنامج ١٠ دروس موسومة elective في ملفات المهارات،
// يختار كل متعلم ٥ منها تدخل في شهادته، ويبقى الباقي اختيارياً له. دوال نقية بلا اعتماد على Firebase.
//   • الاختيار في users/{uid}.electives = ["skill-03__storybook", …]، ويتغيّر متى شاء.
//   • ما أنجزه من العشرة يُحسب له ولو لم يختره، فلا يضيع جهد أحد.
//   • لا تقفل هذه الدروس المهارة التالية (optional: true في الملف، والقاعدة نفسها في Code.gs)، بل تلزم للشهادة.
//   • العدد من لوحة التحكم (settings.electiveCount، وللمجموعة تتقدّم)؛ و٠ يعني أنها كلها اختيارية بلا شرط.
//   • درس جعله المدرّب مطلوباً (optionalLessons = false) يخرج من القائمة ويصير مطلوباً من الجميع.
// elective: 1 كان مطلوباً قبل هذا النظام، و2 كان اختيارياً. عند التساوي يُقدَّم الأول، فلا تتغيّر درجة من أنجز البرنامج سابقاً.
import { isOptional, lessonKey } from "./engine.js";
import { lessonTasks, taskKey } from "./lesson-tasks.js";

export const ELECTIVE_DEFAULT = 5;
export const electiveCount = (settings) => {
  const n = settings?.electiveCount;
  return Number.isInteger(n) && n >= 0 ? n : ELECTIVE_DEFAULT;
};

/** الدروس التي يختار منها المتعلم بترتيب المهارات: [{ key, c, l }] */
export const electivePool = (courses, settings) =>
  [...(courses || [])]
    .filter((c) => !c.comingSoon)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .flatMap((c) => (c.lessons || []).filter((l) => l.elective && isOptional(settings, c.id, l)).map((l) => ({ key: lessonKey(c.id, l.id), c, l })));

/** أنجز الدرس: اجتاز مهمته، أو أتمّ الدرس نفسه إن لم تكن له مهمة. */
export function lessonDone(p, settings, c, l) {
  const tasks = lessonTasks(settings, c.id, l);
  return tasks.length ? tasks.every((t) => p?.tasks?.[taskKey(c.id, l.id, t.id)]?.passed) : Boolean(p?.completed?.[lessonKey(c.id, l.id)]);
}

/**
 * حال المتعلم مع الدروس الاختيارية:
 * pool كل دروس القائمة (مع done وpicked) · need العدد المطلوب · counted ما يُحسب له الآن (المنجز أولاً ثم ما اختاره) ·
 * left كم بقي أن يختار · fill دروس تمثّل ما لم يختره بعد (للعدّ فقط) · doneCount المنجز من المطلوب · ok اكتمل المطلوب.
 */
export function electiveStatus(courses, p, settings) {
  // حاصل على شهادة قبل هذا النظام: القاعدة السابقة بلا أي تغيير (ما كان مطلوباً يُحسب، وما كان اختيارياً لا يُحسب)
  if (p?.certifiedBefore) {
    const counted = electivePool(courses, settings)
      .filter((x) => x.l.elective === 1 && settings?.optionalLessons?.[x.key] !== true)
      .map((x) => ({ ...x, done: lessonDone(p, settings, x.c, x.l), picked: false }));
    return { locked: true, pool: [], need: counted.length, counted, keys: new Set(counted.map((x) => x.key)), left: 0, fill: [], doneCount: counted.filter((x) => x.done).length, ok: counted.every((x) => x.done) };
  }
  const mine = new Set(p?.electives || []);
  const pool = electivePool(courses, settings).map((x) => ({ ...x, done: lessonDone(p, settings, x.c, x.l), picked: mine.has(x.key) }));
  const need = Math.min(electiveCount(settings), pool.length);
  const rank = (x) => (x.done ? 0 : 4) + (x.picked ? 0 : 2) + (x.l.elective === 1 ? 0 : 1);
  const counted = pool.filter((x) => x.done || x.picked).sort((a, b) => rank(a) - rank(b)).slice(0, need);
  const keys = new Set(counted.map((x) => x.key));
  const left = need - counted.length;
  const doneCount = counted.filter((x) => x.done).length;
  return { pool, need, counted, keys, left, locked: false, fill: pool.filter((x) => !keys.has(x.key)).slice(0, left), doneCount, ok: doneCount >= need };
}

/** دروس المهارة التي تُحسب للمتعلم من اختياره. */
export const countedIn = (status, courseId) => status.counted.filter((x) => x.c.id === courseId).map((x) => x.l);
