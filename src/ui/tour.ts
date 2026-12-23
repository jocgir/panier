// The home page, « the round »: the street, what to add, how many stops to make, and what to buy at each. And a
// store's page (#store=…): everything sold there, whatever the list, in the order of its aisles.
import { guess } from '../../shared/guess.ts';
import { productId, type Change, type Fields } from '../../shared/model.ts';
import { parseLines, type Wanted } from '../../shared/parse.ts';
import { plan, type Need, type Plan } from '../../shared/plan.ts';
import { COLORS, shop, street } from './art.ts';
import { $, dialog, esc, toast, uid } from './dom.ts';
import { grip, onSort } from './drag.ts';
import { compare, h, money, tx, type MessageKey } from './lang.ts';
import * as S from './store.ts';

/** This device's choices: at most how many stops, and which list is shown ('' for all). */
export const choice = (() => {
  const get = (k: string, d: string): string => {
    try {
      return localStorage.getItem('panier.ui.' + k) ?? d;
    } catch {
      return d;
    }
  };
  const c = { max: Number(get('max', '3')) || 3, list: get('list', '') };
  return {
    get max() {
      return c.max;
    },
    get list() {
      return S.lists().some(l => l.id === c.list) ? c.list : '';
    },
    set(k: 'max' | 'list', v: string) {
      if (k === 'max') c.max = Number(v);
      else c.list = v;
      try {
        localStorage.setItem('panier.ui.' + k, v);
      } catch {}
    },
  };
})();
type It = S.Held<'item'>;
const active = (): It[] => S.items().filter(i => !choice.list || i.list === choice.list);
const listName = (id: string): string => S.lists().find(l => l.id === id)?.name ?? '';
export const aisleName = (a: string): string => tx(`aisle.${a}` as MessageKey);

interface Round {
  its: It[];
  offers: Record<string, Record<string, number>>;
  p: Plan;
  all: Plan[];
  /** Items sold nowhere we know: to sort. */
  unsorted: It[];
}
function round(): Round {
  const its = active(),
    running = S.specials(),
    ids = S.stores().map(s => s.id);
  const offers = Object.fromEntries(its.map(i => [i.id, S.offersOf(i.product, running)]));
  const needs: Need[] = its.filter(i => Object.keys(offers[i.id]!).length).map(i => ({ id: i.id, offers: offers[i.id]! }));
  const used = ids.filter(s => needs.some(n => s in n.offers));
  const all = Array.from({ length: Math.min(5, used.length) }, (_, k) => plan(needs, ids, k + 1));
  // One more stop that changes nothing is not offered.
  while (all.length > 1 && JSON.stringify(all.at(-1)) === JSON.stringify(all.at(-2))) all.pop();
  return {
    its,
    offers,
    all,
    p: all[Math.min(choice.max, all.length) - 1] ?? { at: {}, missing: [], cost: 0, unpriced: 0 },
    unsorted: its.filter(i => !Object.keys(offers[i.id]!).length),
  };
}

