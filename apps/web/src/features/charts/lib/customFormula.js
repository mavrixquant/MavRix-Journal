// Strict, zero-eval recursive-descent AST evaluator for user indicator formulas.
// Only whitelisted OHLCV identifiers and pure series math functions are accepted.
// Any attempt to reference globals (`window`, `document`, `globalThis`, `Function`,
// `eval`, `fetch`, `import`, etc.) or property/assignment syntax is rejected.

const BASE_IDENTIFIERS = new Set([
  'close', 'open', 'high', 'low', 'volume', 'hl2', 'hlc3', 'ohlc4',
]);

const SERIES_FUNCS = new Set(['sma', 'ema', 'rsi', 'atr', 'highest', 'lowest', 'abs', 'min', 'max']);

const MAX_EXPR_LENGTH = 280;
const MAX_PERIOD = 500;

export function tokenizeFormula(expr) {
  const s = String(expr || '').trim();
  if (!s) throw new Error('Formula is empty.');
  if (s.length > MAX_EXPR_LENGTH) throw new Error(`Formula exceeds ${MAX_EXPR_LENGTH} characters.`);

  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Numbers: 123 or 12.34 or .5
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
      let j = i;
      let dots = 0;
      while (j < s.length && (/[0-9]/.test(s[j]) || s[j] === '.')) {
        if (s[j] === '.') {
          dots += 1;
          if (dots > 1) throw new Error(`Invalid number near position ${j + 1}.`);
        }
        j += 1;
      }
      const val = Number(s.slice(i, j));
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${s.slice(i, j)}".`);
      tokens.push({ type: 'num', value: val });
      i = j;
      continue;
    }

    // Identifiers
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j += 1;
      const ident = s.slice(i, j);
      tokens.push({ type: 'ident', value: ident });
      i = j;
      continue;
    }

    // Two-char comparison operators
    const two = s.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '==' || two === '!=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    // Single-char operators & punctuation
    if ('+-*/><?:(),'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' || ch === '?' || ch === ':' ? ch : 'op', value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unsupported character "${ch}" at position ${i + 1}.`);
  }
  return tokens;
}

function parseFormulaAst(tokens) {
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => {
    const t = tokens[pos];
    pos += 1;
    return t;
  };

  function parseTernary() {
    const cond = parseComparison();
    if (peek()?.type === '?') {
      consume();
      const whenTrue = parseTernary();
      const colon = consume();
      if (!colon || colon.type !== ':') {
        throw new Error('Expected ":" in ternary expression.');
      }
      const whenFalse = parseTernary();
      return { kind: 'ternary', cond, whenTrue, whenFalse };
    }
    return cond;
  }

  function parseComparison() {
    let left = parseAdditive();
    while (peek()?.type === 'op' && ['>', '<', '>=', '<=', '==', '!='].includes(peek().value)) {
      const op = consume().value;
      const right = parseAdditive();
      left = { kind: 'binop', op, left, right };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      left = { kind: 'binop', op, left, right };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = { kind: 'binop', op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const arg = parseUnary();
      return { kind: 'unary', op, arg };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of formula.');
    if (t.type === 'num') {
      consume();
      return { kind: 'const', value: t.value };
    }
    if (t.type === '(') {
      consume();
      const inner = parseTernary();
      const close = consume();
      if (!close || close.type !== ')') throw new Error('Missing closing parenthesis ")".');
      return inner;
    }
    if (t.type === 'ident') {
      consume();
      const name = t.value.toLowerCase();
      if (peek()?.type === '(') {
        if (!SERIES_FUNCS.has(name)) {
          throw new Error(`Function "${t.value}" is not allowed. Allowed: ${[...SERIES_FUNCS].join(', ')}.`);
        }
        consume(); // (
        const args = [];
        if (peek()?.type !== ')') {
          args.push(parseTernary());
          while (peek()?.type === ',') {
            consume();
            args.push(parseTernary());
          }
        }
        const close = consume();
        if (!close || close.type !== ')') throw new Error(`Missing closing ")" after ${name}(...).`);
        validateCallArgs(name, args);
        return { kind: 'call', name, args };
      }
      if (!BASE_IDENTIFIERS.has(name)) {
        throw new Error(`Unknown identifier "${t.value}". Allowed fields: ${[...BASE_IDENTIFIERS].join(', ')}.`);
      }
      return { kind: 'var', name };
    }
    throw new Error(`Unexpected token "${t.value}".`);
  }

  const ast = parseTernary();
  if (pos < tokens.length) {
    throw new Error(`Unexpected token "${tokens[pos].value}" near position ${pos + 1}.`);
  }
  return ast;
}

function validateCallArgs(name, args) {
  if (name === 'atr') {
    if (args.length !== 1 || args[0].kind !== 'const') {
      throw new Error('atr(n) requires 1 numeric period argument, e.g. atr(14).');
    }
    const p = Math.round(args[0].value);
    if (p < 1 || p > MAX_PERIOD) throw new Error(`atr period must be between 1 and ${MAX_PERIOD}.`);
    return;
  }
  if (name === 'abs') {
    if (args.length !== 1) throw new Error('abs(x) requires 1 argument.');
    return;
  }
  if (name === 'min' || name === 'max') {
    if (args.length !== 2) throw new Error(`${name}(a, b) requires 2 arguments.`);
    return;
  }
  if (args.length !== 2 || args[1].kind !== 'const') {
    throw new Error(`${name}(series, n) requires a series and a numeric period, e.g. ${name}(close, 20).`);
  }
  const p = Math.round(args[1].value);
  if (p < 1 || p > MAX_PERIOD) throw new Error(`${name} period must be between 1 and ${MAX_PERIOD}.`);
}

function seriesSma(arr, period) {
  const n = Math.max(1, Math.min(MAX_PERIOD, Math.round(period)));
  const out = new Array(arr.length).fill(null);
  let sum = 0;
  let valid = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v != null && Number.isFinite(v)) {
      sum += v;
      valid += 1;
    } else {
      sum = 0;
      valid = 0;
    }
    if (i >= n && valid > n && arr[i - n] != null && Number.isFinite(arr[i - n])) {
      sum -= arr[i - n];
      valid -= 1;
    }
    if (valid >= n) out[i] = sum / n;
  }
  return out;
}

