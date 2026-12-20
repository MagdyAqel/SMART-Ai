import test from "node:test";
import assert from "node:assert/strict";
import { effectiveSettings, groupAccess, groupOf } from "../src/groups.js";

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
