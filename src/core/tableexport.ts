// Excel-Export im Aufbau der Import-Tabelle: Die Excel-Datei in Google Drive bleibt die Datenbank, die App dient zum
// Ansehen und Pflegen. Die Spalten entsprechen denen, die „Tabelle übernehmen“ liest; dazu kommt die Spalte
// „ID (nicht ändern)“, über die ein Vertrag beim erneuten Übernehmen sicher wiedergefunden wird.
import { LINES, activeModules, contractProduct } from './catalog';
import type { ISODate } from './dates';
import { currentAnnualPremium, currentPeriodEnd, latestPremiumDoc } from './deadlines';
import type { Contract, InsDocument, InsuranceData } from './model';
import { alive } from './model';
import { amount } from './tableimport';
import { XCell, XSheet, buildXlsx } from '../shared/xlsxwrite';

export const EXPORT_HEADERS = ['Übernehmen', 'Sparte', 'Produkt', 'Versicherer', 'Verwaltet von', 'Versicherungsnummer', 'Versicherungsnehmer',
  'Stufe', 'Bausteine im Vertrag', 'Nicht versichert', 'Versicherungsbeginn', 'Ablauf / Hauptfälligkeit', 'Beitrag je Zahlung (€)',
  'Zahlungen im Jahr', 'Jahresbeitrag (€)', 'Selbstbeteiligung (€)', 'Versicherungs- / Deckungssumme', 'Wohnfläche (m²)', 'Fahrrad bis (€)',
  'Tarifart', 'Bündelrabatt', 'Betreut von', 'Stand', 'Quelle', 'Hinweis', 'ID (nicht ändern)'] as const;

/** Spalten, die beim Vergleich „hat sich in der Datei etwas geändert?“ nicht zählen. */
export const META_HEADERS = new Set(['Übernehmen', 'Stand', 'Quelle', 'ID (nicht ändern)']);

const fact = (c: Contract, ...labels: string[]) => c.facts?.find((f) => labels.includes(f.label))?.value;
const num = (s: string | undefined) => (s ? amount(s.replace(/^bis\s*/i, '').replace(/\s*(insgesamt|m²|qm).*$/i, '')) : undefined);

/** Bausteine nur, wenn ein Dokument sie nennt – sonst wären „alle Bausteine“ geraten. */
function modulesText(c: Contract, docs: InsDocument[]): string {
  const p = contractProduct(c);
  if (!p?.modules.length || !docs.some((d) => d.positions?.length)) return '';
  const active = activeModules(p, docs);
  return p.modules.filter((m) => active.includes(m.id)).map((m) => m.name).join(', ');
}