function seriesEma(arr, period) {
  const n = Math.max(1, Math.min(MAX_PERIOD, Math.round(period)));
  const k = 2 / (n + 1);
  const out = new Array(arr.length).fill(null);
  let prev = null;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (prev == null) {
      sum += v;
      count += 1;
      if (count === n) {
        prev = sum / n;
        out[i] = prev;
      }
    } else {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

function seriesRsi(arr, period) {
  const n = Math.max(2, Math.min(MAX_PERIOD, Math.round(period)));
  const out = new Array(arr.length).fill(null);
  let g = 0;
  let l = 0;
  let seeded = false;
  let steps = 0;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] == null || arr[i - 1] == null) continue;
    const d = arr[i] - arr[i - 1];
    const up = Math.max(d, 0);
    const dn = Math.max(-d, 0);
    if (!seeded) {
      g += up;
      l += dn;
      steps += 1;
      if (steps === n) {
        g /= n;
        l /= n;
        seeded = true;
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
    } else {
      g = (g * (n - 1) + up) / n;
      l = (l * (n - 1) + dn) / n;
      out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    }
  }
  return out;
}

function seriesAtr(bars, period) {
  const n = Math.max(1, Math.min(MAX_PERIOD, Math.round(period)));
  const out = new Array(bars.length).fill(null);
  let prev = null;
  let sum = 0;
  for (let i = 1; i < bars.length; i++) {
    const h = Number(bars[i].high);
    const l = Number(bars[i].low);
    const pc = Number(bars[i - 1].close);
    const tr = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    if (i <= n) {
      sum += tr;
      if (i === n) {
        prev = sum / n;
        out[i] = prev;
      }
    } else {
      prev = (prev * (n - 1) + tr) / n;
      out[i] = prev;
    }
  }
  return out;
}

