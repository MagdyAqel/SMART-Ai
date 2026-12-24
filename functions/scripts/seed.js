// يرفع المهارات من مجلد content إلى Firestore:
//   - المهارة التي لها content/<id>/skill.json تُرفع كاملة،
//     وتُفصل إجابات الاختبار البعدي إلى courseKeys/<id> (لا يقرؤها المتدرب).
//   - بقية مهارات content/skills.json تُرفع «قريباً» لتظهر للمتدربين في المسار.
//   - تُنشأ إعدادات المنصة settings/platform إن لم تكن موجودة (نسبة النجاح 70%).
//   - المهارة الموجودة مسبقاً لا تُستبدل (حتى لا تضيع تعديلات المشرف من المحرّر)،
//     إلا مع --force، أو إذا كانت «قريباً» وأصبح لها محتوى في content.
//
// مع المحاكي:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed.js --project demo-smart-ai
// مع الإنتاج:   node scripts/seed.js --project <id>   (بعد gcloud auth application-default login)
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const args = process.argv.slice(2);
const projectId = args[args.indexOf("--project") + 1];
if (!args.includes("--project") || !projectId) {
  console.error("الاستخدام: node scripts/seed.js --project <project-id>");
  process.exit(1);
}
initializeApp({ projectId });
const db = getFirestore();

const CONTENT = new URL("../../content/", import.meta.url);
const PUBLIC = new URL("../../web/public/", import.meta.url);
// الوسائط التي لم تُنتج بعد لا تُعرض (تظهر للمتدرب «سيُضاف قريباً»)
const bare = (url) => String(url || "").split("?")[0];
const hasFile = (url) => typeof url === "string" && url.startsWith("/") && existsSync(new URL("." + bare(url), PUBLIC));
// رقم إصدار من محتوى الملف: إذا أُعيد إنتاج فيديو تغيّر رابطه، فلا يعرض المتصفح نسخة قديمة محفوظة
const hashes = new Map();
const ver = (url) => {
  if (!hasFile(url)) return url;
  const path = bare(url);
  if (!hashes.has(path)) hashes.set(path, createHash("md5").update(readFileSync(new URL("." + path, PUBLIC))).digest("hex").slice(0, 8));
  return `${path}?v=${hashes.get(path)}`;
};
// الملف المحلي نفسه بإصدار مختلف (نحدّثه)، لا رابط وضعه المشرف بنفسه (نتركه)
const sameFile = (a, b) => String(a || "").startsWith("/") && bare(a) === bare(b);
const versioned = (m) => ({
  ...m,
  url: ver(m.url),
  ...(m.poster !== undefined ? { poster: hasFile(m.poster) ? ver(m.poster) : "" } : {}),
  ...(m.captions ? { captions: hasFile(m.captions) ? ver(m.captions) : "" } : {}),
});
function availableMedia(skill) {
  const vid = (v) => (v && hasFile(v.url) ? versioned({ poster: "", ...v }) : null);
  const video = vid(skill.video);
  const tutorial = vid(skill.tutorial);
  const videos = (skill.videos || []).map(vid).filter(Boolean);
  const infographic = skill.infographic && hasFile(skill.infographic.url) ? versioned(skill.infographic) : null;
  const examples = (skill.examples || []).filter((x) => hasFile(x.url)).map(versioned);
  const cover = hasFile(skill.cover) ? ver(skill.cover) : "";
  // وسائط الدروس: نُخفي ملفات الموقع التي لم تُنتج بعد، ونُبقي الروابط الخارجية كما هي
  const lessons = (skill.lessons || []).map((L) => ({
    ...L,
    media: (L.media || [])
      .filter((m) => !String(m.url || "").startsWith("/") || hasFile(m.url))
      .map((m) => (String(m.url || "").startsWith("/") ? versioned(m) : m)),
    // خطوات العمل بلقطات حقيقية (تُعرض تحت فيديو الدرس)
    ...(L.steps ? { steps: L.steps.filter((x) => hasFile(x.url)).map((x) => ({ ...x, url: ver(x.url) })) } : {}),
  }));
  return { video, tutorial, videos, infographic, examples, cover, lessons };
}
const catalog = JSON.parse(readFileSync(new URL("skills.json", CONTENT), "utf8"));

