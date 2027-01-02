// Tests des Rechenkerns – ausschließlich mit erfundenen Daten (Max Mustermann, ausgedachte Nummern).
import assert from 'node:assert/strict';
import { MAX, printSummary } from '../src/core/printsummary';
import { TOPICS, activeModules, benefitCovered, coverageByTopic, limitFor, matchProduct, products, resolve, searchSituations, setPrivateTerms, situationVerdict, topicById } from '../src/core/catalog';
import { PACK, blau, hr, phv, rot, rs as ks } from './fixtures';
import { contractDeadlines } from '../src/core/deadlines';
import { decryptExchange, encryptExchange } from '../src/core/exchange';
import { ingest, relinkCatalog } from '../src/core/ingest';
import { mergeData } from '../src/core/merge';
import { type InsuranceData, emptyData, isInsuranceData } from '../src/core/model';
import { annualGross, detectLine, parseDocument, parseMoney } from '../src/core/parse';
import { layoutLines } from '../src/core/pdftext';
import { isContractOverview, parseContractOverview } from '../src/core/overview';
import { parseCsv, readTableFile } from '../src/core/table';
import { type TableImportResult, amount, importTable, overwrittenSince } from '../src/core/tableimport';
import { EXPORT_HEADERS, exportXlsx } from '../src/core/tableexport';
import { tripCheck } from '../src/core/trip';
import { claimMail, claimPlan } from '../src/core/claim';
import { fristenSheets, notfallSheets } from '../src/core/handoff';
import { readHandoff } from '../src/shared/handoff';
import { buildIcs } from '../src/core/ics';
import { findGaps } from '../src/core/gaps';
import { taxSummary } from '../src/core/tax';
import { decodeTerms, encodeTerms } from '../src/core/termspack';
import { searchPages } from '../src/core/termsearch';
import { deviceKind, deviceText, setupProblem, unlockProblem } from '../src/shared/device';
import { VaultError } from '../src/shared/vault';

// Alle Tests laufen mit den erfundenen Produkten aus fixtures.ts
setPrivateTerms(PACK);

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);
const TODAY = '2026-12-12';

// So sieht der Text einer Beitragsrechnung nach der Zeilenbildung aus (Spalten durch drei Leerzeichen getrennt).
const RECHNUNG = `MUSTER-ASSEKURANZ AG • Postfach 1 • 12345 Musterstadt
Es betreut Sie
Beispiel Finanzberatung GmbH
Herrn   Tel. 01234/5678
Max Mustermann
Musterweg 1
12345 Musterstadt
Musterstadt, 20.11.2026
Versicherungsnummer   1234567-8-0000
Prämienrechnung Nr.   ABC123-1
Versicherungsschutz   Musterkontor RundumPaket Rechtsschutz
Versicherer (VersStNr.)   Muster Rechtsschutz AG
Zeitraum   01.01.2027 bis 01.01.2028
Ausstellungsgrund   Folgeprämie
Versichertes Risiko   Rechtsschutz
Versicherungsart   Netto   VST   Brutto
Familien- und Verkehrs-RS   100,00 €   19,00 €   119,00 €
Wohnungs- und Grundstücks-RS
Inland   50,00 €   9,50 €   59,50 €
Rechnungsbetrag   150,00 €   28,50 €   178,50 €
Den Rechnungsbetrag ziehen wir am 04.01.2027 per SEPA-Lastschrift ein.
Zu Ihrem Rechtsschutzvertrag entfallen 25,50 % des Betrags auf den beruflichen
Lebensbereich, das entspricht 45,52 € Ihres Gesamtjahresbruttobetrags.
Beitragsanpassung
Hieraus ergibt sich auch für Ihren Vertrag eine Beitragsanpassung von 12,00 % zur
kommenden Hauptfälligkeit.`;

test('Zeilenbildung aus PDF-Textstücken', () => {
  const lines = layoutLines([
    { str: 'Versicherungsnummer', x: 79, y: 505, w: 108, h: 10 },
    { str: '1234567-8-0000', x: 215, y: 505, w: 73, h: 10 },
    { str: 'Prämienrechnung Nr.', x: 79, y: 492, w: 101, h: 10 },
    { str: 'ABC', x: 215, y: 492.5, w: 20, h: 10 },
    { str: '123', x: 235, y: 492.5, w: 15, h: 10 },
    { str: ' ', x: 260, y: 492, w: 40, h: 0 },
  ]);
  assert.deepEqual(lines, ['Versicherungsnummer   1234567-8-0000', 'Prämienrechnung Nr.   ABC123']);
});

test('Beträge und Sparten erkennen', () => {
  assert.equal(parseMoney('1.234,56 €'), 1234.56);
  assert.equal(parseMoney('19,00'), 19);
  assert.equal(detectLine('Tierhalterhaftpflicht'), 'tier');
  assert.equal(detectLine('Privathaftpflicht'), 'haftpflicht');
  assert.equal(detectLine('Kfz-Haftpflicht'), 'kfz');
  assert.equal(detectLine('Familien- und Verkehrs-RS'), 'rechtsschutz');
  assert.equal(detectLine('Hausratversicherung'), 'hausrat');
});

test('Beitragsrechnung auswerten', () => {
  const p = parseDocument(RECHNUNG, TODAY);
  assert.equal(p.number, '1234567-8-0000');
  assert.equal(p.reference, 'ABC123-1');
  assert.equal(p.kind, 'rechnung');
  assert.equal(p.date, '2026-11-20');
  assert.equal(p.periodFrom, '2027-01-01');
  assert.equal(p.periodTo, '2028-01-01');
  assert.equal(p.product, 'Musterkontor RundumPaket Rechtsschutz');
  assert.equal(p.insurer, 'Muster Rechtsschutz AG');
  assert.equal(p.advisor, 'Beispiel Finanzberatung GmbH');
  assert.equal(p.holder, 'Max Mustermann');
  assert.equal(p.line, 'rechtsschutz');
  assert.equal(p.reason, 'Folgeprämie');
  assert.deepEqual(p.positions.map((x) => x.name), ['Familien- und Verkehrs-RS', 'Wohnungs- und Grundstücks-RS Inland']);
  assert.equal(p.positions[1].gross, 59.5);
  assert.equal(p.gross, 178.5);
  assert.equal(p.net, 150);
  assert.equal(p.tax, 28.5);
  assert.equal(p.dueDate, '2027-01-04');
  assert.equal(p.paymentsPerYear, 1);
  assert.equal(p.increasePct, 12);
  assert.equal(p.workSharePct, 25.5);
  assert.equal(p.workShareAmount, 45.52);
  assert.deepEqual(p.missing, []);
});

test('Jahresbeitrag hochrechnen', () => {
  assert.equal(annualGross({ gross: 100, periodFrom: '2027-01-01', periodTo: '2028-01-01' }), 100);
  assert.equal(annualGross({ gross: 25, periodFrom: '2027-01-01', periodTo: '2027-04-01' }), 101.39);
  assert.equal(annualGross({ gross: 10, paymentsPerYear: 12 }), 120);
});

test('Produkt und Bausteine erkennen', () => {
  const p = parseDocument(RECHNUNG, TODAY);
  const prod = matchProduct({ product: p.product, insurer: p.insurer, text: RECHNUNG, line: p.line });
  assert.equal(prod?.id, 'muster-rechtsschutz');
  assert.equal(matchProduct({ product: 'Privathaftpflicht Komfort', insurer: 'Muster AG', text: 'Haftpflicht', line: 'haftpflicht' }), undefined);
  const doc = { positions: p.positions } as never;
  assert.deepEqual(activeModules(ks, [doc]), ['fv', 'wg']);
  const onlyFv = { positions: [{ name: 'Familien- und Verkehrs-RS' }] } as never;
  assert.deepEqual(activeModules(ks, [onlyFv]), ['fv']);
});

test('Leistungen je Tarif', () => {
  const ehe = ks.benefits.find((b) => b.id === 'ehe')!;
  assert.equal(benefitCovered(ks, ehe, 'aktiv', ['fv', 'wg']), 'nein');
  assert.equal(benefitCovered(ks, ehe, 'aktivplus', ['fv', 'wg']), 'ja');
  assert.equal(benefitCovered(ks, ehe, undefined, ['fv', 'wg']), 'teilweise');
  const wohnen = ks.benefits.find((b) => b.id === 'wohnen')!;
  assert.equal(benefitCovered(ks, wohnen, 'aktiv', ['fv']), 'nein');
  assert.equal(resolve(ks, ehe.limit, undefined)?.differs, true);
  assert.equal(resolve(ks, ehe.limit, 'aktivplus')?.text, 'bis 10.000 €');
});

