// Small helpers: responses, errors and ids.
import type { MessageKey, Params } from './i18n.ts';

export const now = (): string => new Date().toISOString();
export const rid = (n = 12): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
/** A refusal to show the person: an HTTP status and a message key. The router sends it in the request's language. */
export class HttpError extends Error {
  status: number;
  key: MessageKey;
  params: Params;
  constructor(status: number, key: MessageKey, params: Params = {}) {
    super(key);
    this.status = status;
    this.key = key;
    this.params = params;
  }
}
export function fail(status: number, key: MessageKey, params?: Params): never {
  throw new HttpError(status, key, params);
}
export const clip = (s: unknown, n: number): string | null =>
  (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '') || null;
export const sha256 = async (s: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
export const esc = (s: string): string => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** `IN (…)` with one bound value, a JSON array. */
export const inJson = 'IN (SELECT value FROM json_each(?))';
