// نقل المسودات من الرابط القديم، وقائمة من ينتظر اعتماد الشهادة.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { importDrafts } from "../src/import-drafts.js";

const mem = (o = {}) => ({ o, getItem: (k) => o[k] ?? null, setItem: (k, v) => (o[k] = v) });
const link = (o, to = "#/tasks") => `#~drafts=${encodeURIComponent(JSON.stringify(o))}&to=${encodeURIComponent(to)}`;
const FROM = "https://smart-ai-training.web.app/";
const K = "smart-ai:draft:u1:skill-01/a/t";

test("المسودة تصل كما هي، والصفحة المطلوبة تبقى", () => {
  const s = mem();
  const v = JSON.stringify({ "f:0": "نص & # ٪ %", at: 5 });
  assert.deepEqual(importDrafts(link({ [K]: v }), FROM, s), { n: 1, to: "#/tasks" });
  assert.equal(s.o[K], v);
});
test("لا تستبدل مسودة أحدث، ولا تقبل مفاتيح أخرى أو موقعاً غريباً", () => {
  const s = mem({ [K]: JSON.stringify({ at: 9 }) });
  assert.equal(importDrafts(link({ [K]: JSON.stringify({ at: 5 }), "smart-ai:gemini-key": '"x"' }), FROM, s).n, 0);
  assert.equal(importDrafts(link({ [K]: JSON.stringify({ at: 99 }) }), "https://evil.example/", s).n, 0);
  assert.deepEqual(Object.keys(s.o), [K]);
});
test("رابط تالف أو وجهة خارجية: الصفحة الرئيسية، والروابط العادية لا تُمس", () => {
  assert.equal(importDrafts("#~drafts=%7Bx&to=%E0%A4", FROM, mem()).to, "#/");
  assert.equal(importDrafts(link({}, "https://evil.example"), FROM, mem()).to, "#/");
  assert.equal(importDrafts("#/verify/SA-1", FROM, mem()), null);
});
test("الشهادات الجديدة لا تُكتب تلقائياً إلا بإعداد صريح", () => {
  const src = readFileSync(new URL("../src/cert-issue.js", import.meta.url), "utf8");
  assert.match(src, /autoCerts\(p\.platform\) \? \[\.\.\.p\.changed, \.\.\.p\.fresh\] : p\.changed/);
  assert.match(src, /platform\?\.autoCerts === true/);
});
