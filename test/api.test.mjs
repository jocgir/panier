// The API, used the way devices do: the app under wrangler on throwaway local databases. Nothing leaves the machine.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const PORT = 9100 + Math.floor(Math.random() * 100),
  BASE = `http://127.0.0.1:${PORT}`,
  DIR = mkdtempSync(join(tmpdir(), 'panier-test-'));
let server;
const wrangler = (...a) => execFileSync('npx', ['wrangler', ...a, '--local', '--persist-to', DIR], { stdio: 'pipe' });
const pl = sql => wrangler('d1', 'execute', 'PL', '--command', sql);
const hash = t => createHash('sha256').update(t).digest('hex');
const C = `'${new Date().toISOString()}'`;

before(async () => {
  wrangler('d1', 'migrations', 'apply', 'DB');
  wrangler('d1', 'execute', 'PL', '--file', 'node_modules/descaps-common/schema.sql');
  // Made-up people: Jules, Fanny and Lea are Tremblays (Lea in the Gagnon sub-group); Sam is in no group.
  const people = ['jules', 'fan', 'lea', 'sam'];
  pl(`INSERT INTO groups (id,name,created) VALUES ('PG','Famille Tremblay',${C}), ('AUTRE','Bureau',${C});
    INSERT INTO accounts (id,email,created) VALUES ${people.map(p => `('acc-${p}','${p}@exemple.test',${C})`)};
    INSERT INTO account_emails (email,account_id,confirmed) VALUES ${people.map(p => `('${p}@exemple.test','acc-${p}',${C})`)};
    INSERT INTO sessions (hash,account_id,created,seen) VALUES ${people.map(p => `('${hash(p)}','acc-${p}',${C},${C})`)};
    INSERT INTO members (id,group_id,name,email,active,created) VALUES ${people.slice(0, 3).map(p => `('m-${p}','PG','${p}','${p}@exemple.test',1,${C})`)}, ('m-x','AUTRE','X',NULL,1,${C});
    INSERT INTO families (id,group_id,name) VALUES ('f-gagnon','PG','Les Gagnon'); INSERT INTO member_families VALUES ('m-lea','f-gagnon');`);
  server = spawn(
    'npx',
    [
      'wrangler',
      'pages',
      'dev',
      'public',
      '--ip',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--persist-to',
      DIR,
      '--binding',
      'DEV=1',
      '--binding',
      'OFFLINE=1',
      '--binding',
      'ACCOUNTS_SECRET=test-secret',
      '--show-interactive-dev-session=false',
    ],
    { stdio: 'ignore', detached: true },
  );
  for (let i = 0; i < 160; i++) {
    try {
      if ((await fetch(BASE + '/api/session')).ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('Test server did not start');
});
after(() => {
  try {
    process.kill(-server.pid);
  } catch {}
  rmSync(DIR, { recursive: true, force: true });
});

async function call(method, path, body, who, headers = {}) {
  const r = await fetch(BASE + '/api' + path, {
    method,
    headers: { ...(who ? { cookie: `pl_session=${who}; lang=fr` } : {}), 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json() };
}
const ok = async (...a) => {
  const r = await call(...a);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
};
const item = (id, set) => ({ kind: 'item', id, set });
const START = [
  { kind: 'list', id: 'l1', set: { name: 'Maison', pos: 0 } },
  { kind: 'list', id: 'l2', set: { name: 'Projets', pos: 1 } },
  { kind: 'store', id: 's1', set: { name: 'Épicerie', glyph: 'food' } },
];
const fresh = async (name = 'Maison') => (await ok('POST', '/baskets', { name, changes: START }, 'jules')).id;

test('signing up on the page opens a session', async () => {
  const email = 'nouvelle@exemple.test';
  const a = await ok('POST', '/auth/start', { email });
  assert.ok(a.devCode, 'on a local run, the code is shown');
  assert.equal((await ok('GET', '/session')).signedIn, false);
  const r = await fetch(BASE + '/api/auth/code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, code: a.devCode }),
  });
  assert.equal(r.status, 200);
  const cookie = r.headers
    .getSetCookie()
    .map(c => c.split(';')[0])
    .find(c => /^pl_session=./.test(c));
  const s = await ok('GET', '/session', undefined, null, { cookie });
  assert.equal(s.email, email);
  assert.deepEqual(s.baskets, []);
});

test('« My account » chooses the picture used in Panier, and in no other app', async () => {
  const image = async () => (await ok('GET', '/session', undefined, 'sam')).image;
  assert.equal(await image(), null);
  // The start of a real WebP file: the server checks it.
  const data = `data:image/webp;base64,${Buffer.from('RIFF\0\0\0\0WEBPVP8 made-up face').toString('base64')}`;
  const first = (await ok('POST', '/account/images', { data }, 'sam')).images[0].id;
  const second = (await ok('POST', '/account/images', { data }, 'sam')).images.find(x => x.id !== first).id;
  await ok('POST', '/account/images/default', { id: first }, 'sam');
  assert.equal(await image(), `/api/account-images/${first}`, 'the default one until another is chosen');

  assert.equal((await ok('POST', '/account/images/here', { id: second }, 'sam')).app, 'panier');
  assert.equal(await image(), `/api/account-images/${second}`);
  const rows = JSON.parse(
    wrangler('d1', 'execute', 'PL', '--json', '--command', "SELECT app, image_id FROM account_app_images WHERE account_id='acc-sam'"),
  );
  assert.deepEqual(rows[0].results, [{ app: 'panier', image_id: second }]);

  // Someone else's picture is neither chosen nor seen.
  const theirs = (await ok('POST', '/account/images', { data }, 'fan')).images[0].id;
  const r = await call('POST', '/account/images/here', { id: theirs }, 'sam');
  assert.ok(r.status >= 400 && r.status < 500, String(r.status));
  assert.equal(await image(), `/api/account-images/${second}`);
  const get = async (path, who) => {
    const a = await fetch(BASE + '/api' + path, { headers: who ? { cookie: `pl_session=${who}` } : {} });
    await a.arrayBuffer();
    return a.status;
  };
  assert.equal(await get(`/account-images/${second}`, 'sam'), 200);
  assert.equal(await get(`/account-images/${second}`, 'fan'), 404);
  assert.equal(await get(`/account-images/${second}`), 401);
  assert.equal(await get(`/account/images/${second}`, 'sam'), 404, 'no public address');
});

test('« My account » is refused when signed out', async () => {
  for (const [method, path, body] of [
    ['GET', '/account'],
    ['POST', '/account/images', { data: 'x' }],
    ['POST', '/account/images/here', { id: 'x' }],
  ]) {
    const r = await call(method, path, body);
    assert.equal(r.status, 401);
    assert.equal(r.data.code, 'account.loginRequired');
  }
});

test('a basket: made, changed, read from where a device left off', async () => {
  const id = await fresh();
  const one = await ok('POST', `/baskets/${id}/sync`, { since: 0, changes: [] }, 'jules');
  assert.equal(one.rows.length, 3);
  assert.deepEqual(await ok('POST', `/baskets/${id}/sync`, { since: one.seq }, 'jules'), { seq: one.seq, rows: [] });
  const add = [{ kind: 'product', id: 'lait', set: { name: 'Lait', offers: { s1: 4.29 } } }, item('i1', { product: 'lait', list: 'l1' })];
  const two = await ok('POST', `/baskets/${id}/sync`, { since: one.seq, changes: add }, 'jules');
  assert.equal(two.rows.length, 2);
  // Sent again (the answer was lost on the way): nothing doubles.
  await ok('POST', `/baskets/${id}/sync`, { since: one.seq, changes: add }, 'jules');
  const all = await ok('POST', `/baskets/${id}/sync`, { since: 0 }, 'jules');
  assert.equal(all.rows.length, 5);
  // Two devices change different fields: both stay. A null removes a field; an unknown row is left out.
  await ok('POST', `/baskets/${id}/sync`, { since: 0, changes: [item('i1', { qty: '2 L' })] }, 'jules');
  await ok(
    'POST',
    `/baskets/${id}/sync`,
    { since: 0, changes: [item('i1', { done: new Date().toISOString() }), item('zz', { qty: '1' })] },
    'jules',
  );
  const now = (await ok('POST', `/baskets/${id}/sync`, { since: 0 }, 'jules')).rows.filter(r => r.kind === 'item');
  assert.equal(now.length, 1);
  assert.equal(now[0].data.qty, '2 L');
  assert.ok(now[0].data.done);
});

test('a refused change changes nothing', async () => {
  const id = await fresh();
  const r = await call(
    'POST',
    `/baskets/${id}/sync`,
    { since: 0, changes: [item('i1', { product: 'a', list: 'l1' }), { kind: 'list', id: 'l1', set: { owner: 'x' } }] },
    'jules',
  );
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'basket.badChange');
  assert.equal((await ok('POST', `/baskets/${id}/sync`, { since: 0 }, 'jules')).rows.length, 3);
});

test('only those it is shared with reach a basket, and only its owner manages it', async () => {
  const id = await fresh('Partagé');
  for (const who of ['fan', 'lea', 'sam']) assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 }, who)).status, 404);
  assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 })).status, 401);
  const options = await ok('GET', '/share-options', undefined, 'jules');
  assert.deepEqual(
    options.map(g => g.name),
    ['Famille Tremblay'],
  );
  assert.deepEqual(options[0].people.map(p => p.id).sort(), ['m-fan', 'm-lea']);
  for (const bad of [
    { kind: 'group', id: 'AUTRE' },
    { kind: 'member', id: 'm-x' },
    { kind: 'chat', id: 'PG' },
  ])
    assert.equal((await call('PUT', `/baskets/${id}/shares`, { shares: [bad] }, 'jules')).status, 403);
  await ok('PUT', `/baskets/${id}/shares`, { shares: [{ kind: 'family', id: 'f-gagnon' }] }, 'jules');
  assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 }, 'fan')).status, 404);
  await ok('POST', `/baskets/${id}/sync`, { since: 0, changes: [item('i9', { product: 'pain', list: 'l1' })] }, 'lea');
  const hers = (await ok('GET', '/session', undefined, 'lea')).baskets.find(b => b.id === id);
  assert.equal(hers.owner, false);
  for (const [m, p, b] of [
    ['PUT', '', { name: 'X' }],
    ['DELETE', '', undefined],
    ['PUT', '/shares', { shares: [] }],
    ['GET', '/shares', undefined],
  ])
    assert.equal((await call(m, `/baskets/${id}${p}`, b, 'lea')).status, 403, m + p);
  // Someone who leaves the group loses it at once, and so do their tokens.
  const { token } = await ok('POST', `/baskets/${id}/tokens`, { name: 'Siri' }, 'lea');
  const bearer = { authorization: `Bearer ${token}` };
  await ok('GET', '/v1/items', undefined, null, bearer);
  pl(`UPDATE members SET active=0 WHERE id='m-lea'`);
  assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 }, 'lea')).status, 404);
  assert.equal((await call('GET', '/v1/items', undefined, null, bearer)).status, 404);
  pl(`UPDATE members SET active=1 WHERE id='m-lea'`);
  await ok('DELETE', `/baskets/${id}`, undefined, 'jules');
  assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 }, 'jules')).status, 404);
});

