// Ordnet ein ausgewertetes Dokument einem Vertrag zu (über die Versicherungsnummer) bzw. legt einen neuen Vertrag an.
import { matchProduct } from './catalog';
import { Contract, InsDocument, InsuranceData, alive, uid } from './model';
import { ParsedDocument, detectLine, normalizeNumber, parseDocument } from './parse';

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
  // Die Sparte im Produktnamen hat Vorrang vor Stichworten irgendwo im Text
  const byName = detectLine(p.product);
  const product = matchProduct({ product: p.product, insurer: p.insurer, agency: p.agency, text, line: byName !== 'sonstige' ? byName : p.line });
  if (!contract) {
    contract = {
      id: uid(), updatedAt: now, number: p.number ?? 'ohne Nummer', line: product?.line ?? p.line,
      product: p.product, insurer: p.insurer, agency: p.agency, advisor: p.advisor, holder: p.holder,
      catalogId: product?.id, variant: p.variant ? variantId(product?.variants ?? [], p.variant) : undefined, deductible: p.deductible,
      startDate: p.startDate, facts: p.facts?.length ? p.facts : undefined, factsFrom: p.facts?.length ? p.date : undefined,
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
      startDate: contract.startDate ?? p.startDate,
      ...mergeFacts(contract, p),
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

/** Vertragsangaben zusammenführen: je Angabe gilt das neuere Dokument. */
function mergeFacts(c: Contract, p: ParsedDocument): Pick<Contract, 'facts' | 'factsFrom'> {
  if (!p.facts?.length) return { facts: c.facts, factsFrom: c.factsFrom };
  const newer = !c.factsFrom || (p.date ?? '') >= c.factsFrom;
  const map = new Map<string, string>();
  for (const f of newer ? [...(c.facts ?? []), ...p.facts] : [...p.facts, ...(c.facts ?? [])]) map.set(f.label, f.value);
  return { facts: [...map].map(([label, value]) => ({ label, value })), factsFrom: newer ? p.date ?? c.factsFrom : c.factsFrom };
}

export function variantId(variants: { id: string; name: string }[], found: string): string | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const f = norm(found);
  // „Komfort“ passt zu „Komfort-Schutz“, „Aktiv Plus“ zu „AktivPlus“
  return (variants.find((v) => norm(v.name) === f || v.id === f) ?? variants.find((v) => norm(v.name) === f + 'schutz'))?.id;
}

/**
 * Verträge ohne hinterlegte Bedingungen nachträglich zuordnen – z. B. nachdem eine
 * Bedingungsdatei geladen wurde. Nutzt den gespeicherten Text der Dokumente; eigene Einstellungen (Tarif, Name) bleiben.
 * Die Änderungszeit bleibt stehen, damit beim Austausch weiter gewinnt, was zuletzt bearbeitet wurde.
 * Gibt die Zahl der neu zugeordneten Verträge zurück.
 */
export function relinkCatalog(data: InsuranceData, today: string): number {
  let changed = 0;
  data.contracts = data.contracts.map((c) => {
    if (c.deleted || c.catalogId) return c;
    const docs = alive(data.documents).filter((d) => d.contractId === c.id && d.text).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    for (const d of docs) {
      const p = parseDocument(d.text, today);
      const byName = detectLine(c.product ?? p.product);
      const line = byName !== 'sonstige' ? byName : c.line !== 'sonstige' ? c.line : undefined;
      const product = matchProduct({ product: c.product ?? p.product, insurer: c.insurer ?? p.insurer, agency: c.agency ?? p.agency, text: d.text, line });
      if (!product) continue;
      changed++;
      return { ...c, catalogId: product.id, line: product.line,
        variant: c.variant ?? (p.variant ? variantId(product.variants, p.variant) : undefined) };
    }
    return c;
  });
  return changed;
}
