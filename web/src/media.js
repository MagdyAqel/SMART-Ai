// عرض فيديوهات الدروس وصورها. نسمح بالتضمين (iframe) من مزوّدي فيديو معروفين فقط.
import { ar, esc } from "./ui.js";
import { qualityBarHtml, sourceTag } from "./quality.js";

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
  const list = (item?.items || []).filter((s) => /^\/(?!\/)/.test(String(s.url || "")));
  if (!list.length) return "";
  return `<figure class="media steps-gallery demo-gallery">
    <h2>🖼️ ${esc(item.caption || "عرض عملي: خطوة بخطوة")}</h2>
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

export function renderMedia(item) {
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
  const track = local(item.captions) ? `<track kind="captions" srclang="ar" label="العربية" src="${esc(item.captions)}" />` : "";
  return `<figure class="media"><video controls preload="metadata" controlsList="nodownload" playsinline${poster} data-orig="${esc(r.src)}">${sourceTag(r.src)}${track}</video>${qualityBarHtml(r.src)}${caption}</figure>`;
}
