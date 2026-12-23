// Who is signed in: descaps.ca's shared accounts (descaps-common), in the shared database (Potluck's, binding PL, whose
// schema Panier never changes). The session cookie is for the whole domain: one sign-in is valid in every app.
import {
  accountMail,
  accountsConfig,
  isLang,
  sendAccountMail,
  sessionAccount,
  sessionCookies,
  setAccountLang,
  signInApi,
} from 'descaps-common';
import type { Lang } from 'descaps-common';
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

/** GET /api/session */
export async function sessionView(env: Env, req: Request): Promise<Response> {
  const s = env.PL ? await sessionAccount(env.PL, req) : null;
  const enabled = !!(env.PL && env.ACCOUNTS_SECRET);
  if (!s) return json({ enabled, signedIn: false, id: null, email: null, lang: null, baskets: [], invites: [] } satisfies SessionView);
  const r = json({
    enabled,
    signedIn: true,
    id: s.id,
    email: s.email,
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

/** /api/auth/…: descaps-common's sign-in, its codes emailed in Panier's frame (shown on the page on a local run). */
export async function authRoute(env: Env, req: Request, path: string, body: Body, lang: Lang): Promise<Response> {
  const cfg = accountsConfig(
    env.PL,
    env.ACCOUNTS_SECRET,
    env.DEV === '1',
    env.DEV === '1' && env.OFFLINE === '1' ? { breachCheck: false } : {},
  );
  const r = await signInApi(cfg, req, {
    path,
    body,
    domain: env.COOKIE_DOMAIN ?? null,
    ip: req.headers.get('cf-connecting-ip'),
    sendCode: async (purpose, to, code) => {
      const app = t(lang, 'mail.appName'),
        mail = accountMail(purpose, { code, app, host: new URL(req.url).host }, lang);
      const html = frame(app, mail.html);
      const sent = await sendAccountMail(cfg, to, { ...mail, html }, app);
      return sent.simulated ? { devCode: code } : {};
    },
  });
  return r ?? fail(404, 'request.notFound');
}
