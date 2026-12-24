// هل أنهى المتدرب البرنامج؟ الحكم بشروط الشهادة نفسها (المهام المطلوبة والاختبارات البعدية) أو بشهادة معتمدة في السجل،
// لا بنسبة الدروس: قد يحصل على الشهادة ونسبته أقل من ١٠٠٪ (دروس أُضيفت لاحقاً أو لم يُجب عن أسئلتها).
import { collection, getDocs } from "firebase/firestore";
import { certCode } from "./cert-issue.js";
import { db } from "./firebase.js";
import { effectiveSettings } from "./groups.js";
import { certificateData } from "./views/certificate.js";

/** سجل الشهادات المعتمدة للمدرّب: Map(رقم الشهادة ← بياناتها). عند التعذّر: null، فيُحكم بالشروط وحدها. */
export const loadIssued = () =>
  getDocs(collection(db, "certificates")).then((s) => new Map(s.docs.map((d) => [d.id, d.data()]))).catch(() => null);

/** { finished, issued, tasksLeft, testsLeft } لمتدرب واحد بإعدادات مجموعته. */
export function completion(user, courses, platform, issuedCodes) {
  const c = certificateData(courses, user, effectiveSettings(platform || {}, user));
  const issued = Boolean(issuedCodes?.has(certCode(user.uid)));
  return {
    issued,
    finished: issued || c.done,
    tasksLeft: c.rows.reduce((n, r) => n + r.missingTasks.length, 0) + c.electives.left,
    testsLeft: c.rows.filter((r) => !r.test?.passed).length,
  };
}

/** لكل المتدربين: Map(uid ← completion). */
export const completionMap = (users, courses, platform, issuedCodes) =>
  new Map(users.map((u) => [u.uid, completion(u, courses, platform, issuedCodes)]));
