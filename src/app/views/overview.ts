// Reiter „Übersicht“: Kosten, dringende Fristen, alle Verträge auf einen Blick.
import { contractProduct } from '../../core/catalog';
import { money } from '../../core/deadlines';
import { latestPremiumDoc } from '../../core/deadlines';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, banner, card, navigate, section, switchTab, toolButton } from '../ui';
import { annualOf, deadlineRow, deadlinesOf, pastePage, uploadDocuments } from './common';
import { contractPage, contractRow } from './contracts';
import { exchangePage } from './data';
import { addMenu } from './documents';
import { hasCards, manualPage } from './manual';
import { overlaps, overlapsPage } from './overlaps';
import { toolsSection } from './tools';
import { device } from '../../shared/device';

export const overviewPage = (): Page => ({
  id: 'overview', title: 'Versicherungen', large: true,
  toolbar: () => store.contracts.length ? [toolButton('plus', 'Hinzufügen', addMenu)] : [],
  render() {
    const contracts = store.contracts;
    if (!contracts.length) return welcome();
    const total = contracts.reduce((s, c) => s + (annualOf(c) ?? 0), 0);
    const tax = contracts.reduce((s, c) => s + (latestPremiumDoc(store.docsOf(c.id))?.workShareAmount ?? 0), 0);
    const all = contracts.flatMap((c) => deadlinesOf(c).map((d) => ({ d, c })))
      .filter((x) => x.d.date <= new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10))
      .sort((a, b) => a.d.date.localeCompare(b.d.date));
    const urgent = all.filter((x) => x.d.urgent);
    return h('div', { class: 'page stack' },
      backupBanner(),
      missingTermsBanner(),
      ...urgent.map(({ d, c }) => h('button', { class: 'plain-button', onclick: () => navigate(contractPage(c.id)) },
        banner('bad', 'alert', h('div', { class: 'headline small' }, d.title), h('p', { class: 'sub' }, d.text)))),
      h('div', { class: 'tiles' },
        tile('Beiträge im Jahr', money(total), `${contracts.length} Vertr${contracts.length === 1 ? 'ag' : 'äge'}`),
        tile('Im Monat', money(total / 12), 'umgerechnet'),
        tax ? tile('Steuerlich absetzbar', money(tax), 'beruflicher Anteil') : null),
      all.length ? section('Fristen und Termine', ...all.slice(0, 6).map(({ d, c }) => deadlineRow(d, c, () => navigate(contractPage(c.id))))) : null,
      section('Verträge', ...contracts.map(contractRow)),
      doubleButton(),
      toolsSection(),
      h('button', { class: 'secondary', onclick: () => switchTab('check') }, icon('help'), ' Bin ich versichert? – Situation suchen'),
      h('p', { class: 'caption pad' }, 'Neue Beitragsrechnungen oder Versicherungsscheine einfach als PDF hinzufügen – die App ordnet sie über die Versicherungsnummer dem Vertrag zu und aktualisiert Beiträge und Fristen.'));
  },
});

function doubleButton(): HTMLElement | null {
  const dbl = overlaps().filter((t) => t.contracts >= 2);
  if (!dbl.length) return null;
  return h('button', { class: 'plain-button', onclick: () => navigate(overlapsPage()) },
    banner('info', 'info', h('div', { class: 'headline small' }, `Doppelt abgesichert: ${dbl.length} Bereiche`),
      h('p', { class: 'sub' }, dbl.slice(0, 4).map((t) => t.topic.name).join(', ') + (dbl.length > 4 ? ' …' : '') + ' – wer zahlt zuerst?')));
}

const tile = (label: string, value: string, detail: string) =>
  h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value' }, value), h('div', { class: 'tile-detail' }, detail));

function welcome(): HTMLElement {
  return h('div', { class: 'page stack' },
    card(h('div', { class: 'lock-hero' }, icon('shield', 'icon hero')),
      h('h2', { class: 'center' }, 'Willkommen'),
      h('p', { class: 'sub center' }, `Laden Sie Beitragsrechnungen, Versicherungsscheine oder Nachträge als PDF hoch. Die App erkennt Vertrag, Beitrag und Fristen und erklärt verständlich, was versichert ist – verschlüsselt nur auf ${device.diesem}.`)),
    h('button', { class: 'primary', onclick: uploadDocuments }, icon('upload'), ' Erstes PDF hinzufügen'),
    h('button', { class: 'secondary', onclick: () => navigate(pastePage()) }, icon('text'), ' Text aus Foto einfügen'),
    hasCards() ? h('button', { class: 'secondary', onclick: () => navigate(manualPage()) }, icon('bank'), ' Kreditkarte ohne Dokument') : null,
    h('button', { class: 'secondary', onclick: () => navigate(exchangePage()) }, icon('sync'), ' Daten vom anderen iPhone übernehmen'),
    h('p', { class: 'caption pad' }, 'PDFs aus Mail-Anhängen zuerst in „Dateien“ sichern (Teilen → In Dateien sichern), dann hier auswählen.'));
}

/** Erinnerung an die Sicherung: Ohne Sicherung wären die Daten beim Löschen der App oder Verlust des iPhones weg. */
function backupBanner(): HTMLElement | null {
  if (!store.backupDue()) return null;
  const days = store.daysSinceBackup();
  return h('button', { class: 'banner warn backup-banner', onclick: () => navigate(exchangePage()) }, icon('archive', 'icon big'),
    h('div', { class: 'grow' }, h('div', { class: 'strong' }, days === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${days} Tagen`),
      h('p', { class: 'sub' }, `Die Daten liegen nur auf ${device.diesem}. Jetzt eine verschlüsselte Sicherung per AirDrop ans andere iPhone senden oder in „Dateien“ sichern.`)),
    icon('back', 'icon chevron'));
}

/** Verträge verweisen auf Bedingungen, die auf diesem Gerät (noch) nicht geladen sind. */
function missingTermsBanner(): HTMLElement | null {
  const n = store.contracts.filter((c) => c.catalogId && !contractProduct(c)).length;
  if (!n) return null;
  return h('button', { class: 'plain-button', onclick: () => switchTab('data') },
    banner('warn', 'info', h('div', { class: 'headline small' }, `Bedingungen fehlen für ${n} ${n === 1 ? 'Vertrag' : 'Verträge'}`),
      h('p', { class: 'sub' }, `Auf ${device.diesem} ist die passende Bedingungsdatei nicht geladen. Unter „Daten → Private Bedingungen“ laden oder per Austausch vom anderen Gerät übernehmen.`)));
}
