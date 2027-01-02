// Reiter „Verträge“: Liste und Vertragsseite mit verständlich aufbereiteten Leistungen.
import { LINES, activeModules, benefitCovered, contractProduct, hasModules, limitFor, resolve } from '../../core/catalog';
import type { Benefit, Product } from '../../core/catalog';
import type { InfoSection } from '../../core/catalog/types';
import { formatDE } from '../../core/dates';
import { fmtPct, latestPremiumDoc, money, sortDocs } from '../../core/deadlines';
import { Contract, KIND_LABEL } from '../../core/model';
import { annualGross } from '../../core/parse';
import { h, icon } from '../dom';
import { store } from '../store';
import {
  Page, back, banner, card, confirmDelete, dateInput, empty, externalLink, field, navRow, navigate, section, selectInput, textInput, toolButton, twoLine, verdictBadge, flash,
} from '../ui';
import { annualOf, contractSub, contractTitle, deadlineRow, deadlinesOf, lineIcon, premiumText, uploadDocuments } from './common';
import { checkPage } from './check';
import { addMenu, documentPage } from './documents';
import { claimPage } from './tools';
import { overlaps, overlapsPage } from './overlaps';
import { termsSection } from './terms';

export const contractsPage = (): Page => ({
  id: 'contracts', title: 'Verträge', large: true,
  toolbar: () => [toolButton('plus', 'Hinzufügen', addMenu)],
  render() {
    const list = store.contracts;
    if (!list.length) return h('div', { class: 'page' }, empty('Noch keine Verträge. Laden Sie eine Beitragsrechnung oder einen Versicherungsschein als PDF hoch – der Vertrag wird daraus automatisch angelegt.',
      h('button', { class: 'primary', onclick: uploadDocuments }, icon('upload'), ' PDF hinzufügen')));
    const total = list.reduce((s, c) => s + (annualOf(c) ?? 0), 0);
    const byLine = new Map<string, Contract[]>();
    for (const c of list.sort((a, b) => contractTitle(a).localeCompare(contractTitle(b), 'de'))) {
      const k = LINES[c.line].name;
      byLine.set(k, [...(byLine.get(k) ?? []), c]);
    }
    const dbl = overlaps().filter((t) => t.contracts >= 2).length;
    return h('div', { class: 'page stack' },
      dbl ? h('button', { class: 'secondary', onclick: () => navigate(overlapsPage()) }, icon('list'), ` Doppelt abgesichert: ${dbl} Bereiche`) : null,
      ...[...byLine.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([name, cs]) => section(name, ...cs.map(contractRow))),
      total ? h('p', { class: 'caption pad' }, `Zusammen ${money(total)} im Jahr (Brutto, laut letzter Rechnung je Vertrag).`) : null);
  },
});

export function contractRow(c: Contract): HTMLElement {
  return navRow([lineIcon(c), twoLine(contractTitle(c), [contractSub(c), premiumText(c)].filter(Boolean).join(' · '))], () => navigate(contractPage(c.id)));
}

export function contractPage(id: string): Page {
  return {
    id: 'contract-' + id, title: 'Vertrag',
    toolbar: () => [toolButton('edit', 'Vertrag bearbeiten', () => navigate(contractForm(id)))],
    render() {
      const c = store.contract(id);
      if (!c) return h('div', { class: 'page' }, empty('Dieser Vertrag wurde gelöscht.'));
      const p = contractProduct(c);
      const docs = sortDocs(store.docsOf(c.id));
      const latest = latestPremiumDoc(docs);
      const modules = p ? activeModules(p, store.docsOf(c.id)) : [];
      const deadlines = deadlinesOf(c);
      return h('div', { class: 'page stack' },
        headerCard(c, p, latest ? annualGross(latest) : undefined),
        ...deadlines.filter((d) => d.urgent).map((d) => banner('bad', 'alert', h('div', { class: 'headline small' }, d.title + ` – bis ${d.approx ? 'ca. ' : ''}${formatDE(d.date)}`), h('p', { class: 'sub' }, d.text))),
        p ? variantCard(c, p) : null,
        p ? h('button', { class: 'secondary', onclick: () => navigate(checkPage(c.id)) }, icon('help'), ' Bin ich versichert? – Situation suchen') : null,
        h('button', { class: 'secondary', onclick: () => navigate(claimPage({ kind: 'contract', contractId: c.id })) }, icon('alert'), ' Schaden melden'),
        p ? factsSection(p, c) : null,
        p ? benefitsSections(c, p, modules) : genericSection(c),
        termsSection(c),
        deadlines.length ? section('Fristen und Termine', ...deadlines.map((d) => deadlineRow(d))) : null,
        premiumSection(c),
        ...(p ? p.sections.map((s) => infoSection(s, p, c.variant)) : []),
        p ? section('Kontakt', ...p.contacts.map((k) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, k.label), k.href ? externalLink(k.href, k.value) : h('span', { class: 'row-value' }, k.value)))) : null,
        section('Dokumente', ...docs.map((d) => navRow([icon('doc', 'icon accent'), twoLine(`${KIND_LABEL[d.kind]}${d.date ? ' vom ' + formatDE(d.date) : ''}`,
          [d.periodFrom && d.periodTo ? `${formatDE(d.periodFrom)} – ${formatDE(d.periodTo)}` : '', d.gross !== undefined ? money(d.gross) : ''].filter(Boolean).join(' · '))], () => navigate(documentPage(d.id)))),
          h('button', { class: 'row link', onclick: uploadDocuments }, icon('plus', 'icon accent'), ' Weiteres Dokument hinzufügen')),
        p ? sourcesCard(p) : null);
    },
  };
}

