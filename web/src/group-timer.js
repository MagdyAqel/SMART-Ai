// عدّاد انتهاء التدريب في مجموعة المتدرب: بطاقة في الصفحة الرئيسية تتحدّث كل ثانية،
// وإشعار في كل مرة يفتح فيها المتدرب المنصة (انظر groups.js: trainingLeft).
import { groupOf, leftText, trainingLeft } from "./groups.js";
import { state } from "./store.js";
import { esc, toast } from "./ui.js";

const ar = (n) => Number(n).toLocaleString("ar-EG");
const pad = (n) => ar(n).padStart(2, "٠");
const DAY = 86_400_000;
const fmtEnd = (t) => new Date(t - 1).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** مجموعة المتدرب وموعد انتهاء تدريبه (أو null: بلا موعد أو مدرّب). */
function myGroupEnd() {
  if (state.isAdmin && !state.viewAs) return null;
  const g = groupOf(state.platform, state.progress);
  const left = trainingLeft(g);
  return left === null ? null : { g, left, end: g.until };
}

const tone = (left) => (left <= 2 * DAY ? "urgent" : left <= 7 * DAY ? "soon" : "");

function clock(left) {
  const s = Math.floor(left / 1000);
  const parts = [
    [Math.floor(s / 86400), "يوم"],
    [Math.floor((s % 86400) / 3600), "ساعة"],
    [Math.floor((s % 3600) / 60), "دقيقة"],
    [s % 60, "ثانية"],
  ];
  return parts.map(([n, l]) => `<span class="gt-unit"><b>${pad(n)}</b><small>${l}</small></span>`).join("");
}

/** بطاقة العدّاد للصفحة الرئيسية ("" إن لم يكن للمجموعة موعد انتهاء). */
export function timerHtml() {
  const t = myGroupEnd();
  if (!t) return "";
  return `<section class="card group-timer ${tone(t.left)}" id="group-timer" aria-label="الوقت الباقي على انتهاء التدريب">
    <div class="gt-head"><span class="gt-ico" aria-hidden="true">⏳</span><div>
      <b>الوقت الباقي على انتهاء التدريب في «${esc(t.g.name)}»</b>
      <small class="muted">ينتهي التدريب بنهاية ${fmtEnd(t.end)}. أنجز مهامك واختباراتك قبله.</small>
    </div></div>
    <div class="gt-clock" role="timer" aria-live="off">${clock(t.left)}</div>
  </section>`;
}

/** يشغّل العدّاد في الصفحة ويعيد دالة إيقافه. */
export function startTimer(root) {
  const box = root.querySelector("#group-timer .gt-clock");
  if (!box) return () => {};
  const id = setInterval(() => {
    const t = myGroupEnd();
    if (!t || !document.body.contains(box)) return clearInterval(id);
    box.innerHTML = clock(t.left);
    box.closest(".group-timer").className = `card group-timer ${tone(t.left)}`;
  }, 1000);
  return () => clearInterval(id);
}

/** إشعار عند كل فتح للمنصة: كم بقي على انتهاء التدريب. */
export function notifyTimer() {
  const t = myGroupEnd();
  if (!t) return;
  const urgent = t.left <= 2 * DAY;
  toast(`${urgent ? "⚠️" : "⏳"} يبقى على انتهاء التدريب في مجموعتك ${leftText(t.left)}.${urgent ? " أسرع في إنجاز ما بقي!" : ""}`, urgent ? "error" : "info", 8000);
}
