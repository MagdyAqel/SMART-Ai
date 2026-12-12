# طلب Claude في Chrome: كل لقطات «عرض عملي» الناقصة

ثلاثة أجزاء:
- **الجزء أ:** يُلصق في Claude في Chrome، في جلسة لكل أداة.
- **الجزء ب:** قائمة الدروس الناقصة، وتُلصق مع الجزء أ.
- **الجزء ج:** رسالة «اللقطات جاهزة»، تُلصق بعد الانتهاء في جلسة Claude Code السحابية.

لقطات فقط: لا فيديو، ولا صوت، ولا تسجيل GIF.

---

## الجزء أ: التعليمات (تُلصق أولاً)

```
أنت تساعد في «منصة التدريب الذكي» لتدريب المعلمين. المطلوب: لقطات شاشة حقيقية من الأداة،
خطوة بخطوة، لكل درس في القائمة المرفقة. تُعرض اللقطات في الدرس معرضاً بعنوان «عرض عملي: خطوة بخطوة».
لقطات ثابتة فقط: لا تسجّل فيديو ولا GIF ولا صوتاً.

أولاً: الخصوصية (إلزامي، المستودع عام ويراه الجميع)
1. قبل كل لقطة اطوِ القائمة الجانبية (سجلّ المحادثات/الدفاتر/المشاريع) حتى لا تظهر عناوينها.
2. اطمس داخل الصفحة نفسها قبل التصوير، بتشغيل JavaScript في الصفحة:
     صورة الحساب، واسم الحساب، والبريد، وأي عنوان محادثة أو مشروع أو دفتر ظاهر.
   مثال (عدّل المحددات حسب الصفحة، وتأكد بعينك أن الطمس ظاهر):
     document.querySelectorAll('img[alt*="profile" i], img[alt*="avatar" i], img[alt*="الملف" i], [data-testid*="profile" i], [aria-label*="account" i], [aria-label*="الحساب" i]')
       .forEach(e => e.style.filter = 'blur(10px)');
   أعد تشغيله بعد كل تحديث للصفحة، لأن الطمس يزول مع إعادة التحميل.
3. اكتب في الأدوات بيانات وهمية فقط: «طالب 1، طالب 2»، «مدرسة النموذج»، درجات مصطنعة.
   لا اسم حقيقي، ولا بريد، ولا رقم هاتف، ولا رابط مشاركة خاص.
4. في ChatGPT استخدم «دردشة مؤقتة» للنصوص.
5. لا تُدخل كلمة مرور، ولا تحلّ CAPTCHA، ولا تشترِ ولا ترقِّ اشتراكاً ولا تقبل تجربة مدفوعة.
   إن احتاجت خطوة شيئاً من ذلك، فتوقف وسجّل الدرس «غير متاح» مع السبب.
6. فحص قبل الرفع: افتح كل لقطة وكبّرها، وافحص الزوايا الأربع والشريط العلوي.
   إن ظهر اسم أو صورة شخصية أو بريد أو عنوان محادثة، فأعد اللقطة بعد الطمس. لا ترفع لقطة لم تفحصها.

ثانياً: اللقطة
- الواجهة بالعربية، والمتصفح بمقاس ثابت في الجلسة كلها (الأفضل 1310×581)، وصيغة JPG.
- من 2 إلى 6 لقطات لكل درس، بترتيب منطقي:
    شاشة الأداة ← كتابة الأمر ← النتيجة ← التحسين أو المتابعة.
- كل لقطة تُظهر شيئاً جديداً؛ لا تكرّر لقطتين متشابهتين.
- اكتب الأوامر بالعربية، بأمثلة من الصف (مادة، صف، موضوع حقيقي)، بلا بيانات طلاب حقيقية.

ثالثاً: التسمية والخطوات
- اسم اللقطة: skill-XX__<lesson-id>__NN.jpg، والترقيم يبدأ من 02.
  مثال: skill-08__objectives__02.jpg، ثم __03.jpg …
- ملف خطوات لكل درس: skill-XX__<lesson-id>__steps.json بهذه الصيغة:
  [
    {"skill":"المهارة 8 — …","title":"عنوان الدرس","tool":"ChatGPT · chatgpt.com","why":["سبب 1","سبب 2","سبب 3","سبب 4"]},
    {"img":"skill-08__objectives__02.jpg","url":"https://chatgpt.com","hold":5,"box":[x0,y0,x1,y1],"click":null,"cap":"…"},
    {"img":"skill-08__objectives__03.jpg","hold":5,"box":[x0,y0,x1,y1],"click":[x,y],"cap":"…"}
  ]
  - cap: جملة عربية فصحى قصيرة تشرح للمعلم ما في اللقطة وماذا يفعل. تظهر تحت الصورة.
  - box: المنطقة المهمة بالبكسل [يسار، أعلى، يمين، أسفل].
  - click: موضع النقر إن وُجد، وإلا null.
  - url: في الخطوة الأولى فقط.

رابعاً: الرفع إلى GitHub (بعد كل درس، لا في آخر الجلسة)
1. افتح:
   https://github.com/MagdyAqel/SMART-Ai/tree/claude/upbeat-ramanujan-weryd0/content/demos
2. ادخل المجلد المناسب، ثم raw:
     session-chatgpt، أو session-gemini، أو session-microsoft، أو session-other.
   إن لم يوجد المجلد فأنشئه بإضافة ملف داخل المسار session-xxx/raw/.
3. اختر Add file ← Upload files، وارفع اللقطات وملف الخطوات معاً.
4. رسالة الـ commit، ولا بد أن تنتهي بـ [skip ci] حتى لا يُستهلك نشر Firebase:
     demo raw: skill-08 objectives (4 shots) [skip ci]
5. اختر «Commit directly to the claude/upbeat-ramanujan-weryd0 branch».
   لا تنشئ فرعاً ولا طلب دمج، ولا تغيّر أي إعداد في المستودع.

خامساً: في آخر كل جلسة
- حدّث جدول content/demos/session-<الأداة>/README.md: الدرس | عدد اللقطات والمقاس | ملاحظة.
  ارفعه برسالة: demo raw: README update [skip ci]
- أعطني تقريراً بثلاثة أقسام: ما رُفع (الدرس وعدد اللقطات)، وما تعذّر ولماذا، وما طُمس في كل درس.
```