test('other tools add items with a token, never twice', async () => {
  const id = await fresh('Jetons');
  const { token, id: tid } = await ok('POST', `/baskets/${id}/tokens`, { name: 'Home Assistant' }, 'jules');
  const auth = { authorization: `Bearer ${token}` };
  const add = b => ok('POST', '/v1/items', b, null, auth);
  assert.deepEqual(await add({ text: '2 L de lait', source: 'Home Assistant' }), { added: ['Lait'], already: [] });
  assert.deepEqual(await add({ text: 'Lait' }), { added: [], already: ['Lait'] });
  assert.deepEqual(await add({ text: 'vis\nLAIT\npain', list: 'projets' }), { added: ['Vis', 'Pain'], already: ['LAIT'] });
  const { items } = await ok('GET', '/v1/items', undefined, null, auth);
  assert.deepEqual(items.map(i => [i.name, i.qty, i.list]).sort(), [
    ['Lait', '2 L', 'Maison'],
    ['Pain', null, 'Projets'],
    ['Vis', null, 'Projets'],
  ]);
  const milk = items.find(i => i.name === 'Lait');
  await ok('POST', `/v1/items/${milk.id}/done`, {}, null, auth);
  assert.ok((await ok('GET', '/v1/items', undefined, null, auth)).items.find(i => i.id === milk.id).done);
  // Ticked off, then needed again: the same line comes back.
  assert.deepEqual(await add({ text: 'lait' }), { added: ['Lait'], already: [] });
  assert.equal((await ok('GET', '/v1/items', undefined, null, auth)).items.length, 3);
  assert.equal((await call('POST', '/v1/items', { text: ' ' }, null, auth)).status, 400);
  assert.equal((await call('POST', '/v1/items/nope/done', {}, null, auth)).status, 404);
  // A token opens nothing else, is never shown again, and stops once revoked.
  assert.equal((await call('POST', `/baskets/${id}/sync`, { since: 0 }, null, auth)).status, 401);
  assert.ok(!JSON.stringify(await ok('GET', `/baskets/${id}/tokens`, undefined, 'jules')).includes(token));
  await ok('DELETE', `/baskets/${id}/tokens/${tid}`, undefined, 'jules');
  assert.equal((await call('GET', '/v1/items', undefined, null, auth)).status, 401);
});

