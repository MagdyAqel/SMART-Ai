// الزائر: حساب يشاهد المحتوى كله (الفيديوهات والإنفوجرافيك والشروح) بكل مهاراته ودروسه مفتوحة،
// ولا يسلّم مهام ولا يدخل الاختبارات البعدية، فلا درجات له ولا شهادة. يحدّده المشرف ويغيّره متى شاء.
import { state } from "./store.js";

export const VISITOR = "visitor";
export const isVisitor = (p = state.progress) => p?.role === VISITOR;
/** الزائر الفعلي (لا المشرف، ولو كان يشاهد المنصة بعين متعلم زائر). */
export const actsAsVisitor = () => !state.isAdmin && isVisitor();
export const roleLabel = (p) => (isVisitor(p) ? "زائر" : "متدرب");

export const visitorCard = (what = "تسليم المهام") => `<section class="card notice-card visitor-card">
  <p><b>👀 حسابك حساب زائر</b></p>
  <p>تشاهد كل محتوى المنصة: الفيديوهات والإنفوجرافيك والشروح، والمهارات والدروس كلها مفتوحة لك. أما ${what} فخاص بالمتدربين.</p>
  <p class="muted small">إن أردت التدرب الكامل بالمهام والاختبارات والشهادة، فاطلب من المدرّب تحويل حسابك إلى متدرب.</p>
</section>`;
