// Reiter „Versichert?“: Alltagssituationen durchsuchen – mit klarer Antwort je Vertrag.
import { activeModules, contractProduct, rankSituations, situationVerdict } from '../../core/catalog';
import { forVariant } from '../../core/catalog/types';
import { sortDocs } from '../../core/deadlines';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, empty, navRow, navigate, section, twoLine, verdictBadge } from '../ui';
import { termsSearchPage } from './terms';
import { contractTitle, uploadDocuments } from './common';
import { benefitPage } from './contracts';

let lastQuery = '';

export function checkPage(onlyContractId?: string): Page {
  return {
    id: 'check' + (onlyContractId ?? ''), title: onlyContractId ? 'Bin ich versichert?' : 'Versichert?', large: !onlyContractId,
    render() {
      const contracts = store.contracts.filter((c) => (!onlyContractId || c.id === onlyContractId) && contractProduct(c));
      const own = store.contracts.filter((c) => (!onlyContractId || c.id === onlyContractId) && store.termsOf(c.id).length);
      const ownSection = own.length ? section('In den eigenen Bedingungen suchen', ...own.map((c) => navRow([icon('search', 'icon accent'),
        twoLine(contractTitle(c), 'Originalstelle mit Seitenzahl, ohne Bewertung')], () => navigate(termsSearchPage(c.id, lastQuery))))) : null;
      if (!contracts.length && ownSection) return h('div', { class: 'page stack' }, ownSection);
      if (!contracts.length) {
        return h('div', { class: 'page' }, empty(store.contracts.length
          ? 'Für Ihre Verträge sind noch keine Bedingungen hinterlegt. Die Vertragsseite zeigt, was in der Sparte üblicherweise versichert ist. Dort können Sie auch Ihr Bedingungs-PDF laden und durchsuchen.'
          : 'Laden Sie zuerst ein Dokument hoch, z. B. eine Beitragsrechnung.', !store.contracts.length ? h('button', { class: 'primary', onclick: uploadDocuments }, icon('upload'), ' PDF hinzufügen') : null));
      }
      const results = h('div', { class: 'stack' });
      const draw = () => {
        const all = contracts.map((c) => {
          const p = contractProduct(c)!;
          const ranked = rankSituations(p, lastQuery);
          return { c, p, modules: activeModules(p, store.docsOf(c.id)), ranked, hits: ranked.map((x) => x.s), best: ranked[0]?.score ?? 0 };
        });
        // Schwache Treffer (nur ein Teil der Stichworte passt) ausblenden, wenn es deutlich bessere gibt
        const top = Math.max(0, ...all.map((x) => x.best));
        if (top > 2) for (const x of all) x.hits = x.ranked.filter((r) => r.score * 2 > top).map((r) => r.s);
        // Der Vertrag mit der besten Antwort zuerst
        if (lastQuery.trim()) all.sort((a, b) => b.best - a.best);
        // Bei einer Suche nur die Verträge zeigen, die etwas dazu sagen
        const shown = lastQuery.trim() && all.some((x) => x.hits.length) ? all.filter((x) => x.hits.length) : all;
        results.replaceChildren(...shown.map(({ c, p, modules, hits }) => {
          return h('section', { class: 'group' }, contracts.length > 1 || !onlyContractId ? h('h2', { class: 'group-title' }, contractTitle(c)) : null,
            h('div', { class: 'group-body' }, ...(hits.length ? hits.map((s) => {
              const v = situationVerdict(p, s, c.variant, modules);
              const ans = typeof s.answer === 'string' ? s.answer : forVariant(s.answer, c.variant)
                ?? p.variants.filter((x) => (s.answer as Record<string, string>)[x.id]).map((x) => `${x.name}: ${(s.answer as Record<string, string>)[x.id]}`).join('\n\n');
              const notInContract = v === 'nein' && s.modules?.length && !s.modules.some((m) => modules.includes(m));
              return h('details', { class: 'situation' },
                h('summary', null, h('span', { class: 'grow' }, s.question), verdictBadge(v)),
                h('div', { class: 'situation-body' },
                  h('p', { class: 'small pre' }, notInContract ? 'Nein – der passende Baustein ist laut Ihren Dokumenten nicht im Vertrag. Steht er im Versicherungsschein, gilt die Leistung trotzdem.' : ans),
                  s.benefit ? h('button', { class: 'link-button small', onclick: () => navigate(benefitPage(c.id, s.benefit!)) }, 'Details zur Leistung ›') : null));
            }) : [h('div', { class: 'row' }, h('span', { class: 'caption' }, 'Keine passende Situation gefunden. Tipp: andere Stichworte versuchen oder die kostenlose Telefonberatung nutzen.'))])));
        }));
      };
      draw();
      const search = h('input', { type: 'search', class: 'search', placeholder: 'Stichwort, z. B. Vermieter, Kündigung, Unfall', value: lastQuery,
        oninput: (e: Event) => { lastQuery = (e.target as HTMLInputElement).value; draw(); } });
      return h('div', { class: 'page stack' }, search, results, ownSection,
        h('p', { class: 'caption pad' }, 'Vereinfachte Einschätzung nach den hinterlegten Bedingungen. Im Ernstfall vorher beim Versicherer melden und die Deckungszusage abwarten.'));
    },
  };
}
