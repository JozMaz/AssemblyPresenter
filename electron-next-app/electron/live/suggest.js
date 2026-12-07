import { BOOK_LABELS } from "./books.js";
import { findBareReferences, findReferences } from "./references.js";
import { stem } from "./text.js";

const REF_WINDOW = 40;
const PHRASE_WINDOW = 32;
const CONTEXT_MS = 4 * 60 * 1000;
const MAX_ITEMS = 40;
const HEARD_WORDS = 14;
const TITLE_WINDOW = 20;
const SERMON_CONTEXT_MS = 15 * 60 * 1000;
const REOFFER_MS = 2 * 60 * 1000;
const RECENT_MS = 90 * 1000;
const CHECK_MS = 8000;
const RECHECK_MS = 60 * 1000;

const isWord = (word) => /[a-z0-9]/.test(word);

function heardText(words, from, to) {
  return words
    .slice(Math.max(0, from), to + 1)
    .map((w) => w.raw)
    .join(" ")
    .replace(/\s+([,:.;!?])/g, "$1");
}

function acceptBibleQuote(best, second) {
  if (!best) return false;
  const strong =
    (best.pairs >= 4 && best.run >= 3 && best.weight >= 28) ||
    (best.pairs >= 3 && best.run >= 3 && best.weight >= 24 && best.coverage >= 0.2) ||
    (best.pairs >= 3 && best.coverage >= 0.6);
  if (!strong) return false;
  if (!second) return true;
  return best.weight >= second.weight * 1.3 || best.run > second.run + 1 || best.boosted;
}

function strongQuote(best) {
  return best.boosted || best.weight >= 55 || best.run >= 6;
}

function acceptSermonQuote(best, second) {
  if (!best) return false;
  if (best.pairs < 5 || best.run < 4 || best.weight < 40) return false;
  if (!second || second.date === best.date) return true;
  return best.weight >= second.weight * 1.25 || best.run > second.run + 1;
}

export class Suggester {
  constructor(library, { preferredBible = "gdanska" } = {}) {
    this.library = library;
    this.preferredBible = preferredBible;
    this.items = new Map();
    this.startKeys = new Map();
    this.context = null;
    this.sermonContext = null;
    this.checks = new Map();
    this.checked = new Map();
    this.dirty = false;
  }

  activeSermon(audioMs) {
    const context = this.sermonContext;
    if (!context || audioMs == null) return context;
    return audioMs - context.at <= SERMON_CONTEXT_MS ? context : null;
  }

  touch(id, item) {
    const previous = this.items.get(id);
    const now = Date.now();
    if (previous) {
      const same =
        previous.heard === item.heard && previous.verseEnd === item.verseEnd && previous.via === item.via;
      if (same && now - previous.seen < 1500) return;
      Object.assign(previous, item, { seen: now, first: previous.first });
    } else {
      this.items.set(id, { ...item, id, seen: now, first: now });
      if (this.items.size > MAX_ITEMS) {
        const oldest = [...this.items.values()].sort((a, b) => a.seen - b.seen)[0];
        this.items.delete(oldest.id);
      }
    }
    this.dirty = true;
  }

  verseItem(book, chapter, verseNumber, verseEnd, via, heard, at) {
    const verseIdx = this.library.verseIndex(book, chapter, verseNumber, this.preferredBible);
    if (verseIdx < 0) return null;
    const verses = this.library.chapterVerses(book, chapter, this.preferredBible);
    const text = verseNumber === null ? "" : verses[verseIdx]?.Text ?? "";
    return {
      kind: "bible",
      via,
      book,
      chapter,
      verse: verseNumber,
      verseEnd: verseEnd && verseNumber !== null && verseEnd > verseNumber ? verseEnd : null,
      verseIdx,
      text,
      heard,
      at,
    };
  }

  offerReference(book, chapter, verse, verseEnd, via, startMs, heard, audioEnd) {
    const item = this.verseItem(book, chapter, verse, verseEnd, via, heard, startMs);
    if (!item) return;
    item.audioEnd = audioEnd;
    const id = `bible:${book}:${chapter}:${verse ?? "-"}`;
    const startKey = startMs === null ? null : `${via}:${startMs}`;
    if (startKey) {
      const earlier = this.startKeys.get(startKey);
      if (earlier && earlier !== id) {
        const stale = this.items.get(earlier);
        if (stale && stale.at === startMs) this.items.delete(earlier);
      }
      this.startKeys.set(startKey, id);
    }
    this.touch(id, item);
    this.context = { book, chapter, at: startMs ?? 0 };
  }

