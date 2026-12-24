// خانات التسليم لكل مهمة (كل الأنواع عدا الفيديو)، مطابقة لما تطلبه المهمة في «ما تسلّمه».
// كل خانة تصل إلى المصحّح بعنوانها بين 【】 فيعرف ما فيها. ما لا يرد هنا يأخذ الخانات العامة.
// out: محتوى يمكن أن يكون في الملف المرفوع بدلها (فلا تُشترط عند رفع ملف).
// opt: خانة اختيارية.
// id: مفتاح ثابت للخانة في المسودة المحفوظة على جهاز المتدرب. الخانات بلا id مفاتيحها f0 وf1… بترتيبها بين الخانات التي بلا id.
// عند إضافة خانة جديدة إلى مهمة منشورة أعطها id دائماً، فلا تنزاح المسودات القديمة إلى خانات خاطئة. ولا تغيّر ترتيب الخانات بلا id.
export const TASK_FIELDS = {
  "skill-01/five-pillars": [
    { label: "الأمر كاملاً بأركانه الخمسة", rows: 6 },
    { label: "نتيجة الأداة كما ظهرت", rows: 8, out: true },
  ],
  "skill-01/improve-prompts": [
    { label: "الأمر الضعيف كما بدأت به", rows: 3 },
    { label: "الأمر بعد التحسين", rows: 5 },
    { label: "التقنيتان اللتان استخدمتهما في التحسين", rows: 2, placeholder: "مثال: مثال توضيحي، وتقسيم إلى خطوات" },
    { label: "نتيجة الأداة للأمر المحسّن", rows: 8, out: true },
  ],
  "skill-02/choose-use-case": [
    { label: "الأمر", rows: 5 },
    { label: "نتيجة الأداة", rows: 8, out: true },
    { label: "لماذا اخترت هذه الحالة؟ (جملة)", rows: 2 },
  ],
  "skill-04/gemini": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Gemini، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "الأمر", rows: 5 },
    { label: "نتيجة الأداة", rows: 8, out: true },
    { label: "النسخة بعد تعديلك (أو ما عدّلته)", rows: 5, out: true },
  ],
  "skill-05/copilot": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Copilot، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "الأمر", rows: 5 },
    { label: "نتيجة الأداة", rows: 8, out: true },
    { label: "ما عدّلته قبل الاعتماد", rows: 3 },
  ],
  "skill-06/research-question": [
    { label: "المشكلة", rows: 3, placeholder: "المشكلة التي لاحظتها في صفك أو مدرستك" },
    { label: "الأمر", rows: 5 },
    { label: "السؤال البحثي النهائي بعد تعديلك", rows: 3, out: true },
  ],
  "skill-07/analyze": [
    { label: "الأمر", rows: 5 },
    { label: "نتيجة التحليل", rows: 8, out: true },
    { label: "الرسم البياني (رابط أو وصف)", rows: 3, out: true },
  ],
  "skill-08/objectives": [
    { label: "الأمر", rows: 5 },
    { label: "الأهداف الثلاثة بعد مراجعتك", rows: 6, out: true },
  ],
  "skill-09/active-learning": [
    { label: "الأمر", rows: 5 },
    { label: "النشاط بعد تعديلك", rows: 8, out: true },
  ],
  "skill-10/questions": [
    { label: "الأمر", rows: 5 },
    { label: "الأسئلة بعد مراجعتك", rows: 8, out: true },
    { label: "سؤال حذفته، ولماذا", rows: 2 },
  ],
  "skill-10/rubrics": [
    { label: "الأمر", rows: 5 },
    { label: "الروبريك بعد تعديلك", rows: 8, out: true },
  ],

  // ---------- مهام مكتوبة
  "skill-01/what-is-ai": [{ label: "التقرير (150–250 كلمة)", rows: 12, out: true }],
  "skill-02/fields": [{ label: "التقرير (150–250 كلمة)", rows: 12, out: true }],
  "skill-04/notebooklm": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Gemini Notebook، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "الأمر", rows: 4 },
    { label: "الأسئلة الخمسة", rows: 8, out: true },
    { label: "ما صحّحته أو حذفته بعد المراجعة", rows: 3 },
  ],
  "skill-12/notebook-sources": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Gemini Notebook، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "اسم الدفتر والمصدرين", rows: 3 },
    { label: "السؤالان (والإجابات إن لم تظهر كاملة في اللقطة)", rows: 5, out: true },
    { label: "ملاحظتك: هل كانت الإحالات دقيقة؟", rows: 3 },
  ],
  "skill-12/flashcards-quizzes": [{ label: "الخطة (150–250 كلمة)", rows: 12, out: true }],
  "skill-06/finding-sources": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Consensus، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "الدراسات الثلاث: عنوان كل دراسة ورابطها وملخصها", rows: 10, out: true },
    { label: "كيف تحققت منها", rows: 3 },
  ],
  "skill-06/verification-integrity": [
    { label: "جدول المراجع الخمسة ونتيجة التحقق من كل منها", rows: 10, out: true },
    { label: "ما تعلّمته", rows: 3 },
  ],
  "skill-07/prepare-data": [
    { label: "وصف الجدول (أو رابطه)", rows: 4, out: true },
    { label: "خطوات الحماية", rows: 5 },
  ],
  "skill-07/decisions": [{ label: "التقرير (120–200 كلمة)", rows: 10, out: true }],
  "skill-09/adapting": [
    { label: "النسخة الأولى من النشاط، وجملة: لماذا تناسب فئتها؟", rows: 5, out: true },
    { label: "النسخة الثانية، وجملة: لماذا تناسب فئتها؟", rows: 5, out: true },
    { label: "النسخة الثالثة، وجملة: لماذا تناسب فئتها؟", rows: 5, out: true },
  ],
  "skill-09/students-use": [{ label: "ورقة قواعد استخدام الطلاب", rows: 10, out: true }],
  "skill-10/feedback": [
    { label: "إجابة الطالب الوهمية", rows: 5, out: true },
    { label: "التغذية الراجعة النهائية", rows: 6, out: true },
    { label: "الدرجة مع مبررها", rows: 2 },
  ],
  "skill-13/what-agent": [{ label: "التقرير (120–200 كلمة)", rows: 10, out: true }],
  "skill-13/gemini-gems": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "Gemini، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "نص التعليمات", rows: 6 },
    { label: "نتيجة التجربتين", rows: 8, out: true },
    { label: "ما عدّلته بعدهما", rows: 3 },
  ],
  "skill-11/privacy": [{ label: "التقرير (120–200 كلمة)", rows: 10, out: true }],

  // ---------- دروس ديسمبر 2026 (إلزامية)
  "skill-02/when-not": [{ label: "المواقف الثلاثة: لكل موقف السبب والبديل", rows: 12, out: true }],
  "skill-10/assessment-ai-era": [
    { label: "المهمة الأصلية", rows: 3 },
    { label: "المهمة بعد إعادة التصميم", rows: 8, out: true },
    { label: "مستوى الاستخدام المسموح", rows: 2 },
    { label: "لماذا صارت أصدق في قياس التعلم؟", rows: 3 },
  ],
  "skill-11/fake-content": [
    { label: "المحتوى الذي تحققت منه (وصف أو رابط)", rows: 3 },
    { label: "ما وجدته في كل خطوة من الخطوات الأربع", rows: 10, out: true, placeholder: "توقّف: …\nتحقّق من المصدر: …\nابحث عن تغطية أفضل: …\nتتبّع الأصل: …" },
    { label: "الحكم النهائي ودليله", rows: 3 },
    { label: "كيف تنقل الطريقة لطلابك؟", rows: 2 },
  ],
  "skill-11/school-policy": [{ label: "المسودة (250–400 كلمة)", rows: 14, out: true }],
  "skill-14/student-literacy": [
    { label: "الصف والمادة", rows: 1 },
    { label: "النواتج الثلاثة وبُعد كل منها", rows: 6, out: true },
    { label: "نشاط قصير لكل ناتج", rows: 8, out: true },
  ],
  "skill-14/how-it-errs": [
    { label: "الصف وهدف النشاط", rows: 2 },
    { label: "المواد اللازمة", rows: 2 },
    { label: "خطوات النشاط", rows: 8, out: true },
    { label: "أسئلة النقاش الثلاثة", rows: 4 },
  ],
  "skill-14/responsible-use": [
    { label: "المهمة", rows: 2 },
    { label: "مستوى الاستخدام المسموح ولماذا", rows: 3 },
    { label: "نموذج فقرة الإفصاح", rows: 4, out: true },
    { label: "أسئلة التفكير الناقد", rows: 4 },
  ],
  "skill-14/integrate-subjects": [
    { label: "الأمر", rows: 5 },
    { label: "نتيجة الأداة", rows: 8, out: true },
    { label: "النشاط النهائي بعد تعديلك", rows: 6 },
  ],
  "skill-15/chatgpt-teacher": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "ChatGPT، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "الإعدادات التي ضبطتها", rows: 3, placeholder: "عناصر التحكم في البيانات: …\nالذاكرة: …\nالتعليمات المخصصة: …" },
    { label: "الأمر", rows: 5 },
    { label: "نتيجة الأداة", rows: 8, out: true },
    { label: "طلب التحسين وما تغيّر", rows: 3 },
  ],
  "skill-09/inclusive": [{"label": "المادة وهدف الدرس", "rows": 4}, {"label": "الحاجز (دون اسم أو تشخيص)", "rows": 2}, {"label": "الأمر", "rows": 4}, {"label": "النسخة بعد مراجعتك", "rows": 7, "out": true}, {"label": "ما عدّلته، وكيف ستقدّمها في الصف", "rows": 4}],
  "skill-14/ai-friend": [{"label": "الصف والهدف", "rows": 2}, {"label": "خطوات النشاط بزمنها", "rows": 6}, {"label": "الموقف المتخيّل وأسئلة النقاش", "rows": 5}, {"label": "ثلاث قواعد بلغة الطلاب", "rows": 3}, {"label": "إن أفصح طالب عن أمر يهدد سلامته", "rows": 4}],
  "skill-16/simulation": [{"id": "tool", "label": "الأداة التي استخدمتها", "rows": 1, "placeholder": "Gemini أو Claude أو ChatGPT"}, {"label": "المفهوم: ما يغيّره الطالب وما يراه", "rows": 3}, {"label": "الأمر", "rows": 6}, {"label": "رابط المحاكاة (إن أمكن)", "rows": 1}, {"label": "التحقق: القيمة، والمتوقع، وما ظهر", "rows": 4}, {"label": "التعديل الذي طلبته وأثره", "rows": 3}, {"label": "توقّع، ثم جرّب، ثم فسّر", "rows": 4}],
  "skill-08/parents": [{"label": "الأمر (دون بيانات شخصية)", "rows": 5}, {"label": "الرسالة الإيجابية", "rows": 4, "out": true}, {"label": "رسالة الملاحظة بعد تعديلك", "rows": 6, "out": true}, {"label": "تغييران وسببهما", "rows": 3}, {"label": "نص الرسالة الصوتية", "rows": 3}],
  "skill-02/weak-internet": [{"label": "الصف والموضوع والظروف", "rows": 3}, {"label": "الأوامر مرتبة بحسب الأهمية", "rows": 5}, {"label": "مادة جاهزة للورق أو السبورة", "rows": 7, "out": true}, {"label": "البديل لطالب بلا جهاز", "rows": 3}, {"label": "درس لحقيبة الطوارئ", "rows": 5}],
  "skill-15/choose-model": [{"id": "tool", "label": "الأداة التي استخدمتها", "rows": 1, "placeholder": "Claude أو ChatGPT، أو كلاهما"}, {"label": "ثلاث مهام ومستوى كل منها وسببه", "rows": 5, "placeholder": "١. المهمة: … | المستوى: … | السبب: …\n٢. …\n٣. …"}, {"label": "الأمر الذي جرّبته مرتين", "rows": 4}, {"label": "المقارنة: السرعة والجودة وهل يستحق الفرق؟", "rows": 5}, {"label": "عادتان لحفظ الحصة", "rows": 3}],
  "skill-15/projects-gpts": [
    { id: "tool", label: "الأداة التي استخدمتها", rows: 1, placeholder: "ChatGPT، أو اسم الأداة البديلة إن تعذّرت" },
    { label: "تعليمات المشروع", rows: 4 },
    { label: "نتيجة تجربة داخل المشروع", rows: 5, out: true },
    { label: "خطة الـ Dot: الهدف وما يفعله في الخلفية", rows: 4 },
    { label: "ما لا يفعله أبداً، ونقطة التحقق", rows: 3 },
  ],
  "skill-15/magicschool": [
    { label: "المنصة (MagicSchool أو البديل) واسم الأداة", rows: 1 },
    { label: "ما أدخلته في الخانات", rows: 4 },
    { label: "ناتج الأداة", rows: 8, out: true },
    { label: "ما عدّلته ولماذا", rows: 3 },
  ],
  "skill-15/khanmigo": [
    { label: "التعليمات (أو اسم المنصة إن استخدمت Khanmigo)", rows: 4 },
    { label: "الحوار (أربع رسائل على الأقل)", rows: 10, out: true },
    { label: "تأملك", rows: 4 },
  ],
  "skill-11/integrity-bias": [
    { label: "الأمر الأول", rows: 4 },
    { label: "نتيجة الأمر الأول", rows: 6, out: true },
    { label: "تحليلك: أين ظهر التحيز؟", rows: 4 },
    { label: "الأمر المعدّل", rows: 4 },
  ],

  // ---------- مهام برفع صورة
  "skill-01/ai-types": [{ label: "جملتان تشرح فيهما ما صمّمت", rows: 3 }],
  "skill-02/opportunities-risks": [{ label: "جملة تشرح الإجراء الذي اخترته", rows: 2 }],
  "skill-03/image-prompts": [
    { label: "الأمر الذي كتبته", rows: 4 },
    { label: "طلب التحسين", rows: 3 },
  ],
  "skill-12/mindmap-reports": [{ label: "الفرع الذي أضفته", rows: 3 }],

  // ---------- مهام برفع ملف
  "skill-03/design-principles": [{ label: "المبادئ الثلاثة التي طبّقتها", rows: 3 }],
  "skill-03/storybook": [{ label: "جملتان: ماذا عدّلت بعد المراجعة؟", rows: 3 }],
  "skill-03/music-lyria": [
    { label: "الأمر الذي استخدمته", rows: 4 },
    { label: "كلمات الأنشودة", rows: 6 },
  ],
  "skill-12/audio-video": [
    { label: "التوجيه الذي كتبته (الجمهور والتركيز)", rows: 4 },
    { label: "ملاحظة عن دقة المحتوى", rows: 3 },
  ],
  "skill-05/ms-learn": [{ label: "ثلاث أفكار تعلّمتها", rows: 4 }],
  "skill-16/natural-voice": [
    { label: "الأمر الذي كتبته في ChatGPT", rows: 5 },
    { label: "ما عدّلته في النص قبل تحويله", rows: 3 },
  ],
  "skill-16/voice-clone": [
    { label: "فقرة أخلاقيات نسخ الصوت لطلابك (ثلاث قواعد على الأقل)", rows: 6, out: true },
    { label: "ما عدّلته في الإعدادات أو النص", rows: 3 },
  ],
  "skill-16/avatar-video": [{ label: "متى ستعرضه، وما النشاط الذي يليه", rows: 3 }],
  "skill-16/image-motion": [
    { label: "أمر الصورة", rows: 4 },
    { label: "أمر الحركة", rows: 3 },
    { label: "سؤالان للطلاب بعد المشاهدة", rows: 3 },
  ],
  "skill-16/idea-bank": [
    { label: "الهدف التربوي", rows: 2 },
    { label: "السلسلة: الأدوات بالترتيب وناتج كل منها", rows: 6 },
    { label: "دور الطلاب", rows: 3 },
    { label: "ضوابط الأخلاقيات", rows: 4 },
  ],
  "skill-05/ms-advanced": [
    { label: "الأمر", rows: 5 },
    { label: "الخطة الناتجة", rows: 8, out: true },
    { label: "التكييف لطالب يحتاج دعماً", rows: 5, out: true },
    { label: "ما عدّلته قبل الاعتماد", rows: 3 },
  ],
  "skill-08/backward-design": [{ label: "الأمر الذي استخدمته", rows: 5 }],
  "skill-08/lesson-plan": [{ label: "أهم تعديلاتك", rows: 3 }],
  "skill-13/claude-skills": [{ label: "نتيجة تجربة واحدة (إن جرّبته)", rows: 4, opt: true }],
};

