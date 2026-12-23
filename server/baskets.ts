// Baskets: whose they are, whom they are shared with, and the changes made to them.
//
// A basket is its owner's, shared with people invited by email (server/invites.ts), and with whole Potluck groups,
// sub-groups (families) and people. Everyone it is shared
// with may change what it holds; the owner alone renames, shares or deletes it. Who is in a group is read in Potluck's
// database at each request, so someone who leaves a group loses access at once.
import { MINE } from 'descaps-common';
import type { BasketView, ShareGroup, ShareKind, ShareTarget, SyncView } from '../shared/api.ts';
import { cleanChange, MAX_CHANGES, MAX_ROWS, REQUIRED, type Change, type Fields, type Row } from '../shared/model.ts';
import type { Body, Env } from './types.ts';
import { clip, fail, inJson, json, now, rid } from './util.ts';

const MAX_BASKETS = 20;

interface Reach {
  groups: string[];
  members: string[];
  targets: string[];
}
/** Every id a share may name for this account: its groups, its member rows, their families. */
async function reach(env: Env, account: string): Promise<Reach> {
  if (!env.PL) return { groups: [], members: [], targets: [] };
  const ms = (
    await env.PL.prepare(`SELECT m.id, m.group_id FROM members m WHERE m.active=1 AND ${MINE}`)
      .bind(account)
      .all<{ id: string; group_id: string }>()
  ).results;
  const members = ms.map(m => m.id),
    groups = [...new Set(ms.map(m => m.group_id))];
  const families = members.length
    ? (
        await env.PL.prepare(`SELECT DISTINCT family_id FROM member_families WHERE member_id ${inJson}`)
          .bind(JSON.stringify(members))
          .all<{ family_id: string }>()
      ).results.map(f => f.family_id)
    : [];
  return { groups, members, targets: [...groups, ...members, ...families] };
}

export async function basketsOf(env: Env, account: string): Promise<BasketView[]> {
  const at = await reach(env, account);
  const r = await env.DB.prepare(
    `SELECT id, name, owner, id IN (SELECT basket_id FROM basket_invites WHERE account=?1) AS guest FROM baskets
     WHERE owner=?1 OR guest OR id IN (SELECT basket_id FROM basket_shares WHERE target IN (SELECT value FROM json_each(?2))) ORDER BY created, id`,
  )
    .bind(account, JSON.stringify(at.targets))
    .all<{ id: string; name: string; owner: string; guest: number }>();
  return r.results.map(b => ({ id: b.id, name: b.name, owner: b.owner === account, guest: !!b.guest }));
}
/** A basket this account may use, or 404 (as if it did not exist). */
export async function useBasket(env: Env, account: string, id: string): Promise<{ owner: boolean; seq: number }> {
  const b = await env.DB.prepare('SELECT owner, seq FROM baskets WHERE id=?').bind(id).first<{ owner: string; seq: number }>();
  if (!b) fail(404, 'basket.notFound');
  if (b.owner === account) return { owner: true, seq: b.seq };
  if (await env.DB.prepare('SELECT 1 FROM basket_invites WHERE basket_id=? AND account=?').bind(id, account).first())
    return { owner: false, seq: b.seq };
  const at = await reach(env, account);
  const ok = await env.DB.prepare(`SELECT 1 FROM basket_shares WHERE basket_id=? AND target ${inJson}`)
    .bind(id, JSON.stringify(at.targets))
    .first();
  return ok ? { owner: false, seq: b.seq } : fail(404, 'basket.notFound');
}
export async function ownBasket(env: Env, account: string, id: string): Promise<void> {
  if (!(await useBasket(env, account, id)).owner) fail(403, 'basket.ownerOnly');
}

