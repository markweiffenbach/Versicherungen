// Werkzeuge: Reise-Check, Schadenfall-Assistent, Fristen in den Kalender, Lücken-Check, Steuer-Übersicht.
import { type ClaimCase, type ClaimMail, type ClaimTarget, claimMail, claimPlan, claimTopics } from '../../core/claim';
import { formatDE, todayISO } from '../../core/dates';
import { money } from '../../core/deadlines';
import { products } from '../../core/catalog';
import { type Gap, PROFILE_QUESTIONS, type Profile, findGaps } from '../../core/gaps';
import { type CalEvent, buildIcs } from '../../core/ics';
import type { Contract } from '../../core/model';
import { type TaxCategory, taxSummary, taxText } from '../../core/tax';
import { REGIONS, type Trip, type TripTopic, tripCheck } from '../../core/trip';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, badge, banner, card, dateInput, empty, externalLink, externalUI, field, flash, navRow, navigate, refresh, section, selectInput, textInput, today, twoLine, verdictBadge } from '../ui';
import { contractTitle, deadlinesOf } from './common';
import { benefitPage, contractPage } from './contracts';
import { printPage } from './print';
import { device } from '../../shared/device';

export function toolsSection(): HTMLElement {
  const item = (ic: string, title: string, sub: string, page: () => Page) =>
    navRow([icon(ic, 'icon accent'), twoLine(title, sub)], () => navigate(page()));
  return section('Werkzeuge',
    item('plane', 'Reise-Check', 'Was gilt auf der nächsten Reise?', tripPage),
    item('alert', 'Schadenfall-Assistent', 'Wo zuerst melden, was tun, Mail-Entwurf', claimStartPage),
    item('calendar', 'Fristen in den Kalender', 'Kündigungsfristen mit Erinnerung', calendarPage),
    item('search', 'Lücken-Check', 'Was fehlt, was ist nicht versichert?', gapsPage),
    item('euro', 'Steuer-Übersicht', 'Was gehört in die Steuererklärung?', taxPage),
    item('printer', 'Übersicht drucken', 'Alles Wichtige auf zwei Seiten, auch als PDF', printPage));
}

const toggleRow = (label: string, checked: boolean, onchange: (v: boolean) => void, hint?: string) =>
  h('label', { class: 'row plain toggle-row' }, h('span', { class: 'grow' }, label, hint ? h('div', { class: 'caption' }, hint) : null),
    h('input', { type: 'checkbox', class: 'toggle', checked, onchange: (e: Event) => onchange((e.target as HTMLInputElement).checked) }));

// ---------- Reise-Check ----------

const payers = () => [...products().flatMap((p) => (p.trip?.payer ? [{ value: p.trip.payer.id, label: p.trip.payer.label }] : [])), { value: 'andere', label: 'anders (Überweisung, andere Karte)' }];

