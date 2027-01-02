// Reiter „Daten“: Austausch zwischen den iPhones, Datenschutz, Quellen, Löschen.
import { formatDE, todayISO } from '../../core/dates';
import { h, icon } from '../dom';
import { DEFAULT_BACKUP_DAYS, message, store } from '../store';
import { platformAuthenticatorAvailable } from '../../shared/vault';
import { exportTable, handOff, uploadTable } from './common';
import { termsDataSections } from './terms';
import { Page, card, externalUI, field, navRow, navigate, pickFiles, refresh, section, selectInput } from '../ui';
import { isPersisted, persistenceText } from '../../shared/persist';
import { device, setupProblem } from '../../shared/device';

let onWiped: () => void = () => {};
export function setOnWiped(fn: () => void) { onWiped = fn; }

export const dataPage = (): Page => ({
  id: 'data', title: 'Daten', large: true,
  render() {
    const files = store.documents.filter((d) => d.hasFile).length;
    const days = store.daysSinceBackup();
    return h('div', { class: 'page stack' },
      section('Zwischen den iPhones austauschen',
        navRow([icon('sync', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Austausch per AirDrop'),
          h('div', { class: 'caption' }, store.prefs.lastExchange ? `Zuletzt empfangen am ${formatDE(todayISO(new Date(store.prefs.lastExchange)))}` : 'Verschlüsselte Datei senden oder empfangen'))], () => navigate(exchangePage()))),
      section('Sicherung',
        navRow([icon('archive', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Jetzt sichern'),
          h('div', { class: `caption ${store.backupDue() ? 'warn-text' : ''}` }, days === null ? 'Noch keine Sicherung erstellt' : `Letzte Sicherung ${days === 0 ? 'heute' : `vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}`} (${formatDE(todayISO(new Date(store.prefs.lastBackup!)))})`))], () => navigate(exchangePage())),
        h('label', { class: 'field inline' }, h('span', { class: 'field-label grow' }, 'Erinnern nach'),
          selectInput([{ value: '14', label: '2 Wochen' }, { value: '30', label: '4 Wochen' }, { value: '60', label: '2 Monaten' }, { value: '90', label: '3 Monaten' }, { value: '0', label: 'nie' }],
            String(store.prefs.backupDays ?? DEFAULT_BACKUP_DAYS), (v) => { void store.setPrefs({ backupDays: Number(v) }); })),
        h('div', { class: 'row caption' }, 'Eine Sicherung ist die verschlüsselte Austauschdatei: per AirDrop ans andere iPhone senden (dann hat es eine vollständige Kopie) oder über „In Dateien sichern“ ablegen.')),
      section('Excel-Datei (Datenbank)',
        navRow([icon('archive', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Als Excel-Datei sichern'),
          h('div', { class: 'caption' }, store.prefs.lastExcelSync ? `Zuletzt abgeglichen am ${formatDE(todayISO(new Date(store.prefs.lastExcelSync)))}` : 'Alle Verträge im Aufbau der Import-Tabelle'))], exportTable),
        navRow([icon('doc', 'icon accent'), h('span', { class: 'row-label' }, 'Tabelle übernehmen (Excel/CSV)')], uploadTable),
        h('div', { class: 'row caption' }, 'Die Excel-Datei in Google Drive bleibt die Datenbank: Nach Änderungen in der App hier sichern und in Drive die alte Datei ersetzen; nach Änderungen in Excel die Datei übernehmen. Immer nur an einer Stelle ändern.')),
      section('An andere Apps weitergeben',
        navRow([icon('share', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'An den Notfallordner'),
          h('div', { class: 'caption' }, 'Versicherer, Nummern und Schaden-Hotlines'))], () => handOff('notfall')),
        navRow([icon('share', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'An die Fristen-App'),
          h('div', { class: 'caption' }, 'Kündigungsfristen und laufende Sonderkündigungen'))], () => handOff('fristen')),
        h('div', { class: 'row caption' }, 'Erstellt eine Excel-Datei: „In Dateien sichern“ wählen, dann in der anderen App unter „Daten → Excel-Datei übernehmen“ öffnen. Dort werden nur Einträge aus dieser App ergänzt oder aktualisiert – nichts anderes wird geändert. Nach Änderungen hier einfach erneut weitergeben.')),
      securitySection(),
      section(`Gespeichert auf ${device.diesem}`,
        h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Verträge'), h('span', { class: 'row-value' }, String(store.contracts.length))),
        h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Dokumente'), h('span', { class: 'row-value' }, String(store.documents.length))),
        h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'davon mit Original-PDF'), h('span', { class: 'row-value' }, String(files)))),
      ...termsDataSections(),
      section(null, navRow([icon('info', 'icon accent'), h('span', { class: 'row-label' }, 'Hinweise, Datenschutz & Haftung')], () => navigate(infoPage()))),
      h('button', { class: 'secondary danger', onclick: wipeAll }, icon('trash'), ` Alle Daten von ${device.diesem} löschen`));
  },
});

