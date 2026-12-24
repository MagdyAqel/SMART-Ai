// «ما الجديد»: إشعار المتعلمين بكل تحديث في المنصة (ديسمبر 2026: طلب صاحب المشروع).
// مصدران: سجل مضمَّن هنا يضيفه Claude مع كل تحديث ينشره، وإعلانات يكتبها المدرّب من لوحة الإدارة
// (مجموعة announcements في Firestore). يرى المتعلم ما لم يقرأه في نافذة عند فتح المنصة، وجرساً بعدد الجديد،
// وصفحة «ما الجديد». القراءة تُحفظ في ملفه (updatesSeenAt) فتتبعه على أجهزته.
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "./firebase.js";
import { saveProgress, state } from "./store.js";
import { esc } from "./ui.js";

/** السجل المضمَّن: الأحدث أولاً. أضف هنا مع كل تحديث يلاحظه المتعلم. */
export const BUILTIN = [
  {
    id: "2026-12-24-3d-home-map",
    date: "2026-12-24T10:00:00Z",
    icon: "🗺️",
    title: "تصميم جديد: خريطة مجسّمة وميداليات وقالب «فضاء»",
    text: "صارت خطوتك التالية أول ما تراه في الرئيسية، وبجانبها حلقة تقدّمك. وصفحة المهارات تعرض طريقاً مجسّماً: المنصّة المرتفعة هي موضعك الآن، والخضراء ما اجتزته، والمنخفضة الداكنة ما لم يُفتح بعد (اضغطها لتعرف شرط فتحها). تفضّل العرض السابق؟ اختر «بطاقات» أعلى الخريطة. شاراتك صارت ميداليات تُقلب بالضغط، وفي «المراجعة» بطاقات تكشف الجواب حين تقلبها، وأُضيف قالب «فضاء». ويمكنك إيقاف الحركة من صفحة «القالب».",
    link: "#/courses",
  },
  {
    id: "2026-12-22-alternative-tools",
    date: "2026-12-22T10:00:00Z",
    icon: "🔁",
    important: true,
    title: "تعذّرت عليك أداة؟ صار لكل مهمة بديل",
    text: "المهام التي تطلب أداة بعينها صارت تقبل بديلاً إن تعذّرت عليك الأداة الأصلية: مهام Gemini وGemini Notebook (المهارات ٤ و١٢ و١٣)، ومهمة Copilot (المهارة ٥)، ومهمة Consensus (المهارة ٦)، ومهمتا ChatGPT (المهارة ١٥). البدائل مذكورة في خطوات كل مهمة، مثل ChatGPT أو Copilot أو Claude أو Google Scholar. اكتب اسم الأداة التي استخدمتها في الخانة الأولى «الأداة التي استخدمتها»، وأرفق لقطة شاشة منها تُظهر عملك وناتجه، وتُصحَّح مهمتك بالمعايير نفسها.",
    link: "#/tasks",
  },
  {
    id: "2026-12-20-platform-rating",
    date: "2026-12-20T18:00:00Z",
    icon: "⭐",
    important: true,
    title: "شاركنا رأيك: تقييم المنصة",
    text: "حين تجتاز أكثر من نصف المهارات يظهر لك بند جديد في القائمة: «⭐ تقييم المنصة». عشرون عبارة قصيرة في أربعة مجالات (المحتوى، والفيديوهات، والمهام والتصحيح، وسهولة الاستخدام)، تجيب عن كل منها بوجه من خمسة، من 😣 إلى 🤩، ثم تكتب اقتراحك إن شئت. يكفيك دقيقتان، ورأيك يصل إلى المدرّب مباشرة ليطوّر المنصة. ويُرسل التقييم مرة واحدة فقط.",
    link: "#/rate",
  },
  {
    id: "2026-12-20-magicschool-alternative",
    date: "2026-12-20T10:00:00Z",
    icon: "🪄",
    important: true,
    title: "مهمة MagicSchool: صار لها بديل",
    text: "إن تعذّر عليك الدخول إلى MagicSchool أو لم تعمل معك، فلا تتوقف عند مهمة «أداة جاهزة من MagicSchool أو بديلها» في المهارة ١٥. استخدم بدلاً منها منصة أدوات جاهزة للمعلم مثل Brisk Teaching أو Eduaide، وإن تعذّرت هذه أيضاً فاستخدم Gemini أو ChatGPT واكتب فيه خانات الأداة نفسها (مثل: «أنت مولّد سلالم تقدير. الصف: … الموضوع: … المعايير: …»). اكتب في أول خانة اسم المنصة التي استخدمتها، وأرفق لقطة شاشة منها تُظهر عملك وناتجه. ومعايير التصحيح كما هي. ومن رُفض تسليمه السابق بسبب لقطة MagicSchool يمكنه التسليم من جديد بالبديل.",
    link: "#/course/skill-15",
  },
  {
    id: "2026-12-19-voice-clone",
    date: "2026-12-19T12:00:00Z",
    important: true,
    icon: "🎙️",
    title: "درس جديد: استنساخ صوتك في ElevenLabs وأخلاقياته",
    text: "في المهارة 16 «أفكار إبداعية» درس جديد يشرح استنساخ صوتك أنت في ElevenLabs خطوة بخطوة، بفيديو شرح وفيديو عرض عملي من الواجهة الحقيقية، مع أخلاقيات نسخ الصوت وكيف توضّحها لطلابك: لا تستنسخ إلا صوتك أو بإذن مكتوب، ولا صوت طالب أبداً، وأفصح دائماً أن الصوت مولّد. وهو مطلوب لإكمال البرنامج.",
    link: "#/course/skill-16",
  },
  {
    id: "2026-12-19-offline-badges",
    date: "2026-12-19T18:00:00Z",
    icon: "📥",
    important: true,
    title: "احفظ المهارة للمشاهدة دون إنترنت، وشارات جديدة",
    text: "في صفحة كل مهارة، تحت قائمة الفيديوهات، زر «📥 احفظ المهارة للمشاهدة دون إنترنت»: تنزّل فيديوهات المهارة ودروسها مرة واحدة (فيديو خفيف أو صوت فقط) وتشاهدها بعدها دون استهلاك الإنترنت. وفي «الرئيسية» بطاقة «🏅 شاراتي»: شارات تكسبها بإنهاء الدروس والمهام والمهارات وبالتعلّم أياماً متتالية، مع الشارة التالية الأقرب إليك.",
    link: "#/courses",
  },
  {
    id: "2026-12-19-video-saver",
    date: "2026-12-19T14:00:00Z",
    icon: "📶",
    important: true,
    title: "الفيديوهات أخفّ على الإنترنت الضعيف",
    text: "لا يُحمَّل أي فيديو قبل أن تضغط تشغيل، وتظهر مدته على غلافه. والدرس الذي فيه فيديوهان يعرضهما في تبويبين («🎬 شرح الدرس» و«🖱️ عرض عملي») فيعمل واحد فقط في كل مرة، وبعد انتهاء الشرح يظهر زر «التالي: العرض العملي». وإن كان اتصالك ضعيفاً تقترح عليك المنصة «🎧 صوت فقط».",
  },
  {
    id: "2026-12-19-updates-compact",
    date: "2026-12-19T11:00:00Z",
    icon: "🔔",
    title: "«ما الجديد» صار مختصراً",
    text: "كل تحديث يظهر الآن في سطر واحد، اضغطه لتقرأ تفاصيله. والتحديثات مجمّعة حسب التاريخ، والأقدم تحت زر «عرض الكل».",
  },
  {
    id: "2026-12-14-ethics-order-emergencies",
    date: "2026-12-14T20:00:00Z",
    important: true,
    icon: "🧭",
    title: "ترتيب جديد للمهارات، ودرس جديد عن التعليم في حالات الطوارئ",
    text: "أُعيد ترتيب المهارات لتبدأ بالأساس: بعد المهارتين الأولى والثانية تأتي «أخلاقيات التعامل مع الذكاء الاصطناعي» ثالثة، ثم «كيف أتعلم بالذكاء الاصطناعي» رابعة، ثم «ChatGPT ومنصات المعلمين المتخصصة» خامسة، ثم مهارات الأدوات والتدريس، ثم «تعليم الطلاب ثقافة الذكاء الاصطناعي» قبل «الوكيل الذكي». لم يتغير محتوى أي مهارة، ويبقى كل ما اجتزته محفوظاً. وفي المهارة الثانية درس جديد «التعليم في حالات الطوارئ: معايير INEE والذكاء الاصطناعي» بفيديو ومهمة، وهو مطلوب لإكمال البرنامج.",
  },
  {
    id: "2026-12-13-creative-skill",
    date: "2026-12-13T12:00:00Z",
    important: true,
    icon: "💡",
    title: "مهارة جديدة: أفكار إبداعية، ودرس «التفكير بعمق» في Copilot",
    text: "أُضيفت المهارة 16 «أفكار إبداعية: توظيف الذكاء الاصطناعي في التعليم»: تربط فيها الأدوات بعضها ببعض، فتكتب نص الدرس في ChatGPT وتحوّله إلى صوت طبيعي في ElevenLabs، ويقدّمه معلم افتراضي في HeyGen، وتحرّك صورة تعليمية في Google Vids، ثم تصمّم فكرتك الإبداعية لصفك. وفي مهارة Microsoft درس جديد عن وضع «التفكير بعمق» في Copilot لبناء خطة وحدة كاملة وتكييفها. وهما مطلوبان لإكمال البرنامج والحصول على الشهادة.",
    link: "#/course/skill-16",
  },
  {
    id: "2026-12-12-demo-galleries",
    date: "2026-12-12T12:00:00Z",
    important: true,
    icon: "🎬",
    title: "فيديو «عرض عملي» بصوت مشروح في أغلب الدروس",
    text: "صار في أغلب الدروس فيديو «🎬 عرض عملي خطوة بخطوة»: لقطات حقيقية من الأداة (ChatGPT وGemini وغيرهما) بالترتيب، مع شرح صوتي لكل خطوة وترجمة نصية. شاهده وطبّق الخطوات نفسها قبل أن تسلّم مهمة الدرس، وفي صفحة كل مهارة فيديو عملي للتطبيق الشامل.",
    link: "#/courses",
  },
  {
    id: "2026-12-06-lite-default",
    date: "2026-12-06T18:00:00Z",
    icon: "⚡",
    title: "الفيديوهات تعمل بالجودة الخفيفة تلقائياً",
    text: "صارت الفيديوهات تبدأ بالجودة «⚡ خفيفة» لتعمل بسرعة مع أي إنترنت. وإن أردت صورة أوضح فاختر «🎞️ عالية» من شريط الجودة تحت الفيديو (إن أتاحها المدرّب)، ويُحفظ اختيارك على جهازك.",
  },
  {
    id: "2026-12-06-remove-file",
    date: "2026-12-06T15:00:00Z",
    icon: "🗑️",
    title: "حذف الملف أو الصورة قبل التسليم",
    text: "اخترت صورة أو ملفاً بالخطأ؟ بعد الاختيار تظهر لك معاينة مصغّرة للصورة واسم الملف، وبجانبهما زر «✕ حذف» يلغي الاختيار لتختار الملف الصحيح قبل الضغط على «تسليم المهمة».",
  },
  {
    id: "2026-12-06-unified-levels",
    date: "2026-12-06T12:00:00Z",
    icon: "📶",
    title: "مستوى موحّد للجميع وشريط تقدّم واضح",
    text: "صار المستوى من ١ إلى ١٠ للجميع، وكل مستوى يساوي ١٠٪ من البرنامج، فإذا أنهيت البرنامج كاملاً بلغت المستوى ١٠. النقاط من الإنجاز فقط: الدرس المجتاز ١٠ نقاط، والمهمة الناجحة ٢٠، والاختبار البعدي الناجح ٥٠. أسئلة التدريب لا تعطي نقاطاً ولا تُنقص شيئاً عند الخطأ، فتدرّب بلا قلق. وفي لوحتك شريط يبيّن نسبة ما أنجزت، وكم نقطة بقيت للمستوى التالي.",
    link: "#/",
  },
  {
    id: "2026-12-05-light-video",
    date: "2026-12-05T18:00:00Z",
    icon: "⚡",
    title: "فيديوهات خفيفة لضعف الإنترنت، وصوت فقط، وتنزيل",
    text: "تحت كل فيديو صار شريط «الجودة»: «⚡ خفيفة» نسخة أصغر بنحو ٨ مرات تعمل مع الإنترنت الضعيف، و«🎧 صوت فقط» أصغر بنحو ٣٠ مرة لتسمع الشرح كاملاً، و«⬇ تنزيل» لتنزّل الفيديو حين يتوفر الإنترنت وتشاهده لاحقاً دون اتصال. اختيارك يُحفظ على جهازك ويسري على كل الفيديوهات، وتُحسب مشاهدتك بأي نسخة منها.",
    link: "#/courses",
  },
  {
    id: "2026-12-05-skill-gaps",
    date: "2026-12-05T15:00:00Z",
    icon: "📋",
    title: "تذكير واضح بما ينقصك في كل مهارة",
    text: "بناءً على اقتراح إحدى المتدربات: في نهاية كل مهارة (قبل الاختبار البعدي)، وبعد آخر مهمة فيها، وبعد نتيجة الاختبار، وفي آخر كل مجموعة في «مهامي»، تظهر لك قائمة بما لم تنجزه بعد: المهام التي لم تسلّمها أو لم تجتزها، والدروس غير المكتملة، والفيديوهات الباقية، والاختبار البعدي، مع رابط مباشر لكل منها.",
    link: "#/tasks",
  },
  {
    id: "2026-12-05-dashboard-counters",
    date: "2026-12-05T12:00:00Z",
    icon: "🔥",
    title: "عدّادات لوحتك صارت تعكس نشاطك",
    text: "سلسلة الأيام تحسب الآن كل يوم تعلّمت فيه دقيقة على الأقل (دروس، فيديو، مهام، اختبارات)، لا الإجابات التدريبية وحدها. وصارت «مهارات مكتملة» تعدّ المهارات التي اجتزتَ اختبارها البعدي. أما «مراجعات مستحقة» فتظهر فيها الأسئلة التي أخطأت فيها حين يحين موعد مراجعتها.",
    link: "#/",
  },
  {
    id: "2026-12-05-drag-drop",
    date: "2026-12-05T09:00:00Z",
    icon: "📥",
    title: "اسحب ملفك وأفلته في مربع الرفع",
    text: "بناءً على اقتراح إحدى المتدربات: صار بإمكانك سحب الملف (PDF أو صورة أو ملف صوتي) من مجلدك وإفلاته مباشرة في مربع الرفع داخل المهمة، دون البحث عنه في نافذة الاختيار. ويتلوّن المربع حين تمرّر الملف فوقه.",
    link: "#/tasks",
  },
  {
    id: "2026-12-05-grading-fixes",
    date: "2026-12-05T08:00:00Z",
    icon: "🛠️",
    title: "لا تعليق في «بانتظار التصحيح»",
    text: "إن تأخّر تصحيح مهمتك أكثر من عشر دقائق يُعاد طلبه تلقائياً حين تفتح المنصة، ويظهر تحت تسليمك سبب التأخير إن وُجد. وصار تصحيح فيديوهات YouTube أسرع.",
    link: "#/tasks",
  },
  {
    id: "2026-12-04-tool-links",
    date: "2026-12-04T12:00:00Z",
    icon: "🔗",
    title: "روابط الأدوات في الفيديوهات والدروس",
    text: "صارت فيديوهات الأدوات تُظهر رابط الموقع في شريط العنوان قبل شرح كل لقطة (مثل chatgpt.com وmagicschool.ai)، وصار في كل درس ومهارة صندوق «روابط الأدوات» تفتح منه الأداة مباشرة.",
    link: "#/courses",
  },
  {
    id: "2026-12-03-dots-scholar",
    date: "2026-12-03T12:00:00Z",
    icon: "🆕",
    title: "Dots وSemantic Scholar ولقطات حقيقية",
    text: "درس «المشاريع وDots» في المهارة 15 بفيديو جديد، وSemantic Scholar المجاني بدل Elicit في البحث العلمي، ولقطات حقيقية من ChatGPT وMagicSchool وKhanmigo داخل الفيديوهات.",
    link: "#/course/skill-15",
  },
  {
    id: "2026-12-02-fair-grading",
    date: "2026-12-02T12:00:00Z",
    icon: "⚖️",
    title: "تصحيح أعدل واختبارات بعدية جديدة",
    text: "المصحّح يقيّم المضمون لا الصياغة ولا يخصم للإملاء في معايير المضمون، ومهام الأدوات تحتاج لقطة شاشة من الأداة نفسها، وإعادة التسليم نفسه تأخذ الدرجة نفسها. والاختبارات البعدية صارت بأسئلة مواقف «اختر الأفضل»، ونتائجك السابقة محفوظة.",
    link: "#/tasks",
  },
  {
    id: "2026-12-02-points",
    date: "2026-12-02T08:00:00Z",
    icon: "⭐",
    title: "نقاط أكثر لجهدك",
    text: "المهمة الناجحة 100 نقطة، والاختبار البعدي 200، والدرس 50، والإجابة الصحيحة 20–40. وأُعيد حساب نقاطك السابقة بالقيم الجديدة.",
    link: "#/",
  },
  {
    id: "2026-12-01-new-skills",
    date: "2026-12-01T12:00:00Z",
    icon: "🎓",
    title: "مهارتان جديدتان وأربعة دروس",
    text: "أُضيفت المهارة 14 «تعليم الطلاب ثقافة الذكاء الاصطناعي» والمهارة 15 «ChatGPT ومنصات المعلمين المتخصصة»، وأربعة دروس في المهارات 2 و11 و13. وهي مطلوبة لإكمال البرنامج والحصول على الشهادة.",
    link: "#/courses",
  },
];

