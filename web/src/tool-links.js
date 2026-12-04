// روابط الوصول إلى الأدوات (ديسمبر 2026: طلب صاحب المشروع): كل درس أو مهارة تذكر أداة ذكاء اصطناعي
// تعرض رابطها مباشرة، فيعرف المتدرب طريق الوصول إليها. الترتيب مهم: الأدق أولاً
// (يُحذف النص المطابق قبل فحص ما بعده، فلا تُحسب «Gemini Notebook» مرة ثانية على أنها «Gemini»).
import { esc } from "./ui.js";

export const TOOLS = [
  { name: "Gemini Notebook (NotebookLM)", url: "https://notebooklm.google.com", re: /Gemini Notebook|NotebookLM/gi },
  { name: "مستندات Google", url: "https://docs.google.com", re: /مستندات Google|Google Docs/gi },
  { name: "نماذج Google", url: "https://forms.google.com", re: /Google Forms|نماذج Google/gi },
  { name: "Gemini", url: "https://gemini.google.com", re: /Gemini/gi },
  { name: "ChatGPT", url: "https://chatgpt.com", re: /ChatGPT|\bGPTs?\b|\bDots?\b/gi },
  { name: "Microsoft Copilot", url: "https://copilot.microsoft.com", re: /Copilot/gi },
  { name: "PowerPoint على الويب", url: "https://www.office.com", re: /PowerPoint/gi },
  { name: "Microsoft Learn", url: "https://learn.microsoft.com/training", re: /Microsoft Learn/gi },
  { name: "Reading Coach", url: "https://coach.microsoft.com", re: /Reading Coach|القارئ الشامل/gi },
  { name: "Consensus", url: "https://consensus.app", re: /Consensus/gi },
  { name: "Semantic Scholar", url: "https://www.semanticscholar.org", re: /Semantic Scholar/gi },
  { name: "SciSpace", url: "https://scispace.com", re: /SciSpace/gi },
  { name: "Scite", url: "https://scite.ai", re: /Scite/gi },
  { name: "Google Scholar", url: "https://scholar.google.com", re: /Google Scholar/gi },
  { name: "MagicSchool", url: "https://www.magicschool.ai", re: /MagicSchool/gi },
  { name: "Khanmigo", url: "https://www.khanmigo.ai", re: /Khanmigo|خانميغو/gi },
  { name: "Claude", url: "https://claude.ai", re: /Claude/gi },
  { name: "Canva", url: "https://www.canva.com", re: /Canva/gi },
];

/** الأدوات المذكورة في النصوص، بترتيب ورودها في القائمة ودون تكرار. */
export function toolsIn(...texts) {
  let text = texts.flat(Infinity).filter(Boolean).join("\n");
  const found = [];
  for (const t of TOOLS) {
    t.re.lastIndex = 0;
    if (t.re.test(text)) {
      found.push(t);
      text = text.replace(t.re, " ");
    }
  }
  return found;
}

const host = (u) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

/** صندوق الروابط في صفحة الدرس أو المهارة. */
export function toolLinksHtml(tools, title = "🔗 روابط الأدوات في هذا الدرس") {
  if (!tools.length) return "";
  return `<section class="tool-links" aria-label="${esc(title)}">
    <h3>${esc(title)}</h3>
    <ul>${tools
      .map((t) => `<li><a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(t.name)}</b><span dir="ltr">${esc(host(t.url))}</span></a></li>`)
      .join("")}</ul>
    <p class="muted small">تفتح الروابط في نافذة جديدة. بعض الأدوات تحتاج حساباً، وقد تختلف ميزاتها حسب البلد ونوع الاشتراك.</p>
  </section>`;
}
