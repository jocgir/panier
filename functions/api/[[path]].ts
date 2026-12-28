// Panier: the API (Cloudflare Pages Functions + D1). This file only routes requests: the code is in server/, the rules
// shared with the page in shared/. Errors are { error, code }, in the request's language.
import { pickLang, Refusal, type Lang } from 'descaps-common';
import { accountRoute, authRoute, needAccount, picture, saveLang, sessionView } from '../../server/account.ts';
import { createBasket, deleteBasket, renameBasket, saveShares, shareOptions, sharesOf, sync } from '../../server/baskets.ts';
import { t } from '../../server/i18n.ts';
import { accept, invite, invitesOf, leave, uninvite } from '../../server/invites.ts';
import { createToken, listTokens, revokeToken, v1Add, v1Done, v1Items } from '../../server/tokens.ts';
import type { Body, Env } from '../../server/types.ts';
import { fail, HttpError, json } from '../../server/util.ts';
import type { ErrorResponse } from '../../shared/api.ts';

type Handler = (env: Env, req: Request, body: Body, p: Record<string, string>, lang: Lang) => Promise<Response>;
const routes: { method: string; re: RegExp; fn: Handler }[] = [];
const on = (method: string, pattern: string, fn: Handler): void => {
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
};
/** A route for a signed-in account. */
const mine = (
  method: string,
  pattern: string,
  fn: (env: Env, account: string, body: Body, p: Record<string, string>) => Promise<Response>,
): void => on(method, pattern, async (env, req, b, p) => fn(env, (await needAccount(env, req)).id, b, p));

on('GET', '/session', (env, req) => sessionView(env, req));
on('PUT', '/lang', (env, req, b) => saveLang(env, req, b));
on('POST', '/auth(?:/.*)?', (env, req, b, p, lang) => authRoute(env, req, new URL(req.url).pathname.replace(/^\/api\/auth/, ''), b, lang));
// « My account ». Not GET /account/images/:id, which would serve a picture to anyone: /account-images/:id does it.
const account: Handler = (env, req, b, p, lang) =>
  accountRoute(env, req, new URL(req.url).pathname.replace(/^\/api\/account/, ''), b, lang);
on('GET', '/account', account);
on('POST', '/account/.+', account);
mine('GET', '/account-images/:id', (env, a, b, { id }) => picture(env, a, id!));
mine('POST', '/baskets', (env, a, b) => createBasket(env, a, b));
mine('PUT', '/baskets/:id', (env, a, b, { id }) => renameBasket(env, a, id!, b));
mine('DELETE', '/baskets/:id', (env, a, b, { id }) => deleteBasket(env, a, id!));
mine('POST', '/baskets/:id/sync', (env, a, b, { id }) => sync(env, a, id!, b));
mine('GET', '/baskets/:id/shares', (env, a, b, { id }) => sharesOf(env, a, id!));
mine('PUT', '/baskets/:id/shares', (env, a, b, { id }) => saveShares(env, a, id!, b));
mine('GET', '/baskets/:id/invites', (env, a, b, { id }) => invitesOf(env, a, id!));
on('POST', '/baskets/:id/invites', async (env, req, b, { id }, lang) => invite(env, req, await needAccount(env, req), id!, b, lang));
mine('DELETE', '/baskets/:id/invites/:email', (env, a, b, { id, email }) => uninvite(env, a, id!, email!));
mine('POST', '/invites/:id', (env, a, b, { id }) => accept(env, a, id!));
mine('DELETE', '/invites/:id', (env, a, b, { id }) => leave(env, a, id!));
mine('GET', '/share-options', (env, a) => shareOptions(env, a));
mine('GET', '/baskets/:id/tokens', (env, a, b, { id }) => listTokens(env, a, id!));
mine('POST', '/baskets/:id/tokens', (env, a, b, { id }) => createToken(env, a, id!, b));
mine('DELETE', '/baskets/:id/tokens/:token', (env, a, b, { id, token }) => revokeToken(env, a, id!, token!));
on('GET', '/v1/items', (env, req) => v1Items(env, req));
on('POST', '/v1/items', (env, req, b) => v1Add(env, req, b));
on('POST', '/v1/items/:id/done', (env, req, b, { id }) => v1Done(env, req, id!, b));

const MAX_JSON = 400_000;

export async function onRequest({ request, env, params }: EventContext<Env, 'path', unknown>): Promise<Response> {
  const path = '/' + ([] as string[]).concat(params.path || []).join('/');
  const lang = pickLang(request);
  try {
    for (const r of routes) {
      const m = r.method === request.method && path.match(r.re);
      if (!m) continue;
      let body: Body = {};
      if (request.method === 'POST' || request.method === 'PUT') {
        const text = await request.text();
        if (text.length > MAX_JSON) fail(413, 'request.tooBig');
        try {
          body = text ? JSON.parse(text) : {};
        } catch {
          fail(400, 'request.badJson');
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      const p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      return await r.fn(env, request, body, p, lang);
    }
    fail(404, 'request.notFound');
  } catch (e) {
    if (e instanceof HttpError) return json({ error: t(lang, e.key, e.params), code: e.key } satisfies ErrorResponse, e.status);
    if (e instanceof Refusal) return json({ error: e.text(lang), code: e.key } satisfies ErrorResponse, e.status);
    console.error(e);
    return json({ error: t(lang, 'request.serverError'), code: 'request.serverError' } satisfies ErrorResponse, 500);
  }
}
