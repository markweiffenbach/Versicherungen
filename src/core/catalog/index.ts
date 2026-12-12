// Bedingungskatalog: ordnet Verträge einem hinterlegten Produkt zu und beantwortet „Bin ich versichert?“.
import type { Contract, InsDocument } from '../model';
import { amexPlatinum } from './amex-platinum';
import { domcuraKsHaftpflicht } from './domcura-ks-haftpflicht';
import { domcuraKsHausrat } from './domcura-ks-hausrat';
import { domcuraKsRechtsschutz } from './domcura-ks-rechtsschutz';
import { mlpPlatinum } from './mlp-platinum';
import { TOPICS, Topic } from './topics';
import type { Benefit, ByVariant, Product, Situation, Verdict } from './types';
import { forVariant } from './types';

export const PRODUCTS: Product[] = [domcuraKsRechtsschutz, domcuraKsHaftpflicht, domcuraKsHausrat, amexPlatinum, mlpPlatinum];

export function productById(id: string | undefined): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function matchProduct(d: { product?: string; insurer?: string; agency?: string; text: string; line?: string }): Product | undefined {
  return PRODUCTS.find((p) => (!d.line || d.line === p.line || d.line === 'sonstige') && p.match(d));
}

/**
 * Bausteine eines Vertrags aus den Beitragspositionen. Maßgeblich sind der neueste Versicherungsschein bzw. Nachtrag und
 * die neueste Rechnung (zusammen – eine Rechnung lässt Bausteine ohne Beitrag oft weg). Nur wenn es beides nicht gibt,
 * zählt die neueste Vertragsübersicht. Ohne Positionen: alle Bausteine.
 */
export function activeModules(p: Product, docs: InsDocument[]): string[] {
  const latest = (list: InsDocument[]) => [...list].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
  const withPos = docs.filter((d) => d.positions?.length);
  const police = latest(withPos.filter((d) => d.kind === 'police' || d.kind === 'nachtrag'));
  const invoice = latest(withPos.filter((d) => d.kind !== 'police' && d.kind !== 'nachtrag' && d.kind !== 'uebersicht' && d.kind !== 'tabelle'));
  const sources = police || invoice ? [police, invoice].filter((d): d is InsDocument => !!d) : [latest(withPos)].filter((d): d is InsDocument => !!d);
  const names = sources.flatMap((d) => d.positions.map((x) => x.name));
  if (!names.length) return p.modules.map((m) => m.id);
  const found = p.modules.filter((m) => names.some((n) => m.match.test(n))).map((m) => m.id);
  return found.length ? found : p.modules.map((m) => m.id);
}

export const hasModules = (needed: string[] | undefined, active: string[]) => !needed?.length || needed.some((m) => active.includes(m));

export interface ResolvedValue { text: string; differs: boolean; perVariant?: { name: string; text: string }[] }

/** Wert für die Variante des Vertrags – ist sie unbekannt, alle Varianten nebeneinander. */
export function resolve(p: Product, v: ByVariant | undefined, variant: string | undefined): ResolvedValue | undefined {
  if (v === undefined) return undefined;
  if (typeof v === 'string') return { text: v, differs: false };
  const own = forVariant(v, variant);
  if (own !== undefined) return { text: own, differs: false };
  const perVariant = p.variants.filter((x) => v[x.id] !== undefined).map((x) => ({ name: x.name, text: v[x.id] }));
  return { text: perVariant.map((x) => `${x.name}: ${x.text}`).join(' · '), differs: true, perVariant };
}

export function benefitCovered(p: Product, b: Benefit, variant: string | undefined, active: string[]): Verdict {
  if (!hasModules(b.modules, active)) return 'nein';
  const lim = b.limit;
  if (lim === undefined || typeof lim === 'string') return lim === 'nein' ? 'nein' : 'ja';
  const own = forVariant(lim, variant);
  if (own !== undefined) return own === 'nein' ? 'nein' : 'ja';
  const vals = p.variants.map((x) => lim[x.id]);
  return vals.every((x) => x === 'nein') ? 'nein' : vals.some((x) => x === 'nein') ? 'teilweise' : 'ja';
}

export function situationVerdict(p: Product, s: Situation, variant: string | undefined, active: string[]): Verdict {
  if (!hasModules(s.modules, active)) return 'nein';
  if (typeof s.verdict === 'string') return s.verdict;
  const own = variant ? s.verdict[variant] : undefined;
  if (own) return own;
  const vals = Object.values(s.verdict);
  return vals.every((x) => x === vals[0]) ? vals[0] : 'teilweise';
}

/** Freitextsuche über die Situationen („Vermieter“, „Scheidung“ …) – mit Trefferpunkten, beste zuerst. */
export function rankSituations(p: Product, query: string): { s: Situation; score: number }[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return p.situations.map((s) => ({ s, score: 0 }));
  return p.situations.map((s) => {
    const hay = (s.question + ' ' + s.keywords).toLowerCase();
    return { s, score: words.reduce((n, w) => n + (hay.includes(w) ? 2 : hay.includes(w.slice(0, -1)) ? 1 : 0), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}

export const searchSituations = (p: Product, query: string): Situation[] => rankSituations(p, query).map((x) => x.s);

export function contractProduct(c: Contract): Product | undefined { return productById(c.catalogId); }

/** Höchstbetrag einer Leistung für diesen Vertrag – eine Angabe aus dem eigenen Vertrag geht der allgemeinen vor. */
export function limitFor(c: Contract, p: Product, b: Benefit): ResolvedValue | undefined {
  const f = b.fact ? c.facts?.find((x) => x.label === b.fact) : undefined;
  return f ? { text: f.value, differs: false } : resolve(p, b.limit, c.variant);
}

export interface CoverageEntry { contract: Contract; product: Product; benefit: Benefit; verdict: Verdict; limit?: string }
export interface TopicCoverage { topic: Topic; entries: CoverageEntry[]; contracts: number }

/**
 * Welche Verträge decken welches Thema ab? Grundlage für „Doppelt abgesichert“.
 * `docsOf` liefert die Dokumente eines Vertrags (für die Bausteine).
 */
export function coverageByTopic(contracts: Contract[], docsOf: (id: string) => InsDocument[]): TopicCoverage[] {
  return TOPICS.map((topic) => {
    const entries: CoverageEntry[] = [];
    for (const c of contracts) {
      const p = contractProduct(c);
      if (!p) continue;
      const docs = docsOf(c.id);
      const modules = activeModules(p, docs);
      for (const b of p.benefits) {
        if (!b.topics?.includes(topic.id)) continue;
        const verdict = benefitCovered(p, b, c.variant, modules);
        if (verdict === 'nein') continue;
        entries.push({ contract: c, product: p, benefit: b, verdict, limit: limitFor(c, p, b)?.text });
      }
    }
    return { topic, entries, contracts: new Set(entries.map((e) => e.contract.id)).size };
  });
}

export type { Benefit, Product, Situation, Verdict } from './types';
export { TOPICS, topicById } from './topics';
export type { Topic } from './topics';
export { LINES } from './lines';
