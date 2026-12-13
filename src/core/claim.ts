// Schadenfall-Assistent: Wo zuerst melden, was sofort tun, welche Unterlagen, bis wann – und ein Mail-Entwurf.
import { CoverageEntry, LINES, Product, Topic, contractProduct, coverageByTopic, topicById } from './catalog';
import type { Contact } from './catalog/types';
import { formatDE } from './dates';
import type { Contract, InsDocument, LineId } from './model';

/** Ein Schadenfall – entweder ein Thema über mehrere Verträge (z. B. Gepäck) oder ein bestimmter Vertrag. */
export type ClaimCase = { kind: 'topic'; topicId: string } | { kind: 'contract'; contractId: string };

export interface ClaimStep { title: string; text: string }
export interface ClaimTarget { contract: Contract; product?: Product; entry?: CoverageEntry; role: string; deadline: string; contacts: Contact[]; note?: string }
export interface ClaimPlan { title: string; intro?: string; targets: ClaimTarget[]; steps: ClaimStep[]; documents: string[] }

/** Meldefristen laut Bedingungen (vereinfacht). */
const DEADLINE: Record<string, string> = {
  'domcura-ks-haftpflicht': 'innerhalb einer Woche melden – auch wenn noch niemand Geld verlangt',
  'domcura-ks-hausrat': 'unverzüglich melden; Einbruch, Raub und Fahrraddiebstahl sofort bei der Polizei anzeigen',
  'domcura-ks-rechtsschutz': 'vor dem Beauftragen eines Anwalts melden und die Deckungszusage abwarten',
  'amex-platinum': 'unverzüglich melden; Gepäckverspätung innerhalb von 15 Tagen; Kosten im Ausland vorher über den Notruf genehmigen lassen',
  'mlp-platinum': 'unverzüglich melden; Notfall-Hilfe und Rücktransport vorher über das Notfall-Telefon',
};
const LINE_DEADLINE: Partial<Record<LineId, string>> = {
  unfall: 'unverzüglich melden. Üblich: Invalidität muss innerhalb von 15 Monaten nach dem Unfall eingetreten und ärztlich festgestellt sein; Todesfall innerhalb von 48 Stunden melden',
  kfz: 'innerhalb einer Woche melden',
};

const DOCS_BY_TOPIC: Record<string, string[]> = {
  gepaeck: ['Schadenbestätigung der Airline bzw. des Hotels (PIR)', 'Polizeiliche Anzeige bei Diebstahl', 'Flugticket und Gepäckabschnitt', 'Kaufbelege oder Fotos der Sachen', 'Abrechnung der Airline bzw. der ersten Versicherung'],
  gepaeckverspaetung: ['Bestätigung der verspäteten Ankunft (PIR)', 'Belege für Ersatzkäufe', 'Flugticket und Gepäckabschnitt'],
  reiseruecktritt: ['Buchungsbestätigung und Stornorechnung', 'Ärztliches Attest mit Diagnose', 'Zahlungsnachweis (z. B. Kartenabrechnung)'],
  reiseabbruch: ['Buchungsbestätigung', 'Ärztliches Attest', 'Belege für Rückreise und nicht genutzte Leistungen'],
  auslandskranken: ['Arzt- und Krankenhausrechnungen (mit Diagnose, Name, Datum)', 'Rezepte und Apothekenbelege', 'Nachweis der Reisedaten'],
  flugverspaetung: ['Bestätigung der Airline über Verspätung oder Ausfall', 'Belege für Hotel, Essen, Ersatztransport', 'Flugticket'],
  'mietwagen-kasko': ['Mietvertrag und Zahlungsnachweis', 'Schadenprotokoll des Vermieters', 'Polizeibericht bei Unfall oder Diebstahl', 'Rechnung des Vermieters über die Selbstbeteiligung'],
  'mietwagen-haftpflicht': ['Mietvertrag', 'Unfallbericht und Polizeiprotokoll', 'Forderungsschreiben des Geschädigten'],
  haftpflicht: ['Fotos vom Schaden', 'Name und Anschrift des Geschädigten und von Zeugen', 'Rechnung oder Kostenvoranschlag', 'Schreiben des Geschädigten'],
  reiseunfall: ['Ärztliche Berichte', 'Unfallbericht bzw. Polizeiprotokoll', 'Nachweis der Reise'],
  pannenhilfe: ['Rechnung von Werkstatt oder Abschleppdienst', 'Hotel- und Fahrtkostenbelege'],
  einkauf: ['Kaufbeleg und Kartenabrechnung', 'Polizeiliche Anzeige bei Diebstahl', 'Fotos des Schadens bzw. Reparaturrechnung'],
  schadenersatz: ['Schreiben der Gegenseite', 'Verträge, Rechnungen, Fotos', 'Notizen zum Ablauf mit Datum'],
  'notfall-zuhause': ['Rechnung des Notdienstes'],
};
const DOCS_BY_LINE: Partial<Record<LineId, string[]>> = {
  haftpflicht: DOCS_BY_TOPIC.haftpflicht,
  hausrat: ['Polizeiliche Anzeige und Stehlgutliste bei Einbruch oder Diebstahl', 'Fotos vom Schaden', 'Kaufbelege, Fotos, Rechnungen der Sachen', 'Rechnungen für Reparatur oder Notmaßnahmen'],
  rechtsschutz: DOCS_BY_TOPIC.schadenersatz,
  unfall: ['Ärztliche Berichte und Atteste', 'Unfallbericht (wie, wo, wann)', 'Bei Arbeitsunfall: Meldung an den Arbeitgeber'],
  kfz: ['Unfallbericht, Fotos, Daten des Unfallgegners', 'Polizeiprotokoll'],
};

