// ============================================================================
// Web Speech API wrapper + audio-level bus + Chromium-hardened TTS engine
//   - Exclusive SpeechRecognition coordinator (awaits real teardown)
//   - Chromium cancel-settle gap (prevents silent utterance drop) + keepalive
//   - AudioBus shared with MaveCoreVisualizer & MaveJarvisHUD
// ============================================================================

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isSpeechSynthesisSupported() {
  if (typeof window === 'undefined') return false;
  return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

export function getVoiceCapabilities() {
  const srSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const voices = ttsSupported ? listEnglishVoices() : [];
  const micSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  return {
    speechRecognitionSupported: srSupported,
    speechSynthesisSupported: ttsSupported,
    microphoneSupported: micSupported,
    englishVoiceCount: voices.length,
    defaultVoiceName: voices[0]?.name || '',
  };
}

export function listEnglishVoices() {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    const all = window.speechSynthesis.getVoices() || [];
    const english = all.filter((v) => String(v.lang || '').toLowerCase().startsWith('en'));
    return (english.length > 0 ? english : all).slice(0, 40);
  } catch {
    return [];
  }
}

export function pickPreferredVoice(voiceURI = '') {
  const voices = listEnglishVoices();
  if (!voices.length) return null;
  if (voiceURI) {
    const exact = voices.find((v) => v.voiceURI === voiceURI);
    if (exact) return exact;
  }
  const scores = [
    /google uk english male/i,
    /daniel/i,
    /arthur/i,
    /oliver/i,
    /ryan/i,
    /guy/i,
    /natural/i,
    /google us english/i,
    /samantha/i,
    /aria/i,
  ];
  for (const re of scores) {
    const hit = voices.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return voices[0];
}

// ---------- Shared audio telemetry bus (read directly inside rAF loops) ----------
export const SPECTRUM_BANDS = 64;

export function createAudioBus() {
  return {
    level: 0, // 0..1 smoothed amplitude
    raw: 0, // 0..1 instantaneous
    source: 'idle', // 'idle' | 'mic' | 'tts'
    spectrum: new Float32Array(SPECTRUM_BANDS),
    tts: null, // { gen, events }
    lastSpeechEndedAt: 0,
  };
}

export function resetAudioBus(bus) {
  if (!bus) return;
  bus.raw = 0;
  bus.level = 0;
  bus.source = 'idle';
  bus.spectrum.fill(0);
}

/**
 * Samples microphone audio softly for the visualizer spectrum without claiming
 * exclusive hardware locks that could disrupt SpeechRecognition.
 */
export async function createMicLevelMonitor(bus) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || !bus) {
    return () => {};
  }
  let ctx = null;
  let stream = null;
  let raf = 0;
  let stopped = false;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      stream.getTracks().forEach((t) => t.stop());
      return () => {};
    }
    ctx = new AC();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;
    src.connect(analyser);
    const timeBuf = new Uint8Array(analyser.fftSize);
    const freqBuf = new Uint8Array(analyser.frequencyBinCount);
    const bins = Math.min(48, freqBuf.length);

    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(timeBuf);
      analyser.getByteFrequencyData(freqBuf);

      let sum = 0;
      for (let i = 0; i < timeBuf.length; i += 1) {
        const d = (timeBuf[i] - 128) / 128;
        sum += d * d;
      }
      const rms = Math.min(1, Math.sqrt(sum / timeBuf.length) * 4.2);
      bus.raw = rms;
      bus.level = bus.level * 0.48 + rms * 0.52;
      bus.source = 'mic';

      const step = Math.max(1, Math.floor(bins / SPECTRUM_BANDS));
      for (let i = 0; i < SPECTRUM_BANDS; i += 1) {
        const idx = Math.min(bins - 1, Math.floor((i * bins) / SPECTRUM_BANDS));
        let acc = 0;
        for (let k = 0; k < step; k += 1) {
          acc += freqBuf[Math.min(bins - 1, idx + k)] || 0;
        }
        const norm = Math.min(1, (acc / (step * 255)) * 1.45);
        bus.spectrum[i] = bus.spectrum[i] * 0.45 + norm * 0.55;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch {
    // Graceful fallback: recognition still works without live mic spectrum
    return () => {};
  }

  return () => {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      ctx?.close?.();
    } catch {
      // ignore
    }
    if (bus.source === 'mic') resetAudioBus(bus);
  };
}