export function tripPage(): Page {
  const PAYERS = payers();
  const t: Trip = { region: 'europa', flight: true, cruise: false, ownCar: false, rentalCar: false, paidWith: PAYERS[0].value, rentalPaidWith: PAYERS[0].value, ...store.prefs.trip };
  // Gespeicherte Auswahl, die es nicht mehr gibt (z. B. private Bedingungen entfernt)
  for (const k of ['paidWith', 'rentalPaidWith'] as const) if (!PAYERS.some((p) => p.value === t[k])) t[k] = 'andere';
  return {
    id: 'trip', title: 'Reise-Check',
    render() {
      const out = h('div', { class: 'stack' });
      const draw = () => { out.replaceChildren(...tripResult(t)); void store.setPrefs({ trip: { ...t } }); };
      const set = <K extends keyof Trip>(k: K, v: Trip[K], redraw = false) => { t[k] = v; if (redraw) form.replaceWith(form = buildForm()); draw(); };
      const buildForm = () => card(h('div', { class: 'form' },
        field('Reiseziel', selectInput(REGIONS.map((r) => ({ value: r.id, label: r.name })), t.region, (v) => set('region', v as Trip['region']))),
        h('div', { class: 'two-col' }, field('Hinreise', dateInput(t.from, (v) => set('from', v))), field('Rückreise', dateInput(t.to, (v) => set('to', v)))),
        field('Reise bezahlt mit', selectInput(PAYERS, t.paidWith, (v) => set('paidWith', v as Trip['paidWith'])), 'Flug, Schiff, Hotel oder Pauschalreise'),
        toggleRow('Flug', t.flight, (v) => set('flight', v)),
        toggleRow('Kreuzfahrt', t.cruise, (v) => set('cruise', v)),
        toggleRow('Mietwagen', t.rentalCar, (v) => set('rentalCar', v, true)),
        t.rentalCar ? field('Mietwagen bezahlt mit', selectInput(PAYERS, t.rentalPaidWith, (v) => set('rentalPaidWith', v as Trip['rentalPaidWith']))) : null,
        toggleRow('Mit dem eigenen Auto', t.ownCar, (v) => set('ownCar', v)),
        toggleRow('Jemand reist mit, der 80 oder älter ist', !!t.over80, (v) => set('over80', v))));
      let form = buildForm();
      draw();
      return h('div', { class: 'page stack' }, form, out,
        h('p', { class: 'caption pad' }, 'Vereinfachte Einschätzung nach den hinterlegten Bedingungen der Verträge in dieser App. Eigene Kranken- oder Reiseversicherungen außerhalb der App können zusätzlich leisten.'));
    },
  };
}

const STATUS: Record<TripTopic['status'], [Parameters<typeof badge>[0], string, string]> = {
  ok: ['st-good', 'checkCircle', 'abgesichert'], bedingt: ['st-warn', 'info', 'mit Einschränkung'], luecke: ['st-bad', 'close', 'nicht abgesichert'],
};

function tripResult(t: Trip): HTMLElement[] {
  const r = tripCheck(store.contracts, (id) => store.docsOf(id), t);
  const gaps = r.topics.filter((x) => x.status === 'luecke');
  const cond = r.topics.filter((x) => x.status === 'bedingt');
  return [
    gaps.length ? banner('bad', 'alert', h('div', { class: 'headline small' }, `Nicht abgesichert: ${gaps.map((g) => g.topic.name).join(', ')}`),
        cond.length ? h('p', { class: 'sub' }, `Mit Einschränkung: ${cond.map((c) => c.topic.name).join(', ')}`) : h('p', { class: 'sub' }, 'Siehe Hinweise unten.'))
      : cond.length ? banner('warn', 'info', h('div', { class: 'headline small' }, `${r.days ? `${r.days} Tage – ` : ''}teilweise abgesichert`), h('p', { class: 'sub' }, `Mit Einschränkung: ${cond.map((c) => c.topic.name).join(', ')}. Was genau fehlt, steht unten.`))
      : banner('ok', 'checkCircle', h('div', { class: 'headline small' }, r.days ? `${r.days} Tage – alle wichtigen Bereiche abgedeckt` : 'Alle wichtigen Bereiche abgedeckt')),
    r.tips.length ? card(h('div', { class: 'card-title' }, 'Vor der Reise'), h('ul', { class: 'small' }, ...r.tips.map((x) => h('li', null, x)))) : null,
    ...r.topics.map((x) => section(x.topic.name,
      h('div', { class: 'row column' }, h('div', { class: 'kv-line' }, h('span', { class: 'caption' }, x.topic.about), badge(...STATUS[x.status]))),
      ...x.entries.map((e) => navRow([h('div', { class: 'grow' },
        h('div', { class: 'row-title' }, contractTitle(e.entry.contract)),
        h('div', { class: 'caption' }, e.entry.benefit.title + (e.entry.limit && !['ja', 'nein'].includes(e.entry.limit) ? ` · ${e.entry.limit}` : '')),
        e.why ? h('div', { class: 'caption warn-text' }, e.why) : e.entry.benefit.rank ? h('div', { class: 'caption' }, e.entry.benefit.rank) : null),
      e.applies ? verdictBadge(e.why ? 'teilweise' : e.entry.verdict) : verdictBadge('nein', 'greift nicht')], () => navigate(benefitPage(e.entry.contract.id, e.entry.benefit.id)))),
      ...(x.topic.id === 'reiseunfall' || x.topic.id === 'auslandskranken' ? r.extra.filter((e) => (x.topic.id === 'reiseunfall') === (e.contract.line === 'unfall')).map((e) =>
        h('div', { class: 'row column' }, h('div', { class: 'row-title' }, contractTitle(e.contract)), h('div', { class: 'caption' }, e.text))) : []),
      !x.entries.length && !(x.topic.id === 'reiseunfall' && r.extra.some((e) => e.contract.line === 'unfall')) ? h('div', { class: 'row' }, h('span', { class: 'caption' }, 'Kein Vertrag in der App deckt das ab.')) : null,
      h('details', { class: 'more' }, h('summary', { class: 'row link' }, icon('info', 'icon accent'), ' Worauf achten?'), h('div', { class: 'row column' }, h('p', { class: 'small' }, x.topic.advice))))),
    h('button', { class: 'secondary', onclick: () => navigate(claimStartPage()) }, icon('alert'), ' Schaden auf der Reise? – Schadenfall-Assistent'),
  ].filter((x): x is HTMLElement => !!x);
}

