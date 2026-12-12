// Reiter „Versichert?“: Alltagssituationen durchsuchen – mit klarer Antwort je Vertrag.
import { activeModules, contractProduct, searchSituations, situationVerdict } from '../../core/catalog';
import { forVariant } from '../../core/catalog/types';
import { sortDocs } from '../../core/deadlines';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, empty, navigate, verdictBadge } from '../ui';
import { contractTitle, uploadDocuments } from './common';
import { benefitPage } from './contracts';

let lastQuery = '';

export function checkPage(onlyContractId?: string): Page {
  return {
    id: 'check' + (onlyContractId ?? ''), title: onlyContractId ? 'Bin ich versichert?' : 'Versichert?', large: !onlyContractId,
    render() {
      const contracts = store.contracts.filter((c) => (!onlyContractId || c.id === onlyContractId) && contractProduct(c));
      if (!contracts.length) {
        return h('div', { class: 'page' }, empty(store.contracts.length
          ? 'Für Ihre Verträge sind noch keine Bedingungen hinterlegt. Die Vertragsseite zeigt, was in der Sparte üblicherweise versichert ist.'
          : 'Laden Sie zuerst ein Dokument hoch, z. B. eine Beitragsrechnung.', !store.contracts.length ? h('button', { class: 'primary', onclick: uploadDocuments }, icon('upload'), ' PDF hinzufügen') : null));
      }
      const results = h('div', { class: 'stack' });
      const draw = () => {
        results.replaceChildren(...contracts.map((c) => {
          const p = contractProduct(c)!;
          const modules = activeModules(p, sortDocs(store.docsOf(c.id)).slice(0, 1));
          const hits = searchSituations(p, lastQuery);
          return h('section', { class: 'group' }, contracts.length > 1 || !onlyContractId ? h('h3', { class: 'group-title' }, contractTitle(c)) : null,
            h('div', { class: 'group-body' }, ...(hits.length ? hits.map((s) => {
              const v = situationVerdict(p, s, c.variant, modules);
              const ans = typeof s.answer === 'string' ? s.answer : forVariant(s.answer, c.variant)
                ?? p.variants.filter((x) => (s.answer as Record<string, string>)[x.id]).map((x) => `${x.name}: ${(s.answer as Record<string, string>)[x.id]}`).join('\n\n');
              const notInContract = v === 'nein' && s.modules?.length && !s.modules.some((m) => modules.includes(m));
              return h('details', { class: 'situation' },
                h('summary', null, h('span', { class: 'grow' }, s.question), verdictBadge(v)),
                h('div', { class: 'situation-body' },
                  h('p', { class: 'small pre' }, notInContract ? 'Nein – der passende Baustein ist in Ihrem Vertrag nicht enthalten.' : ans),
                  s.benefit ? h('button', { class: 'link-button small', onclick: () => navigate(benefitPage(c.id, s.benefit!)) }, 'Details zur Leistung ›') : null));
            }) : [h('div', { class: 'row' }, h('span', { class: 'caption' }, 'Keine passende Situation gefunden. Tipp: andere Stichworte versuchen oder die kostenlose Telefonberatung nutzen.'))])));
        }));
      };
      draw();
      const search = h('input', { type: 'search', class: 'search', placeholder: 'Stichwort, z. B. Vermieter, Kündigung, Unfall', value: lastQuery,
        oninput: (e: Event) => { lastQuery = (e.target as HTMLInputElement).value; draw(); } });
      return h('div', { class: 'page stack' }, search, results,
        h('p', { class: 'caption pad' }, 'Vereinfachte Einschätzung nach den hinterlegten Bedingungen. Im Ernstfall vorher beim Versicherer melden und die Deckungszusage abwarten.'));
    },
  };
}
