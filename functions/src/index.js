import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { defineInt, defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import {
  generateCourse as generateCourseWithClaude,
  generateQuiz as generateQuizWithClaude,
  gradeWithRubric,
  runTraineePrompt,
  streamTutorReply,
  toHttpsError,
} from "./claude.js";
import {
  InputError,
  MAX_UPLOAD_BYTES,
  UPLOAD_TYPES,
  normalizeCourse,
  computeGrade,
  gradePostTest,
  isUnlocked,
  parsePostTestInput,
  resolvePassScore,
  normalizeQuestions,
  normalizeTask,
  parseCourseInput,
  parseQuizInput,
  parseSubmissionInput,
  parseTutorInput,
  slugify,
} from "./validate.js";

initializeApp();
const db = getFirestore();

setGlobalOptions({ region: "us-central1", maxInstances: 10 });

const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const DAILY_AI_LIMIT = defineInt("DAILY_AI_LIMIT", { default: 60 });

function requireAuth(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "سجّل الدخول أولاً.");
  return request.auth.uid;
}

function requireAdmin(request) {
  const uid = requireAuth(request);
  if (request.auth.token.admin !== true) throw new HttpsError("permission-denied", "هذه الميزة للمشرفين فقط.");
  return uid;
}

function parse(fn, data) {
  try {
    return fn(data);
  } catch (err) {
    if (err instanceof InputError) throw new HttpsError("invalid-argument", err.message);
    throw err;
  }
}

