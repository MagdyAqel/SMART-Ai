// خادم التصحيح: يصحّح العالق حتى مع التصحيح الفوري، ولا يقرأ كل تسليمات المتعلم.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

function load(subs, platform = {}) {
  const ctx = vm.createContext({ Logger: { log() {} }, Utilities: { sleep() {} }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => "p" }) } });
  vm.runInContext(readFileSync(new URL("../../content/tools/apps-script/Code.gs", import.meta.url), "utf8"), ctx);
  const urls = [];
  let reads = 0;
  ctx.fs_ = (cfg, method, url, body) => {
    urls.push(url.split("/documents")[1]);
    const w = body?.structuredQuery?.where?.fieldFilter;
    if (!w) throw new Error("قراءة بلا شرط: " + url);
    const uid = url.match(/users\/([^:/]+):runQuery/)?.[1];
    const hit = subs.filter((s) => (!uid || s.uid === uid) && s[w.field.fieldPath] === w.value.stringValue);
    reads += Math.max(1, hit.length);
    return hit.map((s) => ({ document: { name: `x/users/${s.uid}/submissions/${s.id}`, fields: ctx.toValue_(s).mapValue.fields } }));
  };
  ctx.getDoc_ = (cfg, p) => (p === "settings/platform" ? platform : {});
  const graded = [];
  ctx.grade_ = (cfg, uid, sid) => (graded.push(sid), { pct: 80 });
  return { ctx, graded, urls, reads: () => reads };
}
const at = (min) => new Date(Date.now() - min * 60000).toISOString();
const many = Array.from({ length: 80 }, (_, i) => ({ uid: "u", id: "g" + i, taskKey: "t" + i, status: "graded", createdAt: at(999) }));

test("التصحيح الفوري: العالق أكثر من عشر دقائق يُصحَّح، والجديد يُترك لخادمه", () => {
  const r = load([...many, { uid: "u", id: "old", taskKey: "a", status: "submitted", createdAt: at(30) }, { uid: "u", id: "new", taskKey: "b", status: "submitted", createdAt: at(2) }]);
  r.ctx.gradeDue();
  assert.deepEqual(r.graded, ["old"]);
  assert.equal(r.reads(), 2);
});
test("مهلة المراجعة تبقى محترمة", () => {
  const r = load([{ uid: "u", id: "wait", taskKey: "a", status: "submitted", createdAt: at(60) }, { uid: "u", id: "due", taskKey: "b", status: "submitted", createdAt: at(13 * 60) }], { gradeDelayHours: 12 });
  r.ctx.gradeDue();
  assert.deepEqual(r.graded, ["due"]);
  assert.equal(r.ctx.gradeMyDue_(r.ctx.props_(), "u").graded, 1);
});
test("سياسة المرات تُحسب من تسليمات المهمة وحدها بالنتيجة نفسها", () => {
  const s = [...many, { uid: "u", id: "a1", taskKey: "a", status: "graded", createdAt: at(90) }, { uid: "u", id: "a2", taskKey: "a", status: "submitted", createdAt: at(1) }];
  const r = load(s);
  r.ctx.setStatus_ = () => {};
  assert.equal(r.ctx.applyPolicy_(r.ctx.props_(), "u", s.at(-1), "a2", { maxSubmissions: 1 }).closed, true);
  assert.equal(r.ctx.applyPolicy_(r.ctx.props_(), "u", s.at(-1), "a2", { maxSubmissions: 2 }).sid, "a2");
  assert.equal(r.reads(), 4);
});
