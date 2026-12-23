// The catalogs: French and English have the same keys and arguments, and every message formats. Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createI18n, type Params } from 'descaps-common/i18n';
import serverEn from '../locales/server/en.json' with { type: 'json' };
import serverFr from '../locales/server/fr.json' with { type: 'json' };
import uiEn from '../locales/ui/en.json' with { type: 'json' };
import uiFr from '../locales/ui/fr.json' with { type: 'json' };

const args = (s: string): string[] => [...new Set([...s.matchAll(/\{(\w+)(?=[,}])/g)].map(m => m[1]!))].sort();
test('French and English say the same things', () => {
  for (const [fr, en] of [
    [uiFr, uiEn],
    [serverFr, serverEn],
  ] as Record<string, string>[][]) {
    assert.deepEqual(Object.keys(en!), Object.keys(fr!));
    const { t } = createI18n<string>({ fr: fr!, en: en! });
    for (const k of Object.keys(fr!)) {
      const params: Params = Object.fromEntries(args(fr![k]!).map(a => [a, a === 'date' ? new Date(0) : 2]));
      for (const l of ['fr', 'en'] as const) assert.doesNotMatch(t(l, k, params), /[{}]/, `${l} ${k}`);
    }
  }
});