function driveTtsEnvelope(bus, speakingRef) {
  if (!bus) return () => {};
  let raf = 0;
  let stopped = false;
  let lastWordPulse = 0;
  let syllPhase = Math.random() * 10;

  const tick = (now) => {
    if (stopped) return;
    if (!speakingRef.active) {
      bus.raw = 0;
      bus.level *= 0.82;
      for (let i = 0; i < SPECTRUM_BANDS; i += 1) bus.spectrum[i] *= 0.82;
      if (bus.level < 0.01) bus.level = 0;
      raf = requestAnimationFrame(tick);
      return;
    }

    if (speakingRef.wordHit) {
      lastWordPulse = now;
      speakingRef.wordHit = false;
    }

    const sinceWord = now - lastWordPulse;
    const t = now * 0.001 + syllPhase;
    const cadence =
      0.42 +
      0.24 * Math.sin(t * 9.5) +
      0.16 * Math.sin(t * 16.3 + 1.2) +
      (sinceWord < 150 ? 0.25 * (1 - sinceWord / 150) : 0);

    const target = Math.max(0.14, Math.min(1, cadence));
    bus.raw = target;
    bus.level = bus.level * 0.5 + target * 0.5;
    bus.source = 'tts';

    for (let i = 0; i < SPECTRUM_BANDS; i += 1) {
      const f = i / SPECTRUM_BANDS;
      const formant =
        Math.exp(-Math.pow((f - 0.14) / 0.1, 2)) * (0.7 + 0.3 * Math.sin(t * 11 + i)) +
        Math.exp(-Math.pow((f - 0.36) / 0.14, 2)) * (0.55 + 0.35 * Math.cos(t * 17 - i * 0.3)) +
        Math.exp(-Math.pow((f - 0.68) / 0.18, 2)) * (0.3 + 0.25 * Math.sin(t * 23 + i));
      const v = Math.min(1, Math.max(0.05, formant * target));
      bus.spectrum[i] = bus.spectrum[i] * 0.48 + v * 0.52;
    }

    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    if (bus.source === 'tts') resetAudioBus(bus);
  };
}

// ---------- Text preparation for natural speech ----------
export function prepareSpeechText(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\$([0-9,]+(?:\.[0-9]+)?)/g, '$1 dollars')
    .replace(/\b([0-9]+(?:\.[0-9]+)?)%/g, '$1 percent')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/[·•—]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

let activeSpeechCancelToken = 0;
let lastCancelAt = 0;
let ttsKeepAliveTimer = null;

function stopTtsKeepAlive() {
  if (ttsKeepAliveTimer) {
    clearInterval(ttsKeepAliveTimer);
    ttsKeepAliveTimer = null;
  }
}

function startTtsKeepAlive() {
  stopTtsKeepAlive();
  if (!isSpeechSynthesisSupported()) return;
  // Defeats Chromium's 15-second silent pause bug on long utterances
  ttsKeepAliveTimer = setInterval(() => {
    try {
      const synth = window.speechSynthesis;
      if (synth?.speaking && !synth.paused) {
        synth.pause();
        synth.resume();
      }
    } catch {
      // ignore
    }
  }, 9500);
}

export function stopSpeaking() {
  activeSpeechCancelToken += 1;
  stopTtsKeepAlive();
  if (!isSpeechSynthesisSupported()) return;
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      lastCancelAt = performance.now();
    }
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

