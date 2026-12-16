// Gemeinsame Bausteine der Seiten: Navigation, Listen, Abzeichen, Formularfelder, Dateiauswahl.
import type { Verdict } from '../core/catalog';
import { todayISO } from '../core/dates';
import { h, icon } from './dom';

export interface Page { id: string; title: string; render: () => HTMLElement; large?: boolean; toolbar?: () => HTMLElement[] }

let pushFn: (p: Page) => void = () => {};
let popFn: () => void = () => {};
let refreshFn: () => void = () => {};
let tabFn: (t: string) => void = () => {};
export function setNavigator(push: (p: Page) => void, pop: () => void, refresh: () => void, tab: (t: string) => void) { pushFn = push; popFn = pop; refreshFn = refresh; tabFn = tab; }
export const navigate = (p: Page) => pushFn(p);
export const back = () => popFn();
export const refresh = () => refreshFn();
export const switchTab = (t: string) => tabFn(t);

export const today = () => todayISO();

type Kid = Node | string | null | false | undefined;
export function section(title: string | null, ...children: Kid[]): HTMLElement {
  return h('section', { class: 'group' }, title ? h('h3', { class: 'group-title' }, title) : null, h('div', { class: 'group-body' }, ...children));
}
export function card(...children: Kid[]): HTMLElement { return h('div', { class: 'card' }, ...children); }
export function row(label: string, value: string | Node, cls = ''): HTMLElement {
  return h('div', { class: 'row ' + cls }, h('span', { class: 'row-label' }, label), typeof value === 'string' ? h('span', { class: 'row-value' }, value) : value);
}
export function navRow(content: Kid[], onclick: () => void, cls = ''): HTMLElement {
  return h('button', { class: 'nav-row ' + cls, onclick }, ...content, icon('back', 'icon chevron'));
}
export function twoLine(title: string, sub?: string | Node | null): HTMLElement {
  return h('div', { class: 'grow' }, h('div', { class: 'row-title' }, title), sub ? h('div', { class: 'caption' }, sub) : null);
}
export function empty(text: string, ...extra: Kid[]): HTMLElement {
  return h('div', { class: 'empty' }, h('p', null, text), ...extra);
}
export function toolButton(name: string, label: string, onclick: () => void): HTMLElement {
  return h('button', { class: 'icon-button', 'aria-label': label, title: label, onclick }, icon(name));
}
export function banner(kind: 'ok' | 'warn' | 'bad' | 'info', iconName: string, ...children: Kid[]): HTMLElement {
  return h('div', { class: `banner ${kind}` }, icon(iconName, 'icon big'), h('div', { class: 'grow stack tight' }, ...children));
}

// ---------- Abzeichen ----------

const VERDICT: Record<Verdict, { cls: string; icon: string; text: string }> = {
  ja: { cls: 'st-good', icon: 'checkCircle', text: 'versichert' },
  teilweise: { cls: 'st-warn', icon: 'info', text: 'teilweise' },
  nein: { cls: 'st-bad', icon: 'close', text: 'nicht versichert' },
};
/** Abzeichen: Farbe immer zusammen mit Symbol und Text. */
export function verdictBadge(v: Verdict, text?: string): HTMLElement {
  const b = VERDICT[v];
  return h('span', { class: `badge ${b.cls}` }, icon(b.icon, 'icon tiny'), h('span', null, text ?? b.text));
}
export function badge(cls: 'st-good' | 'st-warn' | 'st-bad' | 'st-plan' | 'st-neutral', iconName: string, text: string): HTMLElement {
  return h('span', { class: `badge ${cls}` }, icon(iconName, 'icon tiny'), h('span', null, text));
}

// ---------- Formularfelder ----------

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'caption' }, hint) : null);
}
export function textInput(value: string | undefined, oninput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h('input', { type: 'text', class: 'text', value: value ?? '', oninput: (e: Event) => oninput((e.target as HTMLInputElement).value), ...attrs }) as HTMLInputElement;
}
export function dateInput(value: string | undefined, onchange: (v: string | undefined) => void): HTMLInputElement {
  return h('input', { type: 'date', class: 'date', value: value ?? '', max: '2100-12-31',
    onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; onchange(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined); } }) as HTMLInputElement;
}
export function selectInput(options: { value: string; label: string }[], value: string | undefined, onchange: (v: string) => void): HTMLSelectElement {
  const s = h('select', { class: 'select', onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) },
    ...options.map((o) => h('option', { value: o.value }, o.label))) as HTMLSelectElement;
  s.value = value ?? '';
  return s;
}

export function confirmDelete(what: string): boolean {
  return confirm(`${what} löschen?\n\nDas Löschen wird beim nächsten Austausch auch auf das andere iPhone übertragen.`);
}

// ---------- Auswahlmenü ----------

export function actionSheet(title: string, actions: { label: string; icon: string; run: () => void }[]) {
  const close = () => overlay.remove();
  const overlay = h('div', { class: 'modal-backdrop sheet', onclick: (e: Event) => { if (e.target === overlay) close(); } },
    h('div', { class: 'action-sheet' },
      h('div', { class: 'group-body' }, h('div', { class: 'sheet-title caption center' }, title),
        ...actions.map((a) => h('button', { class: 'row link', onclick: () => { close(); a.run(); } }, icon(a.icon, 'icon accent'), h('span', { class: 'row-label' }, a.label)))),
      h('button', { class: 'secondary strong', onclick: close }, 'Abbrechen')));
  document.body.append(overlay);
}

// ---------- Externe Dialoge (Dateiauswahl, Teilen, Links) ----------
// Während die Dateiauswahl, das Teilen-Menü oder ein geöffneter Link aktiv ist, soll die App nicht sperren.
export const externalUI = { since: 0 };
export const isExternalUIOpen = () => externalUI.since > 0 && Date.now() - externalUI.since < 180_000;

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, hidden: true }) as HTMLInputElement;
    const done = (f: File[]) => { externalUI.since = 0; input.remove(); resolve(f); };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    document.body.append(input);
    externalUI.since = Date.now();
    input.click();
  });
}

/** Link in Safari öffnen (Bedingungen, Telefon, Mail). Die App selbst lädt nichts aus dem Netz. */
export function externalLink(href: string, label: string | Node, cls = 'link-button'): HTMLElement {
  return h('a', { href, class: cls, target: href.startsWith('http') ? '_blank' : undefined, rel: 'noopener noreferrer',
    onclick: () => { if (!href.startsWith('http')) externalUI.since = Date.now(); } }, label);
}

export function flash(text: string) {
  document.querySelectorAll('.toast').forEach((e) => e.remove());
  const el = h('div', { class: 'toast', role: 'status' }, icon('check', 'icon'), text);
  document.body.append(el);
  setTimeout(() => el.remove(), 2200);
}

/** Datei über das Teilen-Menü weitergeben (AirDrop, „In Dateien sichern“), sonst herunterladen. */
export async function shareFile(file: File, title: string): Promise<'shared' | 'saved' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    externalUI.since = Date.now();
    try { await navigator.share({ files: [file], title }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'; throw e; }
    finally { externalUI.since = 0; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name }) as HTMLAnchorElement;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
