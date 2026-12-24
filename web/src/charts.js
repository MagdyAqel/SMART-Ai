// رسوم المدرّب: أعمدة أفقية ورأسية بسلسلة واحدة ولون واحد، والقيمة تظهر عند المرور أو التركيز.
import { ar, esc } from "./ui.js";

/** أعمدة أفقية: تسمية، شريط، قيمة. */
export function hbars(items, unit = "") {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<ul class="chart hbars" role="list">${items
    .map(
      (x) => `<li tabindex="0" aria-label="${esc(x.label)}: ${ar(x.value)} ${esc(unit)}">
        <span class="lbl">${esc(x.label)}</span>
        <span class="track"><span class="fill" style="inline-size:${(x.value / max) * 100}%"></span></span>
        <span class="val">${ar(x.value)}</span>
        <span class="tip" role="tooltip">${esc(x.label)}<b>${ar(x.value)} ${esc(unit)}</b></span>
      </li>`,
    )
    .join("")}</ul>`;
}

/** أعمدة رأسية (زمن أو فئات مرتّبة)، بتسميات محور مختارة. */
export function vbars(items, unit = "", every = 1) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<div class="chart vbars" role="list" style="--n:${items.length}">${items
    .map(
      (x, i) => `<div class="col" role="listitem" tabindex="0" aria-label="${esc(x.label)}: ${ar(x.value)} ${esc(unit)}">
        <span class="fill" style="block-size:${x.value ? Math.max(2, (x.value / max) * 100) : 0}%"></span>
        <span class="x">${(i % every === 0 && items.length - 1 - i >= every / 2) || i === items.length - 1 ? esc(x.short ?? x.label) : ""}</span>
        <span class="tip" role="tooltip">${esc(x.label)}<b>${ar(x.value)} ${esc(unit)}</b></span>
      </div>`,
    )
    .join("")}</div>`;
}
