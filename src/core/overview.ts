// Vertragsübersichten (z. B. „Vertragsübersicht DOMCURA KomplettSchutz“) listen mehrere Verträge in einem Schreiben.
// Hier wird das Schreiben in die einzelnen Verträge zerlegt – mit Versicherungsnummer, Beginn, Umfang (Stufe und
// Bausteine), Tarifart, Summen und Jahresbeitrag. Funktioniert mit Text aus dem PDF und mit Text, der per Live Text aus
// einem Foto kopiert wurde (dort stehen Bezeichnungen und Werte oft nicht in derselben Zeile).
import { ISODate, parseDateDE } from './dates';
import type { Fact, Position } from './model';
import { ParsedDocument, detectLine, parseDocument, parseMoney } from './parse';

const SECTION = /^[^A-Za-zÄÖÜäöü]*((?:Privat)?haftpflicht|Hausrat|Rechtsschutz|Wohngeb(?:ä|ae)ude|Unfall|Glas|(?:Tier|Hunde|Pferde)halter-?haftpflicht|Haus-? und Grundbesitzer-?haftpflicht|Gew(?:ä|ae)sserschaden-?haftpflicht)-?versicherung\s*[*★☆\s]*$/i;
const END = /jahresbrutto\s*gesamt|gesamtbeitrag|summe\s+aller\s+vertr/i;
const LABEL = /^(Versicherungsnummer|Versicherungsbeginn|Zahlweise|Deckungssummen?|Versicherungssumme|Versicherungsumfang|Tarifart|Selbstbeteiligung|B(?:ü|ue)ndelrabatt\s*\d?|Starterrabatt|Jahresbruttopr(?:ä|ae)mie\*?|Bruttopr(?:ä|ae)mie gem\.?|Zahlweise\*|Risikoanschrift|Wohnfl(?:ä|ae)che|Mitversicherte Person(?:en)?)\b/i;
const NUMBER = /\b(?:[A-Z]{1,4}-)?\d{2,}(?:[-/]\d+){1,3}\b/;
const MONEY = /\d{1,3}(?:\.\d{3})*,\d{2}(?=\s*(?:€|EUR|Euro)?(?:\s|$))/g;
const NAMES: Record<string, string> = {
  haftpflicht: 'Privathaftpflicht', privathaftpflicht: 'Privathaftpflicht', hausrat: 'Hausrat', rechtsschutz: 'Rechtsschutz',
  wohngebaeude: 'Wohngebäude', 'wohngebäude': 'Wohngebäude', unfall: 'Unfall', glas: 'Glas',
};

export const isContractOverview = (text: string) => /vertrags(?:ü|ue)bersicht/i.test(text) && sections(text.split(/\r?\n/)).length > 0;

function sections(lines: string[]): { name: string; lines: string[] }[] {
  const out: { name: string; lines: string[] }[] = [];
  let cur: { name: string; lines: string[] } | undefined;
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (END.test(l)) { cur = undefined; if (out.length) break; continue; }
    const m = SECTION.exec(l);
    if (m) { cur = { name: m[1], lines: [] }; out.push(cur); continue; }
    cur?.lines.push(l);
  }
  return out;
}

/** Wert hinter einer Bezeichnung in derselben Zeile (Text aus dem PDF) – sonst undefined. */
function sameLine(lines: string[], label: RegExp): string | undefined {
  for (const l of lines) {
    const m = new RegExp('^' + label.source + '\\s*:?\\s*(.+)$', 'i').exec(l);
    if (m && m[m.length - 1].trim()) return m[m.length - 1].trim();
  }
  return undefined;
}