// ---------- Austausch ----------

export function exchangePage(): Page {
  let pw = store.prefs.exchangePassword ?? '';
  let remember = !!store.prefs.exchangePassword;
  let busy = false, info = '', error = '';
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    busy = true; refresh();
    try {
      await store.rememberExchangePassword(remember ? pw : undefined);
      await fn();
    } catch (e) { error = message(e); }
    busy = false; refresh();
  };

  // Teilen geht in Safari nur direkt nach einem Tipp. Dauert das Verschlüsseln zu lange, ist die Datei danach fertig
  // und ein zweiter Tipp teilt sie sofort.
  let ready: File | undefined;
  const share = async (file: File) => {
    externalUI.since = Date.now();
    try { await navigator.share({ files: [file], title: 'Versicherungen – Austausch' }); ready = undefined; await store.markBackedUp(); info = 'Datei gesendet bzw. gesichert. Auf dem anderen iPhone in der Versicherungs-App unter „Daten → Austausch“ empfangen.'; }
    catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') { ready = file; info = 'Die Datei ist fertig verschlüsselt. Bitte noch einmal auf „Datei senden“ tippen.'; }
      else if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    } finally { externalUI.since = 0; }
  };
  const send = () => {
    if (ready && !busy) { const f = ready; error = ''; void share(f).then(refresh, (e) => { error = message(e); refresh(); }); return; }
    return run(async () => {
      const text = await store.exportExchange(pw);
      const name = `versicherungen-${todayISO()}.json`;
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await share(file);
      else {
        const url = URL.createObjectURL(file);
        const a = h('a', { href: url, download: name }) as HTMLAnchorElement;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        await store.markBackedUp();
        info = 'Datei wurde gespeichert.';
      }
    });
  };

  // Die Dateiauswahl muss sofort im Tipp geöffnet werden: Nach einem „await“ ignoriert Safari das Öffnen,
  // dann passierte nichts und die Knöpfe blieben grau. Deshalb erst auswählen, danach Passwort merken und einlesen.
  const receive = () => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    // Ohne Typ-Filter: iOS graut .json-Dateien aus „Dateien“ sonst je nach Herkunft aus
    void pickFiles('').then(([file]) => {
      if (!file) return;
      return run(async () => {
        const text = await file.text();
        if (!/^\s*\{/.test(text)) throw new Error(`„${file.name}“ ist keine Austausch-Datei der Versicherungs-App. Bitte die per AirDrop empfangene Datei „versicherungen-….json“ wählen.`);
        const stats = await store.importExchange(text, pw);
        const parts = [stats.added ? `${stats.added} neu` : '', stats.updated ? `${stats.updated} aktualisiert` : '', stats.deleted ? `${stats.deleted} gelöscht` : '', stats.terms ? 'private Bedingungen' : ''].filter(Boolean);
        info = parts.length ? `Übernommen: ${parts.join(', ')}.` : 'Alles war schon auf dem neuesten Stand.';
        if (stats.termsFailed) info += ' Die privaten Bedingungen des anderen Geräts konnten nicht gelesen werden. Bitte die App auf beiden Geräten aktualisieren.';
        info += ' Die Datei kann jetzt in der Dateien-App gelöscht werden.';
      });
    });
  };

  return {
    id: 'exchange', title: 'Austausch',
    render() {
      const pwInput = h('input', { type: 'password', class: 'text', value: pw, placeholder: 'Austausch-Passwort (mind. 8 Zeichen)', autocomplete: 'off',
        oninput: (e: Event) => { pw = (e.target as HTMLInputElement).value; ready = undefined; } });
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'So bleiben beide iPhones auf demselben Stand'),
          h('ol', { class: 'small' },
            h('li', null, 'Einmal gemeinsam ein Austausch-Passwort festlegen und auf beiden iPhones gleich eintragen.'),
            h('li', null, 'Wer neue Dokumente hochgeladen hat: „Datei senden“ → AirDrop → anderes iPhone.'),
            h('li', null, 'Auf dem anderen iPhone die Datei sichern („In Dateien sichern“), dann hier „Datei empfangen“.')),
          h('p', { class: 'caption' }, 'Beide Stände werden zusammengeführt – nichts wird überschrieben, nur Neueres übernommen. Auch Löschungen werden übertragen.')),
        card(h('div', { class: 'form' }, field('Austausch-Passwort', pwInput),
          h('label', { class: 'row plain toggle-row' }, h('span', { class: 'grow' }, `Auf ${device.diesem} merken (verschlüsselt)`),
            h('input', { type: 'checkbox', class: 'toggle', checked: remember, onchange: (e: Event) => { remember = (e.target as HTMLInputElement).checked; } })))),
        error ? h('p', { class: 'error' }, error) : null,
        info ? h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('p', { class: 'sub' }, info)) : null,
        h('button', { class: 'primary', disabled: busy || !store.contracts.length, onclick: send }, icon('share'), busy ? ' Bitte warten …' : ' Datei senden'),
        h('button', { class: 'secondary', disabled: busy, onclick: receive }, icon('download'), ' Datei empfangen'),
        card(h('div', { class: 'card-title' }, 'Datenschutz beim Austausch'),
          h('ul', { class: 'small' },
            h('li', null, 'Die Datei ist mit AES-256 verschlüsselt; ohne das Austausch-Passwort ist sie nicht lesbar.'),
            h('li', null, 'AirDrop überträgt direkt von iPhone zu iPhone, ohne Server.'),
            h('li', null, 'Bitte nicht per E-Mail oder Cloud verschicken und die Datei nach dem Empfang löschen.'),
            h('li', null, 'Die Datei eignet sich auch als Sicherung (z. B. auf einem USB-Stick) – sie ist nur mit dem Passwort lesbar.'))));
    },
  };
}