test('Bin ich versichert? – Suche und Antwort', () => {
  const hits = searchSituations(ks, 'Vermieter Nebenkosten');
  assert.equal(hits[0].id, 's-nebenkosten');
  assert.equal(situationVerdict(ks, hits[0], 'aktiv', ['fv', 'wg']), 'ja');
  assert.equal(situationVerdict(ks, hits[0], 'aktiv', ['fv']), 'nein');
  const scheidung = ks.situations.find((s) => s.id === 's-scheidung')!;
  assert.equal(situationVerdict(ks, scheidung, 'aktiv', ['fv']), 'teilweise');
  assert.equal(situationVerdict(ks, scheidung, 'aktivplus', ['fv']), 'ja');
  assert.equal(searchSituations(ks, 'parken')[0].id, 's-parken');
  // Jede Situation verweist auf eine vorhandene Leistung
  for (const s of ks.situations) if (s.benefit) assert.ok(ks.benefits.some((b) => b.id === s.benefit), s.id);
});

test('Zuordnung zum Vertrag und Fristen', () => {
  const data = emptyData();
  const p = parseDocument(RECHNUNG, TODAY);
  const r = ingest(data, p, RECHNUNG, { hasFile: false }, 1);
  assert.equal(r.newContract, true);
  assert.equal(r.contract.catalogId, 'muster-rechtsschutz');
  data.contracts.push(r.contract);
  data.documents.push(r.document);
  // Dieselbe Rechnung erneut → ersetzt statt verdoppelt
  const again = ingest(data, p, RECHNUNG, { hasFile: false }, 2);
  assert.equal(again.newContract, false);
  assert.equal(again.replaces, r.document.id);

  const dl = contractDeadlines(r.contract, data.documents, TODAY, { noticeMonths: 3, increaseNoticeMonths: 1 });
  const sonder = dl.find((d) => d.kind === 'sonderkuendigung')!;
  assert.equal(sonder.date, '2026-12-23');
  assert.ok(sonder.urgent);
  const k = dl.find((d) => d.kind === 'kuendigung')!;
  assert.equal(k.date, '2027-09-30');
  assert.equal(dl.find((d) => d.kind === 'zahlung')?.date, '2027-01-04');
});

const PHV_RECHNUNG = RECHNUNG
  .replace('Musterkontor RundumPaket Rechtsschutz', 'Musterkontor RundumPaket Privathaftpflicht Komfort-Schutz')
  .replace('Muster Rechtsschutz AG', 'Muster Allgemeine Versicherungs-AG')
  .replace('Versichertes Risiko   Rechtsschutz', 'Versichertes Risiko   Privathaftpflicht')
  .replace(/Familien- und Verkehrs-RS[^\n]*\nWohnungs- und Grundstücks-RS\nInland/, 'Privathaftpflicht Familie')
  .replace('Zu Ihrem Rechtsschutzvertrag', 'Zu Ihrem Vertrag')
  .replace('1234567-8-0000', '7654321-0-0000');
const HR_RECHNUNG = PHV_RECHNUNG
  .replace('Privathaftpflicht Komfort-Schutz', 'Hausrat')
  .replace('Versichertes Risiko   Privathaftpflicht', 'Versichertes Risiko   Hausrat')
  .replace('Privathaftpflicht Familie', 'Hausratversicherung   80,00 €   15,20 €   95,20 €\nFahrraddiebstahl')
  .replace('7654321-0-0000', '5555555-5-0000');

test('Privathaftpflicht und Hausrat erkennen', () => {
  const p = parseDocument(PHV_RECHNUNG, TODAY);
  assert.equal(p.line, 'haftpflicht');
  assert.equal(p.variant, 'Komfort-Schutz');
  assert.equal(matchProduct({ ...p, text: PHV_RECHNUNG })?.id, 'muster-haftpflicht');
  const data = emptyData();
  const r = ingest(data, p, PHV_RECHNUNG, { hasFile: false });
  assert.equal(r.contract.catalogId, 'muster-haftpflicht');
  assert.equal(r.contract.variant, 'komfort');
  const h = parseDocument(HR_RECHNUNG, TODAY);
  assert.equal(h.line, 'hausrat');
  assert.equal(matchProduct({ ...h, text: HR_RECHNUNG })?.id, 'muster-hausrat');
  // Rechtsschutz bleibt Rechtsschutz
  assert.equal(matchProduct({ ...parseDocument(RECHNUNG, TODAY), text: RECHNUNG })?.id, 'muster-rechtsschutz');
});

test('Hausrat-Bausteine aus den Beitragspositionen', () => {
  const h = parseDocument(HR_RECHNUNG, TODAY);
  const mods = activeModules(hr, [{ positions: h.positions } as never]);
  assert.deepEqual(mods.sort(), ['fahrrad', 'hr']);
  const fahrrad = hr.situations.find((s) => s.id === 'h-fahrrad')!;
  const flut = hr.situations.find((s) => s.id === 'h-starkregen')!;
  assert.equal(situationVerdict(hr, fahrrad, 'standard', mods), 'ja');
  assert.equal(situationVerdict(hr, flut, 'standard', mods), 'nein');
  // Ohne Positionen: alle Bausteine annehmen
  assert.equal(activeModules(hr, []).length, hr.modules.length);
});

test('Haftpflicht: Leistungen je Schutzstufe und Suche', () => {
  const geliehen = phv.benefits.find((b) => b.id === 'geliehen')!;
  assert.equal(benefitCovered(phv, geliehen, 'basis', []), 'nein');
  assert.equal(benefitCovered(phv, geliehen, 'standard', []), 'ja');
  assert.equal(benefitCovered(phv, geliehen, undefined, []), 'teilweise');
  assert.equal(searchSituations(phv, 'Schlüssel verloren')[0].id, 'p-schluessel');
  assert.equal(searchSituations(hr, 'Fahrrad gestohlen')[0].id.startsWith('h-fahrrad'), true);
  // Jede Situation verweist auf eine vorhandene Leistung
  for (const p of [ks, phv, hr]) for (const s of p.situations) if (s.benefit) assert.ok(p.benefits.some((b) => b.id === s.benefit), `${p.id}: ${s.id} → ${s.benefit}`);
  for (const p of [ks, phv, hr]) assert.equal(new Set(p.benefits.map((b) => b.id)).size, p.benefits.length, p.id + ': doppelte Leistungs-ID');
});

test('Vorhandene Verträge nach einem Update zuordnen', () => {
  const data = emptyData();
  const p = parseDocument(PHV_RECHNUNG, TODAY);
  const r = ingest(data, p, PHV_RECHNUNG, { hasFile: false });
  // Simuliert einen Vertrag aus einer App-Version ohne Haftpflicht-Bedingungen
  data.contracts.push({ ...r.contract, catalogId: undefined, variant: undefined });
  data.documents.push(r.document);
  assert.equal(relinkCatalog(data, TODAY), 1);
  assert.equal(data.contracts[0].catalogId, 'muster-haftpflicht');
  assert.equal(data.contracts[0].variant, 'komfort');
  // Automatisch zugeordnet ist keine Änderung des Nutzers: Beim Austausch gewinnt weiter, was zuletzt bearbeitet wurde
  assert.equal(data.contracts[0].updatedAt, r.contract.updatedAt);
  assert.equal(relinkCatalog(data, TODAY), 0);
});

test('Kreditkarten und „Doppelt abgesichert“', () => {
  // Karten werden ohne Dokument angelegt und nie per Text erkannt
  assert.equal(matchProduct({ ...parseDocument(PHV_RECHNUNG, TODAY), text: PHV_RECHNUNG })?.id, 'muster-haftpflicht');
  for (const p of [rot, blau]) {
    assert.equal(p.line, 'karte');
    assert.ok(p.manual);
    for (const s of p.situations) if (s.benefit) assert.ok(p.benefits.some((b) => b.id === s.benefit), `${p.id}: ${s.id}`);
    assert.equal(new Set(p.benefits.map((b) => b.id)).size, p.benefits.length);
  }
  const topicIds = new Set(TOPICS.map((t) => t.id));
  for (const p of products()) for (const b of p.benefits) for (const t of b.topics ?? []) assert.ok(topicIds.has(t), `${p.id}/${b.id}: Thema ${t}`);
  const data = emptyData();
  const h = parseDocument(HR_RECHNUNG, TODAY);
  const r = ingest(data, h, HR_RECHNUNG, { hasFile: false });
  data.contracts.push(r.contract, { id: 'a', updatedAt: 1, number: 'ohne Nummer', line: 'karte', catalogId: rot.id, fee: 600 },
    { id: 'm', updatedAt: 1, number: 'ohne Nummer', line: 'karte', catalogId: blau.id });
  data.documents.push(r.document);
  const cov = coverageByTopic(data.contracts, (id) => data.documents.filter((d) => d.contractId === id));
  const gepaeck = cov.find((t) => t.topic.id === 'gepaeck')!;
  assert.equal(gepaeck.contracts, 3);
  assert.equal(cov.find((t) => t.topic.id === 'auslandskranken')!.contracts, 2);
  assert.equal(cov.find((t) => t.topic.id === 'mietwagen-kasko')!.contracts, 2);
  assert.ok(searchSituations(rot, 'Koffer').length > 0);
  assert.ok(searchSituations(blau, 'Koffer verspätet').length > 0);
});

