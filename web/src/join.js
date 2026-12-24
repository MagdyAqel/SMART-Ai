// رابط تسجيل خاص بكل مجموعة (ديسمبر 2026، طلب صاحب المشروع): ‎#/join/<رمز>‎
// من يفتحه يملأ بياناته ويوافق على التعهد، فينضم إلى المجموعة مباشرة، ما دام التسجيل فيها مفتوحاً (regOpen/regFrom/regUntil).
// لا يتوقف الرابط على «التسجيل الذاتي» العام: تحكمه إعدادات مجموعته وحدها.
// التخزين: joinLinks/{رمز} = { group, name, role, regOpen, regFrom, regUntil, fields, terms } يقرؤه من معه الرمز فقط،
//          users/{uid} = { group, joinCode, joinInfo: {...}, pledge: { v, name, terms, at } }
// والقواعد نفسها في firestore.rules (joinOk): المدة تُقرأ من settings/platform لا من نسخة الرابط، ووقت التعهد هو وقت الخادم.
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { PRIMARY } from "./base.js";
import { db } from "./firebase.js";
import { PLEDGE_VERSION } from "./pledge.js";

/** بيانات يختار المدرّب ما يُطلب منها عند التسجيل (الاسم والبريد مطلوبان دائماً). */
export const JOIN_FIELDS = {
  sid: { label: "الرقم الجامعي", max: 20, dir: "ltr", mode: "numeric", re: /^[0-9٠-٩]{4,20}$/, err: "اكتب الرقم الجامعي بالأرقام فقط." },
  org: { label: "الجامعة أو المدرسة", max: 80 },
  major: { label: "التخصص", max: 80 },
  phone: { label: "رقم الجوال", max: 20, dir: "ltr", mode: "tel", re: /^[+0-9٠-٩\s-]{7,20}$/, err: "اكتب رقم الجوال بالأرقام." },
};
export const DEFAULT_FIELDS = ["sid", "major"];
export const TERMS_MAX = 1500;

export const joinUrl = (code) => `${import.meta.env.DEV ? `${location.origin}/` : PRIMARY}#/join/${code}`;
export const joinCodeOf = (hash = location.hash) => (hash.match(/^#\/join\/([a-z0-9]{10,24})(?:[/?].*)?$/) || [])[1] || null;

/** رمز عشوائي لا يُخمَّن (١٤ حرفاً من ٣٢). */
export function newJoinCode() {
  const abc = "abcdefghjkmnpqrstuvwxyz234567890".slice(0, 32);
  return [...crypto.getRandomValues(new Uint8Array(14))].map((b) => abc[b % 32]).join("");
}

/** ما يُنشر في مستند الرابط من إعدادات المجموعة (يراه من يفتح الرابط قبل تسجيل الدخول). */
export const linkData = (groupId, g, { fields, terms }) => ({
  group: groupId, name: g.name, role: g.role || "",
  regOpen: g.regOpen !== false, regFrom: g.regFrom || null, regUntil: g.regUntil || null,
  fields: Object.keys(JOIN_FIELDS).filter((k) => (fields || []).includes(k)),
  terms: String(terms || "").trim().slice(0, TERMS_MAX),
});

export async function loadJoin(code) {
  const snap = await getDoc(doc(db, "joinLinks", code));
  return snap.exists() ? { code, ...snap.data() } : null;
}
/** روابط كل المجموعات للمدرّب: { [معرّف المجموعة]: { code, ... } } */
export async function loadJoinLinks() {
  const snap = await getDocs(collection(db, "joinLinks"));
  return Object.fromEntries(snap.docs.map((d) => [d.data().group, { code: d.id, ...d.data() }]));
}
export const saveJoinLink = (code, data) => setDoc(doc(db, "joinLinks", code), { ...data, updatedAt: serverTimestamp() });
export const deleteJoinLink = (code) => deleteDoc(doc(db, "joinLinks", code));

/** رسالة خطأ في بيانات التسجيل، أو "" إن كانت صالحة. */
export function infoError(fields, info) {
  for (const k of fields || []) {
    const f = JOIN_FIELDS[k];
    if (!f) continue;
    const v = info[k] || "";
    if (!v) return `اكتب: ${f.label}.`;
    if (f.re && !f.re.test(v)) return f.err;
  }
  return "";
}

/** الحقول التي تُكتب في ملف المتدرب عند الانضمام. */
export const joinPatch = (j) => ({
  group: j.link.group,
  joinCode: j.link.code,
  joinInfo: j.info || {},
  pledge: { v: PLEDGE_VERSION, name: j.name || "", terms: j.link.terms || "", at: serverTimestamp() },
});

/** ينضم صاحب حساب قائم (بلا مجموعة، أو عضو في المجموعة نفسها لم يوقّع بعد). */
export const joinExisting = (uid, j) => setDoc(doc(db, "users", uid), joinPatch(j), { merge: true });
