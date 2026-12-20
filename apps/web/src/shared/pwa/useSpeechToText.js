import { useCallback, useEffect, useRef, useState } from 'react';

export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function useSpeechToText({ lang = 'en-US', onTranscript } = {}) {
  const Ctor = getSpeechRecognitionCtor();
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setError('Speech dictation not supported in this browser.');
      return false;
    }
    setError(null);
    try {
      const rec = new SpeechCtor();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onresult = (event) => {
        const text = Array.from(event.results || [])
          .map((r) => r[0]?.transcript || '')
          .join(' ')
          .trim();
        if (text && typeof onTranscriptRef.current === 'function') {
          onTranscriptRef.current(text);
        }
      };
      rec.onerror = (ev) => {
        setError(ev?.error ? `Mic error: ${ev.error}` : 'Voice capture failed');
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
      return true;
    } catch (err) {
      setError(err?.message || 'Unable to start voice dictation');
      setListening(false);
      return false;
    }
  }, [lang]);

  useEffect(() => () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore cleanup errors
    }
  }, []);

  return {
    supported: Boolean(Ctor),
    listening,
    error,
    start,
    stop,
  };
}
