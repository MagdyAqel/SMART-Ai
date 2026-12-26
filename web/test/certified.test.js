// الحاصلون على الشهادة قبل نظام الدروس الاختيارية: لا يتغيّر شيء من نقاطهم ودرجاتهم وشهاداتهم.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";

const dir = new URL("../../content/", import.meta.url);
const now = readdirSync(dir).filter((d) => d.startsWith("skill-")).map((d) => JSON.parse(readFileSync(new URL(`${d}/skill.json`, dir), "utf8")));
// المحتوى كما كان قبل النظام: elective 1 كان مطلوباً و2 كان اختيارياً
const before = now.map((c) => ({ ...c, lessons: c.lessons.map(({ elective, optional, ...l }) => (elective === 1 ? l : optional ? { ...l, optional } : l)) }));

test("certified learners keep exactly the same numbers under every setting", async () => {
  // ما تتوقعه وحدات الواجهة من المتصفح عند تحميلها
  const mq = { matches: false, addEventListener() {}, addListener() {} };
  globalThis.matchMedia ??= () => mq;
  globalThis.addEventListener ??= () => {};
  globalThis.window ??= globalThis;
  const vite = await createServer({ root: new URL("..", import.meta.url).pathname, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { programProgress } = await vite.ssrLoadModule("/src/store.js");
    const { certificateData } = await vite.ssrLoadModule("/src/views/certificate.js");
    const { certificatePlan } = await vite.ssrLoadModule("/src/cert-issue.js");
    const { summarize } = await vite.ssrLoadModule("/src/admin-data.js");
    const rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
    const settings = [{}, { taskMode: "medium" }, { taskMode: "essential" }, { groupName: "ماجستير" }, { electiveCount: 0 }, { optionalLessons: { "skill-15__khanmigo": true, "skill-15__magicschool": false } }];
    for (let i = 0; i < 60; i++) {
      const full = i < 6;
      const u = { uid: `user${i}abc`, name: "س", completed: {}, tasks: {}, postTests: {}, electives: ["skill-16__voice-clone"] };
      for (const c of now) {
        for (const l of c.lessons) {
          if (full || rnd() < 0.85) u.completed[`${c.id}__${l.id}`] = { best: 90 };
          for (const t of l.tasks || []) if (full || rnd() < 0.85) u.tasks[`${c.id}__${l.id}__${t.id}`] = { passed: full || rnd() < 0.9, best: 60 + Math.floor(rnd() * 40), lastAt: 5 };
        }
        u.postTests[c.id] = { passed: true, best: 70 + Math.floor(rnd() * 30), lastAt: 5 };
      }
      const s = settings[i % settings.length];
      const kept = { ...u, certifiedBefore: true };
      // المرجع: القاعدة السابقة بلا النقاط الإضافية التي أُضيفت لاحقاً لغير حاملي الشهادة
      const ref = programProgress(before, u, s);
      assert.deepEqual(programProgress(now, kept, s), { ...ref, points: ref.base, bonus: 0 });
      const pick = (c) => [c.pct, c.done, c.rows.map((r) => [r.pct, r.tasksTotal, r.missingTasks.length])];
      assert.deepEqual(pick(certificateData(now, kept, s)), pick(certificateData(before, u, s)));
      assert.deepEqual(summarize(kept, now, s), { ...summarize(u, before, s), points: ref.base });
      // السجل: لا يُقترح تغيير لشهادة معتمدة ولو اختلفت الدرجة المحسوبة
      const code = `SA-${u.uid.slice(0, 8).toUpperCase()}`;
      const plan = certificatePlan({ users: [kept], courses: now, platform: s, ratings: new Map(), issued: new Map([[code, { code, name: "س", pct: 1, label: "x", skills: [] }]]) });
      assert.deepEqual([plan.fresh.length, plan.changed.length], [0, 0]);
      const renamed = certificatePlan({ users: [{ ...kept, name: "ص" }], courses: now, platform: s, ratings: new Map(), issued: new Map([[code, { code, name: "س", pct: 1, label: "x", skills: [] }]]) });
      assert.deepEqual([renamed.changed[0].record.pct, renamed.changed[0].record.label], [1, "x"]);
    }
  } finally {
    await vite.close();
  }
});
