// ============================================================================
// Mave AI Voice Engine
//  - audioBus:      shared mutable level + spectrum (read by canvas, NO React state)
//  - Streaming TTS: speaks sentence-by-sentence WHILE the model is still typing
//  - Recognizer:    push-to-talk + continuous mode with auto-restart
//  - Wake word:     fuzzy "Hey Mave" matching (handles mis-hearings)
// ============================================================================

export const SPECTRUM_BANDS = 64;

/** Shared, mutable audio state. Written by mic/TTS, read every frame by canvases. */
export function createAudioBus() {
  return {
    level: 0, // 0..1 smoothed loudness
    spectrum: new Float32Array(SPECTRUM_BANDS), // 0..1 per band
    source: 'none', // 'mic' | 'tts' | 'none'
    pulse: 0, // 0..1 impulse (word boundary / loud peak) — decays in renderer
  };
}

export function resetAudioBus(bus) {
  if (!bus) return;
  bus.level = 0;
  bus.pulse = 0;
  bus.source = 'none';
  bus.spectrum.fill(0);
}

// ---------------------------------------------------------------------------
// Support checks & voices
// ---------------------------------------------------------------------------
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
    /microsoft (ryan|guy|davis|christopher).*online/i,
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

// ---------------------------------------------------------------------------
// Text cleanup for speech
// ---------------------------------------------------------------------------
export function stripMarkdownForSpeech(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|\s)[*_~>-]{1,3}(?=\s)/g, ' ')
    .replace(/[*_~]/g, '')
    .replace(/\|/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits an over-long sentence on commas / words so each utterance stays short (Chrome TTS stalls on long ones). */
function hardSplit(text, maxLen) {
  if (text.length <= maxLen) return [text];
  const out = [];
  let buf = '';
  for (const piece of text.split(/(?<=[,;:])\s+/)) {
    if ((buf + ' ' + piece).trim().length <= maxLen) {
      buf = (buf + ' ' + piece).trim();
      continue;
    }
    if (buf) out.push(buf);
    if (piece.length <= maxLen) {
      buf = piece;
    } else {
      let sub = '';
      for (const w of piece.split(/\s+/)) {
        if ((sub + ' ' + w).trim().length <= maxLen) sub = (sub + ' ' + w).trim();
        else {
          if (sub) out.push(sub);
          sub = w;
        }
      }
      buf = sub;
    }
  }
  if (buf) out.push(buf);
  return out;
}

const SENTENCE_END_RE = /[.!?]+["')\]]*(?:\s+|$)|\n+/g;

/**
 * Pulls complete sentences from a streaming buffer.
 * Returns { chunks, rest }. Unclosed ``` code fences are held back until closed.
 */
function takeSpeakable(buffer, { final = false, minLen = 28, maxLen = 200 } = {}) {
  let safe = buffer;
  let held = '';
  const fenceCount = (buffer.match(/```/g) || []).length;
  if (fenceCount % 2 === 1) {
    if (final) {
      safe = buffer.slice(0, buffer.lastIndexOf('```'));
    } else {
      const at = buffer.lastIndexOf('```');
      safe = buffer.slice(0, at);
      held = buffer.slice(at);
    }
  }

  // Collapse complete code blocks FIRST so newlines inside them can't split a fence apart
  safe = safe.replace(/```[\s\S]*?```/g, ' Code block omitted. ');

  const chunks = [];
  let cursor = 0;
  let pending = '';
  let m;
  SENTENCE_END_RE.lastIndex = 0;
  while ((m = SENTENCE_END_RE.exec(safe)) !== null) {
    const endIdx = m.index + m[0].length;
    // A boundary at the very end of the buffer might be mid-number ("21450." + "5"): wait for more text
    if (!final && endIdx >= safe.length && !/\s$/.test(m[0])) break;
    pending += safe.slice(cursor, endIdx);
    cursor = endIdx;
    const cleaned = stripMarkdownForSpeech(pending);
    if (cleaned.length >= minLen) {
      chunks.push(...hardSplit(cleaned, maxLen));
      pending = '';
    }
  }
  let rest = pending + safe.slice(cursor);

  if (final) {
    const cleaned = stripMarkdownForSpeech(rest);
    if (cleaned) chunks.push(...hardSplit(cleaned, maxLen));
    rest = '';
  } else if (rest.length > maxLen * 1.6) {
    // Long run with no sentence end — flush at a word boundary so speech starts promptly
    const cut = rest.lastIndexOf(' ', maxLen);
    if (cut > 40) {
      const cleaned = stripMarkdownForSpeech(rest.slice(0, cut));
      if (cleaned) chunks.push(...hardSplit(cleaned, maxLen));
      rest = rest.slice(cut);
    }
  }
  return { chunks, rest: rest + held };
}

// ---------------------------------------------------------------------------
// Streaming TTS
// ---------------------------------------------------------------------------
let activeStreamer = null;

export function stopSpeaking() {
  if (activeStreamer) {
    activeStreamer.cancel();
    activeStreamer = null;
  }
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Creates a streaming speaker.
 *   const s = createSpeechStreamer({ bus, onStart, onEnd })
 *   s.push(delta)   // call as tokens arrive
 *   s.finish()      // no more text is coming; onEnd fires after the queue drains
 *   s.cancel()      // hard stop (onEnd NOT fired)
 */
export function createSpeechStreamer({
  rate = 1.06,
  pitch = 0.98,
  voiceURI = '',
  bus = null,
  onStart,
  onEnd,
} = {}) {
  stopSpeaking();

  const supported = isSpeechSynthesisSupported();
  const voice = supported ? pickPreferredVoice(voiceURI) : null;
  const queue = [];
  const keepAlive = new Set(); // hold refs: Chrome GCs utterances and drops onend
  let buffer = '';
  let finished = false;
  let cancelled = false;
  let speaking = false;
  let started = false;
  let ended = false;
  let watchdog = null;
  let envRaf = 0;
  let envTarget = 0;
  let t0 = performance.now();

  // Speech timeline for the HUD captions (read-only telemetry, does not affect playback).
  const ttsLog = bus ? { gen: ((bus.tts && bus.tts.gen) || 0) + 1, events: [] } : null;
  if (bus) bus.tts = ttsLog;

  const api = {
    get isActive() {
      return !cancelled && !ended;
    },
    get hasSpoken() {
      return started;
    },
  };

  // ----- synthetic envelope so the HUD "talks" in sync with the voice -----
  const envTick = () => {
    if (cancelled || ended) return;
    const t = (performance.now() - t0) / 1000;
    if (bus) {
      bus.source = 'tts';
      envTarget *= 0.9;
      const base = speaking ? 0.3 + 0.18 * Math.abs(Math.sin(t * 7.1) * Math.cos(t * 3.3)) : 0;
      const lvl = Math.min(1, base + envTarget);
      bus.level += (lvl - bus.level) * 0.35;
      bus.pulse = Math.max(bus.pulse * 0.9, envTarget);
      for (let i = 0; i < SPECTRUM_BANDS; i += 1) {
        const x = i / SPECTRUM_BANDS;
        const bell = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, x * 1.15 + 0.05));
        const n = 0.5 + 0.5 * Math.sin(i * 1.7 + t * 9.3) * Math.cos(i * 0.6 - t * 4.1);
        const target = speaking ? Math.min(1, bus.level * (0.45 + 0.9 * n) * bell * 1.25) : 0;
        bus.spectrum[i] += (target - bus.spectrum[i]) * 0.4;
      }
    }
    envRaf = requestAnimationFrame(envTick);
  };

  const stopEnv = () => {
    if (envRaf) cancelAnimationFrame(envRaf);
    envRaf = 0;
    if (bus && bus.source === 'tts') resetAudioBus(bus);
  };

  const complete = () => {
    if (ended || cancelled) return;
    ended = true;
    speaking = false;
    clearTimeout(watchdog);
    stopEnv();
    if (activeStreamer === api) activeStreamer = null;
    onEnd?.();
  };

  const pump = () => {
    if (cancelled || ended) return;
    if (speaking) return;
    const next = queue.shift();
    if (!next) {
      if (finished) complete();
      return;
    }
    if (!supported) {
      pump();
      return;
    }

    const utt = new SpeechSynthesisUtterance(next);
    if (voice) utt.voice = voice;
    utt.rate = Math.min(1.6, Math.max(0.7, Number(rate) || 1.06));
    utt.pitch = Math.min(1.4, Math.max(0.6, Number(pitch) || 0.98));
    keepAlive.add(utt);
    speaking = true;

    let advanced = false;
    const advance = () => {
      if (advanced) return;
      advanced = true;
      ttsLog?.events.push({ t: 'end', at: performance.now() });
      clearTimeout(watchdog);
      keepAlive.delete(utt);
      speaking = false;
      if (!cancelled) pump();
    };

    utt.onstart = () => {
      if (cancelled) return;
      ttsLog?.events.push({ t: 'start', text: next, at: performance.now() });
      if (!started) {
        started = true;
        if (!envRaf) {
          t0 = performance.now();
          envRaf = requestAnimationFrame(envTick);
        }
        onStart?.();
      }
    };
    utt.onboundary = (e) => {
      if (!e || !e.name || e.name === 'word') ttsLog?.events.push({ t: 'word', ci: e && e.charIndex ? e.charIndex : 0, at: performance.now() });
      envTarget = Math.min(1, 0.55 + Math.random() * 0.45);
    };
    utt.onend = advance;
    utt.onerror = advance;

    // Watchdog: if the engine never fires onend (known Chrome/Android bug), move on.
    const estimateMs = (next.length * 85) / utt.rate + 3500;
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
      advance();
    }, estimateMs);

    try {
      window.speechSynthesis.resume?.();
      window.speechSynthesis.speak(utt);
    } catch {
      advance();
    }
  };

  api.push = (delta) => {
    if (cancelled || ended || finished || !delta) return;
    buffer += delta;
    const { chunks, rest } = takeSpeakable(buffer, { final: false });
    buffer = rest;
    if (chunks.length) {
      queue.push(...chunks);
      pump();
    }
  };

  api.finish = () => {
    if (cancelled || ended || finished) return;
    finished = true;
    const { chunks } = takeSpeakable(buffer, { final: true });
    buffer = '';
    if (chunks.length) queue.push(...chunks);
    if (!speaking && queue.length === 0) complete();
    else pump();
  };

  api.cancel = () => {
    if (cancelled) return;
    cancelled = true;
    clearTimeout(watchdog);
    stopEnv();
    queue.length = 0;
    keepAlive.clear();
    if (activeStreamer === api) activeStreamer = null;
  };

  activeStreamer = api;
  return api;
}

