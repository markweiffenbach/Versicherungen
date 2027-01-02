// Bedingungen: private Bedingungsdatei laden sowie eigene Bedingungs-PDFs je Vertrag laden, durchsuchen und ansehen.
import { products } from '../../core/catalog';
import { formatDE } from '../../core/dates';
import type { Contract, TermsDoc } from '../../core/model';
import { decodeTerms } from '../../core/termspack';
import { searchPages } from '../../core/termsearch';
import { h, icon } from '../dom';
import { readPdf, renderPdf } from '../pdf';
import { message, store } from '../store';
import { Page, back, banner, card, confirmDelete, empty, externalLink, flash, navRow, navigate, pickFiles, refresh, section, toolButton, twoLine } from '../ui';
import { contractTitle } from './common';
import { device } from '../../shared/device';

/** Auch lange Bedingungswerke ganz lesen; darüber hinaus wird gewarnt. */
const MAX_PAGES = 400;

// ---------- Private Bedingungsdatei ----------

async function loadTermsFile() {
  // Ohne Typ-Filter: iOS graut .json-Dateien aus „Dateien“ sonst je nach Herkunft aus
  const [file] = await pickFiles('');
  if (!file) return;
  try {
    const pack = decodeTerms(await file.text());
    const have = store.termsPack;
    if (have && pack.created < have.created
      && !confirm(`Diese Datei ist älter (${stand(pack.created)}) als die gespeicherte (${stand(have.created)}). Trotzdem ersetzen?`)) return;
    await store.saveTermsPack(pack);
    flash(`${pack.products.length} ${pack.products.length === 1 ? 'Produkt' : 'Produkte'} gespeichert`);
  } catch (e) { alert(message(e)); }
}

async function removeTermsFile() {
  if (!confirm(`Private Bedingungen von ${device.diesem} entfernen?\n\nIhre Verträge bleiben erhalten. Die Erklärungen zu diesen Produkten fehlen dann, bis die Datei wieder geladen oder per Austausch übernommen wird.`)) return;
  try { await store.removeTermsPack(); } catch (e) { alert(message(e)); }
}

const stand = (iso: string) => formatDE(iso.slice(0, 10));

/** Abschnitt im Reiter „Daten“: Was ist woher hinterlegt? */
export function termsDataSections(): HTMLElement[] {
  const pack = store.termsPack;
  const rows = products().map((p) => h('div', { class: 'row column' }, h('span', { class: 'row-title' }, p.name),
    ...p.sources.map((s) => h('div', { class: 'caption' }, externalLink(s.url, s.title), s.code ? ` (${s.code})` : ''))));
  return [
    section('Private Bedingungen',
      pack ? h('div', { class: 'row' }, icon('checkCircle', 'icon green'), twoLine(`${pack.products.length} ${pack.products.length === 1 ? 'Produkt' : 'Produkte'} verschlüsselt auf ${device.diesem}`, `Stand der Datei: ${stand(pack.created)}`)) : null,
      ...rows,
      h('button', { class: 'row link', onclick: loadTermsFile }, icon('download', 'icon accent'), pack ? ' Neuere Bedingungsdatei laden' : ' Bedingungsdatei laden'),
      pack ? h('button', { class: 'row link red', onclick: removeTermsFile }, icon('trash', 'icon red'), ' Private Bedingungen entfernen') : null,
      h('div', { class: 'row caption' }, 'Die Datei wird geprüft, verschlüsselt gespeichert und beim Austausch per AirDrop mitgegeben. Nach dem Laden kann sie aus der Dateien-App gelöscht werden.')),
  ];
}

// ---------- Eigene Bedingungs-PDFs ----------

async function addTermsPdf(contractId: string) {
  const [file] = await pickFiles('application/pdf,.pdf');
  if (file) navigate(importPage(contractId, file));
}

function importPage(contractId: string, file: File): Page {
  let started = false;
  let error = '';
  const run = async () => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await readPdf(bytes, MAX_PAGES);
      if (pdf.pages.join('').replace(/\s/g, '').length < 200) throw new Error('In diesem PDF steht kein lesbarer Text (eingescannt?). Bitte das Original-PDF des Versicherers verwenden.');
      await store.addTermsDoc(contractId, file.name, pdf.pages, bytes);
      back();
      if (pdf.pageCount > MAX_PAGES) alert(`Das PDF hat ${pdf.pageCount} Seiten. Durchsucht werden die ersten ${MAX_PAGES}.`);
      else flash(`${pdf.pageCount} ${pdf.pageCount === 1 ? 'Seite' : 'Seiten'} gespeichert`);
    } catch (e) { error = message(e); refresh(); }
  };
  return {
    id: 'terms-import', title: 'Bedingungen lesen',
    render() {
      if (!started) { started = true; setTimeout(run, 50); }
      return h('div', { class: 'page stack' },
        error ? banner('warn', 'alert', h('div', { class: 'headline small' }, 'Nicht übernommen'), h('p', { class: 'sub' }, error))
          : card(h('div', { class: 'progress center' }, h('span', { class: 'spinner' }), `„${file.name}“ wird gelesen …`)),
        error ? h('button', { class: 'primary', onclick: back }, 'Zurück') : null,
        h('p', { class: 'caption pad' }, `Das PDF wird nur auf ${device.diesem} gelesen und verschlüsselt gespeichert.`));
    },
  };
}

