// ملفات PDF للمهام في الخطة المجانية (بلا Firebase Storage): يُحفظ الملف في Firestore مقسّماً إلى أجزاء
// نصية (base64) داخل users/{uid}/submissions/{id}/chunks، ويُعاد تجميعه للمدرّب أو لـ Gemini.
import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "./firebase.js";

export const PDF_MAX_MB = 3;
const CHUNK = 900_000; // حرفاً لكل جزء (حد الوثيقة في Firestore نحو 1 ميغابايت)

const toBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("تعذّرت قراءة الملف."));
    r.readAsDataURL(file);
  });

/** يتحقق من الملف، ويعيد رسالة خطأ عربية أو "" إن كان صالحاً. */
export function checkPdf(file) {
  if (!file) return "اختر ملف PDF أولاً.";
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return "الملف يجب أن يكون بصيغة PDF.";
  if (file.size > PDF_MAX_MB * 1024 * 1024) return `حجم الملف أكبر من ${PDF_MAX_MB} ميغابايت. صغّره (مثلاً: احفظه بجودة أقل أو بلا صور كبيرة).`;
  return "";
}

/** يحفظ التسليم وأجزاء الملف معاً في عملية واحدة. data: حقول التسليم (بلا file). */
export async function submitWithPdf(uid, data, file) {
  const b64 = await toBase64(file);
  const parts = [];
  for (let i = 0; i < b64.length; i += CHUNK) parts.push(b64.slice(i, i + CHUNK));
  const subRef = doc(collection(db, "users", uid, "submissions"));
  const batch = writeBatch(db);
  batch.set(subRef, {
    ...data,
    file: { name: file.name.slice(0, 120), size: file.size, type: "application/pdf", chunks: parts.length },
  });
  parts.forEach((p, i) => batch.set(doc(subRef, "chunks", String(i).padStart(2, "0")), { i, data: p }));
  await batch.commit();
  return subRef;
}

/** يعيد محتوى الملف base64 كاملاً بتجميع أجزائه بالترتيب. */
export async function loadPdfBase64(subRef) {
  const snap = await getDocs(collection(subRef, "chunks"));
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => a.i - b.i)
    .map((x) => x.data)
    .join("");
}

/** يعيد رابطاً محلياً (blob) للملف لعرضه أو تنزيله. */
export async function pdfUrl(subRef) {
  const b64 = await loadPdfBase64(subRef);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

/** يحذف أجزاء ملف PDF لتسليم (لتوفير المساحة). */
export async function deletePdfChunks(subRef) {
  const snap = await getDocs(collection(subRef, "chunks"));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}
