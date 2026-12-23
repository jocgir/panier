// The session, the basket shown, and its synchronization. Each device keeps its copy (localStorage, under the account's
// id) and a queue of changes: they are sent as soon as the server answers, and what others changed is read every few
// seconds while the page is visible.
import type { BasketView, SessionView, SyncView } from '../../shared/api.ts';
import { emptySaved, inverse, received, shown, type Saved, type Tables } from '../../shared/local.ts';
import {
  MAX_CHANGES,
  type Change,
  type Item,
  type Kind,
  type Kinds,
  type List,
  type Price,
  type Product,
  type Store,
} from '../../shared/model.ts';
import { api, ApiError } from './api.ts';
import { toast } from './dom.ts';
import { choose, compare, tx, useLang } from './lang.ts';

const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, x: unknown): void => {
  try {
    if (x === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(x));
  } catch {
    toast(tx('sync.storageFull'), undefined, true);
  }
};

export let session: SessionView | null = null;
/** Whether the last exchange with the server worked. */
export let online = true;
let basketId = '';
let saved: Saved = emptySaved();
let tables: Tables = shown(saved);
let listener: () => void = () => {};
export const onChange = (fn: () => void): void => {
  listener = fn;
};

const key = (id = basketId): string => `panier.${session?.id}.${id}`;
/** Another tab may have written its copy: each change starts from the one kept. */
const reload = (): void => {
  saved = read<Saved>(key()) ?? emptySaved();
};
const store = (): void => {
  write(key(), saved);
  tables = shown(saved);
};

/** Reads the session; without a network, the last one known, so the lists still open. */
export async function loadSession(): Promise<SessionView | null> {
  try {
    session = await api<SessionView>('GET', '/session');
    online = true;
    write('panier.session', session.signedIn ? session : null);
  } catch {
    online = false;
    session = read<SessionView>('panier.session');
  }
  if (session?.signedIn) {
    if (choose(session.lang)) useLang(choose(session.lang));
    const last = read<string>(`panier.${session.id}.open`);
    openBasket(session.baskets.find(b => b.id === last)?.id ?? session.baskets[0]?.id ?? '');
  } else basketId = '';
  return session;
}
export function openBasket(id: string): void {
  basketId = id;
  if (id) write(`panier.${session?.id}.open`, id);
  reload();
  tables = shown(saved);
}
export const basket = (): BasketView | undefined => session?.baskets.find(b => b.id === basketId);
/** Signed out: nothing of the account stays on this device. */
export function forget(): void {
  try {
    for (const k of Object.keys(localStorage))
      if (k === 'panier.session' || (session?.id && k.startsWith(`panier.${session.id}.`))) localStorage.removeItem(k);
  } catch {}
  session = null;
  basketId = '';
}
/** Changes this device has not sent yet, in any of its baskets. */
export const unsent = (): number => (session?.baskets ?? []).reduce((n, b) => n + (read<Saved>(key(b.id))?.queue.length ?? 0), 0);

export type Held<K extends Kind> = Kinds[K] & { id: string };
const live = <K extends Kind>(kind: K): Held<K>[] =>
  Object.entries(tables[kind])
    .filter(([, d]) => !d.gone)
    .map(([id, d]) => ({ ...(d as unknown as Kinds[K]), id }));
const byPos = (a: List | Store, b: List | Store): number => (a.pos ?? 0) - (b.pos ?? 0) || compare(a.name, b.name);
export const lists = (): Held<'list'>[] => live('list').sort(byPos);
export const stores = (): Held<'store'>[] => live('store').sort(byPos);
export const items = (): Held<'item'>[] =>
  live('item').sort((a, b) => (a.added ?? '').localeCompare(b.added ?? '') || a.id.localeCompare(b.id));
export const prices = (): Held<'price'>[] => live('price');
export const products = (): Held<'product'>[] => live('product');
export const product = (id: string): Product => (tables.product[id] as unknown as Product) ?? { name: id };
export const knownProduct = (id: string): boolean => id in tables.product;
export const item = (id: string): Item | undefined => tables.item[id] as unknown as Item | undefined;
export const storeOf = (id: string): Store | undefined => {
  const s = tables.store[id] as unknown as Store | undefined;
  return s && !s.gone ? s : undefined;
};
export const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** The specials still running. */
export const specials = (): (Price & { id: string })[] =>
  prices().filter(p => p.special && (!p.until || p.until >= today()) && storeOf(p.store));
/** Where a product is sold, at today's price: a running special, else the last price known (0: unknown). */
export function offersOf(id: string, running = specials()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [s, p] of Object.entries(product(id).offers ?? {})) if (storeOf(s)) out[s] = p;
  for (const p of running) if (p.product === id) out[p.store] = p.price;
  return out;
}

/** Makes changes here, now, and sends them when it can. Returns what undoes them. */
export function change(changes: Change[]): () => void {
  reload();
  const back = inverse(shown(saved), changes);
  saved.queue.push(...changes);
  store();
  listener();
  void sync();
  return () => {
    change(back);
  };
}

let busy: Promise<void> | null = null,
  again = false;
/** One exchange at a time; asked for during another, it follows it. */
export function sync(): Promise<void> {
  if (busy) {
    again = true;
    return busy;
  }
  busy = exchange().finally(() => {
    busy = null;
    if (again) {
      again = false;
      if (online) void sync();
    }
  });
  return busy;
}
async function exchange(): Promise<void> {
  const id = basketId;
  if (!id || !session?.signedIn) return;
  const sent = saved.queue.slice(0, MAX_CHANGES);
  const was = online;
  try {
    const r = await api<SyncView>('POST', `/baskets/${id}/sync`, { since: saved.seq, changes: sent });
    online = true;
    if (id !== basketId) {
      // Another basket was opened meanwhile: this one's copy is brought up to date apart.
      write(key(id), received(read<Saved>(key(id)) ?? emptySaved(), sent.length, r.seq, r.rows));
      return;
    }
    if (sent.length || r.rows.length) {
      reload();
      saved = received(saved, sent.length, r.seq, r.rows);
      store();
      if (saved.queue.length) again = true;
    }
    if (r.rows.length || !was) listener();
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 400 && sent.length && id === basketId) {
      // Refused for good: sending it again would block everything after it.
      reload();
      saved.queue.splice(0, sent.length);
      store();
      toast((e as Error).message, undefined, true);
      listener();
    } else if (status === 401 || status === 404) {
      await loadSession();
      listener();
    } else {
      online = false;
      if (was) listener();
    }
  }
}
export function startSync(): void {
  const visible = (): void => {
    if (document.visibilityState === 'visible') void sync();
  };
  setInterval(visible, 4000);
  document.addEventListener('visibilitychange', visible);
  addEventListener('online', visible);
  // Another tab changed the same basket.
  addEventListener('storage', e => {
    if (e.key !== key()) return;
    reload();
    tables = shown(saved);
    listener();
  });
}
