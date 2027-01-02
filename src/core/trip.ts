// Reise-Check: Welche Verträge greifen auf einer bestimmten Reise – abhängig von Ziel, Dauer, Reiseart und davon,
// womit die Reise bezahlt wurde? Grundlage sind die Leistungen im Katalog (Benefit.topics) und die Reiseregeln
// der Produkte (Product.trip), z. B. „nur bei Zahlung mit der Karte“ oder „nur die ersten … Tage“.
import { CoverageEntry, Product, Topic, contractProduct, coverageByTopic } from './catalog';
import type { TripCondition } from './catalog/types';
import { ISODate, daysBetween } from './dates';
import type { Contract, InsDocument } from './model';

export type Region = 'inland' | 'europa' | 'welt' | 'usa';
/** Kennung des Zahlungsmittels (TripTerms.payer) oder „andere“. */
export type Payer = string;

export interface Trip {
  region: Region;
  from?: ISODate;
  to?: ISODate;
  flight: boolean;
  cruise: boolean;
  ownCar: boolean;
  rentalCar: boolean;
  /** Womit wurde die Reise (Flug, Schiff, Hotel, Pauschalreise) bezahlt? */
  paidWith: Payer;
  /** Womit wird der Mietwagen bezahlt? */
  rentalPaidWith: Payer;
  /** Reist jemand mit, der 80 Jahre oder älter ist? */
  over80?: boolean;
}

export const REGIONS: { id: Region; name: string }[] = [
  { id: 'inland', name: 'Deutschland' }, { id: 'europa', name: 'Europa' }, { id: 'welt', name: 'Weltweit (ohne USA/Kanada)' }, { id: 'usa', name: 'USA/Kanada' },
];

export interface TripEntry { entry: CoverageEntry; applies: boolean; why?: string }
export interface TripTopic { topic: Topic; entries: TripEntry[]; status: 'ok' | 'bedingt' | 'luecke' }
export interface TripResult { days?: number; topics: TripTopic[]; tips: string[]; extra: { contract: Contract; text: string }[] }

export const tripDays = (t: Trip) => t.from && t.to && t.to >= t.from ? daysBetween(t.from, t.to) + 1 : undefined;

/** Themen, die für diese Reise eine Rolle spielen. */
function relevantTopics(t: Trip): string[] {
  const ids = ['reiseruecktritt', 'reiseabbruch', 'gepaeck', 'haftpflicht', 'reiseunfall'];
  if (t.region !== 'inland') ids.unshift('auslandskranken');
  if (t.flight || t.cruise) ids.push('gepaeckverspaetung', 'flugverspaetung');
  if (t.rentalCar) ids.push('mietwagen-kasko', 'mietwagen-haftpflicht');
  if (t.ownCar) ids.push('pannenhilfe');
  return ids;
}

function holds(w: TripCondition | undefined, t: Trip, days: number | undefined): boolean {
  if (!w) return true;
  return (w.notPaidWith === undefined || t.paidWith !== w.notPaidWith)
    && (w.rentalNotPaidWith === undefined || t.rentalPaidWith !== w.rentalNotPaidWith)
    && (w.overDays === undefined || (days !== undefined && days > w.overDays))
    && (w.region === undefined || t.region === w.region)
    && (w.flight === undefined || t.flight === w.flight)
    && (w.cruise === undefined || t.cruise === w.cruise)
    && (w.rentalCar === undefined || t.rentalCar === w.rentalCar)
    && (w.over80 === undefined || !!t.over80 === w.over80);
}
const fill = (text: string, w: TripCondition | undefined, days: number | undefined) =>
  text.replaceAll('{days}', String(days ?? '')).replaceAll('{rest}', String((days ?? 0) - (w?.overDays ?? 0)));

/** Greift diese Leistung auf dieser Reise? Die erste zutreffende Regel des Produkts zählt. */
export function applies(e: CoverageEntry, t: Trip, days: number | undefined): { ok: boolean; why?: string } {
  const r = e.product.trip?.rules.find((x) => (!x.benefits || x.benefits.includes(e.benefit.id)) && holds(x.when, t, days));
  return r ? { ok: r.ok, why: r.why && fill(r.why, r.when, days) } : { ok: true };
}

