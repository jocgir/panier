// The server's sentences, from locales/server/ (ICU MessageFormat), through descaps-common's i18n runtime. French
// defines the keys; a language without a catalog yet reads English.
import { createI18n } from 'descaps-common/i18n';
import fr from '../locales/server/fr.json' with { type: 'json' };
import en from '../locales/server/en.json' with { type: 'json' };

export type MessageKey = keyof typeof fr;
export type { Params } from 'descaps-common/i18n';
export const CATALOGS = { fr, en };
export const { t } = createI18n<MessageKey>(CATALOGS);