let carAt = 0;
/** The street at the top of the page, and the title beside it. */
export function drawStreet(here = ''): void {
  const box = document.getElementById('street');
  if (!box) return;
  const r = round(),
    left = r.its.filter(i => !i.done).length,
    st = S.stores();
  const stops = st.filter(s => r.p.at[s.id]?.length);
  const open = (id: string): number => (r.p.at[id] ?? []).filter(i => !S.item(i)?.done).length;
  $('#title').textContent = !r.its.length
    ? tx('tour.empty')
    : left
      ? tx('tour.title', { stops: stops.filter(s => open(s.id)).length, items: left })
      : tx('tour.done');
  $('#sub').textContent = r.p.cost ? tx(r.p.unpriced ? 'tour.costSome' : 'tour.cost', { cost: money(r.p.cost), n: r.p.unpriced }) : '';
  const shops = st.map(s => {
    const n = r.p.at[s.id]?.length ?? 0,
      o = open(s.id),
      g = s.glyph ?? 'bag';
    return `<a href="#store=${esc(s.id)}" class="${n || s.id === here ? '' : 'off'}" aria-label="${h('tour.shop', { name: s.name, n: o })}">${n ? `<span class="n${o ? '' : ' ok'}">${o || '✓'}</span>` : ''}<b>${esc(s.name)}</b>${shop(g, s.color ?? COLORS[g])}</a>`;
  });
  const next = here || stops.find(s => open(s.id))?.id;
  const at = next ? st.findIndex(s => s.id === next) + 1 : 0;
  const x = box.querySelector('.road')?.scrollLeft ?? 0;
  box.innerHTML = street(shops, Math.min(carAt, st.length));
  const road = $('.road', box);
  road.scrollLeft = x;
  // Drawn where the car was, then it drives.
  if (at !== carAt)
    setTimeout(() => {
      box.querySelector<HTMLElement>('.lane')?.style.setProperty('--at', String(at));
      road.scrollTo({ left: (road.scrollWidth / (st.length + 1)) * (at + 0.5) - road.clientWidth / 2, behavior: 'smooth' });
    }, 30);
  carAt = at;
}

/** A line of a list. `where`: the store whose price is shown. */
function line(i: It, offers: Record<string, number>, where: string, extra = ''): string {
  const p = S.product(i.product),
    price = where ? offers[where] : 0,
    special = !!price && S.specials().some(x => x.product === i.product && x.store === where);
  const about = [choice.list ? '' : listName(i.list), i.note, i.source, extra].filter(Boolean).join(' · ');
  return `<li class="it${i.done ? ' done' : ''}"><label><input type="checkbox" data-tick="${esc(i.id)}"${i.done ? ' checked' : ''}><span><strong>${esc(p.name)}</strong>${i.qty ? ` <em>${esc(i.qty)}</em>` : ''}${about ? `<small>${esc(about)}</small>` : ''}</span></label>${price ? `<span class="pr${special ? ' sp' : ''}">${money(price)}</span>` : ''}<button type="button" class="more" data-edit="${esc(i.id)}" aria-label="${h('item.edit', { name: p.name })}">⋯</button></li>`;
}

