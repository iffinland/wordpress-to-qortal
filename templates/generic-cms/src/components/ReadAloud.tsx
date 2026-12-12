import { useEffect, useRef, useState, type RefObject } from 'react';
import { pickVoice, readVoiceChoice, speechPieces, writeVoiceChoice } from '../lib/readAloud.js';
import { AttachmentIcon } from './AttachmentIcons';
import { FloatingPlayer } from './FloatingPlayer';

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null);

/** Voices arrive late on some systems. No voice means no button at all. */
function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const engine = synth();
    if (!engine) return undefined;
    const read = () => setVoices(engine.getVoices());
    read();
    engine.addEventListener?.('voiceschanged', read);
    return () => engine.removeEventListener?.('voiceschanged', read);
  }, []);
  return voices;
}

/** Reads the article with a voice of the visitor's own device. Nothing is sent anywhere. */
export function ReadAloud(props: { articleRef: RefObject<HTMLElement | null> }) {
  const voices = useVoices();
  const [choice, setChoice] = useState(() => readVoiceChoice());
  const [rate, setRate] = useState(1);
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [progress, setProgress] = useState(0);
  const at = useRef(0);
  const run = useRef(0);
  const marked = useRef<Element | null>(null);
  const voice = pickVoice(voices, choice);

  const mark = (element: Element | null) => {
    marked.current?.classList.remove('is-being-read');
    element?.classList.add('is-being-read');
    marked.current = element;
  };
  /** Pause is "stop and remember": the engines' own pause is unreliable. */
  const halt = (next: 'idle' | 'paused') => {
    run.current += 1;
    synth()?.cancel();
    mark(null);
    if (next === 'idle') { at.current = 0; setProgress(0); }
    setState(next);
  };
  useEffect(() => () => { run.current += 1; synth()?.cancel(); marked.current?.classList.remove('is-being-read'); }, []);

  const play = (settings: { voice?: SpeechSynthesisVoice | null; rate?: number } = {}) => {
    const engine = synth();
    const pieces = props.articleRef.current ? speechPieces(props.articleRef.current) : [];
    if (!engine || pieces.length === 0) return;
    run.current += 1;
    const current = run.current;
    engine.cancel();
    setState('playing');
    const next = () => {
      if (current !== run.current) return;
      const piece = pieces[at.current];
      if (!piece) { halt('idle'); return; }
      setProgress(at.current / pieces.length);
      mark(piece.element);
      const utterance = new SpeechSynthesisUtterance(piece.text);
      const speaker = settings.voice === undefined ? voice : settings.voice;
      if (speaker) { utterance.voice = speaker; utterance.lang = speaker.lang; }
      utterance.rate = settings.rate || rate;
      utterance.onend = () => { if (current === run.current) { at.current += 1; next(); } };
      utterance.onerror = () => { if (current === run.current) halt('paused'); };
      engine.speak(utterance);
    };
    next();
  };

  if (voices.length === 0) return null;
  const started = state !== 'idle';
  return (
    <FloatingPlayer active={started} className="listen--voice">
      <span className="listen__title"><AttachmentIcon kind="audio" />{started ? 'Reading aloud' : 'Listen to this article'}</span>
      <span className="listen__actions">
        {state === 'playing'
          ? <button type="button" className="button" onClick={() => halt('paused')}>Pause</button>
          : <button type="button" className="button" onClick={() => play()}>{state === 'paused' ? 'Continue' : 'Play'}</button>}
        {started ? <button type="button" className="button button--ghost" onClick={() => halt('idle')}>Stop</button> : null}
      </span>
      {started ? (
        <>
          <progress className="listen__progress" value={progress} max={1} aria-label="Part of the article that has been read" />
          <label className="listen__option">Voice
            <select value={voice ? voice.voiceURI : ''} onChange={(event) => {
              const selected = voices.find((entry) => entry.voiceURI === event.target.value) || null;
              setChoice(event.target.value);
              writeVoiceChoice(event.target.value);
              if (state === 'playing') play({ voice: selected });
            }}>
              {voices.map((entry) => <option key={entry.voiceURI} value={entry.voiceURI}>{entry.name} ({entry.lang})</option>)}
            </select>
          </label>
          <label className="listen__option">Speed
            <select value={rate} onChange={(event) => { const next = Number(event.target.value); setRate(next); if (state === 'playing') play({ rate: next }); }}>
              {[0.8, 1, 1.2, 1.5, 1.8].map((value) => <option key={value} value={value}>{value}×</option>)}
            </select>
          </label>
        </>
      ) : null}
    </FloatingPlayer>
  );
}