/** Abschnitt auf der Vertragsseite. */
export function termsSection(c: Contract): HTMLElement {
  const docs = store.termsOf(c.id);
  return section('Eigene Bedingungen (PDF)',
    docs.length ? navRow([icon('search', 'icon accent'), twoLine('In den Bedingungen suchen', 'zeigt die Originalstelle mit Seitenzahl')], () => navigate(termsSearchPage(c.id))) : null,
    ...docs.map((t) => navRow([icon('doc', 'icon accent'), twoLine(t.name, `${t.pages} ${t.pages === 1 ? 'Seite' : 'Seiten'} · geladen am ${formatDE(t.added)}`)], () => navigate(termsViewerPage(t.id, 1)))),
    h('button', { class: 'row link', onclick: () => addTermsPdf(c.id) }, icon('plus', 'icon accent'), docs.length ? ' Weiteres Bedingungs-PDF laden' : ' Bedingungs-PDF laden'),
    docs.length ? null : h('div', { class: 'row caption' }, `Laden Sie die Bedingungen, die zu Ihrem Vertrag gehören. Sie bleiben verschlüsselt auf ${device.diesem} und lassen sich nach Stichworten durchsuchen.`));
}

export function termsSearchPage(contractId: string, start = ''): Page {
  let query = start;
  let texts: { doc: TermsDoc; pages: string[] }[] | undefined;
  let error = '';
  return {
    id: 'terms-search-' + contractId, title: 'Suchen',
    render() {
      const c = store.contract(contractId);
      const docs = store.termsOf(contractId);
      if (!c || !docs.length) return h('div', { class: 'page' }, empty('Zu diesem Vertrag ist kein Bedingungs-PDF gespeichert.'));
      const out = h('div', { class: 'stack' });
      const draw = () => {
        if (error) { out.replaceChildren(h('p', { class: 'error' }, error)); return; }
        if (!texts) { out.replaceChildren(h('div', { class: 'progress center' }, h('span', { class: 'spinner' }), 'Wird geladen …')); return; }
        if (!query.trim()) { out.replaceChildren(h('p', { class: 'caption pad' }, 'Ein oder mehrere Stichworte eingeben. Oben stehen die Stellen, an denen die meisten Wörter zusammen vorkommen.')); return; }
        const results = texts.map(({ doc, pages }) => ({ doc, r: searchPages(pages, query) }));
        const hits = results.filter((x) => x.r.passages.length);
        out.replaceChildren(...(hits.length ? hits.map(({ doc, r }) => section(docs.length > 1 ? doc.name : `${r.total} ${r.total === 1 ? 'Fundstelle' : 'Fundstellen'}`,
          ...r.passages.map((p) => navRow([h('div', { class: 'grow' },
            h('div', { class: 'row-title' }, `Seite ${p.page} im PDF`),
            h('div', { class: 'small pre' }, ...p.parts.map((x) => (x.hit ? h('mark', null, x.text) : x.text))))],
          () => navigate(termsViewerPage(doc.id, p.page)), 'top')),
          r.total > r.passages.length ? h('div', { class: 'row caption' }, `Die ${r.passages.length} passendsten von ${r.total} Stellen. Mehr Stichworte grenzen die Suche ein.`) : null))
          : [empty('Keine Stelle gefunden. Bedingungen verwenden oft andere Wörter – zum Beispiel „Entwendung“ statt „Diebstahl“.')]));
      };
      draw();
      if (!texts && !error) void Promise.all(docs.map(async (doc) => ({ doc, pages: await store.termsPages(doc.id) })))
        .then((t) => { texts = t; }, (e) => { error = message(e); }).then(draw);
      const input = h('input', { type: 'search', class: 'search', placeholder: 'Stichwort, z. B. Selbstbeteiligung Diebstahl', value: query, 'aria-label': 'In den Bedingungen suchen',
        oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; draw(); } });
      return h('div', { class: 'page stack' }, h('p', { class: 'caption pad' }, contractTitle(c)), input, out,
        h('p', { class: 'caption pad' }, 'Die App zeigt den Originaltext und bewertet ihn nicht. Ausschlüsse und Grenzen können an anderer Stelle stehen. Im Zweifel vorher beim Versicherer nachfragen.'));
    },
  };
}

function termsViewerPage(id: string, start: number): Page {
  let page = start;
  return {
    id: 'terms-view-' + id, title: 'Bedingungen',
    toolbar: () => [toolButton('trash', 'PDF löschen', async () => {
      if (!confirmDelete('Dieses Bedingungs-PDF')) return;
      await store.removeTermsDoc(id);
      back();
    })],
    render() {
      const t = store.termsDocs.find((x) => x.id === id);
      if (!t) return h('div', { class: 'page' }, empty('Dieses PDF wurde gelöscht.'));
      const box = h('div', { class: 'pdf-pages' }, h('div', { class: 'progress center' }, h('span', { class: 'spinner' }), 'Wird geladen …'));
      void (async () => {
        try {
          const bytes = await store.file(id);
          if (!bytes) { box.replaceChildren(empty(`Das Original ist auf ${device.diesem} nicht gespeichert.`)); return; }
          const holder = h('div');
          await renderPdf(bytes, holder, Math.min(box.clientWidth || window.innerWidth - 32, 760), page);
          box.replaceChildren(holder);
        } catch (e) { box.replaceChildren(h('p', { class: 'error' }, message(e))); }
      })();
      const go = (n: number) => { page = n; refresh(); };
      return h('div', { class: 'page stack' },
        h('div', { class: 'pager' },
          h('button', { class: 'secondary', disabled: page <= 1, onclick: () => go(page - 1) }, 'Zurück'),
          h('span', { class: 'caption center' }, `Seite ${page} von ${t.pages}`),
          h('button', { class: 'secondary', disabled: page >= t.pages, onclick: () => go(page + 1) }, 'Weiter')),
        box, h('p', { class: 'caption pad' }, t.name));
    },
  };
}
