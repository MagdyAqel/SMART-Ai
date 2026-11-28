// ملفات المهام (PDF أو صورة) في الخطة المجانية (بلا Firebase Storage): يُحفظ الملف في Firestore مقسّماً إلى أجزاء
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

const isPdf = (f) => f?.type === "application/pdf" || /\.pdf$/i.test(f?.name || "");
const isAudio = (f) => /^audio\/(mpeg|mp3|wav|x-wav|aac|ogg)$/i.test(f?.type || "") || /\.(mp3|wav|aac|ogg)$/i.test(f?.name || "");
const isImage = (f) => /^image\/(png|jpe?g|webp|gif|heic|heif)$/i.test(f?.type || "") || /\.(png|jpe?g|webp|gif|heic)$/i.test(f?.name || "");

/** يتحقق من الملف حسب المسموح ("pdf" و/أو "image")، ويعيد رسالة خطأ عربية أو "". */
export function checkPdf(file, allow = ["pdf"]) {
  const names = { pdf: "ملف PDF", image: "صورة", audio: "ملف صوتي MP3" };
  const what = allow.map((k) => names[k]).join(" أو ");
  if (!file) return `اختر ${what} أولاً.`;
  const okType = (allow.includes("pdf") && isPdf(file)) || (allow.includes("image") && isImage(file)) || (allow.includes("audio") && isAudio(file));
  if (!okType) return `الملف يجب أن يكون ${what}.`;
  // الصور تُصغَّر تلقائياً قبل الرفع، فلا نرفضها بسبب الحجم إلا إن كانت ضخمة جداً
  const limit = isImage(file) ? 25 : PDF_MAX_MB;
  if (file.size > limit * 1024 * 1024) return `حجم الملف أكبر من ${limit} ميغابايت. صغّره ثم أعد المحاولة.`;
  return "";
}

/** يصغّر الصورة (أطول ضلع 2000 بكسل، JPEG) لتناسب التخزين وتبقى واضحة. */
async function compressImage(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("تعذّرت قراءة الصورة. جرّب صيغة PNG أو JPG.");
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.9, 0.8, 0.7, 0.6]) {
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
    if (blob.size <= PDF_MAX_MB * 1024 * 1024 || q === 0.6) {
      return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    }
  }
}

/** يحفظ التسليم وأجزاء الملف معاً في عملية واحدة. data: حقول التسليم (بلا file). */
export async function submitWithPdf(uid, data, original) {
  const file = isImage(original) ? await compressImage(original) : original;
  if (file.size > PDF_MAX_MB * 1024 * 1024) throw new Error(`حجم الملف أكبر من ${PDF_MAX_MB} ميغابايت.`);
  const b64 = await toBase64(file);
  const parts = [];
  for (let i = 0; i < b64.length; i += CHUNK) parts.push(b64.slice(i, i + CHUNK));
  const subRef = doc(collection(db, "users", uid, "submissions"));
  const batch = writeBatch(db);
  batch.set(subRef, {
    ...data,
    file: {
      name: file.name.slice(0, 120), size: file.size, chunks: parts.length,
      type: isPdf(file) ? "application/pdf" : isAudio(file) ? (/wav/i.test(file.type + file.name) ? "audio/wav" : /ogg/i.test(file.type + file.name) ? "audio/ogg" : /aac/i.test(file.type + file.name) ? "audio/aac" : "audio/mpeg") : "image/jpeg",
    },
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
export async function pdfUrl(subRef, type = "application/pdf") {
  const b64 = await loadPdfBase64(subRef);
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type }));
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