/** Eine Zeile je Vertrag, Werte wie in der Datei (Datum als ISO, Beträge als Zahl). Zeile r (1-basiert) für die Formel. */
export function contractRow(c: Contract, docs: InsDocument[], today: ISODate, r: number): XCell[] {
  const p = contractProduct(c);
  const annual = currentAnnualPremium(docs) ?? c.fee;
  const payments = latestPremiumDoc(docs)?.paymentsPerYear || 1;
  const sum = fact(c, 'Deckungssumme', 'Versicherungssumme');
  const area = fact(c, 'Wohnfläche');
  const bike = fact(c, 'Fahrraddiebstahl');
  const end = currentPeriodEnd(docs, today);
  const cells: Record<(typeof EXPORT_HEADERS)[number], XCell> = {
    'Übernehmen': 'ja',
    'Sparte': LINES[c.line]?.name ?? c.line,
    'Produkt': c.product ?? p?.name,
    'Versicherer': c.insurer,
    'Verwaltet von': c.agency,
    'Versicherungsnummer': c.number === 'ohne Nummer' ? '' : c.number,
    'Versicherungsnehmer': c.holder,
    'Stufe': c.variant ? p?.variants.find((v) => v.id === c.variant)?.name ?? c.variant : '',
    'Bausteine im Vertrag': modulesText(c, docs),
    'Nicht versichert': fact(c, 'Nicht versichert'),
    'Versicherungsbeginn': c.startDate ? { date: c.startDate } : '',
    'Ablauf / Hauptfälligkeit': end ? { date: end } : '',
    'Beitrag je Zahlung (€)': annual !== undefined ? { money: Math.round((annual / payments) * 100) / 100 } : '',
    'Zahlungen im Jahr': annual !== undefined ? payments : '',
    'Jahresbeitrag (€)': annual !== undefined ? { formula: `ROUND(M${r}*N${r},2)`, money: annual } : '',
    'Selbstbeteiligung (€)': c.deductible !== undefined ? { money: c.deductible } : '',
    'Versicherungs- / Deckungssumme': num(sum) !== undefined ? { money: num(sum)! } : sum,
    'Wohnfläche (m²)': num(area) ?? area,
    'Fahrrad bis (€)': num(bike) !== undefined ? { money: num(bike)! } : bike,
    'Tarifart': fact(c, 'Tarifart'),
    'Bündelrabatt': fact(c, 'Bündelrabatt'),
    'Betreut von': c.advisor,
    'Stand': { date: today },
    'Quelle': 'Versicherungen-App',
    'Hinweis': c.note,
    'ID (nicht ändern)': c.id,
  };
  return EXPORT_HEADERS.map((hd) => cells[hd]);
}

/** Zelle so, wie sie aus der Datei gelesen zurückkäme (zum Vergleich mit einer übernommenen Zeile). */
export function cellText(v: XCell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if ('date' in v) return v.date;
  return v.money !== undefined ? String(v.money) : '';
}

export function exportXlsx(data: InsuranceData, today: ISODate): Uint8Array {
  const docs = alive(data.documents);
  const contracts = alive(data.contracts).sort((a, b) => a.line.localeCompare(b.line) || (a.product ?? '').localeCompare(b.product ?? ''));
  const rows: XCell[][] = [[...EXPORT_HEADERS], ...contracts.map((c, i) => contractRow(c, docs.filter((d) => d.contractId === c.id), today, i + 2))];
  const sheets: XSheet[] = [
    { name: 'Verträge', rows, widths: [11, 16, 34, 26, 18, 20, 22, 12, 40, 22, 14, 14, 12, 10, 12, 12, 16, 10, 12, 18, 10, 22, 12, 18, 30, 38] },
    { name: 'Anleitung', widths: [100], rows: [
      ['Excel als Datenbank für die Versicherungs-App'],
      ['Diese Datei hat die App erstellt. Sie hat denselben Aufbau wie die Import-Tabelle und enthält alle Verträge, auch die in der App angelegten oder geänderten.'],
      ['Ablegen: Auf dem iPhone über „Teilen“ → „In Dateien sichern“ → Google Drive, die alte Datei ersetzen.'],
      ['Übernehmen: In der App Dokumente → „Tabelle übernehmen (Excel/CSV)“. Geändertes wird ergänzt, nichts doppelt angelegt.'],
      ['Wichtig: Immer nur an einer Stelle ändern. Wer in der App gepflegt hat, sichert danach die Excel-Datei; wer in Excel gepflegt hat, übernimmt sie danach in die App.'],
      ['Die Spalte „ID (nicht ändern)“ ordnet jede Zeile ihrem Vertrag zu. Neue Verträge: neue Zeile, ID leer lassen.'],
      ['Löschen: Eine Zeile zu löschen, löscht den Vertrag in der App nicht (er hat oft Dokumente). Verträge in der App löschen; „nein“ in „Übernehmen“ lässt eine Zeile aus.'],
      ['Beiträge aus Rechnungen und Versicherungsscheinen in der App haben Vorrang vor dem Jahresbeitrag in der Tabelle. Der Jahresbeitrag wird aus Beitrag je Zahlung × Zahlungen im Jahr berechnet.'],
    ] },
  ];
  return buildXlsx(sheets);
}