export function tripCheck(contracts: Contract[], docsOf: (id: string) => InsDocument[], t: Trip): TripResult {
  const days = tripDays(t);
  const coverage = coverageByTopic(contracts, docsOf);
  const topics: TripTopic[] = relevantTopics(t).map((id) => {
    const cov = coverage.find((x) => x.topic.id === id)!;
    const entries = cov.entries.map((entry) => { const r = applies(entry, t, days); return { entry, applies: r.ok, why: r.why }; });
    const ok = entries.filter((e) => e.applies);
    const status = ok.some((e) => e.entry.verdict === 'ja' && !e.why) ? 'ok' : ok.length ? 'bedingt' : 'luecke';
    return { topic: cov.topic, entries, status };
  });

  // Verträge ohne hinterlegte Bedingungen, die auf Reisen trotzdem zählen
  const extra: TripResult['extra'] = [];
  for (const c of contracts) {
    if (contractProduct(c)) continue;
    if (c.line === 'unfall') extra.push({ contract: c, text: 'Unfallversicherungen gelten üblicherweise weltweit und rund um die Uhr und zahlen feste Summen – zusätzlich zu anderen Versicherungen.' });
    if (c.line === 'kranken' && t.region !== 'inland') extra.push({ contract: c, text: 'Eine private Krankenversicherung zahlt im Ausland meist vorrangig (in Europa fast immer, weltweit oft zeitlich begrenzt) – Tarif prüfen.' });
    if (c.line === 'reise') extra.push({ contract: c, text: 'Eigene Reiseversicherung – Bedingungen in der Vertragsseite prüfen.' });
  }
  const unfall = topics.find((x) => x.topic.id === 'reiseunfall');
  if (unfall && unfall.status === 'luecke' && extra.some((x) => x.contract.line === 'unfall')) unfall.status = 'ok';

  const own = [...new Set(contracts.map(contractProduct))].filter((p): p is Product => !!p?.trip);
  const tips: string[] = own.flatMap((p) => p.trip!.tips.filter((x) => holds(x.when, t, days)).map((x) => fill(x.text, x.when, days)));
  if (t.region === 'usa') tips.push('USA/Kanada: Behandlungen sind sehr teuer. Vor Ort jede größere Behandlung über die Notrufnummer anmelden.' + (t.rentalCar ? ' Die gesetzliche Haftpflicht von Mietwagen ist dort oft sehr niedrig – auf ausreichende Zusatzhaftpflicht achten.' : ''));
  if (t.region === 'europa') tips.push('Europäische Krankenversicherungskarte (Rückseite der Gesundheitskarte) bzw. bei privater Krankenversicherung die Versichertenkarte einpacken.');
  if (t.cruise) tips.push('Kreuzfahrt: Der Schiffsarzt rechnet privat ab – Rechnungen aufheben und ausdrücklich ausweisen lassen. Bei Krankheit an Bord vor einem Rücktransport die Notrufnummer anrufen; die Kosten müssen meist vorher genehmigt werden.');
  if (t.flight || t.cruise) tips.push('Gepäckschaden oder -verspätung sofort am Flughafen bzw. an der Rezeption melden und bestätigen lassen (am Flughafen „PIR“). Ohne diese Meldung zahlt keine Versicherung.');
  if (t.rentalCar && !topics.find((x) => x.topic.id === 'mietwagen-kasko')?.entries.some((e) => e.applies)) tips.push('Kein Schutz für Schäden am Mietwagen: beim Vermieter Vollkasko ohne Selbstbeteiligung buchen.');
  for (const p of own) {
    const tel = p.contacts.find((k) => k.href?.startsWith('tel:'));
    if (tel) tips.push(`Notrufnummer speichern – ${p.name}: ${tel.value}`);
  }
  return { days, topics, tips, extra };
}