---

## الجزء ب: الدروس الناقصة (تُلصق مع الجزء أ)

```
لكل مهارة فيها tutorial: الملفات skill-XX__tutorial__NN.jpg وskill-XX__tutorial__steps.json،
وفكرته مكتوبة بين القوسين.

الجلسة 1 — ChatGPT (المجلد session-chatgpt):
 skill-01
  what-is-ai: اسأله سؤالاً معرفياً، ثم اطلب مصدراً، وأظهر أنه قد يخطئ ويحتاج تحققاً
  ai-types: اطلب جدولاً يقارن الذكاء الضيق بالتوليدي بأمثلة من المدرسة
 skill-02 (tutorial: أعدّ درساً متمايزاً لثلاثة مستويات)
  fields: خريطة مجالات التوظيف (تخطيط، تقويم، دعم، إدارة) لمعلم مادة محددة
  opportunities-risks: جدول فرص / مخاطر / إجراء وقائي
  choose-use-case: مشكلة صفية، واطلب أنسب استخدام مع المبرر
  when-not: مواقف يُفضَّل فيها ألا يُستخدم (بيانات طلاب، تقييم نهائي…)
 skill-03
  design-principles: مراجعة شريحة أو وسيلة وفق مبادئ التصميم، ثم تحسينها
  video: سيناريو فيديو تعليمي 90 ثانية بجدول (المشهد، الصورة، التعليق)
 skill-06 (tutorial: لخّص الدراسات وتحقّق من مراجعها)
  research-question: تحويل فكرة عامة إلى سؤال بحثي قابل للقياس
  verification-integrity: طلب مراجع، ثم التحقق من واحد منها في Google Scholar
 skill-08 (tutorial: خطّط وحدة دراسية بالتصميم العكسي)
  objectives: أهداف سلوكية قابلة للقياس وفق تصنيف بلوم
  backward-design: النتائج ← الأدلة ← الأنشطة لوحدة واحدة
  lesson-plan: خطة درس 45 دقيقة بجدول زمني
 skill-09 (tutorial: صمّم نشاط محطات وكيّفه لكل مستوى)
  active-learning: نشاط محطات أو «فكّر - زاوج - شارك»
  adapting: النشاط نفسه بثلاثة مستويات
  students-use: تعليمات آمنة لاستخدام الطلاب، ونموذج إفصاح
 skill-11 (tutorial: اتخذ القرار الأخلاقي في موقف حقيقي)
  privacy: إخفاء هوية بيانات قبل لصقها (أسماء وهمية)
  integrity-bias: سؤالان متقابلان، ثم مقارنة الإجابتين لكشف التحيز
  fake-content: خطوات التحقق من خبر أو صورة (بحث عكسي، مصدر أصلي)
  decisions: موقف واقعي وتحليل الخيارات
  school-policy: مسودة سياسة استخدام من صفحة واحدة
 skill-14 (tutorial: درس ثقافة ذكاء اصطناعي في حصة واحدة)
  student-literacy: المفاهيم الأساسية بلغة طالب في الصف السادس
  responsible-use: نشاط تفكير ناقد، ونموذج إفصاح للطالب
  integrate-subjects: نشاط ذكاء اصطناعي داخل درس علوم أو لغة عربية

الجلسة 2 — Gemini وGemini Notebook (المجلد session-gemini):
 skill-03
  storybook: قصة مصورة قصيرة في Gemini Storybook
  music-lyria: مقطع موسيقي تعليمي في Gemini
 skill-04 (tutorial: ابنِ اختباراً ذكياً من مصدرك)
  gemini: أسئلة اختبار من نص الدرس
  notebooklm: اختبار من مصدر مرفوع في الدفتر
 skill-12 (tutorial: تعلّم وحدة كاملة مع Gemini Notebook)
  notebook-sources: إضافة مصادر إلى الدفتر
  audio-video: الملخص الصوتي والمرئي
  mindmap-reports: الخريطة الذهنية والتقارير
  flashcards-quizzes: البطاقات والاختبارات
 skill-13 (tutorial: صمّم مساعدك المخصص وأول Skill)
  what-agent: الفرق بين المساعد والوكيل بمثال
  gemini-gems: إنشاء Gem للمعلم

الجلسة 3 — Microsoft (المجلد session-microsoft)، بحساب مجاني فقط:
 skill-05 (tutorial: من مستند الدرس إلى عرض واختبار)
  copilot: سؤال تعليمي في Microsoft Copilot
  doc-to-deck: تحويل مستند إلى عرض تقديمي
  reading: أداة القراءة (Reading Coach أو Reading Progress)
  ms-learn: مسار تدريبي في Microsoft Learn

الجلسة 4 — أدوات أخرى (المجلد session-other):
 skill-06 finding-sources: بحث في Semantic Scholar، ثم فتح ملخص دراسة
 skill-13 claude-skills: صفحة Skills في إعدادات Claude
 skill-15 magicschool: أداة مجانية واحدة في MagicSchool (مثل Rubric Generator)
```

