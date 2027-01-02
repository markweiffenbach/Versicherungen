// Text aus PDF-Dokumenten lesen – vollständig auf dem Gerät (pdf.js, mitgeliefert, ohne Netzwerkzugriff).
// pdf.js liefert Textstücke mit Position; daraus werden Zeilen gebaut. Spalten (z. B. „Versicherungsnummer   123“
// oder Tabellen mit Netto/VSt/Brutto) werden durch drei Leerzeichen getrennt, damit die Auswertung sie erkennt.

export interface TextPiece { str: string; x: number; y: number; w: number; h: number }

/** Zeilen einer Seite in Lesereihenfolge (oben nach unten, links nach rechts). */
export function layoutLines(pieces: TextPiece[]): string[] {
  const items = pieces.filter((p) => p.str.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; items: TextPiece[] }[] = [];
  for (const it of items) {
    const tol = Math.max(2, 0.45 * (it.h || 8));
    const line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
    if (line) line.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  lines.sort((a, b) => b.y - a.y);
  return lines.map((l) => {
    const sorted = l.items.sort((a, b) => a.x - b.x);
    let out = '';
    let prev: TextPiece | null = null;
    for (const it of sorted) {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        const charW = prev.str.length ? prev.w / prev.str.length : (prev.h || 8) * 0.5;
        if (gap > Math.max(charW * 2.2, 7)) out += '   ';
        else if (gap > charW * 0.2 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
      }
      out += it.str;
      prev = it;
    }
    return out.replace(/\s+$/, '');
  });
}

export interface PdfText { pages: string[]; pageCount: number }

/** Minimale Schnittstelle von pdf.js, damit der Rechenkern ohne Browser testbar bleibt. */
export interface PdfJsLike {
  getDocument(src: Record<string, unknown>): { promise: Promise<PdfDocLike>; destroy(): Promise<void> };
}
interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
}

export async function extractPdfText(data: Uint8Array, pdfjs: PdfJsLike, maxPages = 30): Promise<PdfText> {
  // Kopie übergeben: pdf.js übernimmt den Puffer in seinen Worker.
  const task = pdfjs.getDocument({ data: data.slice(), disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const pieces: TextPiece[] = [];
      for (const raw of content.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
        if (typeof raw.str !== 'string' || !raw.transform) continue;
        pieces.push({ str: raw.str, x: raw.transform[4], y: raw.transform[5], w: raw.width ?? 0, h: raw.height ?? Math.abs(raw.transform[3]) });
      }
      pages.push(layoutLines(pieces).join('\n'));
    }
    return { pages, pageCount: doc.numPages };
  } finally {
    await task.destroy();
  }
}
