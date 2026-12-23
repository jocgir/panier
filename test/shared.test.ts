// The rules shared by the server and the page. Run: npm test
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { guess } from '../shared/guess.ts';
import { emptySaved, inverse, received, shown } from '../shared/local.ts';
import { cleanChange, patch, productId, type Change, type Fields } from '../shared/model.ts';
import { parseLines, parseSpecial, parseWanted } from '../shared/parse.ts';
import { judge, plan } from '../shared/plan.ts';

test('a line gives a name and its quantity', () => {
  const cases: [string, string, string | undefined][] = [
    ['2 L de lait', 'Lait', '2 L'],
    ['deux litres de lait', 'Lait', '2 litres'],
    ['3 citrons', 'Citrons', '3'],
    ['- 1 ½ tasse de farine', 'Farine', '1 ½ tasse'],
    ["500 g d'épinards", 'Épinards', '500 g'],
    ['1 boîte de vis #8', 'Vis #8', '1 boîte'],
    ['2 lemons', 'Lemons', '2'],
    ['1/2 cup of sugar', 'Sugar', '1/2 cup'],
    ['café', 'Café', undefined],
    ['six', 'Six', undefined],
    ['1. Pain', 'Pain', undefined],
    ['2 grosses carottes', 'Grosses carottes', '2'],
    ['3 litchis', 'Litchis', '3'],
  ];
  for (const [line, name, qty] of cases) assert.deepEqual(parseWanted(line), qty ? { name, qty } : { name }, line);
  assert.equal(parseLines('Sauce :\n\n- 2 tomates\n• basilic\n').length, 2);
});

test('a flyer line gives a price for one', () => {
  const cases: [string, string, number][] = [
    ['Poulet entier 9,99 $', 'Poulet entier', 9.99],
    ['Coffee beans $15.97', 'Coffee beans', 15.97],
    ['Citrons 3/2,00 $', 'Citrons', 0.67],
    ['Lemons 2/$5.00', 'Lemons', 2.5],
    ['Café 1 kg - 18,99 $ ch.', 'Café 1 kg', 18.99],
    ['Pommes 5 $', 'Pommes', 5],
  ];
  for (const [line, name, price] of cases) assert.deepEqual(parseSpecial(line), { name, price }, line);
  for (const line of ['Poulet entier', 'Du 17 au 23 décembre', '9,99 $', '']) assert.equal(parseSpecial(line), null, line);
});

test('a product is the same whatever its case, accents or plural', () => {
  assert.equal(productId('Citrons'), productId('citron'));
  assert.equal(productId('Œufs'), productId('oeuf'));
  assert.equal(productId('ÉPINARDS  frais'), productId('épinard frais'));
  assert.notEqual(productId('Vis à bois'), productId('Bois'));
  assert.equal(guess('Citrons')?.aisle, 'produce');
  assert.equal(guess('Vis à bois nº 8')?.aisle, 'hardware');
  assert.equal(guess('Truc bidule'), null);
});

/** The best plan by trying everything, plainly: what plan() must match. */
function brute(needs: { id: string; offers: Record<string, number> }[], stores: string[], max: number): [number, number] {
  let best: [number, number] = [needs.length, 0];
  for (let m = 1; m < 1 << stores.length; m++) {
    const set = stores.filter((_, j) => (m >> j) & 1);
    if (set.length > max) continue;
    let miss = 0,
      cost = 0;
    for (const n of needs) {
      const ps = set.filter(s => s in n.offers).map(s => n.offers[s]!);
      if (ps.length) cost += Math.min(...ps);
      else miss++;
    }
    if (miss < best[0] || (miss === best[0] && cost < best[1] - 1e-9)) best = [miss, cost];
  }
  return best;
}
test('the plan buys the most, then the cheapest, within the stops allowed', () => {
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stores = ['a', 'b', 'c', 'd', 'e'];
  for (let k = 0; k < 200; k++) {
    const needs = Array.from({ length: 1 + Math.floor(rnd() * 9) }, (_, i) => ({
      id: String(i),
      offers: Object.fromEntries(stores.filter(() => rnd() < 0.5).map(s => [s, 1 + Math.floor(rnd() * 2000) / 100])),
    }));
    for (const max of [1, 2, 3, 5]) {
      const p = plan(needs, stores, max),
        [miss, cost] = brute(needs, stores, max);
      assert.equal(p.missing.length, miss);
      assert.ok(Math.abs(p.cost - cost) < 0.02, `${p.cost} vs ${cost}`);
      assert.ok(Object.keys(p.at).length <= max);
      assert.equal(Object.values(p.at).flat().length + miss, needs.length);
    }
  }
});
test('an unknown price is no bargain, and no extra stop is made for nothing', () => {
  const p = plan([{ id: 'x', offers: { a: 0, b: 5 } }], ['a', 'b'], 2);
  assert.equal(Object.keys(p.at).length, 1);
  assert.deepEqual(
    plan(
      [
        { id: 'x', offers: { a: 3 } },
        { id: 'y', offers: { a: 3, b: 3 } },
      ],
      ['b', 'a'],
      2,
    ).at,
    { a: ['x', 'y'] },
  );
  assert.deepEqual(plan([], ['a'], 3), { at: {}, missing: [], cost: 0, unpriced: 0 });
});
test('a special is judged against the prices seen before', () => {
  assert.equal(judge(5, [9]).kind, 'new');
  assert.equal(judge(9.99, [14.99, 13.99, 11.99]).kind, 'best');
  assert.equal(judge(12.49, [14.99, 13.99, 11.99]).kind, 'good');
  assert.equal(judge(18.99, [16.99, 17.49, 18.49]).kind, 'fake');
});

