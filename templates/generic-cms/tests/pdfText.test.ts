// @vitest-environment node
// Exercises the real pdfjs-dist build (no mock) so a library upgrade that
// changes the fake-worker or text-content API fails here, not in a reader's Hub.
import { describe, expect, it } from 'vitest';
import { extractPdfText, PDF_MAX_PAGES } from '../src/lib/pdfText.js';

function buildPdf(pageTexts: string[]): Uint8Array {
  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1: catalog, 2: pages, 3: font, then a page + content stream per page.
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  let next = 4;
  for (const text of pageTexts) {
    const pageId = next;
    const contentId = next + 1;
    next += 2;
    pageIds.push(pageId);
    const stream = `BT /F1 18 Tf 40 700 Td (${text}) Tj ET`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < next; id += 1) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let id = 1; id < next; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

describe('extractPdfText with the bundled pdfjs-dist', () => {
  it('extracts the text of every page', async () => {
    const result = await extractPdfText(buildPdf(['Hello PDF', 'Second page']));
    expect(result.pages).toBe(2);
    expect(result.truncated).toBe(false);
    expect(result.text).toContain('Hello PDF');
    expect(result.text).toContain('Second page');
  });

  it('stops at the page limit and reports truncation', async () => {
    const texts = Array.from({ length: PDF_MAX_PAGES + 2 }, (_, index) => `Page ${index + 1}`);
    const result = await extractPdfText(buildPdf(texts));
    expect(result.pages).toBe(PDF_MAX_PAGES + 2);
    expect(result.truncated).toBe(true);
    expect(result.text).toContain(`Page ${PDF_MAX_PAGES}`);
    expect(result.text).not.toContain(`Page ${PDF_MAX_PAGES + 1}`);
  });

  it('rejects bytes that are not a PDF', async () => {
    await expect(extractPdfText(new TextEncoder().encode('not a pdf'))).rejects.toThrow();
  });
});
