// مجموعات المتدربين: لكل مجموعة إعداداتها (التصحيح، والمهام، ونوع الحساب، والإتاحة)، ومجموعة افتراضية
// ينضم إليها المسجّلون الجدد تلقائياً، وإسناد المتدربين إلى مجموعة بتاريخ تسجيلهم. انظر groups.js.
import { icon } from "../icons.js";
import { deleteField, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { groupAccess, groupSignup, groupsOf, newGroupId, publicGroupSignup } from "../groups.js";
import { loadCourses, loadPlatformSettings, state } from "../store.js";
import { loadAllUsers, summarize } from "../admin-data.js";
import { STRICTNESS } from "../gemini-grade.js";
import { ar, errorMessage, esc, spinner, toast } from "../ui.js";
import { dateInput, dayStart } from "../signup-window.js";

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
  const [platform, users, courses] = await Promise.all([loadPlatformSettings(true), loadAllUsers(), loadCourses()]);
  const rows = users.map((u) => ({ ...summarize(u, courses, platform), group: u.group || "" }));
  let groups = { ...groupsOf(platform) };
  let defaultGroup = platform.defaultGroup || "";
  let editing = null; // معرّف المجموعة المعروضة في النموذج (null: مجموعة جديدة)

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

      <section class="card">
        <h2>${icon("user-plus")} المنضمون الجدد</h2>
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
                    <div>
                      <b>${esc(x.name)}</b> ${id === defaultGroup ? '<span class="gchip">🆕 للجدد</span>' : ""}
                      <span class="gchip">${ar(members(id).length)} عضواً</span>
                      <span class="gchip">${x.role === "visitor" ? "👀 زوار" : x.role === "trainee" ? "🎓 متدربون" : "نوع الحساب كما هو"}</span>
                      <div class="muted small">${accessText(x)}${o.length ? ` · ${o.map(([k, v]) => overrideLabel(k, v)).join(" · ")}` : " · كالإعداد العام"}</div>
                    </div>
                    <div class="row-actions">
                      <button class="btn ghost small edit-g" data-id="${esc(id)}">✏️ تعديل</button>
                      <button class="btn ghost small del-g" data-id="${esc(id)}">🗑️</button>
                    </div>
                  </li>`;
                })
                .join("")}</ul>`
            : `<p class="muted">لا مجموعات بعد. أنشئ أول مجموعة من النموذج أدناه.</p>`
        }
        <button class="btn small" id="new-g">➕ مجموعة جديدة</button>
      </section>

      <form class="card" id="g-form">
        <h2>${g ? `تعديل «${esc(g.name)}»` : "مجموعة جديدة"}</h2>
        <label>اسم المجموعة <input name="name" required maxlength="60" value="${esc(g?.name || "")}" placeholder="مثل: طلبة البكالوريوس" /></label>
        <fieldset class="g-win">
          <legend>📝 التسجيل في المجموعة</legend>
          <p class="muted small">هل ينضم إليها مسجّلون جدد؟ يسري على المجموعة المختارة للمنضمين الجدد. إن انتهى التسجيل لا يُنشئ أحد حساباً جديداً فيها، ويبقى أعضاؤها يتدرّبون.</p>
          <label class="check"><input type="checkbox" name="regOpen" ${g?.regOpen === false ? "" : "checked"} /> التسجيل مفتوح</label>
          <div class="grid2">
            <label>التسجيل من <input type="date" name="regFrom" value="${toInput(g?.regFrom)}" /></label>
            <label>حتى (آخر يوم للتسجيل) <input type="date" name="regUntil" value="${g?.regUntil ? toInput(g.regUntil - 1) : ""}" /></label>
          </div>
        </fieldset>
        <fieldset class="g-win">
          <legend>🎓 التدريب في المجموعة</legend>
          <p class="muted small">هل يدخل أعضاؤها المنصة ويتدرّبون؟ يرى كل متدرب عدّاداً تنازلياً لانتهاء التدريب.</p>
          <label class="check"><input type="checkbox" name="open" ${g?.open === false ? "" : "checked"} /> التدريب مفتوح (إن أغلقته لا يدخل أعضاؤها المنصة)</label>
          <p class="muted small">بعد انتهاء التدريب أو إغلاقه تُقفل الدروس والمهام والاختبارات، وتبقى «شهادتي» و«تقييم المنصة» متاحتين لأعضائها.</p>
          <div class="grid2">
            <label>التدريب من <input type="date" name="from" value="${toInput(g?.from)}" /></label>
            <label>حتى (آخر يوم للتدريب) <input type="date" name="until" value="${g?.until ? toInput(g.until - 1) : ""}" /></label>
          </div>
        </fieldset>
        <p class="muted small">اترك التاريخين فارغين لمدة بلا حدود.</p>
        <label>نوع حساب أعضائها
          <select name="role">
            <option value="" ${!g?.role ? "selected" : ""}>كما هو لكل عضو</option>
            <option value="trainee" ${g?.role === "trainee" ? "selected" : ""}>🎓 متدرب (يسلّم المهام ويدخل الاختبارات)</option>
            <option value="visitor" ${g?.role === "visitor" ? "selected" : ""}>👀 زائر (يشاهد المحتوى فقط)</option>
          </select>
        </label>
        <h3>إعدادات المجموعة</h3>
        <div class="grid2">${Object.entries(OPTS)
          .map(
            ([k, [title, opts]]) => `<label>${title}
              <select name="ov-${k}">
                <option value="">كالإعداد العام</option>
                ${opts.map(([v, l]) => `<option value="${v}" ${ov[k] !== undefined && ov[k] !== "" && String(ov[k]) === v ? "selected" : ""}>${l}</option>`).join("")}
              </select></label>`,
          )
          .join("")}</div>
        <div class="row-actions">
          <button class="btn" type="submit">💾 حفظ المجموعة</button>
          ${g ? '<button class="btn ghost" type="button" id="cancel-g">إلغاء</button>' : ""}
        </div>
      </form>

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
      <section class="card">
        <h2>أعضاء «${esc(g.name)}» (${ar(members(editing).length)})</h2>
        ${
          members(editing).length
            ? `<ul class="member-list">${members(editing)
                .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
                .map(
                  (r) => `<li><span>${esc(r.name || r.email)} <small class="muted">${r.createdAt ? `سجّل ${r.createdAt.toLocaleDateString("ar-EG")}` : ""}${r.role === "visitor" ? " · 👀 زائر" : ""}</small></span>
                  <button class="btn ghost small rm-m" data-uid="${esc(r.uid)}">إخراج</button></li>`,
                )
                .join("")}</ul>`
            : `<p class="muted">لا أعضاء بعد.</p>`
        }
      </section>`
          : ""
      }`;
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
      paint();
      el.querySelector("#g-form [name=name]").focus();
    });
    el.querySelector("#cancel-g")?.addEventListener("click", () => {
      editing = null;
      paint();
    });
    el.querySelectorAll(".edit-g").forEach((b) =>
      b.addEventListener("click", () => {
        editing = b.dataset.id;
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
          if (state.platform) state.platform = { ...state.platform, groups: { ...groups }, ...(defaultGroup === id ? { defaultGroup: "" } : {}) };
          if (defaultGroup === id) defaultGroup = "";
          await syncPublic();
          if (editing === id) editing = null;
          toast("حُذفت المجموعة.", "success");
          paint();
        } catch (err) {
          toast(errorMessage(err), "error");
        }
      }),
    );
    el.querySelector("#g-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.name.value.trim();
      if (!name) return;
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
      const g = {
        name, open: f.open.checked, from: from ? from.getTime() : null, until: until ? until.getTime() : null,
        regOpen: f.regOpen.checked, regFrom: regFrom ? regFrom.getTime() : null, regUntil: regUntil ? regUntil.getTime() : null,
        role: f.role.value, overrides,
      };
      try {
        await saveGroup(id, g);
        if (id === defaultGroup) await syncPublic();
        // تغيّر نوع الحساب: يُطبَّق على كل الأعضاء الحاليين
        if (g.role && g.role !== (old?.role || "")) {
          const todo = members(id).filter((r) => r.role !== g.role);
          if (todo.length) {
            const n = await assign(todo, id);
            toast(`طُبّق نوع الحساب على ${ar(n)} عضواً.`);
          }
        }
        editing = id;
        toast(old ? "حُفظت المجموعة." : "أُنشئت المجموعة. أسند إليها المتدربين من القسم أدناه.", "success");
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
