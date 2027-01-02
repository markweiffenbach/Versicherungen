// Frei erfundene Produkte für die Tests – zugleich ein vollständiges Beispiel für den Aufbau einer Bedingungsdatei.
import type { MatchTerm, Product, Publisher } from '../src/core/catalog/types';
import { TERMS_FORMAT, type TermsPack } from '../src/core/termspack';

const ALL: MatchTerm['in'] = ['product', 'insurer', 'agency', 'text'];
const common = { facts: [], noticeMonths: 3, increaseNoticeMonths: 1, disclaimer: 'Erfunden.',
  sources: [{ title: 'Musterbedingungen', url: 'https://example.org/bedingungen.pdf', stand: '01.01.2026' }] };
const kontor = { agency: 'Musterkontor AG', contacts: [
  { label: 'Schaden-Hotline', value: '000 111', href: 'tel:000111' }, { label: 'Schaden per E-Mail', value: 'schaden@example.org', href: 'mailto:schaden@example.org' }] };
const stufen = [{ id: 'basis', name: 'Basis-Schutz' }, { id: 'standard', name: 'Standard-Schutz' }, { id: 'komfort', name: 'Komfort-Schutz' }];

export const musterkontor: Publisher = { name: 'Musterkontor AG', short: 'Musterkontor', match: /musterkontor/i, family: { name: 'RundumPaket', match: /RundumPaket/i } };

export const rs: Product = {
  ...common, ...kontor, id: 'muster-rechtsschutz', line: 'rechtsschutz', name: 'Musterkontor RundumPaket Rechtsschutz', insurer: 'Muster Rechtsschutz AG',
  match: [{ in: ['product', 'text'], first: true, re: /rundum\s*paket/i }, { in: ['product', 'text'], re: /rechtsschutz/i }],
  variants: [{ id: 'aktiv', name: 'Aktiv' }, { id: 'aktivplus', name: 'AktivPlus' }],
  modules: [
    { id: 'fv', name: 'Familie und Verkehr', match: /familien|verkehr/i, summary: 'Alltag und Auto.' },
    { id: 'wg', name: 'Wohnung und Grundstück', match: /wohnung|grundst/i, summary: 'Mietstreit.' },
  ],
  benefits: [
    { id: 'ehe', group: 'Familie', title: 'Scheidung', plain: 'Streit um die Scheidung.', limit: { aktiv: 'nein', aktivplus: 'bis 10.000 €' }, modules: ['fv'] },
    { id: 'wohnen', group: 'Wohnen', title: 'Mietstreit', plain: 'Streit mit dem Vermieter.', limit: 'ja', modules: ['wg'] },
    { id: 'verkehr', group: 'Auto', title: 'Verkehr', plain: 'Bußgeld.', limit: 'ja', modules: ['fv'], topics: ['schadenersatz'] },
  ],
  sections: [],
  situations: [
    { id: 's-nebenkosten', question: 'Streit um die Nebenkosten', keywords: 'vermieter miete', verdict: 'ja', answer: 'Ja.', benefit: 'wohnen', modules: ['wg'] },
    { id: 's-scheidung', question: 'Ich lasse mich scheiden', keywords: 'scheidung', verdict: { aktiv: 'teilweise', aktivplus: 'ja' }, answer: { aktiv: 'Nur Beratung.', aktivplus: 'Ja.' }, benefit: 'ehe', modules: ['fv'] },
    { id: 's-parken', question: 'Strafzettel', keywords: 'parken falschparken', verdict: 'nein', answer: 'Nein.', benefit: 'verkehr' },
  ],
  claimDeadline: 'vor dem Beauftragen eines Anwalts melden',
};

export const phv: Product = {
  ...common, ...kontor, id: 'muster-haftpflicht', line: 'haftpflicht', name: 'Musterkontor RundumPaket Privathaftpflicht', insurer: 'Muster Allgemeine Versicherungs-AG',
  match: [{ in: ALL, re: /rundum\s*paket/i }, { in: ALL, re: /privathaftpflicht/i }, { in: ['product'], re: /tierhalter/i, not: true }],
  variants: stufen, modules: [],
  benefits: [
    { id: 'privat', group: 'Alltag', title: 'Schäden im Alltag', plain: 'Schäden an anderen.', limit: 'ja', topics: ['haftpflicht'] },
    { id: 'geliehen', group: 'Alltag', title: 'Geliehene Sachen', plain: 'Geliehenes geht kaputt.', limit: { basis: 'nein', standard: 'bis 1.000 €', komfort: 'bis 2.000 €' } },
  ],
  sections: [],
  situations: [{ id: 'p-schluessel', question: 'Schlüssel verloren', keywords: 'schlüssel verloren', verdict: 'ja', answer: 'Ja.', benefit: 'privat' }],
  claimDeadline: 'innerhalb einer Woche melden',
};