let cache = null;

/** كل التحديثات (المضمَّنة وإعلانات المدرّب)، الأحدث أولاً. */
export async function loadUpdates(force = false) {
  if (cache && !force) return cache;
  let posted = null;
  // إعلانات المدرّب تُحفظ على الجهاز ثلاث ساعات توفيراً للقراءات (والمشرف يراها محدّثة دائماً)
  const KEY = "smart-ai:announcements";
  if (!force && !state.isAdmin) {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (c && Date.now() - c.at < 3 * 3600_000) posted = c.list;
    } catch {
      /* لا تخزين */
    }
  }
  if (!posted) {
    posted = [];
    try {
      const snap = await getDocs(query(collection(db, "announcements"), orderBy("date", "desc"), limit(20)));
      posted = snap.docs.map((d) => {
        const { createdAt, ...rest } = d.data();
        return { id: d.id, icon: "📣", ...rest, posted: true };
      });
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list: posted }));
      } catch {
        /* لا تخزين */
      }
    } catch {
      /* بلا اتصال أو بلا صلاحية: نكتفي بالسجل المضمَّن */
    }
  }
  cache = [...posted, ...BUILTIN].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return cache;
}

const joinedAt = (p) => (p?.createdAt?.toDate ? p.createdAt.toDate().toISOString() : "");

