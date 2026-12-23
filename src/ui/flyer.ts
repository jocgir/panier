// « Specials » (#specials): paste a flyer's lines (« Chicken 9.99 »), and see which are real ones: each price is
// compared with those seen before. Saved, they change the round at once, until the flyer ends.
import { guess } from '../../shared/guess.ts';
import { productId, type Change } from '../../shared/model.ts';
import { parseSpecial } from '../../shared/parse.ts';
import { judge, type Verdict } from '../../shared/plan.ts';
import { $, esc, toast, uid } from './dom.ts';
import { h, money, tx } from './lang.ts';
import * as S from './store.ts';
import { add, aisleName, drawStreet } from './tour.ts';

/** The prices seen for a product before a moment, oldest first. */
const before = (product: string, at: string): number[] =>
  S.prices()
    .filter(p => p.product === product && p.at < at)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(p => p.price);
const verdict = (v: Verdict): string =>
  v.kind === 'new'
    ? `<p class="v">${h('flyer.new')}</p>`
    : `<p class="v ${v.kind}">${h(`flyer.${v.kind}`, { usual: money(v.usual), lowest: money(v.lowest) })}</p>`;
const bars = (past: number[], now: number): string => {
  const all = [...past.slice(-11), now],
    top = Math.max(...all);
  return past.length
    ? `<div class="bars" role="img" aria-label="${h('flyer.past', { prices: past.slice(-11).map(money).join(', ') })}">${all.map(p => `<i style="height:${(p / top) * 100}%"></i>`).join('')}</div>`
    : '';
};
const found = (): { name: string; price: number; product: string }[] =>
  $<HTMLTextAreaElement>('#fLines')
    .value.split('\n')
    .map(parseSpecial)
    .filter(x => !!x)
    .map(x => ({ ...x, product: productId(x.name) }))
    .filter(x => x.product);

/** Flyers mostly run until Wednesday: the next one. */
const wednesday = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const flyerPage = (): string =>
  `<div class="flyer"><section><h2 class="big">${h('flyer.title')}</h2><p class="hint">${h('flyer.hint')}</p></section><div id="deals" class="deals"></div>
<form id="flyerForm" class="card"><h2>${h('flyer.add')}</h2><div class="two"><label>${h('flyer.store')}<select id="fStore"></select></label><label>${h('flyer.until')}<input id="fUntil" type="date" value="${wednesday()}"></label></div>
<label>${h('flyer.lines')}<textarea id="fLines" rows="5" placeholder="${h('flyer.linesPh')}"></textarea></label><ul id="fFound" class="found"></ul><button class="btn" id="fSave" disabled>${h('flyer.save', { n: 0 })}</button></form></div>`;

function preview(): void {
  const f = found(),
    skipped =
      $<HTMLTextAreaElement>('#fLines')
        .value.split('\n')
        .filter(l => l.trim()).length - f.length;
  const now = new Date().toISOString();
  $('#fFound').innerHTML =
    f
      .map(
        x =>
          `<li><strong>${esc(x.name)}</strong><span class="pr">${money(x.price)}</span>${verdict(judge(x.price, before(x.product, now)))}</li>`,
      )
      .join('') + (skipped ? `<li class="hint">${h('flyer.skipped', { n: skipped })}</li>` : '');
  const b = $<HTMLButtonElement>('#fSave');
  b.disabled = !f.length || !S.stores().length;
  b.textContent = tx('flyer.save', { n: f.length });
}
export function bindFlyer(): void {
  $('#fLines').addEventListener('input', preview);
  $('#flyerForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = found(),
      store = $<HTMLSelectElement>('#fStore').value,
      until = $<HTMLInputElement>('#fUntil').value,
      at = new Date().toISOString();
    if (!f.length || !store) return;
    const changes: Change[] = [],
      glyphs = new Set<string>();
    for (const x of f) {
      if (glyphs.has(x.product)) continue;
      glyphs.add(x.product);
      // The same product announced again at this store: the new line replaces the old one.
      for (const old of S.specials())
        if (old.product === x.product && old.store === store)
          changes.push({ kind: 'price', id: old.id, set: { until: null, special: null, gone: 1 } });
      const g = S.knownProduct(x.product) ? null : guess(x.name);
      // The usual price stays what it was (0: not known); the special counts only while it runs.
      const usual = S.product(x.product).offers?.[store] ?? 0;
      changes.push(
        {
          kind: 'product',
          id: x.product,
          set: {
            name: S.knownProduct(x.product) ? S.product(x.product).name : x.name,
            offers: { [store]: usual },
            ...(g ? { aisle: aisleName(g.aisle) } : {}),
          },
        },
        { kind: 'price', id: uid(), set: { product: x.product, store, price: x.price, at, special: 1, ...(until ? { until } : {}) } },
      );
    }
    for (let i = 0; i < changes.length; i += 200) S.change(changes.slice(i, i + 200));
    $<HTMLTextAreaElement>('#fLines').value = '';
    preview();
    toast(tx('flyer.saved', { n: glyphs.size }));
    scrollTo({ top: 0, behavior: 'smooth' });
  });
}
export function drawFlyer(): void {
  drawStreet();
  const sel = $<HTMLSelectElement>('#fStore'),
    was = sel.value;
  if (document.activeElement !== sel) {
    sel.innerHTML = S.stores()
      .map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`)
      .join('');
    if (was && S.storeOf(was)) sel.value = was;
  }
  const wanted = new Set(S.items().map(i => i.product));
  const all = S.specials()
    .map(p => ({ p, past: before(p.product, p.at) }))
    .map(x => ({ ...x, v: judge(x.p.price, x.past) }));
  const rank = { best: 0, good: 1, new: 2, fake: 3 };
  all.sort(
    (a, b) =>
      Number(wanted.has(b.p.product)) - Number(wanted.has(a.p.product)) ||
      rank[a.v.kind] - rank[b.v.kind] ||
      a.p.product.localeCompare(b.p.product),
  );
  $('#deals').innerHTML = all
    .map(({ p, past, v }) => {
      const on = wanted.has(p.product);
      return `<article class="card deal"><div class="t"><div><h3>${esc(S.product(p.product).name)}</h3><small>${esc(S.storeOf(p.store)?.name)}</small></div><span class="pr ${v.kind === 'fake' ? '' : 'sp'}">${money(p.price)}</span></div>${bars(past, p.price)}${verdict(v)}<div class="acts"><button type="button" class="btn ghost" data-want="${esc(p.product)}"${on ? ' disabled' : ''}>${h(on ? 'flyer.onList' : 'flyer.want')}</button><button type="button" class="more" data-nospecial="${esc(p.id)}" aria-label="${h('flyer.drop', { name: S.product(p.product).name })}">×</button></div></article>`;
    })
    .join('');
}
export function flyerClick(t: Element): boolean {
  const d = t.closest<HTMLElement>('[data-want],[data-nospecial]')?.dataset;
  if (!d) return false;
  if (d.want) add([{ name: S.product(d.want).name }], tx('flyer.source'));
  else toast(tx('flyer.dropped'), S.change([{ kind: 'price', id: d.nospecial!, set: { gone: 1 } }]));
  return true;
}
