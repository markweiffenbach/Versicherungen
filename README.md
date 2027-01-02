# Versicherungen (PWA)

Web-App fürs iPhone, gebaut wie die Renten-App ([RetirementApp](https://github.com/markweiffenbach/RetirementApp)) und die
Gesundheits-App ([Gesundheit](https://github.com/markweiffenbach/Gesundheit)): Versicherungsdokumente als PDF hochladen – die App
erkennt Vertrag, Beitrag und Fristen und erklärt verständlich, was versichert ist.

| Reiter | Inhalt |
| --- | --- |
| **Übersicht** | Beiträge im Jahr/Monat, steuerlich absetzbarer Anteil, dringende Fristen (z. B. Sonderkündigung nach Beitragserhöhung), alle Verträge |
| **Verträge** | je Vertrag: Bausteine, Leistungen auf einen Blick mit Ampel „versichert / teilweise / nicht versichert“, Höchstbeträge, Wartezeiten, Beispiele und Ausschlüsse, Beitrag und Beitragsverlauf, Fristen, „Im Streitfall – so gehen Sie vor“, Kontakte, Quellen |
| **Versichert?** | Alltagssituationen durchsuchen („Vermieter“, „Kündigung“, „Scheidung“, „geblitzt“ …) mit klarer Antwort für den eigenen Tarif |
| **Dokumente** | PDFs hinzufügen (mehrere auf einmal), erkannte Angaben, Original ansehen, erkannter Text; eingescannte Briefe per Live Text → „Text einfügen“; Verträge aus einer Tabelle (Excel/CSV) übernehmen |
| **Daten** | Austausch zwischen den iPhones per AirDrop, Datenschutz, hinterlegte Bedingungen, alles löschen |

## So funktioniert es

1. **Dokument lesen** (`src/core/pdftext.ts`, `src/core/parse.ts`): pdf.js (mitgeliefert) liest den Text des PDFs auf dem Gerät.
   Daraus erkennt die App Versicherungsnummer, Rechnungsnummer, Produkt, Versicherer, Vertragsverwalter, Betreuer, Zeitraum,
   Beitragspositionen (Netto/VSt/Brutto), Abbuchung, Beitragsanpassung in % und den beruflichen (steuerlich absetzbaren) Anteil.
2. **Vertrag zuordnen** (`src/core/ingest.ts`): über die Versicherungsnummer. Neue Rechnungen aktualisieren den Vertrag; dieselbe
   Rechnung zweimal hochgeladen ersetzt die alte.
   **Vertragsübersichten** mit mehreren Verträgen (`src/core/overview.ts`) werden auf die einzelnen Verträge aufgeteilt: Nummer, Beginn,
   Stufe, Bausteine, Tarifart, Versicherungs- bzw. Deckungssumme, Fahrrad-Höchstbetrag und Jahresbeitrag. Das klappt auch mit Text,
   der per Live Text aus einem Foto kopiert wurde (Bezeichnungen und Werte stehen dann nicht in derselben Zeile).
   **Versicherungsscheine** liefern zusätzlich die Bausteine mit Beitrag („Prämienberechnung“), Ablauf und Hauptfälligkeit.
   Für die Bausteine zählen Versicherungsschein und neueste Rechnung zusammen; eine Vertragsübersicht nur, wenn es beides nicht gibt.
   **Tabellen** (Excel `.xlsx`, z. B. aus Google Tabellen exportiert, oder CSV; `src/core/table.ts`, `src/core/tableimport.ts`):
   eine Zeile je Vertrag, Spalten werden an der Überschrift erkannt (Sparte, Produkt, Versicherungsnummer, Stufe, Bausteine,
   Nicht versichert, Beginn, Ablauf, Beitrag je Zahlung / Zahlungen im Jahr / Jahresbeitrag, Selbstbeteiligung, Summe,
   Wohnfläche, Fahrrad bis, Tarifart, Bündelrabatt, Betreut von, Stand, Hinweis). Zeilen mit „nein“ in „Übernehmen“ werden
   ausgelassen. Vorhandene Verträge werden ergänzt; erneutes Übernehmen legt nichts doppelt an. Gefunden werden sie über die
   ID, sonst die Versicherungsnummer, ohne Nummer über Karte, Produkt oder Sparte und Versicherer. Jede Zeile ist ein eigener
   Vertrag. Die Excel-Datei wird ohne Bibliothek entpackt (eingebaute `DecompressionStream`).
3. **Bedingungen** (`src/core/catalog/`): Für Produkte aus der privaten Bedingungsdatei zeigt die App die Leistungen in Alltagssprache;
   die Quellen stehen auf jeder Vertragsseite.
   Für Produkte ohne hinterlegte Bedingungen zeigt die App, was in der Sparte üblich ist, und einen Link zur Suche nach den Bedingungen
   (öffnet Google; dabei gehen Versicherer und Produktname an Google – die App weist darauf hin).
   **Private Bedingungsdatei** (`src/core/termspack.ts`, *Daten → Private Bedingungen*): Die Produkte kommen aus einer JSON-Datei.
   Sie wird beim Laden geprüft, verschlüsselt auf dem Gerät gespeichert und beim Austausch mitgegeben. Solche Dateien gehören nicht ins Repository (`.gitignore`).
   **Eigene Bedingungs-PDFs** (`src/core/termsearch.ts`, auf der Vertragsseite): PDF laden und nach Stichworten durchsuchen. Die App
   zeigt die Originalstelle mit Seitenzahl und leitet daraus bewusst kein „versichert: ja/nein“ ab.
   Nach dem Laden ordnet die App bereits gespeicherte Verträge automatisch zu.
4. **Kreditkarten ohne Dokument** (`src/app/views/manual.ts`): Versicherungspakete von Kreditkarten haben keinen eigenen
   Versicherungsschein. Sie werden unter „Kreditkarte ohne Dokument“ ausgewählt; die hinterlegten Bedingungen gelten dann wie bei einem Vertrag.
5. **Doppelt abgesichert** (`src/core/catalog/topics.ts`, `coverageByTopic`): Leistungen sind Themen wie Reisegepäck, Auslandskranken
   oder Mietwagen zugeordnet. Die App zeigt, welche Verträge dasselbe Risiko abdecken, mit Grenzen, Voraussetzungen (z. B. Zahlung mit
   der Karte), Rangfolge (nachrangig) und dem Hinweis, wo man zuerst einreicht.
6. **Fristen** (`src/core/deadlines.ts`): Abbuchung, Sonderkündigung nach Beitragserhöhung (1 Monat ab Zugang), letzter Tag der
   ordentlichen Kündigung, Ende der Wartezeit.

### Hinterlegte Bedingungen

Der Programmcode enthält keine Bedingungen einzelner Produkte. Aufbau der Bedingungsdatei: `src/core/catalog/types.ts` (Produkt) und
`src/core/termspack.ts` (Datei und Prüfung). Ein vollständiges, erfundenes Beispiel steht in `tests/fixtures.ts`.
Die App lädt selbst nichts aus dem Internet.

Die App ersetzt keine Rechts- oder Versicherungsberatung. Maßgeblich sind allein Versicherungsschein und Bedingungen.

## Excel-Export (Excel als Datenbank)

„Als Excel-Datei sichern“ (Dokumente oder Daten → Excel-Datei) schreibt alle Verträge in eine `.xlsx` im Aufbau der
Import-Tabelle (`src/core/tableexport.ts`, Schreiber ohne Bibliothek in `src/core/xlsxwrite.ts`), plus die Spalte
„ID (nicht ändern)“. Die Datei entsteht synchron im Tipp, damit Safari das Teilen-Menü öffnet; auf dem iPhone über
„In Dateien sichern“ in Google Drive ablegen und die alte Datei ersetzen.

Beim erneuten Übernehmen findet die ID den Vertrag wieder. Ein anderes Gerät legt die Verträge mit denselben IDs an, damit
weder die nächste Tabelle noch der Austausch etwas verdoppelt; beim Austausch hat dann das Gerät Vorrang, aus dem die Datei
stammt (es kennt mehr Angaben als die Tabelle). Zeilen, die dem entsprechen, was der Export heute schreiben
würde, gelten als unverändert; nur geänderte Verträge werden aktualisiert. Wurden Verträge, die die Tabelle ändern würde,
seit dem letzten Abgleich in der App geändert, fragt die App vorher nach. In der App gelöschte Verträge werden nicht
wieder angelegt; eine gelöschte Zeile löscht keinen Vertrag. Der Jahresbeitrag ist eine Formel (Beitrag je Zahlung ×
Zahlungen im Jahr); Beiträge aus Rechnungen und Versicherungsscheinen haben Vorrang.

## Weitergabe an andere Apps (Daten → An andere Apps weitergeben)

`src/core/handoff.ts` erzeugt eine Excel-Datei im Import-Aufbau der Ziel-App, geteilt per AirDrop oder „In Dateien sichern“ –
ohne Netz, ohne Server. Das Blatt „Weitergabe“ (`src/shared/handoff.ts`) sagt der Ziel-App, woher die Datei kommt.

- **Notfallordner:** je Vertrag Gesellschaft und Produkt, Sparte, Versicherungsnummer, Schaden-Hotlines aus den Bedingungen.
- **Fristen-App:** je Vertrag die Kündigungsfrist zum Ablauf der laufenden Periode und eine laufende Sonderkündigung als Termin.

Kreditkarten und gelöschte Verträge werden nicht weitergegeben.

## Werkzeuge (Übersicht → Werkzeuge)

| Werkzeug | Was es tut |
|---|---|
| **Reise-Check** (`src/core/trip.ts`) | Ziel, Daten, Reiseart und Zahlungsart eingeben → je Thema (Krankheit, Storno, Gepäck, Mietwagen …), welcher Vertrag greift und warum nicht (z. B. „nicht mit der Karte bezahlt“, „nur die ersten Tage der Reise“), dazu eine Checkliste vor der Reise |
| **Schadenfall-Assistent** (`src/core/claim.ts`) | Wo zuerst melden (vorrangige vor nachrangigen Versicherungen), Meldefrist, Sofortmaßnahmen aus den Bedingungen, Unterlagen-Checkliste und ein Mail-Entwurf an den Versicherer (öffnet sich in Mail, die App verschickt nichts) |
| **Fristen in den Kalender** (`src/core/ics.ts`) | Kündigungsfristen, Sonderkündigung und Abbuchungen als Kalenderdatei (.ics) mit Erinnerungen – auf dem Gerät erzeugt, kein Abo |
| **Lücken-Check** (`src/core/gaps.ts`) | Fehlende Sparten je nach Lebenslage, nicht abgeschlossene Bausteine, Leistungen erst in höheren Stufen, Deckungs- und Versicherungssumme (Faustregel 650 € je m²) |
| **Übersicht drucken** (`src/core/printsummary.ts`) | Alles Wichtige auf höchstens zwei DIN-A4-Seiten: Verträge mit Beitrag und Kündigungsfrist, Kreditkarten, anstehende Fristen, Schaden-Hotlines, wichtigste Leistungen, doppelter Schutz, Lücken – über den Druckdialog bzw. als PDF |
| **Steuer-Übersicht** (`src/core/tax.ts`) | Beiträge eines Jahres je Versicherungsnehmer: Werbungskosten (beruflicher Rechtsschutz-Anteil, halbe Unfallversicherung), sonstige Vorsorgeaufwendungen, nicht absetzbar – als Text teilbar |

## Datenschutz – wie bei Renten- und Gesundheits-App

> Dieses Repository enthält **keine** persönlichen Daten, nur Programmcode. Die Testdaten sind frei erfunden;
> `.gitignore` blockiert PDF-, Excel- und Austauschdateien.

* Kein Server, keine Cloud, kein Tracking; Content-Security-Policy `connect-src 'none'`. PDFs werden mit dem mitgelieferten
  pdf.js in einem lokalen Web Worker gelesen.
* Gespeichert in IndexedDB, verschlüsselt mit AES-256-GCM – die Original-PDFs je Dokument getrennt. Entsperrt mit **Face ID**
  (Passkey/PRF) oder Passwort. Beim Verlassen sofort gesperrt, Sichtschutz im App-Umschalter.
* **Austausch zwischen den beiden iPhones** ohne Server: *Daten → Austausch* erzeugt eine mit einem gemeinsamen Passwort
  verschlüsselte Datei (AES-256-GCM, PBKDF2 mit 600.000 Runden) inklusive der Original-PDFs und der privaten Bedingungen, die per **AirDrop** direkt ans andere
  iPhone geht. Beim Empfangen werden beide Stände zusammengeführt (neuere Änderung gewinnt, Löschungen werden übertragen).

## Einrichten

In Safari `https://markweiffenbach.github.io/Versicherungen/` öffnen → Teilen → **Zum Home-Bildschirm** → App öffnen →
*Mit Face ID schützen* → **PDF hinzufügen**. PDFs aus Mail-Anhängen vorher in „Dateien“ sichern.
Auf dem zweiten iPhone stattdessen „Daten vom anderen iPhone übernehmen“ wählen.
Die App muss nur beim ersten Öffnen online sein, danach läuft sie auch ohne Verbindung.

## Entwicklung

```bash
npm ci
npm test            # Rechenkern-Tests (nur erfundene Daten)
npm run typecheck
npm run build       # baut nach dist/
```

Bei jedem Push prüft und baut der Workflow `pages.yml` die App und veröffentlicht sie über GitHub Pages.

## Gemeinsame Bausteine

`src/shared/` ist in allen fünf Apps (Renten, Gesundheit, Notfall, Fristen, Versicherungen) identisch:
verschlüsselte Ablage (`vault.ts`), Austauschdatei (`sealed.ts`), Zusammenführen (`merge.ts`),
Excel-Schreiber (`xlsxwrite.ts`) und dauerhafter Speicher (`persist.ts`). Was jede App über sich angibt
(Name der Datenbank, Passkey-Kennung, Format der Austauschdatei), steht in `src/app/config.ts` und darf
sich nie ändern.

`npm test` prüft zuerst, dass `src/shared/` zur Prüfsummen-Liste passt. Bei einer gewollten Änderung:
`node tools/shared.mjs stamp`, dann `node tools/shared.mjs sync ../notfall ../fristen …` in die anderen Apps
kopieren und dort jeweils testen.