/** Leistungen, die bei einem Thema nur in Sonderfällen zahlen (wird angezeigt und nach hinten sortiert). */
const TOPIC_NOTE: Record<string, Record<string, string>> = {
  gepaeck: { 'domcura-ks-hausrat': 'nur bei Einbruch (z. B. ins Hotelzimmer) oder Raub – nicht bei Verlust oder einfachem Diebstahl' },
  einkauf: { 'domcura-ks-hausrat': 'nur bei Einbruch zu Hause, nicht bei Beschädigung' },
};

/** Reihenfolge: zuerst, wer vorrangig und ohne Sonderbedingung zahlt, zuletzt die nachrangigen (z. B. Amex). */
function rankOf(e: CoverageEntry, topicId?: string): number {
  if (/nachrangig|subsidiär/i.test(e.benefit.rank ?? '')) return 3;
  if (topicId && TOPIC_NOTE[topicId]?.[e.product.id]) return 2;
  return e.contract.line === 'karte' ? 1 : 0;
}

export function claimPlan(cs: ClaimCase, contracts: Contract[], docsOf: (id: string) => InsDocument[]): ClaimPlan | undefined {
  if (cs.kind === 'topic') {
    const topic = topicById(cs.topicId);
    if (!topic) return undefined;
    const cov = coverageByTopic(contracts, docsOf).find((x) => x.topic.id === topic.id)!;
    const entries = [...cov.entries].sort((a, b) => rankOf(a, topic.id) - rankOf(b, topic.id));
    const seen = new Set<string>();
    const targets: ClaimTarget[] = [];
    for (const e of entries) {
      if (seen.has(e.contract.id)) continue;
      seen.add(e.contract.id);
      targets.push({ contract: e.contract, product: e.product, entry: e, contacts: e.product.contacts,
        note: TOPIC_NOTE[topic.id]?.[e.product.id],
        role: targets.length === 0 ? 'Zuerst hier melden' : rankOf(e, topic.id) === 3 ? 'Danach: Rest einreichen (zahlt nachrangig)' : 'Zusätzlich bzw. für den Rest',
        deadline: DEADLINE[e.product.id] ?? 'unverzüglich melden' });
    }
    return { title: topic.name, intro: topic.advice, targets, steps: stepsOf(targets.map((t) => t.product!), topic), documents: DOCS_BY_TOPIC[topic.id] ?? [] };
  }
  const c = contracts.find((x) => x.id === cs.contractId);
  if (!c) return undefined;
  const p = contractProduct(c);
  const target: ClaimTarget = { contract: c, product: p, role: 'Hier melden', contacts: p?.contacts ?? [],
    deadline: (p && DEADLINE[p.id]) ?? LINE_DEADLINE[c.line] ?? 'unverzüglich melden' };
  const steps = p ? stepsOf([p]) : [
    { title: 'Schaden begrenzen', text: 'Alles tun, damit der Schaden nicht größer wird – die Kosten dafür trägt in der Regel der Versicherer.' },
    { title: 'Unverzüglich melden', text: 'Beim Versicherer bzw. über die Kontakte im Versicherungsschein. Versicherungsnummer bereithalten.' },
    { title: 'Nachweise sichern', text: 'Fotos, Belege, Namen von Zeugen. Nichts wegwerfen, bis der Versicherer es freigibt.' },
  ];
  return { title: LINES[c.line].name, targets: [target], steps, documents: DOCS_BY_LINE[c.line] ?? DOCS_BY_TOPIC.haftpflicht };
}