// ---------- Datenschutz ----------

function securitySection(): HTMLElement {
  const body = h('div', { class: 'group-body' },
    h('div', { class: 'row plain' }, icon('phone', 'icon accent'), `Daten nur auf ${device.diesem}, verschlüsselt (AES-256)`),
    h('div', { class: 'row plain' }, icon('wifioff', 'icon accent'), 'Kein Netzwerkzugriff, keine Cloud, kein Tracking'));
  void store.vault.methods().then(async (m) => {
    body.append(h('div', { class: 'row plain' }, icon(device.icon, 'icon accent'), `Sperre bei jedem Öffnen: ${[m.passkey ? device.bio : '', m.password ? 'Passwort' : ''].filter(Boolean).join(' oder ')}`));
    body.append(h('div', { class: 'row caption' }, persistenceText(await isPersisted())));
    if (!m.password) body.append(h('button', { class: 'row link', onclick: addPassword }, icon('key', 'icon accent'), ` Zusätzlich ein Passwort festlegen (falls ${device.bio} nicht geht)`));
    if (!m.passkey && await platformAuthenticatorAvailable()) {
      body.append(h('button', { class: 'row link', onclick: async () => {
        try { await store.vault.setUpWithPasskey(); alert(`${device.bio} ist eingerichtet.`); refresh(); }
        catch (e) { alert(setupProblem(e, true) ?? `${device.bio} konnte nicht eingerichtet werden.`); }
      } }, icon(device.icon, 'icon accent'), ` ${device.bio} einrichten`));
    }
  });
  return h('section', { class: 'group' }, h('h2', { class: 'group-title' }, 'Datenschutz'), body);
}

