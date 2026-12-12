// American Express Platinum Card (Deutschland) – Versicherungspaket der Karte.
//
// Quelle (abgerufen am 12.12.2026, öffentlich bei American Express):
//  - „Platinum Card Informationen 2026“ mit Kartenentgelten und den Allgemeinen Bedingungen für die
//    Gruppenversicherungen für American Express Platinum Card Inhaber (Polizze IB2500424DECO8).
//    Versicherer: Chubb European Group SE (Mietwagen, Reisekomfort, Reiseunfall, Haftpflicht, Einkauf) und
//    Europ Assistance S.A. Irish Branch (Krankheit, Storno, Abbruch, Gepäck, Pannenhilfe).
// Wichtig: Fast alle Leistungen gelten nur, wenn die Reise bzw. der Kauf mit der Platinum Card bezahlt wurde,
// und die Reiseversicherungen (außer Unfall) zahlen streng nachrangig (subsidiär).
import type { Product } from './types';

const SRC = 'Platinum Card Informationen 2026';
const PAID = 'nur wenn mit der Platinum Card bezahlt';
const SUB = 'zahlt nur nachrangig – erst andere Versicherungen';

export const amexPlatinum: Product = {
  id: 'amex-platinum',
  line: 'karte',
  name: 'American Express Platinum Card',
  insurer: 'Chubb European Group SE / Europ Assistance (über American Express)',
  agency: 'American Express Europe S.A. (Germany branch)',
  match: (d) => /american express|amex/i.test([d.product, d.insurer, d.agency, d.text].join(' ')) && /platinum/i.test([d.product, d.text].join(' ')),
  variants: [],
  modules: [],
  manual: { fee: 720, feeHint: '720 € im Jahr (oder 60 € im Monat)', numberLabel: 'Kartennummer (letzte 4 Ziffern, optional)' },
  facts: [
    { label: 'Voraussetzung', value: 'Reise mit der Karte bezahlt', hint: 'Reise-, Kranken-, Storno-, Gepäck-, Mietwagen- und Haftpflichtschutz gelten nur für Reisen, die mit der Platinum Card bezahlt wurden. Ohne Bezahlung gelten nur Pannenhilfe und Notfall-Hilfe (GlobalAssist).' },
    { label: 'Mitversichert', value: 'Partner/in, Kinder unter 25, Zusatzkarten', hint: 'Ehe- oder Lebenspartner und unterhaltsberechtigte Kinder unter 25 im selben Haushalt; Enkel unter 25, wenn sie mitreisen; Zusatzkarteninhaber und deren Familien' },
    { label: 'Reisedauer', value: 'bis 120 Tage je Reise', hint: 'höchstens 240 Reisetage in 12 Monaten; Reise muss in Deutschland beginnen und enden. Reisen im Inland nur mit Flug oder vorgebuchter Übernachtung.' },
    { label: 'Rangfolge', value: 'nachrangig (subsidiär)', hint: 'Außer der Unfallversicherung zahlt die Amex nur, wenn keine andere Versicherung (z. B. Krankenversicherung, Hausrat, Privathaftpflicht, MLP-Karte) leistet oder deren Leistung nicht reicht.' },
    { label: 'Altersgrenze', value: 'Krankenschutz bis 80 Jahre' },
  ],
  benefits: [
    { id: 'kranken', group: 'Gesundheit auf Reisen', title: 'Auslandsreise-Krankenversicherung', limit: 'unbegrenzt', condition: PAID, rank: SUB, topics: ['auslandskranken'],
      plain: 'Arzt, Krankenhaus, Medikamente und medizinisch notwendiger Rücktransport, wenn Sie auf der Reise unerwartet krank werden oder sich verletzen. Dazu Krankenbesuch, Rückholung von Kindern, Such- und Rettungskosten (bis 150.000 €) und Überführung im Todesfall.',
      notCovered: ['Bereits vorher bekannte Erkrankungen', 'Personen ab 80 Jahren', 'Kosten, die nicht vorher vom Assistance-Dienst genehmigt wurden', 'Extremsportarten'],
      ref: SRC + ', Auslandsreise-Krankenversicherung (Selbstbehalt 10 %, mind. 100 €, max. 500 € je Person)' },
    { id: 'storno', group: 'Reise absagen oder abbrechen', title: 'Reiserücktritt und Umbuchung', limit: 'bis 6.000 € je Person und Reise', condition: PAID, rank: SUB, topics: ['reiseruecktritt'],
      plain: 'Stornokosten oder Umbuchungsgebühren, wenn Sie die Reise nicht antreten können – z. B. weil Sie, eine Mitreisende, ein naher Angehöriger oder die Person, die Sie besuchen wollten, krank werden, verunglücken oder sterben. Auch bei Kündigung mit Abfindung, Ladung vor Gericht, schwerem Schaden an der Wohnung (über 30.000 €) oder Einbruch.',
      notCovered: ['Bekannte Vorerkrankungen', 'Reisen, die nicht mit der Amex bezahlt wurden', 'Reisen in Gebiete mit Reisewarnung'],
      ref: SRC + ', Reiserücktritt (Selbstbehalt 10 %, mind. 100 € je Person)' },
    { id: 'abbruch', group: 'Reise absagen oder abbrechen', title: 'Reiseabbruch und Unterbrechung', limit: 'bis 6.000 € je Person und Reise', condition: PAID, rank: SUB, topics: ['reiseabbruch'],
      plain: 'Rückreise und anteilig die nicht genutzten Reiseleistungen, wenn Sie die Reise aus einem versicherten Grund abbrechen oder unterbrechen müssen.',
      ref: SRC + ', Reiseabbruch (Selbstbehalt 10 %, mind. 100 € je Person)' },
    { id: 'gepaeck', group: 'Gepäck und Verspätung', title: 'Reisegepäck, Geld und Reisedokumente', limit: 'bis 3.000 € je Reise (je Gegenstand 750 €, Geld/Dokumente 750 €)', condition: PAID, rank: SUB, topics: ['gepaeck'],
      plain: 'Verlust, Diebstahl oder Beschädigung Ihres Gepäcks, von Geld und Reisedokumenten auf der Reise – nach Abzug dessen, was Airline oder Hausrat zahlen.',
      notCovered: ['Unbeaufsichtigte oder ungesicherte Sachen', 'Diebstahl aus dem Auto ohne Einbruchspuren', 'Zerbrechliche Gegenstände', 'Normale Abnutzung'],
      ref: SRC + ', Reisegepäck (Selbstbehalt 10 %, mind. 100 €; Meldung binnen 48 Stunden)' },
    { id: 'gepaeckverspaetung', group: 'Gepäck und Verspätung', title: 'Gepäckverspätung', limit: '400 € ab 4 Stunden, weitere 400 € ab 48 Stunden', condition: PAID, rank: SUB, topics: ['gepaeckverspaetung'],
      plain: 'Ersatzkäufe für das Nötigste, wenn das aufgegebene Gepäck nicht innerhalb von 4 Stunden am Zielflughafen ankommt.',
      notCovered: ['Verspätung auf dem Rückflug nach Hause', 'Ohne Verlustmeldung der Airline'],
      ref: SRC + ', Reisekomfort-Versicherung' },
    { id: 'reisekomfort', group: 'Gepäck und Verspätung', title: 'Flugverspätung, Ausfall, Überbuchung, verpasster Anschluss', limit: 'bis 200 € je Person', condition: PAID, rank: SUB, topics: ['flugverspaetung'],
      plain: 'Verpflegung, Hotel und zusätzliche Reisekosten, wenn Flug, Zug oder Schiff verspätet ist, ausfällt oder überbucht ist und innerhalb von 4 Stunden keine Alternative fährt.',
      notCovered: ['Wenn Sie eine angebotene Alternative ablehnen', 'Freiwilliger Verzicht gegen Entschädigung'],
      ref: SRC + ', Reisekomfort-Versicherung' },
    { id: 'mietwagen-kasko', group: 'Mietwagen', title: 'Mietwagen-Vollkasko (CDW/LDW)', limit: 'bis 75.000 € je Schaden (200 € Selbstbehalt)', condition: 'nur wenn die Miete mit der Platinum Card bezahlt wurde', rank: SUB, topics: ['mietwagen-kasko'],
      plain: 'Wird der Mietwagen beschädigt oder gestohlen, zahlt die Versicherung alles, wofür Sie laut Mietvertrag haften – einschließlich der Selbstbeteiligung. Für bis zu zwei gleichzeitig gemietete Pkw und alle eingetragenen Fahrer.',
      examples: ['Beim Vermieter keine Zusatzversicherung (CDW, Super-CDW, Diebstahlschutz) abschließen – sie ist bereits enthalten'],
      notCovered: ['Wohnmobile, Transporter, Motorräder, Busse über 9 Sitze', 'Fahrten abseits befestigter Straßen', 'Wenn Sie ohne Zustimmung des Versicherers Schuld anerkennen'],
      ref: SRC + ', Mietwagenleistungen' },
    { id: 'mietwagen-haftpflicht', group: 'Mietwagen', title: 'Mietwagen-Zusatzhaftpflicht', limit: 'bis 750.000 € (USA 1 Mio. US-$)', condition: 'nur wenn die Miete mit der Platinum Card bezahlt wurde', rank: SUB, topics: ['mietwagen-haftpflicht'],
      plain: 'Reicht die Kfz-Haftpflicht des Mietwagens nicht aus, zahlt diese Zusatzversicherung den Rest für Personen- und Sachschäden anderer.', ref: SRC + ', Mietwagenleistungen' },
    { id: 'haftpflicht', group: 'Haftung und Recht', title: 'Privathaftpflicht auf Reisen', limit: 'bis 1 Mio. €, Prozesskosten bis 25.000 €', condition: PAID, rank: SUB, topics: ['haftpflicht'],
      plain: 'Wenn Sie auf der Reise jemanden verletzen oder etwas beschädigen – nachrangig zu Ihrer eigenen Privathaftpflicht.', ref: SRC + ', Privathaftpflicht- & Prozesskosten-Versicherung' },
    { id: 'prozesskosten', group: 'Haftung und Recht', title: 'Prozesskosten nach Unfall oder Krankheit auf Reisen', limit: 'bis 25.000 €', condition: PAID, rank: SUB, topics: ['schadenersatz'],
      plain: 'Verunglücken oder erkranken Sie auf der Reise durch Verschulden anderer, streckt der Versicherer die Kosten vor, um Schadenersatz durchzusetzen.', ref: SRC + ', Privathaftpflicht- & Prozesskosten-Versicherung' },
    { id: 'unfall', group: 'Haftung und Recht', title: 'Reise-Unfallversicherung', limit: 'bis 75.000 € (Kinder im Todesfall 15.000 €)', condition: PAID, topics: ['reiseunfall'],
      plain: 'Einmalzahlung bei dauerhafter Invalidität (anteilig) oder Tod durch einen Unfall auf der Reise. Zahlt zusätzlich zu anderen Versicherungen.', ref: SRC + ', Reise-Unfallversicherung' },
    { id: 'panne', group: 'Mit dem eigenen Auto', title: 'Fahrzeug-Assistance (Pannenhilfe)', limit: 'Reparatur und Abschleppen ohne Limit, Hotel 200 €/Nacht (max. 3)', condition: 'gilt auch ohne Bezahlung mit der Karte – ab 50 km vom Wohnort, in Europa', topics: ['pannenhilfe'],
      plain: 'Panne, Unfall oder Diebstahl mit dem eigenen Auto auf Reisen in Europa: Abschleppen, Reparatur vor Ort, Ersatzteile, Übernachtung, Weiter- oder Rückreise und Rückführung des Autos. Vorher den Assistance-Dienst anrufen.', ref: SRC + ', Fahrzeug-Assistance' },
    { id: 'shopgarant', group: 'Einkäufe', title: 'ShopGarant (Einkaufsschutz)', limit: 'bis 2.000 € je Fall, 10.000 € im Jahr (50 € Selbstbehalt)', condition: 'nur für mit der Platinum Card bezahlte neue Sachen, 90 Tage ab Kauf', rank: 'zahlt nach Abzug anderer Leistungen', topics: ['einkauf'],
      plain: 'Neu gekaufte Sachen sind 90 Tage gegen Einbruchdiebstahl, Raub, Zerstörung und Beschädigung versichert.', ref: SRC + ', Platinum ShopGarant' },
    { id: 'rueckgabe', group: 'Einkäufe', title: 'Rückgaberecht', limit: 'bis 400 € je Artikel, 1.500 € im Jahr', condition: 'Kauf mit der Karte bei einem Händler in Deutschland, ab 30 €',
      plain: 'Nimmt der Händler unbenutzte Ware innerhalb von 90 Tagen nicht zurück, erstattet die Versicherung den Kaufpreis.', ref: SRC + ', On- und Offline-Rückgaberecht' },
  ],
  sections: [
    { id: 'schaden', title: 'Im Schadenfall – so gehen Sie vor', icon: 'alert', items: [
      { title: 'Notfall auf Reisen', text: 'Europ Assistance, 24 Stunden: +49 69 97 97 1000. Bei Krankenhaus, Rücktransport oder Panne immer zuerst anrufen – die Kosten müssen vorher genehmigt werden.' },
      { title: 'Zuerst die anderen', text: 'Weil die Amex nur nachrangig zahlt: Schaden zuerst bei Airline, Krankenversicherung, Hausrat, Privathaftpflicht oder MLP-Karte einreichen und die Abrechnung aufheben. Den Rest dann bei der Amex.' },
      { title: 'Nachweise', text: 'Kartenabrechnung als Beleg, dass die Reise mit der Platinum Card bezahlt wurde; Buchungsbestätigung, Rechnungen, Arztbescheinigung, Polizei- bzw. Verlustbericht (Gepäck binnen 48 Stunden melden, Gepäckverspätung binnen 15 Tagen).' },
      { title: 'Schaden melden', text: 'American Express Insurance Service: +49 69 9797-2424 bzw. Chubb Leistungsabteilung: +49 69 75613-555.' },
    ] },
    { id: 'nicht', title: 'Was grundsätzlich nicht versichert ist', icon: 'close', items: [
      { text: 'Reisen, die nicht mit der Platinum Card bezahlt wurden (außer Pannenhilfe und GlobalAssist)' },
      { text: 'Vorher bekannte Erkrankungen und Beschwerden' },
      { text: 'Reisen über 120 Tage oder in Gebiete mit Reisewarnung' },
      { text: 'Extremsport und nicht aufgeführte Sportarten' },
      { text: 'Schäden unter Alkohol- oder Drogeneinfluss' },
      { text: 'Zahlungsverzug mit der Karte zum Zeitpunkt des Schadens' },
    ] },
    { id: 'kuendigung', title: 'Laufzeit und Kosten', icon: 'calendar', items: [
      { title: 'Kartenentgelt', text: '60 € im Monat oder 720 € im Jahr. Eine Platinum-Zusatzkarte ist inklusive.' },
      { title: 'Wie lange gilt der Schutz?', text: 'Solange die Karte gültig ist. Mit der Kündigung der Karte endet auch der Versicherungsschutz. American Express kann den Gruppenvertrag ändern und informiert dann die Karteninhaber.' },
    ] },
  ],
  situations: [
    { id: 'a-koffer', question: 'Mein Koffer ist verloren gegangen oder beschädigt', keywords: 'koffer gepäck verloren beschädigt gestohlen diebstahl airline flughafen reisegepäck', verdict: 'teilweise', benefit: 'gepaeck',
      answer: 'Ja, wenn die Reise mit der Amex bezahlt wurde: bis 3.000 € je Reise, je Gegenstand 750 € – aber nur, was die Airline nicht zahlt. Sofort am Flughafen eine Verlustmeldung (PIR) machen.' },
    { id: 'a-koffer-spaet', question: 'Mein Koffer kommt verspätet an', keywords: 'koffer gepäck verspätet verspätung ersatzkäufe kleidung', verdict: 'teilweise', benefit: 'gepaeckverspaetung',
      answer: 'Ja, mit der Amex bezahlte Reise vorausgesetzt: bis 400 € Ersatzkäufe ab 4 Stunden, weitere 400 € ab 48 Stunden. Belege aufheben, binnen 15 Tagen melden.' },
    { id: 'a-storno', question: 'Ich muss eine Reise absagen', keywords: 'reise absagen stornieren storno krank rücktritt urlaub', verdict: 'teilweise', benefit: 'storno',
      answer: 'Ja, bis 6.000 € je Person – wenn die Reise mit der Amex bezahlt wurde und der Grund versichert ist (z. B. Krankheit, Unfall, Tod in der Familie). Sofort stornieren.' },
    { id: 'a-krank', question: 'Ich bin im Ausland krank geworden', keywords: 'krank ausland arzt krankenhaus urlaub unfall rücktransport', verdict: 'teilweise', benefit: 'kranken',
      answer: 'Ja, wenn die Reise mit der Amex bezahlt wurde und Sie unter 80 sind – nachrangig nach Ihrer Krankenversicherung. Bei Krankenhaus sofort +49 69 97 97 1000 anrufen; Kosten müssen vorher genehmigt werden.' },
    { id: 'a-mietwagen', question: 'Schaden am Mietwagen', keywords: 'mietwagen leihwagen unfall kratzer selbstbeteiligung diebstahl kasko', verdict: 'teilweise', benefit: 'mietwagen-kasko',
      answer: 'Ja, wenn die Miete mit der Amex bezahlt wurde: der ganze Schaden einschließlich Selbstbeteiligung bis 75.000 €, 200 € Selbstbehalt. Wohnmobile und Transporter sind nicht versichert.' },
    { id: 'a-flug', question: 'Mein Flug ist verspätet oder fällt aus', keywords: 'flug verspätung ausfall annulliert überbucht anschluss verpasst zug', verdict: 'teilweise', benefit: 'reisekomfort',
      answer: 'Ja, bis 200 € pro Person für Verpflegung und Hotel, wenn innerhalb von 4 Stunden keine Alternative fährt. Zuerst die EU-Fluggastrechte bei der Airline nutzen.' },
    { id: 'a-panne', question: 'Panne mit dem eigenen Auto im Urlaub', keywords: 'panne auto abschleppen werkstatt unfall urlaub', verdict: 'ja', benefit: 'panne',
      answer: 'Ja, ab 50 km vom Wohnort in Europa – auch ohne Bezahlung mit der Karte. Vorher +49 69 97 97 1000 anrufen.' },
    { id: 'a-gekauft', question: 'Gerade gekauftes Gerät kaputt oder gestohlen', keywords: 'gekauft neu kaputt gestohlen einkauf shopgarant handy fernseher', verdict: 'teilweise', benefit: 'shopgarant',
      answer: 'Ja, wenn mit der Amex bezahlt und der Kauf höchstens 90 Tage zurückliegt: bis 2.000 € je Fall, 50 € Selbstbehalt.' },
    { id: 'a-rueckgabe', question: 'Händler nimmt Ware nicht zurück', keywords: 'rückgabe umtausch händler zurückgeben', verdict: 'teilweise', benefit: 'rueckgabe',
      answer: 'Ja, innerhalb von 90 Tagen bis 400 € je Artikel – bei Kauf mit der Amex bei einem Händler in Deutschland.' },
  ],
  noticeMonths: 0,
  contacts: [
    { label: 'Notruf Europ Assistance (24 h)', value: '+49 69 97 97 1000', href: 'tel:+496997971000' },
    { label: 'American Express Insurance Service', value: '+49 69 9797-2424', href: 'tel:+496997972424' },
    { label: 'Chubb Leistungsabteilung', value: '+49 69 75613-555', href: 'tel:+496975613555' },
    { label: 'Platinum Card Service', value: '+49 69 9797-3030', href: 'tel:+496997973030' },
  ],
  sources: [
    { title: 'Platinum Card Informationen 2026 (Kartenentgelte und Versicherungsbedingungen)', stand: '2026', code: 'Polizze IB2500424DECO8',
      url: 'https://www.americanexpress.com/content/dam/amex/de/benefits/bedingungen/PlatinumCardInformationen_2026.pdf' },
  ],
  disclaimer: 'Vereinfachte Zusammenfassung der öffentlich abrufbaren Bedingungen von American Express. Maßgeblich sind allein die vollständigen Versicherungsbedingungen der Karte. Im Zweifel vorher beim Versicherer nachfragen.',
};