/** Convenience: speak a complete string. Returns the streamer (call .cancel() to stop). */
export function speakText(text, opts = {}) {
  const s = createSpeechStreamer(opts);
  s.push(String(text || ''));
  s.finish();
  return s;
}

// ---------------------------------------------------------------------------
// Microphone level + spectrum monitor
// ---------------------------------------------------------------------------
export async function createMicLevelMonitor(bus) {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return () => {};
  }

  let stream = null;
  let audioCtx = null;
  let rafId = 0;
  let stopped = false;

  const cleanup = () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      stream = null;
    }
    if (audioCtx) {
      try {
        audioCtx.close();
      } catch {
        // ignore
      }
      audioCtx = null;
    }
    if (bus && bus.source === 'mic') resetAudioBus(bus);
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (stopped) {
      cleanup();
      return () => {};
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      cleanup();
      return () => {};
    }
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256; // 128 bins
    analyser.smoothingTimeConstant = 0.7;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const usable = Math.floor(data.length * 0.75); // ignore very-high-freq noise

    const tick = () => {
      if (stopped) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < usable; i += 1) sum += data[i];
      const avg = sum / (usable * 255);
      const lvl = Math.min(1, avg * 3);
      if (bus) {
        bus.source = 'mic';
        if (lvl - bus.level > 0.12) bus.pulse = Math.min(1, lvl);
        bus.level += (lvl - bus.level) * 0.45;
        for (let i = 0; i < SPECTRUM_BANDS; i += 1) {
          const idx = Math.min(usable - 1, Math.floor((i / SPECTRUM_BANDS) * usable));
          const v = Math.min(1, (data[idx] / 255) * 1.7);
          bus.spectrum[i] += (v - bus.spectrum[i]) * 0.5;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    // Mic denied / unavailable — recognizer reports its own error
  }

  return cleanup;
}

