/**
 * Lazy PDF text extraction. pdfjs-dist is imported only when a reader clicks a
 * PDF preview, so it never loads for ordinary pages. The worker runs on the
 * main thread (fake worker) to avoid cross-origin worker loading inside Hub.
 */
export const PDF_MAX_PAGES = 30;
export const PDF_MAX_CHARS = 100000;

async function openPdf(bytes, options) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
  await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  // pdf.js takes ownership of the buffer, so every call gets its own copy.
  return pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, ...options });
}

/**
 * Draw the pages of a PDF onto canvases inside `container`, at most
 * PDF_MAX_PAGES. Throws when this webview cannot draw, so the caller can fall
 * back to the extracted text.
 */
export async function renderPdfPages(bytes, container, options = {}) {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('This device cannot draw PDF pages.');
  const task = await openPdf(bytes, { useSystemFonts: true });
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, PDF_MAX_PAGES);
    const width = Math.max(280, Math.min(options.width || container.clientWidth || 800, 1100));
    const density = Math.min(window.devicePixelRatio || 1, 2);
    for (let number = 1; number <= pages; number += 1) {
      if (options.cancelled && options.cancelled()) break;
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (width / base.width) * density });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = 'attachment-preview__page';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Page ' + number + ' of ' + doc.numPages);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      page.cleanup();
      if (options.cancelled && options.cancelled()) break;
      container.appendChild(canvas);
      if (options.onPage) options.onPage(number, doc.numPages);
    }
    return { pages: doc.numPages, truncated: doc.numPages > pages };
  } finally {
    await task.destroy();
  }
}

export async function extractPdfText(bytes) {
  const doc = await (await openPdf(bytes, { disableFontFace: true, useSystemFonts: false })).promise;
  const pages = Math.min(doc.numPages, PDF_MAX_PAGES);
  let text = '';
  for (let number = 1; number <= pages && text.length < PDF_MAX_CHARS; number += 1) {
    const page = await doc.getPage(number);
    const content = await page.getTextContent();
    text += content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join('') + '\n\n';
  }
  const truncated = doc.numPages > pages || text.length > PDF_MAX_CHARS;
  return { text: text.slice(0, PDF_MAX_CHARS).trim(), truncated, pages: doc.numPages };
}