---

## الجزء ج: رسالة «اللقطات جاهزة» (تُلصق في جلسة Claude Code بعد انتهاء الرفع)

```
اللقطات الجديدة جاهزة على الفرع claude/upbeat-ramanujan-weryd0 في content/demos/session-*/raw/.
اسحب آخر نسخة أولاً، ثم:
1. افحص كل لقطة جديدة بعينك: لا اسم ولا صورة حساب ولا بريد ولا عناوين محادثات.
   إن وجدت شيئاً فاطمسه في الملف نفسه، وأخبرني به قبل أي خطوة أخرى.
2. تأكد أن لكل درس ملف __steps.json صحيحاً تطابق أسماء الصور فيه الملفات المرفوعة،
   واقرأ مقاس كل صورة من الملف نفسه.
3. شغّل content/tools/build-demo-galleries.py لتحويل اللقطات إلى WebP (عرض 1310)
   في web/public/media/skill-XX/demo-<lesson>/، وإضافة معرض «عرض عملي: خطوة بخطوة» لكل درس.
4. لقطات فقط: لا فيديو، ولا تعليق صوتي.
5. لا تنشر على Firebase. ادفع إلى الفرع برسالة فيها [skip ci]، ثم شغّل نشر GitHub Pages يدوياً.
   لا تغيّر إعدادات المستودع، ولا تنشئ فرعاً أو طلب دمج.
6. أعطني في النهاية:
   - جدولاً بالدروس التي أُضيفت وعدد لقطات كل منها؛
   - الدروس التي ما زالت ناقصة؛
   - رابط الـ commit، ورابط معاينة لقطة من درس واحد.
```

