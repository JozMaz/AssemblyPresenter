import { stem, tokenize } from "./text.js";

const DOC_BITS = 2 ** 21;
const MAX_QUERY = 31;

function hashPair(a, b) {
  let h = 0x811c9dc5;
  const text = a + " " + b;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const PUNCTUATION = new Set([":", ",", "-", "–"]);

export function isPhraseWord(word) {
  if (PUNCTUATION.has(word)) return false;
  return word.length > 1 || /[a-z0-9]/.test(word);
}

export function phraseWords(text) {
  const out = [];
  for (const word of tokenize(text)) if (isPhraseWord(word)) out.push(stem(word));
  return out;
}

export function pairHashes(words) {
  const out = new Uint32Array(Math.max(0, words.length - 1));
  for (let i = 0; i + 1 < words.length; i++) out[i] = hashPair(words[i], words[i + 1]);
  return out;
}

const SPAN_GAP = 3;

function longestRun(mask) {
  let best = 0;
  let bestStart = 0;
  let run = 0;
  for (let bit = 0; bit < MAX_QUERY; bit++) {
    if (mask & (1 << bit)) {
      run++;
      if (run > best) {
        best = run;
        bestStart = bit - run + 1;
      }
    } else {
      run = 0;
    }
  }
  return { run: best, start: bestStart };
}

function matchSpan(mask, start, run) {
  let first = start;
  let last = start + run - 1;
  for (let bit = first - 1; bit >= 0 && first - bit <= SPAN_GAP; bit--) {
    if (mask & (1 << bit)) first = bit;
  }
  for (let bit = last + 1; bit < MAX_QUERY && bit - last <= SPAN_GAP; bit++) {
    if (mask & (1 << bit)) last = bit;
  }
  return { first, last };
}

function popcount(mask) {
  let n = 0;
  while (mask) {
    mask &= mask - 1;
    n++;
  }
  return n;
}

export class PhraseIndex {
  constructor() {
    this.keys = [];
    this.lengths = [];
    this.pending = new Float64Array(1 << 20);
    this.pendingCount = 0;
  }

  get size() {
    return this.keys.length;
  }

  add(key, words) {
    const doc = this.keys.length;
    if (doc >= DOC_BITS) throw new Error("PhraseIndex is full");
    const hashes = pairHashes(words);
    const seen = new Set(hashes);
    this.keys.push(key);
    this.lengths.push(hashes.length);
    if (this.pendingCount + seen.size > this.pending.length) {
      const grown = new Float64Array(Math.max(this.pending.length * 2, this.pendingCount + seen.size));
      grown.set(this.pending.subarray(0, this.pendingCount));
      this.pending = grown;
    }
    for (const hash of seen) this.pending[this.pendingCount++] = hash * DOC_BITS + doc;
    return doc;
  }

  build() {
    const sorted = this.pending.subarray(0, this.pendingCount).sort();
    const hashes = [];
    const offsets = [];
    const docs = new Int32Array(sorted.length);
    let previous = -1;
    for (let i = 0; i < sorted.length; i++) {
      const value = sorted[i];
      const hash = Math.floor(value / DOC_BITS);
      docs[i] = value - hash * DOC_BITS;
      if (hash !== previous) {
        hashes.push(hash);
        offsets.push(i);
        previous = hash;
      }
    }
    offsets.push(sorted.length);
    this.hashes = Uint32Array.from(hashes);
    this.offsets = Int32Array.from(offsets);
    this.docs = docs;
    this.docLengths = Int32Array.from(this.lengths);
    this.lengths = null;
    this.pending = null;
    this.masks = new Uint32Array(this.docLengths.length);
    this.weights = new Float32Array(this.docLengths.length);
  }

  postings(hash) {
    let lo = 0;
    let hi = this.hashes.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const value = this.hashes[mid];
      if (value === hash) return [this.offsets[mid], this.offsets[mid + 1]];
      if (value < hash) lo = mid + 1;
      else hi = mid - 1;
    }
    return null;
  }

  query(words, { maxDf = 4000, minPairs = 2, limit = 12, boost = null } = {}) {
    const tail = words.slice(-(MAX_QUERY + 1));
    const offset = words.length - tail.length;
    const hashes = pairHashes(tail);
    const total = this.docLengths.length;
    const touched = [];
    for (let q = 0; q < hashes.length; q++) {
      const range = this.postings(hashes[q]);
      if (!range) continue;
      const df = range[1] - range[0];
      if (df > maxDf) continue;
      const weight = Math.log(total / df);
      for (let i = range[0]; i < range[1]; i++) {
        const doc = this.docs[i];
        if (this.masks[doc] === 0) touched.push(doc);
        this.masks[doc] |= 1 << q;
        this.weights[doc] += weight;
      }
    }
    const results = [];
    for (const doc of touched) {
      const mask = this.masks[doc];
      const pairs = popcount(mask);
      if (pairs >= minPairs) {
        const { run, start } = longestRun(mask);
        const { first, last } = matchSpan(mask, start, run);
        const lastBit = 31 - Math.clz32(mask);
        const weight = this.weights[doc] * (boost ? boost(this.keys[doc]) : 1);
        results.push({
          key: this.keys[doc],
          pairs,
          run,
          weight,
          coverage: pairs / Math.max(1, this.docLengths[doc]),
          recency: hashes.length - 1 - lastBit,
          from: offset + first,
          to: offset + last + 1,
        });
      }
      this.masks[doc] = 0;
      this.weights[doc] = 0;
    }
    results.sort((a, b) => b.run - a.run || b.weight - a.weight);
    return results.slice(0, limit);
  }
}