/** ما لم يقرأه المتعلم: بعد آخر قراءة، ولا يشمل ما سبق إنشاء حسابه. */
export function unreadUpdates(list, progress = state.progress) {
  const since = [progress?.updatesSeenAt || "", joinedAt(progress)].sort().pop();
  return (list || []).filter((u) => String(u.date) > since);
}

export const unreadCount = () => (cache ? unreadUpdates(cache).length : 0);

/** تعليم كل التحديثات مقروءة. */
export function markUpdatesSeen() {
  if (!state.progress || state.viewAs) return;
  const latest = cache?.[0]?.date || new Date().toISOString();
  if ((state.progress.updatesSeenAt || "") >= latest) return;
  saveProgress({ ...state.progress, updatesSeenAt: latest });
}

const fmtDate = (d) => new Date(d).toLocaleDateString("ar-EG", { day: "numeric", month: "long" });

/** تحديث مختصر: سطر واحد (الأيقونة والعنوان والتاريخ)، والتفاصيل تنفتح عند الضغط. */
export const updateItemHtml = (u, isNew = false) => `<li class="upd-item${u.important ? " upd-important" : ""}${isNew ? " upd-new" : ""}">
  <details><summary><span class="upd-icon" aria-hidden="true">${esc(u.icon || "📣")}</span>
    <span class="upd-head"><span class="upd-title">${esc(u.title)}</span>
    <span class="upd-meta"><span class="muted small">${esc(fmtDate(u.date))}</span>${isNew ? '<span class="tag d2">جديد</span>' : ""}${u.important ? '<span class="tag upd-imp-tag">⭐ مهم</span>' : ""}</span></span></summary>
  <div class="upd-body"><p>${esc(u.text).replace(/\n/g, "<br>")}</p>${u.link ? `<a href="${esc(u.link)}" class="upd-link">اذهب إليه ←</a>` : ""}</div>
  </details></li>`;

