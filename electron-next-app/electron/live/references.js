import {
  BOOK_ALIASES,
  BOOK_WORDS,
  ORDINAL_FILLERS,
  SINGLE_CHAPTER_BOOKS,
} from "./books.js";
import { mergeNumbers, romanNumber } from "./numbers.js";

const CHAPTER_WORD = /^rozdz/;
const VERSE_WORD = /^(wers|wiersz)/;
const RANGE_WORDS = new Set(["do", "-", "–"]);
const SEPARATORS = new Set([":", ","]);
const GAP_WORDS = new Set(["w", "we", "i", "a", "oraz", "z", "ze", "od", "ten", "tym", "ta", "tej"]);

const matchesWord = (part, word) =>
  part.exact ? word === part.exact : word.startsWith(part.prefix);

function matchPattern(tokens, at, pattern) {
  if (at + pattern.length > tokens.length) return false;
  for (let k = 0; k < pattern.length; k++) {
    const token = tokens[at + k];
    if (token.num !== undefined || !matchesWord(pattern[k], token.word)) return false;
  }
  return true;
}

function ordinalBefore(tokens, at, max) {
  let k = at - 1;
  let skipped = 0;
  while (k >= 0 && skipped <= 3) {
    const token = tokens[k];
    if (token.num !== undefined) {
      return token.num >= 1 && token.num <= max ? { value: token.num, at: k } : null;
    }
    const roman = token.word.length > 1 ? romanNumber(token.word) : null;
    if (roman !== null && roman <= max) return { value: roman, at: k };
    if (!ORDINAL_FILLERS.has(token.word)) return null;
    k--;
    skipped++;
  }
  return null;
}

function hasBookWordBefore(tokens, at) {
  for (let k = at - 1; k >= Math.max(0, at - 2); k--) {
    if (BOOK_WORDS.test(tokens[k].word)) return true;
  }
  return false;
}

export function findBookMentions(tokens) {
  const mentions = [];
  let i = 0;
  while (i < tokens.length) {
    let found = null;
    for (const entry of BOOK_ALIASES) {
      for (const pattern of entry.aliases) {
        if (!matchPattern(tokens, i, pattern)) continue;
        if (entry.series) {
          const ordinal = ordinalBefore(tokens, i, entry.series.length);
          if (!ordinal) continue;
          found = {
            book: entry.series[ordinal.value - 1],
            from: ordinal.at,
            to: i + pattern.length - 1,
          };
        } else {
          if (entry.needsBookWord && !hasBookWordBefore(tokens, i)) continue;
          found = { book: entry.book, from: i, to: i + pattern.length - 1 };
        }
        break;
      }
      if (found) break;
    }
    if (found) {
      const previous = mentions[mentions.length - 1];
      const authorOfPrevious =
        previous && found.book === 42 && found.from - previous.to <= 2;
      if (authorOfPrevious) previous.to = found.to;
      else mentions.push(found);
      i = found.to + 1;
    } else {
      i++;
    }
  }
  return mentions;
}

function labelAfter(tokens, k) {
  const next = tokens[k + 1];
  if (!next || next.num !== undefined) return null;
  const following = tokens[k + 3];
  const numberOwnsNextLabel =
    following && (CHAPTER_WORD.test(following.word) || VERSE_WORD.test(following.word));
  if (tokens[k + 2]?.num !== undefined && !numberOwnsNextLabel) return null;
  if (CHAPTER_WORD.test(next.word)) return "chapter";
  if (VERSE_WORD.test(next.word)) return "verse";
  return null;
}

function readNumbersAfter(tokens, from, limit) {
  const found = { chapter: null, verse: null, verseEnd: null, loose: [], end: from - 1 };
  let expect = null;
  let rangeNext = false;
  let gap = 0;
  for (let k = from; k < limit; k++) {
    const token = tokens[k];
    if (token.num !== undefined) {
      const next = labelAfter(tokens, k);
      if (rangeNext && (found.verse !== null || found.loose.length > 1)) {
        found.verseEnd = token.num;
        rangeNext = false;
      } else if (expect === "chapter" || next === "chapter") {
        found.chapter = token.num;
      } else if (expect === "verse" || next === "verse") {
        found.verse = token.num;
      } else {
        found.loose.push(token.num);
      }
      expect = null;
      gap = 0;
      found.end = k;
      continue;
    }
    const word = token.word;
    if (CHAPTER_WORD.test(word)) {
      expect = found.chapter === null ? "chapter" : null;
      gap = 0;
      continue;
    }
    if (VERSE_WORD.test(word)) {
      expect = found.verse === null ? "verse" : null;
      gap = 0;
      continue;
    }
    if (RANGE_WORDS.has(word)) {
      rangeNext = true;
      continue;
    }
    if (SEPARATORS.has(word) || GAP_WORDS.has(word)) {
      gap++;
      if (gap > 2) break;
      continue;
    }
    break;
  }
  return found;
}

