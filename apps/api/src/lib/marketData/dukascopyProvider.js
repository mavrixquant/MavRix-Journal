// ============================================================================
// Free Keyless Dukascopy Historical Market Data Provider (.bi5 / LZMA1)
//
// URL patterns:
//   - 1m day file:  https://datafeed.dukascopy.com/datafeed/{INST}/{YYYY}/{MM0}/{DD}/BID_candles_min_1.bi5
//   - 1h month file: https://datafeed.dukascopy.com/datafeed/{INST}/{YYYY}/{MM0}/BID_candles_hour_1.bi5
//
// Each record in BID_candles_*.bi5 is 24 bytes (big-endian):
//   uint32 timeOffsetSec | uint32 open | uint32 close | uint32 low | uint32 high | float32 volume
//
// Implements a zero-dependency pure-JS LZMA1 decompressor so no native C++
// addons are required.
// ============================================================================

import { HttpError } from '../../middleware/error.js';
import { get as cacheGet, set as cacheSet } from './cache.js';

const DUKASCOPY_BASE_URL =
  process.env.DUKASCOPY_BASE_URL || 'https://datafeed.dukascopy.com/datafeed';
const REQUEST_TIMEOUT_MS = Number(process.env.DUKASCOPY_TIMEOUT_MS || 12_000);

export const DUKASCOPY_SYMBOL_MAP = {
  EURUSD: { instrument: 'EURUSD', scale: 100_000 },
  GBPUSD: { instrument: 'GBPUSD', scale: 100_000 },
  USDJPY: { instrument: 'USDJPY', scale: 1_000 },
  AUDUSD: { instrument: 'AUDUSD', scale: 100_000 },
  USDCAD: { instrument: 'USDCAD', scale: 100_000 },
  USDCHF: { instrument: 'USDCHF', scale: 100_000 },
  NZDUSD: { instrument: 'NZDUSD', scale: 100_000 },
  EURGBP: { instrument: 'EURGBP', scale: 100_000 },
  EURJPY: { instrument: 'EURJPY', scale: 1_000 },
  GBPJPY: { instrument: 'GBPJPY', scale: 1_000 },

  XAUUSD: { instrument: 'XAUUSD', scale: 1_000 },
  XAGUSD: { instrument: 'XAGUSD', scale: 1_000 },

  US100:  { instrument: 'USA100IDXUSD', scale: 1_000 },
  US500:  { instrument: 'USA500IDXUSD', scale: 1_000 },
};

// ---------------------------------------------------------------------------
// Minimal Zero-Dependency Pure-JS LZMA1 Decoder (.bi5 FORMAT_ALONE)
// Supports standard LZMA1 headers: [props(1B), dictSize(4B LE), outLen(8B LE)]
// ---------------------------------------------------------------------------
const NUM_STATES = 12;
const NUM_POS_BITS_MAX = 4;
const NUM_ALIGN_BITS = 4;
const START_POS_MODEL_INDEX = 4;
const END_POS_MODEL_INDEX = 14;
const NUM_FULL_DISTANCES = 1 << (END_POS_MODEL_INDEX >> 1);
const NUM_LEN_TO_POS_STATES = 4;
const MATCH_MIN_LEN = 2;

function initProbs(len) {
  const arr = new Uint16Array(len);
  arr.fill(1024);
  return arr;
}

