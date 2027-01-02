// Fristen und Termine aus den Dokumenten eines Vertrags: Abbuchung, Sonderkündigung nach Beitragserhöhung,
// ordentliche Kündigung zum Ablauf, Ende von Wartezeiten.
import { ISODate, addDays, addMonths, daysBetween, formatDE } from './dates';
import type { Contract, InsDocument } from './model';
import { annualGross } from './parse';

export type DeadlineKind = 'zahlung' | 'sonderkuendigung' | 'kuendigung' | 'wartezeit';
export interface Deadline {
  kind: DeadlineKind;
  date: ISODate;
  title: string;
  text: string;
  /** Datum geschätzt (z. B. Zugang des Schreibens unbekannt). */
  approx?: boolean;
  urgent?: boolean;
}

export const sortDocs = (docs: InsDocument[]) =>
  [...docs].sort((a, b) => (b.periodFrom ?? b.date ?? '').localeCompare(a.periodFrom ?? a.date ?? '') || b.updatedAt - a.updatedAt);

/** Neuestes Dokument mit Beitrag (für den aktuellen Jahresbeitrag). */
export function latestPremiumDoc(docs: InsDocument[]): InsDocument | undefined {
  return sortDocs(docs).find((d) => d.gross !== undefined);
}

export function currentAnnualPremium(docs: InsDocument[]): number | undefined {
  const d = latestPremiumDoc(docs);
  return d ? annualGross(d) : undefined;
}

/** Ende des laufenden Versicherungsjahres, abgeleitet aus dem jüngsten Zeitraum. */
export function currentPeriodEnd(docs: InsDocument[], today: ISODate): ISODate | undefined {
  const ends = docs.map((d) => d.periodTo).filter((x): x is ISODate => !!x).sort();
  if (!ends.length) return undefined;
  // Liegt der jüngste Zeitraum in der Zukunft, endet das laufende Jahr mit dessen Beginn
  const latest = sortDocs(docs).find((d) => d.periodFrom && d.periodTo)!;
  let end = latest?.periodFrom && latest.periodFrom > today ? latest.periodFrom : ends[ends.length - 1];
  while (end < today) end = addMonths(end, 12);
  return end;
}

export function contractDeadlines(c: Contract, docs: InsDocument[], today: ISODate, opts: { noticeMonths: number; increaseNoticeMonths?: number }): Deadline[] {
  const out: Deadline[] = [];
  const sorted = sortDocs(docs);

  for (const d of sorted) {
    if (d.dueDate && d.dueDate >= today && d.gross !== undefined) {
      out.push({ kind: 'zahlung', date: d.dueDate, title: 'Abbuchung', text: `${money(d.gross)} werden abgebucht.` });
      break;
    }
  }

  // Sonderkündigungsrecht nach Beitragserhöhung: 1 Monat ab Zugang des Schreibens (Zugang ≈ Briefdatum + 3 Tage)
  const inc = sorted.find((d) => d.increasePct && d.date);
  if (inc?.date && opts.increaseNoticeMonths) {
    const last = addMonths(addDays(inc.date, 3), opts.increaseNoticeMonths);
    if (daysBetween(today, last) >= -3) {
      const effective = inc.periodFrom ? ` zum ${formatDE(inc.periodFrom)}` : ' zum Zeitpunkt der Erhöhung';
      out.push({ kind: 'sonderkuendigung', date: last, approx: true, urgent: daysBetween(today, last) <= 21,
        title: `Sonderkündigung wegen +${fmtPct(inc.increasePct!)} Beitrag`,
        text: `Innerhalb eines Monats nach Erhalt des Schreibens vom ${formatDE(inc.date)} können Sie${effective} kündigen (in Textform, z. B. E-Mail). Gerechnet ab Zugang – sicherheitshalber bis ${formatDE(addMonths(inc.date, opts.increaseNoticeMonths))}.` });
    }
  }

  const end = currentPeriodEnd(docs, today);
  if (end && opts.noticeMonths > 0) {
    const last = addDays(addMonths(end, -opts.noticeMonths), -1);
    if (last >= today) {
      out.push({ kind: 'kuendigung', date: last, urgent: daysBetween(today, last) <= 30,
        title: 'Letzter Tag für die Kündigung',
        text: `Die Kündigung muss spätestens ${opts.noticeMonths} Monat${opts.noticeMonths > 1 ? 'e' : ''} vor Ablauf am ${formatDE(end)} beim Versicherer sein – sonst verlängert sich der Vertrag um ein Jahr.` });
    } else {
      const next = addDays(addMonths(addMonths(end, 12), -opts.noticeMonths), -1);
      out.push({ kind: 'kuendigung', date: next, title: 'Nächste Kündigungsmöglichkeit',
        text: `Zum ${formatDE(end)} ist die Frist bereits abgelaufen; nächster Ablauf ${formatDE(addMonths(end, 12))}.` });
    }
  }

  if (c.startDate) {
    const w = addMonths(c.startDate, 3);
    if (w > today) out.push({ kind: 'wartezeit', date: w, title: 'Allgemeine Wartezeit endet', text: 'Danach gilt der volle Versicherungsschutz (außer Leistungen mit längerer Wartezeit).' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const money = (n: number | undefined, digits = 2) =>
  n === undefined ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' €';
export const fmtPct = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' %';