// ---------- Schadenfall-Assistent ----------

export function claimStartPage(): Page {
  return {
    id: 'claim-start', title: 'Schadenfall',
    render() {
      const docsOf = (id: string) => store.docsOf(id);
      const topics = claimTopics(store.contracts, docsOf);
      if (!store.contracts.length) return h('div', { class: 'page' }, empty('Noch keine Verträge in der App.'));
      return h('div', { class: 'page stack' },
        card(h('p', { class: 'sub' }, 'Wählen Sie, was passiert ist. Die App zeigt, wo Sie zuerst melden, was sofort zu tun ist, welche Unterlagen gebraucht werden – und erstellt einen Mail-Entwurf.')),
        topics.length ? section('Was ist passiert?', ...topics.map(({ topic, contracts }) => navRow([icon(topic.icon, 'icon accent'),
          twoLine(topic.name, contracts > 1 ? `${contracts} Verträge zahlen hier` : topic.about)], () => navigate(claimPage({ kind: 'topic', topicId: topic.id }))))) : null,
        section('Schaden zu einem Vertrag', ...store.contracts.map((c) => navRow([icon('shield', 'icon accent'), twoLine(contractTitle(c), c.number !== 'ohne Nummer' ? `Nr. ${c.number}` : '')],
          () => navigate(claimPage({ kind: 'contract', contractId: c.id }))))));
    },
  };
}

