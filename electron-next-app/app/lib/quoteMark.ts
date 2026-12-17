import { messageChunkText, sectionOfChunk } from "./messageSlides";
import type { QuoteSpan, SelectedBible } from "./selection";
import type { ApiItem, MessageChunk } from "./types";

export interface QuotePoint {
  section: number;
  at: number;
}

export interface QuoteMark {
  from: QuotePoint;
  to: QuotePoint;
}

type UnitPoint = [number, number];

interface UnitRange {
  from: UnitPoint;
  to: UnitPoint;
}

const EXTRA_UNITS = 3;

const ordered = (from: UnitPoint, to: UnitPoint) =>
  to[0] > from[0] || (to[0] === from[0] && to[1] > from[1]);

function headFits(texts: string[], [unit, at]: UnitPoint, head: string): boolean {
  const text = texts[unit];
  return text !== undefined && at >= 0 && text.startsWith(head, at);
}

function tailFits(texts: string[], [unit, at]: UnitPoint, tail: string): boolean {
  const text = texts[unit];
  return text !== undefined && at >= tail.length && at <= text.length && text.endsWith(tail, at);
}

function positions(text: string, needle: string): number[] {
  const found: number[] = [];
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    found.push(at);
  }
  return found;
}

function tailAfter(
  texts: string[],
  [unit, at]: UnitPoint,
  tail: string,
  reach: number,
): UnitPoint | null {
  const last = Math.min(texts.length - 1, unit + reach);
  for (let current = unit; current <= last; current++) {
    const from = current === unit ? Math.max(0, at - tail.length + 1) : 0;
    const found = texts[current].indexOf(tail, from);
    if (found >= 0) return [current, found + tail.length];
  }
  return null;
}

export function locateQuote(texts: string[], quote: QuoteSpan): UnitRange | null {
  if (!quote.head || !quote.tail) return null;
  if (
    ordered(quote.from, quote.to) &&
    headFits(texts, quote.from, quote.head) &&
    tailFits(texts, quote.to, quote.tail)
  ) {
    return { from: quote.from, to: quote.to };
  }
  const reach = Math.max(0, quote.to[0] - quote.from[0]) + EXTRA_UNITS;
  const byDistance = texts
    .map((_, unit) => unit)
    .sort((a, b) => Math.abs(a - quote.from[0]) - Math.abs(b - quote.from[0]) || a - b);
  for (const unit of byDistance) {
    for (const at of positions(texts[unit], quote.head)) {
      const from: UnitPoint = [unit, at];
      const to = tailAfter(texts, from, quote.tail, reach);
      if (to && ordered(from, to)) return { from, to };
    }
  }
  return null;
}

export function messageQuoteMark(
  item: ApiItem,
  chunks: MessageChunk[],
  quote: QuoteSpan,
): QuoteMark | null {
  const meta = item.messageMeta;
  if (!meta) return null;
  const range = locateQuote(
    chunks.map((chunk) => chunk.text),
    quote,
  );
  if (!range) return null;
  const place = ([chunk, at]: UnitPoint): QuotePoint | null => {
    const section = sectionOfChunk(meta, chunk);
    if (section < 0) return null;
    let offset = 0;
    for (let i = meta.chunkStarts?.[section] ?? chunk; i < chunk; i++) {
      offset += messageChunkText(chunks, i).length + 1;
    }
    const prefix = messageChunkText(chunks, chunk).length - chunks[chunk].text.length;
    return { section, at: offset + prefix + at };
  };
  const from = place(range.from);
  const to = place(range.to);
  return from && to ? { from, to } : null;
}

export function bibleQuoteMark(
  item: ApiItem,
  entry: SelectedBible,
): QuoteMark | null {
  const sections = item.sections;
  const range = entry.quote
    ? locateQuote(
        sections.map((section) => section.primary.join("\n")),
        entry.quote,
      )
    : null;
  if (range) {
    return {
      from: { section: range.from[0], at: range.from[1] },
      to: { section: range.to[0], at: range.to[1] },
    };
  }
  if (entry.verseIdx === undefined || entry.verseEnd === undefined) return null;
  const last = sections.findIndex((section) => section.number === entry.verseEnd);
  if (last <= entry.verseIdx) return null;
  return {
    from: { section: entry.verseIdx, at: 0 },
    to: { section: last, at: Infinity },
  };
}

export function quoteRange(
  mark: QuoteMark | null,
  index: number,
  length: number,
): [number, number] | null {
  if (!mark || index < mark.from.section || index > mark.to.section) return null;
  const start = index === mark.from.section ? Math.min(mark.from.at, length) : 0;
  const end = index === mark.to.section ? Math.min(mark.to.at, length) : length;
  return end > start ? [start, end] : null;
}
