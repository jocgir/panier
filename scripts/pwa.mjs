// What makes Panier installable, read by scripts/build.mjs and by the icon script:
//   node node_modules/descaps-common/scripts/pwa-icons.mjs scripts/pwa.mjs public/icons
import { readFileSync } from 'node:fs';
import { LANGS } from 'descaps-common/pwa/build';

export const icon = {
  background: '#ffd02e',
  glyph:
    '<path d="M20 28C20 8 44 8 44 28" fill="none" stroke="#2b1b33" stroke-width="5"/><path d="M10 27h44l-6 26H16z" fill="#d42a1e"/><path d="M13 36h38M15 45h34M26 27l3 26M38 27l-3 26" stroke="#ffd02e" stroke-width="2.6"/>',
};
const cat = l => JSON.parse(readFileSync(new URL(`../locales/ui/${l}.json`, import.meta.url), 'utf8'));
const text = c => ({ name: c['layout.appName'], short_name: c['layout.appName'], description: c['layout.description'] });
const fr = text(cat('fr')),
  en = text(cat('en'));
export const app = {
  id: 'panier',
  themeColor: '#ffd02e',
  backgroundColor: '#fffdf5',
  // Without a catalog of its own yet, a language reads English.
  texts: Object.fromEntries(LANGS.map(l => [l, l === 'fr' ? fr : en])),
};
