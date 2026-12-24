// صفحة «تقييم المنصة» للمتدرب: مجال واحد في كل خطوة، وخمسة وجوه لكل عبارة، ثم سؤالان مفتوحان.
import { icon } from "../icons.js";
import { DOMAINS, ITEMS, SCALE, isComplete, loadMyRating, ratingForCert, ratingProgress, ratingRequired, saveMyRating } from "../rating.js";
import { loadCourses, loadSettings, state } from "../store.js";
import { ar, errorMessage, esc, go, spinner, toast } from "../ui.js";

export async function render(el) {
  el.innerHTML = spinner();
  const [mine, settings, courses] = await Promise.all([loadMyRating(), loadSettings(), loadCourses()]);
  // لم يجتز بعد أكثر من نصف المهارات: التقييم لم يُتح
  const rp = ratingProgress(courses, state.progress);
  if (!mine && !rp.open && !state.isAdmin) {
    const need = Math.floor(rp.total / 2) + 1;
    el.innerHTML = `<div class="rate"><section class="card rate-thanks">
      <div class="big" aria-hidden="true">⭐</div>
      <h1>تقييم المنصة</h1>
      <p class="lead">يُتاح التقييم بعد اجتيازك أكثر من نصف المهارات: ${ar(need)} من ${ar(rp.total)}. اجتزت حتى الآن ${ar(rp.passed)}.</p>
      <a class="btn primary" href="#/courses">🧭 تابع المهارات</a>
    </section></div>`;
    return;
  }
  const answers = { ...(mine?.answers || {}) };
  let liked = mine?.liked || "";
  let suggest = mine?.suggest || "";
  const steps = DOMAINS.length + 1; // المجالات ثم الأسئلة المفتوحة
  const firstOpen = DOMAINS.findIndex((d) => d.items.some(([id]) => !answers[id]));
  let step = mine ? -1 : firstOpen >= 0 ? firstOpen : DOMAINS.length;
  const required = ratingRequired(settings) && !isComplete(mine);

  const answered = () => ITEMS.filter((i) => answers[i.id]).length;

  function paint() {
    if (step === -1) return thanks();
    const pct = Math.round((answered() / ITEMS.length) * 100);
    const d = DOMAINS[step];
    el.innerHTML = `
      <div class="rate">
        <header class="rate-head">
          <h1 class="page-title">${icon("star")} تقييم المنصة</h1>
          <p class="lead">رأيك يطوّر المنصة، ويُرسل مرة واحدة فقط فراجع إجاباتك قبل الإرسال. ${ar(ITEMS.length)} عبارة في ${ar(DOMAINS.length)} مجالات، ودقيقتان تكفيان. اختر الوجه الأقرب إلى رأيك.</p>
          ${required ? `<p class="rate-lock">🔒 التقييم مطلوب قبل متابعة التدريب. ستُفتح المنصة فور إرساله.</p>` : ""}
          ${!required && ratingForCert(settings) && !isComplete(mine) ? `<p class="rate-lock">🎓 تُتاح شهادتك بعد إرسال التقييم.</p>` : ""}
          <ol class="rate-steps" aria-label="المجالات">${DOMAINS.map(
            (x, i) => `<li class="${i === step ? "now" : ""} ${x.items.every(([id]) => answers[id]) ? "done" : ""}" style="--c:${x.color}"><button type="button" data-step="${i}" aria-label="${esc(x.title)}">${x.icon}</button></li>`,
          ).join("")}<li class="${step === DOMAINS.length ? "now" : ""}" style="--c:#b45309"><button type="button" data-step="${DOMAINS.length}" aria-label="رأيك بكلماتك">💬</button></li></ol>
          <div class="rate-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="نسبة الإجابة"><span style="inline-size:${pct}%"></span></div>
          <p class="muted small">أجبت ${ar(answered())} من ${ar(ITEMS.length)}</p>
        </header>
        ${
          d
            ? `<section class="card rate-domain" style="--c:${d.color}">
          <h2><span class="rate-ico">${d.icon}</span> ${esc(d.title)} <small class="muted">(${ar(step + 1)} من ${ar(DOMAINS.length)})</small></h2>
          ${d.items
            .map(
              ([id, text], k) => `<fieldset class="rate-item ${answers[id] ? "has" : ""}" id="it-${id}">
                <legend><b>${ar(step * 5 + k + 1)}.</b> ${esc(text)}</legend>
                <div class="faces" role="radiogroup" aria-label="${esc(text)}">${SCALE.map(
                  (s) => `<label class="face ${answers[id] === s.v ? "on" : ""}" title="${s.label}">
                    <input type="radio" name="${id}" value="${s.v}" ${answers[id] === s.v ? "checked" : ""} />
                    <span class="emo" aria-hidden="true">${s.emoji}</span><span class="cap">${s.label}</span></label>`,
                ).join("")}</div>
              </fieldset>`,
            )
            .join("")}
        </section>`
            : `<section class="card rate-domain" style="--c:#b45309">
          <h2><span class="rate-ico">💬</span> رأيك بكلماتك <small class="muted">(اختياري)</small></h2>
          <label class="rate-open">🌟 ما أكثر ما أعجبك في المنصة؟<textarea id="liked" rows="3" maxlength="1000">${esc(liked)}</textarea></label>
          <label class="rate-open">🛠️ ما اقتراحك لتطويرها؟<textarea id="suggest" rows="3" maxlength="1000">${esc(suggest)}</textarea></label>
        </section>`
        }
        <div class="actions between">
          ${step > 0 ? `<button class="btn ghost" id="prev" type="button">→ السابق</button>` : "<span></span>"}
          ${step < DOMAINS.length ? `<button class="btn primary" id="next" type="button">التالي ←</button>` : `<button class="btn primary" id="send" type="button">📨 إرسال التقييم</button>`}
        </div>
      </div>`;
    bind();
  }

  function thanks() {
    const r = state.rating;
    el.innerHTML = `
      <div class="rate">
        <section class="card rate-thanks">
          <div class="big" aria-hidden="true">🎉</div>
          <h1>شكراً لتقييمك!</h1>
          <p class="lead">وصل رأيك إلى المدرّب، وسيُستخدم في تطوير المنصة.</p>
          <p class="muted small">${r?.createdAt ? `أرسلته في ${esc(new Date(r.createdAt.toDate ? r.createdAt.toDate() : r.createdAt).toLocaleDateString("ar-EG"))}. ` : ""}يُرسل التقييم مرة واحدة فقط.</p>
          <div class="actions center">
            <a class="btn primary" href="#/">🏠 متابعة التدريب</a>
          </div>
        </section>
      </div>`;
  }

  function keepText() {
    const a = el.querySelector("#liked");
    const b = el.querySelector("#suggest");
    if (a) liked = a.value;
    if (b) suggest = b.value;
  }

  function move(to) {
    keepText();
    step = to;
    paint();
    el.querySelector(".rate-head")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bind() {
    el.querySelectorAll(".faces input").forEach((inp) =>
      inp.addEventListener("change", () => {
        answers[inp.name] = Number(inp.value);
        const fs = inp.closest(".rate-item");
        fs.classList.add("has");
        fs.querySelectorAll(".face").forEach((f) => f.classList.toggle("on", f.contains(inp)));
        const pct = Math.round((answered() / ITEMS.length) * 100);
        el.querySelector(".rate-bar span").style.inlineSize = `${pct}%`;
        el.querySelector(".rate-bar").setAttribute("aria-valuenow", pct);
        el.querySelector(".rate-head .muted.small").textContent = `أجبت ${ar(answered())} من ${ar(ITEMS.length)}`;
        // ننتقل إلى العبارة التالية غير المجابة
        const next = [...el.querySelectorAll(".rate-item:not(.has)")][0];
        if (next) setTimeout(() => next.scrollIntoView({ behavior: "smooth", block: "center" }), 180);
      }),
    );
    el.querySelectorAll(".rate-steps button").forEach((b) => b.addEventListener("click", () => move(Number(b.dataset.step))));
    el.querySelector("#prev")?.addEventListener("click", () => move(step - 1));
    el.querySelector("#next")?.addEventListener("click", () => {
      const miss = DOMAINS[step].items.find(([id]) => !answers[id]);
      if (miss) {
        toast("اختر وجهاً لكل عبارة في هذا المجال.");
        return el.querySelector(`#it-${miss[0]}`).scrollIntoView({ behavior: "smooth", block: "center" });
      }
      move(step + 1);
    });
    el.querySelector("#send")?.addEventListener("click", async (e) => {
      keepText();
      const miss = ITEMS.find((i) => !answers[i.id]);
      if (miss) {
        toast(`بقيت عبارات بلا إجابة في «${miss.domain.title}».`);
        return move(DOMAINS.indexOf(miss.domain));
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await saveMyRating({ answers, liked, suggest });
        window.dispatchEvent(new Event("progress-changed"));
        toast("أُرسل تقييمك. شكراً لك!", "success");
        if (required) return go("/");
        step = -1;
        paint();
      } catch (err) {
        btn.disabled = false;
        toast(errorMessage(err), "error");
      }
    });
  }

  paint();
}
