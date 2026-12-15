import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PanelRight,
  Radio,
  RotateCcw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAppContext } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { useAccounts } from '@/shared/api/accounts';
import { useTrades } from '@/shared/api/trades';
import { useStrategies } from '@/shared/api/strategies';
import { useNotebookEntry } from '@/shared/api/notebook';
import { useAlertsAndWebhooks } from '@/shared/api/proFeatures';

import MaveCoreVisualizer from './components/MaveCoreVisualizer';
import OpenRouterSetupGuide from './components/OpenRouterSetupGuide';
import {
  clearMaveHistory,
  loadMaveConfig,
  loadMaveHistory,
  saveMaveConfig,
  saveMaveHistory,
} from './lib/maveStorage';
import {
  AI_PROVIDERS,
  getActiveProviderKey,
  getCachedWorkingModel,
  getProviderMeta,
  streamProviderChat,
} from './lib/aiProviders';
import {
  buildMaveSystemPrompt,
  buildTraderContextSnapshot,
} from './lib/traderContext';
import {
  DESTRUCTIVE_TOOLS,
  MAVE_TOOLS,
  describeConfirmation,
  executeMaveTool,
} from './lib/maveTools';
import {
  createMicLevelMonitor,
  extractWakeCommand,
  isSpeechRecognitionSupported,
  listEnglishVoices,
  speakText,
  startSpeechSession,
  stopSpeaking,
} from './lib/voiceEngine';

import './MaveOverlay.css';

const QUICK_PROMPTS = [
  {
    title: 'Desk Briefing',
    sub: 'Analyze live edge, streaks & today plan',
    prompt:
      'Give me a concise institutional desk briefing on my active account performance, strongest session, and today notebook plan.',
  },
  {
    title: 'Filter NY AM',
    sub: 'Isolate morning NY session across charts',
    prompt:
      'Filter the dashboard to NY AM session only and analyze my NQ and ES metrics there.',
  },
  {
    title: 'Size Next Trade',
    sub: 'Calculate contracts & 1R / 2R / 3R targets',
    prompt:
      'Calculate my position size for a 0.5% risk NQ Long entry at 21450 with stop at 21425 ($20 per point).',
  },
  {
    title: 'Market Intel',
    sub: 'Check macro calendar & market news',
    prompt:
      'Fetch upcoming high-impact economic calendar events and latest market headlines so I can prepare for the session.',
  },
];

function renderFormattedInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