// Erfundene Vertragsübersicht – einmal als Text aus dem PDF (Bezeichnung und Wert in einer Zeile) …
const UEBERSICHT = `Musterkontor AG • Postfach 1234 • 12345 Musterstadt
Herrn
Max Mustermann
Musterweg 1
12345 Musterstadt
Musterstadt, den 30.09.2026
Vertragsübersicht       Musterkontor RundumPaket
Kundennummer            1111111
Stand                   30.09.2026
Versicherungsnehmer     Max Mustermann, geb. 01.01.1980
Privathaftpflichtversicherung
Versicherungsnummer     RP-02-1111111
Versicherungsbeginn     01.03.2020, 0:00 Uhr
Zahlweise               Lastschrift, jährlich
Deckungssummen          50.000.000 €   pauschal für Personen- Sach-, Vermögens- und
                        Mietsachschäden
                        maximal 15.000.000 EUR je geschädigte Person
Versicherungsumfang     Komfort
Tarifart                Partnertarif
Selbstbeteiligung       ohne
Bündelrabatt 1          10%
Jahresbruttoprämie*     70,00 €
Bruttoprämie gem.
Zahlweise*              70,00 €
Hausratversicherung
Versicherungsnummer     RP-03-2222222
Versicherungsbeginn     15.06.2024, 0:00 Uhr
Zahlweise               Lastschrift, jährlich
Risikoanschrift         D;12345 Musterstadt;Musterweg 1
Wohnfläche              100 qm
Versicherungssumme      65.000,00 €
Versicherungsumfang     Komfort
                        Elementarschäden
                        Fahrraddiebstahl (insgesamt) bis 5.000,00 €
Tarifart                Öffentlicher Dienst
Selbstbeteiligung       ohne
Jahresbruttoprämie*     150,00 €
Bruttoprämie gem.
Zahlweise*              150,00 €
Rechtsschutzversicherung
Versicherungsnummer     1234567-8-0000
Versicherungsbeginn     01.01.2010, 0:00 Uhr
Zahlweise               Lastschrift, jährlich
Versicherungsumfang     Familien- und Verkehrs-RS
                        Wohnungs- und Grundstücks-RS Inland
Tarifart                Familientarif
Jahresbruttoprämie*     300,00 €
Bruttoprämie gem.
Zahlweise*              300,00 €
Jahresbrutto gesamt:    520,00 €
Musterkontor RundumPaket Haftpflichtversicherung
Versicherungsnummer     RP-02-1111111
Änderungsgrund          Änderung Rabatt`;

// … und wie Live Text ein Foto oft liefert: erst die Bezeichnungen, dann die Werte
const UEBERSICHT_FOTO = `Vertragsübersicht
Musterkontor RundumPaket
Kundennummer
Stand
1111111
30.09.2026
Hausratversicherung ★★★★★
Versicherungsnummer
Versicherungsbeginn
Zahlweise
Risikoanschrift
Wohnfläche
Versicherungssumme
Versicherungsumfang
RP-03-2222222
15.06.2024, 0:00 Uhr
Lastschrift, jährlich
D;12345 Musterstadt;Musterweg 1
100 qm
65.000,00 €
Komfort
Elementarschäden
Fahrraddiebstahl (insgesamt) bis 5.000,00 €
Tarifart
Selbstbeteiligung
Bündelrabatt 1
Öffentlicher Dienst
ohne
10%
Jahresbruttoprämie*
Bruttoprämie gem.
Zahlweise*
150,00 €
150,00 €
Jahresbrutto gesamt:
150,00 €`;

test('Vertragsübersicht mit mehreren Verträgen', () => {
  assert.ok(isContractOverview(UEBERSICHT));
  assert.ok(!isContractOverview(RECHNUNG));
  const parts = parseContractOverview(UEBERSICHT, TODAY);
  assert.deepEqual(parts.map((x) => x.doc.number), ['RP-02-1111111', 'RP-03-2222222', '1234567-8-0000']);
  const [phvP, hrP, rsP] = parts.map((x) => x.doc);
  assert.equal(phvP.kind, 'uebersicht');
  assert.equal(phvP.date, '2026-09-30');
  assert.equal(phvP.startDate, '2020-03-01');
  assert.equal(phvP.gross, 70);
  assert.equal(phvP.deductible, 0);
  assert.equal(phvP.holder, 'Max Mustermann');
  assert.match(phvP.facts!.find((f) => f.label === 'Deckungssumme')!.value, /50 Mio\. € pauschal, höchstens 15 Mio\. €/);
  assert.equal(hrP.gross, 150);
  assert.deepEqual(hrP.facts!.map((f) => f.label + ': ' + f.value), ['Versicherungssumme: 65.000 €', 'Wohnfläche: 100 m²', 'Fahrraddiebstahl: bis 5.000 € insgesamt', 'Tarifart: Öffentlicher Dienst']);
  assert.equal(rsP.gross, 300);

  // Bestehender Rechtsschutz-Vertrag (gleiche Nummer) wird ergänzt, zwei Verträge kommen neu dazu
  const data = emptyData();
  const rs = ingest(data, parseDocument(RECHNUNG, TODAY), RECHNUNG, { hasFile: false }, 1);
  data.contracts.push(rs.contract); data.documents.push(rs.document);
  const results = parts.map((x) => {
    const r = ingest(data, x.doc, x.text, { hasFile: false }, 2);
    const i = data.contracts.findIndex((c) => c.id === r.contract.id);
    if (i >= 0) data.contracts[i] = r.contract; else data.contracts.push(r.contract);
    data.documents.push(r.document);
    return r;
  });
  assert.deepEqual(results.map((r) => r.newContract), [true, true, false]);
  assert.deepEqual(results.map((r) => r.contract.catalogId), ['muster-haftpflicht', 'muster-hausrat', 'muster-rechtsschutz']);
  assert.equal(results[0].contract.variant, 'komfort');
  assert.equal(results[1].contract.variant, 'komfort');
  assert.equal(results[2].contract.startDate, '2010-01-01');
  // Hausrat-Bausteine aus dem Umfang: Elementar und Fahrrad ja, Glas und Unbenannte Gefahren nein
  const mods = activeModules(hr, [results[1].document]);
  assert.deepEqual(mods.sort(), ['elementar', 'fahrrad', 'hr']);
  // Fahrrad-Höchstbetrag aus dem eigenen Vertrag
  const bike = hr.benefits.find((b) => b.id === 'fahrrad')!;
  assert.equal(limitFor(results[1].contract, hr, bike)?.text, 'bis 5.000 € insgesamt');
  // Der Jahresbeitrag des Rechtsschutzes bleibt der aus der neueren Rechnung
  assert.equal(results[2].contract.number, '1234567-8-0000');
});

test('Vertragsübersicht aus Live Text (Spalten nacheinander)', () => {
  assert.ok(isContractOverview(UEBERSICHT_FOTO));
  const [p] = parseContractOverview(UEBERSICHT_FOTO, TODAY).map((x) => x.doc);
  assert.equal(p.number, 'RP-03-2222222');
  assert.equal(p.date, '2026-09-30');
  assert.equal(p.startDate, '2024-06-15');
  assert.equal(p.gross, 150);
  assert.equal(p.variant, 'Komfort');
  assert.deepEqual(p.facts!.map((f) => f.label), ['Versicherungssumme', 'Wohnfläche', 'Fahrraddiebstahl', 'Tarifart']);
  assert.deepEqual(activeModules(hr, [{ positions: p.positions } as never]).sort(), ['elementar', 'fahrrad', 'hr']);
});

// Erfundener Versicherungsschein im Aufbau von Musterkontor RundumPaket
const POLICE = `RundumPaket
Versicherungsschein   Hausratversicherung
Versicherungsnummer   RP-03-2222222   Es betreut Sie:
Beispiel Finanzberatung SE
Versicherungsnehmer   Max Mustermann   GS Musterstadt
Ausstellungsdatum   01.04.2026
Ausstellungsgrund   Aktueller Vertragsstand
Gültig ab   15.06.2026
Versicherer   Muster Allgemeine Versicherungs-AG
Versicherungsbeginn   15.06.2024, 0:00 Uhr
Versicherungsablauf   15.06.2027, 0:00 Uhr
Hauptfälligkeit   15.06.
Zahlart / Zahlweise   Lastschrift, jährlich
Wohnfläche   100 m²
Versicherungssumme   65.000,00 €
Prämienberechnung   VS Einschluss   Prämie
Hausrat Komfort-Schutz   65.000,00 € 15.06.2024   50,00 €
Unbenannte Gefahren   65.000,00 € 15.06.2024   0,00 €
Weitere Elementargefahren   65.000,00 € 15.06.2024   10,00 €
Fahrraddiebstahl   5.000,00 € 15.06.2024   60,00 €
zzgl. Versicherungssteuer   19,38 €
Steuersatz: 16,15 % (19 % auf 85 % der Nettoprämie)
Bruttojahresprämie   139,38 €
Bruttoprämie gemäß Zahlweise   139,38 €
Seite 1 von 3
Es besteht kein Versicherungsschutz für:
-   Glasbruch
Die im Versicherungsschein genannten Prämien basieren auf einem Tarif für die Zielgruppe
„Öffentlicher Dienst“. Aufgrund der Kombination von Bausteinen wird Ihnen ein Bündelrabatt in Höhe von 10 % gewährt.
Auf unser Recht, den Teil des Beitrags, der auf die Zeit vor dem Ende der Widerrufsfrist entfällt, … Nachtrag … Musterkontor AG`;

