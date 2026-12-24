/** رقم الشهادة الثابت لكل متعلم (يُطبع على الشهادة). */
export const certCode = (uid) => `SA-${String(uid || "").slice(0, 8).toUpperCase()}`;

/**
 * شهادة اعتُمدت قبل نظام «اختر ٥ من ١٠»: تبقى نقاط صاحبها ودرجاته ومستواه محسوبة بالقاعدة السابقة كما هي
 * (طلب صاحب المشروع، 24 ديسمبر 2026: هي ضمن تقييم جامعي). انظر electiveStatus.
 */
const ELECTIVES_SINCE = Date.parse("2026-12-24T16:44:00Z");
export const certifiedBefore = (rec) => {
  if (!rec) return false;
  const at = rec.issuedAt?.toMillis?.() ?? Number(rec.issuedAt);
  return !at || at < ELECTIVES_SINCE;
};