function FormattedMessage({ content }) {
  const lines = String(content || '').split('\n');
  const blocks = [];
  let listBuf = [];
  let listOrdered = false;

  const flushList = (key) => {
    if (listBuf.length > 0) {
      const Tag = listOrdered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={`list-${key}`}>
          {listBuf.map((item, idx) => (
            <li key={idx}>{renderFormattedInline(item)}</li>
          ))}
        </Tag>
      );
      listBuf = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (/^[-*•]\s+/.test(trimmed)) {
      if (listBuf.length && listOrdered) flushList(idx);
      listOrdered = false;
      listBuf.push(trimmed.replace(/^[-*•]\s+/, ''));
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      if (listBuf.length && !listOrdered) flushList(idx);
      listOrdered = true;
      listBuf.push(trimmed.replace(/^\d+[.)]\s+/, ''));
    } else {
      flushList(idx);
      if (/^#{1,3}\s+/.test(trimmed)) {
        blocks.push(
          <h5 key={`h-${idx}`} className="mave-msg-heading">
            {renderFormattedInline(trimmed.replace(/^#{1,3}\s+/, ''))}
          </h5>
        );
      } else if (trimmed) {
        blocks.push(<p key={`p-${idx}`}>{renderFormattedInline(trimmed)}</p>);
      }
    }
  });
  flushList('end');

  return <>{blocks}</>;
}

function formatMetricMoney(val, unit) {
  const n = Number(val || 0);
  if (unit !== '$') return `${n >= 0 ? '+' : ''}${n.toFixed(2)}R`;
  const abs = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return `${n >= 0 ? '+' : '-'}$${abs}`;
}

export default function MaveOverlay({ onOpenModal }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { state: appState, dispatch } = useAppContext();
  const { accountId, setAccountId } = useDashboardAccount();
  const { settings, update: updateSettings, isReducedMotion } = useSettings();

  const { data: accounts = [] } = useAccounts();
  const { data: trades = [] } = useTrades(accountId);
  const { data: strategies = [] } = useStrategies();
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const { data: notebookToday } = useNotebookEntry(todayIso, 'live_demo');
  const { data: alertsData } = useAlertsAndWebhooks({ enabled: Boolean(user) });

  const [config, setConfig] = useState(() => loadMaveConfig());
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('console'); // 'console' | 'setup'
  const [messages, setMessages] = useState(() => loadMaveHistory());
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('idle'); // idle | listening | thinking | acting | speaking | error
  const [streamingText, setStreamingText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [errorBanner, setErrorBanner] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [activeRouteModel, setActiveRouteModel] = useState('');

  const activeProvider = config.activeProvider || 'openrouter';
  const providerMeta = useMemo(() => getProviderMeta(activeProvider), [activeProvider]);
  const activeApiKey = useMemo(() => getActiveProviderKey(config), [config]);
  const readyProviders = useMemo(
    () =>
      AI_PROVIDERS.filter((p) =>
        Boolean(String(config[p.keyField] || '').trim())
      ),
    [config]
  );
  const alternateReadyProvider = useMemo(
    () => readyProviders.find((p) => p.id !== activeProvider) || null,
    [readyProviders, activeProvider]
  );

  const abortRef = useRef(null);
  const stopSpeechRef = useRef(null);
  const stopMicMonitorRef = useRef(null);
  const stopWakeRef = useRef(null);
  const confirmResolverRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const sendMessageRef = useRef(null);

  const updateConfig = useCallback((patch) => {
    setConfig((prev) => {
      const next = {
        ...prev,
        ...patch,
        voice: patch.voice ? { ...prev.voice, ...patch.voice } : prev.voice,
      };
      saveMaveConfig(next);
      return next;
    });
  }, []);

  useEffect(() => {
    setActiveRouteModel(getCachedWorkingModel(activeProvider));
  }, [activeProvider]);

  useEffect(() => {
    const sync = () => setAvailableVoices(listEnglishVoices());
    sync();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', sync);
      return () => window.speechSynthesis.removeEventListener?.('voiceschanged', sync);
    }
    return undefined;
  }, []);

  useEffect(() => {
    saveMaveHistory(messages);
  }, [messages]);

  useEffect(() => {
    if (!bodyScrollRef.current) return;
    bodyScrollRef.current.scrollTop = bodyScrollRef.current.scrollHeight;
  }, [messages, streamingText, pendingConfirm, activeTab, isOpen]);

  useHotkey('mod+j', () => setIsOpen((v) => !v));
  useHotkey('alt+m', () => setIsOpen((v) => !v));

  useEffect(() => {
    const onToggle = () => setIsOpen((v) => !v);
    const onOpen = (e) => {
      setIsOpen(true);
      if (e?.detail?.tab) setActiveTab(e.detail.tab);
      if (e?.detail?.mode) updateConfig({ hudMode: e.detail.mode });
    };
    window.addEventListener('mavrix:toggle-mave', onToggle);
    window.addEventListener('mavrix:open-mave', onOpen);
    return () => {
      window.removeEventListener('mavrix:toggle-mave', onToggle);
      window.removeEventListener('mavrix:open-mave', onOpen);
    };
  }, [updateConfig]);

  const snapshot = useMemo(
    () =>
      buildTraderContextSnapshot({
        pathname: location.pathname,
        user,
        appState,
        activeAccountId: accountId,
        accounts,
        trades,
        strategies,
        notebookToday,
        alertsData,
        settings,
      }),
    [
      location.pathname,
      user,
      appState,
      accountId,
      accounts,
      trades,
      strategies,
      notebookToday,
      alertsData,
      settings,
    ]
  );

  const speakResponse = useCallback(
    (text) => {
      if (!config.voice?.autoSpeak || !text) return;
      setStatus('speaking');
      speakText(text, {
        rate: config.voice?.rate ?? 1.06,
        pitch: config.voice?.pitch ?? 0.98,
        voiceURI: config.voice?.voiceURI || '',
        onStart: () => setStatus('speaking'),
        onEnd: () => setStatus((cur) => (cur === 'speaking' ? 'idle' : cur)),
      });
    },
    [config.voice]
  );

  const stopAllAudioAndRequests = useCallback(() => {
    stopSpeaking();
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // ignore abort error
      }
      abortRef.current = null;
    }
    if (stopSpeechRef.current) {
      stopSpeechRef.current();
      stopSpeechRef.current = null;
    }
    if (stopMicMonitorRef.current) {
      stopMicMonitorRef.current();
      stopMicMonitorRef.current = null;
    }
    setLiveTranscript('');
    setAudioLevel(0);
    setStatus('idle');
  }, []);

  const requestConfirmation = useCallback((name, args) => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setPendingConfirm({
        name,
        args,
        prompt: describeConfirmation(name, args),
      });
    });
  }, []);

  const resolveConfirmation = (approved) => {
    const fn = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setPendingConfirm(null);
    fn?.(approved);
  };

  const runLocalDeskBriefing = useCallback(() => {
    const perf = snapshot.performanceSummary;
    const acc = snapshot.activeAccount;
    const bestSym = perf.bySymbol?.[0];
    const bestSess = [...(perf.bySession || [])].sort((a, b) => b.total - a.total)[0];
    const planText = snapshot.todayNotebook?.morningPlan
      ? `Today's plan notes: ${snapshot.todayNotebook.morningPlan}`
      : 'No morning plan logged in today’s notebook yet.';

    const reply =
      `**Desk Briefing — ${acc?.name || 'Active Account'}**\n` +
      `- Trades analyzed: **${perf.tradeCount}** · Win rate **${perf.winRatePct}%** · Net **${formatMetricMoney(perf.netPerformance, perf.metricUnit)}** · Profit Factor **${perf.profitFactor}**.\n` +
      (bestSym
        ? `- Top instrument: **${bestSym.key}** (${formatMetricMoney(bestSym.total, perf.metricUnit)} across ${bestSym.n} trades).\n`
        : '') +
      (bestSess
        ? `- Strongest session: **${bestSess.key}** (${formatMetricMoney(bestSess.total, perf.metricUnit)}).\n`
        : '') +
      `- ${planText}\n\n` +
      `Connect an OpenRouter, NVIDIA NIM, or Google AI key in **Setup** for conversational voice commands and automated workspace actions.`;

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', content: 'Run local desk briefing', ts: Date.now() },
      { id: `a_${Date.now() + 1}`, role: 'assistant', content: reply, ts: Date.now() + 1 },
    ]);
    speakResponse(reply);
  }, [snapshot, speakResponse]);

  const sendMessage = useCallback(
    async (rawText) => {
      const text = String(rawText || '').trim();
      if (!text) return;

      stopSpeaking();
      setErrorBanner('');
      setLastPrompt(text);

      if (!activeApiKey) {
        setIsOpen(true);
        setActiveTab('setup');
        setErrorBanner(
          `Add your ${providerMeta.name} API key below (or switch to a saved provider) to activate live Mave reasoning.`
        );
        return;
      }

      const userMsg = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: text,
        ts: Date.now(),
      };

      const historySnapshot = [...messages, userMsg];
      setMessages(historySnapshot);
      setInput('');
      setStreamingText('');
      setStatus('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      const systemPrompt = buildMaveSystemPrompt({
        snapshot,
        persona: config.persona,
      });

      const apiMessages = [
        { role: 'system', content: systemPrompt },
        ...historySnapshot.slice(-16).map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ];

      const executedActions = [];
      let finalContent = '';
      let usedModel = '';

      try {
        for (let round = 0; round < 5; round += 1) {
          setStatus('thinking');
          setStreamingText('');

          const result = await streamProviderChat({
            provider: activeProvider,
            apiKey: activeApiKey,
            messages: apiMessages,
            tools: MAVE_TOOLS,
            temperature: config.temperature ?? 0.35,
            maxTokens: config.maxTokens ?? 1600,
            signal: controller.signal,
            onDelta: (_delta, full) => {
              setStreamingText(full);
            },
          });

          if (result?.model) {
            usedModel = result.model;
            setActiveRouteModel(result.model);
          }

          if (!result.toolCalls || result.toolCalls.length === 0) {
            finalContent = result.content || 'Done.';
            break;
          }

          apiMessages.push({
            role: 'assistant',
            content: result.content || null,
            tool_calls: result.toolCalls,
          });

          setStatus('acting');

          for (const tc of result.toolCalls) {
            const fnName = tc.function?.name;
            let parsedArgs = {};
            try {
              parsedArgs = tc.function?.arguments
                ? JSON.parse(tc.function.arguments)
                : {};
            } catch {
              parsedArgs = {};
            }

            let toolOutput;
            if (DESTRUCTIVE_TOOLS.has(fnName)) {
              const ok = await requestConfirmation(fnName, parsedArgs);
              if (!ok) {
                toolOutput = {
                  ok: false,
                  cancelledByUser: true,
                  error: 'Cancelled by trader.',
                };
                executedActions.push({
                  ok: false,
                  label: `Cancelled ${fnName.replace(/_/g, ' ')}`,
                });
              }
            }

            if (!toolOutput) {
              try {
                toolOutput = await executeMaveTool(fnName, parsedArgs, {
                  navigate,
                  dispatch,
                  queryClient,
                  accounts,
                  activeAccountId: accountId,
                  setActiveAccountId: setAccountId,
                  trades,
                  strategies,
                  appState,
                  updateSettings,
                  openModal: onOpenModal,
                });
                executedActions.push({
                  ok: toolOutput.ok !== false,
                  label: toolOutput.summary || toolOutput.error || fnName.replace(/_/g, ' '),
                });
              } catch (err) {
                toolOutput = { ok: false, error: err?.message || 'Action failed.' };
                executedActions.push({
                  ok: false,
                  label: err?.message || `${fnName} failed`,
                });
              }
            }

            apiMessages.push({
              role: 'tool',
              name: fnName,
              tool_call_id: tc.id,
              content: JSON.stringify(toolOutput),
            });
          }
        }

        if (!finalContent && executedActions.length > 0) {
          finalContent = executedActions.map((a) => a.label).join('. ');
        }

        const assistantMsg = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: finalContent || 'Completed.',
          actions: executedActions,
          provider: providerMeta.name,
          model: usedModel || undefined,
          ts: Date.now(),
        };

        setStreamingText('');
        setMessages((prev) => [...prev, assistantMsg]);
        setStatus('idle');
        if (finalContent) speakResponse(finalContent);
      } catch (err) {
        if (err?.name === 'AbortError') {
          setStreamingText('');
          setStatus('idle');
          return;
        }
        const msg = err?.message || `${providerMeta.name} request failed.`;
        setStreamingText('');
        setStatus('error');
        setErrorBanner(msg);
      } finally {
        abortRef.current = null;
      }
    },
    [
      activeApiKey,
      activeProvider,
      config.persona,
      config.temperature,
      config.maxTokens,
      providerMeta.name,
      messages,
      snapshot,
      navigate,
      dispatch,
      queryClient,
      accounts,
      accountId,
      setAccountId,
      trades,
      strategies,
      appState,
      updateSettings,
      onOpenModal,
      requestConfirmation,
      speakResponse,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const toggleListening = useCallback(async () => {
    if (status === 'listening') {
      if (stopSpeechRef.current) {
        stopSpeechRef.current();
        stopSpeechRef.current = null;
      }
      if (stopMicMonitorRef.current) {
        stopMicMonitorRef.current();
        stopMicMonitorRef.current = null;
      }
      setLiveTranscript('');
      setStatus('idle');
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setErrorBanner('Speech recognition requires a Chromium-based browser (Chrome, Edge, Brave).');
      return;
    }

    stopSpeaking();
    setErrorBanner('');
    setLiveTranscript('');
    setStatus('listening');

    const stopMonitor = await createMicLevelMonitor(setAudioLevel);
    stopMicMonitorRef.current = stopMonitor;

    const stopRec = startSpeechSession({
      continuous: false,
      onInterim: (t) => {
        setLiveTranscript(t);
      },
      onFinal: (finalText) => {
        setLiveTranscript('');
        if (stopMicMonitorRef.current) {
          stopMicMonitorRef.current();
          stopMicMonitorRef.current = null;
        }
        if (stopSpeechRef.current) {
          stopSpeechRef.current();
          stopSpeechRef.current = null;
        }
        setStatus('idle');
        sendMessageRef.current?.(finalText);
      },
      onError: (readable) => {
        setErrorBanner(readable);
        setLiveTranscript('');
        stopMonitor();
        setStatus('error');
      },
      onEnd: () => {
        stopMonitor();
        stopSpeechRef.current = null;
        setLiveTranscript('');
        setStatus((cur) => (cur === 'listening' ? 'idle' : cur));
      },
    });
    stopSpeechRef.current = stopRec;
  }, [status]);

  useEffect(() => {
    const active =
      isOpen &&
      Boolean(config.voice?.wakeWordEnabled) &&
      isSpeechRecognitionSupported() &&
      status === 'idle';

    if (!active) {
      if (stopWakeRef.current) {
        stopWakeRef.current();
        stopWakeRef.current = null;
      }
      return undefined;
    }

    const stop = startSpeechSession({
      continuous: true,
      onFinal: (transcript) => {
        const { matched, command } = extractWakeCommand(transcript);
        if (!matched) return;
        if (command) {
          sendMessageRef.current?.(command);
        } else {
          toggleListening();
        }
      },
      onError: () => {},
      onEnd: () => {
        stopWakeRef.current = null;
      },
    });
    stopWakeRef.current = stop;

    return () => {
      stop();
      stopWakeRef.current = null;
    };
  }, [isOpen, config.voice?.wakeWordEnabled, status, toggleListening]);

  useEffect(() => stopAllAudioAndRequests, [stopAllAudioAndRequests]);

  const statusLabel =
    status === 'listening'
      ? 'Listening'
      : status === 'thinking'
        ? 'Reasoning'
        : status === 'acting'
          ? 'Executing'
          : status === 'speaking'
            ? 'Speaking'
            : status === 'error'
              ? 'Attention'
              : 'Standby';

  const perf = snapshot.performanceSummary;
  const activeAcc = snapshot.activeAccount;

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mave-launcher"
        aria-label="Open Mave AI Copilot (Alt+M)"
        title="Open Mave AI (Alt+M or Ctrl+J)"
      >
        <MaveCoreVisualizer
          status={status}
          audioLevel={audioLevel}
          size={36}
          reducedMotion={isReducedMotion}
        />
        <span className="mave-launcher-meta">
          <span className="mave-launcher-title">Mave AI</span>
          <span className="mave-launcher-sub">
            {activeApiKey ? `${providerMeta.shortName} · ${statusLabel}` : 'Setup AI Key'}
          </span>
        </span>
      </button>
    );
  }

  if (config.hudMode === 'orb') {
    return (
      <aside className="mave-orb-dock" aria-label="Mave AI Voice Orb">
        <MaveCoreVisualizer
          status={status}
          audioLevel={audioLevel}
          size={92}
          reducedMotion={isReducedMotion}
        />
        <span className="mave-orb-status">{statusLabel}</span>
        <span className="mave-orb-provider">{providerMeta.shortName} · Auto</span>
        {(liveTranscript || streamingText) && (
          <div className="mave-orb-transcript">{liveTranscript || streamingText}</div>
        )}
        <div className="mave-orb-actions">
          <button
            type="button"
            onClick={toggleListening}
            className={`mave-mic-btn${status === 'listening' ? ' is-listening' : ''}`}
            aria-label={status === 'listening' ? 'Stop listening' : 'Listen'}
            title="Push to Talk"
          >
            {status === 'listening' ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
          {status === 'speaking' && (
            <button
              type="button"
              onClick={stopAllAudioAndRequests}
              className="mave-icon-btn is-active"
              aria-label="Stop speaking"
              title="Stop Voice"
            >
              <Square size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => updateConfig({ hudMode: 'drawer' })}
            className="mave-icon-btn"
            aria-label="Expand to drawer"
            title="Drawer View"
          >
            <Maximize2 size={14} />
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="mave-icon-btn"
            aria-label="Minimize Mave"
            title="Minimize"
          >
            <X size={14} />
          </button>
        </div>
      </aside>
    );
  }

  const isTheater = config.hudMode === 'theater';

  return (
    <>
      {isTheater && (
        <div
          className="mave-theater-backdrop"
          onClick={() => updateConfig({ hudMode: 'drawer' })}
          aria-hidden="true"
        />
      )}

      <aside
        className={`mave-panel ${isTheater ? 'is-theater' : 'is-drawer'}`}
        role="dialog"
        aria-label="Mave AI Trading Copilot"
      >
        <header className="mave-hud-header">
          <div className="mave-hud-brand">
            <MaveCoreVisualizer
              status={status}
              audioLevel={audioLevel}
              size={42}
              reducedMotion={isReducedMotion}
            />
            <div className="mave-hud-titles">
              <div className="mave-hud-name-row">
                <h2 className="mave-hud-name">Mave AI</h2>
                <span className={`mave-hud-state is-${status}`}>{statusLabel}</span>
              </div>
              <div className="mave-hud-context">
                {activeAcc ? `${activeAcc.name} · ` : ''}
                {snapshot.currentPage?.label || 'Workspace'}
                {activeRouteModel ? ` · ${activeRouteModel}` : ''}
              </div>
            </div>
          </div>

          <div className="mave-hud-controls">
            <button
              type="button"
              onClick={() =>
                updateConfig({
                  voice: { ...config.voice, autoSpeak: !config.voice?.autoSpeak },
                })
              }
              className={`mave-icon-btn${config.voice?.autoSpeak ? ' is-active' : ''}`}
              title={config.voice?.autoSpeak ? 'Mute auto-voice' : 'Enable auto-voice'}
              aria-label="Toggle auto voice"
            >
              {config.voice?.autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>

            <button
              type="button"
              onClick={() => updateConfig({ hudMode: 'orb' })}
              className="mave-icon-btn"
              title="Compact Orb Mode"
              aria-label="Compact Orb Mode"
            >
              <Radio size={15} />
            </button>

            <button
              type="button"
              onClick={() => updateConfig({ hudMode: isTheater ? 'drawer' : 'theater' })}
              className={`mave-icon-btn${isTheater ? ' is-active' : ''}`}
              title={isTheater ? 'Switch to Drawer' : 'Expand Tactical Theater'}
              aria-label={isTheater ? 'Switch to Drawer' : 'Expand Tactical Theater'}
            >
              {isTheater ? <Minimize2 size={15} /> : <PanelRight size={15} />}
            </button>

            {messages.length > 0 && activeTab === 'console' && (
              <button
                type="button"
                onClick={() => {
                  clearMaveHistory();
                  setMessages([]);
                }}
                className="mave-icon-btn"
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={14} />
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="mave-icon-btn"
              title="Minimize (Alt+M)"
              aria-label="Close Mave AI"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="mave-subbar">
          <div className="mave-desk-summary">
            <strong>{perf.tradeCount}</strong> trades
            <span>·</span>
            <strong>{perf.winRatePct}%</strong> win
            <span>·</span>
            <strong className={perf.netPerformance >= 0 ? 'is-win' : 'is-loss'}>
              {formatMetricMoney(perf.netPerformance, perf.metricUnit)}
            </strong>
          </div>

          <div className="mave-tab-switch" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'console'}
              onClick={() => setActiveTab('console')}
              className={activeTab === 'console' ? 'is-active' : ''}
            >
              Console
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'setup'}
              onClick={() => setActiveTab('setup')}
              className={activeTab === 'setup' ? 'is-active' : ''}
            >
              Setup{!activeApiKey ? ' (Key)' : ''}
            </button>
          </div>
        </div>

        {isTheater && activeTab === 'console' && (
          <div className="mave-theater-hero">
            <MaveCoreVisualizer
              status={status}
              audioLevel={audioLevel}
              size={112}
              reducedMotion={isReducedMotion}
            />
            <div className="mave-theater-brief">
              <div className="mave-theater-kpis">
                <div className="mave-kpi-cell">
                  <span className="mave-kpi-label">Net Result</span>
                  <span
                    className={`mave-kpi-val ${perf.netPerformance >= 0 ? 'is-win' : 'is-loss'}`}
                  >
                    {formatMetricMoney(perf.netPerformance, perf.metricUnit)}
                  </span>
                </div>
                <div className="mave-kpi-cell">
                  <span className="mave-kpi-label">Expectancy</span>
                  <span className="mave-kpi-val">
                    {perf.expectancy}
                    {perf.metricUnit === 'R' ? 'R' : ''}
                  </span>
                </div>
                <div className="mave-kpi-cell">
                  <span className="mave-kpi-label">Profit Factor</span>
                  <span className="mave-kpi-val">{perf.profitFactor}</span>
                </div>
                <div className="mave-kpi-cell">
                  <span className="mave-kpi-label">Max Drawdown</span>
                  <span className="mave-kpi-val is-loss">
                    {formatMetricMoney(-Math.abs(perf.maxDrawdown), perf.metricUnit)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="mave-body" ref={bodyScrollRef}>
          {activeTab === 'setup' ? (
            <OpenRouterSetupGuide
              config={config}
              onUpdateConfig={updateConfig}
              availableVoices={availableVoices}
              onClose={() => setActiveTab('console')}
            />
          ) : (
            <>
              {!activeApiKey && (
                <div className="mave-key-notice">
                  <h4>Connect an AI Key to Activate {providerMeta.name}</h4>
                  <p>
                    Mave supports OpenRouter, NVIDIA NIM, and Google AI with automatic model discovery and zero manual model setup. Your keys stay strictly in local browser storage.
                  </p>
                  <div className="mave-key-notice-actions">
                    <button
                      type="button"
                      onClick={() => setActiveTab('setup')}
                      className="mave-btn-primary"
                    >
                      <KeyRound size={14} />
                      <span>Add {providerMeta.name} Key</span>
                    </button>
                    {alternateReadyProvider && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner('');
                          updateConfig({ activeProvider: alternateReadyProvider.id });
                        }}
                        className="mave-btn-ghost"
                      >
                        <ArrowRight size={14} />
                        <span>Switch to {alternateReadyProvider.name}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={runLocalDeskBriefing}
                      className="mave-btn-ghost"
                    >
                      <Sparkles size={14} />
                      <span>Local Briefing</span>
                    </button>
                  </div>
                </div>
              )}

              {errorBanner && (
                <div className="mave-status-banner is-err mave-error-box">
                  <div className="mave-error-row">
                    <AlertTriangle size={14} className="mave-banner-icon" />
                    <span>{errorBanner}</span>
                  </div>
                  <div className="mave-error-actions">
                    {lastPrompt && activeApiKey && (
                      <button
                        type="button"
                        onClick={() => sendMessage(lastPrompt)}
                        className="mave-mini-action"
                      >
                        <RotateCcw size={12} />
                        <span>Retry</span>
                      </button>
                    )}
                    {alternateReadyProvider && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorBanner('');
                          setStatus('idle');
                          updateConfig({ activeProvider: alternateReadyProvider.id });
                        }}
                        className="mave-mini-action"
                      >
                        <ArrowRight size={12} />
                        <span>Use {alternateReadyProvider.name}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('setup')}
                      className="mave-mini-action"
                    >
                      <Settings2 size={12} />
                      <span>Setup</span>
                    </button>
                  </div>
                </div>
              )}

              {messages.length === 0 && !streamingText && (
                <div className="mave-quick-grid">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q.title}
                      type="button"
                      onClick={() =>
                        activeApiKey
                          ? sendMessage(q.prompt)
                          : q.title === 'Desk Briefing'
                            ? runLocalDeskBriefing()
                            : setActiveTab('setup')
                      }
                      className="mave-quick-chip"
                    >
                      <span className="mave-quick-chip-title">{q.title}</span>
                      <span className="mave-quick-chip-sub">{q.sub}</span>
                    </button>
                  ))}
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`mave-msg ${m.role === 'user' ? 'is-user' : 'is-assistant'}`}
                >
                  <div className="mave-msg-meta">
                    <span>{m.role === 'user' ? 'You' : 'Mave'}</span>
                    {m.role === 'assistant' && m.provider && (
                      <span className="mave-msg-route">
                        · {m.provider}
                        {m.model ? ` (${m.model})` : ''}
                      </span>
                    )}
                    {m.role === 'assistant' && m.content && (
                      <button
                        type="button"
                        onClick={() => speakResponse(m.content)}
                        className="mave-speak-msg-btn"
                        aria-label="Read message aloud"
                        title="Speak"
                      >
                        <Volume2 size={12} />
                      </button>
                    )}
                  </div>

                  {Array.isArray(m.actions) && m.actions.length > 0 && (
                    <div className="mave-actions-list">
                      {m.actions.map((act, i) => (
                        <div
                          key={i}
                          className={`mave-action-item${act.ok === false ? ' is-err' : ''}`}
                        >
                          <CheckCircle2 size={12} />
                          <span>{act.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mave-bubble">
                    <FormattedMessage content={m.content} />
                  </div>
                </div>
              ))}

              {streamingText && (
                <div className="mave-msg is-assistant">
                  <div className="mave-msg-meta">
                    <span>Mave</span>
                    <span className="mave-msg-route">· {providerMeta.name}</span>
                  </div>
                  <div className="mave-bubble">
                    <FormattedMessage content={streamingText} />
                  </div>
                </div>
              )}

              {pendingConfirm && (
                <div className="mave-confirm-card" role="alertdialog" aria-label="Confirm action">
                  <p>{pendingConfirm.prompt}</p>
                  <div className="mave-confirm-actions">
                    <button
                      type="button"
                      onClick={() => resolveConfirmation(true)}
                      className="mave-btn-danger"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveConfirmation(false)}
                      className="mave-btn-ghost"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {liveTranscript && activeTab === 'console' && (
          <div className="mave-transcript-bar">
            <span>Heard: &ldquo;{liveTranscript}&rdquo;</span>
          </div>
        )}

        {activeTab === 'console' && (
          <div className="mave-composer">
            <div className="mave-composer-box">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder={
                  activeApiKey
                    ? 'Ask Mave or issue a desk command...'
                    : `Connect ${providerMeta.name} key in Setup to chat...`
                }
                className="mave-textarea"
                aria-label="Message Mave AI"
              />

              <button
                type="button"
                onClick={toggleListening}
                className={`mave-mic-btn${status === 'listening' ? ' is-listening' : ''}`}
                aria-label={status === 'listening' ? 'Stop listening' : 'Listen'}
                title={status === 'listening' ? 'Stop listening' : 'Speak command'}
              >
                {status === 'listening' ? <MicOff size={15} /> : <Mic size={15} />}
              </button>

              {status === 'thinking' || status === 'acting' || status === 'speaking' ? (
                <button
                  type="button"
                  onClick={stopAllAudioAndRequests}
                  className="mave-btn-ghost mave-stop-btn"
                  aria-label="Stop Mave"
                >
                  <Square size={12} />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendMessage(input)}
                  disabled={!input.trim()}
                  className="mave-send-btn"
                  aria-label="Send message"
                >
                  <Send size={13} />
                  <span>Send</span>
                </button>
              )}
            </div>

            <div className="mave-composer-foot">
              <div className="mave-foot-left">
                <select
                  value={activeProvider}
                  onChange={(e) => {
                    setErrorBanner('');
                    setStatus('idle');
                    updateConfig({ activeProvider: e.target.value });
                  }}
                  aria-label="Active AI provider"
                  className="mave-inline-provider-select"
                >
                  {AI_PROVIDERS.map((p) => {
                    const hasKey = Boolean(String(config[p.keyField] || '').trim());
                    return (
                      <option key={p.id} value={p.id}>
                        {p.shortName} {hasKey ? '(Ready)' : '(Key)'}
                      </option>
                    );
                  })}
                </select>
                <span className="mave-foot-meta">
                  Auto · Alt+M
                  {config.voice?.wakeWordEnabled ? ' · Hey Mave' : ''}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('setup')}
                className="mave-foot-configure-btn"
              >
                <Settings2 size={11} />
                <span>Keys &amp; Voice</span>
              </button>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
