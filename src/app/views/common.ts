// Gemeinsame Helfer der Seiten: Vertragsname, Fristen, Hochladen von Dokumenten.
import { LINES, contractProduct } from '../../core/catalog';
import { formatDE } from '../../core/dates';
import { Deadline, contractDeadlines, currentAnnualPremium, money } from '../../core/deadlines';
import type { Contract } from '../../core/model';
import type { TableImportResult } from '../../core/tableimport';
import { h, icon } from '../dom';
import { readPdf } from '../pdf';
import { message, store } from '../store';
import { Page, back, badge, banner, card, field, flash, navRow, navigate, pickFiles, refresh, shareFile, today, twoLine } from '../ui';
import { XLSX_MIME } from '../../shared/xlsxwrite';
import { fristenSheets, handoffFile, notfallSheets } from '../../core/handoff';
import { contractPage } from './contracts';
import { device } from '../../shared/device';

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

/** Verträge aus einer Tabelle (Excel aus Google Tabellen/Numbers, oder CSV) übernehmen. */
export async function uploadTable() {
  const [file] = await pickFiles('.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', false);
  if (!file) return;
  try {
    const { result: r, overwritten } = await store.planTable(new Uint8Array(await file.arrayBuffer()));
    if (overwritten.length) {
      const list = overwritten.map((c) => '• ' + contractTitle(c)).join('\n');
      const one = overwritten.length === 1;
      if (!confirm(`${one ? 'Dieser Vertrag wurde' : 'Diese Verträge wurden'} seit dem letzten Abgleich in der App geändert. Die Tabelle würde ${one ? 'ihn' : 'sie'} überschreiben:\n\n${list}\n\nTipp: Erst „Als Excel-Datei sichern“, dann in Excel ändern.\n\nTrotzdem übernehmen?`)) return;
    }
    await store.applyTable(r);
    navigate(tableResultPage(file.name, r));
  } catch (e) {
    alert('Die Tabelle konnte nicht gelesen werden: ' + message(e));
  }
}

/** Alle Verträge als Excel-Datei im Aufbau der Import-Tabelle sichern (z. B. in Google Drive, alte Datei ersetzen). */
export function exportTable() {
  try {
    const file = new File([store.exportExcel() as BlobPart], 'Versicherungen.xlsx', { type: XLSX_MIME });
    void shareFile(file, 'Versicherungen').then(async (r) => {
      if (r === 'cancelled') return;
      await store.markExcelSynced();
      flash('Excel-Datei erstellt');
    }, (e) => alert('Sichern nicht möglich: ' + message(e)));
  } catch (e) { alert('Excel-Datei konnte nicht erstellt werden: ' + message(e)); }
}

/** Verträge an den Notfallordner bzw. die Fristen-App weitergeben (Excel-Datei mit Blatt „Weitergabe“). */
export function handOff(target: 'notfall' | 'fristen') {
  try {
    const day = today();
    const sheets = target === 'notfall' ? notfallSheets(store.data!, day) : fristenSheets(store.data!, day);
    const name = target === 'notfall' ? 'Notfallordner' : 'Fristen';
    const file = new File([handoffFile(sheets) as BlobPart], `Versicherungen für ${name}.xlsx`, { type: XLSX_MIME });
    void shareFile(file, `Versicherungen für ${name}`).then((r) => {
      if (r !== 'cancelled') flash('Datei erstellt');
    }, (e) => alert('Weitergeben nicht möglich: ' + message(e)));
  } catch (e) { alert('Datei konnte nicht erstellt werden: ' + message(e)); }
}