/** يحسب طلبات الذكاء الاصطناعي لكل متدرب يومياً حتى لا تتجاوز التكلفة الحد. */
async function consumeQuota(uid, cost = 1) {
  const day = new Date().toISOString().slice(0, 10);
  const ref = db.doc(`usage/${uid}_${day}`);
  const limit = DAILY_AI_LIMIT.value();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? snap.get("count") : 0;
    if (count + cost > limit) {
      throw new HttpsError("resource-exhausted", `وصلت إلى الحد اليومي (${limit} طلباً). عُد غداً!`);
    }
    tx.set(ref, { uid, day, count: count + cost, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
}

async function loadLesson(courseId, lessonId) {
  const snap = await db.doc(`courses/${courseId}`).get();
  if (!snap.exists) return null;
  const course = snap.data();
  const lesson = course.lessons?.find((l) => l.id === lessonId);
  return lesson ? { course, lesson } : null;
}

const aiOptions = { secrets: [ANTHROPIC_API_KEY], memory: "512MiB" };

/** المدرّب الذكي: محادثة مبثوثة، مع سياق الدرس الحالي إن وُجد. */
export const tutorChat = onCall({ ...aiOptions, timeoutSeconds: 300 }, async (request, response) => {
  const uid = requireAuth(request);
  const input = parse(parseTutorInput, request.data);
  await consumeQuota(uid);
  const lesson = input.courseId && input.lessonId ? await loadLesson(input.courseId, input.lessonId) : null;
  try {
    const result = await streamTutorReply({
      apiKey: ANTHROPIC_API_KEY.value(),
      messages: input.messages,
      lesson,
      signal: response?.signal,
      onText: async (text) => {
        if (request.acceptsStreaming) await response.sendChunk(text);
      },
    });
    return result;
  } catch (err) {
    throw toHttpsError(err);
  }
});

/** يولّد اختباراً من موضوع أو نص مرجعي، ويحفظه في حساب المتدرب. */
export const generateQuiz = onCall({ ...aiOptions, timeoutSeconds: 300 }, async (request) => {
  const uid = requireAuth(request);
  const input = parse(parseQuizInput, request.data);
  await consumeQuota(uid);
  let quiz;
  try {
    quiz = await generateQuizWithClaude({ apiKey: ANTHROPIC_API_KEY.value(), input });
  } catch (err) {
    throw toHttpsError(err);
  }
  const questions = normalizeQuestions(quiz.questions);
  if (questions.length === 0) {
    throw new HttpsError("internal", "لم يُنتج النموذج أسئلة صالحة، حاول مرة أخرى.");
  }
  const doc = {
    title: quiz.title?.trim() || input.topic || "اختبار مولَّد",
    topic: input.topic,
    difficulty: input.difficulty,
    fromSource: Boolean(input.sourceText),
    questions,
    createdAt: FieldValue.serverTimestamp(),
  };
  const ref = await db.collection(`users/${uid}/quizzes`).add(doc);
  return { id: ref.id, title: doc.title, questions };
});

/** للمشرفين: يبني دورة كاملة (دروس وأسئلة) وينشرها في المنصة. */
export const generateCourse = onCall({ ...aiOptions, timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
  const uid = requireAdmin(request);
  const input = parse(parseCourseInput, request.data);
  let course;
  try {
    course = await generateCourseWithClaude({ apiKey: ANTHROPIC_API_KEY.value(), input });
  } catch (err) {
    throw toHttpsError(err);
  }
  const base = slugify(input.topic, "course");
  const courseId = `${base}-${Date.now().toString(36)}`;
  const doc = parse((c) => normalizeCourse(c, { courseId }), course);
  const order = Date.now();
  await db.doc(`courses/${courseId}`).set({
    ...doc,
    order,
    generated: true,
    createdBy: uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { id: courseId, title: doc.title, lessons: doc.lessons.length };
});

/**
 * التصحيح الذاتي لمهمة تطبيقية: تُقرأ المهمة ومعاييرها من Firestore (لا من المتصفح)،
 * ويُشغَّل برومبت المتدرب إن كانت المهمة برومبت، ثم يُقيَّم العمل وفق المعايير.
 */
export const gradeSubmission = onCall({ ...aiOptions, timeoutSeconds: 300 }, async (request) => {
  const uid = requireAuth(request);
  const input = parse(parseSubmissionInput, request.data);
  const found = await loadLesson(input.courseId, input.lessonId);
  const rawTask = found?.lesson.tasks?.find((t) => t.id === input.taskId);
  const task = rawTask ? normalizeTask(rawTask) : null;
  if (!task) throw new HttpsError("not-found", "لم نجد هذه المهمة.");
  // الزائر يشاهد المحتوى ولا يسلّم مهام
  if ((await db.doc(`users/${uid}`).get()).get("role") === "visitor") throw new HttpsError("permission-denied", "حساب الزائر لا يسلّم مهام.");

  // تشغيل البرومبت ثم تقييمه طلبان للنموذج.
  await consumeQuota(uid, task.runPrompt ? 2 : 1);

  let attachment = null;
  if (input.filePath) {
    if (task.type === "prompt") throw new HttpsError("invalid-argument", "هذه المهمة تُكتب نصاً ولا تقبل ملفاً.");
    attachment = await readSubmissionFile(uid, input.filePath);
  }

  const apiKey = ANTHROPIC_API_KEY.value();
  let output = null;
  let grade;
  try {
    if (task.runPrompt) output = (await runTraineePrompt({ apiKey, prompt: input.answer, material: task.material })).text;
    grade = computeGrade(task.rubric, await gradeWithRubric({ apiKey, task, answer: input.answer, output, attachment }), task.passScore);
  } catch (err) {
    throw toHttpsError(err);
  }

  const submission = {
    courseId: input.courseId,
    lessonId: input.lessonId,
    taskId: task.id,
    taskTitle: task.title,
    lessonTitle: found.lesson.title,
    type: task.type,
    answer: input.answer,
    filePath: input.filePath ?? null,
    fileName: attachment?.name ?? null,
    output,
    passScore: task.passScore,
    ...grade,
  };
  const userRef = db.doc(`users/${uid}`);
  const key = `${input.courseId}__${input.lessonId}__${task.id}`;
  const subRef = userRef.collection("submissions").doc();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const prev = snap.get(`tasks.${key}`) ?? null;
    tx.set(subRef, { ...submission, createdAt: FieldValue.serverTimestamp() });
    tx.set(
      userRef,
      {
        tasks: {
          [key]: {
            best: Math.max(prev?.best ?? 0, grade.pct),
            passed: Boolean(prev?.passed) || grade.passed,
            attempts: (prev?.attempts ?? 0) + 1,
            lastAt: Date.now(),
          },
        },
      },
      { merge: true },
    );
    submission.firstPass = grade.passed && !prev?.passed;
  });
  return { id: subRef.id, ...submission };
});

/**
 * يقرأ ملف المتدرب من Storage بعد التحقق من أنه ملفه هو ومن نوعه وحجمه،
 * ويحوّله إلى صيغة يفهمها المصحّح (PDF وصور كما هي، وWord ونصوص إلى نص).
 */
async function readSubmissionFile(uid, path) {
  if (!path.startsWith(`submissions/${uid}/`)) throw new HttpsError("permission-denied", "لا يمكنك تصحيح ملف لا يخصك.");
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError("not-found", "لم نجد الملف المرفوع، أعد رفعه.");
  const [meta] = await file.getMetadata();
  const size = Number(meta.size || 0);
  const mediaType = String(meta.contentType || "");
  const kind = UPLOAD_TYPES[mediaType];
  if (!kind) throw new HttpsError("invalid-argument", "نوع الملف غير مدعوم. المقبول: PDF أو Word أو صورة أو نص.");
  if (size > MAX_UPLOAD_BYTES) throw new HttpsError("invalid-argument", "حجم الملف أكبر من 10 ميغابايت.");
  const [buf] = await file.download();
  const name = String(meta.metadata?.originalName || path.split("/").pop()).slice(0, 120);
  if (kind === "pdf" || kind === "image") return { kind, mediaType, name, data: buf.toString("base64") };
  let text;
  if (kind === "docx") {
    const mammoth = (await import("mammoth")).default;
    text = (await mammoth.extractRawText({ buffer: buf })).value;
  } else {
    text = buf.toString("utf8");
  }
  text = text.trim().slice(0, 40000);
  if (text.length < 20) throw new HttpsError("invalid-argument", "الملف شبه فارغ، تأكد من رفع العمل الصحيح.");
  return { kind: "text", mediaType, name, data: text };
}

/**
 * الاختبار البعدي للمهارة: التصحيح في الخادم من مفاتيح لا يقرؤها المتدرب،
 * ولا يُقبل إلا لمهارة متاحة (اجتاز المتدرب ما قبلها).
 * عند الرسوب لا نكشف الإجابات الصحيحة، بل الأسئلة الخاطئة فقط، ليعود إلى المحتوى.
 */
export const submitPostTest = onCall({ timeoutSeconds: 60 }, async (request) => {
  const uid = requireAuth(request);
  const input = parse(parsePostTestInput, request.data);
  const [skillSnap, keySnap, settingsSnap, skillsSnap] = await Promise.all([
    db.doc(`courses/${input.courseId}`).get(),
    db.doc(`courseKeys/${input.courseId}`).get(),
    db.doc("settings/platform").get(),
    db.collection("courses").select("order", "comingSoon").get(),
  ]);
  if (!skillSnap.exists) throw new HttpsError("not-found", "لم نجد هذه المهارة.");
  const skill = skillSnap.data();
  const questions = skill.postTest?.questions ?? [];
  if (!questions.length || !keySnap.exists) throw new HttpsError("failed-precondition", "لا يوجد اختبار بعدي لهذه المهارة بعد.");
  const settings = settingsSnap.exists ? settingsSnap.data() : {};
  const userRef = db.doc(`users/${uid}`);
  const userSnap = await userRef.get();
  if (userSnap.get("role") === "visitor") throw new HttpsError("permission-denied", "حساب الزائر لا يدخل الاختبارات البعدية.");
  const postTests = userSnap.get("postTests") ?? {};
  const skills = skillsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const admin = request.auth.token.admin === true;
  if (!admin && !isUnlocked(skills, input.courseId, postTests, { sequential: settings.sequential !== false })) {
    throw new HttpsError("failed-precondition", "اجتز الاختبار البعدي للمهارة السابقة أولاً.");
  }

  const graded = gradePostTest(questions, keySnap.get("postTest"), input.answers, resolvePassScore(skill, settings));
  const prev = postTests[input.courseId];
  await db.runTransaction(async (tx) => {
    tx.set(
      userRef,
      {
        postTests: {
          [input.courseId]: {
            best: Math.max(prev?.best ?? 0, graded.pct),
            passed: Boolean(prev?.passed) || graded.passed,
            attempts: (prev?.attempts ?? 0) + 1,
            lastAt: Date.now(),
          },
        },
      },
      { merge: true },
    );
    tx.set(userRef.collection("postTestAttempts").doc(), {
      courseId: input.courseId,
      score: graded.score,
      total: graded.total,
      pct: graded.pct,
      passed: graded.passed,
      answers: input.answers,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  const firstPass = graded.passed && !prev?.passed;
  // عند الرسوب: لا نكشف الإجابة الصحيحة ولا الشرح، فقط هل أصاب أم أخطأ.
  const results = graded.passed ? graded.results : graded.results.map(({ id, chosen, correct }) => ({ id, chosen, correct }));
  return { ...graded, results, firstPass };
});
