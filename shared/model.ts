// What a basket holds, and which changes are accepted: shared by the server (which enforces it) and the page.
// A change names a row and the fields to set; a field set to null is removed. Two people changing different fields of
// the same row both win; on the same field, the last one received wins.

export type Glyph = 'food' | 'fruit' | 'star' | 'tool' | 'paper' | 'pill' | 'bag';
export const GLYPHS: readonly Glyph[] = ['food', 'fruit', 'star', 'tool', 'paper', 'pill', 'bag'];

export interface List {
  name: string;
  pos?: number;
  gone?: 1;
}
export interface Store {
  name: string;
  glyph?: Glyph;
  color?: string;
  /** Its aisles, in the order one walks them. */
  aisles?: string[];
  pos?: number;
  gone?: 1;
}
/** What is remembered of a thing one buys: its aisle, and where it is sold (its last price there, or 0: not known). */
export interface Product {
  name: string;
  aisle?: string;
  offers?: Record<string, number>;
}
export interface Item {
  /** A Product's id. */
  product: string;
  list: string;
  qty?: string;
  note?: string;
  /** Where it comes from, in words: « Popote: Lasagna », « Home Assistant ». */
  source?: string;
  /** When it was ticked off (ISO). */
  done?: string;
  /** Taken off the list, or put away after shopping. */
  gone?: 1;
  added?: string;
}
/** A price seen; `special` when a flyer announced it, until `until` (YYYY-MM-DD). */
export interface Price {
  product: string;
  store: string;
  price: number;
  at: string;
  special?: 1;
  until?: string;
  gone?: 1;
}
export interface Kinds {
  list: List;
  store: Store;
  product: Product;
  item: Item;
  price: Price;
}
export type Kind = keyof Kinds;
export const KINDS: readonly Kind[] = ['list', 'store', 'product', 'item', 'price'];
export type Fields = Record<string, unknown>;
export interface Change {
  kind: Kind;
  id: string;
  set: Fields;
}
export interface Row {
  kind: Kind;
  id: string;
  data: Fields;
}

/** Changes sent at once, and rows a basket may hold. */
export const MAX_CHANGES = 200;
export const MAX_ROWS = 20_000;

/** A product's id: its name without case, accents, or a final plural, so that « Citrons » and « citron » are one. */
export const productId = (name: string): string =>
  name
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .map(w => (w.length > 3 && !/ss$/.test(w) ? w.replace(/[sx]$/, '') : w))
    .join(' ')
    .slice(0, 80);

const text =
  (max: number, required = false) =>
  (x: unknown): unknown => {
    if (x === null) return required ? undefined : null;
    if (typeof x !== 'string') return undefined;
    const s = x.replace(/\s+/g, ' ').trim().slice(0, max);
    return s || (required ? undefined : null);
  };
const id = (x: unknown): unknown => (typeof x === 'string' && x.length > 0 && x.length <= 80 ? x : undefined);
const flag = (x: unknown): unknown => (x === null ? null : x === 1 ? 1 : undefined);
const pos = (x: unknown): unknown => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const cash = (x: unknown): number | undefined => (typeof x === 'number' && x >= 0 && x <= 100_000 ? Math.round(x * 100) / 100 : undefined);
const date = (x: unknown): unknown =>
  x === null ? null : typeof x === 'string' && /^\d{4}-\d\d-\d\d(T[\d:.]+Z)?$/.test(x) && !Number.isNaN(Date.parse(x)) ? x : undefined;
const offers = (x: unknown): unknown => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const out: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(x).slice(0, 60)) {
    const p = v === null ? null : cash(v);
    if (p === undefined || !id(k) || k === '__proto__') return undefined;
    out[k] = p;
  }
  return out;
};
const aisles = (x: unknown): unknown =>
  Array.isArray(x) && x.every(a => typeof a === 'string')
    ? [...new Set(x.map(a => a.trim().slice(0, 60)).filter(Boolean))].slice(0, 80)
    : undefined;

/** Each kind's fields: a checker gives the value to keep, or undefined to refuse. */
const FIELDS: Record<Kind, Record<string, (x: unknown) => unknown>> = {
  list: { name: text(60, true), pos, gone: flag },
  store: {
    name: text(60, true),
    glyph: x => (GLYPHS.includes(x as Glyph) ? x : undefined),
    color: x => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined),
    aisles,
    pos,
    gone: flag,
  },
  product: { name: text(120, true), aisle: text(60), offers },
  item: { product: id, list: id, qty: text(40), note: text(300), source: text(120), done: date, gone: flag, added: date },
  price: { product: id, store: id, price: x => cash(x) || undefined, at: date, special: flag, until: date, gone: flag },
};
/** The fields a row cannot be made without. */
export const REQUIRED: Record<Kind, readonly string[]> = {
  list: ['name'],
  store: ['name'],
  product: ['name'],
  item: ['product', 'list'],
  price: ['product', 'store', 'price', 'at'],
};

/** A change as received, checked; null when it is not one (unknown kind or field, bad value). */
export function cleanChange(raw: unknown): Change | null {
  const c = raw as Partial<Change> | null;
  if (!c || typeof c !== 'object' || !KINDS.includes(c.kind as Kind) || !id(c.id)) return null;
  if (!c.set || typeof c.set !== 'object' || Array.isArray(c.set)) return null;
  const fields = FIELDS[c.kind as Kind],
    set: Fields = {};
  for (const [k, v] of Object.entries(c.set)) {
    if (!Object.hasOwn(fields, k)) return null;
    const x = fields[k]!(v);
    if (x === undefined) return null;
    set[k] = x;
  }
  return Object.keys(set).length ? { kind: c.kind as Kind, id: c.id as string, set } : null;
}

/** A row's data once a change is applied, as SQLite's json_patch does it on the server (RFC 7396). */
export function patch(data: Fields, set: Fields): Fields {
  const out: Fields = { ...data };
  for (const [k, v] of Object.entries(set)) {
    if (v === null) delete out[k];
    else if (typeof v === 'object' && !Array.isArray(v)) {
      const old = out[k];
      out[k] = patch(old && typeof old === 'object' && !Array.isArray(old) ? (old as Fields) : {}, v as Fields);
    } else out[k] = v;
  }
  return out;
}