function stepsOf(products: Product[], topic?: Topic): ClaimStep[] {
  const out: ClaimStep[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const s = p.sections.find((x) => x.id === 'schaden');
    for (const it of s?.items ?? []) {
      const text = typeof it.text === 'string' ? it.text : Object.values(it.text)[0];
      out.push({ title: products.length > 1 ? `${p.name}: ${it.title ?? ''}` : it.title ?? '', text });
    }
  }
  if (topic && !out.length) out.push({ title: 'Worauf achten', text: topic.advice });
  return out;
}

export interface ClaimMail { date?: string; place?: string; what: string; amount?: string; name?: string }

/** Mail-Entwurf an den Versicherer (öffnet sich in Mail; die App verschickt nichts selbst). */
export function claimMail(t: ClaimTarget, m: ClaimMail, documents: string[]): { to: string; subject: string; body: string; href: string } {
  const to = t.contacts.find((k) => k.href?.startsWith('mailto:'))?.href?.slice(7) ?? '';
  const nr = t.contract.number !== 'ohne Nummer' ? t.contract.number : '';
  const date = m.date ? formatDE(m.date) : '';
  const subject = ['Schadenmeldung', nr ? `Vertrag ${nr}` : t.product?.name ?? '', date ? `Schaden vom ${date}` : ''].filter(Boolean).join(' – ');
  const body = [
    'Sehr geehrte Damen und Herren,', '',
    'hiermit melde ich folgenden Schaden:', '',
    nr ? `Versicherungsnummer: ${nr}` : `Vertrag: ${t.product?.name ?? ''}`,
    m.name || t.contract.holder ? `Versicherungsnehmer/in: ${m.name || t.contract.holder}` : '',
    date ? `Schadentag: ${date}` : '',
    m.place ? `Schadenort: ${m.place}` : '',
    m.amount ? `Geschätzte Schadenhöhe: ${m.amount}` : '', '',
    'Was ist passiert?', m.what || '(bitte schildern)', '',
    documents.length ? 'Folgende Unterlagen füge ich bei bzw. reiche ich nach:' : '',
    ...documents.map((d) => `– ${d}`), documents.length ? '' : '',
    'Bitte bestätigen Sie mir den Eingang und teilen Sie mir die Schadennummer mit.', '',
    'Mit freundlichen Grüßen', m.name || t.contract.holder || '',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { to, subject, body, href };
}

/** Themen, die als „Was ist passiert?“ angeboten werden – nur solche, die ein Vertrag abdeckt. */
export function claimTopics(contracts: Contract[], docsOf: (id: string) => InsDocument[]): { topic: Topic; contracts: number }[] {
  return coverageByTopic(contracts, docsOf).filter((t) => t.contracts > 0).map((t) => ({ topic: t.topic, contracts: t.contracts }));
}
