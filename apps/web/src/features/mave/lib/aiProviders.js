import { API_BASE_URL } from '@/shared/api/client';

export const AI_PROVIDERS = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    keyField: 'openRouterApiKey',
    keyPlaceholder: 'sk-or-v1-...',
    keyUrl: 'https://openrouter.ai/keys',
    portalUrl: 'https://openrouter.ai',
    portalLabel: 'openrouter.ai',
    autoNote:
      'Automatic model routing via OpenRouter with live fallback across active tool-capable models.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    shortName: 'NVIDIA NIM',
    keyField: 'nvidiaApiKey',
    keyPlaceholder: 'nvapi-...',
    keyUrl: 'https://build.nvidia.com/explore/discover',
    portalUrl: 'https://build.nvidia.com',
    portalLabel: 'build.nvidia.com',
    autoNote:
      'Discovers live active models from NVIDIA NIM and automatically routes around deprecated or unavailable endpoints.',
  },
  {
    id: 'google',
    name: 'Google AI',
    shortName: 'Google AI',
    keyField: 'googleApiKey',
    keyPlaceholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/apikey',
    portalUrl: 'https://aistudio.google.com',
    portalLabel: 'aistudio.google.com',
    autoNote:
      'Discovers live Gemini models enabled on your Google AI key and streams natively with full tool calling.',
  },
];

// Session cache for live-discovered working models (never persisted as hard assumptions)
const workingModelCache = new Map();
const catalogCache = new Map();
let openRouterPreferFree = false;
const CATALOG_TTL_MS = 5 * 60 * 1000;

export function getProviderMeta(providerId) {
  return AI_PROVIDERS.find((p) => p.id === providerId) || AI_PROVIDERS[0];
}

export function getActiveProviderKey(config) {
  const provider = config?.activeProvider || 'openrouter';
  if (provider === 'nvidia') return String(config?.nvidiaApiKey || '').trim();
  if (provider === 'google') return String(config?.googleApiKey || '').trim();
  return String(config?.openRouterApiKey || '').trim();
}

export function getCachedWorkingModel(providerId) {
  return workingModelCache.get(providerId) || '';
}

