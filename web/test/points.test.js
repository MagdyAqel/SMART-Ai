import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";

const dir = new URL("../../content/", import.meta.url);
const courses = readdirSync(dir).filter((d) => d.startsWith("skill-")).map((d) => JSON.parse(readFileSync(new URL(`${d}/skill.json`, dir), "utf8")));

test("points and their explanation follow the trainer's settings", async () => {
  const vite = await createServer({ root: new URL("..", import.meta.url).pathname, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { programProgress } = await vite.ssrLoadModule("/src/store.js");
    const { pointsHtml } = await vite.ssrLoadModule("/src/points.js");
    const max = (s) => programProgress(courses, {}, s).max;
    assert.equal(max({}), 61 * 10 + 61 * 20 + 16 * 50);
    assert.equal(max({ electiveCount: 0 }), 56 * 10 + 56 * 20 + 16 * 50);
    assert.equal(max({ groupName: "ماجستير" }), 55 * 10 + 55 * 20 + 16 * 50);
    assert.ok(max({ taskMode: "essential" }) < max({ taskMode: "medium" }) && max({ taskMode: "medium" }) < max({}));
    assert.equal(max({ hiddenTasks: ["skill-01__five-pillars__a1"] }), max({}) - 20);
    // درس اختياري زائد على المطلوب: نقاط إضافية لا تغيّر النسبة ولا المستوى
    const five = ["skill-05__ms-learn", "skill-03__storybook", "skill-13__claude-skills", "skill-14__integrate-subjects", "skill-15__khanmigo"];
    const p = (ks) => ({ completed: Object.fromEntries(ks.map((k) => [k, { best: 90 }])), tasks: Object.fromEntries(ks.map((k) => [`${k}__a1`, { passed: true }])) });
    assert.equal(programProgress(courses, p(five), {}).points, 150);
    const more = programProgress(courses, p([...five, "skill-03__music-lyria"]), {});
    assert.deepEqual([more.points, more.base, more.bonus], [180, 150, 30]);
    assert.equal(more.pct, programProgress(courses, p(five), {}).pct);
    assert.ok(pointsHtml(courses, p([...five, "skill-03__music-lyria"]), {}).includes("نقاط إضافية"));
    // ما أنجزه المتعلم لا تنقص نقاطه حين يجعل المدرّب درسه اختيارياً
    const all = p(courses.filter((c) => !c.comingSoon).flatMap((c) => c.lessons.map((l) => `${c.id}__${l.id}`)));
    for (const s of [{ groupName: "ماجستير" }, { electiveCount: 0 }, { optionalLessons: { "skill-01__five-pillars": true } }]) assert.equal(programProgress(courses, all, s).points, programProgress(courses, all, {}).points);
    const html = pointsHtml(courses, {}, { passScore: 80, taskMode: "medium", gradeDelayHours: 12, requireVideos: "both", videoWeight: 10 });
    for (const w of ["مهمتان من كل مهارة", "بعد", "إكمالها شرط", "من درجة المهمة"]) assert.ok(html.includes(w), w);
    assert.ok(!pointsHtml(courses, {}, {}).includes("إكمالها شرط"));
  } finally {
    await vite.close();
  }
});
