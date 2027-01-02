// „Doppelt abgesichert“: Welche Risiken decken mehrere Verträge ab – und wer zahlt zuerst?
import { coverageByTopic } from '../../core/catalog';
import type { CoverageEntry, TopicCoverage } from '../../core/catalog';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, card, empty, navRow, navigate, section, verdictBadge } from '../ui';
import { contractTitle } from './common';
import { benefitPage } from './contracts';

export function overlaps(): TopicCoverage[] {
  return coverageByTopic(store.contracts, (id) => store.docsOf(id));
}

export function overlapsPage(): Page {
  return {
    id: 'overlaps', title: 'Doppelt abgesichert',
    render() {
      const all = overlaps();
      const double = all.filter((t) => t.contracts >= 2);
      const single = all.filter((t) => t.contracts === 1);
      const none = all.filter((t) => t.contracts === 0);
      if (!all.some((t) => t.contracts)) return h('div', { class: 'page' }, empty('Für Ihre Verträge sind noch keine vergleichbaren Leistungen hinterlegt.'));
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, double.length ? `${double.length} Bereiche mehrfach abgesichert` : 'Keine Doppelabsicherung gefunden'),
          h('p', { class: 'sub' }, 'Mehrere Versicherungen für denselben Schaden zahlen zusammen höchstens den Schaden – nicht doppelt. Sie können aber wählen, wo Sie zuerst einreichen, und den Rest (z. B. die Selbstbeteiligung) beim zweiten Versicherer. Ausnahme: Unfallversicherungen zahlen feste Summen nebeneinander.')),
        double.length ? section('Übersicht', ...double.map((t) => h('div', { class: 'row column' },
          h('div', { class: 'row-title' }, t.topic.name),
          h('div', { class: 'caption' }, [...new Set(t.entries.map((e) => contractTitle(e.contract)))].join(' · '))))) : null,
        ...double.map((t) => topicSection(t, false)),
        single.length ? section('Nur einmal abgesichert', ...single.map((t) => entryRow(t.entries[0], t.topic.name))) : null,
        none.length ? section('Laut hinterlegten Bedingungen nicht abgesichert', ...none.map((t) => h('div', { class: 'row column' },
          h('div', { class: 'row-title' }, t.topic.name), h('div', { class: 'caption' }, t.topic.about)))) : null,
        h('p', { class: 'caption pad' }, 'Vergleich nur der Verträge in dieser App und ihrer hinterlegten Bedingungen. Eigene Kranken-, Unfall- oder Kfz-Versicherungen (z. B. Schutzbrief) können zusätzlich leisten.'));
    },
  };
}

function topicSection(t: TopicCoverage, open: boolean): HTMLElement {
  return section(t.topic.name,
    h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', { class: 'caption' }, t.topic.about), icon(t.topic.icon, 'icon accent'))),
    ...t.entries.map((e) => entryRow(e)),
    h('details', { class: 'more', open },
      h('summary', { class: 'row link' }, icon('info', 'icon accent'), ' Wer zahlt zuerst? Worauf achten?'),
      h('div', { class: 'row column' }, h('p', { class: 'small' }, t.topic.advice))));
}

function entryRow(e: CoverageEntry, title?: string): HTMLElement {
  const lines = [e.limit && !['ja', 'nein'].includes(e.limit) ? e.limit : '', e.benefit.condition ?? '', e.benefit.rank ?? ''].filter(Boolean);
  return navRow([h('div', { class: 'grow' },
    h('div', { class: 'row-title' }, title ?? contractTitle(e.contract)),
    h('div', { class: 'caption' }, title ? `${contractTitle(e.contract)} · ${e.benefit.title}` : e.benefit.title),
    ...lines.map((l) => h('div', { class: 'caption' }, l))), verdictBadge(e.verdict)],
  () => navigate(benefitPage(e.contract.id, e.benefit.id)));
}
