// Vertragsübersichten listen mehrere Verträge in einem Schreiben.
// Hier wird das Schreiben in die einzelnen Verträge zerlegt – mit Versicherungsnummer, Beginn, Umfang (Stufe und
// Bausteine), Tarifart, Summen und Jahresbeitrag. Funktioniert mit Text aus dem PDF und mit Text, der per Live Text aus
// einem Foto kopiert wurde (dort stehen Bezeichnungen und Werte oft nicht in derselben Zeile).
import { findVariant, publishers } from './catalog/registry';
import { ISODate, parseDateDE } from './dates';
import type { Fact, Position } from './model';
import { extractFacts, sameLine } from './facts';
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
  const known = publishers();
  const family = known.find((p) => p.family?.match.test(flatHead))?.family!.name;
  const publisher = known.find((p) => p.match.test(text));
  const agency = publisher?.name ?? head.agency;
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

    const variant = findVariant(flat, 'Basis|Kompakt|Optimal|Komfort|Premium|Exklusiv');

    facts.push(...extractFacts(L, true, premiumRaw));
    const sbRaw = sameLine(L, /Selbstbeteiligung/);
    const deductible = sbRaw ? (/^ohne|^keine|^0\b/i.test(sbRaw) ? 0 : parseMoney(sbRaw.match(/\d[\d.]*(?:,\d{2})?/)?.[0] ?? '')) : undefined;

    // Umfang als „Positionen“ – daraus liest die App die Bausteine (Elementar, Fahrrad …)
    const positions: Position[] = [{ name: `${sparte}versicherung` }, ...L.filter((l) => !LABEL.test(l) || l.replace(LABEL, '').trim()).map((l) => ({ name: l.replace(LABEL, '').trim() || l }))];

    const product = [publisher?.short, family, sparte].filter(Boolean).join(' ');
    const doc: ParsedDocument = {
      number, kind: 'uebersicht', date, reason: 'Vertragsübersicht', product, agency, advisor: head.advisor, holder: holderLine ?? head.holder,
      line: detectLine(`${sparte}versicherung`), positions, gross, paymentsPerYear, variant, deductible, startDate, facts,
      missing: [number ? '' : 'Versicherungsnummer'].filter(Boolean),
    };
    const own = [headText.split('\n').filter((l) => /Vertrags(?:ü|ue)bersicht|Stand/i.test(l) || known.some((p) => p.match.test(l) || p.family?.match.test(l))).join('\n'), `${sparte}versicherung`, ...L].join('\n');
    return { doc, text: own };
  });
}