export async function createBasket(env: Env, account: string, b: Body): Promise<Response> {
  const name = clip(b.name, 60) || fail(400, 'basket.nameRequired');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM baskets WHERE owner=?').bind(account).first<{ n: number }>();
  if (n!.n >= MAX_BASKETS) fail(400, 'basket.tooMany', { max: MAX_BASKETS });
  const changes = checked(b.changes ?? []);
  const id = rid();
  await env.DB.prepare('INSERT INTO baskets (id, owner, name, created) VALUES (?,?,?,?)').bind(id, account, name, now()).run();
  await apply(env, id, changes);
  return json({ id, name, owner: true, guest: false } satisfies BasketView);
}
export async function renameBasket(env: Env, account: string, id: string, b: Body): Promise<Response> {
  await ownBasket(env, account, id);
  const name = clip(b.name, 60) || fail(400, 'basket.nameRequired');
  await env.DB.prepare('UPDATE baskets SET name=? WHERE id=?').bind(name, id).run();
  return json({ ok: true });
}
export async function deleteBasket(env: Env, account: string, id: string): Promise<Response> {
  await ownBasket(env, account, id);
  await env.DB.batch([
    ...['tokens', 'basket_shares', 'basket_invites', 'rows'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE basket_id=?`).bind(id)),
    env.DB.prepare('DELETE FROM baskets WHERE id=?').bind(id),
  ]);
  return json({ ok: true });
}

// ===== Changes and what came after them =====

function checked(raw: unknown): Change[] {
  if (!Array.isArray(raw) || raw.length > MAX_CHANGES) fail(400, 'basket.badChange');
  return raw.map(c => cleanChange(c) ?? fail(400, 'basket.badChange'));
}
/** Applies changes as one: they all get the basket's next number. A row that does not exist yet is made only when the
 *  change has all it needs; a change to a row nobody has is left out. */
export async function apply(env: Env, basket: string, changes: Change[]): Promise<number> {
  if (changes.length) {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM rows WHERE basket_id=?').bind(basket).first<{ n: number }>();
    if (n!.n + changes.length > MAX_ROWS) fail(400, 'basket.full');
    await env.DB.batch([
      env.DB.prepare('UPDATE baskets SET seq=seq+1 WHERE id=?').bind(basket),
      ...changes.map(c => {
        const set = JSON.stringify(c.set);
        return REQUIRED[c.kind].every(k => c.set[k] != null)
          ? env.DB.prepare(
              `INSERT INTO rows (basket_id, kind, id, data, seq) SELECT ?1, ?2, ?3, json_patch('{}', ?4), seq FROM baskets WHERE id=?1
               ON CONFLICT (basket_id, kind, id) DO UPDATE SET data=json_patch(rows.data, ?4), seq=excluded.seq`,
            ).bind(basket, c.kind, c.id, set)
          : env.DB.prepare(
              'UPDATE rows SET data=json_patch(data, ?4), seq=(SELECT seq FROM baskets WHERE id=?1) WHERE basket_id=?1 AND kind=?2 AND id=?3',
            ).bind(basket, c.kind, c.id, set);
      }),
    ]);
  }
  return (await env.DB.prepare('SELECT seq FROM baskets WHERE id=?').bind(basket).first<{ seq: number }>())?.seq ?? 0;
}
export async function rowsAfter(env: Env, basket: string, since: number): Promise<SyncView> {
  const r = await env.DB.prepare('SELECT kind, id, data, seq FROM rows WHERE basket_id=? AND seq>? ORDER BY seq')
    .bind(basket, since)
    .all<{ kind: Row['kind']; id: string; data: string; seq: number }>();
  return {
    // The highest number actually read: a change made meanwhile is read next time.
    seq: r.results.reduce((n, x) => Math.max(n, x.seq), since),
    rows: r.results.map(x => ({ kind: x.kind, id: x.id, data: JSON.parse(x.data) as Fields })),
  };
}
/** POST /api/baskets/:id/sync { since, changes }: applies the device's changes, answers what it has not seen. */
export async function sync(env: Env, account: string, id: string, b: Body): Promise<Response> {
  const at = await useBasket(env, account, id);
  const changes = checked(b.changes ?? []);
  const since = typeof b.since === 'number' && b.since >= 0 ? Math.floor(b.since) : 0;
  if (changes.length) await apply(env, id, changes);
  else if (at.seq <= since) return json({ seq: since, rows: [] } satisfies SyncView);
  return json(await rowsAfter(env, id, since));
}

// ===== Sharing =====

/** GET /api/share-options: my groups, their sub-groups and people. */
export async function shareOptions(env: Env, account: string): Promise<Response> {
  const at = await reach(env, account);
  if (!env.PL || !at.groups.length) return json([]);
  const ids = JSON.stringify(at.groups);
  const all = async <T>(sql: string): Promise<T[]> => (await env.PL!.prepare(sql).bind(ids).all<T>()).results;
  type Named = { id: string; name: string; group_id: string };
  const groups = await all<{ id: string; name: string }>(`SELECT id, name FROM groups WHERE id ${inJson} ORDER BY name`),
    families = await all<Named>(`SELECT id, name, group_id FROM families WHERE group_id ${inJson} ORDER BY pos, name`),
    people = await all<Named>(`SELECT id, name, group_id FROM members WHERE active=1 AND in_memory=0 AND group_id ${inJson} ORDER BY name`);
  const pick = (xs: Named[], g: string) => xs.filter(x => x.group_id === g).map(({ id, name }) => ({ id, name }));
  return json(
    groups.map(g => ({
      ...g,
      families: pick(families, g.id),
      people: pick(people, g.id).filter(p => !at.members.includes(p.id)),
    })) satisfies ShareGroup[],
  );
}
export async function sharesOf(env: Env, account: string, id: string): Promise<Response> {
  await ownBasket(env, account, id);
  const r = await env.DB.prepare('SELECT kind, target AS id FROM basket_shares WHERE basket_id=?').bind(id).all<ShareTarget>();
  return json(r.results);
}
/** PUT /api/baskets/:id/shares { shares }: exactly these, each in one of the owner's groups. */
export async function saveShares(env: Env, account: string, id: string, b: Body): Promise<Response> {
  await ownBasket(env, account, id);
  const at = await reach(env, account);
  if (!Array.isArray(b.shares) || b.shares.length > 100) fail(400, 'basket.badShare');
  const rows: { kind: ShareKind; target: string; group: string }[] = [];
  for (const raw of b.shares) {
    const s = raw as Partial<ShareTarget> | null;
    if (!s || typeof s.id !== 'string') fail(400, 'basket.badShare');
    let group: string | undefined;
    if (s.kind === 'group') group = s.id;
    else if (s.kind === 'family' || s.kind === 'member')
      group = (
        await env
          .PL!.prepare(
            s.kind === 'family' ? 'SELECT group_id FROM families WHERE id=?' : 'SELECT group_id FROM members WHERE id=? AND active=1',
          )
          .bind(s.id)
          .first<{ group_id: string }>()
      )?.group_id;
    if (!group || !at.groups.includes(group)) fail(403, 'basket.badShare');
    rows.push({ kind: s.kind!, target: s.id, group });
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM basket_shares WHERE basket_id=?').bind(id),
    ...rows.map(r =>
      env.DB.prepare('INSERT OR IGNORE INTO basket_shares (basket_id, kind, target, group_id) VALUES (?,?,?,?)').bind(
        id,
        r.kind,
        r.target,
        r.group,
      ),
    ),
  ]);
  return json({ ok: true });
}
