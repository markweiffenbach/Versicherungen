// Vertragsangaben, die nicht in den Bedingungen stehen, sondern im eigenen Vertrag: Versicherungs- bzw. Deckungssumme,
// Wohnfläche, Fahrrad-Höchstbetrag, Tarifart, Bündelrabatt. Gelesen aus Versicherungsscheinen und Vertragsübersichten.
import type { Fact } from './model';

const MONEY = /\d{1,3}(?:\.\d{3})*,\d{2}(?=\s*(?:€|EUR|Euro)?(?:\s|$))/g;
const toNumber = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
export const euro = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
const big = (s: string) => {
  const n = toNumber(s.replace(/,\d{2}$/, ''));
  return n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('de-DE')} Mio. €` : euro(n);
};

/** Wert hinter einer Bezeichnung in derselben Zeile – sonst undefined. */
export function sameLine(lines: string[], label: RegExp): string | undefined {
  for (const l of lines) {
    const m = new RegExp('^\\s*(?:' + label.source + ')\\s*:?\\s*(.+)$', 'i').exec(l);
    if (m && m[1].trim()) return m[1].trim();
  }
  return undefined;
}

/**
 * `loose`: Text aus Live Text, bei dem Bezeichnung und Wert getrennt stehen können – dann werden Beträge auch ohne
 * Bezeichnung in derselben Zeile zugeordnet. `premiumRaw` ist der Beitrag, der dabei nicht als Summe gelten darf.
 */
export function extractFacts(lines: string[], loose = false, premiumRaw?: string): Fact[] {
  const flat = lines.join('\n');
  const one = flat.replace(/\s+/g, ' ');
  const facts: Fact[] = [];
  const amounts = [...flat.matchAll(MONEY)].map((m) => m[0]);

  // Deckungssumme (Haftpflicht), z. B. „50.000.000 €“ oder „50.000.000,00 EUR“
  const coverLine = sameLine(lines, /Deckungssummen?|Versicherungssumme(?=[^\n]*\d{1,3}(?:\.\d{3}){2})/);
  const cover = (coverLine ?? (loose ? flat : '')).match(/(\d{1,3}(?:\.\d{3}){2,})(?:,\d{2})?\s*(?:€|EUR)/)?.[1];
  if (cover) {
    const perPerson = /(?:maximal|h(?:ö|oe)chstens)\s+(\d{1,3}(?:\.\d{3})+)(?:,\d{2})?\s*(?:€|EUR)\s*je\s+(?:gesch(?:ä|ae)digte|verletzte)\s+Person/i.exec(one)?.[1];
    facts.push({ label: 'Deckungssumme', value: big(cover) + (/pauschal/i.test(one) ? ' pauschal' : '') + (perPerson ? `, höchstens ${big(perPerson)} je verletzter Person` : '') });
  }
  // Fahrrad-Höchstbetrag: „Fahrraddiebstahl (insgesamt) bis 7.400,00 €“ oder Tabellenzeile „Fahrraddiebstahl   7.400,00 €   …“
  const bike = /Fahrrad\w*\s*(?:\([^)]*\))?\s*(?:bis|max(?:imal)?\.?)\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)\s*(?:€|EUR)/i.exec(flat)?.[1]
    ?? /^\s*Fahrrad(?:diebstahl)?\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s*(?:€|EUR)/im.exec(flat)?.[1];
  // Versicherungssumme (Hausrat)
  const sumRaw = !cover ? sameLine(lines, /Versicherungssumme/)?.match(MONEY)?.[0]
    ?? (loose && /versicherungssumme/i.test(flat) ? amounts.filter((a) => a !== premiumRaw && a !== bike && toNumber(a) >= 5000).sort((a, b) => toNumber(b) - toNumber(a))[0] : undefined) : undefined;
  if (sumRaw) facts.push({ label: 'Versicherungssumme', value: euro(toNumber(sumRaw)) });
  const area = /(?:Wohnfl(?:ä|ae)che[^\d\n]{0,20})?(\d{2,4}(?:,\d+)?)\s*(?:qm\b|m²|m2\b)/i.exec(flat)?.[1];
  if (area) facts.push({ label: 'Wohnfläche', value: `${area} m²` });
  if (bike) facts.push({ label: 'Fahrraddiebstahl', value: `bis ${euro(toNumber(bike.includes(',') ? bike : bike + ',00'))} insgesamt` });
  const tarif = /(?<![\wäöü])(Partnertarif|Familientarif|Single-?tarif|(?:Ö|Oe)ffentlicher Dienst|Seniorentarif|Startertarif|Paartarif)\b/i.exec(flat)?.[1];
  if (tarif) facts.push({ label: 'Tarifart', value: tarif + (/partner|paar/i.test(tarif) ? ' (Partner/in mitversichert)' : /familie/i.test(tarif) ? ' (Familie mitversichert)' : '') });
  const bundle = sameLine(lines, /B(?:ü|ue)ndelrabatt\s*\d?/)?.match(/\d{1,2}(?:,\d+)?\s*%/)?.[0]
    ?? /B(?:ü|ue)ndel(?:rabatt|nachlass)\s+in\s+H(?:ö|oe)he\s+von\s+(\d{1,2}(?:,\d+)?\s*%)/i.exec(one)?.[1];
  if (bundle) facts.push({ label: 'Bündelrabatt', value: bundle.replace(/\s+/g, ' ') });
  return facts;
}
