// «📥 احفظ المهارة للمشاهدة دون إنترنت» (اقتراح ٥، ديسمبر 2026): ينزّل فيديوهات المهارة ودروسها
// بالنسخة الخفيفة أو الصوت فقط (مع الترجمة) مرة واحدة إلى الجهاز، فتُشاهد بعدها دون استهلاك الإنترنت.
// الملفات تُحفظ في ذاكرة المتصفح (Cache Storage)، ويقدّمها عامل الخدمة (web/public/sw-media.js).
import { OFFLINE_CACHE, offlineIndex, saveOfflineIndex } from "./offline-index.js";
import { srcFor } from "./quality.js";
import { sizeOf } from "./media.js";
import { skillVideos } from "./playlist.js";
import { ar, esc, toast } from "./ui.js";

export const offlineSupported = () => "caches" in window && "serviceWorker" in navigator && import.meta.env.PROD;

const abs = (u) => new URL(u, location.href).href;
const mb = (b) => `${ar(Math.max(0.1, Math.round(b / 1e5) / 10))} م.ب`;

/** فيديوهات المهارة كلها: العامة وفيديوهات دروسها (ملفات المنصة فقط). */
function skillFiles(skill) {
  const vids = [
    ...skillVideos(skill),
    ...(skill.lessons || []).flatMap((l) => (l.media || []).filter((m) => m.type === "video" && m.url)),
  ].filter((v) => /\/media\/.+\.mp4(\?|$)/.test(v.url));
  const seen = new Set();
  return vids.filter((v) => !seen.has(v.url) && seen.add(v.url));
}

/** الحجم التقريبي لكل نسخة. */
export function skillSizes(skill) {
  const vids = skillFiles(skill);
  return {
    count: vids.length,
    lite: vids.reduce((s, v) => s + sizeOf(v.url, "lite"), 0),
    audio: vids.reduce((s, v) => s + sizeOf(v.url, "audio"), 0),
  };
}

/** ينزّل ملفاً واحداً إلى الذاكرة مع إبلاغ التقدّم بالبايت. */
async function saveFile(cache, url, onBytes) {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") || "application/octet-stream";
  const reader = res.body?.getReader();
  if (!reader) {
    const blob = await res.blob();
    onBytes(blob.size);
    await cache.put(url, new Response(blob, { headers: { "Content-Type": type } }));
    return blob.size;
  }
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    onBytes(value.length);
  }
  await cache.put(url, new Response(new Blob(chunks, { type }), { headers: { "Content-Type": type } }));
  return n;
}

export async function downloadSkill(skill, mode, onProgress) {
  const vids = skillFiles(skill);
  const files = [];
  for (const v of vids) {
    files.push(abs(srcFor(v.url, mode, true)));
    if (v.captions) files.push(abs(v.captions));
  }
  const total = skillSizes(skill)[mode] || 1;
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (est?.quota && est.quota - (est.usage || 0) < total * 1.1) throw new Error("no-space");
  navigator.storage?.persist?.().catch(() => {});
  const cache = await caches.open(OFFLINE_CACHE);
  let got = 0;
  let bytes = 0;
  for (const f of files) {
    if (await cache.match(f)) continue;
    bytes += await saveFile(cache, f, (b) => {
      got += b;
      onProgress?.(Math.min(99, Math.round((got / total) * 100)));
    });
  }
  const idx = offlineIndex();
  idx[skill.id] = { mode, files, bytes: bytes || total, at: Date.now() };
  saveOfflineIndex(idx);
  onProgress?.(100);
}

export async function removeSkill(skillId) {
  const idx = offlineIndex();
  const mine = idx[skillId]?.files || [];
  delete idx[skillId];
  // ملف مشترك مع مهارة أخرى محفوظة يبقى
  const keep = new Set(Object.values(idx).flatMap((s) => s.files || []));
  const cache = await caches.open(OFFLINE_CACHE);
  await Promise.all(mine.filter((f) => !keep.has(f)).map((f) => cache.delete(f)));
  saveOfflineIndex(idx);
}

/** بطاقة الحفظ في صفحة المهارة. */
export function offlineBoxHtml(skill) {
  if (!offlineSupported()) return "";
  const sz = skillSizes(skill);
  if (!sz.count) return "";
  const saved = offlineIndex()[skill.id];
  if (saved)
    return `<div class="offline-box saved">
      <p>✅ <b>هذه المهارة محفوظة على جهازك</b> (${saved.mode === "audio" ? "🎧 صوت فقط" : "⚡ فيديو خفيف"} · ${mb(saved.bytes)}): تُشاهد فيديوهاتها دون استهلاك الإنترنت${
        import.meta.env.BASE_URL === "/" ? "، وحتى دون اتصال بعد أن تفتح المنصة مرة واحدة" : ""
      }.</p>
      <button type="button" class="btn small" data-off="remove">🗑️ حذفها من الجهاز</button>
    </div>`;
  return `<div class="offline-box">
    <p><b>📥 احفظ المهارة للمشاهدة دون إنترنت</b><br><span class="muted small">تُنزَّل فيديوهات المهارة ودروسها (${ar(sz.count)}) مرة واحدة إلى جهازك، فلا تستهلك الإنترنت عند كل مشاهدة. نزّلها حين يتوفّر لك اتصال جيد.</span></p>
    <div class="row wrap">
      <button type="button" class="btn primary small" data-off="lite">⚡ فيديو خفيف (${mb(sz.lite)})</button>
      <button type="button" class="btn small" data-off="audio">🎧 صوت فقط (${mb(sz.audio)})</button>
    </div>
    <div class="offline-prog" hidden><span class="badge-bar"><i style="width:0%"></i></span> <span class="muted small" aria-live="polite">٠٪</span></div>
  </div>`;
}

export function bindOfflineBox(root, skill) {
  const box = root.querySelector("#offline-slot");
  if (!box) return;
  const paint = () => {
    box.innerHTML = offlineBoxHtml(skill);
  };
  paint();
  let busy = false;
  box.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-off]")?.dataset.off;
    if (!act || busy) return;
    if (act === "remove") {
      await removeSkill(skill.id).catch(() => {});
      toast("حُذفت ملفات المهارة من جهازك.", "info");
      return paint();
    }
    busy = true;
    box.querySelectorAll("[data-off]").forEach((b) => (b.disabled = true));
    const prog = box.querySelector(".offline-prog");
    prog.hidden = false;
    try {
      await downloadSkill(skill, act, (pct) => {
        prog.querySelector("i").style.width = `${pct}%`;
        prog.querySelector("[aria-live]").textContent = `${ar(pct)}٪`;
      });
      toast("✅ حُفظت المهارة على جهازك. شاهد فيديوهاتها دون إنترنت.", "success", 6000);
      // المشغّلات الحالية تتحوّل إلى الملفات المحفوظة
      window.dispatchEvent(new Event("offline-saved"));
    } catch (err) {
      toast(
        err?.message === "no-space"
          ? "لا توجد مساحة كافية في المتصفح لحفظ المهارة. جرّب «🎧 صوت فقط» أو احذف مهارة محفوظة أخرى."
          : "انقطع التنزيل. اضغط الزر مرة أخرى ليُكمل من حيث توقّف.",
        "error",
        7000,
      );
    } finally {
      busy = false;
      paint();
    }
  });
}
