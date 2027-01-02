// Liest aus dem Text eines Versicherungsdokuments (Beitragsrechnung, Versicherungsschein, Nachtrag …) die Angaben,
// die die App braucht: Versicherungsnummer, Versicherer, Produkt, Zeitraum, Beiträge, Fälligkeit, Beitragsanpassung.
// Arbeitet nur mit Mustern – ohne Server, ohne KI-Dienst. Was nicht sicher erkannt wird, bleibt leer und kann in der App
// ergänzt werden.
import { findVariant, publishers } from './catalog/registry';
import { ISODate, daysBetween, parseDateDE } from './dates';
import { extractFacts } from './facts';
import type { DocKind, Fact, LineId, Position } from './model';

export interface ParsedDocument {
  number?: string;
  reference?: string;
  kind: DocKind;
  date?: ISODate;
  periodFrom?: ISODate;
  periodTo?: ISODate;
  reason?: string;
  product?: string;
  insurer?: string;
  agency?: string;
  advisor?: string;
  holder?: string;
  line: LineId;
  risk?: string;
  positions: Position[];
  net?: number;
  tax?: number;
  gross?: number;
  paymentsPerYear?: number;
  dueDate?: ISODate;
  increasePct?: number;
  workSharePct?: number;
  workShareAmount?: number;
  deductible?: number;
  variant?: string;
  /** Versicherungsbeginn (z. B. aus einer Vertragsübersicht). */
  startDate?: ISODate;
  /** Vertragsangaben wie Versicherungssumme oder Fahrrad-Höchstbetrag. */
  facts?: Fact[];
  /** Wie sicher die wichtigsten Angaben erkannt wurden (für den Hinweis „bitte prüfen“). */
  missing: string[];
}

const MONEY = /-?\d{1,3}(?:\.\d{3})*,\d{2}(?=\s*(?:€|EUR|Euro)?(?:\s|$))/g;
const DATE = /\b\d{1,2}\.\d{1,2}\.\d{4}\b/g;

/** „1.234,56“ → 1234.56 */
export function parseMoney(s: string): number | undefined {
  const m = /-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2}/.exec(s);
  if (!m) return undefined;
  const n = Number(m[0].replaceAll('.', '').replace(',', '.'));
  return isFinite(n) ? n : undefined;
}

const cells = (line: string) => line.split(/\s{3,}/).map((c) => c.trim()).filter(Boolean);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Wert rechts neben einer Beschriftung: „Versicherungsnummer   123“ oder „Versicherungsnummer: 123“. */
function valueAfter(lines: string[], label: RegExp): { value: string; index: number } | undefined {
  for (let i = 0; i < lines.length; i++) {
    const cs = cells(lines[i]);
    for (let j = 0; j < cs.length; j++) {
      const m = new RegExp('^(?:' + label.source + ')\\s*(?:\\([^)]*\\))?\\s*[:.]?\\s*(.*)$', 'i').exec(cs[j]);
      if (!m) continue;
      const rest = m[1].trim();
      if (rest) return { value: rest, index: i };
      if (j + 1 < cs.length) return { value: cs[j + 1], index: i };
    }
  }
  return undefined;
}

// Reihenfolge wichtig: Speziellere Sparten zuerst.
const LINE_RULES: [LineId, RegExp][] = [
  ['tier', /tierhalter|hundehalter|pferdehalter|tierkranken|tier-?op/i],
  ['kfz', /\bkfz\b|kraftfahrt|kasko|fahrzeugversicherung|autoversicherung/i],
  ['rechtsschutz', /rechtsschutz|\b(?:verkehrs|familien|privat|berufs|wohnungs)[- ].{0,30}\bRS\b|\bRS\b-?(?:versicherung)?/i],
  ['wohngebaeude', /wohngeb(?:ä|ae)ude|geb(?:ä|ae)udeversicherung/i],
  ['hausrat', /hausrat/i],
  ['haftpflicht', /haftpflicht/i],
  ['unfall', /unfallversicherung|\bunfall\b/i],
  ['bu', /berufsunf(?:ä|ae)hig|\bBU\b/i],
  ['pflege', /pflege(?:zusatz|tagegeld|renten|versicherung)/i],
  ['kranken', /kranken(?:zusatz|versicherung)|zahnzusatz|krankentagegeld/i],
  ['leben', /lebensversicherung|risikoleben|rentenversicherung|altersvorsorge/i],
  ['reise', /reise(?:kranken|r(?:ü|ue)cktritt|versicherung)/i],
  ['glas', /glasversicherung|\bglas\b/i],
];

