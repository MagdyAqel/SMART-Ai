// تقييم المنصة: مقياس من ٢٠ عبارة في ٤ مجالات، بتدرّج خماسي (ليكرت) بوجوه تعبيرية.
// التخزين: ratings/{uid} = { answers: { q1: 1..5, … }, liked, suggest, createdAt, updatedAt } (القواعد في firestore.rules).
// الإلزام (ratingRequired: تُقفل المنصة حتى التقييم) وشرط الشهادة (ratingForCert) إعدادان عامّان،
// ولكل مجموعة أن تغيّرهما (groups.js).
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase.js";
import { state } from "./store.js";

export const SCALE = [
  { v: 1, emoji: "😣", label: "لا أوافق بشدة" },
  { v: 2, emoji: "🙁", label: "لا أوافق" },
  { v: 3, emoji: "😐", label: "محايد" },
  { v: 4, emoji: "🙂", label: "أوافق" },
  { v: 5, emoji: "🤩", label: "أوافق بشدة" },
];

/** المجالات وعباراتها. لكل عبارة مقترح تطوير يظهر للمدرّب حين يقلّ متوسطها. */
export const DOMAINS = [
  {
    id: "content",
    icon: "📚",
    title: "المحتوى والمهارات",
    color: "#0d9488",
    items: [
      ["q1", "المهارات المقدّمة مفيدة لعملي في التدريس.", "اربط كل مهارة بموقف صفّي محدد، وأضف مثالاً من المرحلة التي يدرّسها المتدربون."],
      ["q2", "شرح الدروس واضح ومنظّم.", "قسّم الدروس الطويلة، وأضف في بدايتها ما سيتعلمه المتدرب وفي نهايتها ملخصاً قصيراً."],
      ["q3", "الأمثلة والتطبيقات قريبة من واقع الصف.", "أضف أمثلة من مواد ومراحل مختلفة، واطلب من المتدربين مشاركة أمثلتهم."],
      ["q4", "مستوى المحتوى مناسب لي.", "قدّم مساراً مختصراً للمبتدئين وتحدياً إضافياً للمتقدمين."],
      ["q5", "تعلّمت أدوات جديدة سأستخدمها فعلاً.", "ركّز على الأدوات المجانية المتاحة، وأضف بدائل عند تعذّر أداة."],
    ],
  },
  {
    id: "media",
    icon: "🎬",
    title: "الفيديوهات والوسائط",
    color: "#7c3aed",
    items: [
      ["q6", "الفيديوهات واضحة الصوت والصورة.", "راجع جودة الصوت والتباين في الفيديوهات الأقل مشاهدة، وأعد إنتاج الضعيف منها."],
      ["q7", "مدة الفيديوهات مناسبة.", "قسّم الفيديوهات الطويلة إلى مقاطع أقصر من خمس دقائق."],
      ["q8", "الصور والإنفوغرافيك تساعدني على الفهم.", "أضف إنفوغرافيك يلخّص خطوات كل أداة، وصوراً أوضح للخطوات."],
      ["q9", "العروض العملية خطوة بخطوة سهّلت عليّ التطبيق.", "أضف عروضاً عملية للأدوات التي لا عرض لها، وأبطئ الخطوات المهمة."],
      ["q10", "الفيديوهات تعمل بسلاسة على جهازي واتصالي.", "ذكّر المتدربين بخيار «⚡ خفيفة» و«🎧 صوت فقط» وحفظ المهارة للمشاهدة دون إنترنت."],
    ],
  },
  {
    id: "tasks",
    icon: "📝",
    title: "المهام والتصحيح",
    color: "#c2410c",
    items: [
      ["q11", "تعليمات المهام واضحة.", "أضف مثالاً لتسليم جيد لكل مهمة، ووضّح ما يُرفع بالضبط."],
      ["q12", "المهام مرتبطة بما تعلّمته في الدروس.", "اربط كل مهمة بالدرس الذي قبلها بإشارة صريحة إلى ما تطبّقه."],
      ["q13", "التصحيح الآلي عادل ويعكس مستوى عملي.", "راجع شدة التصحيح، واعرض المعايير ودرجاتها قبل التسليم."],
      ["q14", "التغذية الراجعة على مهامي ساعدتني على التحسّن.", "اجعل التغذية الراجعة أقصر وأكثر تحديداً: نقطة قوة واحدة وخطوة تحسين واحدة."],
      ["q15", "عدد المهام والوقت المتاح لها مناسبان.", "خفّف حجم المهام (متوسطة أو الحد الأدنى) أو مدّد فترة إتاحة المجموعة."],
    ],
  },
  {
    id: "ux",
    icon: "🧭",
    title: "سهولة الاستخدام والتجربة",
    color: "#1d4ed8",
    items: [
      ["q16", "التنقّل في المنصة سهل وواضح.", "بسّط القائمة، وأضف جولة تعريفية قصيرة لأول دخول."],
      ["q17", "المنصة تعمل جيداً على الهاتف.", "اختبر الصفحات الأكثر استخداماً على الهاتف، وكبّر الأزرار الصغيرة."],
      ["q18", "الشارات والنقاط والتقدّم تحفّزني على الاستمرار.", "أضف تحديات أسبوعية وشارات جديدة، واعرض التقدّم بشكل أوضح."],
      ["q19", "الإشعارات و«ما الجديد» تبقيني على اطلاع.", "أرسل إشعاراً قصيراً لكل تغيير مهم، وقلّل الإشعارات الثانوية."],
      ["q20", "أنصح زملائي بالتدريب على هذه المنصة.", "اسأل غير الراضين عن السبب في جلسة قصيرة، وعالج أكثر ما يتكرر."],
    ],
  },
];