test('Versicherungsschein lesen (Bausteine, Summen, Ablauf)', () => {
  const p = parseDocument(POLICE, TODAY);
  assert.equal(p.kind, 'police');
  assert.equal(p.product, 'Musterkontor RundumPaket Hausrat');
  assert.equal(p.gross, 139.38);
  assert.equal(p.tax, 19.38);
  assert.equal(p.paymentsPerYear, 1);
  assert.equal(p.startDate, '2024-06-15');
  assert.equal(p.periodTo, '2027-06-15');
  assert.deepEqual(p.positions.map((x) => x.name), ['Hausrat Komfort-Schutz', 'Unbenannte Gefahren', 'Weitere Elementargefahren', 'Fahrraddiebstahl']);
  assert.deepEqual(p.facts!.map((f) => `${f.label}: ${f.value}`), ['Versicherungssumme: 65.000 €', 'Wohnfläche: 100 m²', 'Fahrraddiebstahl: bis 5.000 € insgesamt', 'Tarifart: Öffentlicher Dienst', 'Bündelrabatt: 10 %']);
  const data = emptyData();
  const r = ingest(data, p, POLICE, { hasFile: false });
  assert.equal(r.contract.catalogId, 'muster-hausrat');
  assert.equal(r.contract.variant, 'komfort');
  data.contracts.push(r.contract); data.documents.push(r.document);
  // Eine spätere Vertragsübersicht nennt „Unbenannte Gefahren“ nicht – der Versicherungsschein gilt trotzdem
  const [ueb] = parseContractOverview(UEBERSICHT_FOTO, TODAY);
  const r2 = ingest(data, ueb.doc, ueb.text, { hasFile: false });
  assert.equal(r2.newContract, false);
  data.documents.push(r2.document);
  assert.deepEqual(activeModules(hr, data.documents).sort(), ['elementar', 'fahrrad', 'hr', 'unbenannt']);
  assert.equal(r2.contract.facts!.find((f) => f.label === 'Bündelrabatt')?.value, '10 %');
  assert.equal(r2.contract.factsFrom, '2026-09-30');
});

