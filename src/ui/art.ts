// The drawings: the basket, the street with its shops, the car.
import type { Glyph } from '../../shared/model.ts';

export const LOGO =
  '<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d="M8 14C8 1 24 1 24 14" fill="none" stroke="#2b1b33" stroke-width="3"/><path d="M2 13h28l-4 16H6z" fill="#d42a1e"/><path d="M4 19h24M5 24h22M11 13l2 16M21 13l-2 16" stroke="#ffd02e" stroke-width="1.8"/></svg>';
export const COLORS: Record<Glyph, string> = {
  food: '#e0452f',
  fruit: '#2f9e58',
  star: '#2c6fd1',
  tool: '#e07b12',
  paper: '#8a4fc4',
  pill: '#0f8f94',
  bag: '#b8407f',
};
const SIGNS: Record<Glyph, string> = {
  fruit:
    '<circle cx="38" cy="34" r="8" fill="#d42a1e"/><circle cx="51" cy="34" r="8" fill="#ff9d2e"/><circle cx="64" cy="34" r="8" fill="#b8e08a"/>',
  food: '<path d="M36 41c0-14 28-14 28 0z" fill="#ffd02e"/><path d="M33 41h34" stroke="#fff" stroke-width="4"/>',
  star: '<path d="M50 23l4 8 9 1-7 6 2 9-8-4-8 4 2-9-7-6 9-1z" fill="#ffd02e"/>',
  tool: '<path d="M37 27h24v8H37z" fill="#eee"/><path d="M47 35h5v14h-5z" fill="#7a4a1c"/>',
  paper: '<path d="M40 24h20v23H40z" fill="#fff"/><path d="M44 30h12M44 35h12M44 40h8" stroke="#8a4fc4" stroke-width="2"/>',
  pill: '<path d="M46 24h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill="#fff"/>',
  bag: '<path d="M38 31h24l3 17H35z" fill="#fff"/><path d="M44 33v-4c0-7 12-7 12 0v4" fill="none" stroke="#fff" stroke-width="3"/>',
};
const TOP: Record<Glyph, number> = { fruit: 18, food: 12, star: 4, tool: 14, paper: 10, pill: 16, bag: 8 };
export const shop = (g: Glyph, c: string): string => {
  const y = TOP[g];
  const awning = [0, 1, 2, 3, 4, 5]
    .map(j => `<path d="M${4 + j * 15.4} 53h15.4v11a7.7 7.7 0 0 1-15.4 0z" fill="${j % 2 ? c : '#fff'}" stroke="#0002"/>`)
    .join('');
  return `<svg viewBox="0 0 100 110" aria-hidden="true"><path d="M8 ${y}h84v110H8z" fill="${c}"/><path d="M78 ${y}h14v110H78z" fill="#0002"/>${SIGNS[g]}<path d="M16 66h38v28H16z" fill="#dff3ff"/><path d="M16 66h20L16 86z" fill="#fff9"/><path d="M61 66h22v44H61z" fill="#2b1b33"/><circle cx="66" cy="90" r="2" fill="#ffd02e"/>${awning}</svg>`;
};
export const HOUSE =
  '<svg viewBox="0 0 100 110" aria-hidden="true"><path d="M16 54h68v56H16z" fill="#fff"/><path d="M70 54h14v56H70z" fill="#0001"/><path d="M4 58L50 16l46 42z" fill="#7a3f8c"/><path d="M42 78h18v32H42z" fill="#d42a1e"/><path d="M22 68h14v14H22zM66 68h12v14H66z" fill="#ffe99a"/></svg>';
export const CAR =
  '<svg id="car" viewBox="0 0 58 34" aria-hidden="true"><path d="M3 26V17l10-3 7-10h18l9 10 8 3v9z" fill="#d42a1e"/><path d="M17 14l5-7h7v7zM32 7h5l6 7H32z" fill="#dff3ff"/><path d="M19 4h19V1H19z" fill="#b57a36"/><circle cx="15" cy="27" r="6" fill="#111"/><circle cx="43" cy="27" r="6" fill="#111"/><circle cx="15" cy="27" r="2.5" fill="#ddd"/><circle cx="43" cy="27" r="2.5" fill="#ddd"/></svg>';
/** A street: the house, then what stands along the road; the car waits at the n-th place (0: the house). */
export const street = (shops: string[], at: number): string =>
  `<div class="road"><div class="lane" style="--n:${shops.length + 1};--at:${at}"><div class="shops"><div>${HOUSE}</div>${shops.join('')}</div><div class="asphalt">${CAR}</div></div></div>`;
