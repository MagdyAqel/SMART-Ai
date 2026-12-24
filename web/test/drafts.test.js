import test from "node:test";
import assert from "node:assert/strict";
import { DRAFT_V, TASK_FIELDS, fieldKeys, migrateDraft } from "../src/task-fields.js";

const F = TASK_FIELDS["skill-04/gemini"]; // الأداة، الأمر، النتيجة، النسخة المعدّلة
const LONG = "اكتب خطة درس عن دورة الماء في الطبيعة لطلاب الصف الخامس في أربعين دقيقة";

test("field keys are stable and unique in every task", () => {
  assert.deepEqual(fieldKeys(F), ["tool", "f0", "f1", "f2"]);
  for (const [k, f] of Object.entries(TASK_FIELDS)) assert.equal(new Set(fieldKeys(f)).size, f.length, k);
});

test("draft saved before the tool field was added keeps every text in its field", () => {
  const old = { how: "up", "up:f0": LONG, "up:f1": "نتيجة", "up:f2": "تعديل", at: 1 };
  const { draft, moved } = migrateDraft(F, old);
  assert.equal(moved, false);
  assert.deepEqual([draft["up:tool"], draft["up:f0"], draft["up:f1"], draft["up:f2"]], [undefined, LONG, "نتيجة", "تعديل"]);
});

test("draft written after the tool field was added moves to the stable keys", () => {
  const old = { how: "up", "up:f0": "Copilot", "up:f1": LONG, "up:f2": "نتيجة", "up:f3": "تعديل" };
  const copy = { ...old };
  const { draft, moved } = migrateDraft(F, old);
  assert.equal(moved, false);
  assert.deepEqual([draft["up:tool"], draft["up:f0"], draft["up:f1"], draft["up:f2"], draft["up:f3"]], ["Copilot", LONG, "نتيجة", "تعديل", undefined]);
  assert.deepEqual(old, copy);
});

test("draft already shifted by the old restore is put back", () => {
  const { draft, moved } = migrateDraft(F, { how: "up", "up:f0": LONG, "up:f1": "نتيجة", "up:f2": "تعديل", "up:f3": "" });
  assert.equal(moved, true);
  assert.deepEqual([draft["up:tool"], draft["up:f0"], draft["up:f1"], draft["up:f2"]], ["", LONG, "نتيجة", "تعديل"]);
});

test("new drafts and tasks without the tool field are untouched", () => {
  const now = { v: DRAFT_V, "up:tool": "x", "up:f0": "y" };
  assert.equal(migrateDraft(F, now).draft, now);
  const other = { "text:f0": "a", "text:f1": "b" };
  assert.equal(migrateDraft(TASK_FIELDS["skill-06/research-question"], other).draft, other);
  assert.equal(migrateDraft(null, null).draft, null);
});