function readNumbersBefore(tokens, from, limit) {
  const found = { chapter: null, verse: null, start: from + 1 };
  for (let k = from; k > limit && k >= from - 4; k--) {
    const token = tokens[k];
    if (token.num === undefined) continue;
    const next = tokens[k + 1];
    const prev = tokens[k - 1];
    if ((next && CHAPTER_WORD.test(next.word)) || (prev && CHAPTER_WORD.test(prev.word))) {
      if (found.chapter === null) found.chapter = token.num;
      found.start = Math.min(found.start, prev && CHAPTER_WORD.test(prev.word) ? k - 1 : k);
    } else if ((next && VERSE_WORD.test(next.word)) || (prev && VERSE_WORD.test(prev.word))) {
      if (found.verse === null) found.verse = token.num;
      found.start = Math.min(found.start, prev && VERSE_WORD.test(prev.word) ? k - 1 : k);
    }
  }
  return found;
}

function resolve(book, after, before) {
  let chapter = after.chapter ?? before.chapter;
  let verse = after.verse ?? before.verse;
  const loose = [...after.loose];
  if (SINGLE_CHAPTER_BOOKS.has(book) && chapter === null && loose.length === 1) {
    return { chapter: 1, verse: loose[0] };
  }
  if (chapter === null && loose.length > 0) chapter = loose.shift();
  if (verse === null && loose.length > 0) verse = loose.shift();
  if (chapter === null) return null;
  return { chapter, verse, verseEnd: after.verseEnd };
}

export function findReferences(words) {
  const tokens = mergeNumbers(words);
  const mentions = findBookMentions(tokens);
  const refs = [];
  for (let m = 0; m < mentions.length; m++) {
    const mention = mentions[m];
    const nextStart = mentions[m + 1]?.from ?? tokens.length;
    const prevEnd = mentions[m - 1]?.to ?? -1;
    const after = readNumbersAfter(tokens, mention.to + 1, Math.min(nextStart, mention.to + 10));
    const before = readNumbersBefore(tokens, mention.from - 1, prevEnd);
    const resolved = resolve(mention.book, after, before);
    if (!resolved) continue;
    const fromToken = Math.min(mention.from, before.start);
    const toToken = Math.max(mention.to, after.end);
    refs.push({
      book: mention.book,
      chapter: resolved.chapter,
      verse: resolved.verse ?? null,
      verseEnd: resolved.verseEnd ?? null,
      from: tokens[fromToken].from,
      to: tokens[toToken].to,
    });
  }
  return { refs, tokens, mentions };
}

export function findBareReferences(words) {
  const tokens = mergeNumbers(words);
  const out = [];
  let consumedTo = -1;
  for (let k = 0; k < tokens.length; k++) {
    const token = tokens[k];
    if (k <= consumedTo) continue;
    if (token.num !== undefined) continue;
    const isChapter = CHAPTER_WORD.test(token.word);
    const isVerse = VERSE_WORD.test(token.word);
    if (!isChapter && !isVerse) continue;
    const next = tokens[k + 1];
    const prev = tokens[k - 1];
    const number = next?.num ?? prev?.num;
    if (number === undefined) continue;
    const at = next?.num !== undefined ? k + 1 : k - 1;
    if (isChapter) {
      const after = readNumbersAfter(tokens, at + 1, Math.min(tokens.length, at + 6));
      const last = Math.max(k, at, after.end);
      out.push({
        chapter: number,
        verse: after.verse ?? after.loose[0] ?? null,
        from: tokens[Math.min(k, at)].from,
        to: tokens[last].to,
      });
      consumedTo = last;
    } else {
      const after = readNumbersAfter(tokens, at + 1, Math.min(tokens.length, at + 4));
      out.push({
        chapter: null,
        verse: number,
        verseEnd: after.verseEnd,
        from: tokens[Math.min(k, at)].from,
        to: tokens[Math.max(k, at)].to,
      });
    }
  }
  return out;
}
