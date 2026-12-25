// تنبيهات البريد (content/tools/apps-script/Mail.gs): من يصله ماذا، ومرة واحدة فقط.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const D = 86400000, NOW = Date.parse("2026-12-24T10:00:00Z"), SINCE = NOW - 40 * D;
function run({ users = [], platform = {}, certs = {}, quota = 100, fail = null }) {
  const store = { mailLog: {} }, box = [], props = { MAIL_SINCE: String(SINCE), GEMINI_KEY: "x", FIREBASE_API_KEY: "x", PROJECT_ID: "p" };
  const ctx = vm.createContext({
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => (props[k] = v), deleteProperty: (k) => delete props[k] }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10).replaceAll("-", "/") },
    MailApp: { getRemainingDailyQuota: () => quota - box.length, sendEmail: (m) => { if (fail) throw new Error(fail); box.push(m); } },
  });
  for (const f of ["Code.gs", "Mail.gs"]) vm.runInContext(readFileSync(new URL(`../../content/tools/apps-script/${f}`, import.meta.url), "utf8"), ctx);
  ctx.getDoc_ = () => platform;
  const wrote = [];
  ctx.fs_ = (cfg, method, url, body) => {
    const path = url.split("/documents/")[1];
    wrote.push(path);
    if (path.startsWith("mailLog/")) store.mailLog[path.slice(8)] = ctx.fromFields_(body.fields);
  };
  const courses = [{ id: "skill-01", lessons: [{ id: "a", title: "الدرس", tasks: [{ id: "t", title: "المهمة" }] }] }];
  ctx.listDocsWithId_ = (cfg, p) => (p === "users" ? users : p === "courses" ? courses : p === "certificates" ? Object.entries(certs).map(([id, c]) => ({ ...c, id })) : Object.entries(store.mailLog).map(([id, c]) => ({ ...c, id })));
  return { tick: (now = NOW) => ctx.mailRun_(ctx.props_(), now), box, store, props, wrote };
}
const user = (o = {}) => ({ id: "abcdefgh1", name: "سارة", email: "a@demo.test", tasks: {}, stats: { lastSeen: new Date(NOW - D).toISOString() }, ...o });
const graded = (o = {}) => ({ skill: 1, tasks: { "skill-01__a__t": { best: 85, passed: true, attempts: 1, lastAt: NOW - 1000, ...o } } });

