// Themen, unter denen Leistungen verschiedener Verträge verglichen werden („Wo bin ich doppelt abgesichert?“).
// Jede Leistung im Katalog kann einem oder mehreren Themen zugeordnet sein (Benefit.topics).

export interface Topic {
  id: string;
  name: string;
  icon: string;
  /** Was das Thema umfasst – ein Satz. */
  about: string;
  /** Was bei mehrfacher Absicherung gilt – wer zuerst zahlt, worauf man achten muss. */
  advice: string;
}


export const TOPICS: Topic[] = [
  { id: 'gepaeck', name: 'Gepäck auf Reisen', icon: 'briefcase',
    about: 'Koffer und persönliche Sachen gehen auf Reisen verloren, werden gestohlen oder beschädigt.',
    advice: 'Zuerst die Fluggesellschaft (Schadenmeldung „PIR“ noch am Flughafen) bzw. bei Diebstahl die Polizei. Viele Karten-Versicherungen zahlen nur, was Airline und andere Versicherungen nicht übernehmen. Die Hausrat-Außenversicherung zahlt meist nur bei Einbruch (z. B. ins Hotelzimmer) oder Raub, nicht bei einfachem Diebstahl oder Verlust.' },
  { id: 'gepaeckverspaetung', name: 'Gepäckverspätung', icon: 'clock',
    about: 'Der Koffer kommt später an – Ersatzkäufe für Kleidung und Kosmetik.',
    advice: 'Belege für alle Ersatzkäufe aufheben und die Verspätung sofort am Flughafen melden. Erstattung nur einmal insgesamt – zuerst die Airline, den Rest bei einer Versicherung einreichen. Meldefristen beachten.' },
  { id: 'reiseruecktritt', name: 'Reiserücktritt', icon: 'calendar',
    about: 'Sie müssen eine gebuchte Reise vor Antritt absagen, z. B. wegen Krankheit.',
    advice: 'Sofort stornieren, sobald klar ist, dass die Reise nicht möglich ist – sonst steigen die Stornokosten und der Versicherer zahlt nur die niedrigeren. Bei Karten prüfen, ob die Reise mit der Karte bezahlt sein muss. Mehrere Verträge zusammen ersetzen höchstens die tatsächlichen Stornokosten.' },
  { id: 'reiseabbruch', name: 'Reiseabbruch', icon: 'plane',
    about: 'Sie müssen eine Reise vorzeitig beenden – Rückreise und nicht genutzte Leistungen.',
    advice: 'Vor dem Abbruch möglichst die Notrufnummer der Karte anrufen und ärztliche Bescheinigung holen.' },
  { id: 'auslandskranken', name: 'Krank im Ausland', icon: 'stethoscope',
    about: 'Arzt, Krankenhaus und Rücktransport bei Krankheit oder Unfall im Ausland.',
    advice: 'Bei Krankenhausaufenthalt sofort die Notrufnummer des Versicherers anrufen; oft müssen Kosten vorher genehmigt werden. Bei Karten prüfen, ob die Reise mit der Karte bezahlt sein muss und welche Alters- und Zeitgrenzen gelten. Eine private Krankenversicherung oder eine eigene Auslandsreise-Krankenversicherung geht meist vor.' },
  { id: 'flugverspaetung', name: 'Flugverspätung und verpasste Anschlüsse', icon: 'clock',
    about: 'Hotel und Verpflegung, wenn Flug, Zug oder Schiff ausfällt oder sich verspätet.',
    advice: 'Zuerst die Ansprüche gegen die Airline nutzen (EU-Fluggastrechte: Betreuung und bis 600 € Entschädigung). Die Karten ersetzen nur Mehrkosten. Belege aufheben.' },
  { id: 'mietwagen-kasko', name: 'Mietwagen: Schaden am Auto', icon: 'car',
    about: 'Selbstbeteiligung oder Schaden, wenn der Mietwagen beschädigt oder gestohlen wird.',
    advice: 'Prüfen, ob der ganze Schaden oder nur die Selbstbeteiligung ersetzt wird und ob die Miete mit der Karte bezahlt sein muss. Carsharing und Wohnmobile sind oft ausgenommen.' },
  { id: 'mietwagen-haftpflicht', name: 'Mietwagen: Schäden an anderen', icon: 'car',
    about: 'Die Kfz-Haftpflicht des Mietwagens reicht nicht aus (häufig im Ausland, besonders USA).',
    advice: 'Manche Karten erhöhen die Haftpflicht des Mietwagens. Die „Mallorca-Deckung“ der Privathaftpflicht schließt in Europa ebenfalls diese Lücke.' },
  { id: 'haftpflicht', name: 'Schäden, die Sie anderen zufügen', icon: 'shield',
    about: 'Privathaftpflicht – zu Hause und auf Reisen.',
    advice: 'Die eigene Privathaftpflicht ist die erste Anlaufstelle. Eine Haftpflicht aus einer Karte gilt meist nur auf Reisen und zahlt nachrangig, also wenn die eigene Haftpflicht nicht zahlt oder nicht ausreicht.' },
  { id: 'reiseunfall', name: 'Unfall auf Reisen', icon: 'alert',
    about: 'Einmalzahlung bei Invalidität oder Tod durch einen Unfall auf einer Reise.',
    advice: 'Unfallversicherungen zahlen feste Summen – mehrere Verträge zahlen hier tatsächlich nebeneinander, nicht nur einmal.' },
  { id: 'pannenhilfe', name: 'Panne und Unfall mit dem eigenen Auto', icon: 'car',
    about: 'Pannenhilfe, Abschleppen, Übernachtung und Rücktransport des Autos.',
    advice: 'Hilfe immer über die Notrufnummer organisieren lassen – selbst beauftragte Hilfe wird oft nur begrenzt ersetzt. Ein Schutzbrief der Kfz-Versicherung oder ein Automobilclub kann zusätzlich bestehen.' },
  { id: 'einkauf', name: 'Neu gekaufte Sachen', icon: 'gift',
    about: 'Diebstahl oder Beschädigung von gerade gekauften Sachen.',
    advice: 'Einkaufsversicherungen von Karten gelten nur für begrenzte Zeit nach dem Kauf. Die Hausrat zahlt bei Einbruch zu Hause dauerhaft, aber nicht bei einfacher Beschädigung.' },
  { id: 'schadenersatz', name: 'Schadenersatz durchsetzen', icon: 'scale',
    about: 'Jemand hat Sie verletzt oder Ihre Sachen beschädigt – Sie fordern Schadenersatz und Schmerzensgeld.',
    advice: 'Die Rechtsschutzversicherung ist die erste Wahl. Andere Verträge übernehmen Prozesskosten meist nur in engen Grenzen.' },
  { id: 'notfall-zuhause', name: 'Notfall zu Hause', icon: 'house',
    about: 'Schlüsseldienst, Rohrreinigung, Sanitär- oder Elektronotdienst.',
    advice: 'Vorher die Notrufnummer anrufen, sonst gibt es oft kein Geld. Folgeschäden (z. B. Wasserschaden) zahlen Hausrat bzw. Gebäudeversicherung.' },
];