export function drawTour(): void {
  drawStreet();
  const el = document.getElementById('plan');
  if (!el) return;
  const r = round(),
    n = r.all.length,
    max = Math.min(choice.max, n);
  $('#known').innerHTML = S.products()
    .map(p => p.name)
    .sort(compare)
    .slice(0, 500)
    .map(x => `<option value="${esc(x)}">`)
    .join('');
  let html = '';
  if (n > 1) {
    const stops = (p: Plan): number => Object.keys(p.at).length;
    const full = r.all.find(p => !p.missing.length);
    const why = r.p.missing.length
      ? tx('tour.waiting', { n: r.p.missing.length })
      : full && full.cost - r.p.cost > 0.004 && !r.p.unpriced
        ? tx('tour.saves', { n: stops(r.p) - stops(full), money: money(full.cost - r.p.cost) })
        : stops(r.p) < choice.max
          ? tx('tour.enough', { n: stops(r.p) })
          : '';
    html += `<h2 class="q">${h('tour.stops')}</h2><div class="stops" style="--k:${n}">${r.all
      .map(
        (p, k) =>
          `<button type="button" data-max="${k + 1}" aria-pressed="${max === k + 1}"><b>${k + 1}</b>${p.cost ? `<span>${money(Math.round(p.cost)).replace(/[.,]\d\d/, '')}</span>` : ''}<span>${p.missing.length ? h('tour.nWaiting', { n: p.missing.length }) : h('tour.complete')}</span></button>`,
      )
      .join('')}</div>${why ? `<p class="why">${esc(why)}</p>` : ''}`;
  }
  const ls = S.lists();
  if (ls.length > 1)
    html += `<div class="chips"><button type="button" data-list="" aria-pressed="${!choice.list}">${h('tour.allLists')}</button>${ls.map(l => `<button type="button" data-list="${esc(l.id)}" aria-pressed="${choice.list === l.id}">${esc(l.name)}</button>`).join('')}</div>`;
  const byId = new Map(r.its.map(i => [i.id, i]));
  const block = (title: string, color: string, ids: string[], where: string, link = '', extra?: (i: It) => string): string =>
    `<section style="--c:${esc(color)}"><div class="sh"><h2>${esc(title)}</h2>${link}</div><ul>${ids.map(id => line(byId.get(id)!, r.offers[id] ?? {}, where, extra?.(byId.get(id)!))).join('')}</ul></section>`;
  const st = S.stores();
  html += '<div class="cols">';
  if (r.unsorted.length)
    html += `<section class="sort" style="--c:var(--red)"><div class="sh"><h2>${h('tour.toSort')}</h2></div><p class="hint">${h('tour.toSortHint')}</p><ul>${r.unsorted
      .map(
        i =>
          line(i, {}, '') +
          `<li class="where">${st.map(s => `<button type="button" data-sell="${esc(i.product)}" data-at="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</li>`,
      )
      .join('')}</ul></section>`;
  for (const s of st)
    if (r.p.at[s.id])
      html += block(
        s.name,
        s.color ?? COLORS[s.glyph ?? 'bag'],
        r.p.at[s.id]!,
        s.id,
        `<a href="#store=${esc(s.id)}">${h('tour.here')}</a>`,
      );
  if (r.p.missing.length)
    html += block(tx('tour.later'), 'var(--soft)', r.p.missing, '', '', i =>
      tx('tour.soldAt', {
        stores: Object.keys(r.offers[i.id]!)
          .map(x => S.storeOf(x)?.name)
          .join(', '),
      }),
    );
  html += '</div>';
  if (r.its.some(i => i.done))
    html += `<p class="end"><button type="button" class="btn" data-tidy>${h('tour.tidy', { n: r.its.filter(i => i.done).length })}</button></p>`;
  if (!r.its.length) html += `<p class="hint">${h('tour.emptyHint')}</p>`;
  el.innerHTML = html;
}

export function drawStore(id: string): void {
  const s = S.storeOf(id),
    el = $('#plan');
  if (!s) {
    location.hash = '';
    return;
  }
  drawStreet(id);
  const r = round(),
    here = r.its.filter(i => id in r.offers[i.id]!),
    none = tx('store.noAisle');
  const aisle = (i: It): string => S.product(i.product).aisle ?? '';
  const order = s.aisles ?? [],
    rank = (a: string): number => (a ? order.indexOf(a) + 1 || order.length + 1 : order.length + 2);
  const names = [...new Set(here.map(aisle))].sort((a, b) => rank(a) - rank(b) || compare(a, b));
  el.innerHTML = `<p><a href="#">${h('store.back')}</a></p><h2 class="big">${esc(s.name)}</h2><p class="hint">${h(here.length ? 'store.hint' : 'store.empty')}</p><div data-sort="aisles:${esc(id)}">${names
    .map(
      a =>
        `<section class="aisle" ${a ? `data-key="${esc(a)}"` : ''} style="--c:${esc(s.color ?? COLORS[s.glyph ?? 'bag'])}"><div class="sh">${a ? grip(tx('common.move', { name: a })) : ''}<h3>${esc(a || none)}</h3></div><ul>${here
          .filter(i => aisle(i) === a)
          .map(i => {
            const other = S.stores().find(o => o.id !== id && r.p.at[o.id]?.includes(i.id));
            const price = other && r.offers[i.id]![other.id];
            return line(
              i,
              r.offers[i.id]!,
              id,
              other ? tx('store.planned', { name: other.name }) + (price ? `, ${money(price)}` : '') : '',
            );
          })
          .join('')}</ul></section>`,
    )
    .join(
      '',
    )}</div>${here.some(i => i.done) ? `<p class="end"><button type="button" class="btn" data-tidy>${h('tour.tidy', { n: here.filter(i => i.done).length })}</button></p>` : ''}`;
}
onSort('aisles', (keys, name) => {
  const id = name.slice('aisles:'.length),
    before = S.storeOf(id)?.aisles ?? [];
  // The aisles with nothing to buy today keep their place after the one they followed.
  const out = [...keys];
  before.forEach((a, i) => {
    if (out.includes(a)) return;
    const prev = before
      .slice(0, i)
      .reverse()
      .find(x => out.includes(x));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, a);
  });
  S.change([{ kind: 'store', id, set: { aisles: out } }]);
});

/** Adds what was typed, pasted, or chosen; what is already there is not added twice. */
export function add(wanted: Wanted[], source = ''): void {
  const changes: Change[] = [],
    waiting = new Map(S.items().map(i => [i.product, i])),
    list = choice.list || S.lists()[0]?.id;
  if (!list) return;
  // A millisecond apart, so that a pasted list keeps its order.
  const start = Date.now();
  let fresh = 0,
    last = '';
  for (const w of wanted) {
    const product = productId(w.name);
    if (!product) continue;
    last = S.knownProduct(product) ? S.product(product).name : w.name;
    const old = waiting.get(product);
    if (old) {
      const set: Fields = { ...(old.done ? { done: null } : {}), ...(w.qty ? { qty: w.qty } : {}) };
      if (Object.keys(set).length) changes.push({ kind: 'item', id: old.id, set });
      if (old.done) fresh++;
      continue;
    }
    if (!S.knownProduct(product)) {
      const g = guess(w.name);
      const offers = Object.fromEntries(
        S.stores()
          .filter(s => g?.glyphs.includes(s.glyph ?? 'bag'))
          .map(s => [s.id, 0]),
      );
      changes.push({ kind: 'product', id: product, set: { name: w.name, offers, ...(g ? { aisle: aisleName(g.aisle) } : {}) } });
    }
    const set: Fields = {
      product,
      list,
      added: new Date(start + changes.length).toISOString(),
      ...(w.qty ? { qty: w.qty } : {}),
      ...(source ? { source } : {}),
    };
    changes.push({ kind: 'item', id: uid(), set });
    waiting.set(product, { id: '', product, list });
    fresh++;
  }
  const undo = changes.length ? S.change(changes) : undefined;
  if (last)
    toast(
      fresh ? (fresh > 1 ? tx('item.addedMany', { n: fresh }) : tx('item.added', { name: last })) : tx('item.already', { name: last }),
      undo,
    );
}

/** The details of an item: its quantity, its note, its list; and of its product: its aisle, where it is sold, for how much. */
function edit(id: string): void {
  const i = S.item(id);
  if (!i) return;
  const p = S.product(i.product),
    aisles = [...new Set([...S.stores().flatMap(s => s.aisles ?? []), ...S.products().map(x => x.aisle ?? '')])]
      .filter(Boolean)
      .sort(compare);
  const d = dialog(`<form method="dialog" id="itemForm"><h2>${esc(p.name)}</h2>
<div class="two"><label>${h('item.qty')}<input id="iQty" maxlength="40" value="${esc(i.qty)}"></label><label>${h('item.list')}<select id="iList">${S.lists()
    .map(l => `<option value="${esc(l.id)}"${l.id === i.list ? ' selected' : ''}>${esc(l.name)}</option>`)
    .join('')}</select></label></div>
<label>${h('item.note')}<input id="iNote" maxlength="300" value="${esc(i.note)}" placeholder="${h('item.notePh')}"></label>
<label>${h('item.aisle')}<input id="iAisle" maxlength="60" list="aisles" value="${esc(p.aisle)}"><datalist id="aisles">${aisles.map(a => `<option value="${esc(a)}">`).join('')}</datalist></label>
<fieldset><legend>${h('item.where')}</legend>${S.stores()
    .map(s => {
      const o = p.offers?.[s.id];
      return `<div class="offer"><label class="chk"><input type="checkbox" data-s="${esc(s.id)}"${o === undefined ? '' : ' checked'}>${esc(s.name)}</label><input inputmode="decimal" data-p="${esc(s.id)}" value="${o ? o.toFixed(2).replace('.', tx('common.decimal')) : ''}" placeholder="${h('item.price')}" aria-label="${h('item.priceAt', { name: s.name })}"></div>`;
    })
    .join('')}</fieldset>
<div class="acts"><button type="button" class="btn ghost" data-remove>${h('item.remove')}</button><button type="button" class="btn ghost" data-close>${h('common.cancel')}</button><button class="btn">${h('common.save')}</button></div></form>`);
  d.addEventListener('input', e => {
    const at = (e.target as HTMLElement).dataset.p;
    if (at && (e.target as HTMLInputElement).value) $<HTMLInputElement>(`[data-s="${CSS.escape(at)}"]`, d).checked = true;
  });
  $('[data-remove]', d).addEventListener('click', () => {
    d.close();
    toast(tx('item.removed', { name: p.name }), S.change([{ kind: 'item', id, set: { gone: 1 } }]));
  });
  $('#itemForm', d).addEventListener('submit', () => {
    const val = (s: string): string => $<HTMLInputElement>(s, d).value.trim();
    const offers: Fields = {},
      seen: Change[] = [];
    for (const s of S.stores()) {
      const on = $<HTMLInputElement>(`[data-s="${CSS.escape(s.id)}"]`, d).checked,
        n =
          Number(
            val(`[data-p="${CSS.escape(s.id)}"]`)
              .replace(',', '.')
              .replace(/[^\d.]/g, ''),
          ) || 0;
      offers[s.id] = on ? n : null;
      if (on && n && n !== p.offers?.[s.id])
        seen.push({ kind: 'price', id: uid(), set: { product: i.product, store: s.id, price: n, at: new Date().toISOString() } });
    }
    const changes: Change[] = [
      { kind: 'item', id, set: { qty: val('#iQty') || null, note: val('#iNote') || null, list: val('#iList') } },
      { kind: 'product', id: i.product, set: { aisle: val('#iAisle') || null, offers } },
      ...seen,
    ];
    toast(tx('common.saved'), S.change(changes));
  });
}

/** The clicks of both pages. True when it was one of theirs. */
export function tourClick(t: Element): boolean {
  const b = t.closest<HTMLElement>('[data-max],[data-list],[data-edit],[data-sell],[data-tidy]');
  if (!b) return false;
  const d = b.dataset;
  if (d.max) {
    choice.set('max', d.max);
    drawTour();
    $(`[data-max="${d.max}"]`)?.focus();
  } else if (d.list !== undefined) {
    choice.set('list', d.list);
    drawTour();
    $(`[data-list="${CSS.escape(d.list)}"]`)?.focus();
  } else if (d.edit) edit(d.edit);
  else if (d.sell) S.change([{ kind: 'product', id: d.sell, set: { offers: { [d.at!]: 0 } } }]);
  else {
    const store = new URLSearchParams(location.hash.slice(1)).get('store');
    const away = active().filter(i => i.done && (!store || store in S.offersOf(i.product)));
    toast(tx('tour.tidied', { n: away.length }), S.change(away.map(i => ({ kind: 'item', id: i.id, set: { gone: 1 } }))));
  }
  return true;
}
export function tick(box: HTMLInputElement): void {
  const id = box.dataset.tick!;
  S.change([{ kind: 'item', id, set: { done: box.checked ? new Date().toISOString() : null } }]);
  document.querySelector<HTMLElement>(`[data-tick="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
export function bindAdd(): void {
  const q = $<HTMLInputElement>('#q');
  $('#add').addEventListener('submit', e => {
    e.preventDefault();
    const w = parseLines(q.value);
    if (!w.length) return;
    q.value = '';
    add(w);
    q.focus();
  });
  // A pasted list (a recipe's ingredients, a message) adds each of its lines.
  q.addEventListener('paste', e => {
    const text = e.clipboardData?.getData('text') ?? '';
    const w = parseLines(text);
    if (!/\n/.test(text.trim()) || w.length < 2) return;
    e.preventDefault();
    add(w);
  });
}
