// Übersicht auf höchstens zwei DIN-A4-Seiten (Ausdruck oder PDF): die Daten dafür, ohne Oberfläche – damit testbar.
// Bei vielen Verträgen wird gekürzt (die teuersten zuerst), statt auf eine dritte Seite zu gehen.
import { LINES, activeModules, benefitCovered, contractProduct, coverageByTopic, limitFor } from './catalog';
import { ISODate, addMonths } from './dates';
import { contractDeadlines, currentAnnualPremium, currentPeriodEnd } from './deadlines';
import { Gap, Profile, findGaps } from './gaps';
import type { Contract, InsDocument, InsuranceData } from './model';

export const MAX = { contracts: 12, cards: 3, hotlines: 6, highlights: 6, perContract: 4, doubles: 8, gaps: 5, dates: 6 };

export interface ContractLine { id: string; name: string; line: string; insurer: string; number: string; holder: string; variant: string; premium?: number; periodEnd?: ISODate; cancelBy?: ISODate }
export interface CardLine { name: string; fee?: number; condition: string }
export interface Hotline { label: string; value: string; for: string }
export interface Highlight { name: string; items: { title: string; limit: string }[] }
export interface DateLine { date: ISODate; title: string; text: string; urgent: boolean }
export interface PrintSummary {
  total: number; count: number;
  contracts: ContractLine[]; moreContracts: number;
  cards: CardLine[];
  hotlines: Hotline[];
  highlights: Highlight[];
  doubles: { topic: string; contracts: string[] }[];
  gaps: Gap[];
  dates: DateLine[];
}

const nameOf = (c: Contract) => c.label || contractProduct(c)?.name || c.product || LINES[c.line].name;

export function printSummary(data: InsuranceData, today: ISODate, profile: Profile = {}): PrintSummary {
  const all = data.contracts.filter((c) => !c.deleted);
  const docsOf = (id: string): InsDocument[] => data.documents.filter((d) => !d.deleted && d.contractId === id);
  const contracts = all.filter((c) => c.line !== 'karte');
  const cardsRaw = all.filter((c) => c.line === 'karte');

  const lines: ContractLine[] = contracts.map((c) => {
    const p = contractProduct(c);
    const docs = docsOf(c.id);
    const periodEnd = currentPeriodEnd(docs, today);
    const notice = p?.noticeMonths ?? LINES[c.line].noticeMonths;
    const cancel = contractDeadlines(c, docs, today, { noticeMonths: notice, increaseNoticeMonths: p?.increaseNoticeMonths ?? 1 }).find((d) => d.kind === 'kuendigung' && d.date >= today);
    return {
      id: c.id, name: nameOf(c), line: LINES[c.line].name, insurer: c.insurer || p?.insurer || c.agency || '',
      number: c.number && c.number !== 'ohne Nummer' ? c.number : '', holder: c.holder ?? '', variant: c.variant ?? '',
      premium: currentAnnualPremium(docs) ?? c.fee, periodEnd, cancelBy: cancel?.date ?? (periodEnd && notice > 0 ? addMonths(periodEnd, -notice) : undefined),
    };
  }).sort((a, b) => (b.premium ?? 0) - (a.premium ?? 0) || a.name.localeCompare(b.name, 'de'));
  const cards: CardLine[] = cardsRaw.map((c) => {
    const p = contractProduct(c);
    const cond = p?.benefits.find((b) => b.condition)?.condition ?? '';
    return { name: nameOf(c), fee: currentAnnualPremium(docsOf(c.id)) ?? c.fee, condition: cond };
  });
  const total = [...lines.map((l) => l.premium ?? 0), ...cards.map((c) => c.fee ?? 0)].reduce((a, b) => a + b, 0);

  const hot = new Map<string, Hotline>();
  for (const c of all) for (const k of contractProduct(c)?.contacts ?? []) {
    if (!k.href?.startsWith('tel:') || /ombudsmann|kunden-service|card service/i.test(k.label)) continue;
    const prev = hot.get(k.value);
    if (prev) { if (!prev.for.includes(nameOf(c))) prev.for += `, ${nameOf(c)}`; } else hot.set(k.value, { label: k.label, value: k.value, for: nameOf(c) });
  }

  const highlights: Highlight[] = [...contracts, ...cardsRaw].flatMap((c) => {
    const p = contractProduct(c);
    if (!p) return [];
    const active = activeModules(p, docsOf(c.id));
    const items = p.benefits
      .filter((b) => benefitCovered(p, b, c.variant, active) !== 'nein')
      .map((b) => ({ title: b.title, limit: limitFor(c, p, b)?.text ?? '' }))
      .filter((x) => x.limit && !/^(ja|nein)$/i.test(x.limit))
      .slice(0, MAX.perContract);
    return items.length ? [{ name: nameOf(c), items }] : [];
  }).slice(0, MAX.highlights);

  const doubles = coverageByTopic(all, docsOf).filter((t) => t.contracts >= 2)
    .map((t) => ({ topic: t.topic.name, contracts: [...new Set(t.entries.map((e) => nameOf(e.contract)))] })).slice(0, MAX.doubles);

  const gaps = findGaps(all, docsOf, profile).filter((g) => g.level !== 'ok')
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'wichtig' ? -1 : 1)).slice(0, MAX.gaps);

  const dates: DateLine[] = [];
  for (const c of contracts) {
    const p = contractProduct(c);
    const notice = p?.noticeMonths ?? LINES[c.line].noticeMonths;
    for (const d of contractDeadlines(c, docsOf(c.id), today, { noticeMonths: notice, increaseNoticeMonths: p?.increaseNoticeMonths ?? 1 })) {
      if (d.kind === 'zahlung' || d.date < today) continue;
      dates.push({ date: d.date, title: `${nameOf(c)}: ${d.title}`, text: d.text, urgent: !!d.urgent });
    }
  }
  dates.sort((a, b) => a.date.localeCompare(b.date));

  return {
    total, count: contracts.length + cards.length,
    contracts: lines.slice(0, lines.length > MAX.contracts ? MAX.contracts - 1 : MAX.contracts),
    moreContracts: lines.length > MAX.contracts ? lines.length - MAX.contracts + 1 : 0,
    cards: cards.slice(0, MAX.cards), hotlines: [...hot.values()].slice(0, MAX.hotlines), highlights, doubles, gaps, dates: dates.slice(0, MAX.dates),
  };
}
