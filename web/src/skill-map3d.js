// خريطة المهارات المجسّمة: منصّات على طريق صاعد. الارتفاع يدل على الحالة:
//   مجتازة: متوسطة ومضيئة · الحالية: الأعلى وتنبض · مقفلة أو قريباً: منخفضة وداكنة.
// المواضع تُحسب من عرض الصفحة: على الشاشات العريضة يبدأ الطريق من أسفل اليمين ويصعد،
// وعلى الهاتف يبدأ من الأعلى حتى تظهر المهارة الأولى دون تمرير.
import { ar, esc, toast } from "./ui.js";

const FIG = 156; // ارتفاع الشكل (المنصّة والبطاقة الواقفة)
const LABEL = 88; // ارتفاع العنوان تحته (سطران)، ويزيد سطراً في الأعمدة الضيقة
const FOOT = 20; // مركز قاعدة المنصّة فوق أسفل الشكل

const cols = (w) => (w >= 940 ? 6 : w >= 560 ? 4 : w >= 440 ? 3 : 2);

export function mapHtml(nodes) {
  return `<div class="map3d">
    <svg class="m3-road" aria-hidden="true"><path class="r-edge"/><path class="r-top"/><path class="r-fill"/><path class="r-dash"/></svg>
    <ol class="m3-list">${nodes
      .map((n) => {
        const tag = n.href ? "a" : "button";
        const attrs = n.href ? `href="${n.href}"` : `type="button" data-why="${esc(n.note)}"`;
        return `<li class="m3-node ${n.state}${n.current ? " current" : ""}">
          <${tag} class="m3-hit" ${attrs} data-tilt ${n.current ? 'aria-current="step"' : ""}>
            <span class="m3-fig" aria-hidden="true">
              <span class="m3-ped"></span>
              <span class="m3-card"><span class="m3-face">${n.cover ? `<img src="${esc(n.cover)}" alt="" loading="lazy" />` : `<i>${esc(n.icon)}</i>`}</span><b class="m3-num">${n.mark}</b></span>
              ${n.current ? '<span class="m3-here">أنت هنا</span>' : ""}
            </span>
            <span class="m3-label"><small>المهارة ${ar(n.num)}</small><b>${esc(n.title)}</b><span class="m3-state">${n.label}</span><span class="sr-only">${esc(n.note)}</span></span>
          </${tag}>
        </li>`;
      })
      .join("")}</ol>
  </div>`;
}

/** يوزّع المنصّات ويرسم الطريق، ويعيد ذلك عند تغيّر العرض. تُعيد دالة إيقاف. */
export function mountMap(root) {
  const map = root.querySelector(".map3d");
  if (!map) return () => {};
  const items = [...map.querySelectorAll(".m3-node")];
  const svg = map.querySelector(".m3-road");
  // آخر منصّة بلغها المتدرب: يُلوَّن الطريق حتى عندها
  const cur = items.findIndex((n) => n.classList.contains("current"));
  const reach = cur >= 0 ? cur : items.findLastIndex((n) => n.classList.contains("passed"));
  let last = 0;

  const layout = () => {
    const w = map.clientWidth;
    if (!w || w === last) return;
    last = w;
    const c = cols(w);
    const rows = Math.ceil(items.length / c);
    const up = c > 3; // صاعد على الشاشات العريضة
    const slope = up ? 13 : 0;
    const cell = w / c;
    const lines = cell < 170 ? 3 : 2;
    const rowH = FIG + LABEL + (lines - 2) * 20 + slope * (c - 1) + (up ? 4 : 10);
    map.style.setProperty("--cell", `${cell}px`);
    map.style.setProperty("--lines", String(lines));
    map.style.height = `${rows * rowH + 6}px`;
    const pts = items.map((n, i) => {
      const row = Math.floor(i / c);
      const k = i % c;
      const col = row % 2 ? c - 1 - k : k; // المسار متعرّج: كل صف يبدأ من حيث انتهى سابقه
      const x = w - (col + 0.5) * cell; // من اليمين
      const top = up ? (rows - 1 - row) * rowH + (c - 1 - k) * slope : row * rowH;
      n.style.left = `${x}px`;
      n.style.top = `${top}px`;
      n.style.zIndex = String(10 + Math.round(top / 10));
      return { x, y: top + FIG - FOOT, row };
    });
    const seg = (a, b) => {
      if (a.row === b.row) return `L${b.x} ${b.y}`;
      const out = a.x > w / 2 ? 1 : -1; // انعطاف إلى الخارج بين الصفّين
      const bx = a.x + out * (cell / 2 + 3) / 0.75; // أقصى امتداد للمنحنى ثلاثة أرباع البعد: يمر بجانب العنوان لا خلفه
      return `C${bx} ${a.y} ${bx} ${b.y} ${b.x} ${b.y}`;
    };
    const d = (n) => pts.slice(0, n).reduce((s, p, i) => s + (i ? seg(pts[i - 1], p) : `M${p.x} ${p.y}`), "");
    const all = d(pts.length);
    svg.querySelector(".r-edge").setAttribute("d", all);
    svg.querySelector(".r-top").setAttribute("d", all);
    svg.querySelector(".r-dash").setAttribute("d", all);
    svg.querySelector(".r-fill").setAttribute("d", reach > 0 ? d(reach + 1) : "");
  };
  layout();
  const ro = new ResizeObserver(layout);
  ro.observe(map);
  map.addEventListener("click", (e) => {
    const b = e.target.closest("[data-why]");
    if (b) toast(b.dataset.why, "info", 6000);
  });
  return () => ro.disconnect();
}