test("تصحيح مهمة: رسالة واحدة لا تتكرر، ولا كتابة في ملف المتدرب", () => {
  const r = run({ users: [user(graded())] });
  r.tick();
  r.tick(NOW + 3600000);
  assert.equal(r.box.length, 1);
  assert.match(r.box[0].body, /«المهمة» في درس «الدرس»: اجتزتها ✓ \(٨٥٪\)/);
  assert.match(r.box[0].htmlBody, /dir="rtl"/);
  assert.ok(r.wrote.every((p) => /^(mailLog\/|settings\/mailStatus$)/.test(p)));
});
test("ما أخفاه المدرّب من النتيجة لا يظهر في البريد", () => {
  const r = run({ users: [user(graded())], platform: { results: { total: false, pass: false } } });
  r.tick();
  assert.doesNotMatch(r.box[0].body, /٨٥|اجتزتها/);
});
test("ما قبل التفعيل لا يُرسل، ولا للزائر والموقوف ومن أوقف التنبيه ومن لا بريد له", () => {
  const none = [user(graded({ lastAt: SINCE - 1 })), ...[{ role: "visitor" }, { banned: true }, { mailOff: true }, { email: "" }].map((o) => user({ ...graded(), ...o }))];
  const r = run({ users: none });
  r.tick();
  assert.equal(r.box.length, 0);
});
test("موعد التدريب: مرة قبل ٣ أيام ومرة قبل يوم، ولا لصاحب الشهادة", () => {
  const platform = { groups: { g: { until: NOW + 2.5 * D } } };
  const r = run({ users: [user({ group: "g" })], platform });
  r.tick(); r.tick(NOW + D); r.tick(NOW + 1.8 * D); r.tick(NOW + 2 * D); r.tick(NOW + 3 * D);
  assert.deepEqual(r.box.map((m) => m.subject.split(" | ")[0]), ["اقترب موعد انتهاء التدريب", "بقي أقل من يوم على انتهاء التدريب"]);
  const c = run({ users: [user({ group: "g" })], platform, certs: { "SA-ABCDEFGH": { issuedAt: new Date(SINCE - D).toISOString() } } });
  c.tick();
  assert.equal(c.box.length, 0);
});
test("الانقطاع: مرة لكل انقطاع، ولا بعد شهر، ولا والمجموعة مغلقة", () => {
  const away = (d, o) => user({ stats: { lastSeen: new Date(NOW - d * D).toISOString() }, ...o });
  const r = run({ users: [away(8)] });
  r.tick(); r.tick(NOW + D);
  assert.equal(r.box.length, 1);
  const q = run({ users: [away(5), away(45), away(8, { group: "g" })], platform: { groups: { g: { open: false } } } });
  q.tick();
  assert.equal(q.box.length, 0);
});
test("الشهادة الجديدة مرة واحدة، والتنبيهات تُجمع في رسالة", () => {
  const r = run({ users: [user(graded())], certs: { "SA-ABCDEFGH": { issuedAt: new Date(NOW - 1000).toISOString() } } });
  r.tick(); r.tick(NOW + 1);
  assert.equal(r.box.length, 1);
  assert.match(r.box[0].body, /اعتُمدت شهادتك[\s\S]*صُحّحت مهمتك/);
});
test("الإيقاف من لوحة التحكم، ونوع واحد، ونفاد الرصيد، وفشل الإرسال", () => {
  const off = run({ users: [user(graded())], platform: { mail: { on: false } } });
  off.tick();
  assert.deepEqual([off.box.length, off.props.MAIL_SINCE], [0, undefined]);
  const kind = run({ users: [user(graded())], platform: { mail: { graded: false } } });
  kind.tick();
  assert.equal(kind.box.length, 0);
  const few = run({ users: ["1", "2", "3"].map((i) => user({ ...graded(), id: `user${i}xxxx` })), quota: 7 });
  few.tick();
  assert.equal(few.box.length, 2);
  assert.equal(Object.keys(few.store.mailLog).length, 2);
  const bad = run({ users: [user(graded())], fail: "Service unavailable" });
  bad.tick();
  assert.deepEqual(Object.keys(bad.store.mailLog.abcdefgh1), []); // تُعاد المحاولة لاحقاً
});
test("التفعيل: مؤقّت يومي واحد يحل محل القديم كل ساعة، ولا يمس مؤقّت التصحيح", () => {
  const r = { triggers: ["mailTick", "gradeDue"], made: [] }, props = { GEMINI_KEY: "x", FIREBASE_API_KEY: "x", PROJECT_ID: "p" };
  const chain = (name, calls = []) => new Proxy({}, { get: (_, k) => (...a) => (k === "create" ? (r.triggers.push(name), r.made.push(calls.join(" "))) : chain(name, [...calls, `${k}:${a}`])) });
  const ctx = vm.createContext({
    Logger: { log() {} },
    Session: { getEffectiveUser: () => ({ getEmail: () => "t@demo.test" }) },
    MailApp: { sendEmail() {}, getRemainingDailyQuota: () => 99 },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => (props[k] = v) }) },
    ScriptApp: { getProjectTriggers: () => r.triggers.map((n) => ({ getHandlerFunction: () => n })), deleteTrigger: (t) => r.triggers.splice(r.triggers.indexOf(t.getHandlerFunction()), 1), newTrigger: (n) => chain(n) },
  });
  for (const f of ["Code.gs", "Mail.gs"]) vm.runInContext(readFileSync(new URL(`../../content/tools/apps-script/${f}`, import.meta.url), "utf8"), ctx);
  ctx.setupMail();
  ctx.setupMail();
  assert.deepEqual(r.triggers.sort(), ["gradeDue", "mailTick"]);
  assert.match(r.made[0], /everyDays:1 atHour:17/);
});
