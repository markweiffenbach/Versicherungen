// pdf.js im Browser: lädt die mitgelieferte Bibliothek erst bei Bedarf, liest Text und zeichnet Seiten.
// Alles läuft lokal im Web Worker „pdf.worker.mjs“ – es werden keine Daten verschickt.
import { extractPdfText, type PdfJsLike, type PdfText } from '../core/pdftext';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let lib: Promise<PdfJs> | null = null;

function load(): Promise<PdfJs> {
  lib ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.mjs', location.href).href;
    return m;
  });
  return lib;
}

export async function readPdf(data: Uint8Array, maxPages?: number): Promise<PdfText> {
  return extractPdfText(data, (await load()) as unknown as PdfJsLike, maxPages);
}

/** Zeichnet alle Seiten (oder nur die Seite `only`) als Bilder für die Ansicht des Originals in der App. */
export async function renderPdf(data: Uint8Array, target: HTMLElement, width: number, only?: number): Promise<void> {
  const pdfjs = await load();
  const task = pdfjs.getDocument({ data: data.slice(), useSystemFonts: true });
  const doc = await task.promise;
  try {
    for (let n = only ?? 1; n <= Math.min(doc.numPages, only ?? 30); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 3);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = 'pdf-page';
      target.append(canvas);
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    }
  } finally {
    await task.destroy();
  }
}
