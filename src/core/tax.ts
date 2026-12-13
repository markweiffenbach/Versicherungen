// Steuer-Übersicht: Welche Versicherungsbeiträge eines Jahres in die Einkommensteuererklärung gehören.
// Vereinfachte Zuordnung nach deutschem Steuerrecht – keine Steuerberatung.
import { currentAnnualPremium, sortDocs } from './deadlines';
import type { Contract, InsDocument, LineId } from './model';

export type TaxCategory = 'werbungskosten' | 'vorsorge' | 'teils' | 'nein';
export interface TaxRow {
  contract: Contract;
  paid: number;
  /** Beitrag aus Rechnungen des Jahres oder aus dem aktuellen Jahresbeitrag geschätzt. */
  estimated: boolean;
  category: TaxCategory;
  werbungskosten: number;
  vorsorge: number;
  where: string;
  note: string;
}
export interface TaxSummary { year: number; holder: string; rows: TaxRow[]; werbungskosten: number; vorsorge: number }

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Beiträge, die in diesem Jahr gezahlt wurden (Fälligkeit bzw. Beginn des Zeitraums). */
export function paidInYear(c: Contract, docs: InsDocument[], year: number): { paid: number; estimated: boolean; docs: InsDocument[] } {
  const byPeriod = new Map<string, InsDocument>();
  for (const d of sortDocs(docs)) {
    if (d.gross === undefined) continue;
    const when = d.dueDate ?? d.periodFrom ?? d.date;
    if (!when || Number(when.slice(0, 4)) !== year) continue;
    const key = d.periodFrom ?? d.id;
    if (!byPeriod.has(key)) byPeriod.set(key, d);
  }
  const list = [...byPeriod.values()];
  if (list.length) return { paid: round2(list.reduce((s, d) => s + d.gross!, 0)), estimated: false, docs: list };
  const annual = currentAnnualPremium(docs) ?? c.fee;
  return { paid: annual ?? 0, estimated: true, docs: [] };
}

const VORSORGE = 'Anlage Vorsorgeaufwand – weitere sonstige Vorsorgeaufwendungen';
const WK = 'Anlage N – weitere Werbungskosten';

export function taxRow(c: Contract, docs: InsDocument[], year: number): TaxRow {
  const { paid, estimated, docs: used } = paidInYear(c, docs, year);
  const r = (category: TaxCategory, wk: number, vs: number, where: string, note: string): TaxRow =>
    ({ contract: c, paid, estimated, category, werbungskosten: round2(wk), vorsorge: round2(vs), where, note });
  const line: LineId = c.line;
  switch (line) {
    case 'rechtsschutz': {
      const share = (used.length ? used : sortDocs(docs)).find((d) => d.workShareAmount !== undefined);
      const wk = share?.workShareAmount ?? 0;
      return wk
        ? r('teils', wk, 0, WK, `Beruflicher Anteil laut Rechnung${share?.workSharePct ? ` (${share.workSharePct.toLocaleString('de-DE')} %)` : ''}. Der private Anteil ist nicht absetzbar.`)
        : r('nein', 0, 0, '–', 'Nur der berufliche Anteil (Arbeits-Rechtsschutz) ist absetzbar – er steht meist auf der Beitragsrechnung.');
    }
    case 'haftpflicht':
      return r('vorsorge', 0, paid, VORSORGE, 'Privathaftpflicht zählt zu den sonstigen Vorsorgeaufwendungen.');
    case 'tier':
      return r('vorsorge', 0, paid, VORSORGE, 'Tierhalter-Haftpflicht zählt zu den sonstigen Vorsorgeaufwendungen.');
    case 'unfall':
      return r('teils', paid / 2, paid / 2, `${WK} bzw. ${VORSORGE}`, 'Deckt die Unfallversicherung Berufs- und Freizeitunfälle ab, gilt die Hälfte als Werbungskosten, die andere Hälfte als Vorsorgeaufwand. Zahlt der Arbeitgeber über die Gehaltsabrechnung, kann das anders sein – Lohnsteuerbescheinigung prüfen.');
    case 'leben':
      return r('vorsorge', 0, paid, VORSORGE, 'Risikolebensversicherung: sonstige Vorsorgeaufwendungen. Kapital- und Rentenversicherungen werden anders behandelt (Renten-App).');
    case 'bu':
      return r('vorsorge', 0, paid, VORSORGE, 'Selbstständige Berufsunfähigkeitsversicherung: sonstige Vorsorgeaufwendungen.');
    case 'kfz':
      return r('teils', 0, 0, VORSORGE, 'Nur der Anteil der Kfz-Haftpflicht ist Vorsorgeaufwand (steht auf der Rechnung), nicht Kasko oder Schutzbrief.');
    case 'kranken':
    case 'pflege':
      return r('vorsorge', 0, paid, 'Anlage Vorsorgeaufwand – Kranken- und Pflegeversicherung', 'Basis-Kranken- und Pflegeversicherung voll absetzbar, Zusatztarife als sonstige Vorsorge (Gesundheits-App).');
    case 'karte':
      return r('nein', 0, 0, '–', 'Kartengebühr einer privat genutzten Kreditkarte ist nicht absetzbar.');
    default:
      return r('nein', 0, 0, '–', line === 'hausrat' ? 'Hausrat ist nicht absetzbar (Ausnahme: anteilig für ein steuerlich anerkanntes Arbeitszimmer).' : 'Sachversicherungen für den privaten Bereich sind nicht absetzbar.');
  }
}

export function taxSummary(contracts: Contract[], docsOf: (id: string) => InsDocument[], year: number): TaxSummary[] {
  const groups = new Map<string, TaxRow[]>();
  for (const c of contracts) {
    const row = taxRow(c, docsOf(c.id), year);
    const key = c.holder ?? 'Ohne Angabe';
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()].map(([holder, rows]) => ({ year, holder, rows,
    werbungskosten: round2(rows.reduce((s, x) => s + x.werbungskosten, 0)), vorsorge: round2(rows.reduce((s, x) => s + x.vorsorge, 0)) }));
}

export function taxText(sums: TaxSummary[], title: (c: Contract) => string): string {
  const m = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const out: string[] = [];
  for (const s of sums) {
    out.push(`Versicherungsbeiträge ${s.year} – ${s.holder}`, '');
    for (const r of s.rows) {
      out.push(`${title(r.contract)}${r.contract.number !== 'ohne Nummer' ? ` (Nr. ${r.contract.number})` : ''}: ${m(r.paid)}${r.estimated ? ' (geschätzt)' : ''}`);
      if (r.werbungskosten) out.push(`  Werbungskosten: ${m(r.werbungskosten)}`);
      if (r.vorsorge) out.push(`  Vorsorgeaufwand: ${m(r.vorsorge)}`);
      out.push(`  ${r.where !== '–' ? r.where + '. ' : ''}${r.note}`);
    }
    out.push('', `Summe Werbungskosten: ${m(s.werbungskosten)}`, `Summe sonstige Vorsorgeaufwendungen: ${m(s.vorsorge)}`, '');
  }
  out.push('Hinweis: Vereinfachte Übersicht, keine Steuerberatung. Sonstige Vorsorgeaufwendungen wirken sich nur aus, solange der Höchstbetrag (1.900 € bzw. 2.800 € je Person) nicht schon durch Kranken- und Pflegeversicherung ausgeschöpft ist.');
  return out.join('\n');
}