function sanitizeHeaderValue(value) {
  return String(value || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function normalizeApiKey(apiKey, providerName = 'AI provider') {
  const cleaned = sanitizeHeaderValue(apiKey);
  if (!cleaned) {
    throw new Error(`${providerName} API key is missing or contains invalid characters.`);
  }
  return cleaned;
}

function stripThinkBlocks(text, isStreaming = false) {
  let cleaned = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (isStreaming) {
    const openIdx = cleaned.toLowerCase().indexOf('<think>');
    if (openIdx !== -1) {
      cleaned = cleaned.slice(0, openIdx);
    }
  }
  return cleaned.trimStart();
}

function buildOpenRouterHeaders(apiKey) {
  const rawOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://mavrix.trade';
  const referer = sanitizeHeaderValue(rawOrigin) || 'https://mavrix.trade';
  return {
    Authorization: `Bearer ${normalizeApiKey(apiKey, 'OpenRouter')}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': referer,
    'X-Title': 'MavRix Journal - Mave AI',
  };
}

function getNvidiaEndpointCandidates(subpath) {
  const list = [`/nvidia-nim${subpath}`];
  const base = String(API_BASE_URL || '').replace(/\/+$/, '');
  if (base) {
    list.push(`${base}/api/nvidia-nim${subpath}`);
  }
  return list;
}

async function fetchNvidiaWithFallback(subpath, init) {
  const urls = getNvidiaEndpointCandidates(subpath);
  let lastRes = null;
  let lastErr = null;

  for (const url of urls) {
    try {
      const res = await fetch(url, init);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.status === 404 || ct.includes('text/html')) {
        lastRes = res;
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
    }
  }

  if (lastRes) return lastRes;
  throw lastErr || new Error('Could not reach NVIDIA NIM proxy.');
}

async function parseErrorMessage(res, fallbackPrefix) {
  const errText = await res.text().catch(() => '');
  let parsed;
  try {
    parsed = errText ? JSON.parse(errText) : null;
  } catch {
    parsed = null;
  }
  const msg =
    parsed?.error?.message ||
    parsed?.detail ||
    parsed?.message ||
    (errText && errText.length < 240 ? errText.trim() : '');
  return msg || `${fallbackPrefix} (HTTP ${res.status})`;
}

function isAuthStatus(status, message = '') {
  if (status === 401 || status === 403) {
    if (/model|permission.*model|not enabled/i.test(message)) return false;
    return true;
  }
  return /invalid api key|unauthorized|authentication failed|incorrect api key|api key not valid/i.test(
    message
  );
}

/* ============================================================================
   Live Model Discovery (Never Hardcode or Assume Static Models)
   ============================================================================ */

async function discoverOpenRouterModels(apiKey, { preferFree = false } = {}) {
  const cacheKey = `openrouter:${preferFree ? 'free' : 'all'}`;
  const cached = catalogCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CATALOG_TTL_MS) {
    return cached.models;
  }

  const candidates = [];
  if (preferFree) {
    candidates.push('openrouter/free', 'openrouter/auto');
  } else {
    candidates.push('openrouter/auto', 'openrouter/free');
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      const list = Array.isArray(json?.data) ? json.data : [];
      const toolFree = list
        .filter((m) => {
          const id = String(m?.id || '');
          if (!id || id.startsWith('~') || id.includes(':batch')) return false;
          const isFree = id.endsWith(':free') || (Number(m?.pricing?.prompt) === 0 && Number(m?.pricing?.completion) === 0);
          const hasTools = Array.isArray(m?.supported_parameters) && m.supported_parameters.includes('tools');
          return isFree && hasTools;
        })
        .map((m) => m.id)
        .slice(0, 6);

      const generalFree = list
        .filter((m) => {
          const id = String(m?.id || '');
          if (!id || id.startsWith('~') || id.includes(':batch')) return false;
          return id.endsWith(':free');
        })
        .map((m) => m.id)
        .slice(0, 4);

      for (const id of [...toolFree, ...generalFree]) {
        if (!candidates.includes(id)) candidates.push(id);
      }
    }
  } catch {
    // keep router defaults if catalog request is momentarily unreachable
  }

  catalogCache.set(cacheKey, { ts: Date.now(), models: candidates });
  return candidates;
}

const NVIDIA_NON_CHAT_RE =
  /embed|retriever|rerank|guard|safety|content-safety|video-detector|nvclip|translate|decision|calibration|cosmos|pii|gliner|starcoder|ocr|whisper|asr|tts/i;

function scoreNvidiaModel(m) {
  const id = String(m?.id || '').toLowerCase();
  let score = 0;
  if (m?.supports_tools === true) score += 100;
  if (/qwen|kimi|nemotron-3\.5-lightning|nemotron-3-nano|glm|minimax|gemma|llama|deepseek|mistral/i.test(id)) {
    score += 30;
  }
  if (/flash|lightning|mini|small|35b|12b|8b|30b|70b/i.test(id)) score += 15;
  if (/550b|ultra|405b|preview/i.test(id)) score -= 12;
  if (/vlm|vision/i.test(String(m?.model_type || ''))) score += 0;
  return score;
}

async function discoverNvidiaModels(apiKey, signal) {
  const cached = catalogCache.get('nvidia');
  if (cached && Date.now() - cached.ts < CATALOG_TTL_MS) {
    return prioritizeCached('nvidia', cached.models);
  }

  const res = await fetchNvidiaWithFallback('/v1/models', {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not fetch live NVIDIA NIM models'));
  }

  const json = await res.json().catch(() => ({}));
  const raw = Array.isArray(json?.data) ? json.data : [];
  const filtered = raw
    .filter((m) => {
      const id = String(m?.id || '');
      if (!id || NVIDIA_NON_CHAT_RE.test(id)) return false;
      const mtype = String(m?.model_type || '').toLowerCase();
      if (mtype && /embed|rerank|safety|classifier/.test(mtype)) return false;
      return true;
    })
    .sort((a, b) => scoreNvidiaModel(b) - scoreNvidiaModel(a));

  const models = filtered.map((m) => ({
    id: m.id,
    supportsTools: m.supports_tools === true,
  }));

  if (models.length === 0) {
    throw new Error('No active chat models returned by NVIDIA NIM.');
  }

  catalogCache.set('nvidia', { ts: Date.now(), models });
  return prioritizeCached('nvidia', models);
}

const GOOGLE_NON_CHAT_RE =
  /embedding|imagen|veo|tts|aqa|robotics|computer-use|native-audio|live|bisect|banana|image/i;

function scoreGoogleModel(m) {
  const shortId = String(m?.name || '').replace(/^models\//, '').toLowerCase();
  let score = 0;
  if (shortId.includes('gemini')) score += 50;
  if (shortId.includes('flash') && !shortId.includes('lite')) score += 35;
  if (shortId.includes('flash-lite')) score += 20;
  if (shortId.includes('pro')) score += 18;
  if (shortId.includes('2.5')) score += 24;
  if (shortId.includes('3')) score += 26;
  if (shortId.includes('4')) score += 28;
  if (shortId.includes('2.0')) score += 12;
  if (shortId.includes('latest')) score += 10;
  if (shortId.includes('exp') || shortId.includes('preview')) score -= 6;
  if (shortId.startsWith('gemma')) score -= 25;
  return score;
}

async function discoverGoogleModels(apiKey, signal) {
  const cached = catalogCache.get(`google:${apiKey.slice(-6)}`);
  if (cached && Date.now() - cached.ts < CATALOG_TTL_MS) {
    return prioritizeCached('google', cached.models);
  }

  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    method: 'GET',
    headers: { 'x-goog-api-key': apiKey },
    signal,
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Google AI rejected this API key'));
  }

  const json = await res.json().catch(() => ({}));
  const raw = Array.isArray(json?.models) ? json.models : [];
  const filtered = raw
    .filter((m) => {
      const methods = Array.isArray(m?.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) return false;
      const shortId = String(m?.name || '').replace(/^models\//, '');
      if (!shortId || GOOGLE_NON_CHAT_RE.test(shortId)) return false;
      return shortId.startsWith('gemini') || shortId.startsWith('gemma');
    })
    .sort((a, b) => scoreGoogleModel(b) - scoreGoogleModel(a));

  const models = filtered.map((m) => ({
    id: String(m.name || '').replace(/^models\//, ''),
    supportsTools: String(m.name || '').toLowerCase().includes('gemini'),
  }));

  if (models.length === 0) {
    throw new Error('No Gemini chat models are enabled on this Google AI API key.');
  }

  catalogCache.set(`google:${apiKey.slice(-6)}`, { ts: Date.now(), models });
  return prioritizeCached('google', models);
}

function prioritizeCached(providerId, models) {
  const cachedId = workingModelCache.get(providerId);
  if (!cachedId) return models;
  const idx = models.findIndex((m) => m.id === cachedId);
  if (idx <= 0) return models;
  return [models[idx], ...models.slice(0, idx), ...models.slice(idx + 1)];
}

/* ============================================================================
   Key Verification + Live Model Probe
   ============================================================================ */

export async function verifyProviderKey(providerId, apiKey) {
  const meta = getProviderMeta(providerId);
  const key = normalizeApiKey(apiKey, meta.name);

  if (providerId === 'openrouter') {
    const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'OpenRouter rejected this key'));
    }
    const json = await res.json().catch(() => ({}));
    const data = json?.data || json || {};
    const preferFree =
      Boolean(data?.is_free_tier) &&
      (data?.limit_remaining === 0 || data?.limit_remaining == null);
    openRouterPreferFree = preferFree;
    await discoverOpenRouterModels(key, { preferFree });
    return {
      ...data,
      valid: true,
      routedModel: preferFree ? 'openrouter/free' : 'openrouter/auto',
    };
  }

  if (providerId === 'nvidia') {
    const candidates = await discoverNvidiaModels(key);
    let lastError = 'No working NVIDIA NIM model responded for this key.';
    const probeLimit = Math.min(candidates.length, 10);

    for (let i = 0; i < probeLimit; i += 1) {
      const candidate = candidates[i];
      const res = await fetchNvidiaWithFallback('/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: candidate.id,
          messages: [{ role: 'user', content: 'hi' }],
          max_tokens: 4,
          stream: false,
        }),
      });

      if (res.ok) {
        workingModelCache.set('nvidia', candidate.id);
        return {
          valid: true,
          routedModel: candidate.id,
          modelCount: candidates.length,
        };
      }

      const msg = await parseErrorMessage(res, `NVIDIA NIM (${candidate.id})`);
      if (isAuthStatus(res.status, msg)) {
        throw new Error('NVIDIA NIM rejected this API key. Verify your nvapi- token.');
      }
      lastError = msg;
    }

    throw new Error(lastError);
  }

  if (providerId === 'google') {
    const candidates = await discoverGoogleModels(key);
    let lastError = 'No working Gemini model responded for this key.';
    const probeLimit = Math.min(candidates.length, 8);

    for (let i = 0; i < probeLimit; i += 1) {
      const candidate = candidates[i];
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          candidate.id
        )}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
            generationConfig: { maxOutputTokens: 4 },
          }),
        }
      );

      if (res.ok) {
        workingModelCache.set('google', candidate.id);
        return {
          valid: true,
          routedModel: candidate.id,
          modelCount: candidates.length,
        };
      }

      const msg = await parseErrorMessage(res, `Google AI (${candidate.id})`);
      if (isAuthStatus(res.status, msg)) {
        throw new Error(msg);
      }
      lastError = msg;
    }

    throw new Error(lastError);
  }

  throw new Error(`Unsupported AI provider: ${providerId}`);
}

/* ============================================================================
   Streaming Parsers (OpenAI SSE & Native Gemini SSE)
   ============================================================================ */

async function parseOpenAiSseStream(res, fallbackModel, onDelta) {
  if (!res.body) {
    const json = await res.json();
    const choice = json?.choices?.[0];
    const content = stripThinkBlocks(choice?.message?.content || '', false);
    if (content && onDelta) onDelta(content, content);
    return {
      content,
      toolCalls: choice?.message?.tool_calls || [],
      finishReason: choice?.finish_reason || 'stop',
      usage: json?.usage || null,
      model: json?.model || fallbackModel,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let rawContent = '';
  let finishReason = null;
  let usage = null;
  let resolvedModel = fallbackModel;
  const toolCallsMap = new Map();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith(':')) continue;
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') continue;

      let chunk;
      try {
        chunk = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (chunk.error) {
        throw new Error(chunk.error.message || 'AI stream error');
      }
      if (chunk.model) resolvedModel = chunk.model;
      if (chunk.usage) usage = chunk.usage;

      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;

      const delta = choice.delta || choice.message || {};
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        rawContent += delta.content;
        const cleanVisible = stripThinkBlocks(rawContent, true);
        if (onDelta && cleanVisible) {
          onDelta(delta.content, cleanVisible);
        }
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          let idx = tc.index;
          if (typeof idx !== 'number') {
            if (tc.id) {
              const found = [...toolCallsMap.entries()].find(([, v]) => v.id === tc.id);
              idx = found ? found[0] : toolCallsMap.size;
            } else {
              idx = 0;
            }
          }
          const prev = toolCallsMap.get(idx) || {
            id: tc.id || `call_${idx}_${Date.now()}`,
            type: 'function',
            function: { name: '', arguments: '' },
          };
          if (tc.id) prev.id = tc.id;
          if (tc.function?.name) prev.function.name += tc.function.name;
          if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
          toolCallsMap.set(idx, prev);
        }
      }
    }
  }

  const content = stripThinkBlocks(rawContent, false);
  const toolCalls = [...toolCallsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);

  return {
    content,
    toolCalls,
    finishReason: finishReason || 'stop',
    usage,
    model: resolvedModel,
  };
}

function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') return undefined;
  const out = {};
  if (schema.type) out.type = String(schema.type).toUpperCase();
  if (schema.description) out.description = String(schema.description);
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (Array.isArray(schema.required)) out.required = schema.required;
  if (schema.items) out.items = sanitizeSchemaForGemini(schema.items);
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      const cleaned = sanitizeSchemaForGemini(v);
      if (cleaned) out.properties[k] = cleaned;
    }
  }
  return out;
}

function buildGeminiPayload({ messages, tools, temperature, maxTokens }) {
  let systemText = '';
  const contents = [];

  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (!m) continue;

    if (m.role === 'system') {
      systemText += (systemText ? '\n\n' : '') + String(m.content || '');
      continue;
    }

    if (m.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: String(m.content || '') }],
      });
      continue;
    }

    if (m.role === 'assistant') {
      const parts = [];
      if (m.content) {
        parts.push({ text: String(m.content) });
      }
      if (Array.isArray(m.tool_calls)) {
        for (const tc of m.tool_calls) {
          let parsedArgs;
          try {
            parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            parsedArgs = {};
          }
          const fcPart = {
            functionCall: {
              name: tc.function?.name || '',
              args: parsedArgs,
            },
          };
          if (tc._thoughtSignature) {
            fcPart.thoughtSignature = tc._thoughtSignature;
          }
          parts.push(fcPart);
        }
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts });
      }
      continue;
    }

    if (m.role === 'tool') {
      const fnParts = [];
      while (i < messages.length && messages[i]?.role === 'tool') {
        const tm = messages[i];
        let parsedResp;
        try {
          parsedResp = JSON.parse(tm.content || '{}');
        } catch {
          parsedResp = { output: String(tm.content || '') };
        }
        if (!parsedResp || typeof parsedResp !== 'object' || Array.isArray(parsedResp)) {
          parsedResp = { result: parsedResp };
        }
        fnParts.push({
          functionResponse: {
            name: tm.name || 'tool',
            response: parsedResp,
          },
        });
        i += 1;
      }
      i -= 1;
      contents.push({ role: 'user', parts: fnParts });
    }
  }

  const body = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
    },
  };

  if (systemText) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  if (Array.isArray(tools) && tools.length > 0) {
    const declarations = tools
      .filter((t) => t?.function?.name)
      .map((t) => ({
        name: t.function.name,
        description: t.function.description || '',
        parameters: sanitizeSchemaForGemini(t.function.parameters),
      }));
    if (declarations.length > 0) {
      body.tools = [{ functionDeclarations: declarations }];
      body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
    }
  }

  return body;
}

async function parseGeminiSseStream(res, modelId, onDelta) {
  if (!res.body) {
    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    let content = '';
    const toolCalls = [];
    for (const part of parts) {
      if (part.thought) continue;
      if (typeof part.text === 'string') content += part.text;
      if (part.functionCall) {
        toolCalls.push({
          id: `gemini_call_${toolCalls.length}_${Date.now()}`,
          type: 'function',
          function: {
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args || {}),
          },
          ...(part.thoughtSignature ? { _thoughtSignature: part.thoughtSignature } : {}),
        });
      }
    }
    if (content && onDelta) onDelta(content, content);
    return {
      content,
      toolCalls,
      finishReason: json?.candidates?.[0]?.finishReason || 'STOP',
      usage: json?.usageMetadata || null,
      model: modelId,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let finishReason = 'STOP';
  let usage = null;
  const toolCalls = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;

      let chunk;
      try {
        chunk = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (chunk.error) {
        throw new Error(chunk.error.message || 'Google AI stream error');
      }
      if (chunk.usageMetadata) usage = chunk.usageMetadata;

      const candidate = chunk.candidates?.[0];
      if (!candidate) continue;
      if (candidate.finishReason) finishReason = candidate.finishReason;

      const parts = candidate.content?.parts || [];
      for (const part of parts) {
        if (part.thought) continue;
        if (typeof part.text === 'string' && part.text.length > 0) {
          content += part.text;
          if (onDelta) onDelta(part.text, content);
        }
        if (part.functionCall) {
          toolCalls.push({
            id: `gemini_call_${toolCalls.length}_${Date.now()}`,
            type: 'function',
            function: {
              name: part.functionCall.name,
              arguments: JSON.stringify(part.functionCall.args || {}),
            },
            ...(part.thoughtSignature ? { _thoughtSignature: part.thoughtSignature } : {}),
          });
        }
      }
    }
  }

  return {
    content,
    toolCalls,
    finishReason,
    usage,
    model: modelId,
  };
}

/* ============================================================================
   Unified Auto-Routing Streaming Engine
   ============================================================================ */

export async function streamProviderChat({
  provider = 'openrouter',
  apiKey,
  messages,
  tools,
  temperature = 0.35,
  maxTokens = 1600,
  requireTools = false,
  signal,
  onDelta,
  onReset,
}) {
  const meta = getProviderMeta(provider);
  const cleanKey = normalizeApiKey(apiKey, meta.name);
  const hasTools = Array.isArray(tools) && tools.length > 0;

  if (provider === 'openrouter') {
    const candidates = await discoverOpenRouterModels(cleanKey, {
      preferFree: openRouterPreferFree,
    });
    const cached = getCachedWorkingModel('openrouter');
    const ordered = (cached
      ? [cached, ...candidates.filter((c) => c !== cached)]
      : candidates
    ).slice(0, 8);

    let lastError = null;
    const passes = hasTools ? (requireTools ? [true] : [true, false]) : [false];

    for (const useTools of passes) {
      for (const modelId of ordered) {
        let emittedDelta = false;
        const trackedOnDelta = (d, full) => {
          emittedDelta = true;
          onDelta?.(d, full);
        };

        const payload = {
          model: modelId,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true,
          ...(useTools ? { tools, tool_choice: 'auto' } : {}),
        };

        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: buildOpenRouterHeaders(cleanKey),
          body: JSON.stringify(payload),
          signal,
        });

        if (!res.ok) {
          const msg = await parseErrorMessage(res, 'OpenRouter error');
          if (isAuthStatus(res.status, msg)) {
            throw new Error(msg);
          }
          lastError = msg;
          continue;
        }

        try {
          const result = await parseOpenAiSseStream(res, modelId, trackedOnDelta);
          if (result.content || (result.toolCalls && result.toolCalls.length > 0)) {
            workingModelCache.set('openrouter', result.model || modelId);
            return { ...result, usedTools: useTools };
          }
          lastError = `${modelId} returned an empty response.`;
        } catch (streamErr) {
          if (streamErr?.name === 'AbortError') throw streamErr;
          if (emittedDelta) onReset?.();
          lastError = streamErr?.message || `${modelId} stream failed.`;
        }
      }
    }
    throw new Error(lastError || 'No OpenRouter model succeeded for this request.');
  }

  if (provider === 'nvidia') {
    const discovered = await discoverNvidiaModels(cleanKey, signal);
    const slice = discovered.slice(0, 12);
    let lastError = null;
    const passes = hasTools ? (requireTools ? [true] : [true, false]) : [false];

    for (const useTools of passes) {
      for (const candidate of slice) {
        if (useTools && candidate.supportsTools === false) {
          // Prefer tool-capable models first on tool pass; still try if none marked
          const anyMarkedTools = slice.some((c) => c.supportsTools);
          if (anyMarkedTools) continue;
        }

        let emittedDelta = false;
        const trackedOnDelta = (d, full) => {
          emittedDelta = true;
          onDelta?.(d, full);
        };

        const payload = {
          model: candidate.id,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true,
          ...(useTools ? { tools, tool_choice: 'auto' } : {}),
        };

        const res = await fetchNvidiaWithFallback('/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal,
        });

        if (!res.ok) {
          const msg = await parseErrorMessage(res, `NVIDIA NIM (${candidate.id})`);
          if (isAuthStatus(res.status, msg)) {
            throw new Error(msg);
          }
          lastError = msg;
          continue;
        }

        try {
          const result = await parseOpenAiSseStream(res, candidate.id, trackedOnDelta);
          if (result.content || (result.toolCalls && result.toolCalls.length > 0)) {
            workingModelCache.set('nvidia', candidate.id);
            return { ...result, usedTools: useTools };
          }
          lastError = `NVIDIA NIM (${candidate.id}) returned an empty stream.`;
        } catch (streamErr) {
          if (streamErr?.name === 'AbortError') throw streamErr;
          if (emittedDelta) onReset?.();
          lastError = streamErr?.message || `NVIDIA NIM (${candidate.id}) stream failed.`;
        }
      }
    }

    throw new Error(lastError || 'All discovered NVIDIA NIM models failed to respond.');
  }

  if (provider === 'google') {
    const discovered = await discoverGoogleModels(cleanKey, signal);
    const slice = discovered.slice(0, 8);
    let lastError = null;
    const passes = hasTools ? (requireTools ? [true] : [true, false]) : [false];

    for (const useTools of passes) {
      for (const candidate of slice) {
        if (useTools && !candidate.supportsTools) continue;

        let emittedDelta = false;
        const trackedOnDelta = (d, full) => {
          emittedDelta = true;
          onDelta?.(d, full);
        };

        const body = buildGeminiPayload({
          messages,
          tools: useTools ? tools : [],
          temperature,
          maxTokens,
        });

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidate.id
          )}:streamGenerateContent?alt=sse`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cleanKey,
            },
            body: JSON.stringify(body),
            signal,
          }
        );

        if (!res.ok) {
          const msg = await parseErrorMessage(res, `Google AI (${candidate.id})`);
          if (isAuthStatus(res.status, msg)) {
            throw new Error(msg);
          }
          lastError = msg;
          continue;
        }

        try {
          const result = await parseGeminiSseStream(res, candidate.id, trackedOnDelta);
          if (result.content || (result.toolCalls && result.toolCalls.length > 0)) {
            workingModelCache.set('google', candidate.id);
            return { ...result, usedTools: useTools };
          }
          lastError = `Google AI (${candidate.id}) returned an empty response.`;
        } catch (streamErr) {
          if (streamErr?.name === 'AbortError') throw streamErr;
          if (emittedDelta) onReset?.();
          lastError = streamErr?.message || `Google AI (${candidate.id}) stream failed.`;
        }
      }
    }

    throw new Error(lastError || 'No Gemini model responded for this API key.');
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}

export async function testProviderDiagnostics(providerId, apiKey) {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const meta = getProviderMeta(providerId);
  try {
    const info = await verifyProviderKey(providerId, apiKey);
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ok: true,
      providerId,
      name: meta.name,
      latencyMs: Math.max(1, Math.round(ended - started)),
      routedModel: info.routedModel || getCachedWorkingModel(providerId) || 'auto',
      modelCount: info.modelCount || null,
      supportsTools: true,
    };
  } catch (err) {
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ok: false,
      providerId,
      name: meta.name,
      latencyMs: Math.max(1, Math.round(ended - started)),
      error: err?.message || 'Verification failed.',
    };
  }
}
