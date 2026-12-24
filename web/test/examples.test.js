import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { EXAMPLES } from "../src/task-examples.js";
import { TASK_FIELDS } from "../src/task-fields.js";

const root = new URL("../../content/", import.meta.url);
const tasks = readdirSync(root).filter((d) => /^skill-\d+$/.test(d)).flatMap((d) => {
  const s = JSON.parse(readFileSync(new URL(`${d}/skill.json`, root)));
  return s.lessons.flatMap((l) => (l.tasks || []).map((t) => [`${d}/${l.id}`, t]));
});

test("every task has an example that matches its fields and type", () => {
  assert.equal(tasks.length, Object.keys(EXAMPLES).length);
  for (const [k, t] of tasks) {
    const ex = EXAMPLES[k];
    assert.ok(ex?.why, k);
    const own = ex.f.length && Array.isArray(ex.f[0]);
    if (TASK_FIELDS[k] && !own) assert.equal(ex.f.length, TASK_FIELDS[k].length, k);
    if (!TASK_FIELDS[k]) assert.ok(own || !ex.f.length, `${k}: needs labels`);
    if (t.evidence || ["image", "video", "file"].includes(t.type)) assert.ok(ex.up, `${k}: describe the file`);
  }
});
