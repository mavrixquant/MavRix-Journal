import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mic,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  AI_PROVIDERS,
  getProviderMeta,
  testProviderDiagnostics,
  verifyProviderKey,
} from '../lib/aiProviders';
import {
  createAudioBus,
  createMicLevelMonitor,
  createSpeechStreamer,
  getVoiceCapabilities,
  parseCustomWakePhrases,
} from '../lib/voiceEngine';

export default function OpenRouterSetupGuide({
  config,
  onUpdateConfig,
  availableVoices = [],
  focusSection = '',
  onFocusSectionConsumed,
  onClose,
}) {
  const activeProvider = config.activeProvider || 'openrouter';
  const meta = getProviderMeta(activeProvider);

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState('');
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagReport, setDiagReport] = useState(null);
  const diagRef = useRef(null);

  useEffect(() => {
    if (focusSection === 'diagnostics' && diagRef.current) {
      diagRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      onFocusSectionConsumed?.();
    }
  }, [focusSection, onFocusSectionConsumed]);

  const currentKey = String(config[meta.keyField] || '');

  const handleSelectProvider = (providerId) => {
    setTestError('');
    setTestResult(null);
    setShowKey(false);
    onUpdateConfig({ activeProvider: providerId });
  };

  const handleKeyChange = (val) => {
    setTestError('');
    setTestResult(null);
    onUpdateConfig({ [meta.keyField]: val });
  };

  const handleClearKey = () => {
    setTestError('');
    setTestResult(null);
    onUpdateConfig({ [meta.keyField]: '' });
  };

  const handleSaveAndVerify = async () => {
    const trimmed = currentKey.trim();
    setTestError('');
    setTestResult(null);
    onUpdateConfig({
      activeProvider,
      [meta.keyField]: trimmed,
    });

    if (!trimmed) {
      setTestError(`Paste your ${meta.name} API key first.`);
      return;
    }

    setTesting(true);
    try {
      const info = await verifyProviderKey(activeProvider, trimmed);
      setTestResult(info);
    } catch (err) {
      setTestError(err?.message || 'Verification failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setDiagRunning(true);
    try {
      const caps = getVoiceCapabilities();
      let micStatus = caps.microphoneSupported ? 'Permission needed or unavailable' : 'Unsupported in browser';
      let micOk = false;
      if (caps.microphoneSupported) {
        try {
          const tempBus = createAudioBus();
          const stop = await createMicLevelMonitor(tempBus);
          await new Promise((r) => setTimeout(r, 120));
          stop?.();
          micOk = true;
          micStatus = 'Mic stream active';
        } catch {
          micOk = false;
          micStatus = 'Mic blocked or no device';
        }
      }

      const configuredProviders = AI_PROVIDERS.filter((p) =>
        Boolean(String(config[p.keyField] || '').trim())
      );
      const providerChecks = await Promise.all(
        configuredProviders.map((p) =>
          testProviderDiagnostics(p.id, String(config[p.keyField] || '').trim())
        )
      );

      setDiagReport({
        checkedAt: new Date().toLocaleTimeString(),
        caps,
        micOk,
        micStatus,
        providerChecks,
      });
    } finally {
      setDiagRunning(false);
    }
  };

  const handleTestVoiceSample = () => {
    const voice = config.voice || {};
    const s = createSpeechStreamer({
      rate: voice.rate ?? 1.06,
      pitch: voice.pitch ?? 0.98,
      voiceURI: voice.voiceURI || '',
    });
    s.push('Mave voice telemetry is online.');
    s.finish();
  };

  const autoSpeak = Boolean(config.voice?.autoSpeak);
  const wakeWord = Boolean(config.voice?.wakeWordEnabled);
  const customWakePhrase = String(config.voice?.customWakePhrase || '');
  const parsedCustomWakes = parseCustomWakePhrases(customWakePhrase);
  const autoImmersive = config.voice?.autoImmersive !== false;
  const compactOnAction = config.voice?.jarvisCompactOnAction !== false;

  return (
    <div className="mave-setup-wrap">
      <section className="mave-setup-section">
        <div className="mave-setup-head">
          <div>
            <h3 className="mave-setup-title">AI Providers &amp; Keys</h3>
            <p className="mave-setup-sub">
              Save keys for OpenRouter, NVIDIA NIM, or Google AI and switch anytime. All models are selected automatically from live working endpoints.
            </p>
          </div>
          <a
            href={meta.keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mave-link-btn"
          >
            <span>Get Key</span>
            <ExternalLink size={13} />
          </a>
        </div>

        <div className="mave-provider-grid" role="radiogroup" aria-label="Select AI Provider">
          {AI_PROVIDERS.map((p) => {
            const isSelected = activeProvider === p.id;
            const hasKey = Boolean(String(config[p.keyField] || '').trim());
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleSelectProvider(p.id)}
                className={`mave-provider-card${isSelected ? ' is-active' : ''}`}
              >
                <div className="mave-provider-top">
                  <span className="mave-provider-name">{p.name}</span>
                  <span className={`mave-provider-state${hasKey ? ' is-ready' : ''}`}>
                    {hasKey ? 'Saved' : 'Not set'}
                  </span>
                </div>
                <span className="mave-provider-sub">{p.portalLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="mave-setup-divider" />

        {activeProvider === 'openrouter' && (
          <ol className="mave-guide-steps">
            <li>
              <span className="mave-step-num">01.</span>
              <div>
                <strong>Open OpenRouter</strong> — Sign in at{' '}
                <a href="https://openrouter.ai" target="_blank" rel="noopener noreferrer">
                  openrouter.ai
                </a>{' '}
                with Google, GitHub, or email.
              </div>
            </li>
            <li>
              <span className="mave-step-num">02.</span>
              <div>
                <strong>Create an API key</strong> — Open{' '}
                <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">
                  openrouter.ai/keys
                </a>
                , create a key, and copy your <code>sk-or-v1-...</code> token.
              </div>
            </li>
            <li>
              <span className="mave-step-num">03.</span>
              <div>
                <strong>Automatic routing</strong> — Mave routes automatically through active models and free-tier fallbacks without manual model selection.
              </div>
            </li>
          </ol>
        )}

        {activeProvider === 'nvidia' && (
          <ol className="mave-guide-steps">
            <li>
              <span className="mave-step-num">01.</span>
              <div>
                <strong>Open NVIDIA Build</strong> — Sign in at{' '}
                <a
                  href="https://build.nvidia.com/explore/discover"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  build.nvidia.com
                </a>{' '}
                with your NVIDIA Developer account.
              </div>
            </li>
            <li>
              <span className="mave-step-num">02.</span>
              <div>
                <strong>Generate your NIM key</strong> — Click <em>Get API Key</em> on any chat model and copy your <code>nvapi-...</code> token.
              </div>
            </li>
            <li>
              <span className="mave-step-num">03.</span>
              <div>
                <strong>Live probe &amp; failover</strong> — Mave discovers active NVIDIA NIM chat endpoints live and skips retired models automatically.
              </div>
            </li>
          </ol>
        )}

        {activeProvider === 'google' && (
          <ol className="mave-guide-steps">
            <li>
              <span className="mave-step-num">01.</span>
              <div>
                <strong>Open Google AI Studio</strong> — Sign in at{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  aistudio.google.com/apikey
                </a>{' '}
                with your Google account.
              </div>
            </li>
            <li>
              <span className="mave-step-num">02.</span>
              <div>
                <strong>Create API key</strong> — Click <em>Create API key</em> and copy your{' '}
                <code>AIza...</code> key.
              </div>
            </li>
            <li>
              <span className="mave-step-num">03.</span>
              <div>
                <strong>Live Gemini routing</strong> — Mave detects active Gemini models on your key and streams directly with native tool calling.
              </div>
            </li>
          </ol>
        )}

        <div className="mave-key-row">
          <div className="mave-key-input-wrap">
            <KeyRound size={14} className="mave-key-icon" />
            <input
              type={showKey ? 'text' : 'password'}
              value={currentKey}
              onChange={(e) => handleKeyChange(e.target.value)}
              placeholder={meta.keyPlaceholder}
              className="mave-input"
              spellCheck={false}
              autoComplete="off"
              aria-label={`${meta.name} API Key`}
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="mave-icon-inline"
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              title={showKey ? 'Hide key' : 'Show key'}
            >
              {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveAndVerify}
            disabled={testing}
            className="mave-btn-primary"
          >
            {testing ? <Loader2 size={14} className="mave-spin" /> : <ShieldCheck size={14} />}
            <span>{testing ? 'Testing...' : 'Save & Verify'}</span>
          </button>

          {currentKey.trim() && (
            <button
              type="button"
              onClick={handleClearKey}
              className="mave-icon-btn mave-clear-key-btn"
              title={`Clear ${meta.name} key`}
              aria-label={`Clear ${meta.name} key`}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        <p className="mave-auto-note">{meta.autoNote}</p>

        {testResult && (
          <div className="mave-status-banner is-ok">
            <CheckCircle2 size={14} className="mave-banner-icon" />
            <span>
              Connected to {meta.name}
              {testResult.routedModel ? ` · Active route: ${testResult.routedModel}` : ''}
              {typeof testResult.limit_remaining === 'number'
                ? ` · $${testResult.limit_remaining.toFixed(2)} credits`
                : testResult.modelCount
                  ? ` · ${testResult.modelCount} live models scanned`
                  : ''}
            </span>
          </div>
        )}

        {testError && (
          <div className="mave-status-banner is-err">
            <AlertTriangle size={14} className="mave-banner-icon" />
            <span>{testError}</span>
          </div>
        )}
      </section>

      <section className="mave-setup-section">
        <div className="mave-setup-head">
          <div>
            <h3 className="mave-setup-title">Desk Persona</h3>
            <p className="mave-setup-sub">
              Choose how Mave frames briefings, sizing, and trade critiques.
            </p>
          </div>
        </div>

        <div className="mave-segmented-full" role="radiogroup" aria-label="Desk persona">
          {[
            { id: 'copilot', label: 'Desk Copilot' },
            { id: 'risk_officer', label: 'Risk Officer' },
            { id: 'quant', label: 'Quant Analyst' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={config.persona === p.id}
              onClick={() => onUpdateConfig({ persona: p.id })}
              className={config.persona === p.id ? 'is-active' : ''}
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mave-setup-section">
        <div className="mave-setup-head">
          <div>
            <h3 className="mave-setup-title">Voice &amp; Hands-Free</h3>
            <p className="mave-setup-sub">
              Spoken responses, browser voice profile, and hands-free wake phrase.
            </p>
          </div>
          <Volume2 size={16} className="mave-accent-icon" />
        </div>

        <div className="mave-voice-grid">
          <div className="mave-toggle-row">
            <div>
              <span className="mave-toggle-title">Auto-speak responses</span>
              <span className="mave-toggle-sub">Read Mave replies aloud automatically</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoSpeak}
              aria-label="Auto-speak responses"
              onClick={() =>
                onUpdateConfig({
                  voice: { ...config.voice, autoSpeak: !autoSpeak },
                })
              }
              className={`mave-switch${autoSpeak ? ' is-on' : ''}`}
            >
              <span className="mave-switch-thumb" />
            </button>
          </div>

          <div className="mave-toggle-row">
            <div>
              <span className="mave-toggle-title">Full-screen Jarvis view</span>
              <span className="mave-toggle-sub">Open the big reactor visual when you talk to Mave</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoImmersive}
              aria-label="Full-screen Jarvis view on voice"
              onClick={() =>
                onUpdateConfig({
                  voice: { ...config.voice, autoImmersive: !autoImmersive },
                })
              }
              className={`mave-switch${autoImmersive ? ' is-on' : ''}`}
            >
              <span className="mave-switch-thumb" />
            </button>
          </div>

          <div className="mave-toggle-row">
            <div>
              <span className="mave-toggle-title">Auto-compact Jarvis on page actions</span>
              <span className="mave-toggle-sub">Shrink Jarvis to top-right while Mave operates your page</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={compactOnAction}
              aria-label="Auto-compact Jarvis on page actions"
              onClick={() =>
                onUpdateConfig({
                  voice: { ...config.voice, jarvisCompactOnAction: !compactOnAction },
                })
              }
              className={`mave-switch${compactOnAction ? ' is-on' : ''}`}
            >
              <span className="mave-switch-thumb" />
            </button>
          </div>

          <div className="mave-toggle-row">
            <div>
              <span className="mave-toggle-title">Wake-word (&ldquo;Hey / Hello / Hi Mave&rdquo;)</span>
              <span className="mave-toggle-sub">
                Listen continuously while MavRix is open using Hey Mave, Hello Mave, Hi Mave, or custom phrases
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={wakeWord}
              aria-label="Wake-word listening"
              onClick={() =>
                onUpdateConfig({
                  voice: { ...config.voice, wakeWordEnabled: !wakeWord },
                })
              }
              className={`mave-switch${wakeWord ? ' is-on' : ''}`}
            >
              <span className="mave-switch-thumb" />
            </button>
          </div>

          <div className="mave-custom-wake-wrap">
            <div className="mave-custom-wake-head">
              <span className="mave-field-label">Custom Wake Phrase(s)</span>
              <span className="mave-toggle-sub">
                {parsedCustomWakes.length
                  ? `Active: ${parsedCustomWakes.map((p) => `“${p}”`).join(', ')}`
                  : 'Optional — comma-separated (e.g. Hey Jarvis, Computer)'}
              </span>
            </div>
            <div className="mave-custom-wake-row">
              <input
                type="text"
                value={customWakePhrase}
                maxLength={80}
                onChange={(e) =>
                  onUpdateConfig({
                    voice: { ...config.voice, customWakePhrase: e.target.value },
                  })
                }
                placeholder="e.g. Hey Jarvis, Yo Desk"
                className="mave-input"
                aria-label="Custom wake phrase"
                spellCheck={false}
              />
              {customWakePhrase && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      voice: { ...config.voice, customWakePhrase: '' },
                    })
                  }
                  className="mave-icon-btn"
                  title="Clear custom wake phrase"
                  aria-label="Clear custom wake phrase"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="mave-slider-row">
            <span className="mave-field-label">
              Voice Speed ({(config.voice?.rate ?? 1.06).toFixed(2)}x)
            </span>
            <input
              type="range"
              min="0.8"
              max="1.4"
              step="0.02"
              value={config.voice?.rate ?? 1.06}
              onChange={(e) =>
                onUpdateConfig({
                  voice: { ...config.voice, rate: Number(e.target.value) },
                })
              }
              className="mave-range"
              aria-label="Voice speaking rate"
            />
          </div>

          {availableVoices.length > 0 && (
            <div className="mave-slider-row">
              <span className="mave-field-label">Voice Profile</span>
              <select
                value={config.voice?.voiceURI || ''}
                onChange={(e) =>
                  onUpdateConfig({
                    voice: { ...config.voice, voiceURI: e.target.value },
                  })
                }
                className="mave-select mave-voice-select"
                aria-label="Select spoken voice profile"
              >
                <option value="">Auto (Best English Voice)</option>
                {availableVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      <section className="mave-setup-section" ref={diagRef}>
        <div className="mave-setup-head">
          <div>
            <h3 className="mave-setup-title">System &amp; Voice Diagnostics</h3>
            <p className="mave-setup-sub">
              Verify browser speech recognition, TTS audio output, microphone capture, and live provider routes.
            </p>
          </div>
          <Activity size={16} className="mave-accent-icon" />
        </div>

        <div className="mave-diag-actions">
          <button
            type="button"
            onClick={handleRunDiagnostics}
            disabled={diagRunning}
            className="mave-btn-primary"
          >
            {diagRunning ? <Loader2 size={14} className="mave-spin" /> : <Activity size={14} />}
            <span>{diagRunning ? 'Checking...' : 'Run Diagnostics'}</span>
          </button>

          <button
            type="button"
            onClick={handleTestVoiceSample}
            className="mave-btn-ghost"
          >
            <Mic size={14} />
            <span>Test Voice Output</span>
          </button>
        </div>

        {diagReport && (
          <div className="mave-diag-list">
            <div className="mave-diag-row">
              <span className="mave-diag-key">Speech Recognition</span>
              <span className={`mave-diag-val ${diagReport.caps.speechRecognitionSupported ? 'is-ok' : 'is-err'}`}>
                {diagReport.caps.speechRecognitionSupported ? 'Supported' : 'Requires Chromium browser'}
              </span>
            </div>
            <div className="mave-diag-row">
              <span className="mave-diag-key">Voice Synthesis</span>
              <span className={`mave-diag-val ${diagReport.caps.speechSynthesisSupported ? 'is-ok' : 'is-err'}`}>
                {diagReport.caps.speechSynthesisSupported
                  ? `${diagReport.caps.englishVoiceCount} voices ready`
                  : 'TTS unsupported'}
              </span>
            </div>
            <div className="mave-diag-row">
              <span className="mave-diag-key">Microphone</span>
              <span className={`mave-diag-val ${diagReport.micOk ? 'is-ok' : 'is-err'}`}>
                {diagReport.micStatus}
              </span>
            </div>
            {diagReport.providerChecks.length === 0 ? (
              <div className="mave-diag-row">
                <span className="mave-diag-key">AI Providers</span>
                <span className="mave-diag-val">No API keys saved yet</span>
              </div>
            ) : (
              diagReport.providerChecks.map((pc) => (
                <div key={pc.providerId} className="mave-diag-row">
                  <span className="mave-diag-key">{pc.name}</span>
                  <span className={`mave-diag-val ${pc.ok ? 'is-ok' : 'is-err'}`}>
                    {pc.ok
                      ? `Online · ${pc.latencyMs}ms · ${pc.routedModel}`
                      : `Failed (${pc.latencyMs}ms) · ${pc.error}`}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {onClose && (
        <div className="mave-setup-footer">
          <button type="button" onClick={onClose} className="mave-btn-primary">
            <Sparkles size={14} />
            <span>Open Mave Console</span>
          </button>
        </div>
      )}
    </div>
  );
}
