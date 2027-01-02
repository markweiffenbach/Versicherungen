// Verträge ohne Dokument anlegen – z. B. Kreditkarten mit Versicherungspaket aus der Bedingungsdatei.
import { LINES, products } from '../../core/catalog';
import { money } from '../../core/deadlines';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, back, card, navRow, navigate, section, twoLine } from '../ui';
import { contractPage } from './contracts';

/** Gibt es hinterlegte Karten zum Auswählen? */
export const hasCards = () => products().some((p) => p.manual);

export function manualPage(): Page {
  return {
    id: 'manual', title: 'Karte hinzufügen',
    render() {
      const cards = products().filter((p) => p.manual);
      const have = new Set(store.contracts.map((c) => c.catalogId));
      return h('div', { class: 'page stack' },
        card(h('p', { class: 'sub' }, 'Manche Versicherungen haben keinen eigenen Versicherungsschein – etwa das Reiseversicherungspaket einer Kreditkarte. Wählen Sie die Karte aus; die hinterlegten Bedingungen werden übernommen.')),
        section('Kreditkarten', ...cards.map((p) => navRow([icon(LINES[p.line].icon, 'icon line-icon'),
          twoLine(p.name, [p.manual?.feeHint ?? (p.manual?.fee ? money(p.manual.fee) + ' im Jahr' : ''), have.has(p.id) ? 'bereits angelegt' : ''].filter(Boolean).join(' · '))],
        async () => {
          const c = await store.addManualContract(p.id, p.line, p.manual?.fee);
          back();
          navigate(contractPage(c.id));
        }))),
        h('p', { class: 'caption pad' }, 'Die Jahresgebühr können Sie danach in der Vertragsseite über „Bearbeiten“ anpassen.'));
    },
  };
}