test('changes are checked: unknown kinds, fields and values are refused', () => {
  assert.deepEqual(cleanChange({ kind: 'list', id: 'l', set: { name: '  Maison  ' } }), { kind: 'list', id: 'l', set: { name: 'Maison' } });
  for (const bad of [
    null,
    { kind: 'user', id: 'x', set: { name: 'a' } },
    { kind: 'list', id: 'x', set: { owner: 'me' } },
    { kind: 'list', id: 'x', set: { name: null } },
    { kind: 'list', id: '', set: { name: 'a' } },
    { kind: 'list', id: 'x', set: {} },
    { kind: 'store', id: 'x', set: { name: 'a', color: 'red;}' } },
    { kind: 'price', id: 'x', set: { price: -1 } },
    { kind: 'item', id: 'x', set: { done: 'hier' } },
    { kind: 'product', id: 'x', set: { offers: { a: 'gratuit' } } },
    { kind: 'list', id: 'x', set: { toString: 'a' } },
  ])
    assert.equal(cleanChange(bad), null, JSON.stringify(bad));
});
test("a change gives the same result here as SQLite's json_patch on the server", () => {
  const db = new DatabaseSync(':memory:');
  const cases: [Fields, Fields][] = [
    [{ name: 'a', offers: { x: 1, y: 2 } }, { offers: { x: null, z: 3 } }],
    [{ name: 'a' }, { offers: { x: null, z: 0 }, aisle: null }],
    [{ aisles: ['a', 'b'] }, { aisles: ['b'] }],
    [{}, { name: 'é "b"', done: null }],
  ];
  for (const [data, set] of cases) {
    const r = db.prepare('SELECT json_patch(?, ?) AS x').get(JSON.stringify(data), JSON.stringify(set)) as { x: string };
    assert.deepEqual(patch(data, set), JSON.parse(r.x));
  }
});
test('a device shows its own changes at once, keeps them through an answer, and can undo them', () => {
  const s = received(emptySaved(), 0, 3, [
    { kind: 'item', id: 'i', data: { product: 'lait', list: 'l' } },
    { kind: 'product', id: 'lait', data: { name: 'Lait', offers: { a: 4 } } },
  ]);
  const mine: Change[] = [
    { kind: 'item', id: 'i', set: { done: '2026-12-22T10:00:00.000Z' } },
    { kind: 'item', id: 'j', set: { product: 'pain', list: 'l' } },
    { kind: 'product', id: 'lait', set: { offers: { a: 5, b: 0 } } },
  ];
  const back = inverse(shown(s), mine);
  s.queue.push(...mine);
  assert.ok(shown(s).item.i!.done);
  // Someone else's change arrives while the second and third are still waiting.
  const t = received(s, 1, 4, [
    { kind: 'item', id: 'i', data: { product: 'lait', list: 'l', done: '2026-12-22T10:00:00.000Z', qty: '2' } },
  ]);
  assert.equal(t.queue.length, 2);
  assert.equal(shown(t).item.i!.qty, '2');
  assert.ok(shown(t).item.j);
  t.queue.push(...back);
  const u = shown(t);
  assert.equal(u.item.i!.done, undefined);
  assert.equal(u.item.j!.gone, 1);
  assert.deepEqual(u.product.lait!.offers, { a: 4 });
});