// ---------------------------------------------------------------------------
// Speech recognition
// ---------------------------------------------------------------------------
const FATAL_RECOGNITION_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture']);

/**
 * Starts a SpeechRecognition session.
 *   continuous=false → push-to-talk, ends itself after the user pauses
 *   continuous=true  → stays alive & auto-restarts (wake-word mode)
 * Returns a stop() function.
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
    typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Ctor) {
    onError?.('Speech recognition is not supported in this browser.', 'unsupported');
    return () => {};
  }

  let stopped = false;
  let gotFinal = false;
  let lastInterim = '';
  let recognition = null;
  let restartTimer = null;
  let rapidFailures = 0;
  let lastStartAt = 0;

  const begin = () => {
    if (stopped) return;
    recognition = new Ctor();
    recognition.continuous = Boolean(continuous);
    recognition.interimResults = true;
    recognition.lang = lang;
    recognition.maxAlternatives = 1;
    lastStartAt = Date.now();

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (interim) {
        lastInterim = interim.trim();
        onInterim?.(lastInterim);
      }
      if (finalText.trim()) {
        gotFinal = true;
        lastInterim = '';
        onFinal?.(finalText.trim());
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || 'unknown';
      if (code === 'aborted') return;
      if (code === 'no-speech') {
        if (!continuous) onError?.('No speech detected. Tap the core and try again.', code);
        return;
      }
      const readable =
        code === 'not-allowed' || code === 'service-not-allowed'
          ? 'Microphone access is blocked. Allow microphone permission for this site in your browser.'
          : code === 'audio-capture'
            ? 'No microphone was found. Connect a microphone and try again.'
            : code === 'network'
              ? 'Voice recognition needs an internet connection (browser speech service unreachable).'
              : `Voice recognition error: ${code}`;
      if (FATAL_RECOGNITION_ERRORS.has(code)) stopped = true;
      onError?.(readable, code);
    };

    recognition.onend = () => {
      if (continuous && !stopped) {
        // Browsers end continuous sessions every ~60s of silence: quietly restart.
        rapidFailures = Date.now() - lastStartAt < 1200 ? rapidFailures + 1 : 0;
        if (rapidFailures >= 6) {
          stopped = true;
          onError?.('Wake-word listening keeps stopping. Re-enable it in Setup.', 'restart-loop');
          onEnd?.({ manual: false, gotFinal, lastInterim: '' });
          return;
        }
        restartTimer = setTimeout(begin, 250 + rapidFailures * 300);
        return;
      }
      onEnd?.({ manual: stopped, gotFinal, lastInterim });
    };

    try {
      recognition.start();
    } catch (err) {
      if (!continuous) onError?.(err?.message || 'Could not start voice recognition.', 'start');
    }
  };

  begin();

  return () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(restartTimer);
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
  };
}

// ---------------------------------------------------------------------------
// Wake word + spoken intents
// ---------------------------------------------------------------------------
const NAME = '(?:mave|maeve|maive|mayve|mabe|may\\s?v|mavis)';
const WAKE_ANYWHERE_RE = new RegExp(
  `\\b(?:hey|hi|hello|ok|okay|yo)[\\s,.;:!?]+${NAME}\\b[\\s,.:!?-]*(.*)$`,
  'i'
);
const WAKE_START_RE = new RegExp(`^${NAME}\\b[\\s,.:!?-]*(.*)$`, 'i');

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseCustomWakePhrases(raw) {
  return String(raw || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^\p{L}\p{N}]/gu, '').length >= 2);
}

function buildCustomWakeRegex(phrase) {
  const words = String(phrase || '')
    .trim()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean)
    .map(escapeRegExp);
  if (!words.length) return null;
  const body = words.join('[\\s,.;:!?-]+');
  return new RegExp(
    `(?:^|\\s|[^\\p{L}\\p{N}])(?:${body})(?=$|\\s|[^\\p{L}\\p{N}])[\\s,.:!?-]*(.*)$`,
    'iu'
  );
}

export function extractWakeCommand(transcript, customWakePhrase = '') {
  const trimmed = String(transcript || '').trim();
  if (!trimmed) return { matched: false, command: '' };

  const customList = parseCustomWakePhrases(customWakePhrase);
  for (const phrase of customList) {
    const re = buildCustomWakeRegex(phrase);
    if (!re) continue;
    const cm = trimmed.match(re);
    if (cm) {
      return { matched: true, command: (cm[1] || '').trim(), wakePhrase: phrase };
    }
  }

  const m = trimmed.match(WAKE_ANYWHERE_RE) || trimmed.match(WAKE_START_RE);
  if (!m) return { matched: false, command: '' };
  return { matched: true, command: (m[1] || '').trim() };
}

const DISMISS_RE =
  /^(?:ok(?:ay)?[\s,]+)?(?:stop|cancel|never\s?mind|that'?s all|that is all|thanks?(?:\s+mave)?|thank you(?:\s+mave)?|goodbye|bye|go to sleep|sleep|dismiss|quiet)[\s.!?]*$/i;

export function isDismissPhrase(text) {
  return DISMISS_RE.test(String(text || '').trim());
}

const CONFIRM_YES_RE =
  /^(?:yes(?:\s+(?:please|confirm|proceed|do it))?|confirm|proceed|approve|approved|go ahead|do it|execute|affirmative)[\s.!?]*$/i;
const CONFIRM_NO_RE =
  /^(?:no(?:\s+(?:thanks|cancel))?|cancel|abort|don'?t|do not|stop|never\s?mind|decline|reject)[\s.!?]*$/i;

/** Returns true/false if the spoken utterance clearly confirms or cancels a pending prompt, else null. */
export function parseVoiceConfirmation(text) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  if (CONFIRM_YES_RE.test(clean)) return true;
  if (CONFIRM_NO_RE.test(clean)) return false;
  return null;
}