/** تجميع حسب التاريخ: هذا الأسبوع، ثم هذا الشهر، ثم الأقدم. */
export function groupUpdates(list, now = Date.now()) {
  const day = 86400000, groups = [["هذا الأسبوع", []], ["هذا الشهر", []], ["أقدم", []]];
  for (const u of list) {
    const age = now - new Date(u.date).getTime();
    groups[age < 7 * day ? 0 : age < 31 * day ? 1 : 2][1].push(u);
  }
  return groups.filter(([, items]) => items.length);
}

/** نافذة الجديد عند فتح المنصة: تظهر مرة لكل دفعة جديدة. */
export function showUpdatesOnce(list) {
  // الأهم أولاً، ثم الأحدث
  const items = unreadUpdates(list).sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0));
  if (!items.length || document.querySelector(".celebrate")) return;
  const box = document.createElement("div");
  box.className = "celebrate updates-modal";
  box.innerHTML = `<div class="celebrate-card" role="dialog" aria-modal="true" aria-labelledby="upd-title">
    <div class="celebrate-emoji" aria-hidden="true">🔔</div>
    <h2 id="upd-title">${items.length === 1 ? "تحديث جديد في المنصة" : `${items.length.toLocaleString("ar-EG")} تحديثات جديدة في المنصة`}</h2>
    ${items.some((u) => u.important) ? `<p class="muted small">⭐ أهم الجديد في الأعلى</p>` : ""}
    <ul class="upd-list">${items.slice(0, 3).map((u) => updateItemHtml(u)).join("")}</ul>
    ${items.length > 3 ? `<p><a href="#/updates">و${(items.length - 3).toLocaleString("ar-EG")} غيرها في صفحة «ما الجديد»</a></p>` : ""}
    <button class="btn primary" type="button">حسناً</button>
  </div>`;
  const close = () => {
    markUpdatesSeen();
    box.remove();
    window.dispatchEvent(new Event("progress-changed"));
  };
  box.querySelector("button").addEventListener("click", close);
  box.querySelectorAll("a").forEach((a) => a.addEventListener("click", close));
  box.addEventListener("click", (e) => e.target === box && close());
  document.body.appendChild(box);
}
