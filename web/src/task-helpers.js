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

/** نسخة من المسودة القديمة كما كانت قبل ترتيب خاناتها (مرة واحدة، ولا تُحذف). */
export function backupDraft(uid, key, data) {
  const k = `smart-ai:draft-backup:${uid}:${key}`;
  try {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function saveDraft(uid, key, data) {
  try {
    const empty = !Object.entries(data).some(([k, v]) => k.includes(":") && v && String(v).trim() && !["text", "up", "link"].includes(v));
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

/**
 * السحب والإفلات في مربعات الرفع (اقتراح متعلمة): إفلات الملف على المربع يختاره كما لو اختير من النافذة.
 * ويُمنع إفلات الملف خارج المربعات من فتحه في المتصفح ومغادرة الصفحة (فيضيع ما كُتب).
 */
export function enableDrop(root) {
  const zones = [...root.querySelectorAll(".drop")];
  for (const zone of zones) {
    const input = zone.querySelector("input[type=file]");
    if (!input) continue;
    let depth = 0;
    zone.addEventListener("dragenter", (e) => {
      e.preventDefault();
      depth++;
      zone.classList.add("dragging");
    });
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });
    zone.addEventListener("dragleave", () => {
      if (--depth <= 0) {
        depth = 0;
        zone.classList.remove("dragging");
      }
    });
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      depth = 0;
      zone.classList.remove("dragging");
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  // خارج المربعات: لا يفتح المتصفح الملف فيغادر الصفحة
  const guard = (e) => {
    if (!root.isConnected) return window.removeEventListener("dragover", guard), window.removeEventListener("drop", guard);
    if (e.dataTransfer?.types?.includes("Files") && !e.target.closest?.(".drop")) {
      e.preventDefault();
      if (e.type === "dragover") e.dataTransfer.dropEffect = "none";
    }
  };
  window.addEventListener("dragover", guard);
  window.addEventListener("drop", guard);
}

/**
 * بطاقة الملف المختار: معاينة مصغّرة للصورة، واسم الملف وحجمه، وزر «حذف» يلغي الاختيار
 * (لمن اختار ملفاً أو صورة بالخطأ قبل التسليم). onClear يُستدعى بعد الحذف.
 */
let chipUrls = new WeakMap();
export function showFileChip(chip, input, label, onClear) {
  const f = input.files?.[0];
  const old = chipUrls.get(chip);
  if (old) URL.revokeObjectURL(old);
  chipUrls.delete(chip);
  if (!f) {
    chip.hidden = true;
    chip.replaceChildren();
    return;
  }
  chip.hidden = false;
  chip.classList.add("has-file");
  chip.replaceChildren();
  if (/^image\//.test(f.type)) {
    const url = URL.createObjectURL(f);
    chipUrls.set(chip, url);
    const img = document.createElement("img");
    img.className = "chip-thumb";
    img.alt = "معاينة الصورة المختارة";
    img.src = url;
    chip.append(img);
  }
  const name = document.createElement("span");
  name.className = "chip-name";
  name.textContent = label;
  const del = document.createElement("button");
  del.type = "button";
  del.className = "chip-del";
  del.textContent = "✕ حذف";
  del.title = "إلغاء هذا الملف واختيار غيره";
  del.addEventListener("click", () => {
    input.value = "";
    showFileChip(chip, input, "", onClear);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    onClear?.();
  });
  chip.append(name, del);
}