export function detectLine(...texts: (string | undefined)[]): LineId {
  for (const t of texts) {
    if (!t) continue;
    for (const [id, re] of LINE_RULES) if (re.test(t)) return id;
  }
  return 'sonstige';
}

const INSURERS = [
  'Allianz', 'AXA', 'ARAG', 'ERGO', 'Generali', 'R\\+V', 'VHV', 'Gothaer', 'Signal Iduna', 'DEVK', 'Zurich',
  'LVM', 'Provinzial', 'W(?:ü|ue)rttembergische', 'Barmenia', 'Debeka', 'HanseMerkur', 'Alte Leipziger', 'Concordia', 'Continentale',
  'N(?:ü|ue)rnberger', 'Helvetia', 'Basler', 'Ammerl(?:ä|ae)nder', 'InterRisk', 'Haftpflichtkasse', 'Itzehoer', 'ADAC',
  'Advocard', 'ROLAND', 'Auxilia', '(?:Ö|OE)RAG', 'WGV', 'Hannoversche', 'HUK-COBURG', 'HUK24', 'Cosmos', 'Mannheimer',
  'Janitos', 'Dialog', 'Swiss Life', 'Canada Life', 'Stuttgarter', 'Volkswohl Bund', 'Universa', 'SDK', 'Inter',
  'uniVersa', 'DKV', 'Hallesche', 'M(?:ü|ue)nchener Verein', 'Bayerische', 'Ostangler', 'GVV', 'Sparkassen',
];

function findInsurer(text: string): string | undefined {
  // Volle Firmenbezeichnung mit Rechtsform bevorzugen
  const full = /([A-ZÄÖÜ][\wÄÖÜäöüß&+.\- ]{2,60}?(?:Versicherungs?[-\w]*|Versicherung)[\wÄÖÜäöüß.\- ]{0,40}?(?:a\.\s?G\.|AG|SE|VVaG|GmbH|eG))/.exec(text);
  for (const name of INSURERS) {
    const m = new RegExp('\\b(' + name + ')\\b[^\\n]{0,60}', 'i').exec(text);
    if (m) {
      if (full && full[1].toLowerCase().includes(m[1].toLowerCase())) return clean(full[1]);
      return clean(m[0].split(/\s{3,}/)[0]);
    }
  }
  return full ? clean(full[1]) : undefined;
}

function detectKind(text: string, lines: string[] = []): DocKind {
  // Die Überschrift entscheidet („Versicherungsschein   Hausratversicherung“, „Nachtrag zum Versicherungsschein“)
  const head = lines.slice(0, 12).join('\n');
  if (/^\s*Nachtrag\b/im.test(head)) return 'nachtrag';
  if (/^\s*(?:Versicherungsschein|Police)\b/im.test(head)) return 'police';
  if (/pr(?:ä|ae)mienrechnung|beitragsrechnung|beitragsabrechnung|rechnungsbetrag|zahlungsaufforderung/i.test(text)) return 'rechnung';
  if (/versicherungsschein|\bpolice\b/i.test(text)) return /nachtrag/i.test(text) ? 'nachtrag' : 'police';
  if (/nachtrag/i.test(text)) return 'nachtrag';
  if (/beitragsanpassung|beitragserh(?:ö|oe)hung/i.test(text)) return 'anpassung';
  if (/k(?:ü|ue)ndigungsbest(?:ä|ae)tigung|ihre k(?:ü|ue)ndigung/i.test(text)) return 'kuendigung';
  return 'sonstiges';
}

/**
 * Beitragstabelle im Versicherungsschein: „Prämienberechnung   VS   Einschluss   Prämie“, je Baustein eine Zeile mit
 * Versicherungssumme, Datum und Nettoprämie, danach Versicherungssteuer und Bruttojahresprämie.
 */
function readPremiumTable(lines: string[]): { positions: Position[]; total?: Position } | undefined {
  const head = lines.findIndex((l) => /^\s*(?:Pr(?:ä|ae)mien|Beitrags)berechnung\b/i.test(l));
  if (head < 0) return undefined;
  const positions: Position[] = [];
  let tax: number | undefined, gross: number | undefined;
  for (let i = head + 1; i < Math.min(lines.length, head + 25); i++) {
    const l = lines[i];
    const amounts = [...l.matchAll(MONEY)].map((m) => parseMoney(m[0])!);
    if (/versicherungssteuer/i.test(l) && amounts.length) { tax = amounts[amounts.length - 1]; continue; }
    if (/^\s*steuersatz/i.test(l)) continue;
    if (/brutto(?:jahres)?pr(?:ä|ae)mie|jahresbeitrag|gesamtbeitrag/i.test(l) && amounts.length) { gross ??= amounts[amounts.length - 1]; continue; }
    if (!amounts.length) { if (positions.length || gross !== undefined) break; continue; }
    const name = clean(l.replace(MONEY, '').replace(/€|EUR\b/g, '').replace(DATE, ''));
    if (!name || name.length > 80) break;
    positions.push({ name, net: amounts[amounts.length - 1] });
  }
  if (!positions.length) return undefined;
  const net = Math.round(positions.reduce((a, p) => a + (p.net ?? 0), 0) * 100) / 100;
  return { positions, total: { name: 'Bruttojahresprämie', net, tax, gross } };
}