export const hr: Product = {
  ...common, ...kontor, id: 'muster-hausrat', line: 'hausrat', name: 'Musterkontor RundumPaket Hausrat', insurer: 'Muster Allgemeine Versicherungs-AG',
  match: [{ in: ALL, re: /rundum\s*paket/i }, { in: ALL, re: /hausrat/i }],
  variants: stufen,
  modules: [
    { id: 'hr', name: 'Hausrat', match: /hausrat/i, summary: 'Grundschutz.' },
    { id: 'elementar', name: 'Elementarschäden', match: /elementar/i, summary: 'Starkregen.' },
    { id: 'glas', name: 'Glasversicherung', match: /glas/i, summary: 'Glasbruch.' },
    { id: 'fahrrad', name: 'Fahrraddiebstahl', match: /fahrrad/i, summary: 'Fahrräder.' },
    { id: 'unbenannt', name: 'Unbenannte Gefahren', match: /unbenannt/i, summary: 'Alles Übrige.' },
  ],
  benefits: [
    { id: 'einbruch', group: 'Diebstahl', title: 'Einbruch', plain: 'Einbruch zu Hause und auf Reisen.', limit: 'ja', topics: ['gepaeck'] },
    { id: 'fahrrad', group: 'Diebstahl', title: 'Fahrrad', plain: 'Fahrraddiebstahl.', limit: 'bis 500 €', modules: ['fahrrad'], fact: 'Fahrraddiebstahl' },
    { id: 'flut', group: 'Natur', title: 'Starkregen', plain: 'Überschwemmung.', limit: 'ja', modules: ['elementar'] },
  ],
  sections: [],
  situations: [
    { id: 'h-fahrrad', question: 'Mein Fahrrad wurde gestohlen', keywords: 'fahrrad gestohlen', verdict: 'ja', answer: 'Ja.', benefit: 'fahrrad', modules: ['fahrrad'] },
    { id: 'h-starkregen', question: 'Keller unter Wasser', keywords: 'starkregen', verdict: 'ja', answer: 'Ja.', benefit: 'flut', modules: ['elementar'] },
  ],
  claimDeadline: 'sofort der Polizei und dem Versicherer melden', topicNotes: { gepaeck: 'nur bei Einbruch' },
};

const karte = { ...common, line: 'karte' as const, variants: [], modules: [], sections: [], contacts: [{ label: 'Notruf', value: '000 222', href: 'tel:000222' }] };

/** Karte, die nur zahlt, wenn die Reise mit ihr bezahlt wurde, und das nachrangig. */
export const rot: Product = {
  ...karte, id: 'muster-karte-rot', name: 'Musterkarte Rot', insurer: 'Muster Reise AG',
  match: [{ in: ALL, re: /musterkarte rot/i }], manual: { fee: 600 },
  benefits: [
    { id: 'kranken', group: 'Reise', title: 'Krank im Ausland', plain: 'Arztkosten.', limit: 'ja', condition: 'nur mit der Karte bezahlt', topics: ['auslandskranken'] },
    { id: 'gepaeck', group: 'Reise', title: 'Gepäck', plain: 'Koffer weg.', limit: 'bis 900 €', rank: 'zahlt nur nachrangig', topics: ['gepaeck'] },
    { id: 'auto', group: 'Reise', title: 'Mietwagen', plain: 'Schaden am Mietwagen.', limit: 'ja', topics: ['mietwagen-kasko'] },
  ],
  situations: [{ id: 'r-koffer', question: 'Koffer verloren', keywords: 'koffer verloren', verdict: 'ja', answer: 'Ja.', benefit: 'gepaeck' }],
  trip: {
    payer: { id: 'rot', label: 'Musterkarte Rot' },
    rules: [
      { benefits: ['auto'], when: { rentalNotPaidWith: 'rot' }, ok: false, why: 'Mietwagen nicht mit der Karte bezahlt' },
      { benefits: ['auto'], ok: true },
      { when: { notPaidWith: 'rot' }, ok: false, why: 'Reise nicht mit der Karte bezahlt' },
    ],
    tips: [{ when: { notPaidWith: 'rot' }, text: 'Die Reise ist nicht mit der Musterkarte Rot bezahlt.' }],
  },
};

/** Karte ohne Zahlungsbedingung, aber nur für kurze Reisen. */
export const blau: Product = {
  ...karte, id: 'muster-karte-blau', name: 'Musterkarte Blau', insurer: 'Muster Reise AG',
  match: [{ in: ALL, re: /musterkarte blau/i }], manual: { feeHint: 'je nach Umsatz' },
  benefits: [
    { id: 'kranken', group: 'Reise', title: 'Krank im Ausland', plain: 'Arztkosten.', limit: 'ja', topics: ['auslandskranken'] },
    { id: 'gepaeck', group: 'Reise', title: 'Gepäck', plain: 'Koffer weg.', limit: 'bis 700 €', topics: ['gepaeck'] },
    { id: 'auto', group: 'Reise', title: 'Mietwagen', plain: 'Selbstbeteiligung.', limit: 'bis 800 €', topics: ['mietwagen-kasko'] },
  ],
  situations: [{ id: 'b-koffer', question: 'Koffer verspätet', keywords: 'koffer verspätet', verdict: 'ja', answer: 'Ja.', benefit: 'gepaeck' }],
  trip: {
    payer: { id: 'blau', label: 'Musterkarte Blau' },
    rules: [{ benefits: ['auto'], ok: true }, { when: { overDays: 30 }, ok: true, why: 'nur die ersten 30 Tage – danach ({rest} Tage) kein Schutz' }],
    tips: [{ when: { overDays: 30 }, text: 'Die Reise dauert {days} Tage, die Karte schützt nur die ersten 30 Tage.' }],
  },
  travelHints: [{ title: 'Reisen über 30 Tage', text: 'Die Karte schützt nur die ersten 30 Tage.' }],
};

export const PACK: TermsPack = {
  format: TERMS_FORMAT, version: 1, created: '2026-12-01T10:00:00.000Z',
  products: [rs, phv, hr, rot, blau], publishers: [musterkontor], topicAdvice: { gepaeck: 'Erfundener Rat zum Gepäck.' },
};
