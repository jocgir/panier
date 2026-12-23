// A basket as this device knows it: what the server last said (base), and the changes not sent yet (queue). What is
// shown is the base with the queue applied, so that a tick made without a network shows at once and is never lost.
import { patch, REQUIRED, type Change, type Fields, type Kind, type Row } from './model.ts';

export type Table = Record<string, Fields>;
export type Tables = Record<Kind, Table>;
export interface Saved {
  seq: number;
  base: Tables;
  queue: Change[];
}
const none = (): Tables => ({ list: {}, store: {}, product: {}, item: {}, price: {} });
export const emptySaved = (): Saved => ({ seq: 0, base: none(), queue: [] });

function put(t: Tables, c: Change): void {
  const old = t[c.kind][c.id];
  // As on the server: a row is made only by a change that has all it needs.
  if (old || REQUIRED[c.kind].every(k => c.set[k] != null)) t[c.kind][c.id] = patch(old ?? {}, c.set);
}
export function shown(s: Saved): Tables {
  const t = none();
  for (const k of Object.keys(t) as Kind[]) t[k] = { ...s.base[k] };
  for (const c of s.queue) put(t, c);
  return t;
}
/** What the server answered, once it has applied the first `sent` changes of the queue. */
export function received(s: Saved, sent: number, seq: number, rows: Row[]): Saved {
  const base = none();
  for (const k of Object.keys(base) as Kind[]) base[k] = { ...s.base[k] };
  for (const r of rows) base[r.kind][r.id] = r.data;
  return { seq: Math.max(s.seq, seq), base, queue: s.queue.slice(sent) };
}
/** The changes that put back what these change: old values, removed fields, and `gone` for a row that was not there. */
export function inverse(t: Tables, changes: Change[]): Change[] {
  const back = (data: Fields, set: Fields): Fields =>
    Object.fromEntries(
      Object.entries(set).map(([k, v]) => {
        const old = data[k];
        const nested = v && typeof v === 'object' && !Array.isArray(v);
        return [k, nested ? back((old as Fields) ?? {}, v as Fields) : old === undefined ? null : old];
      }),
    );
  return changes
    .map((c): Change | null => {
      const old = t[c.kind][c.id];
      if (old) return { ...c, set: back(old, c.set) };
      // A product is a memory, not something on a list: it may stay.
      return c.kind === 'product' ? null : { ...c, set: { gone: 1 } };
    })
    .filter((c): c is Change => !!c)
    .reverse();
}
