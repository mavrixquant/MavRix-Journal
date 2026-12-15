const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1';

export const CURATED_OPENROUTER_MODELS = [
  {
    id: 'anthropic/claude-3.5-sonnet',
    name: 'Claude 3.5 Sonnet',
    tier: 'Frontier',
    note: 'Best tool calling & trading analysis',
  },
  {
    id: 'openai/gpt-4o',
    name: 'GPT-4o',
    tier: 'Frontier',
    note: 'Fast multi-step actions & voice copilot',
  },
  {
    id: 'google/gemini-2.5-pro-preview',
    name: 'Gemini 2.5 Pro',
    tier: 'Frontier',
    note: 'Deep quantitative reasoning',
  },
  {
    id: 'google/gemini-2.0-flash-001',
    name: 'Gemini 2.0 Flash',
    tier: 'Fast',
    note: 'Ultra-low latency voice responses',
  },
  {
    id: 'deepseek/deepseek-chat-v3-0324',
    name: 'DeepSeek V3',
    tier: 'Value',
    note: 'Strong math & low token cost',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B (Free)',
    tier: 'Free',
    note: 'Zero-cost OpenRouter tier',
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    name: 'Gemini 2.0 Flash Exp (Free)',
    tier: 'Free',
    note: 'Zero-cost fast tool calling',
  },
];

function sanitizeHeaderValue(value) {
  return String(value || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function normalizeApiKey(apiKey) {
  const cleaned = sanitizeHeaderValue(apiKey);
  if (!cleaned) {
    throw new Error('OpenRouter API key is missing or contains invalid characters.');
  }
  return cleaned;
}

function openRouterHeaders(apiKey) {
  const rawOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://mavrix.trade';
  const referer = sanitizeHeaderValue(rawOrigin) || 'https://mavrix.trade';
  return {
    Authorization: `Bearer ${normalizeApiKey(apiKey)}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': referer,
    'X-Title': 'MavRix Journal - Mave AI',
  };
}

export async function verifyOpenRouterKey(apiKey) {
  const key = normalizeApiKey(apiKey);

  const res = await fetch(`${OPENROUTER_API_BASE}/auth/key`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
    },
  });

  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const msg =
      body?.error?.message ||
      body?.message ||
      `OpenRouter rejected this key (HTTP ${res.status}).`;
    throw new Error(msg);
  }

  return body?.data || body || { valid: true };
}

export async function fetchOpenRouterModels(apiKey = '') {
  const cleanedKey = sanitizeHeaderValue(apiKey);
  const headers = cleanedKey
    ? { Authorization: `Bearer ${cleanedKey}` }
    : {};
  const res = await fetch(`${OPENROUTER_API_BASE}/models`, { headers });
  if (!res.ok) {
    throw new Error(`Could not load OpenRouter models (HTTP ${res.status}).`);
  }
  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : [];
  return list.map((m) => ({
    id: m.id,
    name: m.name || m.id,
    contextLength: m.context_length || 0,
    pricing: m.pricing || null,
    supportsTools:
      Array.isArray(m.supported_parameters) &&
      m.supported_parameters.includes('tools'),
  }));
}

/**
 * Stream a single chat completion turn from OpenRouter with tool-calling support.
 * Returns { content, toolCalls, finishReason, usage, model }.
 */
export async function streamOpenRouterChat({
  apiKey,
  model,
  messages,
  tools,
  temperature = 0.35,
  maxTokens = 1600,
  signal,
  onDelta,
}) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('OpenRouter API key is not configured.');
  }

  const payload = {
    model: model || 'openrouter/auto',
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: true,
  };

  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }

  const res = await fetch(`${OPENROUTER_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: openRouterHeaders(key),
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let parsed;
    try {
      parsed = errText ? JSON.parse(errText) : null;
    } catch {
      parsed = null;
    }
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      `OpenRouter error (HTTP ${res.status})`;

    // Graceful retry without tools if the selected model does not support tool_choice
    if (
      Array.isArray(tools) &&
      tools.length > 0 &&
      (res.status === 400 || res.status === 404 || /tool|function/i.test(msg))
    ) {
      return streamOpenRouterChat({
        apiKey: key,
        model,
        messages,
        tools: [],
        temperature,
        maxTokens,
        signal,
        onDelta,
      });
    }

    throw new Error(msg);
  }

  if (!res.body) {
    const json = await res.json();
    const choice = json?.choices?.[0];
    const content = choice?.message?.content || '';
    if (content && onDelta) onDelta(content, content);
    return {
      content,
      toolCalls: choice?.message?.tool_calls || [],
      finishReason: choice?.finish_reason || 'stop',
      usage: json?.usage || null,
      model: json?.model || model,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let finishReason = null;
  let usage = null;
  let resolvedModel = model;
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
        throw new Error(chunk.error.message || 'OpenRouter stream error');
      }
      if (chunk.model) resolvedModel = chunk.model;
      if (chunk.usage) usage = chunk.usage;

      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;

      const delta = choice.delta || {};
      if (typeof delta.content === 'string' && delta.content.length > 0) {
        content += delta.content;
        if (onDelta) onDelta(delta.content, content);
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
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
