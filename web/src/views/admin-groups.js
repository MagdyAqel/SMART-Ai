// مجموعات المتدربين: لكل مجموعة إعداداتها (التصحيح، والمهام، ونوع الحساب، والإتاحة)، ومجموعة افتراضية
// ينضم إليها المسجّلون الجدد تلقائياً، وإسناد المتدربين إلى مجموعة بتاريخ تسجيلهم. انظر groups.js.
import { icon } from "../icons.js";
import { deleteField, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { groupAccess, groupSignup, groupsOf, newGroupId, publicGroupSignup } from "../groups.js";
import { loadCourses, loadPlatformSettings, state } from "../store.js";
import { loadAllUsers, summarize } from "../admin-data.js";
import { STRICTNESS } from "../gemini-grade.js";
import { ar, errorMessage, esc, foldCards, spinner, toast } from "../ui.js";
import { dateInput, dayStart } from "../signup-window.js";
import { DEFAULT_FIELDS, JOIN_FIELDS, TERMS_MAX, deleteJoinLink, joinUrl, linkData, loadJoinLinks, newJoinCode, saveJoinLink } from "../join.js";
import { PLEDGE_TITLE, pledgeHtml } from "../pledge.js";

const fmtDay = (ms) => new Date(ms).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const toInput = (ms) => (ms ? dateInput(0, new Date(ms)) : "");

/** اختيارات كل إعداد: [القيمة، التسمية]. القيمة "" تعني «كالإعداد العام». */
const OPTS = {
  gradeDelayHours: ["⏱️ موعد التصحيح", [["0", "فوري"], ["12", "بعد ١٢ ساعة"], ["24", "بعد ٢٤ ساعة"], ["48", "بعد ٤٨ ساعة"]]],
  maxSubmissions: ["🔁 مرات تسليم المهمة", [["0", "غير محدود"], ["1", "مرة واحدة"], ["2", "مرتان"], ["3", "ثلاث مرات"]]],
  taskMode: ["📝 المهام المطلوبة", [["full", "تفصيلية: مهمة لكل درس"], ["medium", "متوسطة: مهمتان من كل مهارة"], ["essential", "الحد الأدنى: مهمة لكل مهارة"]]],
  requireTasks: ["📌 شرط المهام لفتح المهارة التالية", [["off", "لا شرط"], ["graded", "تسليم كل المهام"], ["passed", "اجتياز كل المهام"]]],
  strictness: ["⚖️ شدة التصحيح", Object.entries(STRICTNESS).map(([k, v]) => [k, v.label])],
  requireVideos: ["🎬 مشاهدة الفيديوهات كاملة", [["off", "ليست شرطاً"], ["task", "قبل تسليم مهمة الدرس"], ["skill", "لفتح المهارة التالية"], ["both", "الاثنان معاً"]]],
  sequential: ["🔒 الانتقال المتسلسل بين المهارات", [["true", "متسلسل"], ["false", "المهارات كلها مفتوحة"]]],
  passScore: ["🎯 نسبة النجاح في الاختبار البعدي", [["60", "٦٠٪"], ["70", "٧٠٪"], ["80", "٨٠٪"], ["90", "٩٠٪"]]],
  ratingRequired: ["⭐ تقييم المنصة إلزامي", [["true", "إلزامي: تُقفل المنصة بعد نصف المهارات حتى التقييم"], ["false", "اختياري"]]],
  ratingForCert: ["🎓 الشهادة بعد التقييم", [["true", "لا شهادة قبل التقييم"], ["false", "الشهادة دون شرط التقييم"]]],
};
const BOOL = new Set(["sequential", "ratingRequired", "ratingForCert"]);
const NUM = new Set(["gradeDelayHours", "maxSubmissions", "passScore"]);

function overrideLabel(k, v) {
  const [title, opts] = OPTS[k];
  const hit = opts.find(([x]) => x === String(v));
  return `${title.split(" ").slice(1).join(" ")}: ${hit ? hit[1] : esc(String(v))}`;
}

function accessText(g) {
  const a = groupAccess(g);
  const t = a.ok
    ? g.until ? `🟢 التدريب مفتوح حتى ${fmtDay(g.until - 1)}` : "🟢 التدريب مفتوح"
    : a.reason === "closed" ? "🔴 التدريب مغلق" : a.reason === "before" ? `⏳ التدريب يبدأ ${fmtDay(a.at)}` : `🔴 انتهى التدريب ${fmtDay(a.at - 1)}`;
  const r = groupSignup(g);
  const reg = r.ok
    ? g.regUntil ? `📝 التسجيل مفتوح حتى ${fmtDay(g.regUntil - 1)}` : "📝 التسجيل مفتوح"
    : r.reason === "closed" ? "📝 التسجيل مغلق" : r.reason === "before" ? `📝 التسجيل يبدأ ${fmtDay(r.at)}` : `📝 انتهى التسجيل ${fmtDay(r.at - 1)}`;
  return `${t} · ${reg}`;
}

export async function render(el) {
  el.innerHTML = spinner();
  const [platform, users, courses, links] = await Promise.all([loadPlatformSettings(true), loadAllUsers(), loadCourses(), loadJoinLinks().catch(() => ({}))]);
  const rows = users.map((u) => ({ ...summarize(u, courses, platform), group: u.group || "", joinInfo: u.joinInfo || null, pledge: u.pledge || null }));
  let groups = { ...groupsOf(platform) };
  let defaultGroup = platform.defaultGroup || "";
  let editing = null; // معرّف المجموعة المعروضة في النموذج (null: مجموعة جديدة)
  let formOpen = false; // النموذج لا يظهر إلا بعد الضغط على «مجموعة جديدة» أو «تعديل»

  const openWins = new Set();

  const members = (id) => rows.filter((r) => r.group === id);
  // صفحة الدخول (قبل تسجيل الدخول) لا تقرأ settings/platform: ننشر لها حال تسجيل المجموعة الافتراضية
  const syncPublic = () =>
    setDoc(doc(db, "settings", "public"), { groupSignup: publicGroupSignup({ groups, defaultGroup }) }, { merge: true }).catch(() => {});

  async function saveGroup(id, g) {
    await updateDoc(doc(db, "settings", "platform"), { [`groups.${id}`]: g }).catch(async (err) => {
      if (err?.code !== "not-found") throw err;
      await setDoc(doc(db, "settings", "platform"), { groups: { [id]: g } }, { merge: true });
    });
    groups[id] = g;
    if (state.platform) state.platform.groups = { ...groups };
  }

  /** ينشئ رابط تسجيل المجموعة أو يحدّث نسخته المنشورة (الاسم والمدة والبيانات والشروط). fresh: رمز جديد ويبطل القديم. */
  async function syncLink(id, patch = {}, fresh = false) {
    const old = links[id];
    const code = !old || fresh ? newJoinCode() : old.code;
    const data = linkData(id, groups[id], { fields: old?.fields || DEFAULT_FIELDS, terms: old?.terms || "", ...patch });
    await saveJoinLink(code, data);
    links[id] = { code, ...data };
    if (old && fresh) await deleteJoinLink(old.code);
  }

  const shareText = (id) => {
    const g = groups[id];
    return `التسجيل في «${g.name}» على منصة التدريب الذكي${g.regUntil ? `، حتى نهاية ${fmtDay(g.regUntil - 1)}` : ""}.\nافتح الرابط، واملأ بياناتك، واقرأ التعهّد ووافق عليه:\n${joinUrl(links[id].code)}`;
  };
  const linkRow = (id) => {
    const l = links[id];
    if (!l) return `<div class="join-link"><button type="button" class="btn small mk-link" data-id="${esc(id)}">🔗 إنشاء رابط التسجيل</button></div>`;
    const url = joinUrl(l.code);
    return `<div class="join-link">
      <input readonly dir="ltr" value="${esc(url)}" aria-label="رابط التسجيل في ${esc(groups[id].name)}" />
      <button type="button" class="btn small cp-link" data-id="${esc(id)}">📋 نسخ الرابط</button>
      <button type="button" class="btn ghost small cp-msg" data-id="${esc(id)}">💬 نسخ رسالة الدعوة</button>
      <a class="btn ghost small" href="#/join/${esc(l.code)}">👁️ معاينة</a>
      <button type="button" class="btn ghost small rn-link" data-id="${esc(id)}">🔄 رابط جديد</button>
    </div>`;
  };

  /** ملف Excel بأعضاء المجموعة وبيانات تسجيلهم وتاريخ موافقتهم على التعهّد. */
  async function exportMembers(id) {
    const { default: writeXlsxFile } = await import("write-excel-file");
    const when = (t) => (t?.toDate ? t.toDate() : t ? new Date(t) : null)?.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) || "";
    const cols = ["الاسم", "البريد", ...Object.values(JOIN_FIELDS).map((f) => f.label), "تاريخ التسجيل", "وافق على التعهّد"];
    const data = [
      cols.map((value) => ({ value, fontWeight: "bold" })),
      ...members(id).map((r) => [r.name, r.email, ...Object.keys(JOIN_FIELDS).map((k) => r.joinInfo?.[k]), when(r.createdAt), r.pledge ? when(r.pledge.at) : "لم يوقّع"].map((v) => ({ type: String, value: String(v || "") }))),
    ];
    await writeXlsxFile(data, { fileName: `أعضاء-${groups[id].name}-${dateInput()}.xlsx`, rightToLeft: true, columns: cols.map((_, i) => ({ width: i < 2 ? 30 : 22 })) });
  }

  /** يكتب مجموعة متدرب (ونوع حسابه إن حدّدته المجموعة). id فارغ: يُخرجه من مجموعته. */
  async function assign(list, id) {
    const g = id && groups[id];
    let ok = 0;
    for (const r of list) {
      const patch = { group: id ? id : deleteField() };
      if (g?.role === "visitor") patch.role = "visitor";
      else if (g?.role === "trainee") patch.role = deleteField();
      try {
        await updateDoc(doc(db, "users", r.uid), patch);
        r.group = id || "";
        if (g?.role) r.role = g.role;
        ok++;
      } catch (err) {
        toast(`${r.name || r.email}: ${errorMessage(err)}`);
      }
    }
    return ok;
  }

  function paint() {
    const ids = Object.keys(groups).sort((a, b) => (groups[a].name || "").localeCompare(groups[b].name || "", "ar"));
    const g = editing ? groups[editing] : null;
    const ov = g?.overrides || {};
    const noGroup = rows.filter((r) => !r.group && r.uid !== state.user.uid).length;
    el.innerHTML = `
      <header class="admin-head">
        <a class="btn ghost small" href="#/admin">→ لوحة التحكم</a>
        <h1 class="page-title">${icon("users")} مجموعات المتدربين</h1>
        <p class="muted">لكل مجموعة إعداداتها الخاصة، وما لا تحدّده يبقى كالإعداد العام في لوحة التحكم. والمشرف يرى الإعداد العام دائماً.</p>
      </header>

      <section class="card" id="g-default">
        <h2>${icon("user-plus")} المنضمون الجدد <span class="gchip">${defaultGroup ? esc(groups[defaultGroup]?.name || "") : "بلا مجموعة"}</span></h2>
        <label>من يسجّل حساباً جديداً ينضم تلقائياً إلى:
          <select id="default-group">
            <option value="">لا مجموعة (الإعداد العام)</option>
            ${ids.map((id) => `<option value="${esc(id)}" ${id === defaultGroup ? "selected" : ""}>${esc(groups[id].name)}</option>`).join("")}
          </select>
        </label>
        <p class="muted small">بلا مجموعة الآن: ${ar(noGroup)} مستخدماً.</p>
      </section>

      <section class="card">
        <h2>المجموعات</h2>
        ${
          ids.length
            ? `<ul class="group-list">${ids
                .map((id) => {
                  const x = groups[id];
                  const o = Object.entries(x.overrides || {}).filter(([k, v]) => OPTS[k] && v !== "" && v != null);
                  return `<li class="group-item ${id === editing ? "active" : ""}">
                    <div class="g-info">
                      <b>${esc(x.name)}</b> ${id === defaultGroup ? '<span class="gchip">🆕 للجدد</span>' : ""}
                      <span class="gchip">${ar(members(id).length)} عضواً</span>
                      <span class="gchip">${x.role === "visitor" ? "👀 زوار" : x.role === "trainee" ? "🎓 متدربون" : "⚠️ نوعها غير محدد"}</span>
                      <div class="muted small">${accessText(x)}${o.length ? ` · ${o.map(([k, v]) => overrideLabel(k, v)).join(" · ")}` : " · كالإعداد العام"}</div>
                    </div>
                    <div class="row-actions">
                      <button class="btn ghost small edit-g" data-id="${esc(id)}">✏️ تعديل</button>
                      <button class="btn ghost small del-g" data-id="${esc(id)}">🗑️</button>
                    </div>
                    <details class="g-link" data-link="${esc(id)}"><summary>🔗 رابط التسجيل</summary>${linkRow(id)}</details>
                  </li>`;
                })
                .join("")}</ul>`
            : `<p class="muted">لا مجموعات بعد. أنشئ أول مجموعة من النموذج أدناه.</p>`
        }
        <button class="btn small" id="new-g">➕ مجموعة جديدة</button>
      </section>

      ${formOpen ? `<form class="card" id="g-form" novalidate>
        <h2>${g ? `تعديل «${esc(g.name)}»` : "مجموعة جديدة"}</h2>
        <label>اسم المجموعة <input name="name" required maxlength="60" value="${esc(g?.name || "")}" placeholder="مثل: طلبة البكالوريوس" /></label>
        <div class="g-type" role="radiogroup" aria-label="نوع المجموعة"><b>نوع المجموعة</b>
          <label class="check"><input type="radio" name="role" value="trainee" ${g?.role === "trainee" ? "checked" : ""} /> 🎓 متدربون: يسلّمون المهام ويدخلون الاختبارات وينالون الشهادة</label>
          <label class="check"><input type="radio" name="role" value="visitor" ${g?.role === "visitor" ? "checked" : ""} /> 👀 زائرون: يشاهدون المحتوى فقط</label>
        </div>
        <details class="g-win" data-win="التسجيل21">
          <summary>📝 التسجيل في المجموعة</summary>
          <p class="muted small">هل ينضم إليها مسجّلون جدد؟ يسري على رابط تسجيلها، وعلى صفحة الدخول إن كانت مجموعة المنضمين الجدد. إن انتهى التسجيل لا يُنشئ أحد حساباً جديداً فيها، ويبقى أعضاؤها يتدرّبون.</p>
          <label class="check"><input type="checkbox" name="regOpen" ${g?.regOpen === false ? "" : "checked"} /> التسجيل مفتوح</label>
          <div class="grid2">
            <label>التسجيل من <input type="date" name="regFrom" value="${toInput(g?.regFrom)}" /></label>
            <label>حتى (آخر يوم للتسجيل) <input type="date" name="regUntil" value="${g?.regUntil ? toInput(g.regUntil - 1) : ""}" /></label>
          </div>
        </details>
        <details class="g-win" data-win="رابط30">
          <summary>🔗 رابط التسجيل الخاص بالمجموعة</summary>
          <p class="muted small">${g && links[editing] ? "الرابط في بطاقة المجموعة أعلاه." : "يُولَّد عند حفظ المجموعة."} من يفتحه يملأ بياناته ويوافق على التعهّد فينضم إلى هذه المجموعة وحدها. يعمل بين بداية التسجيل ونهايته أعلاه، ولو كان التسجيل العام في المنصة مغلقاً.</p>
          <p class="small"><b>بيانات تُطلب مع الاسم والبريد:</b></p>
          <div class="join-fields">${Object.entries(JOIN_FIELDS)
            .map(([k, f]) => `<label class="check"><input type="checkbox" name="jf-${k}" ${(links[editing]?.fields || DEFAULT_FIELDS).includes(k) ? "checked" : ""} /> ${f.label}</label>`)
            .join("")}</div>
          <label>شروط خاصة بهذه المجموعة (اختياري، تظهر فوق التعهّد)
            <textarea name="jterms" rows="3" maxlength="${TERMS_MAX}" placeholder="مثل: التسجيل لطلبة مساق تكنولوجيا التعليم، الشعبة ١٠١.">${esc(links[editing]?.terms || "")}</textarea></label>
          <details><summary>${PLEDGE_TITLE}: اقرأ النص الذي يوافق عليه الطالب</summary>${pledgeHtml()}</details>
        </details>
        <details class="g-win" data-win="التدريب21">
          <summary>🎓 التدريب في المجموعة</summary>
          <p class="muted small">هل يدخل أعضاؤها المنصة ويتدرّبون؟ يرى كل متدرب عدّاداً تنازلياً لانتهاء التدريب.</p>
          <label class="check"><input type="checkbox" name="open" ${g?.open === false ? "" : "checked"} /> التدريب مفتوح (إن أغلقته لا يدخل أعضاؤها المنصة)</label>
          <p class="muted small">بعد انتهاء التدريب أو إغلاقه تُقفل الدروس والمهام والاختبارات، وتبقى «شهادتي» و«تقييم المنصة» متاحتين لأعضائها.</p>
          <div class="grid2">
            <label>التدريب من <input type="date" name="from" value="${toInput(g?.from)}" /></label>
            <label>حتى (آخر يوم للتدريب) <input type="date" name="until" value="${g?.until ? toInput(g.until - 1) : ""}" /></label>
          </div>
          <p class="muted small">اترك التاريخين فارغين لمدة بلا حدود.</p>
        </details>
        <details class="g-win" data-win="opts">
          <summary>⚙️ إعدادات المهام والاختبارات</summary>
        <div class="grid2">${Object.entries(OPTS)
          .map(
            ([k, [title, opts]]) => `<label>${title}
              <select name="ov-${k}">
                <option value="">كالإعداد العام</option>
                ${opts.map(([v, l]) => `<option value="${v}" ${ov[k] !== undefined && ov[k] !== "" && String(ov[k]) === v ? "selected" : ""}>${l}</option>`).join("")}
              </select></label>`,
          )
          .join("")}</div></details>
        <p class="form-error" role="alert"></p>
        <div class="row-actions">
          <button class="btn primary" type="submit">💾 حفظ المجموعة</button>
          <button class="btn ghost" type="button" id="cancel-g">إغلاق</button>
        </div>
      </form>` : ""}

      ${
        g
          ? `<section class="card" id="assign">
        <h2>إسناد متدربين إلى «${esc(g.name)}» بتاريخ التسجيل</h2>
        <div class="grid2">
          <label>سجّلوا من <input type="date" id="a-from" /></label>
          <label>إلى (شاملاً) <input type="date" id="a-to" value="${dateInput()}" /></label>
        </div>
        <label class="check"><input type="checkbox" id="a-free" checked /> من ليس في مجموعة فقط</label>
        <p class="muted small" id="a-count"></p>
        <button class="btn" id="a-go">إسناد</button>
      </section>
      <section class="card" id="g-members">
        <h2>أعضاء «${esc(g.name)}» (${ar(members(editing).length)})</h2>
        ${members(editing).length ? `<p class="muted small">وافق على التعهّد: ${ar(members(editing).filter((r) => r.pledge).length)}. ومن لم يوافق من الأعضاء يمكنه فتح رابط المجموعة ما دام التسجيل مفتوحاً فيوافق ويكمل بياناته. <button type="button" class="btn small" id="x-members">⬇️ تصدير Excel</button></p>` : ""}
        ${
          members(editing).length
            ? `<ul class="member-list">${members(editing)
                .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
                .map(
                  (r) => `<li><span>${esc(r.name || r.email)} <small class="muted">${r.createdAt ? `سجّل ${r.createdAt.toLocaleDateString("ar-EG")}` : ""}${r.role === "visitor" ? " · 👀 زائر" : ""}${r.pledge ? " · ✅ وافق على التعهّد" : ""}${Object.entries(r.joinInfo || {}).filter(([k, v]) => JOIN_FIELDS[k] && v).map(([k, v]) => ` · ${JOIN_FIELDS[k].label}: ${esc(v)}`).join("")}</small></span>
                  <button class="btn ghost small rm-m" data-uid="${esc(r.uid)}">إخراج</button></li>`,
                )
                .join("")}</ul>`
            : `<p class="muted">لا أعضاء بعد.</p>`
        }
      </section>`
          : ""
      }`;
    foldCards(el, "#g-default, #assign, #g-members");
    // ما فتحه المدرّب من أقسام النموذج والروابط يبقى مفتوحاً بعد الحفظ
    el.querySelectorAll("details[data-win], details[data-link]").forEach((d) => {
      const k = d.dataset.win ? `${editing}:${d.dataset.win}` : `link:${d.dataset.link}`;
      d.open = openWins.has(k);
      d.addEventListener("toggle", () => (d.open ? openWins.add(k) : openWins.delete(k)));
    });
    bind();
  }

  function candidates() {
    const from = dayStart(el.querySelector("#a-from").value);
    const to = dayStart(el.querySelector("#a-to").value, 1);
    const free = el.querySelector("#a-free").checked;
    return rows.filter(
      (r) => r.uid !== state.user.uid && r.group !== editing && (!free || !r.group) && r.createdAt && (!from || r.createdAt >= from) && (!to || r.createdAt < to),
    );
  }

  function bind() {
    el.querySelector("#default-group").addEventListener("change", async (e) => {
      const v = e.target.value;
      try {
        await setDoc(doc(db, "settings", "platform"), { defaultGroup: v }, { merge: true });
        defaultGroup = v;
        if (state.platform) state.platform.defaultGroup = v;
        await syncPublic();
        toast(v ? `المسجّلون الجدد ينضمون الآن إلى «${groups[v].name}».` : "المسجّلون الجدد بلا مجموعة.", "success");
        paint();
      } catch (err) {
        toast(errorMessage(err), "error");
      }
    });
    el.querySelector("#new-g").addEventListener("click", () => {
      editing = null;
      formOpen = true;
      paint();
      el.querySelector("#g-form [name=name]").focus();
    });
    const copy = async (text, msg) => {
      try {
        await navigator.clipboard.writeText(text);
        toast(msg, "success");
      } catch {
        prompt("انسخ النص:", text);
      }
    };
    const onEach = (sel, fn) => el.querySelectorAll(sel).forEach((b) => b.addEventListener("click", () => fn(b.dataset.id, b)));
    onEach(".cp-link", (id) => copy(joinUrl(links[id].code), "نُسخ رابط التسجيل."));
    onEach(".cp-msg", (id) => copy(shareText(id), "نُسخت رسالة الدعوة مع الرابط."));
    el.querySelectorAll(".join-link input").forEach((i) => i.addEventListener("focus", () => i.select()));
    const make = async (id, b, fresh) => {
      b.disabled = true;
      try {
        await syncLink(id, {}, fresh);
        toast(fresh ? "صدر رابط جديد، ولم يعد الرابط السابق يعمل." : "أُنشئ رابط التسجيل.", "success");
        paint();
      } catch (err) {
        b.disabled = false;
        toast(errorMessage(err), "error");
      }
    };
    onEach(".mk-link", (id, b) => make(id, b, false));
    onEach(".rn-link", (id, b) => confirm(`إصدار رابط جديد لمجموعة «${groups[id].name}»؟\nيتوقف الرابط الحالي فوراً، ويبقى من سجّل به في مجموعته.`) && make(id, b, true));
    el.querySelector("#x-members")?.addEventListener("click", () => exportMembers(editing).catch((err) => toast(errorMessage(err), "error")));
    el.querySelector("#cancel-g")?.addEventListener("click", () => {
      editing = null;
      formOpen = false;
      paint();
    });
    el.querySelectorAll(".edit-g").forEach((b) =>
      b.addEventListener("click", () => {
        editing = b.dataset.id;
        formOpen = true;
        paint();
        el.querySelector("#g-form").scrollIntoView({ behavior: "smooth" });
      }),
    );
    el.querySelectorAll(".del-g").forEach((b) =>
      b.addEventListener("click", async () => {
        const id = b.dataset.id;
        const m = members(id);
        if (!confirm(`حذف مجموعة «${groups[id].name}»؟${m.length ? `\nيخرج أعضاؤها (${m.length}) منها ويعودون إلى الإعداد العام، ويبقى نوع حساب كل منهم كما هو.` : ""}`)) return;
        try {
          for (const r of m) {
            await updateDoc(doc(db, "users", r.uid), { group: deleteField() });
            r.group = "";
          }
          await updateDoc(doc(db, "settings", "platform"), { [`groups.${id}`]: deleteField(), ...(defaultGroup === id ? { defaultGroup: "" } : {}) });
          delete groups[id];
          if (links[id]) await deleteJoinLink(links[id].code).catch(() => {});
          delete links[id];
          if (state.platform) state.platform = { ...state.platform, groups: { ...groups }, ...(defaultGroup === id ? { defaultGroup: "" } : {}) };
          if (defaultGroup === id) defaultGroup = "";
          await syncPublic();
          if (editing === id) {
            editing = null;
            formOpen = false;
          }
          toast("حُذفت المجموعة.", "success");
          paint();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      }),
    );
    el.querySelector("#g-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.name.value.trim();
      const err = f.querySelector(".form-error");
      err.textContent = !name ? "اكتب اسم المجموعة." : !f.role.value ? "حدّد نوع المجموعة: متدربون أم زائرون." : "";
      if (err.textContent) return err.scrollIntoView({ block: "center" });
      const from = dayStart(f.from.value);
      const until = dayStart(f.until.value, 1);
      if (from && until && until <= from) return toast("نهاية التدريب قبل بدايته.", "error");
      const regFrom = dayStart(f.regFrom.value);
      const regUntil = dayStart(f.regUntil.value, 1);
      if (regFrom && regUntil && regUntil <= regFrom) return toast("نهاية التسجيل قبل بدايته.", "error");
      const overrides = {};
      for (const k of Object.keys(OPTS)) {
        const v = f[`ov-${k}`].value;
        if (v === "") continue;
        overrides[k] = NUM.has(k) ? Number(v) : BOOL.has(k) ? v === "true" : v;
      }
      const id = editing || newGroupId();
      const old = groups[id];
      // الدروس الاختيارية تُضبط من صفحتها (admin-optional.js) فلا يمحوها حفظ المجموعة
      if (old?.overrides?.optionalLessons) overrides.optionalLessons = old.overrides.optionalLessons;
      if (old?.overrides?.electiveCount !== undefined) overrides.electiveCount = old.overrides.electiveCount;
      // تحديد النوع يغيّر حساب كل عضو نوعه مختلف: نستأذن قبل ذلك
      const isV = f.role.value === "visitor";
      const switching = members(id).filter((r) => (r.role === "visitor") !== isV);
      if (switching.length && !confirm(`في المجموعة ${ar(switching.length)} عضواً نوع حسابهم ${isV ? "«متدرب» وسيصيرون زائرين: لا يسلّمون مهام ولا يدخلون الاختبارات" : "«زائر» وسيصيرون متدربين"}. هل تتابع؟`)) return;
      const g = {
        name, open: f.open.checked, from: from ? from.getTime() : null, until: until ? until.getTime() : null,
        regOpen: f.regOpen.checked, regFrom: regFrom ? regFrom.getTime() : null, regUntil: regUntil ? regUntil.getTime() : null,
        role: f.role.value, overrides,
      };
      try {
        await saveGroup(id, g);
        // رابط التسجيل: يُولَّد مع المجموعة الجديدة، وتُحدَّث نسخته المنشورة مع كل حفظ
        const linked = await syncLink(id, { fields: Object.keys(JOIN_FIELDS).filter((k) => f[`jf-${k}`].checked), terms: f.jterms.value }).then(() => true, () => false);
        if (id === defaultGroup) await syncPublic();
        // تغيّر نوع الحساب: يُطبَّق على كل الأعضاء الحاليين
        if (g.role && g.role !== (old?.role || "")) {
          const todo = switching;
          if (todo.length) {
            const n = await assign(todo, id);
            toast(`طُبّق نوع الحساب على ${ar(n)} عضواً.`);
          }
        }
        editing = id;
        if (!old) openWins.add(`link:${id}`); // الرابط الجديد ظاهر للنسخ
        if (!linked) toast("حُفظت المجموعة، وتعذّر تحديث رابط التسجيل. أعد الحفظ.", "error", 7000);
        else toast(old ? "حُفظت المجموعة ورابط تسجيلها." : "أُنشئت المجموعة ورابط تسجيلها. انسخ الرابط من بطاقتها وأرسله للطلبة.", "success", 6000);
        paint();
      } catch (err) {
        toast(errorMessage(err), "error");
      }
    });
    const box = el.querySelector("#assign");
    if (box) {
      const count = () => (el.querySelector("#a-count").textContent = `سيُسند ${ar(candidates().length)} مستخدماً.`);
      box.querySelectorAll("input").forEach((i) => i.addEventListener("input", count));
      count();
      el.querySelector("#a-go").addEventListener("click", async () => {
        const list = candidates();
        if (!list.length) return toast("لا أحد في هذه المدة.");
        const g = groups[editing];
        if (!confirm(`إسناد ${ar(list.length)} مستخدماً إلى «${g.name}»؟${g.role === "visitor" ? "\nسيصيرون زواراً." : g.role === "trainee" ? "\nسيصيرون متدربين." : ""}`)) return;
        const n = await assign(list, editing);
        toast(`أُسند ${ar(n)} مستخدماً إلى «${g.name}».`, "success");
        paint();
      });
    }
    el.querySelectorAll(".rm-m").forEach((b) =>
      b.addEventListener("click", async () => {
        const r = rows.find((x) => x.uid === b.dataset.uid);
        if (r && (await assign([r], ""))) paint();
      }),
    );
  }

  paint();
}
