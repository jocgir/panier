// Who is signed in: descaps.ca's shared accounts (descaps-common), in the shared database (Potluck's, binding PL, whose
// schema Panier never changes). The session cookie is for the whole domain: one sign-in is valid in every app.
import {
  accountApi,
  accountMail,
  accountsConfig,
  appImageIds,
  imageUrl,
  isLang,
  sendAccountMail,
  serveImage,
  sessionAccount,
  sessionCookies,
  setAccountLang,
  signInApi,
} from 'descaps-common';
import type { AccountsConfig, CodePurpose, Lang } from 'descaps-common';
import type { SessionView } from '../shared/api.ts';
import { basketsOf } from './baskets.ts';
import { t } from './i18n.ts';
import { waitingFor } from './invites.ts';
import { frame } from './mail.ts';
import type { Body, Env } from './types.ts';
import { fail, json } from './util.ts';

export interface Account {
  id: string;
  email: string | null;
}
export async function needAccount(env: Env, req: Request): Promise<Account> {
  const s = env.PL ? await sessionAccount(env.PL, req) : null;
  return s ? { id: s.id, email: s.email } : fail(401, 'account.loginRequired');
}

const IMAGES = '/api/account-images';
/** The address of the account's picture in Panier: the one chosen for it, or the default one. */
async function pictureOf(env: Env, account: string): Promise<string | null> {
  // Without its picture, the menu still works.
  const ids: Record<string, string> = await appImageIds(env.PL!, [account], 'panier').catch(() => ({}));
  return ids[account] ? imageUrl(IMAGES, ids[account]) : null;
}
/** GET /api/account-images/:id: a picture of the account signed in, and of nobody else. */
export async function picture(env: Env, account: string, id: string): Promise<Response> {
  const own = await env.PL!.prepare('SELECT 1 FROM account_images WHERE id=? AND account_id=?').bind(id, account).first();
  return own ? serveImage(env.PL!, id) : fail(404, 'request.notFound');
}
/** GET /api/session */
export async function sessionView(env: Env, req: Request): Promise<Response> {
  const s = env.PL ? await sessionAccount(env.PL, req) : null;
  const enabled = !!(env.PL && env.ACCOUNTS_SECRET);
  if (!s)
    return json({
      enabled,
      signedIn: false,
      id: null,
      email: null,
      image: null,
      lang: null,
      baskets: [],
      invites: [],
    } satisfies SessionView);
  const r = json({
    enabled,
    signedIn: true,
    id: s.id,
    email: s.email,
    image: await pictureOf(env, s.id),
    lang: s.lang,
    baskets: await basketsOf(env, s.id),
    invites: await waitingFor(env, s.id),
  } satisfies SessionView);
  // The session was just extended (once a day): its cookie is set again for as long.
  if (s.refresh) for (const c of sessionCookies(req, s.token, env.COOKIE_DOMAIN)) r.headers.append('set-cookie', c);
  return r;
}
/** PUT /api/lang: the language chosen follows the account to its other devices and apps. */
export async function saveLang(env: Env, req: Request, b: Body): Promise<Response> {
  const a = await needAccount(env, req);
  if (!isLang(b.lang)) fail(400, 'request.badLang');
  await setAccountLang(env.PL!, a.id, b.lang);
  return json({ ok: true });
}

function config(env: Env): AccountsConfig {
  const dev = env.DEV === '1';
  return accountsConfig(env.PL, env.ACCOUNTS_SECRET, dev, dev && env.OFFLINE === '1' ? { breachCheck: false } : {});
}
/** Emails a code in Panier's frame; on a local run, gives it back for the page to show. */
async function sendCode(cfg: AccountsConfig, req: Request, lang: Lang, purpose: CodePurpose, to: string, code: string) {
  const app = t(lang, 'mail.appName'),
    mail = accountMail(purpose, { code, app, host: new URL(req.url).host }, lang);
  const sent = await sendAccountMail(cfg, to, { ...mail, html: frame(app, mail.html) }, app);
  return sent.simulated ? { devCode: code } : {};
}
/** /api/auth/…: descaps-common's sign-in. */
export async function authRoute(env: Env, req: Request, path: string, body: Body, lang: Lang): Promise<Response> {
  const cfg = config(env);
  const r = await signInApi(cfg, req, {
    path,
    body,
    domain: env.COOKIE_DOMAIN ?? null,
    ip: req.headers.get('cf-connecting-ip'),
    sendCode: (purpose, to, code) => sendCode(cfg, req, lang, purpose, to, code),
  });
  return r ?? fail(404, 'request.notFound');
}
/** /api/account…: descaps-common's « My account », where the picture used in Panier is chosen. The pictures themselves
 *  are served by picture() above, to their owner only. */
export async function accountRoute(env: Env, req: Request, path: string, body: Body, lang: Lang): Promise<Response> {
  await needAccount(env, req);
  const cfg = config(env);
  const r = await accountApi(cfg, req, {
    app: 'panier',
    path,
    body,
    domain: env.COOKIE_DOMAIN ?? null,
    imageBase: IMAGES,
    sendCode: (purpose, to, code) => sendCode(cfg, req, lang, purpose, to, code),
    sendNotice: (to, mail) => {
      const app = t(lang, 'mail.appName');
      return sendAccountMail(cfg, to, { ...mail, html: frame(app, mail.html) }, app);
    },
  });
  return r ?? fail(404, 'request.notFound');
}