export const ITEMS = DOMAINS.flatMap((d) => d.items.map(([id, text, tip]) => ({ id, text, tip, domain: d })));

/** تقييم المتدرب الحالي (يُحمَّل مرة واحدة لكل جلسة). */
export async function loadMyRating(force = false) {
  if (!state.user) return null;
  if (state.ratingUid === state.user.uid && !force) return state.rating;
  state.ratingUid = state.user.uid;
  state.rating = await getDoc(doc(db, "ratings", state.user.uid))
    .then((d) => (d.exists() ? d.data() : null))
    .catch(() => null);
  return state.rating;
}

export const isComplete = (r) => Boolean(r?.answers) && ITEMS.every((i) => r.answers[i.id] >= 1 && r.answers[i.id] <= 5);

export async function saveMyRating({ answers, liked, suggest }) {
  // مرة واحدة فقط: القواعد ترفض أي تعديل بعد الإرسال (إلا أن يحذفه المدرّب فيُتاح من جديد)
  const ref = doc(db, "ratings", state.user.uid);
  const data = {
    answers,
    liked: String(liked || "").slice(0, 1000),
    suggest: String(suggest || "").slice(0, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(ref, data);
  state.rating = { ...data, createdAt: new Date(), updatedAt: new Date() };
  return state.rating;
}

const on = (v) => v === true || v === "true";
/** هل التقييم إلزامي لهذا المتدرب الآن (تُقفل المنصة)؟ */
export const ratingRequired = (settings) => on(settings?.ratingRequired);
/** هل الشهادة مشروطة بالتقييم؟ */
export const ratingForCert = (settings) => on(settings?.ratingForCert) || on(settings?.ratingRequired);

/** متوسط عبارة أو مجموعة عبارات، ونسبته المئوية (المتوسط ÷ ٥). */
export function stats(ratings, ids) {
  const vals = ratings.flatMap((r) => ids.map((id) => r.answers?.[id]).filter((v) => v >= 1 && v <= 5));
  const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const dist = SCALE.map((s) => vals.filter((v) => v === s.v).length);
  return { n: vals.length, mean, pct: Math.round((mean / 5) * 100), agree: vals.length ? Math.round(((dist[3] + dist[4]) / vals.length) * 100) : 0, dist };
}

/** وصف لفظي للمتوسط (معيار شائع لمقياس ليكرت الخماسي: طول الفئة ٠٫٨). */
export function level(mean) {
  if (!mean) return { label: "—", tone: "" };
  if (mean >= 4.2) return { label: "مرتفع جداً", tone: "ok" };
  if (mean >= 3.4) return { label: "مرتفع", tone: "ok" };
  if (mean >= 2.6) return { label: "متوسط", tone: "mid" };
  if (mean >= 1.8) return { label: "منخفض", tone: "bad" };
  return { label: "منخفض جداً", tone: "bad" };
}

/** المدرّب يحذف تقييم متدرب، فيستطيع المتدرب أن يقيّم من جديد. */
export const deleteRating = (uid) => deleteDoc(doc(db, "ratings", uid));

/** يُتاح التقييم بعد اجتياز أكثر من نصف المهارات المنشورة (الاختبار البعدي لكل منها). */
export function ratingProgress(courses, progress) {
  const live = (courses || []).filter((c) => !c.comingSoon);
  const passed = live.filter((c) => progress?.postTests?.[c.id]?.passed).length;
  return { passed, total: live.length, open: live.length > 0 && passed * 2 > live.length };
}