function findBoundary(buf) {
  if (buf.length < 24) return -1;
  const re = /[.!?](?:\s|$)/g;
  let m;
  let last = -1;
  while ((m = re.exec(buf)) !== null) {
    if (m.index >= 12) last = m.index + 1;
  }
  if (last !== -1) return last;
  if (buf.length >= 130) {
    const comma = buf.lastIndexOf(',', 125);
    if (comma >= 40) return comma + 1;
    const space = buf.lastIndexOf(' ', 125);
    if (space >= 40) return space;
  }
  return -1;
}

/**
 * Streams LLM output into Web Speech Synthesis sentence-by-sentence.
 * Includes Chromium cancel-settle gap, queue reset for mid-stream model
 * failovers, and keepalive heartbeat.
 */
export function createSpeechStreamer({
  rate = 1.06,
  pitch = 0.98,
  voiceURI = '',
  bus = null,
  onStart,
  onEnd,
} = {}) {
  const token = activeSpeechCancelToken;
  const queue = [];
  let buffer = '';
  let speaking = false;
  let finished = false;
  let started = false;
  let ended = false;
  let pumpTimer = null;
  const speakingRef = { active: false, wordHit: false };
  const stopEnv = driveTtsEnvelope(bus, speakingRef);

  const ttsGen = ((bus?.tts?.gen ?? 0) + 1) | 0;
  const ttsLog = bus ? { gen: ttsGen, events: [] } : null;
  if (bus) bus.tts = ttsLog;

  const isDead = () => ended || token !== activeSpeechCancelToken;

  const closeOut = () => {
    if (ended) return;
    ended = true;
    if (pumpTimer) {
      clearTimeout(pumpTimer);
      pumpTimer = null;
    }
    stopTtsKeepAlive();
    speakingRef.active = false;
    stopEnv();
    if (bus) bus.lastSpeechEndedAt = performance.now();
    if (token === activeSpeechCancelToken) onEnd?.();
  };

  const pump = () => {
    if (isDead() || speaking) return;
    if (!isSpeechSynthesisSupported()) {
      closeOut();
      return;
    }
    if (queue.length === 0) {
      if (finished) closeOut();
      return;
    }

    // Chromium silently drops .speak() if called in the same tick right after .cancel()
    const sinceCancel = performance.now() - lastCancelAt;
    if (sinceCancel >= 0 && sinceCancel < 60) {
      if (!pumpTimer) {
        pumpTimer = setTimeout(() => {
          pumpTimer = null;
          pump();
        }, Math.max(15, 65 - sinceCancel));
      }
      return;
    }

    const chunk = queue.shift();
    if (!chunk) {
      pump();
      return;
    }

    speaking = true;
    let settled = false;
    let watchdog = null;
    let startWatchdog = null;

    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      clearTimeout(startWatchdog);
      stopTtsKeepAlive();
      speaking = false;
      speakingRef.active = false;
      ttsLog?.events.push({ t: 'end', at: performance.now() });
      if (!isDead()) pump();
    };

    try {
      const utt = new window.SpeechSynthesisUtterance(chunk);
      const voice = pickPreferredVoice(voiceURI);
      if (voice) utt.voice = voice;
      utt.lang = voice?.lang || 'en-US';
      utt.rate = Math.max(0.7, Math.min(1.5, Number(rate) || 1.06));
      utt.pitch = Math.max(0.7, Math.min(1.3, Number(pitch) || 0.98));

      utt.onstart = () => {
        clearTimeout(startWatchdog);
        if (isDead()) {
          stopSpeaking();
          done();
          return;
        }
        speakingRef.active = true;
        ttsLog?.events.push({ t: 'start', text: chunk, at: performance.now() });
        startTtsKeepAlive();
        if (!started) {
          started = true;
          onStart?.();
        }
      };
      utt.onboundary = (ev) => {
        if (ev.name === 'word') {
          speakingRef.wordHit = true;
          ttsLog?.events.push({ t: 'word', ci: ev.charIndex, at: performance.now() });
        }
      };
      utt.onend = done;
      utt.onerror = done;

      // Fast detection if browser engine ignores .speak() without firing onstart
      startWatchdog = setTimeout(() => {
        if (!settled && !speakingRef.active && !window.speechSynthesis?.speaking) {
          done();
        }
      }, 2200);

      const estMs = Math.max(4000, chunk.length * 115 + 3000);
      watchdog = setTimeout(done, estMs);

      window.speechSynthesis.speak(utt);
    } catch {
      done();
    }
  };

  return {
    push(delta) {
      if (isDead() || !delta) return;
      buffer += String(delta);
      let cut;
      while ((cut = findBoundary(buffer)) !== -1) {
        const clean = prepareSpeechText(buffer.slice(0, cut));
        buffer = buffer.slice(cut);
        if (clean) {
          queue.push(clean);
          pump();
        }
      }
    },
    /** Discards buffered speech on mid-stream provider failover without ending session */
    reset() {
      if (isDead()) return;
      buffer = '';
      queue.length = 0;
      if (pumpTimer) {
        clearTimeout(pumpTimer);
        pumpTimer = null;
      }
      stopTtsKeepAlive();
      if (isSpeechSynthesisSupported()) {
        try {
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            lastCancelAt = performance.now();
            window.speechSynthesis.cancel();
          }
        } catch {
          // ignore
        }
      }
      speaking = false;
      speakingRef.active = false;
      if (bus) {
        const nextGen = ((bus?.tts?.gen ?? 0) + 1) | 0;
        bus.tts = { gen: nextGen, events: [] };
      }
    },
    finish() {
      if (isDead()) return;
      finished = true;
      const tail = prepareSpeechText(buffer);
      buffer = '';
      if (tail) queue.push(tail);
      pump();
    },
    cancel() {
      if (ended) return;
      queue.length = 0;
      buffer = '';
      stopSpeaking();
      closeOut();
    },
  };
}