test('changes made at the same time all arrive', async () => {
  const id = await fresh('Ensemble');
  await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      ok('POST', `/baskets/${id}/sync`, { since: 0, changes: [item(`c${i}`, { product: `p${i}`, list: 'l1' })] }, 'jules'),
    ),
  );
  assert.equal((await ok('POST', `/baskets/${id}/sync`, { since: 0 }, 'jules')).rows.filter(r => r.kind === 'item').length, 12);
});

test('inviting by email, without touching the groups', async () => {
  const id = await fresh('Couple');
  const people = `/baskets/${id}/invites`;
  const reach = async who => (await call('POST', `/baskets/${id}/sync`, { since: 0 }, who)).status;
  const waiting = async who => (await ok('GET', '/session', undefined, who)).invites.filter(i => i.basket === id);
  assert.equal((await call('POST', people, { email: 'pas une adresse' }, 'jules')).data.code, 'invite.badEmail');
  assert.equal((await call('POST', people, { email: 'jules@exemple.test' }, 'jules')).data.code, 'invite.yourself');
  assert.equal((await call('POST', people, { email: 'fan@exemple.test' }, 'sam')).status, 404);
  await ok('POST', people, { email: ' SAM@exemple.test ' }, 'jules');
  await ok('POST', people, { email: 'sam@exemple.test' }, 'jules');
  assert.deepEqual(await ok('GET', people, undefined, 'jules'), [{ email: 'sam@exemple.test', accepted: false }]);
  // Waiting, it opens nothing; only the person at that address sees and accepts it.
  assert.equal(await reach('sam'), 404);
  assert.deepEqual(await waiting('sam'), [{ basket: id, name: 'Couple', from: 'jules@exemple.test' }]);
  assert.deepEqual(await waiting('fan'), []);
  assert.equal((await call('POST', `/invites/${id}`, {}, 'fan')).status, 404);
  await ok('POST', `/invites/${id}`, {}, 'sam');
  assert.equal(await reach('sam'), 200);
  assert.equal(await reach('fan'), 404);
  assert.deepEqual(await waiting('sam'), []);
  const his = (await ok('GET', '/session', undefined, 'sam')).baskets.find(b => b.id === id);
  assert.deepEqual([his.owner, his.guest], [false, true]);
  // A guest does not manage the sharing.
  assert.equal((await call('GET', people, undefined, 'sam')).status, 403);
  assert.equal((await call('POST', people, { email: 'fan@exemple.test' }, 'sam')).status, 403);
  // Leaving, then invited again, then taken back.
  await ok('DELETE', `/invites/${id}`, undefined, 'sam');
  assert.equal(await reach('sam'), 404);
  await ok('POST', people, { email: 'sam@exemple.test' }, 'jules');
  await ok('POST', `/invites/${id}`, {}, 'sam');
  await ok('DELETE', `${people}/${encodeURIComponent('sam@exemple.test')}`, undefined, 'jules');
  assert.equal(await reach('sam'), 404);
  // Three emails a day to one address, no more.
  assert.equal((await call('POST', people, { email: 'sam@exemple.test' }, 'jules')).status, 429);
  const n = wrangler('d1', 'execute', 'PL', '--json', '--command', 'SELECT COUNT(*) AS n FROM members');
  assert.equal(JSON.parse(n)[0].results[0].n, 4);
});

test('passkeys: the app’s router lets their routes through, signing in without a session and adding only with one', async () => {
  // Passkeys work on localhost, not on an IP address.
  const post = (path, body = {}) =>
    fetch(BASE.replace('127.0.0.1', 'localhost') + '/api/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const start = await post('auth/passkey-start');
  assert.equal(start.status, 200);
  const asked = await start.json();
  assert.deepEqual([asked.rpId, asked.allowCredentials, asked.userVerification], ['localhost', [], 'required']);
  assert.equal((await post('auth/passkey', { response: {} })).status, 400);
  assert.equal((await post('account/passkeys/options')).status, 401);
});
