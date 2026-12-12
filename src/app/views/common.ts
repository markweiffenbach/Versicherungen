// Gemeinsame Helfer der Seiten: Vertragsname, Fristen, Hochladen von Dokumenten.
import { LINES, contractProduct } from '../../core/catalog';
import { formatDE } from '../../core/dates';
import { Deadline, contractDeadlines, currentAnnualPremium, money } from '../../core/deadlines';
import type { Contract } from '../../core/model';
import { parseDocument } from '../../core/parse';
import { h, icon } from '../dom';
import { readPdf } from '../pdf';
import { message, store } from '../store';
import { Page, back, badge, banner, card, field, navigate, pickFiles, refresh, today } from '../ui';
import { contractPage } from './contracts';

export function contractTitle(c: Contract): string {
  return c.label || contractProduct(c)?.name || c.product || LINES[c.line].name;
}
export function contractSub(c: Contract): string {
  return [c.insurer?.replace(/Versicherungs-Gesellschaft/, 'Vers.'), c.number !== 'ohne Nummer' ? `Nr. ${c.number}` : ''].filter(Boolean).join(' · ') || (contractProduct(c)?.manual ? 'ohne Versicherungsschein' : '');
}
export const lineIcon = (c: Contract) => icon(LINES[c.line].icon, 'icon line-icon');

export function deadlinesOf(c: Contract): Deadline[] {
  const p = contractProduct(c);
  return contractDeadlines(c, store.docsOf(c.id), today(), { noticeMonths: p?.noticeMonths ?? LINES[c.line].noticeMonths, increaseNoticeMonths: p?.increaseNoticeMonths ?? 1 });
}

export function annualOf(c: Contract): number | undefined { return currentAnnualPremium(store.docsOf(c.id)) ?? c.fee; }

const DL_ICON: Record<Deadline['kind'], string> = { zahlung: 'euro', sonderkuendigung: 'alert', kuendigung: 'calendar', wartezeit: 'clock' };
export function deadlineRow(d: Deadline, c?: Contract, onclick?: () => void): HTMLElement {
  const days = Math.round((Date.parse(d.date) - Date.parse(today())) / 86_400_000);
  const when = days <= 0 ? 'heute' : days === 1 ? 'morgen' : days < 60 ? `in ${days} Tagen` : '';
  const content = [
    icon(DL_ICON[d.kind], `icon ${d.urgent ? 'red' : 'accent'}`),
    h('div', { class: 'grow' },
      h('div', { class: 'row-title' }, d.title),
      c ? h('div', { class: 'caption' }, contractTitle(c)) : null,
      h('div', { class: 'caption' }, d.text)),
    h('div', { class: 'value-cell' }, h('span', { class: 'value' }, (d.approx ? 'ca. ' : '') + formatDE(d.date)),
      when ? (d.urgent ? badge('st-bad', 'clock', when) : h('span', { class: 'caption' }, when)) : null),
  ];
  return onclick ? h('button', { class: 'nav-row top', onclick }, ...content) : h('div', { class: 'nav-row top' }, ...content);
}

export const premiumText = (c: Contract) => { const a = annualOf(c); return a === undefined ? '' : `${money(a)} im Jahr`; };

// ---------- Dokumente hochladen ----------

export async function uploadDocuments() {
  const files = await pickFiles('application/pdf,.pdf', true);
  if (!files.length) return;
  navigate(importPage(files));
}

interface ImportItem { name: string; state: 'wait' | 'ok' | 'error' | 'empty'; text?: string; contractId?: string; newContract?: boolean; replaced?: boolean; error?: string }

function importPage(files: File[]): Page {
  const items: ImportItem[] = files.map((f) => ({ name: f.name, state: 'wait' }));
  let started = false;
  const run = async () => {
    for (let i = 0; i < files.length; i++) {
      const it = items[i];
      try {
        const bytes = new Uint8Array(await files[i].arrayBuffer());
        const pdf = await readPdf(bytes);
        const text = pdf.pages.join('\n\n');
        if (text.replace(/\s/g, '').length < 40) { it.state = 'empty'; refresh(); continue; }
        const parsed = parseDocument(text, today());
        const r = await store.addDocument(parsed, text, { name: files[i].name, pages: pdf.pageCount, bytes });
        Object.assign(it, { state: 'ok', contractId: r.contract.id, newContract: r.newContract, replaced: !!r.replaces });
      } catch (e) {
        it.state = 'error'; it.error = message(e);
      }
      refresh();
    }
  };
  return {
    id: 'import', title: 'Dokumente lesen',
    render() {
      if (!started) { started = true; setTimeout(run, 50); }
      const done = items.every((i) => i.state !== 'wait');
      return h('div', { class: 'page stack' },
        h('section', { class: 'group' }, h('div', { class: 'group-body' }, ...items.map((it) => {
          const c = store.contract(it.contractId);
          return h('div', { class: 'nav-row top' },
            it.state === 'wait' ? h('span', { class: 'spinner' }) : icon(it.state === 'ok' ? 'checkCircle' : 'alert', `icon ${it.state === 'ok' ? 'green' : 'orange'}`),
            h('div', { class: 'grow' }, h('div', { class: 'row-title clamp' }, it.name),
              h('div', { class: 'caption' },
                it.state === 'wait' ? 'wird gelesen …'
                : it.state === 'ok' && c ? `${it.replaced ? 'Aktualisiert' : 'Neu'}: ${contractTitle(c)}${it.newContract ? ' (neuer Vertrag)' : ''}`
                : it.state === 'empty' ? 'Kein Text im PDF (eingescannt?). Tipp: Text mit Live Text kopieren und unter „Text einfügen“ übernehmen.'
                : it.error ?? '')));
        }))),
        done ? h('button', { class: 'primary', onclick: () => {
          const first = items.find((i) => i.contractId);
          back();
          if (first?.contractId && items.filter((i) => i.contractId).length === 1) navigate(contractPage(first.contractId));
        } }, 'Fertig') : null,
        h('p', { class: 'caption pad' }, 'Die PDFs werden nur auf diesem iPhone gelesen und verschlüsselt gespeichert.'));
    },
  };
}

/** Text einfügen (z. B. per Live Text aus einem Foto oder Papierbrief kopiert). */
export function pastePage(): Page {
  let text = '';
  let error = '';
  return {
    id: 'paste', title: 'Text einfügen',
    render() {
      const area = h('textarea', { class: 'text', rows: 14, placeholder: 'Text des Schreibens hier einfügen …', oninput: (e: Event) => { text = (e.target as HTMLTextAreaElement).value; } }) as HTMLTextAreaElement;
      area.value = text;
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Für Papierbriefe und Fotos'),
          h('ol', { class: 'small' },
            h('li', null, 'Brief mit der Kamera oder in „Fotos“ öffnen.'),
            h('li', null, 'Auf das Live-Text-Symbol tippen, „Alle auswählen“ → „Kopieren“.'),
            h('li', null, 'Hier einfügen und „Auswerten“ tippen.'))),
        field('Text', area),
        error ? banner('warn', 'alert', h('p', { class: 'sub' }, error)) : null,
        h('button', { class: 'primary', onclick: async () => {
          if (text.trim().length < 40) { error = 'Bitte den vollständigen Text des Schreibens einfügen.'; refresh(); return; }
          const parsed = parseDocument(text, today());
          const r = await store.addDocument(parsed, text, {});
          back();
          navigate(contractPage(r.contract.id));
        } }, 'Auswerten'));
    },
  };
}