function seriesExtremum(arr, period, isMax) {
  const n = Math.max(1, Math.min(MAX_PERIOD, Math.round(period)));
  const out = new Array(arr.length).fill(null);
  for (let i = n - 1; i < arr.length; i++) {
    let best = isMax ? -Infinity : Infinity;
    let ok = true;
    for (let j = i - n + 1; j <= i; j++) {
      const v = arr[j];
      if (v == null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      best = isMax ? Math.max(best, v) : Math.min(best, v);
    }
    if (ok) out[i] = best;
  }
  return out;
}

function evalNode(node, bars, len) {
  switch (node.kind) {
    case 'const':
      return new Array(len).fill(node.value);
    case 'var':
      return bars.map((b) => {
        const o = Number(b.open);
        const h = Number(b.high);
        const l = Number(b.low);
        const c = Number(b.close);
        const v = Number(b.volume) || 0;
        switch (node.name) {
          case 'open': return o;
          case 'high': return h;
          case 'low': return l;
          case 'close': return c;
          case 'volume': return v;
          case 'hl2': return (h + l) / 2;
          case 'hlc3': return (h + l + c) / 3;
          case 'ohlc4': return (o + h + l + c) / 4;
          default: return c;
        }
      });
    case 'unary': {
      const arr = evalNode(node.arg, bars, len);
      return node.op === '-' ? arr.map((v) => (v == null ? null : -v)) : arr;
    }
    case 'binop': {
      const a = evalNode(node.left, bars, len);
      const b = evalNode(node.right, bars, len);
      const out = new Array(len).fill(null);
      for (let i = 0; i < len; i++) {
        const x = a[i];
        const y = b[i];
        if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
        let r;
        switch (node.op) {
          case '+': r = x + y; break;
          case '-': r = x - y; break;
          case '*': r = x * y; break;
          case '/': r = y === 0 ? null : x / y; break;
          case '>': r = x > y ? 1 : 0; break;
          case '<': r = x < y ? 1 : 0; break;
          case '>=': r = x >= y ? 1 : 0; break;
          case '<=': r = x <= y ? 1 : 0; break;
          case '==': r = Math.abs(x - y) < 1e-9 ? 1 : 0; break;
          case '!=': r = Math.abs(x - y) >= 1e-9 ? 1 : 0; break;
          default: r = null;
        }
        out[i] = r != null && Number.isFinite(r) ? r : null;
      }
      return out;
    }
    case 'ternary': {
      const cond = evalNode(node.cond, bars, len);
      const tArr = evalNode(node.whenTrue, bars, len);
      const fArr = evalNode(node.whenFalse, bars, len);
      const out = new Array(len).fill(null);
      for (let i = 0; i < len; i++) {
        if (cond[i] == null) continue;
        const chosen = cond[i] !== 0 ? tArr[i] : fArr[i];
        out[i] = chosen != null && Number.isFinite(chosen) ? chosen : null;
      }
      return out;
    }
    case 'call': {
      const name = node.name;
      if (name === 'atr') return seriesAtr(bars, node.args[0].value);
      const src = evalNode(node.args[0], bars, len);
      if (name === 'abs') return src.map((v) => (v == null ? null : Math.abs(v)));
      if (name === 'min' || name === 'max') {
        const other = evalNode(node.args[1], bars, len);
        return src.map((v, i) => {
          const u = other[i];
          if (v == null || u == null) return null;
          return name === 'min' ? Math.min(v, u) : Math.max(v, u);
        });
      }
      const period = node.args[1].value;
      switch (name) {
        case 'sma': return seriesSma(src, period);
        case 'ema': return seriesEma(src, period);
        case 'rsi': return seriesRsi(src, period);
        case 'highest': return seriesExtremum(src, period, true);
        case 'lowest': return seriesExtremum(src, period, false);
        default: throw new Error(`Unsupported function "${name}".`);
      }
    }
    default:
      throw new Error('Invalid AST node.');
  }
}

export function validateCustomFormula(expr) {
  try {
    const tokens = tokenizeFormula(expr);
    parseFormulaAst(tokens);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Invalid formula.' };
  }
}

export function evaluateCustomFormula(expr, bars) {
  const safeBars = Array.isArray(bars) ? bars : [];
  const tokens = tokenizeFormula(expr);
  const ast = parseFormulaAst(tokens);
  if (!safeBars.length) return [];
  const values = evalNode(ast, safeBars, safeBars.length);
  const out = [];
  for (let i = 0; i < safeBars.length; i++) {
    const v = values[i];
    if (v != null && Number.isFinite(v)) {
      out.push({ time: safeBars[i].time, value: v });
    }
  }
  return out;
}
