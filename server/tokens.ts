// The small API for other tools (Home Assistant, Siri Shortcuts, the other apps of descaps.ca): /api/v1, with a
// personal token (Authorization: Bearer …) that opens one basket. A token is shown once and can be revoked; it stops
// working when its account loses the basket.
import type { TokenView } from '../shared/api.ts';
import { guess } from '../shared/guess.ts';
import { productId, type Change, type Item, type List, type Product, type Store } from '../shared/model.ts';
import { parseLines, type Wanted } from '../shared/parse.ts';
import { apply, rowsAfter, useBasket } from './baskets.ts';
import type { Body, Env } from './types.ts';
import { clip, fail, json, now, rid, sha256 } from './util.ts';

const MAX_TOKENS = 20;

export async function listTokens(env: Env, account: string, basket: string): Promise<Response> {
  await useBasket(env, account, basket);
  const r = await env.DB.prepare('SELECT id, name, created, used FROM tokens WHERE account=? AND basket_id=? ORDER BY created')
    .bind(account, basket)
    .all<TokenView>();
  return json(r.results);
}
export async function createToken(env: Env, account: string, basket: string, b: Body): Promise<Response> {
  await useBasket(env, account, basket);
  const name = clip(b.name, 60) || fail(400, 'token.nameRequired');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM tokens WHERE account=? AND basket_id=?')
    .bind(account, basket)
    .first<{ n: number }>();
  if (n!.n >= MAX_TOKENS) fail(400, 'token.tooMany', { max: MAX_TOKENS });
  const token = 'panier_' + rid(24),
    id = rid();
  await env.DB.prepare('INSERT INTO tokens (id, hash, account, basket_id, name, created) VALUES (?,?,?,?,?,?)')
    .bind(id, await sha256(token), account, basket, name, now())
    .run();
  return json({ id, token });
}
export async function revokeToken(env: Env, account: string, basket: string, id: string): Promise<Response> {
  await env.DB.prepare('DELETE FROM tokens WHERE id=? AND account=? AND basket_id=?').bind(id, account, basket).run();
  return json({ ok: true });
}

async function bearer(env: Env, req: Request): Promise<string> {
  const m = /^Bearer\s+(panier_[\w-]+)$/i.exec(req.headers.get('authorization') || '');
  const k =
    m &&
    (await env.DB.prepare('SELECT id, account, basket_id FROM tokens WHERE hash=?')
      .bind(await sha256(m[1]!))
      .first<{ id: string; account: string; basket_id: string }>());
  if (!k) fail(401, 'token.invalid');
  await useBasket(env, k.account, k.basket_id);
  await env.DB.prepare('UPDATE tokens SET used=? WHERE id=?').bind(now(), k.id).run();
  return k.basket_id;
}
interface Held {
  lists: [string, List][];
  stores: [string, Store][];
  products: Map<string, Product>;
  items: [string, Item][];
}
async function held(env: Env, basket: string): Promise<Held> {
  const { rows } = await rowsAfter(env, basket, 0);
  const of = <T>(kind: string): [string, T][] => rows.filter(r => r.kind === kind).map(r => [r.id, r.data as T]);
  return {
    lists: of<List>('list').filter(([, l]) => !l.gone),
    stores: of<Store>('store').filter(([, s]) => !s.gone),
    products: new Map(of<Product>('product')),
    items: of<Item>('item').filter(([, i]) => !i.gone),
  };
}
const shown = (h: Held, [id, i]: [string, Item]) => ({
  id,
  name: h.products.get(i.product)?.name ?? i.product,
  qty: i.qty ?? null,
  note: i.note ?? null,
  list: h.lists.find(([l]) => l === i.list)?.[1].name ?? null,
  done: !!i.done,
});

/** GET /api/v1/items: what is on the lists, ticked or not. */
export async function v1Items(env: Env, req: Request): Promise<Response> {
  const h = await held(env, await bearer(env, req));
  return json({ items: h.items.map(i => shown(h, i)) });
}
/** POST /api/v1/items { text, list?, source? }: one line or several. What is already waiting is not added twice. */
export async function v1Add(env: Env, req: Request, b: Body): Promise<Response> {
  const basket = await bearer(env, req);
  const wanted: Wanted[] = parseLines(typeof b.text === 'string' ? b.text : '').slice(0, 60);
  if (!wanted.length) fail(400, 'item.textRequired');
  const h = await held(env, basket);
  const byPos = [...h.lists].sort((x, y) => (x[1].pos ?? 0) - (y[1].pos ?? 0));
  const asked = clip(b.list, 60);
  const list = (asked && byPos.find(([, l]) => productId(l.name) === productId(asked))) || byPos[0] || fail(404, 'basket.notFound');
  const source = clip(b.source, 120),
    changes: Change[] = [],
    added: string[] = [],
    already: string[] = [];
  const waiting = new Map(h.items.map(([id, i]) => [i.product, { id, i }]));
  for (const w of wanted) {
    const product = productId(w.name);
    if (!product) continue;
    const old = waiting.get(product);
    if (old) {
      (old.i.done ? added : already).push(w.name);
      const set = { ...(old.i.done ? { done: null } : {}), ...(w.qty ? { qty: w.qty } : {}) };
      if (Object.keys(set).length) changes.push({ kind: 'item', id: old.id, set });
      continue;
    }
    if (!h.products.has(product)) {
      const g = guess(w.name);
      const offers = Object.fromEntries(h.stores.filter(([, s]) => g?.glyphs.includes(s.glyph ?? 'bag')).map(([id]) => [id, 0]));
      changes.push({ kind: 'product', id: product, set: { name: w.name, offers } });
    }
    const item: Item = { product, list: list[0], added: now(), ...(w.qty ? { qty: w.qty } : {}), ...(source ? { source } : {}) };
    const id = rid();
    changes.push({ kind: 'item', id, set: { ...item } });
    waiting.set(product, { id, i: item });
    added.push(w.name);
  }
  await apply(env, basket, changes);
  return json({ added, already });
}
/** POST /api/v1/items/:id/done { done? }: ticks an item off, or back on with done=false. */
export async function v1Done(env: Env, req: Request, id: string, b: Body): Promise<Response> {
  const basket = await bearer(env, req);
  const h = await held(env, basket);
  if (!h.items.some(([i]) => i === id)) fail(404, 'item.notFound');
  await apply(env, basket, [{ kind: 'item', id, set: { done: b.done === false ? null : now() } }]);
  return json({ ok: true });
}
