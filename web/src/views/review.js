import { icon } from "../icons.js";
import { MAX_BOX, dueReviews } from "../engine.js";
import { state } from "../store.js";
import { ar, dayCount, esc } from "../ui.js";
import { startReview } from "./quiz.js";

const SESSION_SIZE = 10;

export async function render(el) {
  const now = Date.now();
  const all = Object.entries(state.progress.review || {}).map(([key, e]) => ({ key, ...e }));
  const due = dueReviews(state.progress.review, now);
  const upcoming = all.filter((e) => e.due > now).sort((a, b) => a.due - b.due);
  const days = (t) => Math.max(1, Math.ceil((t - now) / 86400000));

  el.innerHTML = `
    <h1 class="page-title">${icon("repeat")} المراجعة المتباعدة</h1>
    <p class="lead">الأسئلة التي أخطأت فيها تعود إليك على فترات تتباعد كلما أجبت صحيحاً، حتى تثبت في ذاكرتك. بعد ${ar(MAX_BOX)} إجابات صحيحة متتالية يتخرّج السؤال.</p>
    <section class="card">
      ${
        due.length
          ? `<h2>${icon("bell")} حان موعد مراجعتها: ${ar(due.length)}</h2>
             <button class="btn primary" id="start">ابدأ المراجعة</button>`
          : `<h2>لا مراجعات مستحقة الآن ✅</h2><p class="muted">${
              upcoming.length ? `أقرب مراجعة بعد ${dayCount(days(upcoming[0].due))}.` : "عندما تخطئ في سؤال سيظهر هنا للمراجعة."
            }</p>`
      }
    </section>
    ${
      upcoming.length
        ? `<section class="card"><h2>${icon("layers")} تذكّر قبل موعدها</h2>
            <p class="muted small">أسئلة لم يحن موعدها بعد. حاول أن تتذكّر الجواب، ثم اضغط البطاقة لتقلبها. لا تُحسب هنا نتيجة ولا يتغيّر الموعد.</p>
            <div id="deck"></div>
            <details class="fold deck-list"><summary>كل الأسئلة القادمة <span class="muted small">${ar(upcoming.length)}</span></summary>
            <ul class="review-list">${upcoming
              .slice(0, 15)
              .map((e) => `<li><span>${esc(e.q.q)}</span><span class="muted">بعد ${dayCount(days(e.due))} · الصندوق ${ar(e.box)}/${ar(MAX_BOX)}</span></li>`)
              .join("")}</ul></details></section>`
        : ""
    }`;
  el.querySelector("#start")?.addEventListener("click", () => startReview(due.slice(0, SESSION_SIZE)));
  const deck = el.querySelector("#deck");
  if (deck) mountDeck(deck, upcoming.slice(0, 15), days);
}

/** بطاقات تُقلب: السؤال على الوجه، والجواب وشرحه على الظهر. */
function mountDeck(root, cards, days) {
  let i = 0;
  const draw = (dir = "") => {
    const { q, due } = cards[i];
    root.innerHTML = `
      <button type="button" class="flip ${dir} left-${Math.min(2, cards.length - 1 - i)}" aria-pressed="false">
        <span class="flip-in3d">
          <span class="flip-face face"><small class="muted">السؤال ${ar(i + 1)} من ${ar(cards.length)} · موعده بعد ${dayCount(days(due))}</small><b>${esc(q.q)}</b><small class="flip-hint">اضغط لترى الجواب</small></span>
          <span class="flip-face rear" aria-hidden="true"><small class="muted">الجواب</small><b>${esc(q.options?.[q.answer] ?? "")}</b>${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}</span>
        </span>
      </button>
      <div class="row deck-nav"><button class="btn small" type="button" data-go="-1" ${i ? "" : "disabled"}>السابق</button>
        <button class="btn small" type="button" data-go="1" ${i < cards.length - 1 ? "" : "disabled"}>التالي</button></div>`;
  };
  draw();
  root.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) {
      i = Math.max(0, Math.min(cards.length - 1, i + Number(go.dataset.go)));
      draw("deal-in");
      (root.querySelector(`[data-go="${go.dataset.go}"]:not(:disabled)`) || root.querySelector(".flip")).focus({ preventScroll: true });
      return;
    }
    const c = e.target.closest(".flip");
    if (!c) return;
    const on = c.getAttribute("aria-pressed") !== "true";
    c.setAttribute("aria-pressed", String(on));
    c.querySelector(".face").setAttribute("aria-hidden", String(on));
    c.querySelector(".rear").setAttribute("aria-hidden", String(!on));
  });
}
