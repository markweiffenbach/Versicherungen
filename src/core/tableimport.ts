// Verträge aus einer Tabelle übernehmen (z. B. eine Google-Tabelle, als Excel oder CSV geladen). Eine Zeile = ein Vertrag.
// Die Spalten werden über ihre Überschrift erkannt, die Reihenfolge ist egal. Vorhandene Verträge (gleiche
// Versicherungsnummer bzw. gleiche Kreditkarte) werden ergänzt; Angaben aus der Tabelle haben Vorrang vor älteren.
import { PRODUCTS, matchProduct } from './catalog';
import { ISODate, addYears, iso, parseDateDE, parts } from './dates';
import { euro } from './facts';
import { variantId } from './ingest';
import type { Contract, Fact, InsDocument, InsuranceData, LineId } from './model';
import { alive, uid } from './model';
import { detectLine, normalizeNumber } from './parse';
import { Table, excelDate } from './table';

type Col = 'take' | 'line' | 'product' | 'insurer' | 'agency' | 'number' | 'holder' | 'variant' | 'modules' | 'excluded'
  | 'start' | 'end' | 'premium' | 'perPayment' | 'payments' | 'deductible' | 'sum' | 'area' | 'bike' | 'tarif' | 'bundle' | 'advisor'
  | 'stand' | 'source' | 'note';

const HEADERS: [Col, RegExp][] = [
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

/** Wandelt die Tabelle in Verträge (und je Vertrag höchstens ein Tabellen-Dokument für Bausteine und Ablauf) um. */
export function importTable(data: InsuranceData, table: Table, today: ISODate, now = Date.now()): TableImportResult {
  const res: TableImportResult = { created: [], updated: [], skipped: [], contracts: [], documents: [] };
  const hi = table.findIndex((r) => r.filter((c) => HEADERS.some(([, re]) => re.test(c.toLowerCase().trim()))).length >= 3);
  if (hi < 0) throw new Error('Keine Überschriftenzeile gefunden. Erwartet werden Spalten wie „Sparte“, „Produkt“, „Versicherungsnummer“, „Jahresbeitrag“.');
  const cols = new Map<Col, number>();
  table[hi].forEach((h, i) => {
    const t = h.toLowerCase().trim();
    const hit = HEADERS.find(([c, re]) => !cols.has(c) && re.test(t));
    if (hit) cols.set(hit[0], i);
  });
  const contracts = alive(data.contracts);
  for (let r = hi + 1; r < table.length; r++) {
    const row = table[r] ?? [];
    const get = (c: Col) => { const i = cols.get(c); return i === undefined ? '' : (row[i] ?? '').trim().replace(/^'/, ''); };
    const clean = (c: Col) => { const v = get(c); return /^[-–—]?$|^(keine angabe|leer|unbekannt)$/i.test(v) ? '' : v; };
    if (row.every((c) => !c?.trim())) continue;
    const label = get('product') || get('line') || `Zeile ${r + 1}`;
    if (/^(nein|n|no|false|falsch|0)$/i.test(get('take'))) { res.skipped.push({ row: r + 1, reason: `${label}: nicht übernehmen` }); continue; }
    if (!get('product') && !get('line') && !get('number')) continue;

    const rowText = row.join(' ');
    const lineWord = LINE_WORDS.find(([re]) => re.test(get('line')))?.[1];
    const line: LineId = lineWord ?? (detectLine(get('product')) !== 'sonstige' ? detectLine(get('product')) : 'sonstige');
    const product = line === 'karte'
      ? PRODUCTS.find((p) => p.manual && p.match({ product: get('product'), insurer: get('insurer'), agency: get('agency'), text: rowText + ' kreditkarte' }))
      : matchProduct({ product: get('product'), insurer: get('insurer'), agency: get('agency'), text: rowText, line });
    const number = clean('number');
    const key = number ? normalizeNumber(number) : '';
    let c = key ? contracts.find((x) => normalizeNumber(x.number) === key) : undefined;
    if (!c && product && !number) c = contracts.find((x) => x.catalogId === product.id);
    if (!c && !key && !product) c = contracts.find((x) => x.number === 'ohne Nummer' && x.product && x.product === get('product'));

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
    const base: Contract = c ?? { id: uid(), updatedAt: now, number: number || 'ohne Nummer', line: product?.line ?? line };
    const merged: Contract = {
      ...base, updatedAt: now,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      line: base.line === 'sonstige' || isNew ? product?.line ?? line : base.line,
      number: base.number === 'ohne Nummer' && number ? number : base.number,
      fee: yearly ?? base.fee,
      note: base.note ?? (note || undefined),
      ...mergeTableFacts(base, facts, stand),
    };
    res.contracts.push(merged);
    (isNew ? res.created : res.updated).push(merged);
    if (isNew) contracts.push(merged);

    // Bausteine und Ablauf brauchen ein Dokument (daraus liest die App Bausteine und Kündigungsfristen)
    const modules = clean('modules');
    const end = endDate(clean('end'), today);
    if (modules || end) {
      const reference = `Tabelle ${stand ?? today}`;
      const existing = alive(data.documents).find((d) => d.contractId === merged.id && d.reference === reference);
      res.documents.push({
        id: existing?.id ?? uid(), updatedAt: now, contractId: merged.id, kind: 'tabelle', date: stand ?? today, reference,
        periodFrom: end ? addYears(end, -1) : undefined, periodTo: end,
        positions: [get('product'), ...modules.split(/[,;\n]+/)].map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
        paymentsPerYear: payments || undefined,
        text: table[hi].map((h, i) => (row[i] ? `${h}: ${row[i]}` : '')).filter(Boolean).join('\n'),
      });
    }
  }
  return res;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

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