// Minimale .xlsx-Datei bauen (wie sie Google Tabellen liefert: gemeinsame Texte, Zahlen als Zahl, Texte gepackt)
async function xlsx(rows: (string | number)[][]): Promise<Uint8Array> {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const shared: string[] = [];
  const col = (i: number) => String.fromCharCode(65 + (i % 26)).padStart(i >= 26 ? 2 : 1, 'A');
  const sheet = '<?xml version="1.0"?><worksheet><sheetData>' + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
    if (v === '') return '';
    const ref = `${col(ci)}${ri + 1}`;
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    shared.push(v);
    return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
  }).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const ss = '<?xml version="1.0"?><sst>' + shared.map((x) => `<si><t xml:space="preserve">${esc(x)}</t></si>`).join('') + '</sst>';
  const files: [string, string, boolean][] = [
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Verträge" sheetId="1" r:id="rId3"/></sheets></workbook>', false],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId3" Type="worksheet" Target="worksheets/sheet7.xml"/></Relationships>', false],
    ['xl/worksheets/sheet7.xml', sheet, true],
    ['xl/sharedStrings.xml', ss, true],
  ];
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let off = 0;
  for (const [name, content, pack] of files) {
    const raw = enc.encode(content);
    const data = pack ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()) : raw;
    const n = enc.encode(name);
    const local = new Uint8Array(30 + n.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, pack ? 8 : 0, true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, n.length, true); local.set(n, 30);
    const cen = new Uint8Array(46 + n.length); const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, pack ? 8 : 0, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, off, true); cen.set(n, 46);
    parts.push(local, data); central.push(cen); off += local.length + data.length;
  }
  const cenLen = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cenLen, true); ev.setUint32(16, off, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

const HEAD = ['Übernehmen', 'Sparte', 'Produkt', 'Versicherer', 'Verwaltet von', 'Versicherungsnummer', 'Versicherungsnehmer', 'Stufe', 'Bausteine im Vertrag',
  'Nicht versichert', 'Versicherungsbeginn', 'Ablauf / Hauptfälligkeit', 'Beitrag je Zahlung (€)', 'Zahlungen im Jahr', 'Jahresbeitrag (€)', 'Selbstbeteiligung (€)',
  'Versicherungs- / Deckungssumme', 'Wohnfläche (m²)', 'Fahrrad bis (€)', 'Tarifart', 'Bündelrabatt', 'Betreut von', 'Stand', 'Quelle', 'Hinweis'];

test('Tabelle übernehmen (Excel und CSV)', async () => {
  assert.equal(amount('74,05'), 74.05);
  assert.equal(amount('7.400'), 7400);
  assert.equal(amount('1.234,56 €'), 1234.56);
  assert.equal(amount('50 Mio. €'), 50_000_000);
  assert.equal(amount('abc'), undefined);

  const data = emptyData();
  const r0 = ingest(data, parseDocument(RECHNUNG, TODAY), RECHNUNG, { hasFile: false });
  data.contracts.push(r0.contract); data.documents.push(r0.document);

  const bytes = await xlsx([
    ['Versicherungen – Import'],
    [],
    HEAD,
    ['ja', 'Privathaftpflicht', 'Musterkontor RundumPaket Privathaftpflicht', '', 'Musterkontor AG', '\'RP-02-0000001', 'Max Mustermann', 'Komfort', '', '', '01.02.2020', '', 50, 1, 50, 0, 50000000, '', '', 'Partnertarif', '10 %', 'Beispiel Finanzberatung', '30.09.2026', 'Vertragsübersicht', ''],
    ['ja', 'Hausrat', 'Musterkontor RundumPaket Hausrat', 'Muster Versicherung AG', 'Musterkontor AG', 'RP-03-0000002', 'Max Mustermann', 'Komfort', 'Unbenannte Gefahren, Weitere Elementargefahren, Fahrraddiebstahl', 'Glasbruch', '23.05.2025', '24.05.2027', 150.5, 1, 150.5, 0, 80000, 100, 5000, 'Öffentlicher Dienst', '10 %', '', '22.04.2026', 'Versicherungsschein', 'Kündigung 3 Monate vor Ablauf'],
    ['ja', 'Rechtsschutz', 'Musterkontor RundumPaket Rechtsschutz', '', '', '1234567-8-0000', '', '', 'Familien- und Verkehrs-Rechtsschutz, Wohnungs- und Grundstücks-Rechtsschutz Inland', '', '01.01.2006', '01.01.', 178.5, 1, 178.5, '', '', '', '', 'Familientarif', '', '', '22.11.2026', 'Rechnung', 'Tarif im Schein prüfen'],
    ['ja', 'Kreditkarte', 'Musterkarte Rot', '', 'Musterbank', '–', '', '', '', '', '', '', 600, 1, 600, '', '', '', '', '', '', '', '12.12.2026', '', ''],
    ['ja', 'Unfall', 'Muster Unfallversicherung', 'Muster Unfall AG', '', 'UV-0000003', 'Max Mustermann', '', '', '', '', '', 5.54, 12, '', '', '', '', '', '', '', '', '12.12.2026', '', ''],
    ['nein', 'Krankenversicherung', 'Muster Kranken AG', '', '', 'KV-1', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Gesundheits-App'],
  ]);
  const table = await readTableFile(bytes);
  assert.equal(table[2][0], 'Übernehmen');
  assert.equal(table[3][12], '50');
  const r = importTable(data, table, TODAY, 1);
  assert.equal(r.created.length, 4);
  assert.equal(r.updated.length, 1);
  assert.equal(r.skipped.length, 1);
  const by = (n: string) => r.contracts.find((c) => c.number === n)!;
  const phvC = by('RP-02-0000001');
  assert.equal(phvC.catalogId, phv.id);
  assert.equal(phvC.variant, 'komfort');
  assert.equal(phvC.fee, 50);
  assert.equal(phvC.startDate, '2020-02-01');
  assert.deepEqual(phvC.facts?.find((f) => f.label === 'Deckungssumme')?.value, '50.000.000 €');
  const hrC = by('RP-03-0000002');
  assert.equal(hrC.catalogId, hr.id);
  assert.equal(hrC.facts?.find((f) => f.label === 'Fahrraddiebstahl')?.value, 'bis 5.000 € insgesamt');
  assert.equal(hrC.facts?.find((f) => f.label === 'Wohnfläche')?.value, '100 m²');
  assert.equal(hrC.note, 'Kündigung 3 Monate vor Ablauf');
  const hrDoc = r.documents.find((d) => d.contractId === hrC.id)!;
  assert.equal(hrDoc.kind, 'tabelle');
  assert.equal(hrDoc.periodTo, '2027-05-24');
  assert.deepEqual(activeModules(hr, [hrDoc]).sort(), ['elementar', 'fahrrad', 'hr', 'unbenannt']);
  const rsC = by('1234567-8-0000');
  assert.equal(rsC.id, r0.contract.id);
  assert.equal(rsC.startDate, '2006-01-01');
  const rsDoc = r.documents.find((d) => d.contractId === rsC.id)!;
  assert.equal(rsDoc.periodTo, '2027-01-01');
  // Die Rechnung bleibt maßgeblich für die Bausteine
  assert.deepEqual(activeModules(ks, [r0.document, rsDoc]), activeModules(ks, [r0.document]));
  const card = r.contracts.find((c) => c.line === 'karte')!;
  assert.equal(card.catalogId, rot.id);
  assert.equal(card.fee, 600);
  const uv = by('UV-0000003');
  assert.equal(uv.line, 'unfall');
  assert.equal(uv.fee, 66.48);
  assert.equal(importTable(emptyData(), [['Sparte', 'Produkt', 'Beitrag je Zahlung', 'Zahlungen im Jahr', 'Wohnfläche'], ['Unfall', 'X', '5.54', '12.0', '139.0']], TODAY).created[0].fee, 66.48);

  // Zweimal übernehmen legt nichts doppelt an
  data.contracts = data.contracts.map((c) => r.updated.find((u) => u.id === c.id) ?? c);
  data.contracts.push(...r.created); data.documents.push(...r.documents);
  const again = importTable(data, table, TODAY, 2);
  assert.equal(again.created.length, 0);
  assert.equal(again.updated.length, 0);
  assert.equal(again.unchanged.length, 5);
  assert.ok(again.documents.every((d) => r.documents.some((x) => x.id === d.id)));

  // CSV mit Semikolon und Anführungszeichen (Excel/Numbers in Deutschland)
  const csv = '﻿Sparte;Produkt;Versicherungsnummer;Jahresbeitrag;Hinweis\r\nKreditkarte;Musterkarte Blau;;"0";"Gebühr je nach Umsatz; selbst eintragen"\r\n';
  const t2 = parseCsv(csv);
  assert.equal(t2[1][4], 'Gebühr je nach Umsatz; selbst eintragen');
  const r2 = importTable(emptyData(), t2, TODAY);
  assert.equal(r2.created[0].catalogId, blau.id);
  assert.equal(r2.created[0].fee, 0);
});

test('Excel-Export und erneut übernehmen (Excel als Datenbank)', async () => {
  const data = emptyData();
  const r0 = ingest(data, parseDocument(RECHNUNG, TODAY), RECHNUNG, { hasFile: false });
  data.contracts.push(r0.contract); data.documents.push(r0.document);
  const first = importTable(data, await readTableFile(await xlsx([HEAD,
    ['ja', 'Hausrat', 'Musterkontor RundumPaket Hausrat', 'Muster Versicherung AG', 'Musterkontor AG', 'RP-03-0000002', 'Max Mustermann', 'Komfort', 'Unbenannte Gefahren, Weitere Elementargefahren, Fahrraddiebstahl', 'Glasbruch', '23.05.2025', '24.05.2027', 150.5, 1, 150.5, 0, 80000, 100, 5000, 'Öffentlicher Dienst', '10 %', '', '22.04.2026', 'Versicherungsschein', 'Alter Hinweis'],
    ['ja', 'Kreditkarte', 'Musterkarte Rot', '', 'Musterbank', '', '', '', '', '', '', '', 50, 12, '', '', '', '', '', '', '', '', '12.12.2026', '', ''],
  ])), TODAY, 1);
  data.contracts.push(...first.created); data.documents.push(...first.documents);
  data.contracts.push({ id: 'manuell-1', updatedAt: 5, number: 'ohne Nummer', line: 'karte', catalogId: blau.id, note: 'in der App angelegt' });

  const bytes = exportXlsx(data, TODAY);
  const table = await readTableFile(bytes);
  assert.deepEqual(table[0], [...EXPORT_HEADERS]);
  assert.equal(table.length, 5);
  const hrRow = table.find((r) => r[5] === 'RP-03-0000002')!;
  assert.equal(hrRow[7], 'Komfort-Schutz');
  assert.equal(hrRow[8], 'Hausrat, Elementarschäden, Fahrraddiebstahl, Unbenannte Gefahren');
  assert.equal(hrRow[18], '5000');
  const rotRow = table.find((r) => r[2] === 'Musterkarte Rot')!;
  assert.equal(rotRow[14], '600'); // Formel mit berechnetem Wert

  // Unverändert zurück: nichts neu, nichts geändert – auch der in der App angelegte Vertrag wird wiedererkannt
  const same = importTable(structuredClone(data), table, TODAY, 2);
  assert.equal(same.created.length, 0);
  assert.equal(same.updated.length, 0);
  assert.equal(same.unchanged.length, 4);
  assert.equal(same.documents.length, 0);

  // In Excel geändert: Hinweis und Fahrrad-Betrag; die ID findet den Vertrag
  const edited = table.map((r) => [...r]);
  const ei = edited.findIndex((r) => r[5] === 'RP-03-0000002');
  edited[ei][24] = 'Neuer Hinweis'; edited[ei][18] = '7400';
  const ch = importTable(structuredClone(data), edited, TODAY, 3);
  assert.equal(ch.updated.length, 1);
  assert.equal(ch.unchanged.length, 3);
  const hrC = ch.updated[0];
  assert.equal(hrC.note, 'Neuer Hinweis');
  assert.equal(hrC.facts?.find((f) => f.label === 'Fahrraddiebstahl')?.value, 'bis 7.400 € insgesamt');

  // Warnung: In der App nach dem letzten Abgleich geändert → würde überschrieben
  const d2 = structuredClone(data);
  d2.contracts.find((c) => c.id === hrC.id)!.updatedAt = 100;
  const plan = importTable(structuredClone(d2), edited, TODAY, 101);
  assert.equal(overwrittenSince(d2, plan, 50).length, 1);
  assert.equal(overwrittenSince(d2, plan, 200).length, 0);
  assert.equal(overwrittenSince(d2, plan, undefined).length, 0);

  // In der App gelöscht → wird nicht wieder angelegt
  const d3 = structuredClone(data);
  d3.contracts.find((c) => c.id === 'manuell-1')!.deleted = true;
  const del = importTable(d3, table, TODAY, 4);
  assert.equal(del.created.length, 0);
  assert.ok(del.skipped.some((s) => /gelöscht/.test(s.reason)));
});

// Wie store.applyTable: neue und geänderte Verträge samt Tabellen-Dokumenten speichern
const applyTable = (d: InsuranceData, r: TableImportResult) => {
  const put = <T extends { id: string }>(list: T[], rec: T) => { const i = list.findIndex((x) => x.id === rec.id); if (i >= 0) list[i] = rec; else list.push(rec); };
  for (const c of [...r.created, ...r.updated]) put(d.contracts, c);
  for (const x of r.documents) put(d.documents, x);
};
const counts = (r: TableImportResult) => [r.created.length, r.updated.length, r.unchanged.length];
const idsOf = (d: InsuranceData) => d.contracts.map((c) => c.id).sort();

test('Excel auf mehreren Geräten: gleiche IDs, auch ohne Versicherungsnummer nichts doppelt', async () => {
  const a = emptyData();
  const r0 = ingest(a, parseDocument(RECHNUNG, TODAY), RECHNUNG, { hasFile: false });
  a.contracts.push({ ...r0.contract, updatedAt: 500, label: 'Familie' }); a.documents.push(r0.document);
  a.contracts.push({ id: 'kfz-1', updatedAt: 500, number: 'ohne Nummer', line: 'kfz', insurer: 'Muster Auto AG', note: 'Kombi' });
  for (const [id, holder] of [['karte-1', 'Max Mustermann'], ['karte-2', 'Erika Mustermann']]) {
    a.contracts.push({ id, updatedAt: 500, number: 'ohne Nummer', line: 'karte', catalogId: rot.id, holder });
  }
  const table = await readTableFile(exportXlsx(a, TODAY));

  // Zweites Gerät, nur aus der Excel-Datei befüllt: dieselben Verträge mit denselben IDs, danach nichts Neues
  const b = emptyData();
  const first = importTable(b, table, TODAY, 900);
  assert.deepEqual(counts(first), [4, 0, 0]);
  applyTable(b, first);
  assert.deepEqual(idsOf(b), idsOf(a));
  assert.deepEqual(counts(importTable(b, table, TODAY, 901)), [0, 0, 4]);

  // In Excel geändert: Der Vertrag ohne Nummer wird über die ID gefunden
  const edited = table.map((r) => (r[25] === 'kfz-1' ? r.map((v, i) => (i === 3 ? 'Neue Auto AG' : v)) : r));
  const ch = importTable(b, edited, TODAY, 902);
  assert.deepEqual(counts(ch), [0, 1, 3]);
  assert.equal(ch.updated[0].insurer, 'Neue Auto AG');

  // Austausch in beide Richtungen: nichts doppelt, und die ausführlicheren Angaben des ersten Geräts bleiben erhalten
  for (const m of [mergeData(a, b).data, mergeData(b, a).data]) {
    assert.deepEqual(idsOf(m), idsOf(a));
    assert.equal(m.contracts.find((c) => c.id === r0.contract.id)!.label, 'Familie');
  }

  // Drittes Gerät mit derselben Datei: Auch das Tabellen-Dokument (Bausteine, Ablauf) ist dasselbe
  const c = emptyData();
  applyTable(c, importTable(c, table, TODAY, 903));
  assert.equal(c.documents.length, 1);
  assert.deepEqual(mergeData(b, c).stats, { added: 0, updated: 0, deleted: 0, unchanged: 5 });

  // In der App gelöscht → wird auch hier nicht wieder angelegt
  const del = structuredClone(b);
  del.contracts = del.contracts.map((c) => (c.id === 'kfz-1' ? { ...c, updatedAt: 950, deleted: true } : c));
  assert.deepEqual(counts(importTable(del, table, TODAY, 951)), [0, 0, 3]);
});

test('Tabelle ohne passende IDs: Verträge ohne Nummer wiederfinden', () => {
  const head = ['Sparte', 'Produkt', 'Versicherer', 'Versicherungsnummer', 'Jahresbeitrag', 'Hinweis', 'ID (nicht ändern)'];
  const auto = ['Kfz', '', 'Muster Auto AG', '', '500', 'Kombi', 'fremd-1'];
  const karte = ['Kreditkarte', 'Musterkarte Rot', '', '–', '600', '', 'fremd-2'];

  // Mit einer älteren App-Version befüllt: Die Verträge haben andere IDs als die Datei
  const old = emptyData();
  applyTable(old, importTable(old, [head, auto, karte].map((r) => r.slice(0, 6)), TODAY, 1));
  assert.ok(!idsOf(old).includes('fremd-1'));
  assert.deepEqual(counts(importTable(old, [head, auto, karte], TODAY, 2)), [0, 0, 2]);

  // Zweites Auto beim selben Versicherer, auch in umgekehrter Reihenfolge: zwei Verträge, beim zweiten Mal nichts Neues
  const two = emptyData();
  applyTable(two, importTable(two, [head, auto], TODAY, 1));
  const both = [head, ['Kfz', '', 'Muster Auto AG', 'ohne Nummer', '300', 'Kleinwagen', ''], auto];
  const r = importTable(two, both, TODAY, 2);
  assert.deepEqual(counts(r), [1, 0, 1]);
  assert.equal(r.created[0].note, 'Kleinwagen');
  applyTable(two, r);
  assert.deepEqual(counts(importTable(two, both, TODAY, 3)), [0, 0, 2]);

  // Kopierte Zeile trägt noch die ID des Originals: eigener Vertrag, das Original bleibt, wie es ist
  const copy = [head, auto, auto.map((v, i) => (i === 4 ? '450' : i === 5 ? 'Cabrio' : v))];
  for (const start of [emptyData(), structuredClone(two)]) {
    start.contracts = start.contracts.filter((c) => c.id === 'fremd-1');
    applyTable(start, importTable(start, copy, TODAY, 4));
    assert.equal(start.contracts.length, 2);
    assert.equal(start.contracts.find((c) => c.id === 'fremd-1')!.note, 'Kombi');
    assert.deepEqual(counts(importTable(start, copy, TODAY, 5)), [0, 0, 2]);
  }

  // Eine Zeile ohne Namen gehört nicht zu einer in der App angelegten Karte
  const manual = emptyData();
  manual.contracts.push({ id: 'karte-app', updatedAt: 1, number: 'ohne Nummer', line: 'karte', catalogId: blau.id, fee: 0 });
  assert.deepEqual(counts(importTable(manual, [head, ['Kreditkarte', '', '', '', '50', '', '']], TODAY, 2)), [1, 0, 0]);

  // Erst die Tabelle, dann die private Bedingungsdatei geladen: Die Karte wird zugeordnet, nicht doppelt angelegt
  setPrivateTerms(null);
  const late = emptyData();
  try { applyTable(late, importTable(late, [head.slice(0, 6), karte.slice(0, 6)], TODAY, 1)); } finally { setPrivateTerms(PACK); }
  assert.equal(late.contracts[0].catalogId, undefined);
  const linked = importTable(late, [head.slice(0, 6), karte.slice(0, 6)], TODAY, 2);
  assert.deepEqual(counts(linked), [0, 1, 0]);
  assert.equal(linked.updated[0].catalogId, rot.id);
});

test('Werkzeuge: Reise-Check, Schadenfall, Kalender, Lücken, Steuer', () => {
  const data = emptyData();
  const r0 = ingest(data, parseDocument(RECHNUNG, TODAY), RECHNUNG, { hasFile: false });
  data.contracts.push(r0.contract); data.documents.push(r0.document);
  const csv = [
    'Sparte;Produkt;Verwaltet von;Versicherungsnummer;Versicherungsnehmer;Stufe;Bausteine im Vertrag;Ablauf;Jahresbeitrag;Versicherungssumme;Wohnfläche;Fahrrad bis',
    'Privathaftpflicht;Musterkontor RundumPaket Privathaftpflicht;Musterkontor AG;RP-02-0000001;Max Mustermann;Komfort;;;60;50 Mio. €;;',
    'Hausrat;Musterkontor RundumPaket Hausrat;Musterkontor AG;RP-03-0000002;Max Mustermann;Komfort;Weitere Elementargefahren, Fahrraddiebstahl;24.05.2027;150;80000;100;3000',
    'Kreditkarte;Musterkarte Rot;Musterbank;;;;;;600;;;',
    'Kreditkarte;Musterkarte Blau;Musterbank;;;;;;0;;;',
    'Unfall;Muster Unfallversicherung;;UV-1;Max Mustermann;;;;120;;;',
  ].join('\n');
  const r = importTable(data, parseCsv(csv), TODAY);
  data.contracts.push(...r.created); data.documents.push(...r.documents);
  const docsOf = (id: string) => data.documents.filter((d) => d.contractId === id);
  const cs = data.contracts;

  // Reise-Check
  const long = tripCheck(cs, docsOf, { region: 'europa', from: '2027-03-01', to: '2027-04-19', flight: true, cruise: true, ownCar: false, rentalCar: true, paidWith: 'andere', rentalPaidWith: 'andere' });
  assert.equal(long.days, 50);
  const kr = long.topics.find((t) => t.topic.id === 'auslandskranken')!;
  assert.equal(kr.status, 'bedingt');
  assert.ok(kr.entries.some((e) => e.entry.product.id === 'muster-karte-rot' && !e.applies));
  assert.ok(long.tips.some((t) => t.includes('30 Tage')));
  assert.ok(long.tips.some((t) => t.includes('nicht mit der Musterkarte Rot bezahlt')));
  assert.ok(long.topics.find((t) => t.topic.id === 'mietwagen-kasko')!.entries.some((e) => e.applies && e.entry.product.id === 'muster-karte-blau'));
  assert.ok(long.extra.some((e) => e.contract.line === 'unfall'));
  const short = tripCheck(cs, docsOf, { region: 'welt', from: '2027-03-01', to: '2027-03-10', flight: true, cruise: false, ownCar: false, rentalCar: false, paidWith: 'rot', rentalPaidWith: 'rot' });
  assert.equal(short.topics.find((t) => t.topic.id === 'auslandskranken')!.status, 'ok');
  assert.ok(!short.topics.some((t) => t.topic.id.startsWith('mietwagen')));

  // Schadenfall: Gepäck – Musterkarte Rot zahlt nachrangig, also zuletzt
  const plan = claimPlan({ kind: 'topic', topicId: 'gepaeck' }, cs, docsOf)!;
  assert.ok(plan.targets.length >= 3);
  assert.equal(plan.targets[plan.targets.length - 1].product?.id, 'muster-karte-rot');
  assert.equal(plan.targets[0].product?.id, 'muster-karte-blau');
  assert.match(plan.targets[1].note ?? '', /Einbruch/);
  assert.ok(plan.documents.some((d) => d.includes('PIR')));
  const hr = cs.find((c) => c.number === 'RP-03-0000002')!;
  const p2 = claimPlan({ kind: 'contract', contractId: hr.id }, cs, docsOf)!;
  assert.match(p2.targets[0].deadline, /Polizei/);
  const mail = claimMail(p2.targets[0], { date: '2026-12-01', place: 'Musterstadt', what: 'Fahrrad aus dem Keller gestohlen.', amount: '900 €' }, p2.documents);
  assert.equal(mail.to, 'schaden@example.org');
  assert.match(mail.subject, /RP-03-0000002.*01\.12\.2026/);
  assert.match(mail.body, /Max Mustermann/);
  assert.ok(mail.href.startsWith('mailto:schaden%40example.org?subject='));
  const uv = cs.find((c) => c.number === 'UV-1')!;
  assert.match(claimPlan({ kind: 'contract', contractId: uv.id }, cs, docsOf)!.targets[0].deadline, /15 Monaten/);

  // Kalender
  const ics = buildIcs([{ uid: 'a@b', date: '2027-02-23', title: 'Kündigungsfrist: Hausrat, mit Komma; und Semikolon', description: 'Zeile 1\nZeile 2 ' + 'x'.repeat(120), remindDays: [28, 7, 0] }], new Date('2026-12-13T10:00:00Z'));
  assert.match(ics, /DTSTART;VALUE=DATE:20270223\r\nDTEND;VALUE=DATE:20270224/);
  assert.match(ics, /TRIGGER:-P27DT15H/);
  assert.match(ics, /TRIGGER:-P6DT15H/);
  assert.match(ics, /TRIGGER:PT9H/);
  assert.ok(ics.replace(/\r\n /g, '').includes('SUMMARY:Kündigungsfrist: Hausrat\\, mit Komma\\; und Semikolon'));
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));

  // Lücken
  const gaps = findGaps(cs, docsOf, { animal: 'hund', working: true, home: 'miete', travel: true });
  const t = (re: RegExp) => gaps.find((g) => re.test(g.title));
  assert.equal(t(/Tierhalter/)?.level, 'wichtig');
  assert.equal(t(/Berufsunfähigkeit/)?.level, 'wichtig');
  assert.equal(t(/Glasversicherung nicht im Vertrag/)?.level, 'pruefen');
  assert.ok(t(/Unbenannte Gefahren nicht im Vertrag/));
  assert.equal(t(/Versicherungssumme 80\.000/)?.level, 'ok');
  assert.equal(t(/Deckungssumme 50\.000\.000/)?.level, 'ok');
  assert.ok(!t(/Keine Privathaftpflicht/));
  assert.ok(t(/30 Tage/));
  for (const g of gaps.filter((x) => /Stufe/.test(x.title))) assert.match(g.title, /^\S.*, Stufe „.+“: nicht versichert sind \S/);
  assert.ok(!gaps.some((g) => /In Ihrer Stufe/.test(g.title)));
  // Niedrigere Stufe: Hinweis nennt Sparte, Stufe und die fehlenden Leistungen
  const phv = cs.find((c) => c.line === 'haftpflicht');
  assert.ok(phv, 'Haftpflicht im Testbestand');
  {
    const low = findGaps(cs.map((c) => (c.id === phv.id ? { ...c, variant: 'basis' } : c)), docsOf, {}).find((g) => /Stufe/.test(g.title));
    assert.ok(low, 'Hinweis für Basis-Schutz');
    assert.match(low!.title, /^Privathaftpflicht, Stufe „Basis-Schutz“: nicht versichert sind \S/);
  }

  // Steuer
  const sums = taxSummary(cs, docsOf, 2027);
  const max = sums.find((s) => s.holder === 'Max Mustermann')!;
  assert.equal(max.rows.find((x) => x.contract.line === 'haftpflicht')!.vorsorge, 60);
  assert.equal(max.rows.find((x) => x.contract.line === 'unfall')!.werbungskosten, 60);
  const rs = sums.flatMap((s) => s.rows).find((x) => x.contract.line === 'rechtsschutz')!;
  assert.equal(rs.estimated, false);
  assert.equal(rs.paid, 178.5);
  assert.equal(rs.werbungskosten, 45.52);
  assert.equal(sums.flatMap((s) => s.rows).find((x) => x.contract.catalogId === 'muster-karte-rot')!.category, 'nein');
});

