// خانات التسليم لكل مهمة من نوع «أمر ونتيجته»، مطابقة لما تطلبه المهمة في «ما تسلّمه».
// كل خانة تصل إلى المصحّح بعنوانها بين 【】 فيعرف ما فيها. ما لا يرد هنا يأخذ الخانات العامة.
// out: الخانة ناتج من الأداة أو بعد التعديل (يمكن أن يكون في ملف PDF بدلها).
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
    { label: "الأمر", rows: 5 },
    { label: "نتيجة Gemini", rows: 8, out: true },
    { label: "النسخة بعد تعديلك (أو ما عدّلته)", rows: 5, out: true },
  ],
  "skill-05/copilot": [
    { label: "الأمر", rows: 5 },
    { label: "نتيجة Copilot", rows: 8, out: true },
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
};

/** يجمع الخانات في نص واحد بعناوين واضحة للمصحّح والمدرّب. */
export const composeFields = (fields, values) =>
  fields
    .map((f, i) => (values[i] ? `【${f.label}】\n${values[i]}` : ""))
    .filter(Boolean)
    .join("\n\n");
