// Ordnet ein ausgewertetes Dokument einem Vertrag zu (über die Versicherungsnummer) bzw. legt einen neuen Vertrag an.
import { matchProduct } from './catalog';
import { Contract, InsDocument, InsuranceData, alive, uid } from './model';
import { ParsedDocument, normalizeNumber } from './parse';

export interface IngestResult {
  contract: Contract;
  document: InsDocument;
  newContract: boolean;
  /** Ein Dokument mit derselben Rechnungsnummer bzw. demselben Datum gab es schon – es wird ersetzt. */
  replaces?: string;
}

export function ingest(data: InsuranceData, p: ParsedDocument, text: string, file: { name?: string; pages?: number; hasFile: boolean }, now = Date.now()): IngestResult {
  const contracts = alive(data.contracts);
  const key = p.number ? normalizeNumber(p.number) : undefined;
  let contract = key ? contracts.find((c) => normalizeNumber(c.number) === key) : undefined;
  const newContract = !contract;
  const product = matchProduct({ product: p.product, insurer: p.insurer, agency: p.agency, text, line: p.line });
  if (!contract) {
    contract = {
      id: uid(), updatedAt: now, number: p.number ?? 'ohne Nummer', line: product?.line ?? p.line,
      product: p.product, insurer: p.insurer, agency: p.agency, advisor: p.advisor, holder: p.holder,
      catalogId: product?.id, variant: p.variant ? variantId(product?.variants ?? [], p.variant) : undefined, deductible: p.deductible,
    };
  } else {
    // Fehlende Angaben ergänzen, eigene Einstellungen (Tarif, Selbstbeteiligung, Name) bleiben
    contract = {
      ...contract, updatedAt: now,
      product: contract.product ?? p.product, insurer: contract.insurer ?? p.insurer, agency: contract.agency ?? p.agency,
      advisor: p.advisor ?? contract.advisor, holder: contract.holder ?? p.holder,
      catalogId: contract.catalogId ?? product?.id, line: contract.line === 'sonstige' ? (product?.line ?? p.line) : contract.line,
      variant: contract.variant ?? (p.variant ? variantId(product?.variants ?? [], p.variant) : undefined),
      deductible: contract.deductible ?? p.deductible,
    };
  }
  const existing = alive(data.documents).find((d) => d.contractId === contract!.id
    && ((p.reference && d.reference === p.reference) || (!p.reference && d.date === p.date && d.kind === p.kind && d.gross === p.gross)));
  const document: InsDocument = {
    id: existing?.id ?? uid(), updatedAt: now, contractId: contract.id, kind: p.kind, date: p.date,
    periodFrom: p.periodFrom, periodTo: p.periodTo, reason: p.reason, reference: p.reference, positions: p.positions,
    net: p.net, tax: p.tax, gross: p.gross, paymentsPerYear: p.paymentsPerYear, dueDate: p.dueDate, increasePct: p.increasePct,
    workSharePct: p.workSharePct, workShareAmount: p.workShareAmount, fileName: file.name, pages: file.pages, hasFile: file.hasFile, text,
  };
  return { contract, document, newContract, replaces: existing?.id };
}

function variantId(variants: { id: string; name: string }[], found: string): string | undefined {
  const f = found.toLowerCase().replace(/[^a-z]/g, '');
  return variants.find((v) => v.name.toLowerCase().replace(/[^a-z]/g, '') === f)?.id;
}
