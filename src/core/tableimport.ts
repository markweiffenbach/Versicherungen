// Verträge aus einer Tabelle übernehmen (z. B. eine Google-Tabelle, als Excel oder CSV geladen). Eine Zeile = ein Vertrag.
// Die Spalten werden über ihre Überschrift erkannt, die Reihenfolge ist egal. Vorhandene Verträge werden ergänzt: gefunden
// über die ID, sonst die Versicherungsnummer, ohne Nummer über Karte, Produkt oder Sparte und Versicherer. Angaben aus
// der Tabelle haben Vorrang vor älteren.
import { matchProduct, matches, products } from './catalog';
import { currentAnnualPremium } from './deadlines';
import { ISODate, addYears, iso, parseDateDE, parts } from './dates';
import { euro } from './facts';
import { variantId } from './ingest';
import type { Contract, Fact, InsDocument, InsuranceData, LineId } from './model';
import { alive, uid } from './model';
import { detectLine, normalizeNumber } from './parse';
import { Table, excelDate } from './table';
import { EXPORT_HEADERS, META_HEADERS, cellText, contractRow } from './tableexport';

type Col = 'id' | 'take' | 'line' | 'product' | 'insurer' | 'agency' | 'number' | 'holder' | 'variant' | 'modules' | 'excluded'
  | 'start' | 'end' | 'premium' | 'perPayment' | 'payments' | 'deductible' | 'sum' | 'area' | 'bike' | 'tarif' | 'bundle' | 'advisor'
  | 'stand' | 'source' | 'note';

const HEADERS: [Col, RegExp][] = [
  ['id', /^id\b/],
  ['take', /^(übernehmen|import|in die app)/],
  ['line', /^sparte|^art$/],
  ['product', /^produkt|^tarif$|^karte$/],
  ['insurer', /^versicherer|^risikoträger/],
  ['agency', /^verwaltet|^vertragsverwalter|^gesellschaft/],
  ['number', /nummer|^vertrag$|^police$/],
  ['holder', /versicherungsnehmer|^inhaber|^vn$/],
  ['variant', /^stufe|schutzstufe|tarifvariante|^variante/],
  ['modules', /^bausteine|^zusatz|^eingeschlossen/],
  ['excluded', /nicht versichert|^ausgeschlossen|nicht im vertrag/],
  ['start', /beginn/],
  ['end', /ablauf|hauptfälligkeit|^ende/],
  ['perPayment', /je zahlung|pro zahlung|monatsbeitrag|^monatlich/],
  ['premium', /beitrag|prämie|gebühr/],
  ['payments', /zahlungen|zahlweise/],
  ['deductible', /selbstbeteiligung|^sb$/],
  ['sum', /versicherungssumme|deckungssumme/],
  ['area', /wohnfläche/],
  ['bike', /fahrrad/],
  ['tarif', /^tarifart/],
  ['bundle', /rabatt/],
  ['advisor', /betreu|berater|makler/],
  ['stand', /^stand|^datum/],
  ['source', /^quelle/],
  ['note', /^hinweis|^notiz|^bemerkung/],
];

export interface TableImportResult {
  created: Contract[];
  updated: Contract[];
  /** Zeilen aus einem App-Export, an denen sich nichts geändert hat */
  unchanged: Contract[];
  skipped: { row: number; reason: string }[];
  contracts: Contract[];
  documents: InsDocument[];
}

const LINE_WORDS: [RegExp, LineId][] = [
  [/kredit\s*karte|card|mastercard|visa/i, 'karte'], [/rechtsschutz/i, 'rechtsschutz'], [/haftpflicht/i, 'haftpflicht'],
  [/hausrat/i, 'hausrat'], [/gebäude|wohngebäude/i, 'wohngebaeude'], [/kfz|auto/i, 'kfz'], [/unfall/i, 'unfall'],
  [/berufsunfähig|\bbu\b/i, 'bu'], [/leben|rente/i, 'leben'], [/kranken/i, 'kranken'], [/pflege/i, 'pflege'], [/reise/i, 'reise'],
  [/tier/i, 'tier'], [/glas/i, 'glas'],
];

/**
 * Änderungszeit für Verträge, die mit ihrer ID aus der Datei angelegt werden: älter als jede Änderung in einer App.
 * So behält beim Austausch das Gerät Vorrang, aus dem die Datei stammt; es kennt mehr Angaben als die Tabelle.
 */
const FROM_FILE = 1;

