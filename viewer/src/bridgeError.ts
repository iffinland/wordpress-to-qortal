/** A refused or failed Qortal request, always with readable text. */
export class QortalRequestError extends Error {
  readonly code: string;
  constructor(message: string, code = '') {
    super(message);
    this.name = 'QortalRequestError';
    this.code = code;
  }
}

/**
 * The Qortal bridge rejects with a plain object ({ error, code, message }) or a
 * string, not with an Error. Without this step the reason is lost.
 */
export function toBridgeError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === 'string' && value) return new QortalRequestError(value);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.error && typeof record.error === 'object') return toBridgeError(record.error);
    const error = typeof record.error === 'string' ? record.error : '';
    const message = typeof record.message === 'string' ? record.message : '';
    const code = typeof record.code === 'string' ? record.code : error;
    return new QortalRequestError(message || error || JSON.stringify(value), message || error ? code : 'UNKNOWN');
  }
  return new QortalRequestError('Qortal Hub did not give a reason.', 'UNKNOWN');
}

/**
 * True when the request may have been carried out although no answer came: a
 * timeout or a broken connection to Hub. Any other error of a group publish
 * comes from Hub before it publishes the first item; later failures are listed
 * per item in the answer. (Hub 3.1.0, publishMultipleQDNResources)
 */
export function outcomeUnknown(error: unknown): boolean {
  const { message, code } = toBridgeError(error) as QortalRequestError;
  return /^(UNKNOWN|timeout)$/i.test(code || '') ||
    /tim(ed|e)[ -]?out|QAPP_BRIDGE_ERROR|MessageChannel|request failed|an error has occurred|empty response/i.test(
      message + ' ' + (code || '')
    );
}
