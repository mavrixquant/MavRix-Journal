import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Command,
  KeyRound,
  Mic,
  MicOff,
  Minimize2,
  PanelRight,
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
import { usePageAccess } from '@/app/providers/usePageAccess';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { useAccounts } from '@/shared/api/accounts';
import { useTrades } from '@/shared/api/trades';
import { useStrategies } from '@/shared/api/strategies';
import { useTags } from '@/shared/api/tags';
import { useBacktestSessions } from '@/shared/api/backtestSessions';
import { useNotebookEntry } from '@/shared/api/notebook';
import { useAlertsAndWebhooks } from '@/shared/api/proFeatures';

import MaveCoreVisualizer from './components/MaveCoreVisualizer';
import OpenRouterSetupGuide from './components/OpenRouterSetupGuide';
import MaveJarvisHUD from './components/MaveJarvisHUD';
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
  executePageAction,
  markMaveNavigation,
  subscribeMavePageBridge,
} from './lib/mavePageBridge';
import {
  MAVE_COMMAND_CATALOG,
  matchLocalMaveIntent,
} from './lib/maveCommandRouter';
import {
  buildMaveSystemPrompt,
  buildTraderContextSnapshot,
} from './lib/traderContext';
import {
  MAVE_TOOLS,
  VISUAL_PAGE_TOOLS,
  describeConfirmation,
  executeMaveTool,
  requiresConfirmation,
} from './lib/maveTools';
import {
  createAudioBus,
  createMicLevelMonitor,
  createSpeechStreamer,
  extractWakeCommand,
  isDismissPhrase,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  listEnglishVoices,
  parseCustomWakePhrases,
  parseVoiceConfirmation,
  resetAudioBus,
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

export default function MaveOverlay({ onOpenModal, hasActiveBanner = false, onOpenChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { state: appState, dispatch } = useAppContext();
  const { accountId, setAccountId } = useDashboardAccount();
  const { getPageAccess } = usePageAccess();
  const { settings, update: updateSettings, reset: resetSettings, isReducedMotion } = useSettings();

  const { data: accounts = [] } = useAccounts();
  const { data: trades = [] } = useTrades(accountId);
  const { data: strategies = [] } = useStrategies();
  const { data: tags = [] } = useTags();
  const { data: backtestSessions = [] } = useBacktestSessions();
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const { data: notebookToday } = useNotebookEntry(todayIso, 'live_demo');
  const { data: alertsData } = useAlertsAndWebhooks({ enabled: Boolean(user) });

  const [config, setConfig] = useState(() => loadMaveConfig());
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('console'); // 'console' | 'setup'
  const [messages, setMessages] = useState(() => loadMaveHistory());
  const [input, setInput] = useState('');
  const [phase, setPhaseState] = useState('idle'); // idle | listening | thinking | acting | error
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [jarvisCompact, setJarvisCompact] = useState(false);
  const [bridgeRevision, setBridgeRevision] = useState(0);
  const [liveMode, setLiveMode] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [availableVoices, setAvailableVoices] = useState([]);
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [errorBanner, setErrorBanner] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [activeRouteModel, setActiveRouteModel] = useState('');
  const [dockTop, setDockTop] = useState(() => (hasActiveBanner ? 117 : 78));
  const [setupFocusSection, setSetupFocusSection] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [activeTurn, setActiveTurn] = useState({
    requestId: 0,
    replyId: '',
    userText: '',
    replyText: '',
    isStreaming: false,
  });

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
  const confirmResolverRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const sendMessageRef = useRef(null);
  const startListeningRef = useRef(null);
  const streamerRef = useRef(null);
  const phaseRef = useRef('idle');
  const speakingRef = useRef(false);
  const liveModeRef = useRef(false);
  const immersiveRef = useRef(false);
  const pttHeldRef = useRef(false);
  const listenTokenRef = useRef(0);
  const requestIdRef = useRef(0);
  const messagesRef = useRef(messages);
  const configRef = useRef(config);
  const busRef = useRef(null);
  if (!busRef.current) busRef.current = createAudioBus();
  const bus = busRef.current;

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
    configRef.current = config;
  }, [config]);
  useEffect(() => {
    immersiveRef.current = immersive;
  }, [immersive]);
  useEffect(() => {
    return subscribeMavePageBridge(() => setBridgeRevision((n) => n + 1));
  }, []);

  useEffect(() => {
    saveMaveHistory(messages);
  }, [messages]);

  useEffect(() => {
    if (!bodyScrollRef.current) return;
    bodyScrollRef.current.scrollTop = bodyScrollRef.current.scrollHeight;
  }, [messages, streamingText, pendingConfirm, activeTab, isOpen]);

  useEffect(() => {
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let raf = 0;
    const syncTopOffset = () => {
      const hb = document.querySelector('.hb-root');
      const fallbackBottom = hasActiveBanner ? 107 : 68;
      const bottom = hb ? hb.getBoundingClientRect().bottom : fallbackBottom;
      const next = Math.max(12, Math.round(bottom + 10));
      setDockTop((prev) => (prev === next ? prev : next));
    };
    const scheduleSync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(syncTopOffset);
    };

    syncTopOffset();
    window.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', scheduleSync, { passive: true });
    const hbEl = document.querySelector('.hb-root');
    const ro = hbEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleSync) : null;
    if (ro && hbEl) ro.observe(hbEl);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
      ro?.disconnect();
    };
  }, [hasActiveBanner]);

  useEffect(() => {
    if (!isOpen || immersive) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, immersive]);

  useHotkey('mod+j', () => setIsOpen((v) => !v));
  useHotkey('alt+m', () => setIsOpen((v) => !v));
  useHotkey('alt+j', () => setImmersive((v) => !v));

  useEffect(() => {
    const onToggle = () => setIsOpen((v) => !v);
    const onOpen = (e) => {
      setIsOpen(true);
      if (e?.detail?.tab) setActiveTab(e.detail.tab);
      if (e?.detail?.mode === 'jarvis') setImmersive(true);
      else if (e?.detail?.mode === 'theater' || e?.detail?.mode === 'drawer') {
        updateConfig({ hudMode: e.detail.mode });
      }
    };
    window.addEventListener('mavrix:toggle-mave', onToggle);
    window.addEventListener('mavrix:open-mave', onOpen);
    return () => {
      window.removeEventListener('mavrix:toggle-mave', onToggle);
      window.removeEventListener('mavrix:open-mave', onOpen);
    };
  }, [updateConfig]);

  const snapshot = useMemo(() => {
    // Include bridgeRevision so snapshot updates live whenever page controllers mount/update
    void bridgeRevision;
    return buildTraderContextSnapshot({
      pathname: location.pathname,
      user,
      appState,
      activeAccountId: accountId,
      accounts,
      trades,
      strategies,
      tags,
      backtestSessions,
      notebookToday,
      alertsData,
      settings,
      getPageAccess,
    });
  }, [
    bridgeRevision,
    location.pathname,
    user,
    appState,
    accountId,
    accounts,
    trades,
    strategies,
    tags,
    backtestSessions,
    notebookToday,
    alertsData,
    settings,
    getPageAccess,
  ]);

  // ==========================================================================
  // Conversation controller
  //   phase     : idle | listening | thinking | acting | error   (what Mave is doing)
  //   isSpeaking: boolean                                        (TTS is playing)
  //   status    : derived for visuals
  // All async callbacks read refs, never stale closure state.
  // ==========================================================================
  const setPhase = useCallback((p) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const setSpeaking = useCallback((v) => {
    speakingRef.current = v;
    setIsSpeaking(v);
  }, []);

  const setLive = useCallback((v) => {
    liveModeRef.current = v;
    setLiveMode(v);
  }, []);

  const cancelSpeech = useCallback(() => {
    stopSpeaking();
    streamerRef.current = null;
    setSpeaking(false);
  }, [setSpeaking]);

  const stopListeningInternal = useCallback(() => {
    listenTokenRef.current += 1; // invalidates pending recognizer callbacks
    if (stopSpeechRef.current) {
      stopSpeechRef.current();
      stopSpeechRef.current = null;
    }
    if (stopMicMonitorRef.current) {
      stopMicMonitorRef.current();
      stopMicMonitorRef.current = null;
    }
    setLiveTranscript('');
    resetAudioBus(bus);
  }, [bus]);

  const abortRequest = useCallback(() => {
    requestIdRef.current += 1; // detaches in-flight request callbacks
    if (confirmResolverRef.current) {
      try {
        confirmResolverRef.current(false);
      } catch {
        // ignore
      }
      confirmResolverRef.current = null;
      setPendingConfirm(null);
    }
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // ignore
      }
      abortRef.current = null;
    }
    setStreamingText('');
    setActiveTurn((prev) => ({
      ...prev,
      isStreaming: false,
    }));
  }, []);

  /** Hard stop: speech, request, mic, live mode. */
  const stopAllAudioAndRequests = useCallback(() => {
    abortRequest();
    cancelSpeech();
    stopListeningInternal();
    setLive(false);
    setPhase('idle');
  }, [abortRequest, cancelSpeech, stopListeningInternal, setLive, setPhase]);

  const speakResponse = useCallback(
    (text, force = false, { onFinish } = {}) => {
      const voice = configRef.current.voice || {};
      if (!text || (!force && !voice.autoSpeak)) {
        onFinish?.();
        return;
      }
      cancelSpeech();
      const s = createSpeechStreamer({
        rate: voice.rate ?? 1.06,
        pitch: voice.pitch ?? 0.98,
        voiceURI: voice.voiceURI || '',
        bus,
        onStart: () => setSpeaking(true),
        onEnd: () => {
          if (streamerRef.current === s) {
            streamerRef.current = null;
            setSpeaking(false);
          }
          onFinish?.();
        },
      });
      streamerRef.current = s;
      s.push(text);
      s.finish();
    },
    [bus, cancelSpeech, setSpeaking]
  );

  const requestConfirmation = useCallback((name, args) => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setPendingConfirm({ name, args, prompt: describeConfirmation(name, args) });
    });
  }, []);

  const resolveConfirmation = useCallback((approved) => {
    const fn = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setPendingConfirm(null);
    fn?.(approved);
  }, []);

  // Zero-key local desk briefing so the voice & telemetry can be used immediately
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
      (bestSym ? `- Top instrument: **${bestSym.key}** (${formatMetricMoney(bestSym.total, perf.metricUnit)} across ${bestSym.n} trades).\n` : '') +
      (bestSess ? `- Strongest session: **${bestSess.key}** (${formatMetricMoney(bestSess.total, perf.metricUnit)}).\n` : '') +
      `- ${planText}\n\n` +
      `Connect an OpenRouter, NVIDIA NIM, or Google AI key in **Setup** for conversational AI reasoning.`;

    const now = Date.now();
    const replyId = `a_brief_${now}`;
    const next = [
      ...messagesRef.current,
      { id: `u_${now}`, role: 'user', content: 'Run local desk briefing', ts: now },
      { id: replyId, role: 'assistant', content: reply, ts: now + 1 },
    ];
    messagesRef.current = next;
    setMessages(next);
    setActiveTurn({
      requestId: requestIdRef.current,
      replyId,
      userText: 'Run local desk briefing',
      replyText: reply,
      isStreaming: false,
    });
    speakResponse(reply);
  }, [snapshot, speakResponse]);

  const sendMessage = useCallback(
    async (rawText, { viaVoice = false } = {}) => {
      const text = String(rawText || '').trim();
      if (!text) return;

      // Interrupt whatever is happening: a new message always wins.
      abortRequest();
      cancelSpeech();
      stopListeningInternal();
      setPaletteOpen(false);
      setErrorBanner('');
      setLastPrompt(text);

      const cfg = configRef.current;
      const voiceCfg = cfg.voice || {};
      const myId = requestIdRef.current; // abortRequest() just bumped it
      const alive = () => requestIdRef.current === myId;
      const wantSpeech =
        isSpeechSynthesisSupported() &&
        (Boolean(voiceCfg.autoSpeak) || viaVoice || liveModeRef.current);

      const toolCtx = {
        navigate,
        dispatch,
        queryClient,
        accounts,
        activeAccountId: accountId,
        setActiveAccountId: setAccountId,
        trades,
        strategies,
        tags,
        backtestSessions,
        appState,
        updateSettings,
        resetSettings,
        getPageAccess,
        openModal: onOpenModal,
      };

      const commitInstantTurn = (replyText, { actions = [], speak = wantSpeech } = {}) => {
        if (!alive()) return;
        const now = Date.now();
        const replyId = `a_${now}`;
        const userMsg = { id: `u_${now}`, role: 'user', content: text, ts: now };
        const assistantMsg = {
          id: replyId,
          role: 'assistant',
          content: replyText,
          ...(actions.length ? { actions } : {}),
          ts: now + 1,
        };
        const withReply = [...messagesRef.current, userMsg, assistantMsg];
        messagesRef.current = withReply;
        setMessages(withReply);
        setInput('');
        setStreamingText('');
        setActiveTurn({
          requestId: myId,
          replyId,
          userText: text,
          replyText,
          isStreaming: false,
        });
        setPhase('idle');

        const rearmLive = () => {
          if (requestIdRef.current === myId && liveModeRef.current && phaseRef.current === 'idle') {
            setTimeout(() => {
              if (requestIdRef.current === myId && liveModeRef.current && phaseRef.current === 'idle') {
                startListeningRef.current?.();
              }
            }, 420);
          }
        };

        if (speak) {
          speakResponse(replyText, true, { onFinish: rearmLive });
        } else {
          rearmLive();
        }
      };

      // 1. Instant local deterministic command router (works with OR without AI key)
      const intent = matchLocalMaveIntent(text, {
        accounts,
        backtestSessions,
        getPageAccess,
      });

      if (intent && intent.kind !== 'workflow') {
        if (intent.kind === 'voice_control') {
          if (intent.operation === 'set_auto_speak') {
            updateConfig({ voice: { ...voiceCfg, autoSpeak: Boolean(intent.value) } });
            commitInstantTurn(intent.reply, { speak: Boolean(intent.value) });
            return;
          }
        }

        if (intent.kind === 'hud_control') {
          if (intent.operation === 'clear_history') {
            clearMaveHistory();
            messagesRef.current = [];
            setMessages([]);
            setInput('');
            setActiveTurn({
              requestId: myId,
              replyId: `a_clear_${Date.now()}`,
              userText: text,
              replyText: intent.reply,
              isStreaming: false,
            });
            if (wantSpeech) speakResponse(intent.reply, true);
            return;
          }
          if (intent.operation === 'set_hud_mode') {
            if (/jarvis|full\s*screen|fullscreen/i.test(text)) {
              setImmersive(true);
              setJarvisCompact(false);
            } else if (/compact/i.test(text) && immersiveRef.current) {
              setJarvisCompact(true);
            } else {
              updateConfig({ hudMode: intent.value });
              setImmersive(false);
              setIsOpen(true);
            }
            commitInstantTurn(intent.reply);
            return;
          }
          if (intent.operation === 'open_setup') {
            setSetupFocusSection(intent.tab || 'providers');
            setImmersive(false);
            setJarvisCompact(false);
            setLive(false);
            setIsOpen(true);
            setActiveTab('setup');
            commitInstantTurn(intent.reply);
            return;
          }
          if (intent.operation === 'set_persona') {
            updateConfig({ persona: intent.value });
            commitInstantTurn(intent.reply);
            return;
          }
        }

        if (intent.kind === 'blocked') {
          commitInstantTurn(intent.reply, { actions: [{ ok: false, label: intent.reply }] });
          return;
        }

        if (intent.kind === 'navigate') {
          const { dest } = intent;
          setPhase('acting');
          markMaveNavigation();
          if (immersiveRef.current && voiceCfg.jarvisCompactOnAction !== false) {
            setJarvisCompact(true);
          }
          navigate(dest.fullPath);
          const actions = [{ ok: true, label: `Navigated to ${dest.fullPath}` }];
          let reply = intent.reply;
          if (dest.pageAction) {
            const paRes = await executePageAction(
              dest.pageAction.action,
              dest.pageAction.params,
              null,
              { waitMs: 1800 }
            );
            if (!alive()) return;
            if (paRes.ok) {
              actions.push({ ok: true, label: paRes.summary || dest.pageAction.action });
              if (paRes.summary) reply = `${intent.reply} ${paRes.summary}.`;
            }
          }
          commitInstantTurn(reply, { actions });
          return;
        }

        if (intent.kind === 'tool') {
          setPhase('acting');
          if (VISUAL_PAGE_TOOLS.has(intent.toolName) && immersiveRef.current && voiceCfg.jarvisCompactOnAction !== false) {
            setJarvisCompact(true);
          }
          const out = await executeMaveTool(intent.toolName, intent.args, toolCtx);
          if (!alive()) return;
          const ok = out?.ok !== false;
          const label = out?.summary || out?.error || intent.reply;
          commitInstantTurn(ok ? intent.reply : (out?.error || intent.reply), {
            actions: [{ ok, label }],
          });
          return;
        }

        if (intent.kind === 'page_action') {
          setPhase('acting');
          const out = await executePageAction(intent.action, intent.params, null, { waitMs: 1200 });
          if (!alive()) return;
          const ok = out?.ok !== false;
          commitInstantTurn(ok ? (out?.summary || intent.reply) : (out?.error || intent.reply), {
            actions: [{ ok, label: out?.summary || out?.error || intent.reply }],
          });
          return;
        }
      }

      // 2. Zero-key local workflow execution for Pre-Market Briefing & Post-Trade Review
      if (intent?.kind === 'workflow' && !activeApiKey) {
        setPhase('acting');
        setInput('');
        if (intent.workflowId === 'pre_market_briefing') {
          const [intel, gex] = await Promise.all([
            executeMaveTool('fetch_market_intelligence', { focus: 'both' }, toolCtx).catch(() => null),
            executeMaveTool('get_gex_overview', {}, toolCtx).catch(() => null),
          ]);
          if (!alive()) return;
          const events = intel?.calendarEvents || [];
          const headlines = intel?.newsHeadlines || [];
          const perf = snapshot.performanceSummary;
          const parts = [
            `**Pre-Market Briefing — ${snapshot.activeAccount?.name || 'Active Account'}**`,
            `- Performance baseline: **${perf.tradeCount}** trades · **${perf.winRatePct}%** win rate · Net **${formatMetricMoney(perf.netPerformance, perf.metricUnit)}** · Expectancy **${perf.expectancy}${perf.metricUnit === 'R' ? 'R' : ''}**.`,
            events.length
              ? `- High/Medium events: ${events.slice(0, 4).map((e) => `${e.currency} ${e.title} (${e.impact})`).join('; ')}.`
              : '- No major upcoming calendar catalysts returned in window.',
            headlines.length
              ? `- Top headlines: ${headlines.slice(0, 3).map((h) => h.title).join(' | ')}.`
              : '',
            gex?.ok && gex.summary ? `- GEX snapshot: ${gex.summary}.` : '',
            snapshot.todayNotebook?.morningPlan
              ? `- Today's morning plan: ${snapshot.todayNotebook.morningPlan}`
              : '- Today’s notebook morning plan is empty.',
          ].filter(Boolean);
          commitInstantTurn(parts.join('\n'), {
            actions: [{ ok: true, label: 'Loaded live calendar, news & desk telemetry' }],
          });
          return;
        }

        const latest = snapshot.recentTrades?.[0];
        if (!latest) {
          commitInstantTurn('No recent closed trades found on the active account yet.');
          return;
        }
        const reviewText =
          `**Post-Trade Review — ${latest.symbol} ${latest.direction}**\n` +
          `- Result: **${latest.pnl >= 0 ? '+' : '-'}$${Math.abs(latest.pnl).toFixed(2)}**${latest.rMultiple != null ? ` (**${latest.rMultiple}R**)` : ''} · Session **${latest.session || 'N/A'}** · Strategy **${latest.strategy || 'Untagged'}**.\n` +
          `- Account baseline: Win rate **${snapshot.performanceSummary.winRatePct}%** · Profit factor **${snapshot.performanceSummary.profitFactor}**.\n` +
          (latest.behaviorTags?.length ? `- Behavior tags: ${latest.behaviorTags.join(', ')}.\n` : '') +
          (latest.notes ? `- Trade note: ${latest.notes}` : '- No journal note recorded on this trade yet.');
        commitInstantTurn(reviewText, {
          actions: [{ ok: true, label: `Reviewed ${latest.symbol} ${latest.direction}` }],
        });
        return;
      }

      // 3. Require AI API key for open-ended reasoning & complex multi-tool requests
      if (!activeApiKey) {
        setIsOpen(true);
        setActiveTab('setup');
        setImmersive(false);
        setPhase('idle');
        setErrorBanner(
          `Add your ${providerMeta.name} API key below (or switch providers) to enable live AI reasoning and tool actions. Direct navigation commands like "Open Economic Calendar" work without a key.`
        );
        return;
      }

      const effectivePrompt = intent?.kind === 'workflow' ? intent.prompt : text;
      const userMsg = { id: `u_${Date.now()}`, role: 'user', content: text, ts: Date.now() };
      const history = [...messagesRef.current, userMsg];
      messagesRef.current = history;
      setMessages(history);
      setInput('');
      setStreamingText('');
      setActiveTurn({
        requestId: myId,
        replyId: '',
        userText: text,
        replyText: '',
        isStreaming: false,
      });
      setPhase('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      // ---- speech (streams sentence-by-sentence while the model is still writing) ----
      let streamer = null;
      let reqDone = false;
      let speechDone = true;
      let failed = false;

      const maybeFinalize = () => {
        if (!alive() || !reqDone || !speechDone) return;
        setSpeaking(false);
        streamerRef.current = null;
        if (phaseRef.current !== 'error') setPhase('idle');
        if (liveModeRef.current && !failed) {
          setTimeout(() => {
            if (
              requestIdRef.current === myId &&
              liveModeRef.current &&
              phaseRef.current === 'idle'
            ) {
              startListeningRef.current?.();
            }
          }, 450);
        }
      };

      const ensureStreamer = () => {
        if (streamer || !wantSpeech) return streamer;
        speechDone = false;
        streamer = createSpeechStreamer({
          rate: voiceCfg.rate ?? 1.06,
          pitch: voiceCfg.pitch ?? 0.98,
          voiceURI: voiceCfg.voiceURI || '',
          bus,
          onStart: () => alive() && setSpeaking(true),
          onEnd: () => {
            speechDone = true;
            maybeFinalize();
          },
        });
        streamerRef.current = streamer;
        return streamer;
      };

      const systemPrompt = buildMaveSystemPrompt({
        snapshot,
        persona: cfg.persona,
        voiceMode: viaVoice || liveModeRef.current,
      });

      // Provider-safe history: must start with a user turn; remember tool actions
      let recent = history.slice(-16);
      while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
      const apiMessages = [
        { role: 'system', content: systemPrompt },
        ...recent.map((m, idx) => {
          let content = idx === recent.length - 1 ? effectivePrompt : m.content;
          if (m.role === 'assistant' && Array.isArray(m.actions) && m.actions.length) {
            content += `\n[Actions taken: ${m.actions.map((a) => a.label).join('; ')}]`;
          }
          return { role: m.role, content };
        }),
      ];

      const MAX_ROUNDS = 6;
      let spokenLen = 0;
      let usedModel = '';
      const executedActions = [];
      let finalContent = '';

      try {
        for (let round = 0; round < MAX_ROUNDS; round += 1) {
          if (!alive()) return;
          setPhase('thinking');
          setStreamingText('');
          if (round > 0) streamer?.push('\n');

          spokenLen = 0;
          const streamRoundKey = `stream_${myId}_r${round}`;
          const result = await streamProviderChat({
            provider: activeProvider,
            apiKey: activeApiKey,
            messages: apiMessages,
            tools: MAVE_TOOLS,
            temperature: cfg.temperature ?? 0.35,
            maxTokens: cfg.maxTokens ?? 1600,
            signal: controller.signal,
            onReset: () => {
              if (!alive()) return;
              setStreamingText('');
              spokenLen = 0;
              streamer?.reset?.();
              setActiveTurn((prev) =>
                prev.requestId === myId
                  ? { ...prev, replyId: `${streamRoundKey}_retry_${Date.now()}`, replyText: '', isStreaming: false }
                  : prev
              );
            },
            onDelta: (_delta, full) => {
              if (!alive()) return;
              setStreamingText(full);
              setActiveTurn((prev) =>
                prev.requestId === myId
                  ? { ...prev, replyId: streamRoundKey, replyText: full, isStreaming: true }
                  : prev
              );
              // Speak from the cleaned cumulative text (reasoning blocks already stripped)
              if (full.length < spokenLen) {
                spokenLen = full.length; // provider failed over to another model mid-stream
                return;
              }
              const fresh = full.slice(spokenLen);
              spokenLen = full.length;
              if (fresh) ensureStreamer()?.push(fresh);
            },
          });
          if (!alive()) return;

          if (result?.model) {
            usedModel = result.model;
            setActiveRouteModel(result.model);
          }

          if (!result.toolCalls || result.toolCalls.length === 0) {
            finalContent = result.content || (executedActions.length ? '' : 'Done.');
            break;
          }

          apiMessages.push({
            role: 'assistant',
            content: result.content || null,
            tool_calls: result.toolCalls,
          });

          setPhase('acting');

          for (const tc of result.toolCalls) {
            if (!alive()) return;
            const fnName = tc.function?.name;
            let parsedArgs = {};
            let argError = null;
            try {
              parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
            } catch {
              argError = 'Tool arguments were not valid JSON. Retry with valid arguments.';
            }

            let toolOutput;
            if (argError) {
              toolOutput = { ok: false, error: argError };
              executedActions.push({ ok: false, label: `${String(fnName).replace(/_/g, ' ')} (bad arguments)` });
            } else if (requiresConfirmation(fnName, parsedArgs)) {
              const ok = await requestConfirmation(fnName, parsedArgs);
              if (!alive()) return;
              if (!ok) {
                toolOutput = { ok: false, cancelledByUser: true, error: 'Cancelled by trader.' };
                executedActions.push({ ok: false, label: `Cancelled ${fnName.replace(/_/g, ' ')}` });
              }
            }

            if (!toolOutput) {
              if (
                VISUAL_PAGE_TOOLS.has(fnName) &&
                immersiveRef.current &&
                configRef.current.voice?.jarvisCompactOnAction !== false
              ) {
                setJarvisCompact(true);
              }
              try {
                toolOutput = await executeMaveTool(fnName, parsedArgs, toolCtx);
                executedActions.push({
                  ok: toolOutput.ok !== false,
                  label: toolOutput.summary || toolOutput.error || fnName.replace(/_/g, ' '),
                });
              } catch (err) {
                toolOutput = { ok: false, error: err?.message || 'Action failed.' };
                executedActions.push({ ok: false, label: err?.message || `${fnName} failed` });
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

        if (!alive()) return;

        // Model said nothing after tools: summarise what happened (and speak it)
        if (!finalContent && executedActions.length > 0) {
          finalContent = executedActions.map((a) => a.label).join('. ');
          ensureStreamer()?.push(finalContent);
        }

        const replyId = `a_${Date.now()}`;
        const assistantMsg = {
          id: replyId,
          role: 'assistant',
          content: finalContent || 'Completed.',
          actions: executedActions,
          provider: providerMeta.name,
          model: usedModel || undefined,
          ts: Date.now(),
        };
        const withReply = [...messagesRef.current, assistantMsg];
        messagesRef.current = withReply;
        setMessages(withReply);
        setStreamingText('');
        setActiveTurn({
          requestId: myId,
          replyId,
          userText: text,
          replyText: assistantMsg.content,
          isStreaming: false,
        });
        abortRef.current = null;

        reqDone = true;
        streamer?.finish();
        maybeFinalize();
      } catch (err) {
        if (err?.name === 'AbortError' || !alive()) return;
        failed = true;
        streamer?.cancel();
        streamerRef.current = null;
        setSpeaking(false);
        setStreamingText('');
        setActiveTurn({
          requestId: myId,
          replyId: '',
          userText: text,
          replyText: '',
          isStreaming: false,
        });
        abortRef.current = null;
        setPhase('error');
        setErrorBanner(err?.message || `${providerMeta.name} request failed.`);
        if (liveModeRef.current) setLive(false);
      }
    },
    [
      abortRequest,
      cancelSpeech,
      stopListeningInternal,
      setPhase,
      setSpeaking,
      setLive,
      updateConfig,
      bus,
      activeApiKey,
      activeProvider,
      providerMeta.name,
      snapshot,
      navigate,
      dispatch,
      queryClient,
      accounts,
      accountId,
      setAccountId,
      trades,
      strategies,
      tags,
      backtestSessions,
      appState,
      updateSettings,
      resetSettings,
      getPageAccess,
      onOpenModal,
      requestConfirmation,
      speakResponse,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  /** Handle a finished voice utterance. */
  const handleVoiceCommand = useCallback(
    (text) => {
      if (confirmResolverRef.current) {
        const decision = parseVoiceConfirmation(text);
        if (decision !== null) {
          resolveConfirmation(decision);
          const ack = decision ? 'Confirmed.' : 'Cancelled.';
          setActiveTurn({
            requestId: requestIdRef.current,
            replyId: `confirm_${Date.now()}`,
            userText: text,
            replyText: ack,
            isStreaming: false,
          });
          speakResponse(ack, true);
          return;
        }
        if (isDismissPhrase(text)) {
          resolveConfirmation(false);
          setActiveTurn({
            requestId: requestIdRef.current,
            replyId: `confirm_cancel_${Date.now()}`,
            userText: text,
            replyText: 'Cancelled.',
            isStreaming: false,
          });
          speakResponse('Cancelled.', true);
          return;
        }
      }
      if ((liveModeRef.current || immersiveRef.current) && isDismissPhrase(text)) {
        setLive(false);
        setPhase('idle');
        setLiveTranscript('');
        setActiveTurn({
          requestId: requestIdRef.current,
          replyId: `dismiss_${Date.now()}`,
          userText: text,
          replyText: 'Standing by.',
          isStreaming: false,
        });
        speakResponse('Standing by.', true);
        return;
      }
      sendMessageRef.current?.(text, { viaVoice: true });
    },
    [resolveConfirmation, setLive, setPhase, speakResponse]
  );

  const startListening = useCallback(async () => {
    if (phaseRef.current === 'listening') return;

    if (!isSpeechRecognitionSupported()) {
      setErrorBanner('Speech recognition requires a Chromium-based browser (Chrome, Edge, Brave).');
      setPhase('error');
      return;
    }

    if (!confirmResolverRef.current) {
      abortRequest();
    }
    cancelSpeech();
    setErrorBanner('');
    setLiveTranscript('');
    setPhase('listening');
    if (configRef.current.voice?.autoImmersive !== false) setImmersive(true);

    const token = (listenTokenRef.current += 1);
    const stopMonitor = await createMicLevelMonitor(bus);
    if (token !== listenTokenRef.current) {
      stopMonitor();
      return;
    }
    stopMicMonitorRef.current = stopMonitor;

    let submitted = false;
    const submit = (text) => {
      const clean = String(text || '').trim();
      if (submitted || !clean) return false;
      submitted = true;
      stopListeningInternal();
      setPhase('idle');
      handleVoiceCommand(clean);
      return true;
    };

    const stopRec = startSpeechSession({
      continuous: false,
      pauseGraceMs: confirmResolverRef.current ? 0 : 750,
      onInterim: (t) => token === listenTokenRef.current && setLiveTranscript(t),
      onFinal: (t) => {
        if (token === listenTokenRef.current) submit(t);
      },
      onError: (readable, code) => {
        if (token !== listenTokenRef.current) return;
        stopListeningInternal();
        if (code === 'no-speech') {
          setLive(false);
          setPhase('idle');
          return;
        }
        setErrorBanner(readable);
        setLive(false);
        setPhase('error');
      },
      onEnd: ({ lastInterim } = {}) => {
        if (submitted || token !== listenTokenRef.current) return;
        // Recognizer ended without a final result: use what we heard, else stand down
        if (lastInterim && submit(lastInterim)) return;
        stopListeningInternal();
        if (phaseRef.current === 'listening') setPhase('idle');
        if (liveModeRef.current) setLive(false);
      },
    });
    stopSpeechRef.current = stopRec;
  }, [abortRequest, cancelSpeech, bus, handleVoiceCommand, setLive, setPhase, stopListeningInternal]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const toggleListening = useCallback(() => {
    if (phaseRef.current === 'listening') {
      stopListeningInternal();
      setLive(false);
      setPhase('idle');
      return;
    }
    startListening();
  }, [startListening, stopListeningInternal, setLive, setPhase]);

  useHotkey('alt+v', () => toggleListening());

  const holdToTalkStart = useCallback(() => {
    if (phaseRef.current === 'listening') return;
    pttHeldRef.current = true;
    startListening();
  }, [startListening]);

  const holdToTalkEnd = useCallback(() => {
    if (!pttHeldRef.current) return;
    pttHeldRef.current = false;
    if (phaseRef.current === 'listening') {
      stopSpeechRef.current?.finish?.();
    }
  }, []);

  /** Tapping the reactor: listen, or barge-in on Mave mid-sentence. */
  const handleCoreTap = useCallback(() => {
    toggleListening();
  }, [toggleListening]);

  const toggleLive = useCallback(() => {
    if (liveModeRef.current) {
      setLive(false);
      if (phaseRef.current === 'listening') {
        stopListeningInternal();
        setPhase('idle');
      }
      return;
    }
    setLive(true);
    if (phaseRef.current === 'idle' || phaseRef.current === 'error') startListening();
  }, [setLive, setPhase, startListening, stopListeningInternal]);

  const closeImmersive = useCallback(() => {
    setImmersive(false);
    setJarvisCompact(false);
    setLive(false);
    if (phaseRef.current === 'listening') {
      stopListeningInternal();
      setPhase('idle');
    }
  }, [setLive, setPhase, stopListeningInternal]);

  // Continuous "Hey Mave" wake-word listener (only when fully quiet and outside TTS echo)
  useEffect(() => {
    const wakeOn = Boolean(config.voice?.wakeWordEnabled) && isSpeechRecognitionSupported();
    const quiet = phase === 'idle' && !isSpeaking && !liveMode;
    if (!wakeOn || !quiet) return undefined;

    let cancelled = false;
    let stopRec = null;
    const sinceTts = Date.now() - (bus.lastSpeechEndedAt || 0);
    const delayMs = Math.max(0, 480 - sinceTts);

    const timerId = setTimeout(() => {
      if (cancelled) return;
      stopRec = startSpeechSession({
        continuous: true,
        onFinal: (transcript) => {
          const { matched, command } = extractWakeCommand(
            transcript,
            configRef.current.voice?.customWakePhrase
          );
          if (!matched) return;
          if (configRef.current.voice?.autoImmersive !== false) setImmersive(true);
          if (command) sendMessageRef.current?.(command, { viaVoice: true });
          else startListeningRef.current?.();
        },
        onError: (msg, code) => {
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'restart-loop') {
            setErrorBanner(msg);
          }
        },
      });
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timerId);
      stopRec?.();
    };
  }, [config.voice?.wakeWordEnabled, config.voice?.customWakePhrase, phase, isSpeaking, liveMode, bus]);

  // Error state is transient: return to standby so wake word / mic work again
  useEffect(() => {
    if (phase !== 'error') return undefined;
    const id = setTimeout(() => {
      if (phaseRef.current === 'error') setPhase('idle');
    }, 6000);
    return () => clearTimeout(id);
  }, [phase, setPhase]);

  // Cleanup on unmount
  useEffect(
    () => () => {
      requestIdRef.current += 1;
      try {
        abortRef.current?.abort();
      } catch {
        // ignore
      }
      stopSpeaking();
      listenTokenRef.current += 1;
      stopSpeechRef.current?.();
      stopMicMonitorRef.current?.();
    },
    []
  );

  const status = isSpeaking && phase !== 'acting' ? 'speaking' : phase;

  const recentTurns = useMemo(() => messages.slice(-8), [messages]);
  const showPalette = paletteOpen || input.startsWith('/');
  const filteredCommands = useMemo(() => {
    if (!showPalette) return [];
    const q = (input.startsWith('/') ? input.slice(1) : input).trim().toLowerCase();
    return MAVE_COMMAND_CATALOG.filter((item) => {
      if (item.pageKey && typeof getPageAccess === 'function') {
        const acc = getPageAccess(item.pageKey);
        if (acc && acc.canVisit === false) return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.command.toLowerCase().includes(q)
      );
    }).slice(0, 8);
  }, [showPalette, input, getPageAccess]);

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


  const hud = immersive ? (
    <MaveJarvisHUD
      compact={jarvisCompact}
      topOffset={dockTop}
      onToggleCompact={() => setJarvisCompact((v) => !v)}
      status={status}
      bus={bus}
      reducedMotion={isReducedMotion}
      replyId={activeTurn.replyId}
      userText={liveTranscript || activeTurn.userText}
      assistantText={activeTurn.replyText}
      isStreaming={activeTurn.isStreaming}
      recentTurns={recentTurns}
      errorText={status === 'error' ? errorBanner : ''}
      perf={snapshot.performanceSummary}
      accountName={snapshot.activeAccount?.name || ''}
      pageLabel={snapshot.currentPage?.label || ''}
      providerLabel={activeRouteModel ? `${providerMeta.shortName} · ${activeRouteModel}` : providerMeta.shortName}
      liveMode={liveMode}
      wakeEnabled={Boolean(config.voice?.wakeWordEnabled)}
      customWakePhrase={config.voice?.customWakePhrase || ''}
      hasKey={Boolean(activeApiKey)}
      pendingConfirm={pendingConfirm}
      onConfirmDecision={resolveConfirmation}
      onOpenSetup={() => {
        setImmersive(false);
        setJarvisCompact(false);
        setLive(false);
        setIsOpen(true);
        setActiveTab('setup');
      }}
      onToggleLive={toggleLive}
      onCoreTap={handleCoreTap}
      onHoldStart={holdToTalkStart}
      onHoldEnd={holdToTalkEnd}
      onStop={stopAllAudioAndRequests}
      onClose={closeImmersive}
    />
  ) : null;

  const perf = snapshot.performanceSummary;
  const activeAcc = snapshot.activeAccount;

  const topStyle = { '--mave-top-offset': `${dockTop}px` };

  if (!isOpen) {
    return hud;
  }

  const isTheater = config.hudMode === 'theater';

  return (
    <>
      {hud}
      {isTheater && (
        <div
          className="mave-theater-backdrop"
          data-mave-ui="true"
          onClick={() => updateConfig({ hudMode: 'drawer' })}
          aria-hidden="true"
        />
      )}

      <aside
        className={`mave-panel ${isTheater ? 'is-theater' : 'is-drawer'}`}
        style={!isTheater ? topStyle : undefined}
        data-mave-ui="true"
        role="dialog"
        aria-label="Mave AI Trading Copilot"
      >
        <header className="mave-hud-header">
          <div className="mave-hud-brand">
            <MaveCoreVisualizer
              status={status}
              bus={bus}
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
              onClick={() => setImmersive(true)}
              className="mave-icon-btn"
              title="Jarvis voice view (Alt+J)"
              aria-label="Open Jarvis voice view"
            >
              <Activity size={15} />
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
              bus={bus}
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
              focusSection={setupFocusSection}
              onFocusSectionConsumed={() => setSetupFocusSection('')}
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
                          setPhase('idle');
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
                        onClick={() => speakResponse(m.content, true)}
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
            {showPalette && filteredCommands.length > 0 && (
              <div className="mave-cmd-palette" role="listbox" aria-label="Mave commands">
                <div className="mave-cmd-palette-head">
                  <span>Quick Commands</span>
                  <span>↑↓ Navigate · Enter Run · Esc Close</span>
                </div>
                {filteredCommands.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === paletteIdx}
                    className={`mave-cmd-item${idx === paletteIdx ? ' is-selected' : ''}`}
                    onMouseEnter={() => setPaletteIdx(idx)}
                    onClick={() => {
                      setPaletteOpen(false);
                      setInput('');
                      sendMessage(item.command);
                    }}
                  >
                    <span className="mave-cmd-label">{item.label}</span>
                    <span className="mave-cmd-meta">
                      {item.group} · {item.hint}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="mave-composer-box">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setPaletteIdx(0);
                }}
                onKeyDown={(e) => {
                  if (showPalette && filteredCommands.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setPaletteIdx((i) => (i + 1) % filteredCommands.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setPaletteIdx((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setPaletteOpen(false);
                      if (input.startsWith('/')) setInput('');
                      return;
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      const chosen = filteredCommands[paletteIdx] || filteredCommands[0];
                      if (chosen) {
                        setPaletteOpen(false);
                        setInput('');
                        sendMessage(chosen.command);
                      }
                      return;
                    }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder={
                  activeApiKey
                    ? 'Ask Mave or type / for quick commands...'
                    : 'Type / or "Open Economic Calendar", or add AI key in Setup...'
                }
                className="mave-textarea"
                aria-label="Message Mave AI"
              />

              <button
                type="button"
                onClick={() => {
                  setPaletteIdx(0);
                  setPaletteOpen((v) => !v);
                }}
                className={`mave-mic-btn${showPalette ? ' is-active' : ''}`}
                aria-label="Toggle quick commands"
                title="Quick commands (/)"
              >
                <Command size={14} />
              </button>

              <button
                type="button"
                onClick={toggleListening}
                className={`mave-mic-btn${status === 'listening' ? ' is-listening' : ''}`}
                aria-label={status === 'listening' ? 'Stop listening' : 'Listen'}
                title={status === 'listening' ? 'Stop listening (Alt+V)' : 'Speak command (Alt+V)'}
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
                    setPhase('idle');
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
                  Alt+M · Alt+V Mic
                  {config.voice?.wakeWordEnabled
                    ? ` · ${parseCustomWakePhrases(config.voice?.customWakePhrase)[0] || 'Hey Mave'}`
                    : ''}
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