const force = args.includes("--force");
const existing = new Map((await db.collection("courses").get()).docs.map((d) => [d.id, d.data()]));
const batch = db.batch();
let written = 0;
// «ما الجديد» التلقائي: كل تغيير يلاحظه المتعلم (مهارة أو درس جديد، تعديل نص درس، فيديو أُعيد إنتاجه،
// اختبار بعدي جديد) يُنشر إعلاناً في announcements دون أن يكتبه المدرّب. لا إعلانات في أول رفع لقاعدة فارغة.
const announce = existing.size > 0 && !args.includes("--no-announce");
const notes = [];
// حقول تنظيمية لا يراها المتعلم نصاً: تغييرها ليس تحديثاً للمحتوى
const FLAGS = ["optional", "optionalFor", "elective"];
const strip = ({ media, steps, optional, optionalFor, elective, ...L }) => L;
const isVideo = (m) => m && (m.type === "video" || /\.(mp4|webm)(\?|$)/.test(String(m.url || "")));
const versionChanged = (a, b) => a?.url && b?.url && sameFile(a.url, b.url) && a.url !== b.url;
function diffSkill(prev, next) {
  if (!next || next.comingSoon) return null;
  const title = next.title || prev?.title || "";
  if (!prev || prev.comingSoon) return { kind: "skill", title, lines: (next.lessons || []).map((L) => `• ${L.title}`) };
  const lines = [];
  const old = new Map((prev.lessons || []).map((L) => [L.id, L]));
  for (const L of next.lessons || []) {
    const o = old.get(L.id);
    if (!o) { lines.push(`• درس جديد: ${L.title}`); continue; }
    const vids = (L.media || []).filter(isVideo);
    const oldVids = (o.media || []).filter(isVideo);
    const vidNew = vids.some((m) => !oldVids.some((x) => sameFile(x.url, m.url) || x.url === m.url));
    const vidUpd = vids.some((m) => oldVids.some((x) => versionChanged(x, m)));
    const textUpd = JSON.stringify(strip(o)) !== JSON.stringify(strip(L));
    if (vidNew) lines.push(`• فيديو جديد في درس «${L.title}»`);
    else if (vidUpd) lines.push(`• فيديو محدَّث في درس «${L.title}»`);
    if (textUpd) lines.push(`• محتوى أو أسئلة محدَّثة في درس «${L.title}»`);
  }
  if (versionChanged(prev.video, next.video) || (!prev.video?.url && next.video?.url)) lines.push("• فيديو المهارة التعريفي محدَّث");
  if (versionChanged(prev.tutorial, next.tutorial) || (!prev.tutorial?.url && next.tutorial?.url)) lines.push("• فيديو الشرح العملي محدَّث");
  const pv = prev.videos || [];
  if ((next.videos || []).some((v, i) => versionChanged(pv[i], v) || !pv[i])) lines.push("• فيديوهات المهارة الإضافية محدَّثة");
  const q = (x) => JSON.stringify(x?.postTest?.questions || []);
  if (next.postTest && q(prev) !== q(next)) lines.push("• أسئلة الاختبار البعدي محدَّثة (نتائجك السابقة محفوظة)");
  return lines.length ? { kind: "update", title, lines } : null;
}
const note = (id, prev, next) => {
  if (!announce) return;
  const d = diffSkill(prev, next);
  if (d) notes.push({ id, ...d });
};
for (const entry of catalog) {
  const file = new URL(`${entry.id}/skill.json`, CONTENT);
  const prev = existing.get(entry.id);
  const hasContent = existsSync(file);
  // رفع contentVersion في skill.json يستبدل المهارة كاملة في النشر العادي (دون حاجة إلى --force)
  const repoVersion = hasContent ? JSON.parse(readFileSync(file, "utf8")).contentVersion || 0 : 0;
  const newer = repoVersion > (prev?.contentVersion || 0);
  if (prev && !force && !newer && !(prev.comingSoon && hasContent)) {
    // مهارة منشورة: نضيف فقط الوسائط التي أصبحت متاحة ولم تكن في الوثيقة
    if (hasContent) {
      const media = availableMedia(JSON.parse(readFileSync(file, "utf8")));
      const patch = {};
      // جديد، أو الملف نفسه بإصدار أحدث
      const fresh = (old, cur) => cur && (!old?.url || (sameFile(old.url, cur.url) && JSON.stringify(old) !== JSON.stringify(cur)));
      if (fresh(prev.video, media.video)) patch.video = media.video;
      if (fresh(prev.tutorial, media.tutorial)) patch.tutorial = media.tutorial;
      const pv = prev.videos || [];
      if (pv.length < media.videos.length || pv.some((v, i) => fresh(v, media.videos[i]))) patch.videos = media.videos;
      if (fresh(prev.infographic, media.infographic)) patch.infographic = media.infographic;
      if ((prev.examples || []).length < media.examples.length) patch.examples = media.examples;
      if (!prev.cover && media.cover) patch.cover = media.cover;
      // فيديوهات الدروس الجديدة: تُضاف إلى وسائط الدرس المطابق دون المساس بنصه أو أسئلته
      if (Array.isArray(prev.lessons)) {
        const repo = new Map(media.lessons.map((L) => [L.id, L.media || []]));
        const repoSteps = new Map(media.lessons.map((L) => [L.id, L.steps]));
        // وسم الدرس الاختياري يُؤخذ من المستودع (المشرف يغيّره في الإعدادات لا في الدرس)، دون استبدال نص المهارة
        const repoFlags = new Map(media.lessons.map((L) => [L.id, Object.fromEntries(FLAGS.filter((k) => L[k] !== undefined).map((k) => [k, L[k]]))]));
        let changed = false;
        const lessons = prev.lessons.map((L) => {
          const cur = repo.get(L.id) || [];
          const old = L.media || [];
          // نحدّث إصدار الملفات الموجودة، ونضيف الجديدة في البداية
          const updated = old.map((m) => cur.find((c) => sameFile(m.url, c.url)) || m);
          const add = cur.filter((c) => !old.some((m) => sameFile(m.url, c.url) || m.url === c.url));
          // خطوات اللقطات: تُؤخذ من المستودع كما هي (لا يحرّرها المشرف)
          const steps = repoSteps.get(L.id);
          const stepsChanged = steps !== undefined && JSON.stringify(steps) !== JSON.stringify(L.steps);
          const flags = repoFlags.get(L.id);
          const flagsChanged = flags && FLAGS.some((k) => JSON.stringify(flags[k]) !== JSON.stringify(L[k]));
          if (!add.length && JSON.stringify(updated) === JSON.stringify(old) && !stepsChanged && !flagsChanged) return L;
          changed = true;
          const base = flagsChanged ? Object.fromEntries(Object.entries(L).filter(([k]) => !FLAGS.includes(k))) : L;
          return { ...base, ...(flagsChanged ? flags : {}), media: [...add, ...updated], ...(stepsChanged ? { steps } : {}) };
        });
        if (changed) patch.lessons = lessons;
      }
      if (Object.keys(patch).length) {
        note(entry.id, prev, { ...prev, ...patch });
        batch.set(db.doc(`courses/${entry.id}`), patch, { merge: true });
        console.log(`  ${entry.id}: حُدِّثت دون استبدال النص (${Object.keys(patch).join("، ")})`);
      }
    }
    continue;
  }
  written++;
  const base = { ...entry, order: entry.number, updatedAt: FieldValue.serverTimestamp() };
  if (!hasContent) {
    batch.set(db.doc(`courses/${entry.id}`), { ...base, comingSoon: true, lessons: [] });
    continue;
  }
  const skill = JSON.parse(readFileSync(file, "utf8"));
  const keys = {};
  const questions = (skill.postTest?.questions ?? []).map(({ answer, explanation, ...q }) => {
    keys[q.id] = { answer, explanation: explanation ?? "" };
    return q;
  });
  const doc = {
    ...base,
    ...skill,
    order: skill.order ?? entry.number,
    comingSoon: false,
    ...availableMedia(skill),
    postTest: { passScore: skill.postTest?.passScore ?? null, questions },
    updatedAt: FieldValue.serverTimestamp(),
  };
  note(entry.id, prev, doc);
  batch.set(db.doc(`courses/${entry.id}`), doc);
  batch.set(db.doc(`courseKeys/${entry.id}`), { postTest: keys });
}
// إعلان لكل مهارة تغيّرت، بمعرّف ثابت من مضمون التغيير (إعادة تشغيل الرفع لا تكرّره)
const now = new Date().toISOString();
for (const n of notes) {
  const num = catalog.find((c) => c.id === n.id)?.number;
  const name = `${num ? `المهارة ${num}: ` : ""}${n.title}`;
  const shown = n.lines.slice(0, 8);
  const text = (n.kind === "skill" ? `أُضيفت مهارة جديدة إلى البرنامج، ودروسها:\n` : "")
    + shown.join("\n") + (n.lines.length > shown.length ? `\n• و${n.lines.length - shown.length} تحديثات أخرى` : "");
  const id = "auto-" + createHash("md5").update(n.id + "|" + n.lines.join("|")).digest("hex").slice(0, 16);
  batch.set(db.doc(`announcements/${id}`), {
    title: n.kind === "skill" ? `مهارة جديدة: ${name}` : `تحديث في ${name}`,
    text, link: `#/course/${n.id}`, icon: n.kind === "skill" ? "🎓" : "🔄",
    date: now, auto: true, createdAt: FieldValue.serverTimestamp(),
  });
  console.log(`  إعلان تلقائي: ${n.id} (${n.lines.length} تغيير)`);
}
await batch.commit();