export function claimPage(cs: ClaimCase): Page {
  const mail: ClaimMail = { date: today(), what: '' };
  const done = new Set<string>();
  let targetIdx = 0;
  return {
    id: 'claim-' + (cs.kind === 'topic' ? cs.topicId : cs.contractId), title: 'Schadenfall',
    render() {
      const plan = claimPlan(cs, store.contracts, (id) => store.docsOf(id));
      if (!plan) return h('div', { class: 'page' }, empty('Nicht gefunden.'));
      if (!plan.targets.length) return h('div', { class: 'page stack' }, banner('bad', 'alert', h('div', { class: 'headline small' }, `${plan.title}: kein Vertrag zahlt`)), plan.intro ? card(h('p', { class: 'small' }, plan.intro)) : null);
      const target = () => plan.targets[Math.min(targetIdx, plan.targets.length - 1)];
      mail.name ??= target().contract.holder;
      const contactRow = (k: { label: string; value: string; href?: string }) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, k.label), k.href ? externalLink(k.href, k.value) : h('span', { class: 'row-value' }, k.value));
      return h('div', { class: 'page stack' },
        h('h2', { class: 'pad' }, plan.title),
        plan.intro ? card(h('div', { class: 'card-title' }, 'Wer zahlt zuerst?'), h('p', { class: 'small' }, plan.intro)) : null,
        section(plan.targets.length > 1 ? 'Wo melden – in dieser Reihenfolge' : 'Wo melden',
          ...plan.targets.flatMap((t, i) => [
            h('div', { class: 'row column' },
              h('div', { class: 'kv-line' }, h('span', { class: 'row-title' }, `${plan.targets.length > 1 ? `${i + 1}. ` : ''}${contractTitle(t.contract)}`), t.entry ? verdictBadge(t.entry.verdict) : null),
              h('div', { class: 'caption' }, t.role + (t.entry ? ` · ${t.entry.benefit.title}${t.entry.limit && !['ja', 'nein'].includes(t.entry.limit) ? ` (${t.entry.limit})` : ''}` : '')),
              t.note ? h('div', { class: 'caption warn-text' }, t.note) : null,
              t.entry?.benefit.condition ? h('div', { class: 'caption warn-text' }, t.entry.benefit.condition) : null,
              h('div', { class: 'caption' }, h('strong', null, 'Frist: '), t.deadline),
              t.contract.number !== 'ohne Nummer' ? h('div', { class: 'caption' }, `Versicherungsnummer: ${t.contract.number}`) : null,
              !t.product && t.contract.note ? h('div', { class: 'caption' }, t.contract.note) : null),
            ...t.contacts.filter((k) => k.href).slice(0, 3).map(contactRow),
          ])),
        plan.steps.length ? section('Jetzt tun', ...plan.steps.map((s) => h('div', { class: 'row column' }, h('div', { class: 'row-title' }, s.title), h('div', { class: 'small' }, s.text)))) : null,
        plan.documents.length ? section('Unterlagen sammeln', ...plan.documents.map((d) => toggleRow(d, done.has(d), (v) => { if (v) done.add(d); else done.delete(d); }))) : null,
        mailCard(plan.targets, plan.documents, target, (i) => { targetIdx = i; }, mail),
        h('button', { class: 'secondary', onclick: () => navigate(contractPage(target().contract.id)) }, icon('shield'), ' Zum Vertrag'));
    },
  };
}

function mailCard(targets: ClaimTarget[], documents: string[], target: () => ClaimTarget, setTarget: (i: number) => void, m: ClaimMail): HTMLElement {
  const what = h('textarea', { class: 'text', rows: 5, placeholder: 'Was ist passiert? Wann, wo, wie – in eigenen Worten.', oninput: (e: Event) => { m.what = (e.target as HTMLTextAreaElement).value; } }) as HTMLTextAreaElement;
  what.value = m.what;
  const open = () => {
    const x = claimMail(target(), m, documents);
    externalUI.since = Date.now();
    location.href = x.href;
  };
  const copy = async () => {
    const x = claimMail(target(), m, documents);
    try { await navigator.clipboard.writeText(`${x.subject}\n\n${x.body}`); flash('Text kopiert'); } catch { alert('Kopieren nicht möglich.'); }
  };
  return section('Schaden melden – Mail-Entwurf', h('div', { class: 'row column form' },
    targets.length > 1 ? field('An', selectInput(targets.map((t, i) => ({ value: String(i), label: contractTitle(t.contract) })), String(targets.indexOf(target())), (v) => setTarget(Number(v)))) : null,
    field('Schadentag', dateInput(m.date, (v) => { m.date = v; })),
    field('Ort', textInput(m.place, (v) => { m.place = v; }, { placeholder: 'z. B. Flughafen Palma, Hotel …' })),
    field('Was ist passiert?', what),
    field('Geschätzte Höhe', textInput(m.amount, (v) => { m.amount = v; }, { placeholder: 'z. B. 450 €' })),
    field('Absender', textInput(m.name, (v) => { m.name = v; })),
    h('button', { class: 'primary', onclick: open }, icon('share'), ' Mail-Entwurf öffnen'),
    h('button', { class: 'secondary', onclick: copy }, icon('text'), ' Text kopieren (für Online-Formular)'),
    h('p', { class: 'caption' }, 'Der Entwurf öffnet sich in der Mail-App – Sie prüfen ihn, hängen Fotos und Belege an und senden selbst. Die App verschickt nichts.')));
}

