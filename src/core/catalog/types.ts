// Aufbau des Bedingungskatalogs. Jedes Produkt beschreibt die versicherten Leistungen in Alltagssprache –
// zusammengefasst aus den öffentlich abrufbaren Bedingungen des Versicherers (Quellen stehen in `sources`).
import type { LineId } from '../model';

/** Angaben, an denen ein Produkt erkannt wird. */
export interface MatchInput { product?: string; insurer?: string; agency?: string; text: string }
/**
 * Eine Bedingung zum Erkennen: `re` muss in den genannten Angaben vorkommen (zusammen betrachtet) bzw. mit `not` fehlen.
 * Mit `first` zählt nur die erste vorhandene Angabe. Als Daten statt als Funktion, damit Produkte auch aus einer
 * privaten Bedingungsdatei kommen können (src/core/termspack.ts).
 */
export interface MatchTerm { in: (keyof MatchInput)[]; re: RegExp; not?: boolean; first?: boolean }

export function matches(terms: MatchTerm[], d: MatchInput): boolean {
  return terms.every((t) => {
    const found = t.in.map((k) => d[k]).filter((x): x is string => x !== undefined);
    return t.re.test(t.first ? found[0] ?? '' : found.join(' ')) !== !!t.not;
  });
}

/** Wert je Tarifvariante, z. B. { basis: 'bis 1.000 €', komfort: 'bis 5.000 €' } – oder für alle gleich. */
export type ByVariant = string | Record<string, string>;

export interface Variant { id: string; name: string; hint?: string }
export interface Module { id: string; name: string; match: RegExp; summary: string }

export interface Benefit {
  id: string;
  group: string;
  title: string;
  /** Was ist versichert – in einem Satz. */
  plain: string;
  examples?: string[];
  /** Höchstbetrag bzw. „ja“/„nein“ je Variante. „nein“ = in dieser Variante nicht versichert. */
  limit?: ByVariant;
  waiting?: ByVariant;
  /** Gilt nur, wenn einer dieser Bausteine im Vertrag ist (leer = immer). */
  modules?: string[];
  notCovered?: string[];
  ref?: string;
  /** Bezeichnung einer Vertragsangabe (Contract.facts), die den allgemeinen Höchstbetrag ersetzt, z. B. „Fahrraddiebstahl“. */
  fact?: string;
  /** Voraussetzung, die man leicht übersieht, z. B. „nur wenn mit der Karte bezahlt“. */
  condition?: string;
  /** Themen für den Vergleich „Doppelt abgesichert“ (siehe topics.ts). */
  topics?: string[];
  /** Rangfolge bei mehreren Versicherungen, z. B. „zahlt nur nachrangig“. */
  rank?: string;
}

export type Verdict = 'ja' | 'teilweise' | 'nein';

export interface Situation {
  id: string;
  question: string;
  keywords: string;
  verdict: Verdict | Record<string, Verdict>;
  answer: ByVariant;
  benefit?: string;
  modules?: string[];
}

export interface Fact { label: string; value: ByVariant; hint?: string }
export interface InfoSection { id: string; title: string; icon: string; intro?: string; items: { title?: string; text: ByVariant }[] }
export interface Source { title: string; url: string; code?: string; stand?: string; note?: string }
export interface Contact { label: string; value: string; href?: string }

/** Umstände einer Reise; alle genannten müssen zutreffen. */
export interface TripCondition {
  notPaidWith?: string;
  rentalNotPaidWith?: string;
  /** Reise länger als so viele Tage (nur bei bekannten Reisedaten). */
  overDays?: number;
  region?: string;
  flight?: boolean;
  cruise?: boolean;
  rentalCar?: boolean;
  over80?: boolean;
}
/** Regel für den Reise-Check. Die erste zutreffende zählt, ohne Treffer greift die Leistung. `{days}` und `{rest}` werden ersetzt. */
export interface TripRule { benefits?: string[]; when?: TripCondition; ok: boolean; why?: string }
export interface TripTerms {
  /** Auswahl bei „Reise bezahlt mit“. */
  payer?: { id: string; label: string };
  rules: TripRule[];
  tips: { when: TripCondition; text: string }[];
}

/** Vertragsverwalter, der Produkte verschiedener Versicherer unter eigenem Namen anbietet. */
export interface Publisher { name: string; short: string; match: RegExp; family?: { name: string; match: RegExp } }

export interface Product {
  id: string;
  line: LineId;
  name: string;
  insurer: string;
  agency?: string;
  /** Erkennt das Produkt an Produktname, Versicherer und Dokumenttext. */
  match: MatchTerm[];
  variants: Variant[];
  variantLabel?: string;
  deductibles?: { value: number; label: string }[];
  modules: Module[];
  facts: Fact[];
  benefits: Benefit[];
  sections: InfoSection[];
  situations: Situation[];
  /** Kündigungsfrist zum Ablauf in Monaten (für die Fristenberechnung). */
  noticeMonths: number;
  /** Frist für die Sonderkündigung nach Beitragserhöhung in Monaten ab Zugang. */
  increaseNoticeMonths?: number;
  contacts: Contact[];
  sources: Source[];
  /** Ohne Dokument anlegbar (z. B. Kreditkarte) – mit üblicher Jahresgebühr. */
  manual?: { fee?: number; feeHint?: string; numberLabel?: string };
  disclaimer: string;
  /** Meldefrist im Schadenfall laut Bedingungen (vereinfacht). */
  claimDeadline?: string;
  /** Themen, bei denen das Produkt nur in Sonderfällen zahlt (wird angezeigt und nach hinten sortiert). */
  topicNotes?: Record<string, string>;
  /** Regeln für den Reise-Check. */
  trip?: TripTerms;
  /** Hinweise für den Lücken-Check bei Reisen. */
  travelHints?: { title: string; text: string }[];
}

/** Allgemeine Beschreibung einer Sparte, wenn für ein Produkt noch keine Bedingungen hinterlegt sind. */
export interface LineInfo {
  id: LineId;
  name: string;
  icon: string;
  purpose: string;
  typical: string[];
  typicalNot: string[];
  check: string[];
  noticeMonths: number;
}

export const forVariant = (v: ByVariant | undefined, variant: string | undefined): string | undefined =>
  v === undefined ? undefined : typeof v === 'string' ? v : variant && v[variant] !== undefined ? v[variant] : undefined;
