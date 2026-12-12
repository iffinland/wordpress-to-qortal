/** Splits an article into short pieces for the speech engine of the device. */

const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,td,th,figcaption';
const SKIP = '.qms-attachment,.qms-downloads,pre,audio,video,[aria-hidden="true"]';
const MAX_PIECE = 220;

/** Some engines stop in the middle of a long text, so no piece is long. */
export function splitSpeech(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const pieces = [];
  let current = '';
  for (const sentence of clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean]) {
    for (const word of sentence.length > MAX_PIECE ? sentence.split(/(?<=\s)/) : [sentence]) {
      if (current && (current + word).length > MAX_PIECE) { pieces.push(current.trim()); current = ''; }
      current += word;
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces;
}

/** @param {Element} root */
export function speechPieces(root) {
  const pieces = [];
  for (const element of Array.from(root.querySelectorAll(BLOCKS))) {
    // A list item or quote that holds paragraphs is read through them.
    // Its own words next to them ("Text<ul>…") are still read.
    if (element.closest(SKIP)) continue;
    const own = element.querySelector(BLOCKS)
      ? Array.from(element.childNodes).filter((node) => node.nodeType === 3 || (node.nodeType === 1 && !/** @type {Element} */ (node).matches(BLOCKS + ',ul,ol,table,div,figure,' + SKIP))).map((node) => node.textContent).join('')
      : element.textContent;
    for (const text of splitSpeech(own)) pieces.push({ element, text });
  }
  return pieces;
}

const VOICE_KEY = 'qms-cms-read-aloud-voice@1';
export function readVoiceChoice(storage = globalThis.localStorage) {
  try { return storage.getItem(VOICE_KEY) || ''; } catch { return ''; }
}
export function writeVoiceChoice(value, storage = globalThis.localStorage) {
  try { storage.setItem(VOICE_KEY, value); } catch { /* preference only */ }
}

/** The reader's earlier choice, else the device default. */
export function pickVoice(voices, stored) {
  return voices.find((voice) => voice.voiceURI === stored) || voices.find((voice) => voice.default) || voices[0] || null;
}
