import { captureAttachment } from '../../lib/attachmentCapture.js';

/** One picked file as QDN resources for a batch, named by its SHA-256 like every attachment. */
export async function captureFile(file: File, options: { publicNode: boolean; onProgress: (message: string) => void }) {
  options.onProgress('Reading "' + file.name + '"…');
  const result: any = await captureAttachment(file, { publicNode: options.publicNode, onProgress: (part: number) => options.onProgress('Reading "' + file.name + '": ' + Math.round(part * 100) + '%') });
  if (!result.ok) throw new Error(result.message);
  return {
    capture: result,
    resource: { stage: 'attachment', service: result.service, identifier: result.identifier, file: result.blob, sha256: result.sha256, filename: result.filename, title: result.title, reuseIfReady: true }
  };
}