const DEFAULT_WAKE_WORDS = ['hey mave', 'hello mave', 'hi mave', 'okay mave', 'ok mave', 'mave'];

export function parseCustomWakePhrases(raw) {
  return String(raw || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter((s) => s.length >= 2 && s.length <= 48);
}

export function extractWakeCommand(transcript, customPhraseRaw = '') {
  const lower = String(transcript || '')
    .toLowerCase()
    .replace(/[.,!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!lower) return { matched: false, command: '' };

  const customList = parseCustomWakePhrases(customPhraseRaw).map((s) =>
    s
      .toLowerCase()
      .replace(/[.,!?]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );

  // Common voice recognition mis-transcriptions of "Hey Mave" / "Hi Mave"
  const builtInAliases = [
    ...DEFAULT_WAKE_WORDS,
    'hey maeve',
    'hi maeve',
    'hello maeve',
    'hey made',
    'hey may',
    'hey wave',
  ];

  const phrases = [...new Set([...customList, ...builtInAliases])].filter(Boolean);
  phrases.sort((a, b) => b.length - a.length);

  for (const w of phrases) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\s)${escaped}(?:\\s+(.*))?$`, 'i');
    const match = lower.match(re);
    if (match) {
      const rest = (match[1] || '').trim();
      return { matched: true, command: rest };
    }
  }
  return { matched: false, command: '' };
}

/** Recognizes quick spoken yes/no answers to a confirmation prompt. */
export function parseVoiceConfirmation(transcript) {
  const t = String(transcript || '')
    .toLowerCase()
    .replace(/[^a-z\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  if (/^(yes|yeah|yep|yup|confirm|confirmed|go ahead|do it|proceed|approve|ok|okay|sure|send it)$/.test(t)) {
    return true;
  }
  if (/^(no|nope|nah|cancel|stop|abort|dont|don't|never mind|nevermind|reject|decline)$/.test(t)) {
    return false;
  }
  if (/\b(confirm|approve|go ahead|do it|proceed|yes)\b/.test(t) && !/\b(don't|dont|not|no|cancel)\b/.test(t)) {
    return true;
  }
  if (/\b(cancel|abort|never mind|nevermind|no thanks)\b/.test(t)) {
    return false;
  }
  return null;
}

/** Recognizes "stop / stand down / never mind" to exit live conversation. */
export function isDismissPhrase(transcript) {
  const t = String(transcript || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /^(stop|cancel|never mind|nevermind|stand down|that's all|thats all|done|goodbye|bye|exit|close|shut up)$/.test(
    t
  );
}

// ============================================================================
// Exclusive SpeechRecognition Coordinator
// Guarantees only ONE SpeechRecognition instance owns the microphone at a time,
// awaiting genuine teardown before starting any subsequent session.
// ============================================================================

let activeRecognizerEntry = null;
let teardownPromise = Promise.resolve();

function releaseCurrentRecognizer() {
  const current = activeRecognizerEntry;
  if (!current) return teardownPromise;
  activeRecognizerEntry = null;
  current.forceStop();
  return teardownPromise;
}

/**
 * Starts a Web Speech API recognition session (wake-word continuous or command).
 * Automatically waits for any previous recognizer to finish tearing down.
 */
export function startSpeechSession({
  continuous = false,
  lang = 'en-US',
  pauseGraceMs = 0,
  onInterim,
  onFinal,
  onError,
  onEnd,
} = {}) {
  const SR =
    typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!SR) {
    onError?.('Speech recognition is only supported in Chromium browsers (Chrome, Edge, Brave).', 'unsupported');
    return { stop: () => {}, finish: () => {} };
  }

  let stopped = false;
  let recognition = null;
  let restartTimer = null;
  let graceTimer = null;
  let resolveTeardown = null;
  let lastError = null;
  let lastInterim = '';
  let accumulatedFinals = '';
  let endedAtList = [];

  const myTeardown = new Promise((resolve) => {
    resolveTeardown = resolve;
  });
  const finishTeardown = () => {
    if (resolveTeardown) {
      const r = resolveTeardown;
      resolveTeardown = null;
      r();
    }
  };

  const cleanupEntry = () => {
    if (activeRecognizerEntry === entry) {
      activeRecognizerEntry = null;
    }
    finishTeardown();
  };

  const emitAccumulatedAndEnd = () => {
    const combined = [accumulatedFinals, lastInterim].filter(Boolean).join(' ').trim();
    cleanupEntry();
    if (accumulatedFinals.trim()) {
      onFinal?.(accumulatedFinals.trim());
    }
    onEnd?.({ lastInterim: combined, hadFinal: Boolean(accumulatedFinals.trim()) });
  };

  const createAndStart = () => {
    if (stopped) {
      cleanupEntry();
      return;
    }
    recognition = new SR();
    recognition.continuous = Boolean(continuous || pauseGraceMs > 0);
    recognition.interimResults = true;
    recognition.lang = lang;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      if (stopped) return;
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          const clean = text.trim();
          if (clean) {
            if (continuous) {
              onFinal?.(clean);
            } else if (pauseGraceMs > 0) {
              accumulatedFinals = [accumulatedFinals, clean].filter(Boolean).join(' ').trim();
            } else {
              accumulatedFinals = clean;
              onFinal?.(clean);
            }
          }
        } else {
          interim += text;
        }
      }

      lastInterim = interim.trim();
      const display = [accumulatedFinals, lastInterim].filter(Boolean).join(' ').trim();
      if (display) onInterim?.(display);

      // In dictation/grace mode, finalize cleanly after quiet pause following final segment
      if (!continuous && pauseGraceMs > 0 && accumulatedFinals && !lastInterim) {
        graceTimer = setTimeout(() => {
          if (stopped) return;
          stopped = true;
          try {
            recognition?.stop();
          } catch {
            // ignore
          }
          emitAccumulatedAndEnd();
        }, pauseGraceMs);
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || 'unknown';
      lastError = code;
      if (code === 'aborted') return;
      if (code === 'no-speech' && continuous) return;
      if (code === 'no-speech' && pauseGraceMs > 0 && accumulatedFinals) return;
      const map = {
        'not-allowed': 'Microphone permission denied. Allow mic access for MavRix in browser site settings.',
        'service-not-allowed': 'Browser speech service is blocked in this environment.',
        'audio-capture': 'No working microphone input detected.',
        network: 'Speech recognition requires an active internet connection.',
        'no-speech': 'Did not hear anything. Tap the mic and speak clearly.',
      };
      onError?.(map[code] || `Voice input error: ${code}`, code);
    };

    recognition.onend = () => {
      if (stopped) {
        cleanupEntry();
        return;
      }

      if (continuous) {
        if (lastError === 'not-allowed' || lastError === 'service-not-allowed' || lastError === 'audio-capture') {
          cleanupEntry();
          return;
        }
        const now = Date.now();
        endedAtList = [...endedAtList.filter((t) => now - t < 5000), now];
        if (endedAtList.length >= 6) {
          onError?.('Wake-word listener stopped after repeated browser restarts.', 'restart-loop');
          cleanupEntry();
          return;
        }
        lastError = null;
        restartTimer = setTimeout(() => {
          if (!stopped) createAndStart();
        }, 320);
        return;
      }

      // If browser ended naturally while collecting pause-grace dictation, return accumulated text
      if (pauseGraceMs > 0 && (accumulatedFinals || lastInterim)) {
        stopped = true;
        emitAccumulatedAndEnd();
        return;
      }

      cleanupEntry();
      onEnd?.({ lastInterim, hadFinal: Boolean(accumulatedFinals) });
    };

    try {
      recognition.start();
    } catch {
      cleanupEntry();
      if (!stopped) {
        onError?.('Could not start microphone listening. Wait a moment and try again.', 'start-failed');
      }
    }
  };

  const entry = {
    forceStop: () => {
      stopped = true;
      if (restartTimer) clearTimeout(restartTimer);
      if (graceTimer) clearTimeout(graceTimer);
      try {
        recognition?.abort();
      } catch {
        // ignore
      }
      setTimeout(finishTeardown, 320);
    },
  };

  const prevTeardown = releaseCurrentRecognizer();
  activeRecognizerEntry = entry;
  teardownPromise = myTeardown;

  Promise.race([
    prevTeardown,
    new Promise((r) => setTimeout(r, 350)),
  ]).then(() => {
    if (stopped || activeRecognizerEntry !== entry) {
      cleanupEntry();
      return;
    }
    createAndStart();
  });

  const controller = {
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (restartTimer) clearTimeout(restartTimer);
      if (graceTimer) clearTimeout(graceTimer);
      if (activeRecognizerEntry === entry) activeRecognizerEntry = null;
      try {
        recognition?.abort();
      } catch {
        // ignore
      }
      setTimeout(finishTeardown, 220);
    },
    /** Gracefully finishes current push-to-talk capture and submits what was heard */
    finish: () => {
      if (stopped) return;
      stopped = true;
      if (restartTimer) clearTimeout(restartTimer);
      if (graceTimer) clearTimeout(graceTimer);
      if (activeRecognizerEntry === entry) activeRecognizerEntry = null;
      try {
        recognition?.stop();
      } catch {
        // ignore
      }
      emitAccumulatedAndEnd();
    },
  };

  // Backwards compatibility if a caller invokes stopFn() directly or calls .stop()
  const stopFn = () => controller.stop();
  stopFn.stop = controller.stop;
  stopFn.finish = controller.finish;
  return stopFn;
}
