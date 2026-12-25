// أدوات واجهة صغيرة مشتركة.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** عدد الأيام بصياغة سليمة بعد «قبل» و«بعد»: يوم، يومين، ٥ أيام، ١٢ يوماً. */
export const dayCount = (n) => (n <= 1 ? "يوم" : n === 2 ? "يومين" : `${ar(n)} ${n % 100 >= 3 && n % 100 <= 10 ? "أيام" : n % 100 >= 11 ? "يوماً" : "يوم"}`);
export const ar = (n) => Number(n).toLocaleString("ar");

export function go(path) {
  if (location.hash !== `#${path}`) location.hash = path;
}

let toastTimer;
export function toast(message, kind = "info", ms = 4000) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = message;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), ms);
}

/** رسالة خطأ مفهومة من أخطاء Firebase. */
/** ساعة تجدّد الحصة اليومية لقاعدة البيانات (منتصف الليل بتوقيت المحيط الهادئ) بتوقيت جهاز المستخدم. */
export function quotaResetText(now = new Date()) {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now).split(":").map(Number);
  const at = new Date(now.getTime() + (1440 - (h * 60 + m)) * 60_000);
  return at.toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit" });
}

export function errorMessage(err) {
  const code = err?.code || "";
  // نفدت الحصة اليومية المجانية: من المتصفح مباشرة، أو من خادم التصحيح (Firestore 429)
  if (code === "resource-exhausted" || /Firestore 429|RESOURCE_EXHAUSTED/.test(err?.message || ""))
    return `بلغت المنصة حدّها اليومي المجاني، ولم يُحفظ هذا الإجراء بعد. لا مشكلة في عملك، وهو باقٍ في هذه الصفحة. أعد المحاولة بعد الساعة ${quotaResetText()} بتوقيت جهازك.`;
  const map = {
    "auth/invalid-credential": "البريد أو كلمة المرور غير صحيحة.",
    "auth/wrong-password": "البريد أو كلمة المرور غير صحيحة.",
    "auth/user-not-found": "البريد أو كلمة المرور غير صحيحة.",
    "auth/invalid-login-credentials": "البريد أو كلمة المرور غير صحيحة.",
    "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة.",
    "auth/email-already-in-use": "هذا البريد مسجّل مسبقاً، سجّل الدخول بدلاً من ذلك.",
    "auth/weak-password": "كلمة المرور ضعيفة: 6 أحرف على الأقل.",
    "auth/too-many-requests": "محاولات كثيرة، انتظر قليلاً ثم حاول.",
    "auth/popup-closed-by-user": "أُغلقت نافذة تسجيل الدخول.",
    "auth/network-request-failed": "تعذّر الاتصال بالشبكة.",
    "functions/deadline-exceeded": "استغرق الطلب وقتاً أطول من المتوقع، حاول مرة أخرى.",
    "permission-denied": "ليست لديك صلاحية لهذه العملية.",
    "app/banned": "تم إيقاف حسابك في المنصة. تواصل مع المشرف.",
    "app/deleted": "حُذف هذا الحساب من المنصة. تواصل مع المشرف.",
    "app/join-closed": "لم يكتمل الانضمام: انتهى التسجيل في هذه المجموعة أو تغيّر رابطها. تواصل مع المدرّب.",
    "app/group-signup-closed": "انتهى التسجيل في المجموعة المتاحة للمنضمين الجدد، فلم يُنشأ ملفك في المنصة. تواصل مع المدرّب ليضيفك.",
    "app/not-invited": `ملفك في المنصة غير مكتمل${err?.email ? ` (${err.email})` : ""}. أرسل بريدك للمشرف ليضيفه من صفحة «المستخدمون ← إضافة متدرب»، ثم ادخل بكلمة مرورك نفسها.`,
    "auth/requires-recent-login": "لأمان حسابك، سجّل الدخول من جديد ثم غيّر كلمة المرور.",
    "auth/operation-not-allowed": "طريقة الدخول هذه غير مفعّلة في إعدادات Firebase.",
  };
  if (map[code]) return map[code];
  // أخطاء الدوال السحابية تحمل رسائل عربية جاهزة من الخادم.
  if (code.startsWith("functions/") && err.message && code !== "functions/internal") return err.message;
  if (code === "functions/internal") return err.message && err.message !== "internal" ? err.message : "حدث خطأ في الخادم.";
  return err?.message || "حدث خطأ غير متوقع.";
}

/**
 * يطوي بطاقات صفحة إدارية: يظهر عنوان كل بطاقة فقط، وتُفتح بالضغط (طلب صاحب المشروع: لا يُفتح شيء تلقائياً).
 * البطاقة نفسها تُنقل إلى داخل الطيّة، فتبقى مستمعاتها ومعرّفاتها. وما فتحه المدرّب يبقى مفتوحاً حين يُعاد رسم الصفحة.
 */
export function foldCards(root, selector) {
  const opened = (root._folds ||= new Set());
  root.querySelectorAll(selector).forEach((card, i) => {
    const h = card.querySelector("h1, h2");
    if (!h || card.closest(".fold-card")) return;
    const key = card.dataset.fold || card.id || `${selector}:${i}`;
    const d = document.createElement("details");
    d.className = "card fold-card";
    d.hidden = card.hidden;
    const s = document.createElement("summary");
    const b = document.createElement("h2");
    b.append(...h.childNodes);
    s.append(b);
    h.remove();
    card.classList.remove("card");
    card.before(d);
    d.append(s, card);
    d.open = opened.has(key);
    d.addEventListener("toggle", () => (d.open ? opened.add(key) : opened.delete(key)));
  });
}

export function spinner(label = "جارٍ التحميل…") {
  return `<div class="loading" role="status"><span class="spin" aria-hidden="true"></span>${esc(label)}</div>`;
}

export function progressBar(pct, label) {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="bar" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" ${
    label ? `aria-label="${esc(label)}"` : ""
  }><span style="width:${v}%"></span></div>`;
}

/** محوّل Markdown مبسّط وآمن (يهرّب HTML أولاً) لردود المدرّب. */
export function markdown(src) {
  const blocks = [];
  let text = String(src ?? "").replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, (_, code) => {
    blocks.push(`<pre dir="ltr"><code>${esc(code.replace(/\n$/, ""))}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  text = esc(text);
  const inline = (s) =>
    s
      .replace(/`([^`]+)`/g, '<code dir="ltr">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  const out = [];
  let list = null;
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of text.split("\n")) {
    const block = line.match(/^\u0000(\d+)\u0000$/);
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (block) {
      closeList();
      out.push(blocks[Number(block[1])]);
    } else if (heading) {
      closeList();
      out.push(`<h4>${inline(heading[2])}</h4>`);
    } else if (ul || ol) {
      const kind = ul ? "ul" : "ol";
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((ul || ol)[1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[Number(i)]);
}
