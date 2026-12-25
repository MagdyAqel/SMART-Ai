/**
 * تنبيه المتدربين عبر البريد بالعربية (ديسمبر 2026، طلب صاحب المشروع).
 * ملف مستقل بجانب Code.gs في مشروع Apps Script نفسه، ويستعمل دواله (props_, fs_, getDoc_, listDocsWithId_, forUser_, toValue_).
 * التفعيل مرة واحدة: شغّل setupMail من المحرّر. بعدها يعمل مرة واحدة يومياً نحو الخامسة مساءً،
 * لأن كل جولة تقرأ سجلات المتدربين والشهادات من حصة قاعدة البيانات المجانية حتى لو لم ترسل شيئاً.
 *
 * ما يُرسل (ولكل نوع زر في «الإدارة ← الإعدادات ← تنبيهات البريد»، settings/platform.mail):
 *   graded: صُحّحت مهمة · deadline: بقي ٣ أيام ثم يوم على انتهاء التدريب · idle: انقطع ٧ أيام · cert: اعتُمدت شهادته
 * كل ما يخص المتدرب في الجولة يُجمع في رسالة واحدة، ولا يُرسل الشيء نفسه مرتين (mailLog/{uid}).
 * لا يكتب شيئاً في ملفات المتدربين ولا في الشهادات. ومن أوقف التنبيهات من ملفه الشخصي (mailOff) لا يصله شيء.
 */
const MAIL_SITE_ = "https://magdyaqel.github.io/SMART-Ai/";
const MAIL_DAY_ = 86400000;
const MAIL_KEEP_ = 5; // يُترك من رصيد اليوم لبريدك الشخصي

/** شغّلها مرة واحدة من المحرّر: تمنح الصلاحية، وتنشئ المؤقّت، وترسل إليك رسالة تجريبية. */
function setupMail() {
  props_();
  // يُستبدل أي مؤقّت سابق (النسخة الأولى كانت تعمل كل ساعة)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "mailTick") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("mailTick").timeBased().everyDays(1).atHour(17).inTimezone("Asia/Riyadh").create();
  const p = PropertiesService.getScriptProperties();
  // ما حدث قبل التفعيل لا تُرسل عنه رسائل
  if (!p.getProperty("MAIL_SINCE")) p.setProperty("MAIL_SINCE", String(Date.now()));
  const me = Session.getEffectiveUser().getEmail();
  const m = mailBody_("المدرّب", [{ title: "رسالة تجريبية", text: "تعمل تنبيهات البريد الآن. هكذا يبدو شكل الرسالة عند المتدرب.", link: "#/", button: "فتح المنصة" }]);
  MailApp.sendEmail({ to: me, subject: "تجربة تنبيهات منصة التدريب الذكي", body: m.text, htmlBody: m.html, name: "منصة التدريب الذكي" });
  Logger.log("فُعّلت التنبيهات، وأُرسلت رسالة تجريبية إلى بريدك. المتبقي من رصيد اليوم: " + MailApp.getRemainingDailyQuota());
}

/** يوقف التنبيهات نهائياً (يحذف المؤقّت). للإيقاف المؤقت استعمل زر الإعدادات في المنصة. */
function stopMail() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "mailTick") ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteProperty("MAIL_SINCE");
  Logger.log("أُوقفت التنبيهات.");
}

/** الجولة: يشغّلها المؤقّت مرة يومياً. */
function mailTick() {
  const hour = Number(Utilities.formatDate(new Date(), "Asia/Riyadh", "H"));
  if (hour < 8 || hour >= 21) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    mailRun_(props_(), Date.now());
  } finally {
    lock.releaseLock();
  }
}