/** Wandelt die Tabelle in Verträge (und je Vertrag höchstens ein Tabellen-Dokument für Bausteine und Ablauf) um. */
export function importTable(data: InsuranceData, table: Table, today: ISODate, now = Date.now()): TableImportResult {
  const res: TableImportResult = { created: [], updated: [], unchanged: [], skipped: [], contracts: [], documents: [] };
  const hi = table.findIndex((r) => r.filter((c) => HEADERS.some(([, re]) => re.test(c.toLowerCase().trim()))).length >= 3);
  if (hi < 0) throw new Error('Keine Überschriftenzeile gefunden. Erwartet werden Spalten wie „Sparte“, „Produkt“, „Versicherungsnummer“, „Jahresbeitrag“.');
  const cols = new Map<Col, number>();
  table[hi].forEach((h, i) => {
    const t = h.toLowerCase().trim();
    const hit = HEADERS.find(([c, re]) => !cols.has(c) && re.test(t));
    if (hit) cols.set(hit[0], i);
  });
  const contracts = alive(data.contracts);
  const docsOf = (id: string) => alive(data.documents).filter((d) => d.contractId === id);
  const headerAt = new Map(table[hi].map((hd, i) => [hd.trim().toLowerCase(), i] as const));
  const cell = (row: string[] | undefined, c: Col) => { const i = cols.get(c); return i === undefined ? '' : (row?.[i] ?? '').trim().replace(/^'/, ''); };
  // Eine Zeile ist ein Vertrag: Was eine andere Zeile über ID oder Nummer nennt oder schon bekommen hat, ist vergeben
  const rows = table.slice(hi + 1);
  const ids = new Set(rows.map((row) => cell(row, 'id')));
  const numbers = new Set(rows.map((row) => normalizeNumber(cell(row, 'number'))));
  const taken = new Set<string>();
  const isFree = (c: Contract) => !taken.has(c.id) && !ids.has(c.id) && (noNumber(c) || !numbers.has(normalizeNumber(c.number)));
  for (let r = hi + 1; r < table.length; r++) {
    const row = table[r] ?? [];
    const get = (c: Col) => cell(row, c);
    const clean = (c: Col) => { const v = get(c); return /^[-–—]?$|^(keine angabe|leer|unbekannt|ohne nummer)$/i.test(v) ? '' : v; };
    if (row.every((c) => !c?.trim())) continue;
    const label = get('product') || get('line') || `Zeile ${r + 1}`;
    if (/^(nein|n|no|false|falsch|0)$/i.test(get('take'))) { res.skipped.push({ row: r + 1, reason: `${label}: nicht übernehmen` }); continue; }
    if (!get('product') && !get('line') && !get('number')) continue;

    const rowText = row.join(' ');
    const lineWord = LINE_WORDS.find(([re]) => re.test(get('line')))?.[1];
    const line: LineId = lineWord ?? (detectLine(get('product')) !== 'sonstige' ? detectLine(get('product')) : 'sonstige');
    const product = line === 'karte'
      ? products().find((p) => p.manual && matches(p.match, { product: get('product'), insurer: get('insurer'), agency: get('agency'), text: rowText + ' kreditkarte' }))
      : matchProduct({ product: get('product'), insurer: get('insurer'), agency: get('agency'), text: rowText, line });
    const key = normalizeNumber(clean('number'));
    const number = key ? clean('number') : '';
    const givenId = get('id');
    // Eine kopierte Zeile trägt noch die ID des Originals – die gilt nur für die erste der beiden
    const byId = givenId && !taken.has(givenId) ? data.contracts.find((x) => x.id === givenId) : undefined;
    if (byId?.deleted) { res.skipped.push({ row: r + 1, reason: `${label}: in der App gelöscht` }); continue; }
    // Zeile aus einem App-Export und unverändert → nichts tun (vermeidet Rundungs- und Formatunterschiede)
    if (byId && sameAsExport(byId, docsOf(byId.id), row, headerAt, today, r + 1)) { taken.add(byId.id); res.unchanged.push(byId); res.contracts.push(byId); continue; }
    let c = byId ?? (key ? contracts.find((x) => normalizeNumber(x.number) === key) : undefined);
    if (!c && !key) {
      const free = contracts.filter(isFree);
      const name = clean('product');
      c = (product && free.find((x) => x.catalogId === product.id)) ?? free.find((x) => noNumber(x)
        && (name ? x.product === name : !x.product && !x.catalogId && x.line === line && (x.insurer ?? '') === clean('insurer')));
    }

    const stand = dateCell(get('stand'), today);
    const facts = rowFacts(line, get);
    const premium = amount(get('premium'));
    const payments = Math.round(amount(clean('payments')) ?? 0) || paymentsWord(get('payments'));
    const per = amount(get('perPayment'));
    const yearly = premium ?? (per !== undefined ? round2(per * (payments || 12)) : undefined);
    const variant = clean('variant') && product ? variantId(product.variants, clean('variant')) : undefined;
    const deductible = amount(get('deductible'));
    const start = dateCell(get('start'), today) ?? undefined;
    const note = clean('note');

    const patch: Partial<Contract> = {
      product: clean('product') || undefined, insurer: clean('insurer') || undefined, agency: clean('agency') || undefined,
      holder: clean('holder') || undefined, advisor: clean('advisor') || undefined,
      catalogId: product?.id, variant, deductible, startDate: start,
    };
    const isNew = !c;
    // Die ID aus der Datei behalten: So ist es auf jedem Gerät derselbe Vertrag, beim nächsten Übernehmen und beim Austausch
    const keepId = isNew && !taken.has(givenId) && /^[\w-]{1,64}$/.test(givenId);
    const base: Contract = c ?? { id: keepId ? givenId : uid(), updatedAt: now, number: number || 'ohne Nummer', line: product?.line ?? line };
    taken.add(base.id);
    const merged: Contract = {
      ...base, updatedAt: keepId ? FROM_FILE : now,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      line: base.line === 'sonstige' || isNew ? product?.line ?? line : base.line,
      number: base.number === 'ohne Nummer' && number ? number : base.number,
      fee: feeFrom(yearly, isNew ? undefined : currentAnnualPremium(docsOf(base.id)), base.fee),
      // Mit ID (App-Export) ist die Tabelle maßgeblich, sonst ergänzt sie nur
      note: byId ? note || undefined : base.note ?? (note || undefined),
      ...mergeTableFacts(base, facts, stand),
    };

    // Bausteine und Ablauf brauchen ein Dokument (daraus liest die App Bausteine und Kündigungsfristen).
    // Je Vertrag gibt es höchstens ein Tabellen-Dokument; es wird ersetzt und hat auf jedem Gerät dieselbe ID.
    const modules = clean('modules');
    const end = endDate(clean('end'), today);
    let docChanged = false;
    if (modules || end) {
      const existing = isNew ? undefined : alive(data.documents).filter((d) => d.contractId === merged.id && d.kind === 'tabelle')
        .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
      const doc: InsDocument = {
        id: existing?.id ?? 'tabelle-' + merged.id, updatedAt: merged.updatedAt, contractId: merged.id, kind: 'tabelle', date: stand ?? today, reference: `Tabelle ${stand ?? today}`,
        periodFrom: end ? addYears(end, -1) : undefined, periodTo: end,
        positions: [get('product'), ...modules.split(/[,;\n]+/)].map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
        paymentsPerYear: payments || undefined,
        text: table[hi].map((h, i) => (row[i] ? `${h}: ${row[i]}` : '')).filter(Boolean).join('\n'),
      };
      docChanged = !existing || JSON.stringify([existing.positions, existing.periodTo, existing.paymentsPerYear]) !== JSON.stringify([doc.positions, doc.periodTo, doc.paymentsPerYear]);
      if (docChanged) res.documents.push(doc);
    }
    if (!isNew && !docChanged && sameContract(base, merged)) { res.unchanged.push(base); res.contracts.push(base); continue; }
    res.contracts.push(merged);
    (isNew ? res.created : res.updated).push(merged);
    if (isNew) contracts.push(merged);
  }
  return res;
}

/** Ohne echte Versicherungsnummer gespeichert („ohne Nummer“, „--“)? */
const noNumber = (c: Contract) => c.number === 'ohne Nummer' || !normalizeNumber(c.number);

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Jahresbeitrag aus der Tabelle nur merken, wenn er nicht ohnehin aus den Rechnungen kommt. */
function feeFrom(yearly: number | undefined, fromDocs: number | undefined, old: number | undefined): number | undefined {
  if (yearly === undefined) return old;
  if (fromDocs !== undefined && Math.abs(fromDocs - yearly) < 0.005) return old;
  return yearly;
}

/** Gleich bis auf Zeitstempel (das Datum der Angaben zählt nicht, wenn die Angaben selbst gleich sind). */
const sameContract = (a: Contract, b: Contract) => {
  const strip = (c: Contract) => JSON.stringify(Object.entries({
    ...c, updatedAt: 0, factsFrom: undefined,
    facts: c.facts?.length ? [...c.facts].sort((x, y) => x.label.localeCompare(y.label)) : undefined,
  }).filter(([, v]) => v !== undefined).sort(([x], [y]) => x.localeCompare(y)));
  return strip(a) === strip(b);
};

/** Stimmt die Zeile mit dem überein, was der Export für diesen Vertrag heute schreiben würde? */
function sameAsExport(c: Contract, docs: InsDocument[], row: string[], headerAt: Map<string, number>, today: ISODate, r: number): boolean {
  const expected = contractRow(c, docs, today, r);
  return EXPORT_HEADERS.every((hd, k) => {
    if (META_HEADERS.has(hd)) return true;
    const i = headerAt.get(hd.toLowerCase());
    if (i === undefined) return true;
    // Der Jahresbeitrag ist eine Formel; manche Programme speichern ihr Ergebnis nicht mit
    if (hd === 'Jahresbeitrag (€)' && !(row[i] ?? '').trim()) return true;
    return sameCell((row[i] ?? '').trim().replace(/^'/, ''), cellText(expected[k]), today);
  });
}

function sameCell(file: string, want: string, today: ISODate): boolean {
  if (file === want) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(want)) return dateCell(file, today) === want;
  const a = amount(file), b = amount(want);
  return a !== undefined && b !== undefined && Math.abs(a - b) < 0.005;
}

/** Verträge, die die Tabelle ändern würde und die seit dem letzten Abgleich in der App geändert wurden. */
export function overwrittenSince(data: InsuranceData, res: TableImportResult, since: number | undefined): Contract[] {
  if (!since) return [];
  return res.updated.filter((c) => (data.contracts.find((x) => x.id === c.id)?.updatedAt ?? 0) > since);
}

function paymentsWord(s: string): number {
  if (/monat/i.test(s)) return 12;
  if (/viertel|quartal/i.test(s)) return 4;
  if (/halbj/i.test(s)) return 2;
  if (/jähr|jahr/i.test(s)) return 1;
  return 0;
}

/** „74,05“, „74.05“, „1.234,56 €“, „7.400“, „0“ → Zahl */
export function amount(s: string): number | undefined {
  const t = s.replace(/€|eur(o)?/gi, '').replace(/\s/g, '');
  if (!t || /[a-df-z]/i.test(t.replace(/mio\.?/i, ''))) return undefined;
  const mio = /mio/i.test(t);
  let n: number;
  const core = t.replace(/mio\.?/i, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(core)) n = Number(core.replace(/\./g, '').replace(',', '.'));
  else if (/^-?\d+,\d+$/.test(core)) n = Number(core.replace(',', '.'));
  else if (/^-?\d+(\.\d+)?$/.test(core)) n = Number(core);
  else return undefined;
  return Number.isFinite(n) ? (mio ? n * 1_000_000 : n) : undefined;
}

function dateCell(s: string, today: ISODate): ISODate | undefined {
  const t = s.trim();
  if (!t) return undefined;
  if (/^\d{4,6}(\.\d+)?$/.test(t)) return parseDateDE(excelDate(Number(t)), today) ?? undefined;
  return parseDateDE(t, today) ?? undefined;
}

/** Ablauf: volles Datum, oder nur „01.01.“ (Hauptfälligkeit) → nächster solcher Tag. */
function endDate(s: string, today: ISODate): ISODate | undefined {
  const full = dateCell(s, today);
  if (full) return full;
  const m = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(s.trim());
  if (!m) return undefined;
  const y = parts(today).y;
  let d = iso(y, +m[2], +m[1]);
  if (d <= today) d = iso(y + 1, +m[2], +m[1]);
  return d;
}

function rowFacts(line: LineId, get: (c: Col) => string): Fact[] {
  const out: Fact[] = [];
  const v = (c: Col) => { const x = get(c); return /^[-–—]?$/.test(x) ? '' : x; };
  const money = (x: string) => { const n = amount(x); return n !== undefined ? euro(n) : x; };
  if (v('sum')) out.push({ label: line === 'haftpflicht' ? 'Deckungssumme' : 'Versicherungssumme', value: amount(v('sum')) !== undefined ? euro(amount(v('sum'))!) : v('sum') });
  if (v('area')) out.push({ label: 'Wohnfläche', value: amount(v('area').replace(/m²|qm/g, '')) !== undefined ? `${amount(v('area').replace(/m²|qm/g, ''))!.toLocaleString('de-DE')} m²` : v('area') });
  if (v('bike')) out.push({ label: 'Fahrraddiebstahl', value: `bis ${money(v('bike'))} insgesamt` });
  if (v('tarif')) out.push({ label: 'Tarifart', value: v('tarif') });
  if (v('bundle')) out.push({ label: 'Bündelrabatt', value: /%/.test(v('bundle')) ? v('bundle') : `${v('bundle')} %` });
  if (v('excluded')) out.push({ label: 'Nicht versichert', value: v('excluded') });
  return out;
}

function mergeTableFacts(c: Contract, facts: Fact[], stand: ISODate | undefined): Pick<Contract, 'facts' | 'factsFrom'> {
  if (!facts.length) return { facts: c.facts, factsFrom: c.factsFrom };
  const newer = !c.factsFrom || !stand || stand >= c.factsFrom;
  const map = new Map<string, string>();
  for (const f of newer ? [...(c.facts ?? []), ...facts] : [...facts, ...(c.facts ?? [])]) map.set(f.label, f.value);
  return { facts: [...map].map(([label, value]) => ({ label, value })), factsFrom: newer ? stand ?? c.factsFrom : c.factsFrom };
}