const euro = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
const big = (s: string) => {
  const n = Number(s.replace(/\./g, ''));
  return n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('de-DE')} Mio. €` : euro(n);
};

export function parseContractOverview(text: string, today?: ISODate): { doc: ParsedDocument; text: string }[] {
  const all = text.split(/\r?\n/);
  const secs = sections(all);
  if (!secs.length) return [];
  const firstIdx = all.findIndex((l) => SECTION.test(l.trim()));
  const headText = all.slice(0, firstIdx).join('\n');
  const head = parseDocument(headText, today);
  const flatHead = headText.replace(/\s+/g, ' ');
  const stand = /Stand\s*:?\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(flatHead)?.[1] ?? /Stand[\s\S]{0,80}?(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(flatHead)?.[1];
  const date = (stand ? parseDateDE(stand, today) : null) ?? head.date;
  const family = /KomplettSchutz/i.test(flatHead) ? 'KomplettSchutz' : undefined;
  const agency = /domcura/i.test(text) ? 'DOMCURA AG' : head.agency;
  const holderLine = /Versicherungsnehmer\s*:?\s*([A-ZÄÖÜ][\wäöüß.\- ]+?)(?:,\s*geb\.|\n|$)/m.exec(headText)?.[1]?.trim();

  return secs.map((s) => {
    const key = s.name.toLowerCase().replace(/-/g, '').replace('ä', 'ae');
    const sparte = NAMES[key] ?? NAMES[s.name.toLowerCase()] ?? s.name.replace(/-$/, '');
    const L = s.lines;
    const flat = L.join('\n');
    const facts: Fact[] = [];

    const numIdx = flat.search(/Versicherungsnummer/i);
    const number = (sameLine(L, /Versicherungsnummer/) ?? flat.slice(Math.max(0, numIdx))).match(NUMBER)?.[0];
    const beginRaw = sameLine(L, /Versicherungsbeginn/)?.match(/\d{1,2}\.\d{1,2}\.\d{4}/)?.[0] ?? flat.match(/\d{1,2}\.\d{1,2}\.\d{4}(?=,?\s*\d{1,2}:\d{2})/)?.[0] ?? flat.match(/\d{1,2}\.\d{1,2}\.\d{4}/)?.[0];
    const startDate = beginRaw ? parseDateDE(beginRaw, today) ?? undefined : undefined;

    const zw = /(j(?:ä|ae)hrlich|halbj(?:ä|ae)hrlich|viertelj(?:ä|ae)hrlich|monatlich)/i.exec(flat)?.[1];
    const paymentsPerYear = !zw ? undefined : /^halb/i.test(zw) ? 2 : /^viertel/i.test(zw) ? 4 : /^monat/i.test(zw) ? 12 : 1;

    // Beitrag: in derselben Zeile wie „Jahresbruttoprämie“, sonst der letzte Betrag des Abschnitts
    const amounts = [...flat.matchAll(MONEY)].map((m) => m[0]);
    const premiumRaw = sameLine(L, /Jahresbruttopr(?:ä|ae)mie\*?/)?.match(MONEY)?.[0] ?? amounts[amounts.length - 1];
    const gross = premiumRaw ? parseMoney(premiumRaw) : undefined;

    const variant = /\b(Sorglos\s?Plus|Sorglos|Basis|Kompakt|Optimal|Komfort|Premium|Exklusiv)\b/i.exec(flat)?.[1];

    // Deckungssumme (Haftpflicht): ganze Euro ohne Cent, z. B. „50.000.000 €“
    const cover = (sameLine(L, /Deckungssummen?/) ?? flat).match(/(\d{1,3}(?:\.\d{3}){2,})\s*(?:€|EUR)/)?.[1];
    if (cover) {
      const perPerson = /maximal\s+(\d{1,3}(?:\.\d{3})+)\s*(?:€|EUR)\s*je\s+gesch(?:ä|ae)digte\s+Person/i.exec(flat.replace(/\n/g, ' '))?.[1];
      facts.push({ label: 'Deckungssumme', value: big(cover) + (/pauschal/i.test(flat) ? ' pauschal' : '') + (perPerson ? `, höchstens ${big(perPerson)} je verletzter Person` : '') });
    }
    // Versicherungssumme (Hausrat): Bezeichnung in derselben Zeile, sonst größter Betrag über 5.000 € außer dem Fahrrad-Betrag
    const bike = /Fahrrad\w*\s*(?:\([^)]*\))?\s*(?:bis|max(?:imal)?\.?)\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)\s*(?:€|EUR)/i.exec(flat)?.[1];
    const sumRaw = sameLine(L, /Versicherungssumme/)?.match(MONEY)?.[0]
      ?? (/versicherungssumme/i.test(flat) ? amounts.filter((a) => a !== premiumRaw && a !== bike && (parseMoney(a) ?? 0) >= 5000).sort((a, b) => (parseMoney(b) ?? 0) - (parseMoney(a) ?? 0))[0] : undefined);
    if (sumRaw) facts.push({ label: 'Versicherungssumme', value: euro(parseMoney(sumRaw)!) });
    const area = /(\d{2,4}(?:,\d+)?)\s*(?:qm|m²|m2)\b/i.exec(flat)?.[1];
    if (area) facts.push({ label: 'Wohnfläche', value: `${area} m²` });
    if (bike) facts.push({ label: 'Fahrraddiebstahl', value: `bis ${euro(parseMoney(bike.includes(',') ? bike : bike + ',00')!)} insgesamt` });
    const tarif = /(?<![\wäöü])(Partnertarif|Familientarif|Single-?tarif|Singletarif|(?:Ö|Oe)ffentlicher Dienst|Seniorentarif|Startertarif|Paartarif)\b/i.exec(flat)?.[1];
    if (tarif) facts.push({ label: 'Tarifart', value: tarif + (/partner|paar/i.test(tarif) ? ' (Partner/in mitversichert)' : /familie/i.test(tarif) ? ' (Familie mitversichert)' : '') });
    const sbRaw = sameLine(L, /Selbstbeteiligung/);
    const deductible = sbRaw ? (/^ohne|^keine|^0\b/i.test(sbRaw) ? 0 : parseMoney(sbRaw.match(/\d[\d.]*(?:,\d{2})?/)?.[0] ?? '')) : undefined;
    const bundle = sameLine(L, /B(?:ü|ue)ndelrabatt\s*\d?/)?.match(/\d{1,2}(?:,\d+)?\s*%/)?.[0];
    if (bundle) facts.push({ label: 'Bündelrabatt', value: bundle.replace(/\s/g, ' ') });

    // Umfang als „Positionen“ – daraus liest die App die Bausteine (Elementar, Fahrrad …)
    const positions: Position[] = [{ name: `${sparte}versicherung` }, ...L.filter((l) => !LABEL.test(l) || l.replace(LABEL, '').trim()).map((l) => ({ name: l.replace(LABEL, '').trim() || l }))];

    const product = [agency === 'DOMCURA AG' ? 'DOMCURA' : undefined, family, sparte].filter(Boolean).join(' ');
    const doc: ParsedDocument = {
      number, kind: 'uebersicht', date, reason: 'Vertragsübersicht', product, agency, advisor: head.advisor, holder: holderLine ?? head.holder,
      line: detectLine(`${sparte}versicherung`), positions, gross, paymentsPerYear, variant, deductible, startDate, facts,
      missing: [number ? '' : 'Versicherungsnummer'].filter(Boolean),
    };
    const own = [headText.split('\n').filter((l) => /DOMCURA|KomplettSchutz|Vertrags(?:ü|ue)bersicht|Stand/i.test(l)).join('\n'), `${sparte}versicherung`, ...L].join('\n');
    return { doc, text: own };
  });
}