  update(words) {
    this.matchReferences(words.slice(-REF_WINDOW));
    this.matchQuotes(words.slice(-PHRASE_WINDOW));
    const changed = this.dirty;
    this.dirty = false;
    return changed;
  }

  matchReferences(recent) {
    const plain = recent.map((w) => w.word);
    const { refs } = findReferences(plain);
    const covered = [];
    for (const ref of refs) {
      covered.push([ref.from, ref.to]);
      this.offerReference(
        ref.book,
        ref.chapter - 1,
        ref.verse,
        ref.verseEnd,
        "reference",
        recent[ref.from]?.start ?? null,
        heardText(recent, ref.from, ref.to),
        recent[ref.to]?.end ?? null,
      );
    }
    if (!this.context) return;
    for (const bare of findBareReferences(plain)) {
      if (covered.some(([a, b]) => bare.from <= b && bare.to >= a)) continue;
      const startMs = recent[bare.from]?.start ?? null;
      if (startMs === null || startMs <= this.context.at) continue;
      if (startMs - this.context.at > CONTEXT_MS) continue;
      const chapter = bare.chapter !== null ? bare.chapter - 1 : this.context.chapter;
      this.offerReference(
        this.context.book,
        chapter,
        bare.verse,
        bare.verseEnd ?? null,
        "context",
        startMs,
        heardText(recent, bare.from, bare.to),
        recent[bare.to]?.end ?? null,
      );
    }
  }

  matchQuotes(recent) {
    const usable = recent.filter((w) => isWord(w.word));
    if (usable.length < 4) return;
    const stems = usable.map((w) => stem(w.word));
    const heard = heardText(usable, usable.length - HEARD_WORDS, usable.length - 1);
    const at = usable[0]?.start ?? null;
    const audioEnd = usable[usable.length - 1]?.end ?? null;
    this.matchTitle(stems, audioEnd);
    const bibleRun = this.matchBibleQuote(stems, heard, at, audioEnd);
    this.matchSermonQuote(stems, heard, at, audioEnd, bibleRun);
  }

  matchTitle(stems, audioEnd) {
    const index = this.library.titleIndex;
    if (!index) return;
    const hits = index.query(stems.slice(-TITLE_WINDOW), { maxDf: 400, minPairs: 3, limit: 4 });
    const best = hits.find((hit) => hit.run >= 3 && hit.coverage >= 0.7);
    if (!best) return;
    const sermon = this.library.sermons.get(best.key);
    this.sermonContext = { date: best.key, title: sermon?.title ?? best.key, at: audioEnd ?? 0 };
  }

  matchBibleQuote(stems, heard, at, audioEnd) {
    const index = this.library.bibleIndex;
    if (!index) return 0;
    const context = this.context;
    const boost = context
      ? (key) => {
          const [, book, chapter] = key.split(":");
          return Number(book) === context.book && Number(chapter) === context.chapter ? 1.6 : 1;
        }
      : null;
    const grouped = new Map();
    for (const hit of index.query(stems, { maxDf: 3000, minPairs: 2, limit: 24, boost })) {
      const [, book, chapter, verseIdx] = hit.key.split(":").map(Number);
      const id = `${book}:${chapter}:${verseIdx}`;
      const boosted = context && book === context.book && chapter === context.chapter;
      const current = grouped.get(id);
      if (!current || hit.weight > current.weight) {
        grouped.set(id, { ...hit, book, chapter, verseIdx, boosted, translation: hit.key.split(":")[0] });
      }
    }
    const ranked = [...grouped.values()].sort((a, b) => b.run - a.run || b.weight - a.weight);
    const [best, second] = ranked;
    if (!acceptBibleQuote(best, second)) return 0;
    const verses = this.library.chapterVerses(best.book, best.chapter, this.preferredBible);
    const verse = verses?.[best.verseIdx];
    const verseNumber = verse?.ID ?? best.verseIdx + 1;
    const id = `bible:${best.book}:${best.chapter}:${verseNumber}`;
    const quote = {
      kind: "bible",
      via: "quote",
      book: best.book,
      chapter: best.chapter,
      verse: verseNumber,
      verseEnd: null,
      verseIdx: best.verseIdx,
      text: verse?.Text ?? this.library.verseText(best.translation, best.book, best.chapter, best.verseIdx),
      heard,
      at,
      audioEnd,
      score: Math.round(best.weight),
    };
    if (strongQuote(best) || this.items.has(id)) this.offerQuote(id, quote);
    else if (!this.checks.has(id) && Date.now() - (this.checked.get(id) ?? 0) > RECHECK_MS) {
      this.checks.set(id, { id, quote, created: Date.now() });
    }
    return best.run;
  }

