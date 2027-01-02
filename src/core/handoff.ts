// Weitergabe an die anderen Apps (src/shared/handoff.ts): Excel-Dateien im Import-Aufbau des Notfallordners bzw. der
// Fristen-App. So müssen Versicherer, Nummern, Schaden-Hotlines und Kündigungsfristen nur hier gepflegt werden.
import { handoffSheet } from '../shared/handoff';
import { XCell, XSheet, buildXlsx } from '../shared/xlsxwrite';
import { LINES, contractProduct } from './catalog';
import type { ISODate } from './dates';
import { contractDeadlines, currentAnnualPremium, currentPeriodEnd, money } from './deadlines';
import type { Contract, InsuranceData, LineId } from './model';


/** Art im Notfallordner (Auswahlliste „Versicherungen & Renten“). */
const NOTFALL_TYPE: Partial<Record<LineId, string>> = {
  rechtsschutz: 'Rechtsschutz', haftpflicht: 'Privathaftpflicht', hausrat: 'Hausrat', wohngebaeude: 'Wohngebäude', kfz: 'Kfz',
  unfall: 'Unfallversicherung', leben: 'Lebensversicherung', kranken: 'Krankenversicherung', pflege: 'Pflege(zusatz)versicherung',
  reise: 'Reiseversicherung',
};

const active = (d: InsuranceData) => d.contracts.filter((c) => !c.deleted && c.line !== 'karte');
const docsOf = (d: InsuranceData, c: Contract) => d.documents.filter((x) => !x.deleted && x.contractId === c.id);
const numberOf = (c: Contract) => (c.number && c.number !== 'ohne Nummer' ? c.number : '');
export const nameOf = (c: Contract) => c.label || contractProduct(c)?.name || c.product || LINES[c.line].name;

/** Blatt „Versicherungen“ für den Notfallordner. */
export function notfallSheets(data: InsuranceData, today: ISODate): XSheet[] {
  const rows: XCell[][] = [['ID', 'Gesellschaft / Träger', 'Art', 'Vertrags- / Versicherungsnummer', 'Ansprechpartner / Telefon', 'Hinweis']];
  for (const c of active(data)) {
    const p = contractProduct(c);
    const insurer = c.insurer || p?.insurer || c.agency || '';
    const phones = (p?.contacts ?? []).filter((x) => x.href?.startsWith('tel:')).slice(0, 2).map((x) => `${x.label}: ${x.value}`);
    const premium = currentAnnualPremium(docsOf(data, c)) ?? c.fee;
    const note = ['Aus der Versicherungs-App', c.holder ? `Versicherungsnehmer: ${c.holder}` : '', premium !== undefined ? `Beitrag ${money(premium)} im Jahr` : '']
      .filter(Boolean).join('. ');
    rows.push([c.id, insurer ? `${insurer} – ${nameOf(c)}` : nameOf(c), NOTFALL_TYPE[c.line] ?? 'Sonstige', numberOf(c),
      phones.join('; ') || c.agency || '', note]);
  }
  return [handoffSheet('versicherungen', 'Notfallordner', today), { name: 'Versicherungen', rows, widths: [14, 44, 22, 24, 44, 60] }];
}

/** Blatt „Fristen“ für die Fristen-App: Kündigungsfrist zum Ablauf und laufende Sonderkündigungen. */
export function fristenSheets(data: InsuranceData, today: ISODate): XSheet[] {
  const rows: XCell[][] = [['ID', 'Bezeichnung', 'Kategorie', 'Art', 'Datum', 'Kündigungsfrist', 'Verlängerung', 'Wiederholen', 'Erinnern (Tage)', 'Nummer', 'Hinweis']];
  for (const c of active(data)) {
    const p = contractProduct(c);
    const docs = docsOf(data, c);
    const notice = p?.noticeMonths ?? LINES[c.line].noticeMonths;
    const end = currentPeriodEnd(docs, today);
    if (end && notice > 0) {
      rows.push([c.id, nameOf(c), 'Versicherungen', 'Kündigung', { date: end }, `${notice} ${notice === 1 ? 'Monat' : 'Monate'}`, '12 Monate', '', 30, numberOf(c),
        `Aus der Versicherungs-App. Datum = Ende des Versicherungsjahres; die Kündigung muss ${notice} ${notice === 1 ? 'Monat' : 'Monate'} vorher beim Versicherer sein.`]);
    }
    const special = contractDeadlines(c, docs, today, { noticeMonths: notice, increaseNoticeMonths: p?.increaseNoticeMonths ?? 1 })
      .find((d) => d.kind === 'sonderkuendigung' && d.date >= today);
    if (special) {
      rows.push([`${c.id}-sonder`, `${nameOf(c)}: ${special.title}`, 'Versicherungen', 'Termin', { date: special.date }, '', '', 'einmalig', 7, numberOf(c),
        `Aus der Versicherungs-App. ${special.text}`]);
    }
  }
  return [handoffSheet('versicherungen', 'Fristen', today), { name: 'Fristen', rows, widths: [14, 40, 16, 12, 12, 16, 14, 12, 14, 24, 70] }];
}

export const handoffFile = (sheets: XSheet[]) => buildXlsx(sheets);
