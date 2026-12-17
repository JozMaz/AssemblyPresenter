import { BOOK_WORDS, ORDINAL_FILLERS } from "./books.js";
import { isPhraseWord, pairHashes, phraseWords } from "./phrases.js";
import { findReferences } from "./references.js";
import { stem, tokenizeWithOffsets } from "./text.js";

const BIBLE_KEYS = ["gdanska", "warszawska"];
const TITLE = /^(temat|tytuł|tytul)\s*:\s*/i;
const SONG = /^pie[śs](?:[ńn]|ni)(?!\p{L})\s*:?\s*/iu;
const SONG_LIST = /^(?:(?:nr\.?\s*)?\d{1,4}\s*[,;]\s*)+(?:nr\.?\s*)?\d{1,4}\.?$/i;
const HEADER_LEAD = new Set(["ew", "ewang", "wg", "wedlug"]);
const HEADER_CHARS = 200;
const BRACKETS = /\[[^\]]*\]/g;
const LEADING_ROMAN = /^(\W*)(III|II|I)(?=[\s.])/;
const ROMAN_DIGITS = { I: "1", II: "2", III: "3" };
const LEADING_NUMBER = /^\W{0,3}\d{1,4}\s*\)?\s*:?\s*/;
const PARAGRAPH_NUMBER = /^\d{1,4}\s*\S/;
const DATE_CODE = /\b(\d{2})-(\d{4})([MEABX]?)\b/;
const DATED = /\b([WR])?\s?(\d{1,2})\.(\d{1,2})\.(\d{4})\b/i;
const YEAR = /\b(19[4-6]\d)\b/;
const SERVICE_DATE = /\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/;
const SOURCE_MAX = 140;
const HEADER_WORDS = 16;
const WINDOW = 32;
const STEP = 16;
const VERSE_SHARE = 0.5;
const COVERAGE_TIE = 1e-9;
const BIBLE_COVERAGE = 0.5;
const LOOSE_BIBLE_COVERAGE = 0.6;
const QUOTE_COVERAGE = 0.45;
const QUOTE_MIN_WORDS = 15;
const NUMBERED_MIN_WORDS = 8;
const SOURCED_COVERAGE = 0.2;
const SOURCED_MIN_PAIRS = 6;
const TITLE_LINE_MAX = 80;
const SONG_LINE_MAX = 80;
const TITLE_LINE_COVERAGE = 0.6;
const REFERENCE_NOTE_WORDS = 40;
const CLUSTER_REACH = 3;
const CLUSTER_SHARE = 0.2;
const PREVIEW = 90;
const SPAN_STEP = 6;
const SPAN_SLACK = 1.5;
const SPAN_EXTRA = 8;
const PROBE = 24;
const YIELD_MS = 15;
const OPENING = /[„"«‚'(\[]+$/u;
const CLOSING = /^[^\s\p{L}\d„«(\[]+/u;

const clean = (text) => text.normalize("NFC").replace(/\s+/g, " ").trim();
const forMatching = (text) => clean(text.replace(BRACKETS, " "));
const pairsOf = (text) => new Set(pairHashes(phraseWords(text)));
const preview = (text) => {
  const plain = clean(text.replace(LEADING_NUMBER, ""));
  return plain.length > PREVIEW ? `${plain.slice(0, PREVIEW).trimEnd()}…` : plain;
};

function shared(a, b) {
  let count = 0;
  for (const hash of a) if (b.has(hash)) count++;
  return count;
}

function placedWords(text) {
  const out = [];
  for (const token of tokenizeWithOffsets(text)) {
    if (!isPhraseWord(token.word)) continue;
    out.push({ word: stem(token.word), at: token.at, end: token.at + token.raw.length });
  }
  return out;
}

function probed(span, textOf) {
  const [fromUnit, fromAt] = span.from;
  const [toUnit, toAt] = span.to;
  return {
    from: span.from,
    to: span.to,
    head: textOf(fromUnit).slice(fromAt, fromAt + PROBE),
    tail: textOf(toUnit).slice(Math.max(0, toAt - PROBE), toAt),
  };
}

const linked = (a, b) => b.j > a.j && b.j - a.j <= SPAN_STEP && b.d > a.d && b.d - a.d <= SPAN_STEP;

function findSpan(docWords, units) {
  const seq = units.flatMap((unit) => placedWords(unit.text).map((word) => ({ ...word, unit: unit.index })));
  const firstAt = new Map();
  for (let d = 0; d + 1 < docWords.length; d++) {
    const pair = `${docWords[d]} ${docWords[d + 1]}`;
    if (!firstAt.has(pair)) firstAt.set(pair, d);
  }
  const hits = [];
  for (let j = 0; j + 1 < seq.length; j++) {
    const d = firstAt.get(`${seq[j].word} ${seq[j + 1].word}`);
    if (d !== undefined) hits.push({ j, d });
  }
  const anchored = hits.filter(
    (hit, i) => (i > 0 && linked(hits[i - 1], hit)) || (i + 1 < hits.length && linked(hit, hits[i + 1])),
  );
  if (anchored.length === 0) return null;
  const reach = docWords.length * SPAN_SLACK + SPAN_EXTRA;
  let best = { lo: 0, hi: 0 };
  let lo = 0;
  for (let hi = 0; hi < anchored.length; hi++) {
    while (anchored[hi].j - anchored[lo].j > reach) lo++;
    if (hi - lo > best.hi - best.lo) best = { lo, hi };
  }
  const chain = inOrder(anchored.slice(best.lo, best.hi + 1));
  const first = chain[0];
  const last = chain[chain.length - 1];
  let start = first.j;
  let docStart = first.d;
  while (start > 0 && docStart > 0 && seq[start - 1].word === docWords[docStart - 1]) {
    start--;
    docStart--;
  }
  let end = last.j + 1;
  let docEnd = last.d + 1;
  while (end + 1 < seq.length && docEnd + 1 < docWords.length && seq[end + 1].word === docWords[docEnd + 1]) {
    end++;
    docEnd++;
  }
  const texts = new Map(units.map((unit) => [unit.index, unit.text]));
  const head = seq[start];
  const tail = seq[end];
  const opening = texts.get(head.unit).slice(0, head.at).match(OPENING)?.[0].length ?? 0;
  const closing = texts.get(tail.unit).slice(tail.end).match(CLOSING)?.[0].length ?? 0;
  return { from: [head.unit, head.at - opening], to: [tail.unit, tail.end + closing] };
}

function inOrder(hits) {
  const tails = [];
  const previous = new Array(hits.length).fill(-1);
  hits.forEach((hit, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (hits[tails[mid]].d < hit.d) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) previous[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const chain = [];
  for (let i = tails[tails.length - 1]; i !== undefined && i >= 0; i = previous[i]) chain.unshift(hits[i]);
  return chain;
}

function headerDistance(header) {
  const first = header.verse;
  const last = Math.max(header.verseEnd ?? first, first);
  return (number) => (number < first ? first - number : number > last ? number - last : 0);
}

const earlier = (a, b) => (a[0] !== b[0] ? a[0] < b[0] : a[1] <= b[1]);

function readHeader(text) {
  const normalized = text.replace(LEADING_ROMAN, (_, lead, roman) => `${lead}${ROMAN_DIGITS[roman]}`);
  const tokens = tokenizeWithOffsets(normalized.slice(0, HEADER_CHARS)).slice(0, HEADER_WORDS);
  if (tokens.length < 3) return null;
  const { refs } = findReferences(tokens.map((token) => token.word));
  const ref = refs[0];
  if (!ref || ref.verse === null || tokens[0].at > 3) return null;
  const lead = tokens.slice(0, ref.from);
  const leads = (token) => ORDINAL_FILLERS.has(token.word) || HEADER_LEAD.has(token.word) || BOOK_WORDS.test(token.word);
  if (!lead.every(leads)) return null;
  const last = tokens[ref.to];
  return {
    book: ref.book,
    chapter: ref.chapter,
    verse: ref.verse,
    verseEnd: ref.verseEnd,
    rest: normalized.slice(last.at + last.raw.length).replace(/^[\s,.;:)(\]]+/, ""),
  };
}

const isMarker = (text) => TITLE.test(text) || (SONG.test(text) && text.length < SONG_LINE_MAX) || !!readHeader(text);

function splitAtMarkers(text) {
  const parts = [];
  for (const line of text.split("\n")) {
    if (parts.length === 0 || isMarker(clean(line))) parts.push(line);
    else parts[parts.length - 1] += ` ${line}`;
  }
  return parts;
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

function translationHint(text) {
  if (/\bubg\b/i.test(text)) return "gdanska";
  if (/\bbw\b/i.test(text)) return "warszawska";
  return null;
}

class DocumentAnalysis {
  constructor(library, paragraphs) {
    this.library = library;
    this.paragraphs = paragraphs
      .flatMap((p, at) => splitAtMarkers(p.text || "").map((text) => ({ at, text: clean(text), style: p.style || "" })))
      .filter((p) => p.text);
    this.used = new Array(this.paragraphs.length).fill(false);
    this.sources = new Set();
    this.items = [];
    this.lastQuote = null;
    this.verseSets = new Map();
    this.chunkSets = new Map();
  }

  chapter(key, book, chapter) {
    const id = `${key}:${book}:${chapter}`;
    if (!this.verseSets.has(id)) {
      const verses = this.library.bibles.get(key)?.[book]?.[chapter - 1] ?? null;
      this.verseSets.set(
        id,
        verses?.map((verse, idx) => ({ number: verse.ID ?? idx + 1, pairs: pairsOf(verse.Text || "") })) ?? null,
      );
    }
    return this.verseSets.get(id);
  }

  versesIn(pairs, verses, distance) {
    const candidates = [];
    for (const verse of verses) {
      if (verse.pairs.size === 0) continue;
      const share = shared(verse.pairs, pairs) / verse.pairs.size;
      if (share >= VERSE_SHARE) candidates.push({ ...verse, share });
    }
    candidates.sort((a, b) => b.share - a.share || distance(a.number) - distance(b.number) || a.number - b.number);
    const hits = [];
    const covered = new Set();
    for (const verse of candidates) {
      let fresh = 0;
      for (const hash of verse.pairs) if (pairs.has(hash) && !covered.has(hash)) fresh++;
      if (distance(verse.number) > 0 && fresh / verse.pairs.size < VERSE_SHARE) continue;
      hits.push(verse.number);
      for (const hash of verse.pairs) if (pairs.has(hash)) covered.add(hash);
    }
    return { hits, coverage: pairs.size ? covered.size / pairs.size : 0 };
  }

  bibleText(pairs, book, chapter, distance = () => 1) {
    let best = null;
    for (const key of BIBLE_KEYS) {
      const verses = this.chapter(key, book, chapter);
      if (!verses) continue;
      const found = this.versesIn(pairs, verses, distance);
      const near = Math.min(...found.hits.map(distance));
      const better =
        !best ||
        found.coverage > best.coverage + COVERAGE_TIE ||
        (found.coverage > best.coverage - COVERAGE_TIE && near < best.near);
      if (better) best = { key, ...found, near };
    }
    return best;
  }

  locateVerses(key, book, chapter, range, hits, texts) {
    const verses = this.library.bibles.get(key)?.[book]?.[chapter - 1] ?? [];
    const numberOf = (idx) => verses[idx].ID ?? idx + 1;
    const indexOf = (number) => verses.findIndex((_, idx) => numberOf(idx) === number);
    const textOf = (idx) => verses[idx].Text || "";
    const lo = indexOf(range.first);
    const hi = indexOf(range.last);
    if (lo < 0 || hi < lo) return null;
    const units = [];
    for (let idx = lo; idx <= hi; idx++) units.push({ index: idx, text: textOf(idx) });
    const found = findSpan(phraseWords(forMatching(texts.join(" "))), units);
    if (found) {
      return { verse: numberOf(found.from[0]), verseEnd: numberOf(found.to[0]), span: probed(found, textOf) };
    }
    const inside = hits.filter((number) => number >= range.first && number <= range.last);
    if (inside.length === 0) return null;
    const from = indexOf(Math.min(...inside));
    const to = indexOf(Math.max(...inside));
    if (from < 0 || to < from) return null;
    const whole = { from: [from, 0], to: [to, textOf(to).length] };
    return { verse: numberOf(from), verseEnd: numberOf(to), span: probed(whole, textOf) };
  }

  passage(at, header) {
    const tally = new Map(BIBLE_KEYS.map((key) => [key, 0]));
    const distance = headerDistance(header);
    const numbers = [];
    const texts = [];
    const take = (text) => {
      const pairs = pairsOf(forMatching(text));
      if (pairs.size < 3) return false;
      const found = this.bibleText(pairs, header.book, header.chapter, distance);
      if (!found || found.coverage < BIBLE_COVERAGE || found.hits.length === 0) return false;
      tally.set(found.key, tally.get(found.key) + found.coverage);
      numbers.push(...found.hits);
      texts.push(text);
      return true;
    };
    this.used[at] = true;
    if (header.rest) take(header.rest);
    let next = at + 1;
    while (next < this.paragraphs.length && !readHeader(this.paragraphs[next].text) && take(this.paragraphs[next].text)) {
      this.used[next] = true;
      next++;
    }
    const known = BIBLE_KEYS.filter((key) => this.chapter(key, header.book, header.chapter));
    if (known.length === 0) {
      this.items.push({ kind: "missing", at, preview: preview(this.paragraphs[at].text), source: "" });
      return;
    }
    const hinted = translationHint(this.paragraphs[at].text);
    const ranked = [...known].sort((a, b) => tally.get(b) - tally.get(a));
    const bible = tally.get(ranked[0]) > 0 ? ranked[0] : hinted && known.includes(hinted) ? hinted : known[0];
    const range = numbers.length ? { first: Math.min(...numbers), last: Math.max(...numbers) } : null;
    const located = range && this.locateVerses(bible, header.book, header.chapter, range, numbers, texts);
    const verse = located?.verse ?? header.verse;
    const verseEnd = located?.verseEnd ?? header.verseEnd ?? header.verse;
    this.items.push({
      kind: "bible",
      at,
      bible,
      book: header.book,
      chapter: header.chapter,
      verse,
      verseEnd: verseEnd > verse ? verseEnd : null,
      optional: false,
      span: located?.span ?? null,
    });
  }

  looseBible(at) {
    const text = forMatching(this.paragraphs[at].text);
    const words = phraseWords(text);
    if (words.length < 6 || !this.library.bibleIndex) return false;
    const chapters = new Map();
    for (let start = 0; start + 4 <= words.length; start += STEP) {
      for (const hit of this.library.bibleIndex.query(words.slice(start, start + WINDOW), { minPairs: 3, limit: 6 })) {
        const [, book, chapter] = hit.key.split(":").map(Number);
        const id = `${book}:${chapter}`;
        chapters.set(id, (chapters.get(id) ?? 0) + hit.pairs);
      }
    }
    const pairs = new Set(pairHashes(words));
    let best = null;
    for (const id of [...chapters.keys()].sort((a, b) => chapters.get(b) - chapters.get(a)).slice(0, 3)) {
      const [book, chapter] = id.split(":").map(Number);
      const found = this.bibleText(pairs, book, chapter + 1);
      if (found && found.hits.length > 0 && (!best || found.coverage > best.coverage)) {
        best = { ...found, book, chapter: chapter + 1 };
      }
    }
    if (!best || best.coverage < LOOSE_BIBLE_COVERAGE) return false;
    const range = { first: Math.min(...best.hits), last: Math.max(...best.hits) };
    const located = this.locateVerses(best.key, best.book, best.chapter, range, best.hits, [this.paragraphs[at].text]);
    if (!located) return false;
    this.used[at] = true;
    this.items.push({
      kind: "bible",
      at,
      bible: best.key,
      book: best.book,
      chapter: best.chapter,
      verse: located.verse,
      verseEnd: located.verseEnd > located.verse ? located.verseEnd : null,
      optional: false,
      span: located.span,
    });
    return true;
  }

  chunkPairs(date, idx) {
    const id = `${date}:${idx}`;
    if (!this.chunkSets.has(id)) {
      this.chunkSets.set(id, pairsOf(this.library.sermons.get(date)?.chunks[idx]?.text ?? ""));
    }
    return this.chunkSets.get(id);
  }

  sourceDates(text) {
    if (text.length > SOURCE_MAX) return null;
    const dates = [...this.library.sermons.keys()];
    const code = text.match(DATE_CODE);
    if (code) {
      const prefix = `${code[1]}-${code[2]}`;
      return dates.filter((date) => date.startsWith(prefix) && (!code[3] || date.endsWith(code[3])));
    }
    const dated = text.match(DATED);
    if (dated) {
      const prefix = `${dated[4].slice(2)}-${dated[3].padStart(2, "0")}${dated[2].padStart(2, "0")}`;
      const part = dated[1]?.toUpperCase() === "W" ? "E" : dated[1]?.toUpperCase() === "R" ? "M" : "";
      const all = dates.filter((date) => date.startsWith(prefix));
      const exact = all.filter((date) => part && date.endsWith(part));
      return exact.length ? exact : all;
    }
    if (!this.library.titleIndex) return null;
    const year = text.match(YEAR);
    if (!year) {
      if (text.length > TITLE_LINE_MAX) return null;
      return this.library.titleIndex
        .query(phraseWords(text), { minPairs: 2, limit: 8 })
        .filter((hit) => hit.coverage >= TITLE_LINE_COVERAGE)
        .map((hit) => hit.key);
    }
    const words = phraseWords(text.replace(YEAR, " ").replace(/\brok\w*/gi, " "));
    if (words.length < 2) return null;
    const yy = year[1].slice(2);
    return this.library.titleIndex
      .query(words, { minPairs: 1, limit: 8 })
      .map((hit) => hit.key)
      .filter((date) => date.startsWith(`${yy}-`));
  }

  sourceAfter(at) {
    for (let next = at + 1; next < Math.min(this.paragraphs.length, at + 8); next++) {
      if (this.used[next] && !this.sources.has(next)) continue;
      const text = this.paragraphs[next].text;
      if (isMarker(text)) return null;
      const dates = this.sourceDates(text);
      if (dates?.length) return { at: next, dates: new Set(dates) };
    }
    return null;
  }

  citesBible(text) {
    const tokens = tokenizeWithOffsets(text);
    return findReferences(tokens.map((token) => token.word)).refs.some((ref) => ref.verse !== null);
  }

  quote(at) {
    const raw = this.paragraphs[at].text;
    const text = forMatching(raw.replace(LEADING_NUMBER, ""));
    const words = phraseWords(text);
    const minWords = PARAGRAPH_NUMBER.test(raw) ? NUMBERED_MIN_WORDS : QUOTE_MIN_WORDS;
    if (words.length < minWords || !this.library.sermonIndex) return null;
    if (words.length < REFERENCE_NOTE_WORDS && this.citesBible(text)) return null;
    const pairs = new Set(pairHashes(words));
    const byDate = new Map();
    for (let start = 0; start + 6 <= words.length; start += STEP) {
      for (const hit of this.library.sermonIndex.query(words.slice(start, start + WINDOW), { minPairs: 3, limit: 10 })) {
        const split = hit.key.lastIndexOf(":");
        const date = hit.key.slice(0, split);
        const idx = Number(hit.key.slice(split + 1));
        const chunks = byDate.get(date) ?? new Map();
        chunks.set(idx, (chunks.get(idx) ?? 0) + hit.pairs);
        byDate.set(date, chunks);
      }
    }
    const source = this.sourceAfter(at);
    const score = (date) => [...byDate.get(date).values()].reduce((sum, value) => sum + value, 0);
    const candidates = [...byDate.keys()].sort((a, b) => score(b) - score(a)).slice(0, 4);
    if (source) for (const date of source.dates) if (byDate.has(date) && !candidates.includes(date)) candidates.push(date);
    let best = null;
    for (const date of candidates) {
      const common = new Map();
      for (const idx of byDate.get(date).keys()) common.set(idx, shared(this.chunkPairs(date, idx), pairs));
      const peak = [...common.keys()].reduce((top, idx) => (common.get(idx) > common.get(top) ? idx : top));
      const floor = Math.max(3, common.get(peak) * CLUSTER_SHARE);
      const cluster = [...common.keys()].filter(
        (idx) => Math.abs(idx - peak) <= CLUSTER_REACH && common.get(idx) >= floor,
      );
      const covered = new Set();
      for (const idx of cluster) for (const hash of this.chunkPairs(date, idx)) if (pairs.has(hash)) covered.add(hash);
      const sourced = !!source?.dates.has(date);
      const coverage = covered.size / pairs.size;
      const rank = coverage + (sourced ? 0.1 : 0);
      const enough = sourced
        ? coverage >= SOURCED_COVERAGE && covered.size >= SOURCED_MIN_PAIRS
        : coverage >= QUOTE_COVERAGE;
      if (!enough) continue;
      if (!best || rank > best.rank) best = { date, rank, from: Math.min(...cluster), to: Math.max(...cluster) };
    }
    if (!best) return null;
    const chunks = this.library.sermons.get(best.date).chunks;
    const units = [];
    for (let idx = Math.max(0, best.from - 1); idx <= Math.min(chunks.length - 1, best.to + 1); idx++) {
      units.push({ index: idx, text: chunks[idx].text });
    }
    const span = findSpan(words, units) ?? { from: [best.from, 0], to: [best.to, chunks[best.to].text.length] };
    return { date: best.date, from: span.from[0], to: span.to[0], span, source };
  }

  sermonSpan(date, span) {
    const chunks = this.library.sermons.get(date).chunks;
    return probed(span, (idx) => chunks[idx].text);
  }

  addQuote(at, found) {
    const sermon = this.library.sermons.get(found.date);
    const previous = this.items[this.items.length - 1];
    const adjacent =
      !!previous &&
      previous === this.lastQuote?.item &&
      previous.date === found.date &&
      this.lastQuote.at === at - 1 &&
      found.from >= previous.chunk - 1 &&
      found.from <= previous.chunkEnd + 3;
    this.used[at] = true;
    if (found.source?.dates.has(found.date)) {
      this.used[found.source.at] = true;
      this.sources.add(found.source.at);
    }
    if (adjacent) {
      if (earlier(found.span.from, previous.span.from)) previous.span.from = found.span.from;
      if (earlier(previous.span.to, found.span.to)) previous.span.to = found.span.to;
      previous.chunk = previous.span.from[0];
      previous.chunkEnd = previous.span.to[0];
      previous.pnum = sermon.chunks[previous.chunk].pnum;
      previous.pnumEnd = sermon.chunks[previous.chunkEnd].pnum;
      this.lastQuote = { item: previous, at };
      return;
    }
    const item = {
      kind: "sermon",
      at,
      date: found.date,
      title: sermon.title,
      location: sermon.location ?? "",
      chunk: found.from,
      chunkEnd: found.to,
      pnum: sermon.chunks[found.from].pnum,
      pnumEnd: sermon.chunks[found.to].pnum,
      preview: preview(this.paragraphs[at].text),
      span: { from: found.span.from, to: found.span.to },
    };
    this.items.push(item);
    this.lastQuote = { item, at };
  }

  missingQuote(at) {
    const { text, style } = this.paragraphs[at];
    const quoteStyle = /cyt|quot/i.test(style);
    const numbered = (idx) => PARAGRAPH_NUMBER.test(this.paragraphs[idx].text) && this.paragraphs[idx].text.length >= 100;
    if (!quoteStyle && !numbered(at)) return;
    let end = at;
    while (end + 1 < this.paragraphs.length && !this.used[end + 1] && numbered(end + 1) && !this.quote(end + 1)) end++;
    const next = end + 1;
    const line = next < this.paragraphs.length && !this.used[next] ? this.paragraphs[next].text : "";
    const isSource = line.length > 0 && line.length <= SOURCE_MAX && !line.startsWith("*") && !isMarker(line);
    if (!isSource && !quoteStyle) return;
    for (let idx = at; idx <= end; idx++) this.used[idx] = true;
    if (isSource) this.used[next] = true;
    this.items.push({ kind: "missing", at, preview: preview(text), source: isSource ? line : "" });
  }

  song(at) {
    this.used[at] = true;
    let title = this.paragraphs[at].text.replace(SONG, "").trim();
    if (!title) {
      const next = at + 1;
      const line = next < this.paragraphs.length && !this.used[next] ? this.paragraphs[next].text : "";
      if (!line || isMarker(line)) return;
      title = line;
      this.used[next] = true;
    }
    const titles = SONG_LIST.test(title) ? title.split(/[,;]/) : [title];
    for (const each of titles) {
      this.items.push({ kind: "song", at, title: each.trim().replace(/[.\s]+$/, "") });
    }
  }

  noteReferences() {
    const taken = new Set(
      this.items.filter((item) => item.kind === "bible").map((item) => `${item.book}:${item.chapter}:${item.verse}`),
    );
    this.paragraphs.forEach((paragraph, at) => {
      if (this.used[at]) return;
      const text = paragraph.text.replace(/\b(III|II|I)(?=\s+\p{Lu})/gu, (roman) => ROMAN_DIGITS[roman]);
      const tokens = tokenizeWithOffsets(text);
      for (const ref of findReferences(tokens.map((token) => token.word)).refs) {
        if (ref.verse === null) continue;
        const id = `${ref.book}:${ref.chapter}:${ref.verse}`;
        const bible = BIBLE_KEYS.find((key) => this.chapter(key, ref.book, ref.chapter));
        if (taken.has(id) || !bible) continue;
        taken.add(id);
        this.items.push({
          kind: "bible",
          at,
          bible,
          book: ref.book,
          chapter: ref.chapter,
          verse: ref.verse,
          verseEnd: ref.verseEnd && ref.verseEnd > ref.verse ? ref.verseEnd : null,
          optional: true,
          span: null,
        });
      }
    });
  }

  async analyse() {
    let title = "";
    let turn = Date.now();
    let serviceDate = "";
    this.paragraphs.slice(0, 6).forEach(({ text }) => {
      const found = text.match(SERVICE_DATE);
      if (found && !serviceDate) serviceDate = `${found[1]}.${found[2]}.${found[3]}`;
    });
    for (let at = 0; at < this.paragraphs.length; at++) {
      if (Date.now() - turn > YIELD_MS) {
        await nextTurn();
        turn = Date.now();
      }
      if (this.used[at]) continue;
      const { text } = this.paragraphs[at];
      if (TITLE.test(text)) {
        title ||= text.replace(TITLE, "").replace(/[.\s]+$/, "");
        this.used[at] = true;
        continue;
      }
      const header = readHeader(text);
      if (header) {
        this.passage(at, header);
        continue;
      }
      if (SONG.test(text) && text.length < SONG_LINE_MAX) {
        this.song(at);
        continue;
      }
      if (this.looseBible(at)) continue;
      const found = this.quote(at);
      if (found) {
        this.addQuote(at, found);
        continue;
      }
      this.missingQuote(at);
    }
    this.noteReferences();
    const notes = this.used.filter((used) => !used).length;
    this.items.sort((a, b) => a.at - b.at);
    return {
      title,
      date: serviceDate,
      notes,
      items: this.items.map((item) => ({
        ...item,
        at: this.paragraphs[item.at].at,
        ...(item.kind === "sermon" ? { span: this.sermonSpan(item.date, item.span) } : {}),
      })),
    };
  }
}

export async function analyseDocument(library, paragraphs) {
  return new DocumentAnalysis(library, paragraphs).analyse();
}
