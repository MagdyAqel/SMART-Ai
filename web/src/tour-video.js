// فيديو «جولة في المنصة» (إعداد أ.د. مجدي سعيد عقل): يظهر في صفحة الدخول وفي الصفحة الرئيسية.
import { icon } from "./icons.js";
import { qualityBarHtml, sourceTag } from "./quality.js";
import { sitePath } from "./base.js";

const SRC = sitePath("/media/platform-tour/tour-video.mp4");

/** بطاقة الفيديو. open: تُعرض مفتوحة (صفحة الدخول) أو مطوية بزر (الرئيسية). */
export function tourVideoHtml({ open = false } = {}) {
  const video = `<video controls preload="none" crossorigin="anonymous" playsinline controlsList="nodownload" poster="${sitePath("/media/platform-tour/tour-poster.jpg")}" data-orig="${SRC}">
      ${sourceTag(SRC)}
      <track kind="captions" srclang="ar" label="العربية" src="${sitePath("/media/platform-tour/tour-video.ar.vtt")}" />
    </video>${qualityBarHtml(SRC)}`;
  return open
    ? `<figure class="tour-video">${video}<figcaption>🎬 جولة في المنصة (دقيقتان) · إعداد أ.د. مجدي سعيد عقل</figcaption></figure>`
    : `<details class="card tour-card"><summary>${icon("clapperboard")} <b>جولة في المنصة</b> <span class="muted small">دقيقتان: كيف تتعلّم وتسلّم مهامك وتحصل على شهادتك</span></summary>
        <figure class="tour-video">${video}<figcaption>إعداد أ.د. مجدي سعيد عقل</figcaption></figure></details>`;
}
