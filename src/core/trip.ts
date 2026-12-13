// Reise-Check: Welche Verträge greifen auf einer bestimmten Reise – abhängig von Ziel, Dauer, Reiseart und davon,
// womit die Reise bezahlt wurde? Grundlage sind die Leistungen im Katalog (Benefit.topics) und die Bedingungen der
// Karten (Amex nur bei Zahlung mit der Karte, bis 120 Tage; MLP nur die ersten 42 Tage).
import { CoverageEntry, Topic, contractProduct, coverageByTopic } from './catalog';
import { ISODate, daysBetween } from './dates';
import type { Contract, InsDocument } from './model';

export type Region = 'inland' | 'europa' | 'welt' | 'usa';
export type Payer = 'amex' | 'mlp' | 'andere';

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

/** Greift diese Leistung auf dieser Reise? Regeln aus den Bedingungen der Karten. */
export function applies(e: CoverageEntry, t: Trip, days: number | undefined): { ok: boolean; why?: string } {
  const b = e.benefit;
  if (e.product.id === 'amex-platinum') {
    if (b.id === 'panne') return { ok: true };
    if (b.id.startsWith('mietwagen')) return t.rentalPaidWith === 'amex' ? { ok: true } : { ok: false, why: 'nur wenn der Mietwagen mit der Amex bezahlt wird' };
    if (t.paidWith !== 'amex') return { ok: false, why: 'Reise nicht mit der Amex bezahlt' };
    if (days !== undefined && days > 120) return { ok: false, why: 'Reise länger als 120 Tage' };
    if (t.region === 'inland' && !t.flight) return { ok: false, why: 'im Inland nur mit Flug oder vorgebuchter Übernachtung' };
    if (b.id === 'kranken' && t.over80) return { ok: false, why: 'Krankenschutz nur bis 80 Jahre' };
    return { ok: true };
  }
  if (e.product.id === 'mlp-platinum') {
    if (b.id === 'cdw' || b.id === 'schutzbrief' || b.id === 'zuhause') return { ok: true };
    if (b.id === 'kranken' && t.region === 'inland') return { ok: false, why: 'nur im Ausland' };
    if (days !== undefined && days > 42) return { ok: true, why: `nur die ersten 42 Tage – danach (${days - 42} Tage) kein Schutz` };
    return { ok: true };
  }
  return { ok: true };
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

  const has = (id: string) => contracts.some((c) => c.catalogId === id);
  const tips: string[] = [];
  if (has('amex-platinum') && t.paidWith !== 'amex') tips.push('Die Reise ist nicht mit der Amex bezahlt: Krankheit, Storno, Gepäck und Verspätung der Amex gelten dann nicht. Wenn möglich Flug, Schiff oder Hotel mit der Platinum Card bezahlen.');
  if (has('mlp-platinum') && days !== undefined && days > 42) tips.push(`Die Reise dauert ${days} Tage – die MLP-Karte schützt nur die ersten 42 Tage. Für längere Reisen eine Auslandsreise-Krankenversicherung für die ganze Dauer abschließen (Langzeit-Tarif).`);
  if (has('amex-platinum') && days !== undefined && days > 120) tips.push('Über 120 Tage gilt der Amex-Reiseschutz nicht.');
  if (t.region === 'usa') tips.push('USA/Kanada: Behandlungen sind sehr teuer. Vor Ort jede größere Behandlung über die Notrufnummer anmelden.' + (t.rentalCar ? ' Die gesetzliche Haftpflicht von Mietwagen ist dort oft sehr niedrig – auf ausreichende Zusatzhaftpflicht achten.' : ''));
  if (t.region === 'europa') tips.push('Europäische Krankenversicherungskarte (Rückseite der Gesundheitskarte) bzw. bei privater Krankenversicherung die Versichertenkarte einpacken.');
  if (t.cruise) tips.push('Kreuzfahrt: Der Schiffsarzt rechnet privat ab – Rechnungen aufheben und ausdrücklich ausweisen lassen. Bei Krankheit an Bord vor einem Rücktransport die Notrufnummer anrufen; die Kosten müssen meist vorher genehmigt werden.');
  if (t.cruise && days !== undefined && days > 42) tips.push('Bei langen Kreuzfahrten endet der MLP-Schutz nach 42 Tagen – auch auf See.');
  if (t.flight || t.cruise) tips.push('Gepäckschaden oder -verspätung sofort am Flughafen bzw. an der Rezeption melden und bestätigen lassen (am Flughafen „PIR“). Ohne diese Meldung zahlt keine Versicherung.');
  if (t.rentalCar && has('amex-platinum') && t.rentalPaidWith !== 'amex') tips.push('Mietwagen mit der Amex bezahlen: dann gilt Vollkasko bis 75.000 € (200 € Selbstbehalt) und eine Zusatzhaftpflicht – die teure Zusatzversicherung beim Vermieter ist dann meist unnötig.');
  if (t.rentalCar && !topics.find((x) => x.topic.id === 'mietwagen-kasko')?.entries.some((e) => e.applies)) tips.push('Kein Schutz für Schäden am Mietwagen: beim Vermieter Vollkasko ohne Selbstbeteiligung buchen.');
  if (t.over80 && has('amex-platinum')) tips.push('Ab 80 Jahren gilt der Amex-Krankenschutz nicht – auf die MLP-Karte oder eine eigene Reise-Krankenversicherung achten.');
  for (const id of ['amex-platinum', 'mlp-platinum']) {
    const c = contracts.find((x) => x.catalogId === id);
    const tel = c && contractProduct(c)?.contacts.find((k) => k.href?.startsWith('tel:'));
    if (c && tel) tips.push(`Notrufnummer speichern – ${contractProduct(c)!.name}: ${tel.value}`);
  }
  return { days, topics, tips, extra };
}