function tableResultPage(name: string, r: TableImportResult): Page {
  const row = (c: Contract, state: string) => navRow([icon('checkCircle', 'icon green'), twoLine(contractTitle(c), `${state}${c.number !== 'ohne Nummer' ? ' · Nr. ' + c.number : ''}`)], () => navigate(contractPage(c.id)));
  return {
    id: 'table-result', title: 'Tabelle übernommen',
    render: () => h('div', { class: 'page stack' },
      card(h('h4', null, name), h('p', null, `${r.created.length} neu angelegt, ${r.updated.length} ergänzt${r.unchanged.length ? `, ${r.unchanged.length} unverändert` : ''}${r.skipped.length ? `, ${r.skipped.length} übersprungen` : ''}.`)),
      r.created.length || r.updated.length ? h('section', { class: 'group' }, h('div', { class: 'group-body' },
        ...r.created.map((c) => row(c, 'Neu')), ...r.updated.map((c) => row(c, 'Ergänzt')))) : null,
      r.skipped.length ? h('section', { class: 'group' }, h('div', { class: 'group-body' },
        ...r.skipped.map((s) => h('div', { class: 'nav-row top' }, icon('alert', 'icon orange'), h('div', { class: 'grow caption' }, `Zeile ${s.row}: ${s.reason}`))))) : null,
      h('button', { class: 'primary', onclick: () => back() }, 'Fertig'),
      h('p', { class: 'caption pad' }, 'Eine Zeile je Vertrag; die Spalten werden an ihrer Überschrift erkannt. Zeilen mit „nein“ in „Übernehmen“ werden ausgelassen. Angaben aus späteren Dokumenten (z. B. Rechnungen) haben Vorrang beim Beitrag.')),
  };
}

interface ImportItem { name: string; state: 'wait' | 'ok' | 'error' | 'empty'; text?: string; contractIds?: string[]; newContract?: boolean; replaced?: boolean; error?: string }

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
        const rs = await store.addText(text, { name: files[i].name, pages: pdf.pageCount, bytes });
        Object.assign(it, { state: 'ok', contractIds: rs.map((r) => r.contract.id), newContract: rs.some((r) => r.newContract), replaced: rs.every((r) => !!r.replaces) });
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
          const cs = (it.contractIds ?? []).map((id) => store.contract(id)).filter((c): c is Contract => !!c);
          const c = cs[0];
          return h('div', { class: 'nav-row top' },
            it.state === 'wait' ? h('span', { class: 'spinner' }) : icon(it.state === 'ok' ? 'checkCircle' : 'alert', `icon ${it.state === 'ok' ? 'green' : 'orange'}`),
            h('div', { class: 'grow' }, h('div', { class: 'row-title clamp' }, it.name),
              h('div', { class: 'caption' },
                it.state === 'wait' ? 'wird gelesen …'
                : it.state === 'ok' && cs.length > 1 ? `Vertragsübersicht: ${cs.length} Verträge übernommen – ${cs.map(contractTitle).join(', ')}`
                : it.state === 'ok' && c ? `${it.replaced ? 'Aktualisiert' : 'Neu'}: ${contractTitle(c)}${it.newContract ? ' (neuer Vertrag)' : ''}`
                : it.state === 'empty' ? 'Kein Text im PDF (eingescannt?). Tipp: Text mit Live Text kopieren und unter „Text einfügen“ übernehmen.'
                : it.error ?? '')));
        }))),
        done ? h('button', { class: 'primary', onclick: () => {
          const ids = items.flatMap((i) => i.contractIds ?? []);
          back();
          if (ids.length === 1) navigate(contractPage(ids[0]));
        } }, 'Fertig') : null,
        h('p', { class: 'caption pad' }, `Die PDFs werden nur auf ${device.diesem} gelesen und verschlüsselt gespeichert.`));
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
            h('li', null, 'Hier einfügen und „Auswerten“ tippen. Mehrere Seiten: nacheinander kopieren und untereinander einfügen.')),
          h('p', { class: 'caption' }, 'Eine Vertragsübersicht mit mehreren Verträgen wird automatisch auf die einzelnen Verträge aufgeteilt.')),
        field('Text', area),
        error ? banner('warn', 'alert', h('p', { class: 'sub' }, error)) : null,
        h('button', { class: 'primary', onclick: async () => {
          if (text.trim().length < 40) { error = 'Bitte den vollständigen Text des Schreibens einfügen.'; refresh(); return; }
          const rs = await store.addText(text, {});
          back();
          if (rs.length === 1) navigate(contractPage(rs[0].contract.id));
          else alert(`Vertragsübersicht: ${rs.length} Verträge übernommen bzw. ergänzt.`);
        } }, 'Auswerten'));
    },
  };
}