// لوحة الصدارة: حذف صفوف النظام القديم للنقاط (قبل توحيد المستويات) حتى تكفي قراءة ١٠ صفوف فقط.
// صف المتعلم يُكتب من جديد بالنظام الموحّد حين يدخل المنصة.
{
  const CUTOFF = Date.parse("2026-12-06T10:30:00Z"); // نشر النظام الموحّد
  let maxPoints = 0;
  for (const entry of catalog) {
    const file = new URL(`${entry.id}/skill.json`, CONTENT);
    if (!existsSync(file)) continue;
    const s = JSON.parse(readFileSync(file, "utf8"));
    if (s.comingSoon) continue;
    for (const l of s.lessons || []) maxPoints += 10 + 20 * (l.tasks || []).length;
    if (s.postTest?.questions?.length) maxPoints += 50;
  }
  const rows = await db.collection("leaderboard").get();
  const stale = rows.docs.filter((d) => {
    const r = d.data();
    const at = r.updatedAt?.toMillis?.() || 0;
    return at < CUTOFF || !(r.level <= 10) || !(r.xp <= maxPoints);
  });
  for (let i = 0; i < stale.length; i += 400) {
    const b = db.batch();
    stale.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  if (stale.length) console.log(`  لوحة الصدارة: حُذف ${stale.length} صفاً من النظام القديم.`);
}

const settingsRef = db.doc("settings/platform");
if (!(await settingsRef.get()).exists) await settingsRef.set({ passScore: 70, sequential: true });
// --free: الخطة المجانية بلا دوال سحابية (تصحيح الاختبار البعدي في المتصفح)
if (args.includes("--free")) await settingsRef.set({ freeMode: true }, { merge: true });
if (args.includes("--server-grading")) await settingsRef.set({ freeMode: false }, { merge: true });

console.log(`رُفعت ${written} مهارة من ${catalog.length} إلى المشروع ${projectId}${force ? " (مع الاستبدال)" : ""}.`);