function mailRun_(cfg, now) {
  const started = Date.now();
  const props = PropertiesService.getScriptProperties();
  const platform = getDoc_(cfg, "settings/platform") || {};
  const opt = platform.mail || {};
  if (opt.on === false) {
    // حين يُعاد التشغيل يبدأ من لحظته، فلا تصل رسائل عن فترة الإيقاف
    props.deleteProperty("MAIL_SINCE");
    return { sent: 0 };
  }
  let since = Number(props.getProperty("MAIL_SINCE"));
  if (!since) {
    since = now;
    props.setProperty("MAIL_SINCE", String(now));
  }
  let left = MailApp.getRemainingDailyQuota();
  let sent = 0, failed = 0;
  if (left > MAIL_KEEP_) {
    const byId = function (path) {
      const o = {};
      listDocsWithId_(cfg, path).forEach(function (x) { o[x.id] = x; });
      return o;
    };
    const logs = byId("mailLog"), certs = byId("certificates");
    let courses = null;
    const users = listDocsWithId_(cfg, "users");
    for (let i = 0; i < users.length; i++) {
      if (left <= MAIL_KEEP_ || Date.now() - started > 240000) break; // الباقون في الجولة التالية
      const u = users[i];
      const old = logs[u.id] || {};
      const plan = mailPlan_(u, platform, certs["SA-" + u.id.slice(0, 8).toUpperCase()], old, since, now, function () { return (courses = courses || byId("courses")); });
      if (!plan) continue;
      // يُسجَّل قبل الإرسال حتى لا تتكرر الرسالة، ويُعاد السجل إن فشل الإرسال لسبب مؤقت
      mailSave_(cfg, u.id, plan.log);
      try {
        const m = mailBody_(u.name || "", plan.items);
        MailApp.sendEmail({ to: String(u.email).trim(), subject: plan.items[0].title + " | منصة التدريب الذكي", body: m.text, htmlBody: m.html, name: "منصة التدريب الذكي" });
        sent++;
        left--;
      } catch (err) {
        failed++;
        if (/invalid|غير صالح/i.test(String(err))) continue; // عنوان خاطئ: لا يُعاد
        mailSave_(cfg, u.id, old);
        break;
      }
    }
  }
  fs_(cfg, "patch", base_(cfg) + "settings/mailStatus", { fields: { at: toValue_(now), sent: toValue_(sent), failed: toValue_(failed), left: toValue_(Math.max(0, left)) } });
  return { sent: sent, failed: failed, left: left };
}

function mailSave_(cfg, uid, log) {
  const f = {};
  ["graded", "deadline", "idle", "cert"].forEach(function (k) { if (log[k] !== undefined && log[k] !== null) f[k] = toValue_(log[k]); });
  fs_(cfg, "patch", base_(cfg) + "mailLog/" + uid, { fields: f });
}

const mailMs_ = (t) => (typeof t === "number" ? t : t ? Date.parse(t) || 0 : 0);
const mailNum_ = (n) => String(n).replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; });

