// Tests des Rechenkerns – ausschließlich mit erfundenen Daten (Max Mustermann, ausgedachte Nummern).
import assert from 'node:assert/strict';
import { activeModules, benefitCovered, matchProduct, resolve, searchSituations, situationVerdict } from '../src/core/catalog';
import { domcuraKsRechtsschutz as ks } from '../src/core/catalog/domcura-ks-rechtsschutz';
import { contractDeadlines } from '../src/core/deadlines';
import { decryptExchange, encryptExchange } from '../src/core/exchange';
import { ingest } from '../src/core/ingest';
import { mergeData } from '../src/core/merge';
import { emptyData } from '../src/core/model';
import { annualGross, detectLine, parseDocument, parseMoney } from '../src/core/parse';
import { layoutLines } from '../src/core/pdftext';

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
Versicherungsschutz   DOMCURA KomplettSchutz Rechtsschutz
Versicherer (VersStNr.)   Concordia Versicherungs-Gesellschaft a.G.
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
  assert.equal(p.product, 'DOMCURA KomplettSchutz Rechtsschutz');
  assert.equal(p.insurer, 'Concordia Versicherungs-Gesellschaft a.G.');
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
  assert.equal(prod?.id, 'domcura-ks-rechtsschutz');
  assert.equal(matchProduct({ product: 'Privathaftpflicht Komfort', insurer: 'Muster AG', text: 'Haftpflicht', line: 'haftpflicht' }), undefined);
  const doc = { positions: p.positions } as never;
  assert.deepEqual(activeModules(ks, [doc]), ['fv', 'wg']);
  const onlyFv = { positions: [{ name: 'Familien- und Verkehrs-RS' }] } as never;
  assert.deepEqual(activeModules(ks, [onlyFv]), ['fv']);
});

test('Leistungen je Tarif', () => {
  const ehe = ks.benefits.find((b) => b.id === 'ehe')!;
  assert.equal(benefitCovered(ks, ehe, 'sorglos', ['fv', 'wg']), 'nein');
  assert.equal(benefitCovered(ks, ehe, 'sorglosplus', ['fv', 'wg']), 'ja');
  assert.equal(benefitCovered(ks, ehe, undefined, ['fv', 'wg']), 'teilweise');
  const wohnen = ks.benefits.find((b) => b.id === 'wohnen')!;
  assert.equal(benefitCovered(ks, wohnen, 'sorglos', ['fv']), 'nein');
  assert.equal(resolve(ks, ehe.limit, undefined)?.differs, true);
  assert.equal(resolve(ks, ehe.limit, 'sorglosplus')?.text, 'bis 10.000 €');
});

test('Bin ich versichert? – Suche und Antwort', () => {
  const hits = searchSituations(ks, 'Vermieter Nebenkosten');
  assert.equal(hits[0].id, 's-nebenkosten');
  assert.equal(situationVerdict(ks, hits[0], 'sorglos', ['fv', 'wg']), 'ja');
  assert.equal(situationVerdict(ks, hits[0], 'sorglos', ['fv']), 'nein');
  const scheidung = ks.situations.find((s) => s.id === 's-scheidung')!;
  assert.equal(situationVerdict(ks, scheidung, 'sorglos', ['fv']), 'teilweise');
  assert.equal(situationVerdict(ks, scheidung, 'sorglosplus', ['fv']), 'ja');
  assert.equal(searchSituations(ks, 'parken')[0].id, 's-parken');
  // Jede Situation verweist auf eine vorhandene Leistung
  for (const s of ks.situations) if (s.benefit) assert.ok(ks.benefits.some((b) => b.id === s.benefit), s.id);
});

test('Zuordnung zum Vertrag und Fristen', () => {
  const data = emptyData();
  const p = parseDocument(RECHNUNG, TODAY);
  const r = ingest(data, p, RECHNUNG, { hasFile: false }, 1);
  assert.equal(r.newContract, true);
  assert.equal(r.contract.catalogId, 'domcura-ks-rechtsschutz');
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

test('Austausch verschlüsselt und zusammenführen', async () => {
  const a = emptyData();
  a.contracts.push({ id: 'c1', updatedAt: 1, number: '1', line: 'rechtsschutz' });
  const text = await encryptExchange({ data: a, files: { d1: 'QUJD' } }, 'geheim-123', 100_000);
  assert.ok(!text.includes('rechtsschutz'));
  const back = await decryptExchange(text, 'geheim-123');
  assert.equal(back.files.d1, 'QUJD');
  await assert.rejects(decryptExchange(text, 'falsch'));
  const b = emptyData();
  b.contracts.push({ id: 'c1', updatedAt: 5, number: '1', line: 'rechtsschutz', variant: 'sorglos' });
  const { data, stats } = mergeData(a, b);
  assert.equal(data.contracts[0].variant, 'sorglos');
  assert.equal(stats.updated, 1);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log('✓', name); } catch (e) { failed++; console.error('✗', name, '\n ', e instanceof Error ? e.message : e); }
}
if (failed) { console.error(`${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log(`Alle ${tests.length} Tests bestanden.`);