class RangeDecoder {
  constructor(buf, offset) {
    this.buf = buf;
    this.pos = offset;
    this.range = 0xffffffff >>> 0;
    this.code = 0;
    for (let i = 0; i < 5; i++) {
      this.code = ((this.code << 8) | this.readByte()) >>> 0;
    }
  }
  readByte() {
    return this.pos < this.buf.length ? this.buf[this.pos++] : 0;
  }
  decodeBit(probs, index) {
    const prob = probs[index];
    const newBound = (this.range >>> 11) * prob;
    if (this.code < newBound) {
      this.range = newBound >>> 0;
      probs[index] = prob + ((2048 - prob) >>> 5);
      if (this.range < 0x01000000) {
        this.range = (this.range << 8) >>> 0;
        this.code = ((this.code << 8) | this.readByte()) >>> 0;
      }
      return 0;
    }
    this.range = (this.range - newBound) >>> 0;
    this.code = (this.code - newBound) >>> 0;
    probs[index] = prob - (prob >>> 5);
    if (this.range < 0x01000000) {
      this.range = (this.range << 8) >>> 0;
      this.code = ((this.code << 8) | this.readByte()) >>> 0;
    }
    return 1;
  }
  decodeDirectBits(numBits) {
    let res = 0;
    for (let i = numBits; i !== 0; i--) {
      this.range >>>= 1;
      res <<= 1;
      if ((this.code >>> 0) >= (this.range >>> 0)) {
        this.code = (this.code - this.range) >>> 0;
        res |= 1;
      }
      if (this.range < 0x01000000) {
        this.range = (this.range << 8) >>> 0;
        this.code = ((this.code << 8) | this.readByte()) >>> 0;
      }
    }
    return res;
  }
  decodeBitTree(probs, offset, numBits) {
    let m = 1;
    for (let i = 0; i < numBits; i++) {
      m = (m << 1) | this.decodeBit(probs, offset + m);
    }
    return m - (1 << numBits);
  }
  decodeReverseBitTree(probs, offset, numBits) {
    let m = 1;
    let sym = 0;
    for (let i = 0; i < numBits; i++) {
      const bit = this.decodeBit(probs, offset + m);
      m = (m << 1) | bit;
      sym |= bit << i;
    }
    return sym;
  }
}

class LenDecoder {
  constructor(numPosStates) {
    this.choice = initProbs(2);
    this.lowCoder = Array.from({ length: numPosStates }, () => initProbs(8));
    this.midCoder = Array.from({ length: numPosStates }, () => initProbs(8));
    this.highCoder = initProbs(256);
  }
  decode(rc, posState) {
    if (rc.decodeBit(this.choice, 0) === 0) {
      return rc.decodeBitTree(this.lowCoder[posState], 0, 3);
    }
    let symbol = 8;
    if (rc.decodeBit(this.choice, 1) === 0) {
      symbol += rc.decodeBitTree(this.midCoder[posState], 0, 3);
    } else {
      symbol += 8 + rc.decodeBitTree(this.highCoder, 0, 8);
    }
    return symbol;
  }
}

