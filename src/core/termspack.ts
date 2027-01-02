// Private Bedingungsdatei: Produkte mit ihren Leistungen als JSON-Datei statt im Programmcode. Die App speichert sie
// verschlüsselt auf dem Gerät und gibt sie nur über den verschlüsselten Austausch weiter.
//
// Die Datei kommt von außen, deshalb wird jede Angabe geprüft: Es werden nur bekannte Felder mit dem erwarteten Typ
// übernommen, Links nur mit https, tel und mailto. Suchmuster stehen als { "re": "…", "flags": "i" } in der Datei.
import type { PrivateTerms } from './catalog/registry';
import type { Product, Publisher } from './catalog/types';
import { LINES } from './catalog/lines';

export const TERMS_FORMAT = 'versicherungen-bedingungen';
const MAX_SIZE = 5_000_000;

export interface TermsPack extends PrivateTerms {
  format: typeof TERMS_FORMAT;
  version: 1;
  /** Erstellungszeitpunkt (ISO) – beim Austausch gilt die neuere Datei. */
  created: string;
}

export class TermsPackError extends Error {}

type Check = (v: unknown, path: string) => unknown;
const fail = (path: string, what: string): never => { throw new TermsPackError(`Die Bedingungsdatei ist fehlerhaft (${path}: ${what}).`); };
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const str: Check = (v, p) => (typeof v === 'string' && v.length <= 20_000 ? v : fail(p, 'Text erwartet'));
const num: Check = (v, p) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(p, 'Zahl erwartet'));
const bool: Check = (v, p) => (typeof v === 'boolean' ? v : fail(p, 'ja/nein erwartet'));
const oneOf = (...list: string[]): Check => (v, p) => (list.includes(v as string) ? v : fail(p, 'unbekannter Wert'));
const list = (c: Check): Check => (v, p) => (Array.isArray(v) ? v.map((x, i) => c(x, `${p}[${i}]`)) : fail(p, 'Liste erwartet'));
const record = (c: Check): Check => (v, p) => (isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, c(x, `${p}.${k}`)])) : fail(p, 'Angaben erwartet'));
/** Objekt mit genau diesen Feldern; Felder mit „?“ am Ende dürfen fehlen, unbekannte werden verworfen. */
const obj = (fields: Record<string, Check>): Check => (v, p) => {
  if (!isObject(v)) return fail(p, 'Angaben erwartet');
  const out: Record<string, unknown> = {};
  for (const [name, c] of Object.entries(fields)) {
    const key = name.replace(/\?$/, '');
    const x = Object.hasOwn(v, key) ? v[key] : undefined;
    if (x === undefined) { if (key === name) fail(`${p}.${key}`, 'fehlt'); continue; }
    out[key] = c(x, `${p}.${key}`);
  }
  return out;
};
const regex: Check = (v, p) => {
  const r = obj({ re: str, 'flags?': str })(v, p) as { re: string; flags?: string };
  if (r.re.length > 300 || !/^[iu]*$/.test(r.flags ?? '')) fail(p, 'Suchmuster nicht erlaubt');
  try { return new RegExp(r.re, r.flags); } catch { return fail(p, 'Suchmuster ungültig'); }
};
const href = (re: RegExp): Check => (v, p) => (re.test(str(v, p) as string) ? v : fail(p, 'Link nicht erlaubt'));
const byVariant: Check = (v, p) => (typeof v === 'string' ? str(v, p) : record(str)(v, p));
const verdict = oneOf('ja', 'teilweise', 'nein');

const condition = obj({ 'notPaidWith?': str, 'rentalNotPaidWith?': str, 'overDays?': num, 'region?': str, 'flight?': bool, 'cruise?': bool, 'rentalCar?': bool, 'over80?': bool });
const product = obj({
  id: str, line: oneOf(...Object.keys(LINES)), name: str, insurer: str, 'agency?': str,
  match: list(obj({ in: list(oneOf('product', 'insurer', 'agency', 'text')), re: regex, 'not?': bool, 'first?': bool })),
  variants: list(obj({ id: str, name: str, 'hint?': str })), 'variantLabel?': str,
  'deductibles?': list(obj({ value: num, label: str })),
  modules: list(obj({ id: str, name: str, match: regex, summary: str })),
  facts: list(obj({ label: str, value: byVariant, 'hint?': str })),
  benefits: list(obj({
    id: str, group: str, title: str, plain: str, 'examples?': list(str), 'limit?': byVariant, 'waiting?': byVariant, 'modules?': list(str),
    'notCovered?': list(str), 'ref?': str, 'fact?': str, 'condition?': str, 'topics?': list(str), 'rank?': str,
  })),
  sections: list(obj({ id: str, title: str, icon: str, 'intro?': str, items: list(obj({ 'title?': str, text: byVariant })) })),
  situations: list(obj({
    id: str, question: str, keywords: str, answer: byVariant, 'benefit?': str, 'modules?': list(str),
    verdict: (v, p) => (typeof v === 'string' ? verdict(v, p) : record(verdict)(v, p)),
  })),
  noticeMonths: num, 'increaseNoticeMonths?': num,
  contacts: list(obj({ label: str, value: str, 'href?': href(/^(?:https:\/\/|tel:|mailto:)/i) })),
  sources: list(obj({ title: str, url: href(/^https:\/\//i), 'code?': str, 'stand?': str, 'note?': str })),
  'manual?': obj({ 'fee?': num, 'feeHint?': str, 'numberLabel?': str }),
  disclaimer: str, 'claimDeadline?': str, 'topicNotes?': record(str),
  'trip?': obj({
    'payer?': obj({ id: str, label: str }),
    rules: list(obj({ 'benefits?': list(str), 'when?': condition, ok: bool, 'why?': str })),
    tips: list(obj({ when: condition, text: str })),
  }),
  'travelHints?': list(obj({ title: str, text: str })),
});
const publisher = obj({ name: str, short: str, match: regex, 'family?': obj({ name: str, match: regex }) });

/** Liest und prüft eine private Bedingungsdatei. */
export function decodeTerms(text: string): TermsPack {
  if (text.length > MAX_SIZE) throw new TermsPackError('Die Bedingungsdatei ist zu groß.');
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { raw = undefined; }
  if (!isObject(raw) || raw.format !== TERMS_FORMAT) throw new TermsPackError('Das ist keine Bedingungsdatei der Versicherungs-App.');
  if (raw.version !== 1) throw new TermsPackError('Diese Bedingungsdatei braucht eine neuere Version der App.');
  const created = str(raw.created, 'created') as string;
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(created) || Number.isNaN(Date.parse(created))) fail('created', 'Zeitpunkt erwartet');
  const products = list(product)(raw.products, 'products') as Product[];
  if (!products.length) fail('products', 'keine Produkte enthalten');
  if (new Set(products.map((p) => p.id)).size !== products.length) fail('products', 'Kennung doppelt');
  return {
    format: TERMS_FORMAT, version: 1, created, products,
    publishers: list(publisher)(raw.publishers ?? [], 'publishers') as Publisher[],
    topicAdvice: record(str)(raw.topicAdvice ?? {}, 'topicAdvice') as Record<string, string>,
  };
}

export const encodeTerms = (pack: TermsPack): string =>
  JSON.stringify(pack, (_k, v) => (v instanceof RegExp ? { re: v.source, flags: v.flags } : v));