async function addPassword() {
  const pw = prompt('Neues Passwort (mind. 8 Zeichen):');
  if (!pw) return;
  if (pw.length < 8) { alert('Das Passwort muss mindestens 8 Zeichen haben.'); return; }
  if (prompt('Passwort wiederholen:') !== pw) { alert('Die Passwörter stimmen nicht überein.'); return; }
  await store.vault.setUpWithPassword(pw);
  alert('Passwort ist eingerichtet.');
  refresh();
}

async function wipeAll() {
  if (!confirm(`Alle Daten von ${device.diesem} löschen?\n\nVerträge, Dokumente, Original-PDFs und die Schlüssel werden entfernt. Das andere iPhone ist davon nicht betroffen.`)) return;
  if (!confirm('Wirklich alles löschen? Das lässt sich nicht rückgängig machen.')) return;
  await store.wipe();
  onWiped();
}

// ---------- Hinweise ----------

const infoPage = (): Page => ({
  id: 'info', title: 'Hinweise',
  render() {
    const p = (t: string) => h('p', { class: 'sub' }, t);
    return h('div', { class: 'page stack prose' },
      card(h('h4', null, 'Keine Rechts- oder Versicherungsberatung'), p('Die App fasst die öffentlich abrufbaren Bedingungen der Versicherer vereinfacht zusammen und liest Ihre Dokumente automatisch aus. Rechtlich maßgeblich sind allein Ihr Versicherungsschein und die dort genannten Bedingungen. Melden Sie einen Schadenfall immer beim Versicherer und warten Sie die Deckungszusage ab.')),
      card(h('h4', null, 'Woher die Bedingungen kommen'), p('Die Leistungsbeschreibungen stehen in der Bedingungsdatei und fassen Bedingungswerke und Leistungsübersichten der Versicherer zusammen (Quellen auf jeder Vertragsseite unten). Die App lädt selbst nichts aus dem Internet. Bedingungen kommen aus einer privaten Bedingungsdatei oder als PDF, das Sie selbst laden. Eigene PDFs durchsucht die App nur; ob etwas versichert ist, leitet sie daraus nicht ab.')),
      card(h('h4', null, 'Automatische Erkennung'), p('Versicherungsnummer, Beiträge, Zeitraum, Abbuchung, Beitragsanpassung und beruflicher Anteil werden aus dem Text der PDFs gelesen. Bitte die erkannten Angaben bei wichtigen Entscheidungen mit dem Original vergleichen („Original ansehen“). Eingescannte PDFs ohne Text lassen sich über Live Text und „Text einfügen“ übernehmen.')),
      card(h('h4', null, 'Fristen'), p('Kündigungsfristen werden aus dem Versicherungszeitraum und den Bedingungen berechnet. Bei der Sonderkündigung nach einer Beitragserhöhung zählt der Zugang des Schreibens – die App rechnet vorsichtig mit dem Briefdatum.')),
      card(h('h4', null, 'Datenschutz'), p(`Alle Daten liegen verschlüsselt (AES-256-GCM) nur auf ${device.diesem}. Die App hat keinerlei Netzwerkzugriff (per Content-Security-Policy gesperrt), keine Analyse-Tools und keinen Server. PDFs werden auf dem Gerät gelesen (pdf.js, mitgeliefert). Entsperrt wird mit ${device.bio} (Passkey) oder Passwort. Beim Verlassen der App wird sofort gesperrt.`),
        p('Links zu Bedingungen, Telefonnummern und E-Mail-Adressen öffnen Safari bzw. Telefon oder Mail. „Bedingungen im Internet suchen“ öffnet Google; dabei gehen Versicherer und Produktname an Google. Ein Mail-Entwurf enthält die Angaben zum Schaden und wird erst in Mail von Ihnen verschickt.'),
        p('Wird das App-Symbol vom Home-Bildschirm gelöscht, sind die Daten weg. Deshalb regelmäßig mit dem anderen iPhone austauschen – dann hat jedes iPhone eine vollständige Kopie.')));
  },
});
