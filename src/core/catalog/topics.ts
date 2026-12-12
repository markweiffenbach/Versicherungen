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
    advice: 'Zuerst die Fluggesellschaft (Schadenmeldung „PIR“ noch am Flughafen) bzw. bei Diebstahl die Polizei. Die Amex zahlt nur nachrangig – also das, was Airline und Hausrat nicht übernehmen. Die Hausrat-Außenversicherung zahlt nur bei Einbruch (z. B. ins Hotelzimmer) oder Raub, nicht bei einfachem Diebstahl oder Verlust. Bei der MLP-Karte entfällt der Selbstbehalt, wenn sich vorher ein anderer Versicherer beteiligt hat.' },
  { id: 'gepaeckverspaetung', name: 'Gepäckverspätung', icon: 'clock',
    about: 'Der Koffer kommt später an – Ersatzkäufe für Kleidung und Kosmetik.',
    advice: 'Belege für alle Ersatzkäufe aufheben und die Verspätung sofort am Flughafen melden. Erstattung nur einmal insgesamt – zuerst die Airline, den Rest bei einer der Karten einreichen. Bei der Amex innerhalb von 15 Tagen melden.' },
  { id: 'reiseruecktritt', name: 'Reiserücktritt', icon: 'calendar',
    about: 'Sie müssen eine gebuchte Reise vor Antritt absagen, z. B. wegen Krankheit.',
    advice: 'Sofort stornieren, sobald klar ist, dass die Reise nicht möglich ist – sonst steigen die Stornokosten und der Versicherer zahlt nur die niedrigeren. Amex nur für Reisen, die mit der Amex bezahlt wurden, und nur nachrangig. MLP gilt unabhängig von der Bezahlung. Beide zusammen ersetzen höchstens die tatsächlichen Stornokosten.' },
  { id: 'reiseabbruch', name: 'Reiseabbruch', icon: 'plane',
    about: 'Sie müssen eine Reise vorzeitig beenden – Rückreise und nicht genutzte Leistungen.',
    advice: 'Vor dem Abbruch möglichst die Notrufnummer der Karte anrufen und ärztliche Bescheinigung holen.' },
  { id: 'auslandskranken', name: 'Krank im Ausland', icon: 'stethoscope',
    about: 'Arzt, Krankenhaus und Rücktransport bei Krankheit oder Unfall im Ausland.',
    advice: 'Bei Krankenhausaufenthalt sofort die Notrufnummer einer Karte anrufen. Die Amex verlangt, dass alle Kosten vorher genehmigt werden, gilt nur für mit der Amex bezahlte Reisen bis 80 Jahre und zahlt nachrangig. MLP zahlt Heilbehandlung ohne Selbstbehalt und ohne Begrenzung, auch wenn die Reise anders bezahlt wurde – meist ist MLP daher die erste Wahl. Eine private Krankenversicherung oder eine eigene Auslandsreise-Krankenversicherung geht vor.' },
  { id: 'flugverspaetung', name: 'Flugverspätung und verpasste Anschlüsse', icon: 'clock',
    about: 'Hotel und Verpflegung, wenn Flug, Zug oder Schiff ausfällt oder sich verspätet.',
    advice: 'Zuerst die Ansprüche gegen die Airline nutzen (EU-Fluggastrechte: Betreuung und bis 600 € Entschädigung). Die Karten ersetzen nur Mehrkosten. Belege aufheben.' },
  { id: 'mietwagen-kasko', name: 'Mietwagen: Schaden am Auto', icon: 'car',
    about: 'Selbstbeteiligung oder Schaden, wenn der Mietwagen beschädigt oder gestohlen wird.',
    advice: 'Amex übernimmt den Schaden bis 75.000 € (200 € Selbstbehalt), aber nur, wenn die Miete mit der Amex bezahlt wurde – dann brauchen Sie beim Vermieter keine Zusatzversicherung. MLP ersetzt nur die Selbstbeteiligung bis 3.000 € (150 € Selbstbehalt), auch ohne Bezahlung mit der Karte, aber nicht bei Carsharing. Wohnmobile: nur MLP.' },
  { id: 'mietwagen-haftpflicht', name: 'Mietwagen: Schäden an anderen', icon: 'car',
    about: 'Die Kfz-Haftpflicht des Mietwagens reicht nicht aus (häufig im Ausland, besonders USA).',
    advice: 'Die Amex erhöht die Haftpflicht des Mietwagens auf 750.000 € (USA: 1 Mio. US-$), wenn mit der Amex bezahlt. Die „Mallorca-Deckung“ der Privathaftpflicht schließt ebenfalls diese Lücke.' },
  { id: 'haftpflicht', name: 'Schäden, die Sie anderen zufügen', icon: 'shield',
    about: 'Privathaftpflicht – zu Hause und auf Reisen.',
    advice: 'Ihre Privathaftpflicht gilt weltweit und immer – sie ist die erste Anlaufstelle. Die Amex-Haftpflicht gilt nur auf mit der Amex bezahlten Reisen und nur nachrangig, also wenn die eigene Haftpflicht nicht zahlt oder nicht ausreicht.' },
  { id: 'reiseunfall', name: 'Unfall auf Reisen', icon: 'alert',
    about: 'Einmalzahlung bei Invalidität oder Tod durch einen Unfall auf einer Reise.',
    advice: 'Unfallversicherungen zahlen feste Summen – mehrere Verträge zahlen hier tatsächlich nebeneinander, nicht nur einmal.' },
  { id: 'pannenhilfe', name: 'Panne und Unfall mit dem eigenen Auto', icon: 'car',
    about: 'Pannenhilfe, Abschleppen, Übernachtung und Rücktransport des Autos.',
    advice: 'Hilfe immer über die Notrufnummer organisieren lassen – bei MLP ist die Pannenhilfe dann unbegrenzt, selbst organisiert nur bis 150 €. Ein Schutzbrief der Kfz-Versicherung oder ein Automobilclub (z. B. ADAC) kann zusätzlich bestehen.' },
  { id: 'einkauf', name: 'Neu gekaufte Sachen', icon: 'gift',
    about: 'Diebstahl oder Beschädigung von gerade gekauften Sachen.',
    advice: 'Der Amex ShopGarant gilt 90 Tage nach dem Kauf mit der Amex, auch bei Beschädigung, und zahlt nach Abzug anderer Leistungen. Die Hausrat zahlt bei Einbruch zu Hause dauerhaft, aber nicht bei einfacher Beschädigung.' },
  { id: 'schadenersatz', name: 'Schadenersatz durchsetzen', icon: 'scale',
    about: 'Jemand hat Sie verletzt oder Ihre Sachen beschädigt – Sie fordern Schadenersatz und Schmerzensgeld.',
    advice: 'Die Rechtsschutzversicherung ist die erste Wahl. Die Amex übernimmt Prozesskosten nur nach Unfall oder Krankheit auf einer mit der Amex bezahlten Reise und nachrangig.' },
  { id: 'notfall-zuhause', name: 'Notfall zu Hause', icon: 'house',
    about: 'Schlüsseldienst, Rohrreinigung, Sanitär- oder Elektronotdienst.',
    advice: 'Bei der MLP-Karte vorher die Notrufnummer anrufen, sonst gibt es kein Geld. Folgeschäden (z. B. Wasserschaden) zahlen Hausrat bzw. Gebäudeversicherung.' },
];

export const topicById = (id: string) => TOPICS.find((t) => t.id === id);