function headerCard(c: Contract, p: Product | undefined, annual: number | undefined): HTMLElement {
  return card(
    h('div', { class: 'contract-head' }, lineIcon(c),
      h('div', { class: 'grow' }, h('div', { class: 'headline' }, contractTitle(c)), h('div', { class: 'caption' }, LINES[c.line].name + (c.insurer ? ` · ${c.insurer}` : p ? ` · ${p.insurer}` : '')))),
    h('div', { class: 'kv-grid' },
      c.number !== 'ohne Nummer' ? kv(p?.manual ? 'Karte' : 'Versicherungsnummer', c.number) : null,
      annual !== undefined ? kv('Jahresbeitrag', money(annual)) : c.fee !== undefined ? kv(p?.manual ? 'Jahresgebühr' : 'Jahresbeitrag', money(c.fee)) : null,
      c.holder ? kv('Versicherungsnehmer', c.holder) : null,
      c.agency ? kv('Verwaltet von', c.agency) : null,
      c.advisor ? kv('Betreut von', c.advisor) : null,
      c.startDate ? kv('Versichert seit', formatDE(c.startDate)) : null,
      c.deductible !== undefined ? kv('Selbstbeteiligung', c.deductible ? money(c.deductible, 0) : 'keine') : null,
      ...(c.facts ?? []).map((f) => kv(f.label, f.value))),
    c.note ? h('p', { class: 'caption', style: 'margin-top:8px' }, c.note) : null);
}
const kv = (label: string, value: string) => h('div', { class: 'kv-cell' }, h('div', { class: 'caption' }, label), h('div', { class: 'kv-value' }, value));

function variantCard(c: Contract, p: Product): HTMLElement | null {
  if (!p.variants.length) return null;
  const set = (v: string) => void store.updateContract(c.id, { variant: v });
  const seg = h('div', { class: 'segmented' }, ...p.variants.map((v) => h('button', { class: c.variant === v.id ? 'active' : '', onclick: () => set(v.id) }, v.name)));
  if (c.variant) {
    return h('div', { class: 'variant-line' }, h('span', { class: 'caption' }, `${p.variantLabel ?? 'Tarif'}:`), seg);
  }
  return banner('info', 'info',
    h('div', { class: 'headline small' }, `Welcher ${p.variantLabel ?? 'Tarif'}?`),
    h('p', { class: 'sub' }, `Die Rechnung nennt den Tarif nicht. Er steht im Versicherungsschein (${p.variants.map((v) => '„' + v.name + '“').join(' oder ')}). Bis dahin zeigt die App beide Varianten, wo sie sich unterscheiden.`),
    seg);
}

function factsSection(p: Product, c: Contract): HTMLElement {
  return section('Auf einen Blick', ...p.facts.map((f) => {
    const v = resolve(p, f.value, c.variant)!;
    return h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', null, f.label), h('strong', null, v.text)), f.hint ? h('div', { class: 'caption' }, f.hint) : null);
  }));
}

