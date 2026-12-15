// ============================================================================
// Mave AI Voice Engine — Bidirectional STT, Sentence-Chunked TTS & Mic Analyser
// ============================================================================

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isSpeechSynthesisSupported() {
  if (typeof window === 'undefined') return false;
  return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function listEnglishVoices() {
  if (!isSpeechSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const english = voices.filter((v) => /^en/i.test(v.lang));
  return english.length > 0 ? english : voices;
}

export function pickPreferredVoice(voiceURI = '') {
  const voices = listEnglishVoices();
  if (!voices.length) return null;
  if (voiceURI) {
    const exact = voices.find((v) => v.voiceURI === voiceURI);
    if (exact) return exact;
  }
  const priority = [
    /google uk english male/i,
    /daniel/i,
    /ryan/i,
    /guy/i,
    /google us english/i,
    /aria/i,
    /samantha/i,
    /natural/i,
  ];
  for (const re of priority) {
    const match = voices.find((v) => re.test(v.name));
    if (match) return match;
  }
  return voices[0];
}

export function stripMarkdownForSpeech(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]{1,3}/g, ' ')
    .replace(/\|/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoSpeechChunks(text, maxLen = 190) {
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    const part = s.trim();
    if (!part) continue;
    if ((buf + ' ' + part).trim().length <= maxLen) {
      buf = (buf + ' ' + part).trim();
    } else {
      if (buf) chunks.push(buf);
      if (part.length <= maxLen) {
        buf = part;
      } else {
        const words = part.split(/\s+/);
        let sub = '';
        for (const w of words) {
          if ((sub + ' ' + w).trim().length <= maxLen) {
            sub = (sub + ' ' + w).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        buf = sub;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

let activeSpeakSession = 0;

export function stopSpeaking() {
  activeSpeakSession += 1;
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakText(
  text,
  {
    rate = 1.06,
    pitch = 0.98,
    voiceURI = '',
    onStart,
    onEnd,
    onBoundary,
  } = {}
) {
  if (!isSpeechSynthesisSupported()) {
    onEnd?.();
    return () => {};
  }

  stopSpeaking();
  const sessionId = activeSpeakSession;
  const chunks = splitIntoSpeechChunks(text);
  if (chunks.length === 0) {
    onEnd?.();
    return () => {};
  }

  const voice = pickPreferredVoice(voiceURI);
  let idx = 0;
  let started = false;

  const speakNext = () => {
    if (sessionId !== activeSpeakSession) return;
    if (idx >= chunks.length) {
      onEnd?.();
      return;
    }

    const utt = new SpeechSynthesisUtterance(chunks[idx]);
    if (voice) utt.voice = voice;
    utt.rate = Math.min(1.6, Math.max(0.7, Number(rate) || 1.06));
    utt.pitch = Math.min(1.4, Math.max(0.6, Number(pitch) || 0.98));

    utt.onstart = () => {
      if (sessionId !== activeSpeakSession) return;
      if (!started) {
        started = true;
        onStart?.();
      }
    };

    utt.onboundary = () => {
      if (sessionId !== activeSpeakSession) return;
      onBoundary?.();
    };

    utt.onend = () => {
      if (sessionId !== activeSpeakSession) return;
      idx += 1;
      speakNext();
    };

    utt.onerror = () => {
      if (sessionId !== activeSpeakSession) return;
      idx += 1;
      speakNext();
    };

    try {
      window.speechSynthesis.speak(utt);
    } catch {
      onEnd?.();
    }
  };

  speakNext();

  return () => {
    if (sessionId === activeSpeakSession) {
      stopSpeaking();
      onEnd?.();
    }
  };
}

/**
 * Live Web Audio API microphone amplitude sampler for reactive HUD visuals.
 */
export async function createMicLevelMonitor(onLevel) {
  if (
    typeof window === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return () => {};
  }

  let stream = null;
  let audioCtx = null;
  let rafId = null;
  let stopped = false;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }
    audioCtx = new AudioCtx();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (stopped) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        sum += data[i];
      }
      const avg = sum / (data.length * 255);
      onLevel?.(Math.min(1, avg * 2.6));
      rafId = window.requestAnimationFrame(tick);
    };
    tick();
  } catch {
    // Mic permission denied or unavailable — SpeechRecognition may still work or show error
  }

  return () => {
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (stream) {
      stream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
    }
    onLevel?.(0);
  };
}

/**
 * Starts a SpeechRecognition session (single command or continuous wake-word mode).
 */
export function startSpeechSession({
  continuous = false,
  lang = 'en-US',
  onInterim,
  onFinal,
  onError,
  onEnd,
} = {}) {
  const Ctor =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Ctor) {
    onError?.('Speech recognition is not supported in this browser.');
    return () => {};
  }

  const recognition = new Ctor();
  recognition.continuous = Boolean(continuous);
  recognition.interimResults = true;
  recognition.lang = lang;
  recognition.maxAlternatives = 1;

  let manuallyStopped = false;

  recognition.onresult = (event) => {
    let interim = '';
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const transcript = res[0]?.transcript || '';
      if (res.isFinal) {
        finalText += transcript;
      } else {
        interim += transcript;
      }
    }
    if (interim) onInterim?.(interim.trim());
    if (finalText.trim()) onFinal?.(finalText.trim());
  };

  recognition.onerror = (event) => {
    const code = event?.error || 'unknown';
    if (code === 'aborted' || (code === 'no-speech' && continuous)) return;
    const readable =
      code === 'not-allowed'
        ? 'Microphone access was blocked. Allow microphone permission in your browser.'
        : code === 'no-speech'
          ? 'No speech detected. Try speaking closer to your microphone.'
          : `Voice recognition error: ${code}`;
    onError?.(readable, code);
  };

  recognition.onend = () => {
    onEnd?.(manuallyStopped);
  };

  try {
    recognition.start();
  } catch (err) {
    onError?.(err?.message || 'Could not start voice recognition.');
  }

  return () => {
    manuallyStopped = true;
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

const WAKE_WORD_RE = /^(?:hey\s+|ok(?:ay)?\s+|yo\s+)?mave[\s,.:!?-]*(.*)$/i;

export function extractWakeCommand(transcript) {
  const trimmed = String(transcript || '').trim();
  const match = trimmed.match(WAKE_WORD_RE);
  if (!match) return { matched: false, command: '' };
  return { matched: true, command: (match[1] || '').trim() };
}
