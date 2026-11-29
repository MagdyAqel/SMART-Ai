// أدوات صفحة المهمة: حفظ المسودة على الجهاز تلقائياً، ولصق الجداول من ChatGPT وغيره كجدول مقروء.

// ---------- المسودة: تُحفظ على الجهاز مع كل حرف، فلا تضيع بالانتقال إلى تطبيق آخر أو إعادة تحميل الصفحة
const draftKey = (uid, key) => `smart-ai:draft:${uid}:${key}`;

export function loadDraft(uid, key) {
  try {
    return JSON.parse(localStorage.getItem(draftKey(uid, key)) || "null");
  } catch {
    return null;
  }
}

export function saveDraft(uid, key, data) {
  try {
    const empty = !Object.values(data).some((v) => v && String(v).trim() && !["text", "up", "link"].includes(v));
    if (empty) localStorage.removeItem(draftKey(uid, key));
    else localStorage.setItem(draftKey(uid, key), JSON.stringify({ ...data, at: Date.now() }));
  } catch {
    /* التخزين غير متاح (نافذة خاصة): لا حفظ */
  }
}

export function clearDraft(uid, key) {
  try {
    localStorage.removeItem(draftKey(uid, key));
  } catch {
    /* لا شيء */
  }
}

// ---------- لصق الجداول: الجدول المنسوخ من صفحة ويب يصل إلى مربع النص كلمات متتالية بلا أعمدة،
// فنحوّله إلى جدول نصي واضح (الخلايا بينها |) يقرؤه المتعلم والمصحّح الآلي.
function tableToText(table) {
  const rows = [...table.rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\s*\n\s*/g, " ").replace(/\|/g, "/").trim()));
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r) => `| ${[...r, ...Array(width - r.length).fill("")].join(" | ")} |`;
  const out = [line(rows[0]), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)];
  return out.join("\n");
}

/** نص من HTML منسوخ: الجداول بصيغة جدول نصي، وبقية المحتوى فقرات. */
export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const parts = [];
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 1 && n.tagName === "TABLE") parts.push("\n" + tableToText(n) + "\n");
      else if (n.nodeType === 1 && n.querySelector?.("table")) walk(n);
      else {
        const t = (n.nodeType === 1 ? n.innerText ?? n.textContent : n.textContent) || "";
        if (t.trim()) parts.push(t.trim());
      }
    }
  };
  // innerText يحتاج العنصر في الصفحة لحساب الأسطر
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-9999px;top:0;width:800px;white-space:pre-wrap";
  host.append(...doc.body.childNodes);
  document.body.appendChild(host);
  try {
    walk(host);
  } finally {
    host.remove();
  }
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** يفعّل لصق الجداول في مربع نص. */
export function enableTablePaste(textarea) {
  textarea?.addEventListener("paste", (e) => {
    const html = e.clipboardData?.getData("text/html");
    if (!html || !/<table/i.test(html)) return;
    e.preventDefault();
    const text = htmlToText(html);
    const { selectionStart: a, selectionEnd: b, value } = textarea;
    textarea.value = value.slice(0, a) + text + value.slice(b);
    textarea.selectionStart = textarea.selectionEnd = a + text.length;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