function benefitsSections(c: Contract, p: Product, modules: string[]): HTMLElement {
  const groups = new Map<string, Benefit[]>();
  for (const b of p.benefits) groups.set(b.group, [...(groups.get(b.group) ?? []), b]);
  const moduleList = p.modules.map((m) => {
    const on = modules.includes(m.id);
    return h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', { class: 'row-title' }, m.name), verdictBadge(on ? 'ja' : 'nein', on ? 'im Vertrag' : 'nicht im Vertrag')),
      h('div', { class: 'caption' }, m.summary));
  });
  return h('div', { class: 'stack' },
    moduleList.length ? section('Ihre Bausteine', ...moduleList) : null,
    ...[...groups.entries()].map(([g, list]) => {
      const visible = list.filter((b) => hasModules(b.modules, modules) || benefitCovered(p, b, c.variant, modules) !== 'nein');
      const hidden = list.filter((b) => !visible.includes(b));
      return section(g, ...visible.map((b) => benefitRow(c, p, b, modules)),
        hidden.length ? h('details', { class: 'more' }, h('summary', { class: 'row link' }, `${hidden.length} Leistungen aus nicht abgeschlossenen Bausteinen`),
          ...hidden.map((b) => benefitRow(c, p, b, modules))) : null);
    }));
}

function benefitRow(c: Contract, p: Product, b: Benefit, modules: string[]): HTMLElement {
  const v = benefitCovered(p, b, c.variant, modules);
  const lim = limitFor(c, p, b);
  const limText = lim && !['ja', 'nein'].includes(lim.text) ? lim.text : '';
  return navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, b.title), h('div', { class: 'caption clamp' }, limText || b.plain), b.condition ? h('div', { class: 'caption warn-text' }, b.condition) : null), verdictBadge(v, v === 'teilweise' && lim?.differs ? 'je nach Tarif' : undefined)],
    () => navigate(benefitPage(c.id, b.id)));
}

export function benefitPage(contractId: string, benefitId: string): Page {
  return {
    id: 'benefit-' + benefitId, title: 'Leistung',
    render() {
      const c = store.contract(contractId);
      const p = c && contractProduct(c);
      const b = p?.benefits.find((x) => x.id === benefitId);
      if (!c || !p || !b) return h('div', { class: 'page' }, empty('Nicht gefunden.'));
      const modules = activeModules(p, store.docsOf(c.id));
      const v = benefitCovered(p, b, c.variant, modules);
      const lim = limitFor(c, p, b);
      const wait = resolve(p, b.waiting, c.variant);
      const moduleNames = (b.modules ?? []).map((m) => p.modules.find((x) => x.id === m)?.name).filter(Boolean);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-head' }, h('div', { class: 'card-title big' }, b.title), verdictBadge(v)),
          h('p', { class: 'prose-p' }, b.plain),
          !hasModules(b.modules, modules) ? h('p', { class: 'warn-text small' }, `Gehört zum Baustein „${moduleNames.join('“ bzw. „')}“, der in Ihrem Vertrag nicht enthalten ist.`) : null),
        section('Umfang',
          lim ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Höchstbetrag / Umfang'), ...(lim.perVariant ? lim.perVariant.map((x) => h('div', { class: 'kv-line' }, h('span', null, x.name), h('strong', null, x.text))) : [h('strong', null, lim.text)])) : null,
          wait ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Wartezeit ab Vertragsbeginn'), ...(wait.perVariant ? wait.perVariant.map((x) => h('div', { class: 'kv-line' }, h('span', null, x.name), h('strong', null, x.text))) : [h('strong', null, wait.text)])) : null,
          moduleNames.length ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Baustein'), h('span', null, moduleNames.join(', '))) : null,
          b.condition ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Voraussetzung'), h('strong', { class: 'warn-text' }, b.condition)) : null,
          b.rank ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Bei mehreren Versicherungen'), h('span', null, b.rank)) : null,
          b.ref ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Fundstelle'), h('span', null, b.ref)) : null),
        b.examples?.length ? section('Beispiele', ...b.examples.map((e) => h('div', { class: 'row plain-row' }, icon('check', 'icon green'), h('span', null, e)))) : null,
        b.notCovered?.length ? section('Nicht versichert', ...b.notCovered.map((e) => h('div', { class: 'row plain-row' }, icon('close', 'icon red'), h('span', null, e)))) : null,
        h('p', { class: 'caption pad' }, p.disclaimer));
    },
  };
}