export function decodeLzmaBuffer(input) {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (buf.length === 0) return Buffer.alloc(0);
  if (buf.length < 13) throw new Error('LZMA buffer too short');

  const props = buf[0];
  if (props >= 9 * 5 * 5) throw new Error('Invalid LZMA properties byte');
  const lc = props % 9;
  const rem = Math.floor(props / 9);
  const lp = rem % 5;
  const pb = Math.floor(rem / 5);

  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Bytes 1..4 store LZMA dictionary size (validated lazily by match distance checks below)

  // Read 64-bit unsigned uncompressed size (all-0xFF means unknown size until EOS marker)
  const lowSize = dv.getUint32(5, true);
  const highSize = dv.getUint32(9, true);
  const hasKnownSize = !(lowSize === 0xffffffff && highSize === 0xffffffff);
  const targetSize = hasKnownSize ? highSize * 0x100000000 + lowSize : 32 * 1024 * 1024;
  if (targetSize === 0) return Buffer.alloc(0);
  if (targetSize > 64 * 1024 * 1024) throw new Error('LZMA uncompressed size limit exceeded');

  const numPosStates = 1 << pb;
  const posStateMask = numPosStates - 1;
  const litPosMask = (1 << lp) - 1;
  const litDecoders = Array.from({ length: 1 << (lc + lp) }, () => initProbs(0x300));

  const isMatch = initProbs(NUM_STATES << NUM_POS_BITS_MAX);
  const isRep = initProbs(NUM_STATES);
  const isRepG0 = initProbs(NUM_STATES);
  const isRepG1 = initProbs(NUM_STATES);
  const isRepG2 = initProbs(NUM_STATES);
  const isRep0Long = initProbs(NUM_STATES << NUM_POS_BITS_MAX);
  const posSlotDecoder = Array.from({ length: NUM_LEN_TO_POS_STATES }, () => initProbs(1 << 6));
  const posDecoders = initProbs(NUM_FULL_DISTANCES - END_POS_MODEL_INDEX);
  const posAlignDecoder = initProbs(1 << NUM_ALIGN_BITS);

  const lenDecoder = new LenDecoder(numPosStates);
  const repLenDecoder = new LenDecoder(numPosStates);

  const rc = new RangeDecoder(buf, 13);
  const out = Buffer.allocUnsafe(hasKnownSize ? targetSize : 65536);
  let outBuf = out;
  let outPos = 0;

  const ensureCap = (extra) => {
    if (outPos + extra <= outBuf.length) return;
    let nextLen = outBuf.length * 2;
    while (nextLen < outPos + extra) nextLen *= 2;
    const grown = Buffer.allocUnsafe(nextLen);
    outBuf.copy(grown, 0, 0, outPos);
    outBuf = grown;
  };

  let state = 0;
  let rep0 = 0;
  let rep1 = 0;
  let rep2 = 0;
  let rep3 = 0;

  const updateStateChar = (s) => (s < 4 ? 0 : s < 10 ? s - 3 : s - 6);
  const updateStateMatch = (s) => (s < 7 ? 7 : 10);
  const updateStateRep = (s) => (s < 7 ? 8 : 11);
  const updateStateShortRep = (s) => (s < 7 ? 9 : 11);

  while (!hasKnownSize || outPos < targetSize) {
    const posState = outPos & posStateMask;
    if (rc.decodeBit(isMatch, (state << NUM_POS_BITS_MAX) + posState) === 0) {
      const prevByte = outPos > 0 ? outBuf[outPos - 1] : 0;
      const litIdx = ((outPos & litPosMask) << lc) + (prevByte >>> (8 - lc));
      const probs = litDecoders[litIdx];
      let symbol = 1;
      if (state >= 7) {
        let matchByte = outPos >= rep0 + 1 ? outBuf[outPos - rep0 - 1] : 0;
        do {
          const matchBit = (matchByte >>> 7) & 1;
          matchByte <<= 1;
          const bit = rc.decodeBit(probs, ((1 + matchBit) << 8) + symbol);
          symbol = (symbol << 1) | bit;
          if (matchBit !== bit) {
            while (symbol < 0x100) {
              symbol = (symbol << 1) | rc.decodeBit(probs, symbol);
            }
            break;
          }
        } while (symbol < 0x100);
      } else {
        while (symbol < 0x100) {
          symbol = (symbol << 1) | rc.decodeBit(probs, symbol);
        }
      }
      ensureCap(1);
      outBuf[outPos++] = symbol & 0xff;
      state = updateStateChar(state);
    } else {
      let len;
      if (rc.decodeBit(isRep, state) === 1) {
        len = 0;
        if (rc.decodeBit(isRepG0, state) === 0) {
          if (rc.decodeBit(isRep0Long, (state << NUM_POS_BITS_MAX) + posState) === 0) {
            state = updateStateShortRep(state);
            len = 1;
          }
        } else {
          let dist;
          if (rc.decodeBit(isRepG1, state) === 0) {
            dist = rep1;
          } else {
            if (rc.decodeBit(isRepG2, state) === 0) {
              dist = rep2;
            } else {
              dist = rep3;
              rep3 = rep2;
            }
            rep2 = rep1;
          }
          rep1 = rep0;
          rep0 = dist;
        }
        if (len === 0) {
          len = repLenDecoder.decode(rc, posState) + MATCH_MIN_LEN;
          state = updateStateRep(state);
        }
      } else {
        rep3 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        len = MATCH_MIN_LEN + lenDecoder.decode(rc, posState);
        state = updateStateMatch(state);
        const lenToPosState = len - MATCH_MIN_LEN < NUM_LEN_TO_POS_STATES
          ? len - MATCH_MIN_LEN
          : NUM_LEN_TO_POS_STATES - 1;
        const posSlot = rc.decodeBitTree(posSlotDecoder[lenToPosState], 0, 6);
        if (posSlot >= START_POS_MODEL_INDEX) {
          const numDirectBits = (posSlot >> 1) - 1;
          rep0 = ((2 | (posSlot & 1)) << numDirectBits) >>> 0;
          if (posSlot < END_POS_MODEL_INDEX) {
            rep0 = (rep0 + rc.decodeReverseBitTree(
              posDecoders,
              rep0 - posSlot - 1,
              numDirectBits
            )) >>> 0;
          } else {
            rep0 = (rep0 + (rc.decodeDirectBits(numDirectBits - NUM_ALIGN_BITS) << NUM_ALIGN_BITS)) >>> 0;
            rep0 = (rep0 + rc.decodeReverseBitTree(posAlignDecoder, 0, NUM_ALIGN_BITS)) >>> 0;
            if (rep0 === 0xffffffff) break; // End-of-stream marker
          }
        } else {
          rep0 = posSlot;
        }
      }

      if (rep0 >= outPos) {
        throw new Error('Invalid LZMA back-reference distance');
      }
      ensureCap(len);
      for (let i = 0; i < len; i++) {
        outBuf[outPos] = outBuf[outPos - rep0 - 1];
        outPos++;
      }
    }
  }

  return hasKnownSize ? outBuf.subarray(0, targetSize) : outBuf.subarray(0, outPos);
}

