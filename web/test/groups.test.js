import test from "node:test";
import assert from "node:assert/strict";
import { effectiveSettings, groupAccess, groupOf, pageOpen } from "../src/groups.js";

const platform = {
  gradeDelayHours: 0, taskMode: "full",
  groups: { uni: { name: "الجامعة", open: true, overrides: { gradeDelayHours: 12, taskMode: "", maxSubmissions: 1 } }, shut: { name: "x", open: false } },
};

test("group overrides win over global settings, empty means global", () => {
  const s = effectiveSettings(platform, { group: "uni" });
  assert.equal(s.gradeDelayHours, 12);
  assert.equal(s.maxSubmissions, 1);
  assert.equal(s.taskMode, "full");
  assert.equal(s.groupName, "الجامعة");
  assert.equal(effectiveSettings(platform, { group: "missing" }), platform);
  assert.equal(groupOf(platform, {}), null);
});

test("group access window", () => {
  assert.equal(groupAccess(null).ok, true);
  assert.equal(groupAccess(platform.groups.shut).reason, "closed");
  assert.equal(groupAccess({ from: 2000 }, 1000).reason, "before");
  assert.equal(groupAccess({ until: 2000 }, 3000).reason, "after");
  assert.equal(groupAccess({ from: 1000, until: 3000 }, 2000).ok, true);
});

test("certificate and rating stay open after the training ends, lessons do not", () => {
  const after = groupAccess({ until: 2000 }, 3000);
  const before = groupAccess({ from: 2000 }, 1000);
  for (const p of ["/certificate", "/rate", "/profile", "/themes"]) assert.equal(pageOpen(after, p), true, p);
  for (const p of ["/", "/tasks", "/course/skill-04", "/task/skill-04/gemini/t1", "/quiz"]) assert.equal(pageOpen(after, p), false, p);
  assert.equal(pageOpen(groupAccess({ open: false }), "/certificate"), true);
  assert.equal(pageOpen(before, "/certificate"), false);
  assert.equal(pageOpen(groupAccess(null), "/tasks"), true);
});

test("optional lessons: skill file, group name, then trainer settings (group over global)", async () => {
  const { isOptional, requiredLessons } = await import("../src/engine.js");
  const c = { id: "s", lessons: [{ id: "a" }, { id: "b", optional: true }, { id: "n", optionalFor: ["ماجستير"] }] };
  const p = { groups: { m: { name: "طلبة الماجستير" }, u: { name: "البكالوريوس", overrides: { optionalLessons: { s__a: true } } } } };
  const need = (s) => requiredLessons(c, s).map((l) => l.id).join("");
  assert.equal(need(undefined), "an");
  assert.equal(need(effectiveSettings(p, {})), "an");
  assert.equal(need(effectiveSettings(p, { group: "m" })), "a");
  assert.equal(need(effectiveSettings(p, { group: "u" })), "n");
  const q = { ...p, optionalLessons: { s__b: false, s__n: false } };
  assert.equal(need(effectiveSettings(q, { group: "m" })), "abn");
  assert.equal(isOptional(effectiveSettings(q, { group: "u" }), "s", c.lessons[0]), true);
});

test("رابط تسجيل المجموعة يعمل بين بداية التسجيل ونهايته فقط", async () => {
  const { groupSignup } = await import("../src/groups.js");
  const now = Date.now();
  assert.equal(groupSignup({ regOpen: true, regUntil: now + 1000 }, now).ok, true);
  assert.equal(groupSignup({ regOpen: true, regUntil: now }, now).reason, "after");
  assert.equal(groupSignup({ regOpen: true, regFrom: now + 1 }, now).reason, "before");
  assert.equal(groupSignup({ regOpen: false }, now).reason, "closed");
});

test("سؤال التأكد من الإنسان: أربعة خيارات مختلفة بينها الجواب", async () => {
  const { newQuestion } = await import("../src/human.js");
  for (let i = 0; i < 300; i++) {
    const q = newQuestion();
    assert.equal(q.a + q.b, q.sum);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options.includes(q.sum) && q.options.every((n) => n >= 1 && n <= 10));
  }
});