/** Tabelle mit Beitragspositionen: Zeilen mit Euro-Beträgen, ggf. mit Bezeichnung in der Zeile davor. */
function readPositions(lines: string[]): { positions: Position[]; total?: Position } {
  const table = readPremiumTable(lines);
  if (table) return table;
  const head = lines.findIndex((l) => /\bnetto\b/i.test(l) && /\bbrutto\b/i.test(l));
  const start = head >= 0 ? head + 1 : lines.findIndex((l) => /beitrag|pr(?:ä|ae)mie/i.test(l) && (l.match(MONEY) ?? []).length > 0);
  if (start < 0) return { positions: [] };
  const positions: Position[] = [];
  let pending: string[] = [];
  let total: Position | undefined;
  for (let i = start; i < Math.min(lines.length, start + 40); i++) {
    const line = lines[i];
    const amounts = [...line.matchAll(MONEY)].map((m) => parseMoney(m[0])!);
    const label = clean(line.replace(MONEY, '').replace(/€|EUR\b/g, ''));
    if (!amounts.length) {
      if (!label || label.length > 60 || /[.:]$/.test(label)) { if (positions.length) break; pending = []; continue; }
      pending.push(label);
      if (pending.length > 2) { if (positions.length) break; pending = pending.slice(-2); }
      continue;
    }
    const name = clean([...pending, label].join(' '));
    pending = [];
    const pos: Position = amounts.length >= 3 ? { name, net: amounts[0], tax: amounts[1], gross: amounts[2] }
      : amounts.length === 2 ? { name, net: amounts[0], gross: amounts[1] } : { name, gross: amounts[0] };
    if (/^(rechnungsbetrag|gesamt|summe|zu zahlen|jahresbeitrag gesamt|gesamtbeitrag)/i.test(name)) { total = pos; break; }
    if (name.length < 2 || name.length > 80) break;
    positions.push(pos);
  }
  return { positions, total };
}

function firstDate(s: string | undefined, today?: ISODate): ISODate | undefined {
  const m = s?.match(DATE);
  return m ? parseDateDE(m[0], today) ?? undefined : undefined;
}