function infoSection(s: InfoSection, p: Product, variant: string | undefined): HTMLElement {
  return h('details', { class: 'disclosure-group' }, h('summary', null, icon(s.icon, 'icon accent'), h('span', { class: 'grow' }, s.title)),
    h('div', { class: 'group-body' },
      s.intro ? h('div', { class: 'row column' }, h('p', { class: 'sub' }, s.intro)) : null,
      ...s.items.map((it) => {
        const t = resolve(p, it.text, variant)!;
        return h('div', { class: 'row column' }, it.title ? h('div', { class: 'row-title strong' }, it.title) : null,
          ...(t.perVariant ? t.perVariant.map((x) => h('div', { class: 'small' }, h('strong', null, x.name + ': '), x.text)) : [h('div', { class: 'small' }, t.text)]));
      })));
}

function premiumSection(c: Contract): HTMLElement | null {
  const docs = sortDocs(store.docsOf(c.id)).filter((d) => d.gross !== undefined);
  if (!docs.length) return null;
  const latest = docs[0];
  const history = docs.filter((d) => d.periodFrom).reverse();
  const inc = docs.find((d) => d.increasePct);
  return section('Beitrag',
    ...latest.positions.map((x) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, x.name), h('span', { class: 'row-value' }, money(x.gross)))),
    h('div', { class: 'row strong' }, h('span', { class: 'row-label' }, latest.periodFrom ? `Gesamt ab ${formatDE(latest.periodFrom)}` : 'Gesamt'), h('span', { class: 'row-value strong-value' }, money(latest.gross))),
    latest.tax !== undefined ? h('div', { class: 'row small' }, h('span', { class: 'row-label' }, 'davon Versicherungsteuer'), h('span', { class: 'row-value' }, money(latest.tax))) : null,
    inc?.increasePct ? h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', null, 'Beitragsanpassung'), h('strong', { class: 'warn-text' }, '+' + fmtPct(inc.increasePct))),
      latest.gross ? h('div', { class: 'caption' }, `Vorher etwa ${money(latest.gross / (1 + inc.increasePct / 100))} im Jahr – Mehrkosten rund ${money(latest.gross - latest.gross / (1 + inc.increasePct / 100))}. ${c.line === 'rechtsschutz' ? 'Begründet mit gestiegenen Anwalts- und Gerichtskosten; zulässig nach § 10 ARB.' : 'Begründung steht im Schreiben des Versicherers.'}`) : null) : null,
    history.length > 1 ? h('div', { class: 'row column' }, h('span', { class: 'caption' }, 'Verlauf'), ...history.map((d, i) => {
      const prev = history[i - 1];
      const ch = prev?.gross ? ((d.gross! - prev.gross) / prev.gross) * 100 : undefined;
      return h('div', { class: 'kv-line' }, h('span', null, d.periodFrom!.slice(0, 4)), h('span', null, money(d.gross), ch !== undefined ? h('span', { class: 'caption' }, ` (${ch >= 0 ? '+' : ''}${fmtPct(Math.round(ch * 10) / 10)})`) : null));
    })) : null,
    latest.workShareAmount ? h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', null, 'Steuerlich absetzbar'), h('strong', { class: 'green' }, money(latest.workShareAmount))),
      h('div', { class: 'caption' }, `${fmtPct(latest.workSharePct ?? 0)} des Beitrags entfallen auf den Beruf. Diesen Anteil als Werbungskosten in der Anlage N eintragen (Zeile „Weitere Werbungskosten“).`)) : null);
}

function genericSection(c: Contract): HTMLElement {
  const info = LINES[c.line];
  const query = encodeURIComponent([c.insurer, c.product, 'Versicherungsbedingungen PDF'].filter(Boolean).join(' '));
  return h('div', { class: 'stack' },
    banner('info', 'info', h('div', { class: 'headline small' }, 'Bedingungen noch nicht hinterlegt'),
      h('p', { class: 'sub' }, 'Für dieses Produkt kennt die App die genauen Bedingungen noch nicht. Unten steht, was in dieser Sparte üblich ist. Die genauen Regelungen stehen in Ihren Bedingungen: Das PDF lässt sich weiter unten laden und durchsuchen.'),
      externalLink(`https://www.google.com/search?q=${query}`, h('span', null, icon('search', 'icon tiny'), ' Bedingungen im Internet suchen')),
      h('p', { class: 'caption' }, `Öffnet Google. Dabei gehen Versicherer und Produktname (${[c.insurer, c.product].filter(Boolean).join(', ') || 'falls angegeben'}) an Google.`)),
    card(h('div', { class: 'card-title' }, info.name), h('p', { class: 'sub' }, info.purpose)),
    info.typical.length ? section('Üblicherweise versichert', ...info.typical.map((t) => h('div', { class: 'row plain-row' }, icon('check', 'icon green'), h('span', null, t)))) : null,
    info.typicalNot.length ? section('Häufig nicht versichert', ...info.typicalNot.map((t) => h('div', { class: 'row plain-row' }, icon('close', 'icon red'), h('span', null, t)))) : null,
    section('Im Versicherungsschein prüfen', ...info.check.map((t) => h('div', { class: 'row plain-row' }, icon('search', 'icon accent'), h('span', null, t)))));
}