test('Austausch verschlüsselt und zusammenführen', async () => {
  const a = emptyData();
  a.contracts.push({ id: 'c1', updatedAt: 1, number: '1', line: 'rechtsschutz' });
  const text = await encryptExchange({ data: a, files: { d1: 'QUJD' } }, 'geheim-123', 100_000);
  assert.ok(!text.includes('rechtsschutz'));
  const back = await decryptExchange(text, 'geheim-123');
  assert.equal(back.files.d1, 'QUJD');
  await assert.rejects(decryptExchange(text, 'falsch'));
  const b = emptyData();
  b.contracts.push({ id: 'c1', updatedAt: 5, number: '1', line: 'rechtsschutz', variant: 'aktiv' });
  const { data, stats } = mergeData(a, b);
  assert.equal(data.contracts[0].variant, 'aktiv');
  assert.equal(stats.updated, 1);
});

let failed = 0;
test('Weitergabe an Notfallordner und Fristen-App', () => {
  const data = emptyData();
  const doc = (o: Record<string, unknown>) => ({ id: 'd' + Math.random(), updatedAt: 1, contractId: 'c1', kind: 'rechnung', positions: [], text: '', ...o }) as never;
  data.contracts.push({ id: 'c1', updatedAt: 1, number: 'HP 100', line: 'haftpflicht', catalogId: 'muster-haftpflicht', insurer: 'Muster Versicherung', holder: 'Erika Muster' });
  data.contracts.push({ id: 'c2', updatedAt: 1, number: 'ohne Nummer', line: 'karte', catalogId: 'muster-karte-rot' });
  data.contracts.push({ id: 'c3', updatedAt: 1, number: 'X1', line: 'hausrat', deleted: true });
  data.documents.push(doc({ periodFrom: '2026-10-01', periodTo: '2027-10-01', gross: 120, paymentsPerYear: 1 }));
  data.documents.push(doc({ date: '2026-12-01', increasePct: 15, periodFrom: '2027-01-01', periodTo: '2028-01-01', gross: 138, paymentsPerYear: 1 }));
  const nf = notfallSheets(data, '2026-12-10');
  assert.equal(readHandoff(nf as never), 'versicherungen');
  const rows = nf[1].rows;
  assert.equal(nf[1].name, 'Versicherungen');
  assert.equal(rows.length, 2, 'Karte und gelöschte Verträge werden nicht weitergegeben');
  assert.deepEqual(rows[1].slice(0, 4), ['c1', `Muster Versicherung – ${phv.name}`, 'Privathaftpflicht', 'HP 100']);
  assert.match(String(rows[1][4]), /Schaden-Hotline/);
  assert.match(String(rows[1][5]), /Versicherungsnehmer: Erika Muster/);
  const fr = fristenSheets(data, '2026-12-10');
  assert.equal(readHandoff(fr as never), 'versicherungen');
  const f = fr[1].rows;
  assert.equal(f[1][0], 'c1');
  assert.equal(f[1][3], 'Kündigung');
  assert.deepEqual(f[1][4], { date: '2027-01-01' });
  assert.equal(f[1][5], '3 Monate');
  assert.equal(f[2][0], 'c1-sonder');
  assert.equal(f[2][3], 'Termin');
  // Nach Ablauf der Sonderkündigung nur noch die ordentliche Kündigung
  assert.equal(fristenSheets(data, '2027-02-01')[1].rows.length, 2);
});

