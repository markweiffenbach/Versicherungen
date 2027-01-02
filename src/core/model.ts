// Datenmodell. Jeder Datensatz hat eine ID und einen Änderungszeitpunkt, damit zwei iPhones ihre Stände
// zusammenführen können (neuere Änderung gewinnt). Gelöschte Einträge bleiben als „deleted“ markiert erhalten,
// damit das Löschen auch auf dem anderen iPhone ankommt.
import type { ISODate } from './dates';

export interface Rec { id: string; updatedAt: number; deleted?: boolean }

/** Sparten, nach denen die App Verträge ordnet und allgemein erklärt. */
export type LineId =
  | 'rechtsschutz' | 'haftpflicht' | 'hausrat' | 'wohngebaeude' | 'kfz' | 'unfall' | 'bu' | 'leben'
  | 'kranken' | 'pflege' | 'reise' | 'tier' | 'glas' | 'karte' | 'sonstige';

/** Ein Versicherungsvertrag – entsteht automatisch aus dem ersten Dokument mit seiner Versicherungsnummer. */
export interface Contract extends Rec {
  number: string;
  line: LineId;
  product?: string;
  insurer?: string;
  /** Vertragsverwalter/Assekuradeur, der die Dokumente verschickt. */
  agency?: string;
  /** Betreuer/Makler laut Dokument. */
  advisor?: string;
  /** Versicherungsnehmer laut Anschrift. */
  holder?: string;
  /** Bedingungswerk aus dem Katalog (src/core/catalog), automatisch erkannt. */
  catalogId?: string;
  /** Vom Nutzer gewählte Tarifvariante (steht oft nur im Versicherungsschein). */
  variant?: string;
  /** Selbstbeteiligung je Schadenfall in Euro. */
  deductible?: number;
  /** Versicherungsbeginn – wichtig für Wartezeiten. */
  startDate?: ISODate;
  /** Jahresgebühr bzw. -beitrag ohne Rechnung (z. B. Kreditkarte) – Rechnungen haben Vorrang. */
  fee?: number;
  /** Vertragsangaben aus der neuesten Vertragsübersicht bzw. dem Versicherungsschein. */
  facts?: Fact[];
  /** Datum des Dokuments, aus dem die neuesten Vertragsangaben stammen. */
  factsFrom?: ISODate;
  /** Eigener Name, z. B. „Rechtsschutz Familie“. */
  label?: string;
  note?: string;
}

/** Angabe aus dem Vertrag, z. B. „Versicherungssumme: 92.000 €“ oder „Fahrraddiebstahl: bis 7.400 €“. */
export interface Fact { label: string; value: string }

export interface Position { name: string; net?: number; tax?: number; gross?: number }

export type DocKind = 'rechnung' | 'police' | 'nachtrag' | 'anpassung' | 'kuendigung' | 'uebersicht' | 'tabelle' | 'sonstiges';

/** Ein hochgeladenes Dokument mit den daraus gelesenen Angaben. */
export interface InsDocument extends Rec {
  contractId: string;
  kind: DocKind;
  /** Ausstellungsdatum des Schreibens. */
  date?: ISODate;
  /** Versicherungszeitraum, für den das Dokument gilt. */
  periodFrom?: ISODate;
  periodTo?: ISODate;
  /** z. B. „Folgeprämie“, „Erstprämie“, „Vertragsänderung“. */
  reason?: string;
  reference?: string;
  positions: Position[];
  net?: number;
  tax?: number;
  gross?: number;
  /** Zahlweise: 1 = jährlich, 2 = halbjährlich, 4 = vierteljährlich, 12 = monatlich. */
  paymentsPerYear?: number;
  /** Abbuchung bzw. Fälligkeit des Rechnungsbetrags. */
  dueDate?: ISODate;
  /** Beitragsanpassung in Prozent (z. B. 15). */
  increasePct?: number;
  /** Beruflicher Anteil (z. B. Rechtsschutz) – steuerlich als Werbungskosten absetzbar. */
  workSharePct?: number;
  workShareAmount?: number;
  fileName?: string;
  pages?: number;
  /** Ist das Original-PDF verschlüsselt mitgespeichert? */
  hasFile?: boolean;
  /** Erkannter Text (für die Suche und eine spätere Neuauswertung). */
  text: string;
}

/** Vom Nutzer geladenes Bedingungs-PDF zu einem Vertrag. Original („file:<id>“) und Seitentexte („pages:<id>“) liegen getrennt. */
export interface TermsDoc extends Rec { contractId: string; name: string; pages: number; added: ISODate }

export interface InsuranceData {
  format: 'versicherungen';
  version: 1;
  contracts: Contract[];
  documents: InsDocument[];
  terms: TermsDoc[];
}

export type Collection = 'contracts' | 'documents' | 'terms';
export const COLLECTIONS: Collection[] = ['contracts', 'documents', 'terms'];

export const emptyData = (): InsuranceData => ({ format: 'versicherungen', version: 1, contracts: [], documents: [], terms: [] });

export function uid(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export const alive = <T extends Rec>(list: T[]) => list.filter((r) => !r.deleted);

/** Prüft eingelesene Daten grob auf die erwartete Form. Ältere Stände kennen `terms` noch nicht – dann wird die Liste ergänzt. */
export function isInsuranceData(v: unknown): v is InsuranceData {
  const d = v as InsuranceData;
  if (!d || d.format !== 'versicherungen') return false;
  d.terms ??= [];
  return COLLECTIONS.every((c) => Array.isArray(d[c]));
}

export const KIND_LABEL: Record<DocKind, string> = {
  rechnung: 'Beitragsrechnung',
  police: 'Versicherungsschein',
  nachtrag: 'Nachtrag',
  anpassung: 'Beitragsanpassung',
  kuendigung: 'Kündigung/Bestätigung',
  uebersicht: 'Vertragsübersicht',
  tabelle: 'Tabelle',
  sonstiges: 'Schreiben',
};