function sourcesCard(p: Product): HTMLElement {
  return card(h('div', { class: 'card-title' }, 'Grundlage dieser Übersicht'),
    h('ul', { class: 'small sources' }, ...p.sources.map((s) => h('li', null, externalLink(s.url, s.title),
      h('div', { class: 'caption' }, [s.code, s.stand ? 'Stand ' + s.stand : ''].filter(Boolean).join(' · ')), s.note ? h('div', { class: 'caption' }, s.note) : null))),
    h('p', { class: 'caption' }, p.disclaimer));
}

// ---------- Bearbeiten ----------

export function contractForm(id: string): Page {
  const c0 = store.contract(id);
  const d: Partial<Contract> = { ...c0 };
  return {
    id: 'contract-form', title: 'Vertrag bearbeiten',
    render() {
      const c = store.contract(id);
      if (!c) return h('div', { class: 'page' }, empty('Dieser Vertrag wurde gelöscht.'));
      const p = contractProduct(c);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          field('Eigener Name (optional)', textInput(d.label, (v) => { d.label = v.trim() || undefined; }, { placeholder: contractTitle({ ...c, label: undefined }) })),
          field('Sparte', selectInput(Object.values(LINES).map((l) => ({ value: l.id, label: l.name })), d.line, (v) => { d.line = v as Contract['line']; })),
          p?.variants.length ? field(p.variantLabel ?? 'Tarif', selectInput([{ value: '', label: 'unbekannt' }, ...p.variants.map((v) => ({ value: v.id, label: v.name }))], d.variant ?? '', (v) => { d.variant = v || undefined; }), 'Steht im Versicherungsschein.') : null,
          p?.deductibles ? field('Selbstbeteiligung', selectInput([{ value: '', label: 'unbekannt' }, ...p.deductibles.map((x) => ({ value: String(x.value), label: x.label }))], d.deductible !== undefined ? String(d.deductible) : '', (v) => { d.deductible = v === '' ? undefined : Number(v); }), 'Steht im Versicherungsschein.') : null,
          field('Versichert seit (optional)', dateInput(d.startDate, (v) => { d.startDate = v; }), 'Für Wartezeiten und Schadenfreiheit.'),
          field(p?.manual?.numberLabel ?? 'Versicherungsnummer', textInput(d.number === 'ohne Nummer' ? '' : d.number, (v) => { d.number = v.trim() || 'ohne Nummer'; })),
          !store.docsOf(c.id).some((x) => x.gross !== undefined) ? field(p?.manual ? 'Jahresgebühr in €' : 'Jahresbeitrag in € (ohne Rechnung)', textInput(d.fee !== undefined ? String(d.fee).replace('.', ',') : '', (v) => {
            const n = Number(v.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''));
            d.fee = v.trim() === '' || Number.isNaN(n) ? undefined : n;
          }, { placeholder: p?.manual?.fee ? String(p.manual.fee) : 'z. B. 190' }), p?.manual?.feeHint) : null,
          field('Notiz', textInput(d.note, (v) => { d.note = v.trim() || undefined; }, { placeholder: 'z. B. Schadenfall 2025, Kündigung geplant' })))),
        h('button', { class: 'primary', onclick: async () => {
          await store.updateContract(id, { label: d.label, line: d.line, variant: d.variant, deductible: d.deductible, startDate: d.startDate, number: d.number || c.number, note: d.note, fee: d.fee });
          flash('Gespeichert');
          back();
        } }, 'Speichern'),
        h('button', { class: 'secondary danger', onclick: async () => {
          if (!confirmDelete(`„${contractTitle(c)}“ mit allen Dokumenten`)) return;
          await store.removeContract(id);
          back(); back();
        } }, icon('trash'), ' Vertrag löschen'));
    },
  };
}
