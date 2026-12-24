// مهام كل درس بحسب إعداد المشرف (كلها أو الأساسية أو المتوسطة، ودون المحذوفة): دوال نقية بلا اعتماد على Firebase.
export const taskKey = (courseId, lessonId, taskId) => `${courseId}__${lessonId}__${taskId}`;

/** المهام التي حذفها المشرف (settings/platform.hiddenTasks): لا تظهر للمتعلمين، ويمكن استرجاعها. */
export const taskHidden = (settings, key) => (settings?.hiddenTasks || []).includes(key);
// «الحد الأدنى» (settings/platform.taskMode = "essential"): مهمة واحدة أساسية لكل مهارة، أهم ما تقيسه المهارة،
// لتقليل التصحيح الآلي. «التفصيلي» (الافتراضي): كل المهام كما هي.
export const ESSENTIAL_TASKS = new Set([
  "skill-01__five-pillars__a1", "skill-02__choose-use-case__a1", "skill-03__image-prompts__a1", "skill-04__notebooklm__a1",
  "skill-12__notebook-sources__a1", "skill-05__ms-advanced__a1", "skill-06__verification-integrity__a1", "skill-07__analyze__a1",
  "skill-08__lesson-plan__a1", "skill-09__adapting__a1", "skill-10__rubrics__a1", "skill-13__gemini-gems__a1",
  "skill-11__privacy__a1", "skill-14__responsible-use__a1", "skill-15__projects-gpts__a1", "skill-16__idea-bank__a1",
]);
// «متوسطة» (taskMode = "medium"): المهمة الأساسية ومعها مهمة ثانية مهمة من كل مهارة (٣٢ مهمة).
export const MEDIUM_TASKS = new Set([
  ...ESSENTIAL_TASKS,
  "skill-01__improve-prompts__a1", "skill-02__opportunities-risks__a1", "skill-03__video__a1", "skill-04__gemini__a1",
  "skill-12__mindmap-reports__a1", "skill-05__copilot__a1", "skill-06__research-question__a1", "skill-07__decisions__a1",
  "skill-08__backward-design__a1", "skill-09__active-learning__a1", "skill-10__feedback__a1", "skill-13__what-agent__a1",
  "skill-11__integrity-bias__a1", "skill-14__how-it-errs__a1", "skill-15__khanmigo__a1", "skill-16__natural-voice__a1",
]);
export const essentialMode = (settings) => settings?.taskMode === "essential";
const taskSet = (settings) => (settings?.taskMode === "essential" ? ESSENTIAL_TASKS : settings?.taskMode === "medium" ? MEDIUM_TASKS : null);
export const lessonTasks = (settings, courseId, lesson) =>
  (lesson?.tasks || []).filter((t) => {
    const k = taskKey(courseId, lesson.id, t.id);
    if (taskHidden(settings, k)) return false;
    // مهارة جديدة لم تُحدَّد لها مهمة أساسية: تبقى مهامها كلها
    const set = taskSet(settings);
    if (set && [...set].some((e) => e.startsWith(courseId + "__"))) return set.has(k);
    return true;
  });