/** يجمع الخانات في نص واحد بعناوين واضحة للمصحّح والمدرّب. */
export const composeFields = (fields, values) =>
  fields
    .map((f, i) => (values[i] ? `【${f.label}】\n${values[i]}` : ""))
    .filter(Boolean)
    .join("\n\n");

/** مفاتيح خانات المهمة بالترتيب: id إن وُجد، وإلا f0 وf1… (لا يغيّرها إدراج خانة لها id). */
export function fieldKeys(fields) {
  let n = 0;
  return fields.map((f) => f.id || `f${n++}`);
}

/** إصدار ترتيب المفاتيح في المسودة المحفوظة. المسودات الأقدم بلا v. */
export const DRAFT_V = 2;

/**
 * يرتّب مسودة قديمة على المفاتيح الثابتة. يعيد { draft, moved }، ولا يغيّر الأصل.
 * أضيفت خانة «الأداة» (id: tool) أولاً في ٢٢ ديسمبر ٢٠٢٦ وكانت المفاتيح بالترتيب، فالمسودات بلا v نوعان:
 *  - قبل الإضافة: f0 هي الخانة القديمة الأولى، وهي مفاتيحها الثابتة نفسها، فلا تتغيّر.
 *  - بعدها (فيها مفتاح زائد f{n}): f0 هي الأداة وf1 هي الأولى…، فتُنقل كل خانة إلى مفتاحها.
 *    وإن كانت نصوصها منزاحة أصلاً (نص طويل في خانة الأداة والأخيرة فارغة) فهي بترتيب ما قبل الإضافة: تُعاد إلى أماكنها.
 */
export function migrateDraft(fields, draft) {
  if (!draft || draft.v >= DRAFT_V || fields?.[0]?.id !== "tool") return { draft, moved: false };
  const n = fields.length - 1; // عدد الخانات القديمة
  const out = { ...draft };
  let moved = false;
  for (const how of ["text", "up", "link"]) {
    if (!(`${how}:f${n}` in draft)) continue;
    const at = (i) => draft[`${how}:f${i}`] || "";
    const first = at(0).trim();
    const shifted = (first.length > 60 || first.includes("\n")) && !at(n).trim();
    out[`${how}:tool`] = shifted ? "" : at(0);
    for (let i = 0; i < n; i++) out[`${how}:f${i}`] = shifted ? at(i) : at(i + 1);
    delete out[`${how}:f${n}`];
    if (shifted) moved = true;
  }
  return { draft: out, moved };
}
