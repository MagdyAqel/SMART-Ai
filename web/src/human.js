// تأكيد أن المستخدم بشري (ديسمبر 2026، طلب صاحب المشروع): سؤال جمع بالكلمات يُجاب بضغطة، قبل الدخول أو التسجيل بالبريد.
// يعمل دون خدمة خارجية ودون تحميل إضافي (مناسب للإنترنت الضعيف). الدخول بحساب Google يتحقق منه Google نفسه.
// حدوده: يجري في المتصفح، فيوقف برامج التعبئة الآلية العادية، ولا يوقف من يخاطب خادم Firebase مباشرة
// (ذلك عمل Firebase App Check، ويحتاج مفتاحاً من حساب المشروع).
const WORDS = ["صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"];
const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
/** أخطاء تعني بريداً أو كلمة مرور خاطئة (يختلف الرمز حسب إعداد Firebase). */
export const BAD_LOGIN = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found", "auth/invalid-login-credentials"];
export const HUMAN_ERROR = "أجب أولاً عن سؤال التأكد من أنك إنسان.";

/** سؤال جديد: { a, b, sum, options } والخيارات أربعة أرقام مختلفة بينها الجواب، بترتيب عشوائي. */
export function newQuestion() {
  const a = 1 + rnd(5), b = 1 + rnd(5), sum = a + b;
  const set = new Set([sum]);
  while (set.size < 4) set.add(1 + rnd(10));
  const options = [...set];
  for (let i = options.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { a, b, sum, options };
}

/**
 * يركّب خطوة التأكيد في box. يعيد { ok(), failed() }:
 * ok(): هل أكّد المستخدم؟  failed(): تُستدعى بعد دخول خاطئ، وبعد ثلاث مرات يُطلب التأكيد من جديد.
 */
export function mountHuman(box) {
  let done = false, fails = 0, q = null;
  box.className = "human";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "التأكد من أنك إنسان");
  const paint = (note = "") => {
    q = newQuestion();
    box.classList.remove("ok");
    box.innerHTML = `<p><b>للتأكد من أنك إنسان:</b> كم مجموع ${WORDS[q.a]} و${WORDS[q.b]}؟</p>
      <div class="human-opts">${q.options.map((n) => `<button type="button" class="btn small" data-n="${n}">${n.toLocaleString("ar-EG")}</button>`).join("")}</div>
      <p class="small human-note" role="status">${note}</p>
      <input class="human-trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />`;
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (!b || done) return;
    // ضغطة صادرة عن برنامج في الصفحة، أو حقل مخفي ملأه برنامج تعبئة
    if (!e.isTrusted || box.querySelector(".human-trap").value) return paint("تعذّر التأكد. حاول مرة أخرى.");
    if (Number(b.dataset.n) !== q.sum) {
      paint("الجواب غير صحيح. جرّب هذا السؤال.");
      box.querySelector("[data-n]").focus();
      return;
    }
    done = true;
    box.classList.add("ok");
    box.innerHTML = `<p role="status">✓ <b>شكراً، تأكدنا من أنك إنسان.</b></p>`;
    box.dispatchEvent(new Event("human-ok"));
  });
  paint();
  return {
    ok: () => done,
    failed: () => {
      if (++fails % 3) return;
      done = false;
      paint("تكرّر الدخول الخاطئ، فأجب عن سؤال جديد.");
    },
  };
}