// ---------------------------------------------------------------------------
// Dukascopy Candle Binary Struct Parser (24 bytes per record)
// ---------------------------------------------------------------------------
export function parseDukascopyCandles(decompressedBuf, baseEpochSec, scale) {
  const buf = Buffer.isBuffer(decompressedBuf) ? decompressedBuf : Buffer.from(decompressedBuf);
  if (buf.length < 24) return [];

  const bars = [];
  const count = Math.floor(buf.length / 24);
  for (let i = 0; i < count; i++) {
    const off = i * 24;
    const offsetSec = buf.readUInt32BE(off);
    const openRaw = buf.readUInt32BE(off + 4);
    const closeRaw = buf.readUInt32BE(off + 8);
    const lowRaw = buf.readUInt32BE(off + 12);
    const highRaw = buf.readUInt32BE(off + 16);
    const volume = buf.readFloatBE(off + 20);

    bars.push({
      time: baseEpochSec + offsetSec,
      open: openRaw / scale,
      high: highRaw / scale,
      low: lowRaw / scale,
      close: closeRaw / scale,
      volume: Number.isFinite(volume) && volume > 0 ? +volume.toFixed(2) : 0,
    });
  }
  return bars;
}

function aggregateBars(bars, bucketSec, isDaily) {
  if (!bars.length) return [];
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const buckets = new Map();
  for (const b of sorted) {
    const key = isDaily
      ? new Date(b.time * 1000).toISOString().slice(0, 10)
      : Math.floor(b.time / bucketSec) * bucketSec;
    const cur = buckets.get(key);
    if (!cur) {
      buckets.set(key, {
        time: key,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume || 0,
      });
    } else {
      if (b.high > cur.high) cur.high = b.high;
      if (b.low < cur.low) cur.low = b.low;
      cur.close = b.close;
      cur.volume += b.volume || 0;
    }
  }
  return [...buckets.values()];
}

const INTERVAL_BUCKET_SEC = {
  '1m':  60,
  '5m':  5 * 60,
  '15m': 15 * 60,
  '1h':  3600,
  '4h':  4 * 3600,
  '1d':  86400,
};