export function parseDocument(rawText: string, today?: ISODate): ParsedDocument {
  const lines = rawText.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
  const flat = clean(rawText);
  const missing: string[] = [];

  const numberCell = valueAfter(lines, /Versicherungs(?:schein)?-?(?:nummer|nr\.?)|Vertragsnummer|Vertrags-?Nr\.?|Policen?-?(?:nummer|nr\.?)|VS-?Nr\.?|Vers\.-?Nr\.?/);
  const number = numberCell ? /[A-Z0-9][A-Z0-9\-/.]*[A-Z0-9]/i.exec(numberCell.value)?.[0] : undefined;
  if (!number) missing.push('Versicherungsnummer');

  const reference = valueAfter(lines, /Pr(?:ä|ae)mienrechnung\s*Nr|Rechnungs-?(?:nummer|nr)|Beitragsrechnung\s*Nr/)?.value.split(/\s/)[0];

  const productCell = valueAfter(lines, /Versicherungsschutz|Produkt|Tarif(?:bezeichnung)?(?![a-zäöü])|Versicherungsart(?!\s+Netto)/);
  let product = productCell && !/^netto|^\d/i.test(productCell.value) ? clean(productCell.value) : undefined;

  const insurerCell = valueAfter(lines, /Versicherer|Risikotr(?:ä|ae)ger/);
  let insurer = insurerCell ? clean(insurerCell.value.replace(/\(.*?\)/g, '')) : undefined;
  if (!insurer || insurer.length < 3) insurer = findInsurer(rawText);

  // Absender in der Kopfzeile „Firma AG • Postfach …“
  const sender = lines.map((l) => /^([A-ZÄÖÜ][\wÄÖÜäöüß&+.\- ]{1,50}?\s(?:AG|SE|GmbH|a\.G\.|VVaG|eG|KG))\s*[•·|,]\s*\S/.exec(l.trim())).find(Boolean)?.[1];
  let agency = sender && insurer && insurer.toLowerCase().startsWith(sender.split(/\s/)[0].toLowerCase()) ? undefined : sender;

  let advisor: string | undefined;
  const betreut = lines.findIndex((l) => /es betreut sie|ihr(?:e)? (?:berater|betreuer|vermittler)/i.test(l));
  if (betreut >= 0 && lines[betreut + 1]) advisor = cells(lines[betreut + 1]).pop();

  let holder: string | undefined;
  const salutation = lines.findIndex((l) => /^(?:Herrn?|Frau|Familie|Eheleute)\b/.test(l.trim()));
  if (salutation >= 0 && lines[salutation + 1]) {
    const c = cells(lines[salutation + 1])[0];
    if (c && /^[A-ZÄÖÜ][\wäöüß.\- ]+$/.test(c) && !/\d/.test(c)) holder = c;
  }

  // Überschrift „Versicherungsschein   Hausratversicherung“, ggf. mit der Produktfamilie des Vertragsverwalters
  {
    const title = lines.slice(0, 12).map((l) => /^\s*(?:Versicherungsschein|Nachtrag)\s{2,}(.+?versicherung)\s*$/i.exec(l)?.[1]).find(Boolean);
    const by = publishers().find((p) => p.family?.match.test(flat) && p.match.test(flat));
    if (title) product = (by ? `${by.short} ${by.family!.name} ` : '') + clean(title).replace(/versicherung$/i, '').replace(/^Privathaftpflicht$/i, 'Privathaftpflicht');
  }

  const riskCell = valueAfter(lines, /Versichertes Risiko|Sparte|Versicherungszweig/);
  const risk = riskCell ? clean(riskCell.value) : undefined;

  const { positions, total } = readPositions(lines);

  const periodCell = valueAfter(lines, /(?:Versicherungs-?|Beitrags-?|Abrechnungs-?)?zeitraum|Versicherungsperiode|Versicherungsdauer|Laufzeit/);
  let periodFrom: ISODate | undefined, periodTo: ISODate | undefined;
  const periodText = periodCell?.value ?? /vom\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+bis\s+(?:zum\s+)?(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(flat)?.[0];
  if (periodText) {
    const ds = periodText.match(DATE) ?? [];
    periodFrom = ds[0] ? parseDateDE(ds[0], today) ?? undefined : undefined;
    periodTo = ds[1] ? parseDateDE(ds[1], today) ?? undefined : undefined;
  } else {
    // Versicherungsschein: „Gültig ab 24.05.2026“ und „Versicherungsablauf 24.05.2027“ (verlängert sich jährlich)
    const until = firstDate(valueAfter(lines, /Versicherungsablauf|Vertragsablauf|Ablauf/)?.value, today);
    const from = firstDate(valueAfter(lines, /G(?:ü|ue)ltig ab/)?.value, today);
    if (until && from && from < until && daysBetween(from, until) <= 370) { periodFrom = from; periodTo = until; }
  }

  // Datum des Schreibens: „Musterstadt, 22.11.2026“ oder „Datum 22.11.2026“
  let date: ISODate | undefined;
  for (const l of lines) {
    for (const c of cells(l)) {
      const m = /^[A-ZÄÖÜ][\wäöüß.\- ]{1,30},\s*(?:den\s+)?(\d{1,2}\.\d{1,2}\.\d{4})$/.exec(c);
      if (m) { date = parseDateDE(m[1], today) ?? undefined; break; }
    }
    if (date) break;
  }
  date ??= firstDate(valueAfter(lines, /Datum|Erstellt am|Ausstellungsdatum/)?.value, today);

  const reason = valueAfter(lines, /Ausstellungsgrund|Anlass|Grund/)?.value;

  const due = /(?:ziehen wir|abbuchen|abgebucht|eingezogen|f(?:ä|ae)llig(?:keit)?|zahlbar)[^.]{0,60}?(?:am|zum|bis zum|bis)\s+(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(flat)
    ?? /(\d{1,2}\.\d{1,2}\.\d{4})\s+per\s+SEPA/i.exec(flat);
  const dueDate = due ? parseDateDE(due[1], today) ?? undefined : undefined;

  let paymentsPerYear: number | undefined;
  const zw = /zahl(?:ungs)?weise\s*:?\s*(?:(?:lastschrift|überweisung|ueberweisung|sepa)[,\s]*)?(j(?:ä|ae)hrlich|halbj(?:ä|ae)hrlich|viertelj(?:ä|ae)hrlich|monatlich)/i.exec(flat)?.[1]
    ?? /(halbj(?:ä|ae)hrlich|viertelj(?:ä|ae)hrlich|monatlich)e?\s+(?:zahlung|beitrag|abbuchung)/i.exec(flat)?.[1];
  if (zw) paymentsPerYear = /^halb/i.test(zw) ? 2 : /^viertel/i.test(zw) ? 4 : /^monat/i.test(zw) ? 12 : 1;
  else if (periodFrom && periodTo) {
    const d = daysBetween(periodFrom, periodTo);
    paymentsPerYear = d > 330 ? 1 : d > 160 ? 2 : d > 75 ? 4 : d > 20 ? 12 : undefined;
  }

  const inc = /(?:beitragsanpassung|beitragserh(?:ö|oe)hung|erh(?:ö|oe)hung)\s+(?:von|um)\s+(\d{1,2}(?:,\d{1,2})?)\s*%/i.exec(flat)
    ?? /(\d{1,2}(?:,\d{1,2})?)\s*%\s*(?:zur kommenden|ab der n(?:ä|ae)chsten)\s+hauptf(?:ä|ae)lligkeit/i.exec(flat);
  const increasePct = inc ? Number(inc[1].replace(',', '.')) : undefined;

  const work = /(\d{1,3}(?:,\d{1,2})?)\s*%\s*des\s+(?:Betrags|Beitrags)\s+auf\s+den\s+beruflichen[^.]*?(\d{1,3}(?:\.\d{3})*,\d{2})\s*€/i.exec(flat);
  const workSharePct = work ? Number(work[1].replace(',', '.')) : undefined;
  const workShareAmount = work ? parseMoney(work[2]) : undefined;

  const sb = /selbstbeteiligung(?:\s+je\s+(?:schadenfall|rechtsschutzfall|versicherungsfall))?\s*:?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?)\s*(?:€|EUR|Euro)/i.exec(flat);
  const deductible = sb ? Number(sb[1].replaceAll('.', '').replace(',', '.')) : undefined;

  const variant = findVariant(flat, '(?:Basis|Kompakt|Optimal|Standard|Komfort|Top)[- ]?Schutz|Premium|Komfort|Basis|Exklusiv');

  const beginCell = valueAfter(lines, /Versicherungsbeginn|Vertragsbeginn|Beginn der Versicherung/);
  const startDate = firstDate(beginCell?.value, today);
  const facts = kindIsContract(flat, lines) ? extractFacts(lines) : [];

  const line = detectLine(risk, product, positions.map((p) => p.name).join(' '), flat);
  if (!product && risk) product = risk;
  if (!insurer) missing.push('Versicherer');
  if (!product) missing.push('Produkt');
  agency = publishers().find((p) => (agency ? p.match.test(agency) : p.match.test(flat) && !p.match.test(insurer ?? '')))?.name ?? agency;

  return {
    number, reference, kind: detectKind(flat, lines), date, periodFrom, periodTo, reason, product, insurer, agency, advisor, holder,
    line, risk, positions,
    net: total?.net ?? sum(positions, 'net'), tax: total?.tax ?? sum(positions, 'tax'), gross: total?.gross ?? sum(positions, 'gross'),
    paymentsPerYear, dueDate, increasePct, workSharePct, workShareAmount, deductible, variant, startDate, facts: facts.length ? facts : undefined, missing,
  };
}

const kindIsContract = (flat: string, lines: string[]) => ['police', 'nachtrag'].includes(detectKind(flat, lines));

function sum(ps: Position[], k: 'net' | 'tax' | 'gross'): number | undefined {
  const vals = ps.map((p) => p[k]).filter((v): v is number => typeof v === 'number');
  return vals.length && vals.length === ps.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100 : undefined;
}

/** Jahresbeitrag aus einem Dokument (Brutto, auf 12 Monate hochgerechnet). */
export function annualGross(d: { gross?: number; periodFrom?: ISODate; periodTo?: ISODate; paymentsPerYear?: number }): number | undefined {
  if (d.gross === undefined) return undefined;
  if (d.periodFrom && d.periodTo) {
    const days = daysBetween(d.periodFrom, d.periodTo);
    if (days > 20 && days < 330) return Math.round(d.gross * (365 / days) * 100) / 100;
  } else if (d.paymentsPerYear && d.paymentsPerYear > 1) return Math.round(d.gross * d.paymentsPerYear * 100) / 100;
  return d.gross;
}

/** Versicherungsnummern vergleichbar machen („1234567-8-0000“ = „1234567 8 0000“). */
export const normalizeNumber = (n: string) => n.replace(/[^A-Z0-9]/gi, '').toUpperCase();

