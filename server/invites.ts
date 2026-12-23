// Inviting people to a basket by email, whatever their groups: nothing is written in Potluck's groups. The invited
// person signs in with that address (or signs up) and accepts; an invitation never opens a basket by itself.
import { accountEmails, accountsConfig, normEmail, sendAccountMail, throttle, validEmail, type Lang } from 'descaps-common';
import type { InviteView, InvitedView } from '../shared/api.ts';
import type { Account } from './account.ts';
import { ownBasket } from './baskets.ts';
import { t } from './i18n.ts';
import { frame } from './mail.ts';
import type { Body, Env } from './types.ts';
import { esc, fail, inJson, json, now } from './util.ts';

const MAX_INVITES = 30;
const DAY = 86_400_000;
/** Emails a day: from one account, and to one address. Signing in shares the same mail quota. */
const PER_ACCOUNT = 10,
  PER_ADDRESS = 3;

const emailsOf = async (env: Env, account: string): Promise<string[]> => (await accountEmails(env.PL!, account)).emails.map(e => e.email);

/** GET /api/baskets/:id/invites: whom the owner invited. */
export async function invitesOf(env: Env, account: string, id: string): Promise<Response> {
  await ownBasket(env, account, id);
  const r = await env.DB.prepare(
    'SELECT email, account IS NOT NULL AS accepted FROM basket_invites WHERE basket_id=? ORDER BY created, email',
  )
    .bind(id)
    .all<{ email: string; accepted: number }>();
  return json(r.results.map(i => ({ email: i.email, accepted: !!i.accepted })) satisfies InvitedView[]);
}
/** POST /api/baskets/:id/invites { email }: invites, or sends the email again while the invitation waits. */
export async function invite(env: Env, req: Request, a: Account, id: string, b: Body, lang: Lang): Promise<Response> {
  await ownBasket(env, a.id, id);
  const email = normEmail(b.email);
  if (!validEmail(email)) fail(400, 'invite.badEmail');
  const mine = await emailsOf(env, a.id);
  const from = a.email ?? mine[0] ?? fail(403, 'invite.needEmail');
  if (mine.includes(email)) fail(400, 'invite.yourself');
  const all = (
    await env.DB.prepare('SELECT email, account FROM basket_invites WHERE basket_id=?')
      .bind(id)
      .all<{ email: string; account: string | null }>()
  ).results;
  const was = all.find(i => i.email === email);
  if (was?.account) return json({ ok: true });
  if (!was && all.length >= MAX_INVITES) fail(400, 'invite.tooMany', { max: MAX_INVITES });
  await throttle(env.PL!, `invite:${a.id}`, PER_ACCOUNT, DAY, 'account.tooManyMailsToday');
  await throttle(env.PL!, `invite-to:${email}`, PER_ADDRESS, DAY, 'account.tooManyMailsToday');
  const url = `${new URL(req.url).origin}/#signin`,
    app = t(lang, 'mail.appName'),
    body = t(lang, 'invite.mailBody', { from }),
    how = t(lang, 'invite.mailHow', { email }),
    ignore = t(lang, 'invite.mailIgnore');
  const html = frame(
    app,
    `<p>${esc(body)}</p><p style="margin:22px 0"><a href="${esc(url)}" style="background:#d42a1e;color:#fff;padding:12px 20px;border-radius:12px;font-weight:700;text-decoration:none">${esc(t(lang, 'invite.mailOpen'))}</a></p><p>${esc(how)}</p><p style="color:#777;font-size:13px">${esc(ignore)}</p>`,
  );
  const cfg = accountsConfig(env.PL, env.ACCOUNTS_SECRET, env.DEV === '1');
  await sendAccountMail(
    cfg,
    email,
    { subject: t(lang, 'invite.mailSubject', { from }), text: `${body}\n${url}\n\n${how}\n${ignore}`, html },
    app,
  );
  // Kept once the email is gone: a failed one leaves no invitation the owner would believe sent.
  await env.DB.prepare('INSERT OR IGNORE INTO basket_invites (basket_id, email, created) VALUES (?,?,?)').bind(id, email, now()).run();
  return json({ ok: true });
}
/** DELETE /api/baskets/:id/invites/:email: takes the invitation back, or the access it gave. */
export async function uninvite(env: Env, account: string, id: string, email: string): Promise<Response> {
  await ownBasket(env, account, id);
  await env.DB.prepare('DELETE FROM basket_invites WHERE basket_id=? AND email=?').bind(id, normEmail(email)).run();
  return json({ ok: true });
}

/** The invitations waiting for this account, by its confirmed addresses. */
export async function waitingFor(env: Env, account: string): Promise<InviteView[]> {
  const r = await env.DB.prepare(
    `SELECT DISTINCT b.id, b.name, b.owner FROM basket_invites i JOIN baskets b ON b.id=i.basket_id
     WHERE i.account IS NULL AND b.owner<>?1 AND i.email IN (SELECT value FROM json_each(?2)) ORDER BY b.id`,
  )
    .bind(account, JSON.stringify(await emailsOf(env, account)))
    .all<{ id: string; name: string; owner: string }>();
  if (!r.results.length) return [];
  const owners = (
    await env
      .PL!.prepare(`SELECT id, email FROM accounts WHERE id ${inJson}`)
      .bind(JSON.stringify(r.results.map(i => i.owner)))
      .all<{ id: string; email: string | null }>()
  ).results;
  return r.results.map(i => ({ basket: i.id, name: i.name, from: owners.find(o => o.id === i.owner)?.email ?? '' }));
}
/** POST /api/invites/:id: accepts. */
export async function accept(env: Env, account: string, id: string): Promise<Response> {
  const r = await env.DB.prepare(`UPDATE basket_invites SET account=? WHERE basket_id=? AND account IS NULL AND email ${inJson}`)
    .bind(account, id, JSON.stringify(await emailsOf(env, account)))
    .run();
  return r.meta.changes ? json({ ok: true }) : fail(404, 'invite.gone');
}
/** DELETE /api/invites/:id: declines the invitation, or leaves the basket it opened. */
export async function leave(env: Env, account: string, id: string): Promise<Response> {
  await env.DB.prepare(
    `DELETE FROM basket_invites WHERE basket_id=?1 AND (account=?2 OR (account IS NULL AND email IN (SELECT value FROM json_each(?3))))`,
  )
    .bind(id, account, JSON.stringify(await emailsOf(env, account)))
    .run();
  return json({ ok: true });
}