/** ما يُرسل لهذا المتدرب الآن: { items, log } أو null. */
function mailPlan_(u, platform, cert, old, since, now, courses) {
  const opt = platform.mail || {};
  if (u.banned || u.deleted || u.role === "visitor" || u.mailOff === true) return null;
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(u.email || "").trim())) return null;
  const items = [];
  const log = { graded: old.graded, deadline: old.deadline, idle: old.idle, cert: old.cert };
  const show = platform.results || {};

  if (opt.cert !== false && cert && !old.cert && mailMs_(cert.issuedAt) > since) {
    items.push({ title: "اعتُمدت شهادتك 🎓", text: "نبارك لك إتمام البرنامج. شهادتك جاهزة، ويمكنك فتحها وتنزيلها من المنصة.", link: "#/certificate", button: "فتح شهادتي" });
    log.cert = now;
  }

  if (opt.graded !== false) {
    const from = Math.max(since, Number(old.graded) || 0);
    const tasks = u.tasks || {};
    const keys = Object.keys(tasks).filter(function (k) { return tasks[k] && Number(tasks[k].lastAt) > from; });
    if (keys.length) {
      const list = keys.slice(0, 10).map(function (k) {
        const t = tasks[k];
        return "• " + mailTask_(k, courses()) + (show.pass === false ? "" : t.passed ? ": اجتزتها ✓" : ": لم تجتزها بعد") + (show.total === false ? "" : " (" + (t.attempts > 1 ? "أفضل درجة " : "") + mailNum_(t.best || 0) + "٪)");
      });
      items.push({
        title: keys.length === 1 ? "صُحّحت مهمتك" : "صُحّحت مهامك",
        text: list.join("\n") + (keys.length > 10 ? "\nوغيرها. تجدها كلها في صفحة مهامك." : "") + "\nافتح صفحة مهامك لترى النتيجة وما يمكنك فعله بعدها.",
        link: "#/tasks", button: "فتح مهامي",
      });
      log.graded = Math.max.apply(null, keys.map(function (k) { return Number(tasks[k].lastAt); }));
    }
  }

  // من نال شهادته لا يُذكَّر بموعد ولا بانقطاع
  const g = u.group && platform.groups && platform.groups[u.group];
  const until = g ? mailMs_(g.until) : 0;
  const active = !g || (g.open !== false && now >= mailMs_(g.from) && (!until || now < until));
  if (!cert && active) {
    if (opt.deadline !== false && until && until - now <= 3 * MAIL_DAY_) {
      const last = until - now <= MAIL_DAY_;
      const key = until + ":" + (last ? 1 : 3);
      if (old.deadline !== key) {
        const when = Utilities.formatDate(new Date(until), "Asia/Riyadh", "yyyy/MM/dd");
        items.push({
          title: last ? "بقي أقل من يوم على انتهاء التدريب" : "اقترب موعد انتهاء التدريب",
          text: "ينتهي التدريب في مجموعتك يوم " + mailNum_(when) + (last ? "، أي خلال أقل من يوم." : "، أي خلال ثلاثة أيام أو أقل.") + "\nبعد الموعد تُغلق الدروس والمهام والاختبارات. تجد ما بقي عليك في بطاقة «المطلوب منك» في الصفحة الرئيسية.\nإن كنت أتممت كل المطلوب فلا يلزمك شيء.",
          link: "#/", button: "ما المطلوب مني؟",
        });
        log.deadline = key;
      }
    }
    const seen = mailMs_((u.stats || {}).lastSeen);
    const away = now - seen;
    // لا تذكير لمن انقطع أكثر من شهر، ولا مع رسالة الموعد
    if (opt.idle !== false && seen && away >= 7 * MAIL_DAY_ && away <= 30 * MAIL_DAY_ && Number(old.idle) !== seen && log.deadline === old.deadline) {
      items.push({
        title: "اشتقنا إليك في منصة التدريب",
        text: "مرّ أسبوع أو أكثر على آخر زيارة لك. تقدّمك محفوظ، ويمكنك أن تتابع من حيث توقفت. تجد خطوتك التالية في بطاقة «المطلوب منك».\nإن كنت أتممت كل المطلوب فلا يلزمك شيء.",
        link: "#/", button: "متابعة التدريب",
      });
      log.idle = seen;
    }
  }
  return items.length ? { items: items, log: log } : null;
}

/** اسم المهمة من مفتاحها «المهارة__الدرس__المهمة». */
function mailTask_(key, courses) {
  const k = key.split("__");
  const c = courses[k[0]] || {};
  const l = (c.lessons || []).filter(function (x) { return x.id === k[1]; })[0] || {};
  const t = (l.tasks || []).filter(function (x) { return x.id === k[2]; })[0] || {};
  const name = t.title || l.title || "مهمة";
  return "«" + name + "»" + (t.title && l.title ? " في درس «" + l.title + "»" : "");
}

const mailEsc_ = (s) => String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });

/** الرسالة: نص عادي ونسخة منسّقة من اليمين إلى اليسار. */
function mailBody_(name, items) {
  const hi = name ? "مرحباً " + name + "،" : "مرحباً،";
  const why = "تصلك هذه الرسالة لأنك متدرب في منصة التدريب الذكي. لإيقافها: ملفي الشخصي ← تنبيهات البريد.";
  const text = [hi].concat(items.map(function (x) { return x.title + "\n" + x.text + "\n" + x.button + ": " + MAIL_SITE_ + x.link; }), [why]).join("\n\n");
  const html = '<div dir="rtl" lang="ar" style="font-family:Tahoma,Arial,sans-serif;text-align:right;color:#1f2937;max-width:560px;margin:0 auto;line-height:1.9;font-size:16px">' +
    "<p>" + mailEsc_(hi) + "</p>" +
    items.map(function (x) {
      return '<div dir="rtl" style="border:1px solid #d9dee7;border-radius:12px;padding:16px 20px;margin:0 0 16px">' +
        '<h2 style="font-size:19px;margin:0 0 8px">' + mailEsc_(x.title) + "</h2>" +
        '<p style="margin:0 0 14px">' + mailEsc_(x.text).replace(/\n/g, "<br>") + "</p>" +
        '<a href="' + MAIL_SITE_ + x.link + '" style="display:inline-block;background:#0f5f59;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:8px">' + mailEsc_(x.button) + "</a></div>";
    }).join("") +
    '<p style="font-size:13px;color:#6b7280">' + mailEsc_(why) + "</p></div>";
  return { text: text, html: html };
}