  offerQuote(id, quote) {
    this.checks.delete(id);
    this.touch(id, quote);
    this.context = { book: quote.book, chapter: quote.chapter, at: quote.at ?? 0 };
  }

  takeChecks() {
    const now = Date.now();
    const fresh = [...this.checks.values()].filter((check) => now - check.created < CHECK_MS);
    this.checks.clear();
    for (const check of fresh) this.checked.set(check.id, now);
    return fresh;
  }

  acceptChecks(checks) {
    for (const check of checks) this.offerQuote(check.id, check.quote);
  }

  matchSermonQuote(stems, heard, at, audioEnd, bibleRun) {
    const index = this.library.sermonIndex;
    if (!index) return;
    const sermon = this.activeSermon(audioEnd);
    const prefix = sermon ? `${sermon.date}:` : null;
    const boost = prefix ? (key) => (key.startsWith(prefix) ? 1.5 : 1) : null;
    const hits = index.query(stems, { maxDf: 6000, minPairs: 4, limit: 24, boost }).map((hit) => {
      const split = hit.key.lastIndexOf(":");
      return { ...hit, date: hit.key.slice(0, split), chunkIdx: Number(hit.key.slice(split + 1)) };
    });
    hits.sort((a, b) => b.run - a.run || b.weight - a.weight || a.chunkIdx - b.chunkIdx);
    const best = hits[0];
    const second = hits.find((hit) => hit.date !== best?.date);
    if (!acceptSermonQuote(best, second)) return;
    if (bibleRun > 0 && best.run <= bibleRun + 2) return;
    const chunk = this.library.sermonChunk(best.date, best.chunkIdx);
    if (!chunk) return;
    this.touch(`sermon:${best.date}:${best.chunkIdx}`, {
      kind: "sermon",
      via: "quote",
      date: best.date,
      chunkIdx: best.chunkIdx,
      pnum: chunk.pnum,
      title: chunk.title,
      text: chunk.text,
      heard,
      at,
      audioEnd,
      score: Math.round(best.weight),
    });
  }

  addMeaning(matches, { at, audioEnd, heard }) {
    for (const match of matches) {
      const id =
        match.kind === "sermon"
          ? `sermon:${match.date}:${match.chunkIdx}`
          : `bible:${match.book}:${match.chapter}:${match.verse}`;
      const existing = this.items.get(id);
      if (existing) {
        if (Date.now() - existing.seen > REOFFER_MS) {
          existing.seen = Date.now();
          this.dirty = true;
        }
        continue;
      }
      const shared = {
        via: "meaning",
        heard: heard || match.evidence,
        at,
        audioEnd,
        score: Math.round(match.confidence * 100),
      };
      if (match.kind === "sermon") {
        this.touch(id, {
          kind: "sermon",
          date: match.date,
          chunkIdx: match.chunkIdx,
          pnum: match.pnum,
          title: match.title,
          text: match.text,
          ...shared,
        });
      } else {
        const verses = this.library.chapterVerses(match.book, match.chapter, this.preferredBible);
        this.touch(id, {
          kind: "bible",
          book: match.book,
          chapter: match.chapter,
          verse: match.verse,
          verseEnd: null,
          verseIdx: match.verseIdx,
          text: verses?.[match.verseIdx]?.Text ?? "",
          ...shared,
        });
      }
    }
  }

  recentOffers(windowMs = RECENT_MS, limit = 6) {
    const now = Date.now();
    return this.list()
      .filter((item) => now - item.seen < windowMs)
      .slice(0, limit)
      .map((item) =>
        item.kind === "bible"
          ? `${BOOK_LABELS[item.book]} ${item.chapter + 1}${item.verse ? `:${item.verse}` : ""}`
          : `${item.date} „${item.title}” ¶${item.pnum}`,
      );
  }

  list() {
    return [...this.items.values()].sort((a, b) => b.seen - a.seen);
  }

  clear() {
    this.items.clear();
    this.startKeys.clear();
    this.context = null;
    this.sermonContext = null;
    this.checks.clear();
    this.dirty = true;
  }
}