// ---------- Fristen in den Kalender ----------

const REMIND: Record<string, number[]> = { kuendigung: [28, 7, 1], sonderkuendigung: [7, 3, 1], zahlung: [3], wartezeit: [0] };

export function calendarEvents(contracts: Contract[], kinds: Set<string>): CalEvent[] {
  return contracts.flatMap((c) => deadlinesOf(c).filter((d) => kinds.has(d.kind)).map((d) => ({
    uid: `${c.id}-${d.kind}-${d.date}@versicherungen`,
    date: d.date,
    title: `${d.kind === 'kuendigung' || d.kind === 'sonderkuendigung' ? 'Kündigungsfrist: ' : d.kind === 'zahlung' ? 'Abbuchung: ' : ''}${contractTitle(c)}`,
    description: `${d.title}${d.approx ? ' (ca.)' : ''}\n${d.text}${c.number !== 'ohne Nummer' ? `\nVersicherungsnummer: ${c.number}` : ''}`,
    remindDays: REMIND[d.kind] ?? [7],
  })));
}

export function calendarPage(): Page {
  const kinds = new Set(['kuendigung', 'sonderkuendigung', 'zahlung']);
  return {
    id: 'calendar', title: 'Fristen in den Kalender',
    render() {
      const file = () => new File([buildIcs(calendarEvents(store.contracts, kinds))], `versicherungen-fristen-${todayISO()}.ics`, { type: 'text/calendar' });
      const share = async () => {
        const f = file();
        if (navigator.canShare?.({ files: [f] })) {
          externalUI.since = Date.now();
          try { await navigator.share({ files: [f], title: 'Versicherungen – Fristen' }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) alert('Teilen nicht möglich.'); }
          finally { externalUI.since = 0; }
        } else download(f);
      };
      const list = h('div', { class: 'stack' });
      const redraw = () => list.replaceChildren(...calendarList(calendarEvents(store.contracts, kinds).sort((a, b) => a.date.localeCompare(b.date))));
      redraw();
      return h('div', { class: 'page stack' },
        card(h('p', { class: 'sub' }, 'Die App erstellt eine Kalenderdatei mit Ihren Fristen und Erinnerungen. Sie bleibt auf dem iPhone – kein Kalender-Abo, keine Cloud.')),
        section('Welche Termine?',
          toggleRow('Kündigungsfristen', kinds.has('kuendigung'), (v) => { v ? kinds.add('kuendigung') : kinds.delete('kuendigung'); redraw(); }, 'Erinnerung 4 Wochen, 1 Woche und 1 Tag vorher'),
          toggleRow('Sonderkündigung nach Beitragserhöhung', kinds.has('sonderkuendigung'), (v) => { v ? kinds.add('sonderkuendigung') : kinds.delete('sonderkuendigung'); redraw(); }, 'Erinnerung 1 Woche, 3 Tage und 1 Tag vorher'),
          toggleRow('Abbuchungen', kinds.has('zahlung'), (v) => { v ? kinds.add('zahlung') : kinds.delete('zahlung'); redraw(); }, 'Erinnerung 3 Tage vorher'),
          toggleRow('Ende von Wartezeiten', kinds.has('wartezeit'), (v) => { v ? kinds.add('wartezeit') : kinds.delete('wartezeit'); redraw(); })),
        list,
        h('button', { class: 'primary', onclick: share }, icon('calendar'), ' Kalenderdatei teilen'),
        h('button', { class: 'secondary', onclick: () => download(file()) }, icon('download'), ' Kalenderdatei öffnen'),
        card(h('div', { class: 'card-title' }, 'So kommen die Termine in den Kalender'),
          h('ol', { class: 'small' },
            h('li', null, '„Kalenderdatei teilen“ → „In Dateien sichern“.'),
            h('li', null, 'In der Dateien-App die Datei antippen → „Alle hinzufügen“ → Kalender wählen.'),
            h('li', null, 'Nach neuen Rechnungen oder Verträgen einfach erneut erstellen. Ältere Termine vorher im Kalender löschen, falls sie doppelt erscheinen.'))));
    },
  };
}