test('Übersicht zum Drucken: sortiert, gekürzt, Summen', () => {
  const d = emptyData();
  for (let i = 1; i <= 15; i++) {
    d.contracts.push({ id: 'c' + i, updatedAt: 1, number: `N-${i}`, line: 'haftpflicht', product: `Vertrag ${i}`, insurer: 'Muster AG' });
    d.documents.push({ id: 'd' + i, updatedAt: 1, contractId: 'c' + i, kind: 'rechnung', positions: [], text: '', gross: i * 10, paymentsPerYear: 1, periodFrom: '2026-06-01', periodTo: '2027-06-01' } as never);
  }
  d.contracts.push({ id: 'k1', updatedAt: 1, number: 'ohne Nummer', line: 'karte', catalogId: 'muster-karte-rot', fee: 600 });
  d.contracts.push({ id: 'x', updatedAt: 1, number: 'X', line: 'hausrat', deleted: true });
  const s = printSummary(d, '2026-12-18');
  assert.equal(s.count, 16);
  assert.equal(s.total, 10 * (15 * 16) / 2 + 600);
  assert.equal(s.contracts.length, MAX.contracts - 1);
  assert.equal(s.moreContracts, 15 - (MAX.contracts - 1));
  assert.deepEqual(s.contracts.slice(0, 2).map((c) => c.premium), [150, 140], 'teuerste zuerst');
  assert.equal(s.contracts[0].cancelBy, '2027-02-28', 'wie die Frist: 3 Monate vor Ablauf');
  assert.equal(s.cards[0].fee, 600);
  assert.match(s.cards[0].condition, /mit der Karte bezahlt/);
  assert.ok(s.hotlines.length <= MAX.hotlines && s.hotlines.every((h) => !/ombudsmann/i.test(h.label)));
  assert.ok(s.dates.length <= MAX.dates && s.dates.every((x, i, a) => i === 0 || a[i - 1].date <= x.date));
});

