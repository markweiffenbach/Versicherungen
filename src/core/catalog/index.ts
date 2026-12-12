// Bedingungskatalog: ordnet Verträge einem hinterlegten Produkt zu und beantwortet „Bin ich versichert?“.
import type { Contract, InsDocument } from '../model';
import { domcuraKsHaftpflicht } from './domcura-ks-haftpflicht';
import { domcuraKsHausrat } from './domcura-ks-hausrat';
import { domcuraKsRechtsschutz } from './domcura-ks-rechtsschutz';
import type { Benefit, ByVariant, Product, Situation, Verdict } from './types';
import { forVariant } from './types';

export const PRODUCTS: Product[] = [domcuraKsRechtsschutz, domcuraKsHaftpflicht, domcuraKsHausrat];

export function productById(id: string | undefined): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export function matchProduct(d: { product?: string; insurer?: string; agency?: string; text: string; line?: string }): Product | undefined {
  return PRODUCTS.find((p) => (!d.line || d.line === p.line || d.line === 'sonstige') && p.match(d));
}

/** Bausteine eines Vertrags aus den Beitragspositionen des neuesten Dokuments. Ohne Positionen: alle. */
export function activeModules(p: Product, docs: InsDocument[]): string[] {
  const names = docs.flatMap((d) => d.positions.map((x) => x.name));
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

export type { Benefit, Product, Situation, Verdict } from './types';
export { LINES } from './lines';