async function fetchBi5Buffer(url, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'MavRixJournal/1.0' },
      signal: controller.signal,
    });
    if (res.status === 404) return null; // Weekends/holidays have no .bi5
    if (!res.ok) throw new HttpError(res.status, `Dukascopy HTTP ${res.status}`);
    const arr = await res.arrayBuffer();
    if (!arr || arr.byteLength === 0) return null;
    return decodeLzmaBuffer(new Uint8Array(arr));
  } catch (err) {
    if (err?.name === 'AbortError') throw new HttpError(504, 'Dukascopy request timed out');
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, `Dukascopy failed: ${err?.message || 'unknown'}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function getBars(symbol, interval, opts = {}) {
  const key = String(symbol || '').trim().toUpperCase();
  const spec = DUKASCOPY_SYMBOL_MAP[key] ||
    Object.values(DUKASCOPY_SYMBOL_MAP).find((v) => v.instrument === key);
  if (!spec) throw new HttpError(404, `Dukascopy: unsupported symbol "${symbol}"`);
  if (!INTERVAL_BUCKET_SEC[interval]) {
    throw new HttpError(400, `Dukascopy: unsupported interval "${interval}"`);
  }

  const now = new Date();
  const to = opts.to ? new Date(opts.to) : now;
  const from = opts.from ? new Date(opts.from) : new Date(to.getTime() - 7 * 86_400_000);
  const fetchImpl = opts.fetchImpl || fetch;

  const useCache = !opts.fetchImpl;
  const cacheKey = `dukascopy:${spec.instrument}:${interval}:${from.getTime()}:${to.getTime()}`;
  if (useCache) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  const rawBars = [];
  const useHourly = interval === '1h' || interval === '4h' || interval === '1d';

  if (useHourly) {
    let cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    const endMonth = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
    let monthsFetched = 0;
    while (cursor <= endMonth && monthsFetched < 60) {
      const yyyy = cursor.getUTCFullYear();
      const mm0 = String(cursor.getUTCMonth()).padStart(2, '0');
      const monthEpoch = Math.floor(cursor.getTime() / 1000);
      const url = `${DUKASCOPY_BASE_URL}/${spec.instrument}/${yyyy}/${mm0}/BID_candles_hour_1.bi5`;
      const decoded = await fetchBi5Buffer(url, fetchImpl);
      if (decoded) {
        rawBars.push(...parseDukascopyCandles(decoded, monthEpoch, spec.scale));
      }
      cursor = new Date(Date.UTC(yyyy, cursor.getUTCMonth() + 1, 1));
      monthsFetched++;
    }
  } else {
    let cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
    const endDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
    let daysFetched = 0;
    while (cursor <= endDay && daysFetched < 365) {
      const yyyy = cursor.getUTCFullYear();
      const mm0 = String(cursor.getUTCMonth()).padStart(2, '0');
      const dd = String(cursor.getUTCDate()).padStart(2, '0');
      const dayEpoch = Math.floor(cursor.getTime() / 1000);
      const url = `${DUKASCOPY_BASE_URL}/${spec.instrument}/${yyyy}/${mm0}/${dd}/BID_candles_min_1.bi5`;
      const decoded = await fetchBi5Buffer(url, fetchImpl);
      if (decoded) {
        rawBars.push(...parseDukascopyCandles(decoded, dayEpoch, spec.scale));
      }
      cursor = new Date(cursor.getTime() + 86_400_000);
      daysFetched++;
    }
  }

  const fromSec = Math.floor(from.getTime() / 1000);
  const toSec = Math.floor(to.getTime() / 1000);
  const filtered = rawBars.filter((b) => b.time >= fromSec && b.time <= toSec);
  const out = aggregateBars(filtered, INTERVAL_BUCKET_SEC[interval], interval === '1d');

  if (useCache) {
    cacheSet(cacheKey, out, 5 * 60_000);
  }
  return out;
}

export async function getQuote() {
  // Dukascopy serves historical binary archives, not live ticks
  return null;
}
