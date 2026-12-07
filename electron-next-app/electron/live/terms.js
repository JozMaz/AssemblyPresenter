const DOC_BITS = 2 ** 21;

function hashTerm(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export class TermIndex {
  constructor() {
    this.keys = [];
    this.lengths = [];
    this.pending = new Float64Array(1 << 20);
    this.pendingCount = 0;
  }

  get size() {
    return this.keys.length;
  }

  add(key, stems) {
    const doc = this.keys.length;
    const unique = new Set(stems.map(hashTerm));
    this.keys.push(key);
    this.lengths.push(unique.size);
    if (this.pendingCount + unique.size > this.pending.length) {
      const grown = new Float64Array(Math.max(this.pending.length * 2, this.pendingCount + unique.size));
      grown.set(this.pending.subarray(0, this.pendingCount));
      this.pending = grown;
    }
    for (const hash of unique) this.pending[this.pendingCount++] = hash * DOC_BITS + doc;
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
    const lengths = Float32Array.from(this.lengths);
    this.norms = lengths.map((length) => 1 / Math.sqrt(Math.max(8, length)));
    this.lengths = null;
    this.pending = null;
    this.scores = new Float32Array(this.keys.length);
    this.hits = new Uint8Array(this.keys.length);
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

  query(stems, { maxShare = 0.04, limit = 10, minHits = 3, filter = null } = {}) {
    const total = this.keys.length;
    const maxDf = Math.max(20, Math.floor(total * maxShare));
    const touched = [];
    let available = 0;
    for (const hash of new Set(stems.map(hashTerm))) {
      const range = this.postings(hash);
      if (!range) continue;
      const df = range[1] - range[0];
      if (df > maxDf) continue;
      const idf = Math.log(1 + total / df);
      available += idf;
      for (let i = range[0]; i < range[1]; i++) {
        const doc = this.docs[i];
        if (this.hits[doc] === 0) touched.push(doc);
        if (this.hits[doc] < 255) this.hits[doc]++;
        this.scores[doc] += idf;
      }
    }
    const results = [];
    for (const doc of touched) {
      if (this.hits[doc] >= minHits && (!filter || filter(this.keys[doc]))) {
        results.push({
          key: this.keys[doc],
          hits: this.hits[doc],
          raw: this.scores[doc],
          score: this.scores[doc] * this.norms[doc],
          share: available > 0 ? this.scores[doc] / available : 0,
        });
      }
      this.hits[doc] = 0;
      this.scores[doc] = 0;
    }
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }
}
