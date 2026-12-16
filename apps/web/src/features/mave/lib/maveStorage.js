const CONFIG_KEY = 'mavrix:mave:config:v1';
const HISTORY_KEY = 'mavrix:mave:history:v1';

export const DEFAULT_MAVE_CONFIG = {
  activeProvider: 'openrouter', // 'openrouter' | 'nvidia' | 'google'
  openRouterApiKey: '',
  nvidiaApiKey: '',
  googleApiKey: '',
  persona: 'copilot', // 'copilot' | 'risk_officer' | 'quant'
  hudMode: 'drawer', // 'drawer' | 'theater'
  voice: {
    autoSpeak: true,
    rate: 1.06,
    pitch: 0.98,
    voiceURI: '',
    wakeWordEnabled: false,
    customWakePhrase: '',
    continuousListen: false,
    autoImmersive: true,
    jarvisCompactOnAction: true,
  },
  maxTokens: 1600,
  temperature: 0.35,
};

export function loadMaveConfig() {
  if (typeof window === 'undefined') return DEFAULT_MAVE_CONFIG;
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_MAVE_CONFIG;
    const parsed = JSON.parse(raw);
    const activeProvider =
      parsed?.activeProvider === 'nvidia' || parsed?.activeProvider === 'google'
        ? parsed.activeProvider
        : 'openrouter';
    return {
      ...DEFAULT_MAVE_CONFIG,
      activeProvider,
      openRouterApiKey: String(parsed?.openRouterApiKey || ''),
      nvidiaApiKey: String(parsed?.nvidiaApiKey || ''),
      googleApiKey: String(parsed?.googleApiKey || ''),
      persona: parsed?.persona || DEFAULT_MAVE_CONFIG.persona,
      hudMode: parsed?.hudMode === 'theater' ? 'theater' : 'drawer',
      maxTokens: Number(parsed?.maxTokens) || DEFAULT_MAVE_CONFIG.maxTokens,
      temperature:
        typeof parsed?.temperature === 'number'
          ? parsed.temperature
          : DEFAULT_MAVE_CONFIG.temperature,
      voice: {
        ...DEFAULT_MAVE_CONFIG.voice,
        ...(parsed?.voice || {}),
        customWakePhrase: String(parsed?.voice?.customWakePhrase || ''),
      },
    };
  } catch {
    return DEFAULT_MAVE_CONFIG;
  }
}

export function saveMaveConfig(config) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadMaveHistory() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch {
    return [];
  }
}

export function saveMaveHistory(messages) {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = Array.isArray(messages) ? messages.slice(-40) : [];
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function clearMaveHistory() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}
