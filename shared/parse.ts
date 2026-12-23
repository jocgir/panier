// Reading what a person types, says or pastes: « 2 L de lait », « 3 citrons », « - 1 boîte de vis », « poulet 9,99 $ ».

const UNITS =
  'kg|g|mg|lb|lbs|livres?|oz|ml|cl|l|litres?|liters?|tasses?|cups?|bo[iî]tes?|box|boxes|cans?|conserves?|paquets?|packs?|packages?|sacs?|bags?|bouteilles?|bottles?|douzaines?|dozens?|dz|rouleaux?|rolls?|bottes?|bunch|bunches|pots?|jars?|gousses?|cloves?|tranches?|slices?|m|cm|pi|po|ft|in';
const AMOUNT = String.raw`\d+(?:[.,/]\d+)?(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]`;
const QTY = new RegExp(
  String.raw`^((?:${AMOUNT})(?:\s*(?:-|à|x|×)\s*(?:${AMOUNT}))?(?:\s*(?:${UNITS})(?=[\s.]|$)\.?)?)\s+(?:(?:de|du|des|of)\s+|d['’]\s*)?(.+)$`,
  'iu',
);
const WORDS: Record<string, string> = {
  un: '1',
  une: '1',
  deux: '2',
  trois: '3',
  quatre: '4',
  cinq: '5',
  six: '6',
  sept: '7',
  huit: '8',
  neuf: '9',
  dix: '10',
  douze: '12',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  twelve: '12',
};

export interface Wanted {
  name: string;
  qty?: string;
}
/** One line: its quantity, if it starts with one, and what is wanted. Null for an empty line or a heading (« Sauce : »). */
export function parseWanted(line: string): Wanted | null {
  let s = line
    .replace(/\s+/g, ' ')
    .replace(/^\s*(?:[-–—•*·]|\[[ x]?\]|☐|\d+[.)](?=\s))\s*/iu, '')
    .trim();
  if (!s || /[:：]$/.test(s)) return null;
  // Spoken numbers count only before something else (« deux litres de lait »), never alone.
  s = s.replace(/^(\p{L}+)(?=\s+\S)/u, w => WORDS[w.toLowerCase()] ?? w);
  const m = s.match(QTY);
  const name = (m ? m[2]! : s).slice(0, 120);
  return m ? { name: name[0]!.toUpperCase() + name.slice(1), qty: m[1]!.trim() } : { name: name[0]!.toUpperCase() + name.slice(1) };
}
/** Several lines (a pasted list), or one. */
export const parseLines = (text: string): Wanted[] =>
  text
    .split(/\r?\n/)
    .map(parseWanted)
    .filter((x): x is Wanted => !!x);

/** A flyer's line: a name and its price (« Poulet entier 9,99 $ », « Coffee $15.97 »). « 2/5,00 $ » is the price of one. */
export function parseSpecial(line: string): { name: string; price: number } | null {
  const s = line.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  const m = s.match(
    /(?:(\d{1,2})\s*(?:\/|pour|for)\s*)?\$?\s?(\d{1,5}(?:[.,]\d{2})|\d{1,5}(?=\s?\$)|(?<=\$\s?)\d{1,5})\s?\$?(?:\s*(?:\/|le |la |ch\b|ch\.|chacun|each|ea\b).*)?$/i,
  );
  if (!m) return null;
  const name = s
    .slice(0, m.index)
    .replace(/[\s:–—\-,.@]+$/, '')
    .replace(/^[-–—•*·]\s*/, '');
  const price = Math.round((Number(m[2]!.replace(',', '.')) / (Number(m[1]) || 1)) * 100) / 100;
  if (!/\p{L}{2}/u.test(name) || !(price > 0)) return null;
  return { name: name[0]!.toUpperCase() + name.slice(1, 120), price };
}