function calendarList(events: CalEvent[]): HTMLElement[] {
  if (!events.length) return [empty('Keine Termine – für die Fristen braucht die App den Ablauf (aus Rechnung, Versicherungsschein oder Tabelle).')];
  return [section(`${events.length} Termine`, ...events.map((e) => h('div', { class: 'row column' },
    h('div', { class: 'kv-line' }, h('span', { class: 'row-title' }, e.title), h('strong', null, formatDE(e.date))),
    h('div', { class: 'caption' }, e.description.split('\n')[0]))))];
}

function download(f: File) {
  const url = URL.createObjectURL(f);
  const a = h('a', { href: url, download: f.name }) as HTMLAnchorElement;
  externalUI.since = Date.now();
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// ---------- Lücken-Check ----------

export function gapsPage(): Page {
  const pr: Profile = { ...store.prefs.profile };
  return {
    id: 'gaps', title: 'Lücken-Check',
    render() {
      const out = h('div', { class: 'stack' });
      const draw = () => { out.replaceChildren(...gapList(findGaps(store.contracts, (id) => store.docsOf(id), pr))); void store.setPrefs({ profile: { ...pr } }); };
      const val = (k: keyof Profile) => { const v = pr[k]; return typeof v === 'boolean' ? (v ? 'ja' : 'nein') : v; };
      const form = card(h('div', { class: 'card-title' }, 'Ihre Lebenslage'), h('div', { class: 'form' }, ...PROFILE_QUESTIONS.map((q) =>
        field(q.label, selectInput([{ value: '', label: 'bitte wählen' }, ...q.options.map(([value, label]) => ({ value, label }))], val(q.key) ?? '', (v) => {
          const r = pr as Record<string, unknown>;
          r[q.key] = v === '' ? undefined : v === 'ja' ? true : v === 'nein' ? false : v;
          draw();
        })))),
        h('p', { class: 'caption' }, `Bleibt nur auf ${device.diesem} und wird nicht ausgetauscht.`));
      draw();
      return h('div', { class: 'page stack' }, form, out,
        h('p', { class: 'caption pad' }, 'Hinweise nach allgemeinen Empfehlungen (z. B. der Verbraucherzentralen) und den hinterlegten Bedingungen – keine Beratung. Ob sich eine Versicherung lohnt, hängt von Ihrer Lage ab.'));
    },
  };
}

const GAP: Record<Gap['level'], [string, Parameters<typeof badge>[0], string]> = {
  wichtig: ['Wichtig', 'st-bad', 'alert'], pruefen: ['Prüfen', 'st-warn', 'info'], ok: ['In Ordnung', 'st-good', 'checkCircle'],
};

function gapList(gaps: Gap[]): HTMLElement[] {
  return (['wichtig', 'pruefen', 'ok'] as const).map((lvl) => {
    const list = gaps.filter((g) => g.level === lvl);
    if (!list.length) return null;
    return section(`${GAP[lvl][0]} (${list.length})`, ...list.map((g) => {
      const body = [h('div', { class: 'kv-line' }, h('span', { class: 'row-title' }, g.title), badge(GAP[lvl][1], GAP[lvl][2], GAP[lvl][0])),
        g.contract ? h('div', { class: 'caption' }, contractTitle(g.contract)) : null, h('div', { class: 'small' }, g.text)];
      return g.contract ? navRow([h('div', { class: 'grow' }, ...body)], () => navigate(contractPage(g.contract!.id))) : h('div', { class: 'row column' }, ...body);
    }));
  }).filter((x): x is HTMLElement => !!x);
}

// ---------- Steuer-Übersicht ----------

const CAT: Record<TaxCategory, [Parameters<typeof badge>[0], string]> = {
  werbungskosten: ['st-good', 'Werbungskosten'], vorsorge: ['st-plan', 'Vorsorge'], teils: ['st-warn', 'teilweise'], nein: ['st-neutral', 'nicht absetzbar'],
};

export function taxPage(): Page {
  const now = new Date();
  let year = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  return {
    id: 'tax', title: 'Steuer-Übersicht',
    render() {
      const sums = taxSummary(store.contracts, (id) => store.docsOf(id), year);
      const text = () => taxText(sums, contractTitle);
      const years = [now.getFullYear() - 1, now.getFullYear()];
      const share = async () => {
        if (navigator.share) { externalUI.since = Date.now(); try { await navigator.share({ title: `Versicherungen ${year} – Steuer`, text: text() }); } catch { /* abgebrochen */ } finally { externalUI.since = 0; } }
        else await copy();
      };
      const copy = async () => { try { await navigator.clipboard.writeText(text()); flash('Übersicht kopiert'); } catch { alert('Kopieren nicht möglich.'); } };
      return h('div', { class: 'page stack' },
        h('div', { class: 'segmented' }, ...years.map((y) => h('button', { class: y === year ? 'active' : '', onclick: () => { year = y; refresh(); } }, `Steuerjahr ${y}`))),
        ...sums.map((s) => section(s.holder,
          h('div', { class: 'tiles' },
            h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Werbungskosten'), h('div', { class: 'tile-value' }, money(s.werbungskosten)), h('div', { class: 'tile-detail' }, 'Anlage N')),
            h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Sonstige Vorsorge'), h('div', { class: 'tile-value' }, money(s.vorsorge)), h('div', { class: 'tile-detail' }, 'Anlage Vorsorgeaufwand'))),
          ...s.rows.map((r) => navRow([h('div', { class: 'grow' },
            h('div', { class: 'kv-line' }, h('span', { class: 'row-title' }, contractTitle(r.contract)), h('strong', null, money(r.paid))),
            h('div', { class: 'kv-line' }, h('span', { class: 'caption' }, r.estimated ? 'Jahresbeitrag geschätzt (keine Rechnung für dieses Jahr)' : 'laut Rechnung'), badge(CAT[r.category][0], 'euro', CAT[r.category][1])),
            r.werbungskosten ? h('div', { class: 'caption' }, `Werbungskosten: ${money(r.werbungskosten)}`) : null,
            r.vorsorge ? h('div', { class: 'caption' }, `Vorsorgeaufwand: ${money(r.vorsorge)}`) : null,
            h('div', { class: 'caption' }, r.note))], () => navigate(contractPage(r.contract.id)))))),
        h('button', { class: 'primary', onclick: share }, icon('share'), ' Übersicht teilen (z. B. an Steuerberater)'),
        h('button', { class: 'secondary', onclick: copy }, icon('text'), ' Als Text kopieren'),
        card(h('div', { class: 'card-title' }, 'Gut zu wissen'), h('ul', { class: 'small' },
          h('li', null, 'Sonstige Vorsorgeaufwendungen (Haftpflicht, Unfall, Risikoleben, BU) wirken sich nur aus, solange der Höchstbetrag von 1.900 € (Arbeitnehmer) bzw. 2.800 € je Person nicht schon durch Kranken- und Pflegeversicherung ausgeschöpft ist – eintragen schadet trotzdem nicht.'),
          h('li', null, 'Maßgeblich ist, wer den Vertrag abgeschlossen hat und zahlt (Versicherungsnehmer). Bei Zusammenveranlagung zählen beide.'),
          h('li', null, 'Vereinfachte Übersicht, keine Steuerberatung.'))));
    },
  };
}