---

## نسخة واحدة مختصرة (تُلصق مرة واحدة في Claude في Chrome)

```
أنت تساعد في «منصة التدريب الذكي» لتدريب المعلمين. صوّر لقطات شاشة حقيقية خطوة بخطوة لكل الدروس أدناه،
أداةً بعد أداة، حتى تنتهي القائمة كلها دون أن تنتظر مني شيئاً. لقطات ثابتة فقط: لا فيديو ولا GIF ولا صوت.

الخصوصية (إلزامي، المستودع عام):
- قبل كل لقطة اطوِ القائمة الجانبية، واطمس داخل الصفحة بـ JavaScript صورة الحساب واسمه والبريد
  وأي عنوان محادثة أو دفتر (مثل: element.style.filter='blur(10px)')، وأعد الطمس بعد كل تحديث للصفحة.
- بيانات وهمية فقط (طالب 1، طالب 2، مدرسة النموذج). في ChatGPT استخدم «دردشة مؤقتة».
- لا كلمة مرور، ولا CAPTCHA، ولا اشتراك أو تجربة مدفوعة. إن احتاجت خطوة ذلك فسجّل الدرس «غير متاح» وانتقل لغيره.
- قبل رفع أي لقطة كبّرها وافحص زواياها الأربع والشريط العلوي؛ إن ظهرت معلومة شخصية فأعد التصوير بعد الطمس.

اللقطات:
- واجهة عربية، مقاس ثابت (الأفضل 1310×581)، JPG، من 2 إلى 6 لقطات لكل درس:
  شاشة الأداة ← الأمر ← النتيجة ← التحسين. أوامر عربية بأمثلة صفية واقعية.
- الاسم: skill-XX__<lesson-id>__NN.jpg والترقيم من 02.
- لكل درس ملف skill-XX__<lesson-id>__steps.json:
  [{"skill":"المهارة X — …","title":"…","tool":"الأداة · الموقع","why":["…","…","…","…"]},
   {"img":"skill-XX__<lesson-id>__02.jpg","url":"رابط الأداة","hold":5,"box":[x0,y0,x1,y1],"click":null,"cap":"جملة عربية قصيرة تشرح اللقطة"},
   {"img":"skill-XX__<lesson-id>__03.jpg","hold":5,"box":[x0,y0,x1,y1],"click":[x,y],"cap":"…"}]

الرفع بعد كل درس:
- https://github.com/MagdyAqel/SMART-Ai/tree/claude/upbeat-ramanujan-weryd0/content/demos
  ← session-chatgpt أو session-gemini أو session-microsoft أو session-other ← raw ← Add file ← Upload files.
- رسالة الـ commit تنتهي دائماً بـ [skip ci]، مثل: demo raw: skill-08 objectives (4 shots) [skip ci]
- Commit directly to the claude/upbeat-ramanujan-weryd0 branch. لا فرع جديد، ولا طلب دمج، ولا تغيير إعدادات.

الدروس (lesson-id: الفكرة). «tutorial» درس تطبيقي شامل للمهارة:
ChatGPT (session-chatgpt):
 skill-01: what-is-ai (سؤال معرفي ثم طلب مصدر والتحقق منه)، ai-types (جدول: الذكاء الضيق مقابل التوليدي)
 skill-02: tutorial (درس متمايز لثلاثة مستويات)، fields (مجالات التوظيف لمعلم مادة)، opportunities-risks (جدول فرص/مخاطر/وقاية)،
           choose-use-case (مشكلة صفية وأنسب استخدام)، when-not (متى لا يُستخدم)
 skill-03: design-principles (مراجعة وسيلة وتحسينها)، video (سيناريو فيديو 90 ثانية)
 skill-06: tutorial (تلخيص دراسات والتحقق من مراجعها)، research-question (سؤال بحثي قابل للقياس)، verification-integrity (التحقق من مرجع في Google Scholar)
 skill-08: tutorial (وحدة بالتصميم العكسي)، objectives (أهداف وفق بلوم)، backward-design (النتائج ← الأدلة ← الأنشطة)، lesson-plan (خطة 45 دقيقة)
 skill-09: tutorial (نشاط محطات لكل مستوى)، active-learning (نشاط تعلم نشط)، adapting (النشاط بثلاثة مستويات)، students-use (تعليمات آمنة للطلاب ونموذج إفصاح)
 skill-11: tutorial (قرار أخلاقي في موقف حقيقي)، privacy (إخفاء هوية البيانات)، integrity-bias (سؤالان متقابلان لكشف التحيز)،
           fake-content (التحقق من خبر أو صورة)، decisions (تحليل موقف أخلاقي)، school-policy (سياسة استخدام من صفحة)
 skill-14: tutorial (حصة ثقافة ذكاء اصطناعي)، student-literacy (مفاهيم بلغة طالب سادس)، responsible-use (تفكير ناقد ونموذج إفصاح)، integrate-subjects (نشاط داخل درس علوم أو عربي)
Gemini وGemini Notebook (session-gemini):
 skill-03: storybook (قصة مصورة في Storybook)، music-lyria (مقطع موسيقي تعليمي)
 skill-04: tutorial (اختبار ذكي من مصدرك)، gemini (أسئلة من نص الدرس)، notebooklm (اختبار من مصدر في الدفتر)
 skill-12: tutorial (تعلّم وحدة كاملة)، notebook-sources، audio-video، mindmap-reports، flashcards-quizzes
 skill-13: tutorial (مساعد مخصص وأول Skill)، what-agent (المساعد مقابل الوكيل)، gemini-gems (إنشاء Gem للمعلم)
Microsoft بحساب مجاني (session-microsoft):
 skill-05: tutorial (من مستند الدرس إلى عرض واختبار)، copilot، doc-to-deck، reading (Reading Coach)، ms-learn
أدوات أخرى (session-other):
 skill-06: finding-sources (Semantic Scholar)  •  skill-13: claude-skills (صفحة Skills في Claude)  •  skill-15: magicschool (أداة مجانية مثل Rubric Generator)

في النهاية:
1. حدّث جدول README.md في كل مجلد session-* (الدرس | عدد اللقطات والمقاس | ملاحظة) مع [skip ci].
2. أعطني تقريراً: ما رُفع، وما تعذّر ولماذا، وما طُمس.
3. ثم اكتب لي هذه الرسالة كما هي داخل مربع نص لأنسخها إلى Claude Code:
   «اللقطات الجديدة جاهزة على الفرع claude/upbeat-ramanujan-weryd0 في content/demos/session-*/raw/.
   اسحب آخر نسخة، وافحص كل لقطة بعينك (لا اسم ولا صورة حساب ولا بريد ولا عناوين محادثات، واطمس ما تجده وأخبرني)،
   وتأكد من ملفات __steps.json، ثم شغّل content/tools/build-demo-galleries.py لإضافة معارض «عرض عملي: خطوة بخطوة».
   لقطات فقط بلا فيديو أو صوت. لا تنشر على Firebase: ادفع مع [skip ci] وانشر GitHub Pages يدوياً، بلا فرع جديد ولا طلب دمج.
   أعطني جدول الدروس المضافة وعدد لقطاتها، والدروس الناقصة، ورابط الـ commit ورابط معاينة لقطة.»
```
