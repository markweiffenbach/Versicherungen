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
   ausgelassen. Vorhandene Verträge werden ergänzt; erneutes Übernehmen legt nichts doppelt an. Die Excel-Datei wird ohne
   Bibliothek entpackt (eingebaute `DecompressionStream`).
3. **Bedingungen** (`src/core/catalog/`): Für erkannte Produkte sind die Leistungen in Alltagssprache hinterlegt – zusammengefasst
   aus den Bedingungen, die die Versicherer im Internet veröffentlichen. Die Quellen stehen in der App auf jeder Vertragsseite.
   Für Produkte ohne hinterlegte Bedingungen zeigt die App, was in der Sparte üblich ist, und einen Link zur Suche nach den Bedingungen.
   Kommen mit einem Update Bedingungen für weitere Produkte hinzu, ordnet die App bereits gespeicherte Verträge beim nächsten Entsperren automatisch zu.
4. **Kreditkarten ohne Dokument** (`src/app/views/manual.ts`): Versicherungspakete von Kreditkarten haben keinen eigenen
   Versicherungsschein. Sie werden unter „Kreditkarte ohne Dokument“ ausgewählt; die hinterlegten Bedingungen gelten dann wie bei einem Vertrag.
5. **Doppelt abgesichert** (`src/core/catalog/topics.ts`, `coverageByTopic`): Leistungen sind Themen wie Reisegepäck, Auslandskranken
   oder Mietwagen zugeordnet. Die App zeigt, welche Verträge dasselbe Risiko abdecken, mit Grenzen, Voraussetzungen (z. B. Zahlung mit
   der Karte), Rangfolge (nachrangig) und dem Hinweis, wo man zuerst einreicht.
6. **Fristen** (`src/core/deadlines.ts`): Abbuchung, Sonderkündigung nach Beitragserhöhung (1 Monat ab Zugang), letzter Tag der
   ordentlichen Kündigung, Ende der Wartezeit.

### Hinterlegte Bedingungen

| Produkt | Quellen (abgerufen 12.12.2026) |
| --- | --- |
| **DOMCURA KomplettSchutz Rechtsschutz** (Concordia), Tarife Sorglos/SorglosPlus | [Leistungsübersicht KomplettSchutz RS](https://vertrieb.domcura.de/fileadmin/pdf/mlp/komplettschutz/dc_ks_lue_rs.pdf) (DC/RS-KS/LUE/2025/04/V01, Vertragsgrundlagen Stand 01.04.2025); [Vertragsgrundlagen Rechtsschutz mit ARB](https://www.domcura.de/fileadmin/content/downloads/rechtsschutz/vertragsgrundlagen_rs.pdf) (DC/RS/P14031/2023/10/V03) für die allgemeinen Regeln |
| **DOMCURA KomplettSchutz Privathaftpflicht** (Versicherer laut Schein), Basis-/Kompakt-/Optimal-Schutz | [Leistungsübersicht KomplettSchutz PHV](https://vertrieb.domcura.de/fileadmin/pdf/mlp/komplettschutz/dc_ks_lue_phv.pdf) (DC \| PHV-KS \| LUE \| 2023/07 \| V02, Vertragsgrundlagen Stand 01.07.2023); [Vertragsgrundlagen Privathaftpflicht mit AVB](https://www.domcura.de/fileadmin/content/downloads/privathaftpflicht/vertragsgrundlagen_phv.pdf) (DC/PHV/P02027/2024/11/V03) für die allgemeinen Regeln |
| **DOMCURA KomplettSchutz Hausrat** (Versicherer laut Schein), Basis-/Kompakt-/Optimal-Schutz, Bausteine Elementar, Glas, Fahrrad, Unbenannte Gefahren | [Leistungsübersicht KomplettSchutz Hausrat](https://vertrieb.domcura.de/fileadmin/pdf/mlp/komplettschutz/dc_ks_lue_hr.pdf) (DC/HR-KS/LUE/2023/07/V01, Vertragsgrundlagen Stand 01.07.2023); [Vertragsgrundlagen Hausrat mit VHB 2019](https://www.domcura.de/fileadmin/content/downloads/hausrat/vertragsgrundlagen_hr.pdf) für die allgemeinen Regeln |
| **American Express Platinum Card** (Chubb European Group SE / Europ Assistance) | [Platinum Card Informationen 2026](https://www.americanexpress.com/content/dam/amex/de/benefits/bedingungen/PlatinumCardInformationen_2026.pdf) (Versicherungsbedingungen Gruppenpolice IB2500424DECO8) |
| **MLP Mastercard Platinum** (AWP P&C S.A. / Allianz Partners) | [Bedingungen zum Versicherungsschutz der MLP Mastercard Platinum](https://mlp.de/redaktion/downloads/agbs-und-bedingungen/bedingungen-zum-versicherungsschutz-der-mlp-mastercard-platinum.pdf) (Stand 01.07.2019, aktuell veröffentlichte Fassung); [Produktseite MLP Mastercard Platinum](https://mlp.de/finanzen-versicherungen/banking/konto-und-karte/mlp-mastercard-platinum/index.html) für Jahresgebühr |

Weitere Produkte kommen als neue Datei in `src/core/catalog/` dazu und werden in `src/core/catalog/index.ts` eingetragen.
Die App lädt selbst nichts aus dem Internet – neue oder geänderte Bedingungen kommen mit einem Update der App.

Die App ersetzt keine Rechts- oder Versicherungsberatung. Maßgeblich sind allein Versicherungsschein und Bedingungen.

## Excel-Export (Excel als Datenbank)

„Als Excel-Datei sichern“ (Dokumente oder Daten → Excel-Datei) schreibt alle Verträge in eine `.xlsx` im Aufbau der
Import-Tabelle (`src/core/tableexport.ts`, Schreiber ohne Bibliothek in `src/core/xlsxwrite.ts`), plus die Spalte
„ID (nicht ändern)“. Die Datei entsteht synchron im Tipp, damit Safari das Teilen-Menü öffnet; auf dem iPhone über
„In Dateien sichern“ in Google Drive ablegen und die alte Datei ersetzen.

Beim erneuten Übernehmen findet die ID den Vertrag wieder. Zeilen, die dem entsprechen, was der Export heute schreiben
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
| **Reise-Check** (`src/core/trip.ts`) | Ziel, Daten, Reiseart und Zahlungsart eingeben → je Thema (Krankheit, Storno, Gepäck, Mietwagen …), welcher Vertrag greift und warum nicht (z. B. „nicht mit der Amex bezahlt“, „MLP nur die ersten 42 Tage“), dazu eine Checkliste vor der Reise |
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
  verschlüsselte Datei (AES-256-GCM, PBKDF2 mit 600.000 Runden) inklusive der Original-PDFs, die per **AirDrop** direkt ans andere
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
