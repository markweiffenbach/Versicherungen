// Reiter „Dokumente“: hochgeladene Schreiben, erkannte Angaben, Original ansehen.
import { formatDE } from '../../core/dates';
import { fmtPct, money } from '../../core/deadlines';
import { KIND_LABEL } from '../../core/model';
import { parseDocument } from '../../core/parse';
import { h, icon } from '../dom';
import { renderPdf } from '../pdf';
import { message, store } from '../store';
import { Page, actionSheet, back, card, confirmDelete, empty, flash, navRow, navigate, section, toolButton, today, twoLine } from '../ui';
import { contractTitle, exportTable, pastePage, uploadDocuments, uploadTable } from './common';
import { contractPage } from './contracts';
import { hasCards, manualPage } from './manual';
import { device } from '../../shared/device';

const addMenu = () => actionSheet('Hinzufügen', [
  { label: 'PDF auswählen (Dateien, Mail-Anhang)', icon: 'upload', run: uploadDocuments },
  { label: 'Text einfügen (Foto/Papierbrief)', icon: 'text', run: () => navigate(pastePage()) },
  ...(hasCards() ? [{ label: 'Kreditkarte ohne Dokument', icon: 'bank', run: () => navigate(manualPage()) }] : []),
  { label: 'Tabelle übernehmen (Excel/CSV)', icon: 'doc', run: uploadTable },
  { label: 'Als Excel-Datei sichern', icon: 'archive', run: exportTable },
]);
export { addMenu };

export const documentsPage = (): Page => ({
  id: 'documents', title: 'Dokumente', large: true,
  toolbar: () => [toolButton('plus', 'Dokument hinzufügen', addMenu)],
  render() {
    const docs = [...store.documents].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.updatedAt - a.updatedAt);
    return h('div', { class: 'page stack' },
      h('button', { class: 'primary', onclick: uploadDocuments }, icon('upload'), ' PDF hinzufügen'),
      h('button', { class: 'secondary', onclick: () => navigate(pastePage()) }, icon('text'), ' Text einfügen'),
      hasCards() ? h('button', { class: 'secondary', onclick: () => navigate(manualPage()) }, icon('bank'), ' Kreditkarte ohne Dokument') : null,
      h('button', { class: 'secondary', onclick: uploadTable }, icon('doc'), ' Tabelle übernehmen (Excel/CSV)'),
      store.contracts.length ? h('button', { class: 'secondary', onclick: exportTable }, icon('archive'), ' Als Excel-Datei sichern') : null,
      docs.length ? section('Alle Dokumente', ...docs.map((d) => {
        const c = store.contract(d.contractId);
        return navRow([icon('doc', 'icon accent'), twoLine(`${KIND_LABEL[d.kind]}${d.date ? ' vom ' + formatDE(d.date) : ''}`, [c ? contractTitle(c) : '', d.gross !== undefined ? money(d.gross) : ''].filter(Boolean).join(' · '))],
          () => navigate(documentPage(d.id)));
      })) : empty('Noch keine Dokumente. Schicken Sie sich Beitragsrechnungen und Versicherungsscheine als PDF (z. B. aus Mail oder Dateien) und laden Sie sie hier hoch.'),
      h('p', { class: 'caption pad' }, `Die App liest die PDFs nur auf ${device.diesem}. Originale und erkannte Angaben werden verschlüsselt gespeichert.`));
  },
});

export function documentPage(id: string): Page {
  return {
    id: 'doc-' + id, title: 'Dokument',
    render() {
      const d = store.document(id);
      if (!d) return h('div', { class: 'page' }, empty('Dieses Dokument wurde gelöscht.'));
      const c = store.contract(d.contractId);
      const rows: [string, string | undefined][] = [
        ['Art', KIND_LABEL[d.kind] + (d.reason ? ` (${d.reason})` : '')],
        ['Datum', d.date && formatDE(d.date)],
        ['Rechnungsnummer', d.reference],
        ['Zeitraum', d.periodFrom && d.periodTo ? `${formatDE(d.periodFrom)} – ${formatDE(d.periodTo)}` : undefined],
        ['Netto', d.net !== undefined ? money(d.net) : undefined],
        ['Versicherungsteuer', d.tax !== undefined ? money(d.tax) : undefined],
        ['Brutto', d.gross !== undefined ? money(d.gross) : undefined],
        ['Abbuchung', d.dueDate && formatDE(d.dueDate)],
        ['Beitragsanpassung', d.increasePct ? '+' + fmtPct(d.increasePct) : undefined],
        ['Beruflicher Anteil', d.workShareAmount ? `${money(d.workShareAmount)} (${fmtPct(d.workSharePct ?? 0)})` : undefined],
        ['Datei', d.fileName ? `${d.fileName}${d.pages ? ` · ${d.pages} Seite${d.pages > 1 ? 'n' : ''}` : ''}` : undefined],
      ];
      return h('div', { class: 'page stack' },
        c ? navRow([icon('shield', 'icon accent'), twoLine(contractTitle(c), `Nr. ${c.number}`)], () => navigate(contractPage(c.id)), 'card-row') : null,
        section('Erkannte Angaben', ...rows.filter((r) => r[1]).map(([k, v]) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, k), h('span', { class: 'row-value' }, v!)))),
        d.positions.length ? section('Positionen', ...d.positions.map((p) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, p.name), h('span', { class: 'row-value' }, money(p.gross))))) : null,
        d.hasFile ? h('button', { class: 'secondary', onclick: () => navigate(viewerPage(d.id)) }, icon('doc'), ' Original ansehen') : null,
        h('details', { class: 'disclosure-group' }, h('summary', null, icon('text', 'icon accent'), h('span', { class: 'grow' }, 'Erkannter Text')),
          h('div', { class: 'group-body' }, h('pre', { class: 'doc-text' }, d.text))),
        d.kind === 'tabelle' ? null : h('button', { class: 'secondary', onclick: async () => {
          const p = parseDocument(d.text, today());
          await store.updateDocument(d.id, { kind: p.kind, date: p.date, periodFrom: p.periodFrom, periodTo: p.periodTo, reason: p.reason, reference: p.reference, positions: p.positions,
            net: p.net, tax: p.tax, gross: p.gross, paymentsPerYear: p.paymentsPerYear, dueDate: p.dueDate, increasePct: p.increasePct, workSharePct: p.workSharePct, workShareAmount: p.workShareAmount });
          flash('Neu ausgewertet');
        } }, icon('sync'), ' Neu auswerten'),
        h('button', { class: 'secondary danger', onclick: async () => {
          if (!confirmDelete('Dieses Dokument')) return;
          await store.removeDocument(d.id);
          back();
        } }, icon('trash'), ' Dokument löschen'));
    },
  };
}

function viewerPage(id: string): Page {
  return {
    id: 'viewer-' + id, title: 'Original',
    render() {
      const box = h('div', { class: 'pdf-pages' }, h('div', { class: 'progress center' }, h('span', { class: 'spinner' }), 'Wird geladen …'));
      void (async () => {
        try {
          const bytes = await store.file(id);
          if (!bytes) { box.replaceChildren(empty(`Das Original ist auf ${device.diesem} nicht gespeichert.`)); return; }
          const holder = h('div', { class: 'stack' });
          await renderPdf(bytes, holder, Math.min(box.clientWidth || window.innerWidth - 32, 760));
          box.replaceChildren(holder);
        } catch (e) { box.replaceChildren(h('p', { class: 'error' }, message(e))); }
      })();
      return h('div', { class: 'page' }, box);
    },
  };
}