test('Gerät und Entsperrung: Bezeichnungen und Hilfe bei Fehlern', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  assert.equal(deviceKind(iphone, 5), 'iphone');
  assert.equal(deviceKind(mac, 0), 'mac');
  assert.equal(deviceKind(mac, 5), 'ipad', 'iPads melden sich als Mac');
  assert.equal(deviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0), 'other');
  const m = deviceText('mac'), i = deviceText('iphone');
  assert.deepEqual([m.bio, m.diesem, i.bio, i.diesem], ['Touch ID', 'diesem Mac', 'Face ID', 'diesem iPhone']);
  assert.match(setupProblem(new VaultError('cancelled'), false, m)!, /zugeklappt.*Schlüsselbund.*Passwort festlegen/);
  assert.match(setupProblem(new VaultError('cancelled'), false, i)!, /^Face ID wurde abgebrochen.*Passwort festlegen/);
  assert.match(setupProblem(new VaultError('confirm'), false, m)!, /„Mit Touch ID schützen“/);
  assert.match(setupProblem(new VaultError('confirm'), true, m)!, /„Touch ID einrichten“ tippen\.$/);
  assert.match(setupProblem(new VaultError('prf-unsupported'), false, i)!, /ab iOS 18/);
  assert.equal(setupProblem(new DOMException('voll', 'QuotaExceededError'), false, m), null, 'Speicherfehler ist kein Touch-ID-Problem');
  assert.equal(setupProblem(new Error('x'), false, m), null);
  assert.equal(unlockProblem(new VaultError('wrong-password'), true, m), 'Falsches Passwort.');
  assert.match(unlockProblem(new VaultError('cancelled'), true, m), /^Touch ID wurde abgebrochen.*Passwort eingeben/);
  assert.doesNotMatch(unlockProblem(new VaultError('cancelled'), false, i), /Passwort/);
});

test('Private Bedingungsdatei: lesen, prüfen, anwenden', () => {
  assert.deepEqual(decodeTerms(encodeTerms(PACK)), PACK);
  const bad = (change: (x: any) => void) => { const x = JSON.parse(encodeTerms(PACK)); change(x); return () => decodeTerms(JSON.stringify(x)); };
  assert.throws(() => decodeTerms('kein JSON'), /keine Bedingungsdatei/);
  assert.throws(bad((x) => { x.format = 'versicherungen-austausch'; }), /keine Bedingungsdatei/);
  assert.throws(bad((x) => { x.version = 2; }), /neuere Version/);
  assert.throws(bad((x) => { x.products[0].contacts[0].href = 'javascript:alert(1)'; }), /Link nicht erlaubt/);
  assert.throws(bad((x) => { x.products[0].sources[0].url = 'http://example.org'; }), /Link nicht erlaubt/);
  assert.throws(bad((x) => { x.products[0].line = 'gibtsnicht'; }), /unbekannter Wert/);
  assert.throws(bad((x) => { delete x.products[0].benefits; }), /benefits: fehlt/);
  assert.throws(bad((x) => { x.products[0].match[0].re = '('; }), /fehlerhaft/);
  assert.throws(bad((x) => { x.products.push(x.products[0]); }), /doppelt/);

  // Ohne Bedingungsdatei: nichts hinterlegt, Dokumente werden trotzdem gelesen; nach dem Laden wird der Vertrag zugeordnet
  const data = emptyData();
  try {
    setPrivateTerms(null);
    assert.equal(products().length, 0);
    const r = ingest(data, parseDocument(PHV_RECHNUNG, TODAY), PHV_RECHNUNG, { hasFile: false });
    data.contracts.push(r.contract); data.documents.push(r.document);
    assert.equal(r.contract.catalogId, undefined);
    assert.equal(r.contract.line, 'haftpflicht');
    assert.doesNotMatch(topicById('gepaeck')!.advice, /Erfunden/);
    const t = tripCheck(data.contracts, () => data.documents, { region: 'welt', flight: true, cruise: false, ownCar: false, rentalCar: false, paidWith: 'andere', rentalPaidWith: 'andere' });
    assert.ok(t.topics.every((x) => x.status === 'luecke'));
    assert.equal(claimPlan({ kind: 'contract', contractId: r.contract.id }, data.contracts, () => data.documents)!.targets[0].deadline, 'unverzüglich melden');
  } finally { setPrivateTerms(PACK); }
  assert.equal(relinkCatalog(data, TODAY), 1);
  assert.equal(data.contracts[0].catalogId, phv.id);
  assert.equal(data.contracts[0].variant, 'komfort');
  assert.equal(topicById('gepaeck')!.advice, 'Erfundener Rat zum Gepäck.');
  // Reiseregeln: Platzhalter werden gefüllt; Tarifnamen aus der Bedingungsdatei werden im Text erkannt
  const cards = [{ id: 'b', updatedAt: 1, number: 'ohne Nummer', line: 'karte' as const, catalogId: blau.id }];
  const long = tripCheck(cards, () => [], { region: 'welt', from: '2027-03-01', to: '2027-04-04', flight: true, cruise: false, ownCar: false, rentalCar: false, paidWith: 'andere', rentalPaidWith: 'andere' });
  assert.equal(long.topics.find((x) => x.topic.id === 'gepaeck')!.entries[0].why, 'nur die ersten 30 Tage – danach (5 Tage) kein Schutz');
  assert.equal(parseDocument(RECHNUNG + '\nTarif Aktiv Plus', TODAY).variant, 'Aktiv Plus');
});

test('Eigene Bedingungs-PDFs durchsuchen', () => {
  const pages = [
    'Inhalt\nReisegepäck .................. 2\nFahrrad .................. 3',
    '§ 1 Reisegepäck\nErsetzt wird Gepäck bei Dieb-\nstahl und Verlust bis 500 €.\n§ 2 Gradmesser\nOhne Bezug.',
    '§ 3 Räder\nFahrra\u0308der sind nur versichert, wenn sie abgeschlossen waren.',
  ];
  const r = searchPages(pages, 'Koffer gestohlen');
  assert.equal(r.passages[0].page, 2);
  assert.equal(r.passages[0].found, 2);
  assert.ok(r.passages.every((p) => p.page !== 1), 'Inhaltsverzeichnis ist keine Fundstelle');
  // Originaltext bleibt unverändert, auch über die Silbentrennung hinweg
  assert.ok(pages[1].includes(r.passages[0].parts.map((p) => p.text).join('')));
  assert.ok(r.passages[0].parts.some((p) => p.hit && p.text === 'Dieb-\nstahl'));
  assert.equal(searchPages(pages, 'Fahrräder').passages[0].page, 3);
  assert.equal(searchPages(pages, 'Rad').total, 0);
  assert.equal(searchPages(pages, 'ist das versichert').total, 0);
  assert.equal(searchPages(pages, '').total, 0);
});

test('Ältere Datenstände ohne eigene Bedingungen', async () => {
  const old = { format: 'versicherungen', version: 1, contracts: [{ id: 'c', updatedAt: 1, number: '1', line: 'hausrat' }], documents: [] } as any;
  const file = await encryptExchange({ data: old, files: {} }, 'geheim123', 100_000);
  const got = await decryptExchange(file, 'geheim123');
  assert.ok(isInsuranceData(got.data));
  const local = emptyData();
  local.terms.push({ id: 't', updatedAt: 1, contractId: 'c', name: 'b.pdf', pages: 3, added: TODAY });
  const { data } = mergeData(local, got.data);
  assert.equal(data.contracts.length, 1);
  assert.equal(data.terms.length, 1);
});

for (const [name, fn] of tests) {
  try { await fn(); console.log('✓', name); } catch (e) { failed++; console.error('✗', name, '\n ', e instanceof Error ? e.message : e); }
}
if (failed) { console.error(`${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log(`Alle ${tests.length} Tests bestanden.`);
