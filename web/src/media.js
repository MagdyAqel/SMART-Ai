// عرض فيديوهات الدروس وصورها. نسمح بالتضمين (iframe) من مزوّدي فيديو معروفين فقط.
import { icon } from "./icons.js";
import { ar, esc } from "./ui.js";
import { qualityBarHtml, sourceTag } from "./quality.js";
import { rootPath } from "./base.js";
import { offlineUrl } from "./offline-index.js";
import DURATIONS from "./media-durations.json";

/** مدة فيديو من فيديوهات المنصة بالثواني (من media-durations.json، دون تحميل أي جزء منه). */
const infoOf = (url) => DURATIONS[rootPath(String(url || "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0])] || [];
export const durationOf = (url) => infoOf(url)[0] || 0;
/** حجم النسخة بالبايت: mode = lite أو audio (للحفظ دون إنترنت). */
export const sizeOf = (url, mode = "lite") => infoOf(url)[mode === "audio" ? 2 : 1] || 0;
/** ٢:١٢ */
export const fmtDur = (s) => (s ? `${ar(Math.floor(s / 60))}:${ar(Math.round(s % 60)).padStart(2, ar(0))}` : "");
/** شارة التشغيل فوق الغلاف: «▶ ٢:١٢». لا يُحمَّل الفيديو قبل الضغط عليها. */
export const playBadge = (url) => `<span class="v-badge" aria-hidden="true">▶${durationOf(url) ? ` ${fmtDur(durationOf(url))}` : ""}</span>`;

const EMBEDS = [
  // YouTube (بوضع الخصوصية المحسّن)
  {
    re: /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/,
    src: (m) => `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`,
  },
  // Vimeo، بما فيها الروابط الخاصة ذات رمز h
  {
    re: /vimeo\.com\/(?:video\/)?(\d+)(?:\/([\da-f]+))?(?:.*[?&]h=([\da-f]+))?/,
    src: (m) => `https://player.vimeo.com/video/${m[1]}${m[2] || m[3] ? `?h=${m[2] || m[3]}` : ""}`,
  },
  // Bunny Stream
  { re: /^https:\/\/(?:iframe|player)\.mediadelivery\.net\/(?:embed|play)\/(\d+)\/([\w-]+)/, src: (m) => `https://iframe.mediadelivery.net/embed/${m[1]}/${m[2]}` },
  // Cloudflare Stream
  { re: /^https:\/\/([\w-]+\.cloudflarestream\.com\/[\w-]+)\/iframe/, src: (m) => `https://${m[1]}/iframe` },
];

/** يحدد طريقة عرض الرابط: تضمين من مزوّد، أو ملف فيديو، أو صورة. */
export function resolveMedia(item) {
  const url = String(item?.url ?? "").trim();
  // ملفات الموقع نفسه (/media/...) أو روابط https، دون الروابط النسبية للبروتوكول (//)
  const local = /^\/(?!\/)/.test(url);
  if (!local && !/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) return null;
  if (item.type === "image") return { kind: "image", src: url };
  for (const e of EMBEDS) {
    const m = url.match(e.re);
    if (m) return { kind: "embed", src: e.src(m) };
  }
  return { kind: "video", src: url };
}

/** معرض «عرض عملي: خطوة بخطوة»: لقطات مرقّمة بالترتيب وتحت كل لقطة نصّها، وتُكبَّر بالضغط. */
export function renderGallery(item) {
  const list = (item?.items || []).filter((s) => /^\/(?!\/)|^https:\/\//.test(String(s.url || "")));
  if (!list.length) return "";
  return `<figure class="media steps-gallery demo-gallery">
    <h2>${icon("image")} ${esc(item.caption || "عرض عملي: خطوة بخطوة")}</h2>
    <p class="muted small">لقطات حقيقية من الأداة بالترتيب. اضغط أي لقطة لتكبيرها.</p>
    <ol>${list
      .map(
        (s, i) => `<li>
          <button type="button" class="step-shot" data-src="${esc(s.url)}" data-caption="${esc(s.caption || "")}" aria-label="تكبير: ${esc(s.caption || "")}">
            <img src="${esc(s.url)}" alt="${esc(s.caption || "")}" loading="lazy" decoding="async"
              ${s.width && s.height ? `width="${Number(s.width)}" height="${Number(s.height)}"` : ""} />
          </button>
          <p><b class="step-num">${ar(i + 1)}</b> ${esc(s.caption || "")}</p>
        </li>`,
      )
      .join("")}</ol>
  </figure>`;
}

/** نافذة تكبير اللقطات (.step-shot) في أي صفحة؛ تُنشأ إن لم تكن موجودة. */
export function bindShotViewer(root) {
  let viewer = root.querySelector(".shot-viewer");
  if (!viewer) {
    viewer = document.createElement("dialog");
    viewer.className = "shot-viewer";
    viewer.setAttribute("aria-label", "عرض اللقطة مكبّرة");
    viewer.innerHTML = `<button class="btn ghost small close" aria-label="إغلاق">✕</button><img alt="" /><p class="cap"></p>`;
    root.append(viewer);
  }
  root.querySelectorAll(".step-shot:not([data-bound])").forEach((b) => {
    b.dataset.bound = "";
    b.addEventListener("click", () => {
      viewer.querySelector("img").src = b.dataset.src;
      viewer.querySelector("img").alt = b.dataset.caption;
      viewer.querySelector(".cap").textContent = b.dataset.caption;
      viewer.showModal();
    });
  });
  if (!viewer.dataset.bound) {
    viewer.dataset.bound = "";
    viewer.addEventListener("click", () => viewer.close());
  }
}

export function renderMedia(item, { tab, next } = {}) {
  if (item?.type === "gallery") return renderGallery(item);
  const r = resolveMedia(item);
  if (!r) return "";
  const caption = item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : "";
  if (r.kind === "image") {
    return `<figure class="media"><img src="${esc(r.src)}" alt="${esc(item.caption || "")}" loading="lazy" />${caption}</figure>`;
  }
  if (r.kind === "embed") {
    return `<figure class="media"><div class="video-frame"><iframe src="${esc(r.src)}" title="${esc(
      item.caption || "فيديو الدرس",
    )}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${caption}</figure>`;
  }
  const local = (u) => typeof u === "string" && /^\/(?!\/)|^https:\/\//.test(u);
  const poster = local(item.poster) ? ` poster="${esc(item.poster)}"` : "";
  const track = local(item.captions) ? `<track kind="captions" srclang="ar" label="العربية" src="${esc(offlineUrl(item.captions))}" />` : "";
  const attrs = tab === undefined ? "" : ` data-tab="${tab}"${tab ? " hidden" : ""}`;
  const nextBtn = next
    ? `<button type="button" class="v-next btn primary small" data-next="${tab + 1}" hidden>التالي: ${esc(next)} ▶</button>`
    : "";
  return `<figure class="media"${attrs}><div class="v-wrap"><video controls preload="none" crossorigin="anonymous" controlsList="nodownload" playsinline${poster} data-orig="${esc(r.src)}">${sourceTag(r.src)}${track}</video>${playBadge(r.src)}${nextBtn}</div>${qualityBarHtml(r.src)}${caption}</figure>`;
}

/** نوع فيديو الدرس من وصفه: شرح أم عرض عملي. */
const videoTab = (m, i) => {
  const demo = /^عرض عملي/.test(m.caption || "") || /-demo\.mp4/.test(m.url || "");
  const name = demo ? "🖱️ عرض عملي" : i === 0 ? "🎬 شرح الدرس" : `🎬 فيديو ${ar(i + 1)}`;
  return { name, short: demo ? "العرض العملي" : i === 0 ? "شرح الدرس" : `الفيديو ${ar(i + 1)}` };
};

/**
 * وسائط الدرس كلها. إن كان في الدرس فيديوهان أو أكثر من ملفات المنصة: تبويبات، وفيديو واحد ظاهر في كل مرة
 * (لا يُحمَّل غيره)، ويُقترح الفيديو التالي عند انتهاء الحالي. يُفعَّل بـ bindMediaTabs.
 */
export function renderMediaList(list = []) {
  const vids = list.filter((m) => m?.type !== "gallery" && m?.type !== "image" && resolveMedia(m)?.kind === "video");
  if (vids.length < 2) return list.map((m) => renderMedia(m)).join("");
  const tabs = vids.map(videoTab);
  const group = `<section class="media-tabs-box">
    <div class="media-tabs" role="tablist" aria-label="فيديوهات الدرس">${vids
      .map(
        (m, i) => `<button type="button" role="tab" class="media-tab${i ? "" : " on"}" data-tab="${i}" aria-selected="${!i}">${tabs[i].name}${
          durationOf(m.url) ? ` <span class="mt-dur">${fmtDur(durationOf(m.url))}</span>` : ""
        }</button>`,
      )
      .join("")}</div>
    ${vids
      .map((m, i) =>
        renderMedia(m, {
          tab: i,
          next: i + 1 < vids.length ? tabs[i + 1].short : "",
        }),
      )
      .join("")}
  </section>`;
  let placed = false;
  return list
    .map((m) => {
      if (!vids.includes(m)) return renderMedia(m);
      if (placed) return "";
      placed = true;
      return group;
    })
    .join("");
}

/** يفعّل تبويبات الفيديو: التبديل يوقف الفيديو الآخر، وزر «التالي» بعد انتهاء الفيديو. */
export function bindMediaTabs(root) {
  root.querySelectorAll(".media-tabs-box:not([data-bound])").forEach((box) => {
    box.dataset.bound = "";
    const figs = [...box.querySelectorAll("figure[data-tab]")];
    const show = (i, play = false) => {
      box.querySelectorAll(".media-tab").forEach((b) => {
        const on = Number(b.dataset.tab) === i;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
      });
      figs.forEach((f) => {
        const on = Number(f.dataset.tab) === i;
        f.hidden = !on;
        const v = f.querySelector("video");
        if (!on && v && !v.paused) v.pause();
        f.querySelector(".v-next")?.setAttribute("hidden", "");
      });
      if (play) figs[i]?.querySelector("video")?.play().catch(() => {});
    };
    box.addEventListener("click", (e) => {
      const t = e.target.closest(".media-tab");
      if (t) return show(Number(t.dataset.tab));
      const n = e.target.closest("[data-next]");
      if (n) show(Number(n.dataset.next), true);
    });
    figs.forEach((f) => {
      const v = f.querySelector("video");
      const nx = f.querySelector(".v-next");
      if (v && nx) v.addEventListener("ended", () => nx.removeAttribute("hidden"));
      if (v && nx) v.addEventListener("play", () => nx.setAttribute("hidden", ""));
    });
  });
}
