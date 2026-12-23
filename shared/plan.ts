// Which stores to visit: for at most `max` stops, the stores that supply the most items, then the cheapest ones, then
// the fewest. Prices not known count as the product's dearest known price, so that an unknown never looks like a bargain.

export interface Need {
  id: string;
  /** Where it is sold: a price, or 0 when it is not known. */
  offers: Record<string, number>;
}
export interface Plan {
  /** The items to buy at each store visited. */
  at: Record<string, string[]>;
  /** Items none of these stores sell. */
  missing: string[];
  /** The sum of the known prices, and how many items have none. */
  cost: number;
  unpriced: number;
}
/** Beyond this many useful stores, only those selling the most items are weighed (2^12 combinations at most). */
const MAX_STORES = 12;

export function plan(needs: Need[], stores: string[], max: number): Plan {
  const sells = (s: string): number => needs.filter(n => Object.hasOwn(n.offers, s)).length;
  const useful = stores
    .map((s, i) => ({ s, i, n: sells(s) }))
    .filter(x => x.n)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, MAX_STORES)
    .map(x => x.s);
  const price = needs.map(n => {
    const top = Math.max(0, ...Object.values(n.offers));
    return useful.map(s => (Object.hasOwn(n.offers, s) ? n.offers[s] || top : Number.POSITIVE_INFINITY));
  });
  let best = { mask: 0, missing: needs.length, cost: 0, stops: 0 };
  for (let mask = 1; mask < 1 << useful.length; mask++) {
    let bits = 0;
    for (let m = mask; m; m &= m - 1) bits++;
    if (bits > max) continue;
    let missing = 0,
      cost = 0;
    for (const row of price) {
      let p = Number.POSITIVE_INFINITY;
      for (let j = 0; j < useful.length; j++) if ((mask >> j) & 1 && row[j]! < p) p = row[j]!;
      if (p === Number.POSITIVE_INFINITY) missing++;
      else cost += p;
    }
    const d = missing - best.missing || (Math.abs(cost - best.cost) > 0.004 ? cost - best.cost : 0) || bits - best.stops;
    if (d < 0) best = { mask, missing, cost, stops: bits };
  }
  const out: Plan = { at: {}, missing: [], cost: 0, unpriced: 0 };
  needs.forEach((n, i) => {
    let to = -1;
    for (let j = 0; j < useful.length; j++)
      if ((best.mask >> j) & 1 && price[i]![j]! < (to < 0 ? Number.POSITIVE_INFINITY : price[i]![to]!)) to = j;
    if (to < 0) {
      out.missing.push(n.id);
      return;
    }
    const s = useful[to]!;
    (out.at[s] ??= []).push(n.id);
    if (n.offers[s]) out.cost += n.offers[s]!;
    else out.unpriced++;
  });
  out.cost = Math.round(out.cost * 100) / 100;
  return out;
}

/** What a special is worth, against the prices seen before it: the usual one is their median. */
export type Verdict = { kind: 'new' } | { kind: 'best' | 'good' | 'fake'; usual: number; lowest: number };
export function judge(price: number, before: number[]): Verdict {
  if (before.length < 2) return { kind: 'new' };
  const s = [...before].sort((a, b) => a - b),
    mid = s.length >> 1;
  const usual = s.length % 2 ? s[mid]! : Math.round(((s[mid - 1]! + s[mid]!) / 2) * 100) / 100,
    lowest = s[0]!;
  return { kind: price >= usual ? 'fake' : price < lowest ? 'best' : 'good', usual, lowest };
}
