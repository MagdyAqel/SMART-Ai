import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { countedIn, electiveCount, electivePool, electiveStatus } from "../src/electives.js";
import { effectiveSettings } from "../src/groups.js";
import { requiredLessons } from "../src/engine.js";

const dir = new URL("../../content/", import.meta.url);
const courses = readdirSync(dir).filter((d) => d.startsWith("skill-")).map((d) => JSON.parse(readFileSync(new URL(`${d}/skill.json`, dir), "utf8")));
const pass = (...keys) => ({ tasks: Object.fromEntries(keys.map((k) => [`${k}__a1`, { passed: true, best: 90 }])) });
const OLD = ["skill-05__ms-learn", "skill-03__storybook", "skill-13__claude-skills", "skill-14__integrate-subjects", "skill-15__khanmigo"];

test("ten lessons in the pool, each with one task, five to choose", () => {
  const e = electiveStatus(courses, {}, {});
  assert.equal(e.pool.length, 10);
  assert.ok(e.pool.every((x) => x.l.tasks.length === 1 && x.l.tasks[0].id === "a1"));
  assert.equal(e.need, 5);
  assert.equal(e.left, 5);
  assert.equal(e.fill.length, 5);
  assert.equal(e.ok, false);
  const req = courses.reduce((n, c) => n + requiredLessons(c, {}).length, 0);
  assert.equal(req + e.need, 61); // العدد نفسه قبل هذا النظام
});

test("choices count, and are complete only when their tasks pass", () => {
  const electives = ["skill-16__voice-clone", "skill-16__avatar-video", "skill-16__image-motion", "skill-03__music-lyria", "skill-15__magicschool"];
  let e = electiveStatus(courses, { electives }, {});
  assert.deepEqual([e.left, e.doneCount, e.ok], [0, 0, false]);
  assert.equal(countedIn(e, "skill-16").length, 3);
  e = electiveStatus(courses, { electives, ...pass(...electives) }, {});
  assert.equal(e.ok, true);
});

test("finished lessons count without choosing, and never more than needed", () => {
  const e = electiveStatus(courses, pass(...OLD, "skill-03__music-lyria"), {});
  assert.equal(e.ok, true);
  assert.equal(e.counted.length, 5);
  // المنجز سابقاً كان مطلوباً: يُقدَّم على ما كان اختيارياً فلا تتغيّر الدرجة
  assert.deepEqual([...e.keys].sort(), [...OLD].sort());
  // منجز غير مختار يحلّ محل مختار غير منجز
  const m = electiveStatus(courses, { electives: OLD, ...pass("skill-16__voice-clone") }, {});
  assert.equal(m.counted.length, 5);
  assert.ok(m.keys.has("skill-16__voice-clone"));
});

test("trainer settings: count, group override, and a lesson made required leaves the pool", () => {
  assert.equal(electiveCount({ electiveCount: 0 }), 0);
  assert.equal(electiveStatus(courses, {}, { electiveCount: 0 }).ok, true);
  assert.equal(electiveStatus(courses, {}, { electiveCount: 99 }).need, 10);
  const platform = { electiveCount: 4, groups: { g: { name: "س", overrides: { electiveCount: 0 } } } };
  assert.equal(electiveCount(effectiveSettings(platform, { group: "g" })), 0);
  assert.equal(electiveCount(effectiveSettings(platform, {})), 4);
  assert.equal(electivePool(courses, { optionalLessons: { "skill-15__khanmigo": false } }).length, 9);
});

test("content without the elective flag changes nothing", () => {
  const plain = courses.map((c) => ({ ...c, lessons: c.lessons.map(({ elective, ...l }) => l) }));
  const e = electiveStatus(plain, {}, {});
  assert.deepEqual([e.need, e.ok, e.left], [0, true, 0]);
});
