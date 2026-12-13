// Fristen als Kalenderdatei (iCalendar, RFC 5545) – zum Übernehmen in den Kalender des iPhones. Ohne Netz, ohne Abo:
// Die Datei wird auf dem Gerät erzeugt und einmalig importiert. Stabile UIDs, damit ein erneuter Import (je nach
// Kalender) die Termine aktualisiert statt sie zu verdoppeln.
import { ISODate, addDays } from './dates';

export interface CalEvent {
  uid: string;
  date: ISODate;
  title: string;
  description: string;
  /** Erinnerungen in Tagen vor dem Termin (0 = am Tag selbst), jeweils um 9 Uhr. */
  remindDays: number[];
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const compact = (d: ISODate) => d.replace(/-/g, '');

/** Zeilen über 75 Byte falten (Folgezeile beginnt mit Leerzeichen). */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export function buildIcs(events: CalEvent[], stamp = new Date()): string {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Versicherungen-App//Fristen//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Versicherungen'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`,
      `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`, 'TRANSP:TRANSPARENT');
    for (const d of [...new Set(e.remindDays)].sort((a, b) => b - a)) {
      // Ganztägige Termine beginnen um 0 Uhr – 9 Uhr am Erinnerungstag = d Tage minus 9 Stunden davor
      const trigger = d === 0 ? 'PT9H' : `-P${d - 1}DT15H`;
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
