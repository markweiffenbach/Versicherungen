// Übersicht zum Ausdrucken oder als PDF – höchstens zwei DIN-A4-Seiten (src/core/printsummary.ts, src/shared/print.ts).
import { formatDE } from '../../core/dates';
import { money } from '../../core/deadlines';
import { printSummary } from '../../core/printsummary';
import { block, capped, columns, el, facts, note, preview, printSheet, sheet, table } from '../../shared/print';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, card, externalUI, today } from '../ui';

export function summarySheet(): HTMLElement {
  const t = today();
  const s = printSummary(store.data!, t, store.prefs.profile ?? {});
  const next = s.dates[0];
  const holders = [...new Set(s.contracts.map((c) => c.holder).filter(Boolean))];
  const hl = capped(s.highlights, 6);
  return sheet({ app: 'Versicherungen', title: 'Unsere Versicherungen auf einen Blick', subtitle: holders.length ? `Versicherungsnehmer: ${holders.join(', ')}` : undefined, date: formatDE(t) },
    facts([
      ['Verträge und Karten', String(s.count)],
      ['Beiträge im Jahr', money(s.total, 0)],
      ['Nächste Frist', next ? formatDE(next.date) : '–', next?.urgent ? 'bad' : ''],
    ]),
    block('Verträge',
      table(['Vertrag', 'Versicherer', 'Nummer', 'Umfang', 'Beitrag/Jahr', 'Kündigen bis'],
        s.contracts.map((c) => [el('strong', null, c.name), c.insurer, el('span', { class: 'ps-nowrap' }, c.number || '–'), c.variant || '–', money(c.premium), c.cancelBy ? formatDE(c.cancelBy) : '–']), [4, 5]),
      s.moreContracts ? note(`… und ${s.moreContracts} weitere Verträge (in der App).`) : null,
      note('„Kündigen bis“: Bis dahin muss die Kündigung beim Versicherer sein, damit der Vertrag zum Ablauf des Versicherungsjahres endet.')),
    s.cards.length ? block('Kreditkarten mit Versicherungsschutz',
      table(['Karte', 'Gebühr/Jahr', 'Wichtig'], s.cards.map((c) => [el('strong', null, c.name), money(c.fee, 0), c.condition || '–']), [1])) : null,
    s.dates.length ? block('Anstehende Fristen',
      table(['Datum', 'Was', 'Hinweis'], s.dates.map((d) => [d.urgent ? el('span', { class: 'ps-bad' }, formatDE(d.date)) : formatDE(d.date), d.title, d.text]))) : null,
    s.hotlines.length ? block('Im Schadenfall anrufen',
      table(['Wer', 'Telefon', 'Für'], s.hotlines.map((x) => [x.label, el('strong', null, x.value), x.for]))) : null,
    hl.shown.length ? block('Wichtigste Leistungen (Höchstbeträge)',
      columns(...hl.shown.map((x) => el('div', { class: 'ps-block' }, el('div', null, el('strong', null, x.name)),
        wideLabel(table(['Leistung', 'bis'], x.items.map((i) => [i.title, i.limit]), [1])))))) : null,
    columns(
      s.doubles.length ? block('Doppelt abgesichert', table(['Bereich', 'durch'], s.doubles.map((d) => [d.topic, d.contracts.join(', ')])),
        note('Zusammen zahlen die Versicherungen höchstens den Schaden. Den Rest (z. B. Selbstbeteiligung) beim zweiten einreichen.')) : null,
      s.gaps.length ? block('Hinweise aus dem Lücken-Check', table(['', 'Thema'], s.gaps.map((g) => [g.level === 'wichtig' ? el('span', { class: 'ps-bad' }, 'wichtig') : 'prüfen', g.title]))) : null),
    note('Erstellt mit der Versicherungs-App aus den eigenen Dokumenten und den hinterlegten Bedingungen – keine Beratung. Maßgeblich sind Versicherungsschein und Bedingungen.'));
}

export function printPage(): Page {
  return {
    id: 'print', title: 'Übersicht drucken',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Zwei Seiten für den Ordner'),
          h('p', { class: 'sub' }, 'Alle Verträge, Beiträge, Fristen, Schaden-Hotlines und die wichtigsten Leistungen – für die Vertrauensperson, die Beratung oder den Schadenfall ohne iPhone.'),
          h('p', { class: 'caption' }, 'Als PDF: im Druckmenü auf „Teilen“ tippen → „In Dateien sichern“. Ein PDF ist nicht verschlüsselt – nicht per E-Mail versenden oder offen in der Cloud ablegen.')),
        h('button', { class: 'primary', onclick: () => printSheet(summarySheet(), { onOpen: () => { externalUI.since = Date.now(); }, onClose: () => { externalUI.since = 0; } }) },
          icon('printer'), ' Drucken oder als PDF sichern'),
        h('p', { class: 'caption pad' }, 'Vorschau (verkleinert):'),
        preview(summarySheet()));
    },
  };
}

/** Leistungsnamen sollen nicht umbrechen: Namensspalte breit, der Höchstbetrag bricht stattdessen um. */
function wideLabel(t: HTMLElement): HTMLElement {
  t.classList.add('ps-label-wide');
  return t;
}
