// Suche in den eigenen Bedingungs-PDFs: findet die Originalstellen mit Seitenzahl. Bewusst ohne Bewertung –
// ob etwas versichert ist, leitet die App daraus nicht ab.

export interface Passage {
  /** Seite im PDF (ab 1). */
  page: number;
  /** Originaltext in Stücken; `hit` markiert die gefundenen Wörter. */
  parts: { text: string; hit: boolean }[];
  /** Wie viele der gesuchten Wörter hier vorkommen. */
  found: number;
}
export interface SearchResult { words: string[]; passages: Passage[]; total: number }

/** Alltagswörter und wie sie in Bedingungen heißen. */
const SYNONYMS: string[][] = [
  ['koffer', 'gepaeck'], ['handy', 'smartphone', 'mobiltelefon'], ['gestohlen', 'geklaut', 'diebstahl', 'entwend'],
  ['einbruch', 'einbrecher'], ['anwalt', 'rechtsanwalt'], ['stornier', 'storno', 'ruecktritt'], ['fahrrad', 'pedelec', 'e-bike'],
  ['hochwasser', 'ueberschwemmung', 'starkregen'], ['kuendig', 'kuendigung'], ['selbstbehalt', 'selbstbeteiligung'],
  ['arzt', 'aerztlich', 'heilbehandlung'], ['auto', 'kraftfahrzeug', 'fahrzeug', 'pkw'], ['mieter', 'mietsach', 'mietwohnung'], ['hund', 'hunde', 'tierhalter'],
];
const STOP = new Set(['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'und', 'oder', 'ist', 'sind', 'bin', 'ich', 'mein', 'meine',
  'meinen', 'meinem', 'meiner', 'wir', 'uns', 'unser', 'unsere', 'mir', 'mich', 'wird', 'wurde', 'hat', 'habe', 'haben', 'mit', 'von', 'vom', 'bei', 'beim', 'auf', 'aus',
  'fuer', 'zum', 'zur', 'was', 'wie', 'wer', 'wenn', 'nicht', 'auch', 'versichert', 'versicherung']);
const CHARS: Record<string, string> = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss', 'ﬁ': 'fi', 'ﬂ': 'fl', '\u00AD': '' };

/** Vereinheitlicht den Text für den Vergleich; `at` nennt zu jedem Zeichen die Stelle im Original. */
function fold(s: string): { t: string; at: number[] } {
  // Umlaute aus Buchstabe + Trema (häufig in PDFs) zählen als ein Zeichen; die Länge bleibt über `at` nachvollziehbar
  let t = '';
  const at: number[] = [];
  for (let i = 0; i < s.length; i++) {
    // Silbentrennung am Zeilenende: „Versiche-\nrung“
    if (s[i] === '-' && /^-[ \t]*\n\s*[a-zäöüß]/.test(s.slice(i, i + 12))) { i += /^-[ \t]*\n\s*/.exec(s.slice(i, i + 12))![0].length - 1; continue; }
    const c = s[i].toLowerCase();
    const x = s[i + 1] === '\u0308' && /[aou]/.test(c) ? c + 'e' : c === '\u0308' ? '' : CHARS[c] ?? (/\s/.test(c) ? ' ' : c);
    for (const y of x) { t += y; at.push(i); }
  }
  return { t, at };
}

/** Wortstamm grob: Endungen weg, damit „Fahrräder“/„Schäden“ auch andere Formen finden. */
const stem = (w: string) => (w.length > 5 ? w.replace(/(?:en|er|es|em|e|n|s)$/, '') : w);

/** Gesuchte Wörter, je Wort alle Formen, nach denen gesucht wird. */
function terms(query: string): { word: string; forms: string[] }[] {
  const words = [...new Set(query.split(/[^\p{L}\p{N}\u0308-]+/u).filter(Boolean))];
  return words.map((word) => {
    const w = stem(fold(word).t);
    const same = SYNONYMS.find((g) => g.some((x) => (w.length > 3 && x.startsWith(w)) || (w.startsWith(x) && w.length - x.length < 4))) ?? [];
    return { word, forms: [...new Set([w, ...same])] };
  }).filter((x) => fold(x.word).t.length > 2 && !STOP.has(fold(x.word).t));
}

const SPAN = 420;

/** Die passendsten Stellen: zuerst solche, an denen die meisten gesuchten Wörter zusammenstehen. */
export function searchPages(pages: string[], query: string, limit = 25): SearchResult {
  const ts = terms(query);
  const found: (Passage & { hits: number })[] = [];
  if (!ts.length) return { words: [], passages: [], total: 0 };
  pages.forEach((text, n) => {
    const { t, at } = fold(text);
    const hits: { from: number; to: number; term: number }[] = [];
    ts.forEach((x, term) => {
      for (const f of x.forms) for (let i = t.indexOf(f); i >= 0; i = t.indexOf(f, i + f.length)) {
        // Kurze Wörter nur am Wortanfang, sonst findet „Rad“ auch „Grad“
        if (f.length < 5 && i > 0 && /[a-z0-9]/.test(t[i - 1])) continue;
        hits.push({ from: at[i], to: at[i + f.length - 1] + 1, term });
      }
    });
    hits.sort((a, b) => a.from - b.from || b.to - a.to);
    for (let i = 0; i < hits.length;) {
      let j = i;
      while (j + 1 < hits.length && hits[j + 1].from - hits[i].from <= SPAN) j++;
      const group = hits.slice(i, j + 1);
      i = j + 1;
      const start = lineStart(text, Math.max(0, group[0].from - 120));
      const end = lineEnd(text, Math.min(text.length, Math.max(...group.map((g) => g.to)) + 160));
      // Inhaltsverzeichnis („Gepäck ........ 12“) nicht als Fundstelle zeigen
      if (/\.{5,}|(?:\. ){5,}/.test(text.slice(lineStart(text, group[0].from), lineEnd(text, group[0].to)))) continue;
      found.push({ page: n + 1, parts: mark(text, start, end, group), found: new Set(group.map((g) => g.term)).size, hits: group.length });
    }
  });
  found.sort((a, b) => b.found - a.found || b.hits - a.hits || a.page - b.page);
  return { words: ts.map((x) => x.word), total: found.length, passages: found.slice(0, limit).map(({ hits: _h, ...p }) => p) };
}

const lineStart = (s: string, i: number) => s.lastIndexOf('\n', Math.max(0, i - 1)) + 1;
const lineEnd = (s: string, i: number) => { const e = s.indexOf('\n', i); return e < 0 ? s.length : e; };

function mark(text: string, start: number, end: number, hits: { from: number; to: number }[]): Passage['parts'] {
  const parts: Passage['parts'] = [];
  let pos = start;
  for (const g of hits) {
    if (g.to <= pos) continue;
    const from = Math.max(g.from, pos);
    if (from > pos) parts.push({ text: text.slice(pos, from), hit: false });
    parts.push({ text: text.slice(from, g.to), hit: true });
    pos = g.to;
  }
  if (pos < end) parts.push({ text: text.slice(pos, end), hit: false });
  return parts;
}
