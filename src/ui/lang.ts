// The page's language and its sentences (descaps-common's i18n): the `lang` cookie shared by every app of descaps.ca,
// else the account's choice, else the browser's, else English. French and English for now; the others read English.
import { createI18n, langCookie, langOf, locale, pageChoice, type LangChoice, type Params } from 'descaps-common/i18n';
import en from '../../locales/ui/en.json' with { type: 'json' };
import fr from '../../locales/ui/fr.json' with { type: 'json' };

export type MessageKey = keyof typeof fr;
const { t } = createI18n<MessageKey>({ fr, en });
export const choose = (account?: string | null): LangChoice =>
  pageChoice(document.cookie, navigator.languages || [navigator.language], account);
let current: LangChoice = choose();
export const lang = (): LangChoice => current;
export function useLang(l: LangChoice): void {
  current = l;
  document.documentElement.lang = locale(langOf(l) === 'fr' ? l : 'en');
}
export function setLang(l: LangChoice): void {
  useLang(l);
  const host = location.hostname;
  const shared = host.includes('.') && !/^[\d.]+$/.test(host) && !/\.(pages|workers)\.dev$/.test(host);
  document.cookie = langCookie(l, shared ? host.split('.').slice(-2).join('.') : undefined);
}
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const tx = (key: MessageKey, params: Params = {}): string => t(current, key, params);
/** The same, for HTML. */
export const h = (key: MessageKey, params: Params = {}): string => esc(tx(key, params));
export const money = (n: number): string =>
  new Intl.NumberFormat(locale(current), { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' }).format(n);
export const compare = (a: string, b: string): number => a.localeCompare(b, locale(current));
