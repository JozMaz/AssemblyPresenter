import { DocxError, readDocx, type DocParagraph, type DocxFailure } from "./docx";
import { sectionOfChunk } from "./messageSlides";
import {
  entryFor,
  type BibleChapterRef,
  type QuoteSpan,
  type SelectedEntry,
} from "./selection";
import { normalizeSearch } from "./textUtils";
import type { ApiItem } from "./types";

export type { DocParagraph };

interface AnalysedBase {
  at: number;
}

export interface AnalysedBible extends AnalysedBase {
  kind: "bible";
  bible: string;
  book: number;
  chapter: number;
  verse: number;
  verseEnd: number | null;
  optional: boolean;
  span: QuoteSpan | null;
}

export interface AnalysedSermon extends AnalysedBase {
  kind: "sermon";
  date: string;
  title: string;
  location: string;
  chunk: number;
  chunkEnd: number;
  pnum: number;
  pnumEnd: number;
  preview: string;
  span: QuoteSpan;
}

export interface AnalysedSong extends AnalysedBase {
  kind: "song";
  title: string;
}

export interface AnalysedMissing extends AnalysedBase {
  kind: "missing";
  preview: string;
  source: string;
}

export type AnalysedItem =
  | AnalysedBible
  | AnalysedSermon
  | AnalysedSong
  | AnalysedMissing;

export interface DocumentAnalysis {
  title: string;
  date: string;
  notes: number;
  items: AnalysedItem[];
}

export type AnalysisOutcome =
  | { ok: true; analysis: DocumentAnalysis }
  | { ok: false; reason: "tooLarge" | "noLibrary" | "failed" };

export type ImportStatus =
  | "ready"
  | "optional"
  | "unsure"
  | "joined"
  | "duplicate"
  | "missing";

export interface SongMatch {
  song: ApiItem;
  certain: boolean;
}

export interface ImportRow {
  id: string;
  kind: AnalysedItem["kind"];
  main: string;
  sub: string;
  range: string;
  detail: string;
  status: ImportStatus;
  entry: SelectedEntry | null;
}

export interface ImportSources {
  bibleRef: (
    bible: string,
    book: number,
    chapterIdx: number,
  ) => BibleChapterRef | null;
  bibleItem: (ref: BibleChapterRef) => ApiItem | null;
  messageItem: (dateKey: string, title: string) => Promise<ApiItem | null>;
  songs: ApiItem[];
}

export type ImportFailure =
  | "notDocx"
  | "legacy"
  | "unreadable"
  | "tooLarge"
  | "desktopOnly"
  | "noLibrary"
  | "failed";

export class ImportError extends Error {
  readonly reason: ImportFailure;

  constructor(reason: ImportFailure, options?: ErrorOptions) {
    super(`import: ${reason}`, options);
    this.reason = reason;
  }
}

export const importFailure = (err: unknown): ImportFailure =>
  err instanceof ImportError ? err.reason : "failed";

export interface ImportedDocument {
  analysis: DocumentAnalysis;
  rows: ImportRow[];
}

export const EMPTY_ANALYSIS: DocumentAnalysis = {
  title: "",
  date: "",
  notes: 0,
  items: [],
};

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const FILE_DATE = /(\d{4})[.\-_](\d{1,2})[.\-_](\d{1,2})/;
const LEADING_NUMBER = /^(?:nr\.?\s*)?(\d{1,4})(?!\d)[\s.,:;)-]*(.*)$/i;
const TRAILING_NUMBER = /^(.*?)[\s,:-]+(?:nr\.?\s*)?(\d{1,4})\.?$/i;
const BOOK_FILLERS = new Set(["spiewnik", "spiewnika", "spiewniku", "nr"]);
const MIN_BOOK_WORD = 3;
const MIN_BOOK_STEM = 4;
const MIN_TITLE_SHARE = 0.6;
const MIN_PREFIX_CHARS = 8;
const DOCX_FAILURES: Record<DocxFailure, ImportFailure> = {
  notDocx: "notDocx",
  legacy: "legacy",
  corrupt: "unreadable",
  tooLarge: "tooLarge",
};

export function folderNameFor(analysis: DocumentAnalysis, fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").replace(FILE_DATE, "").trim();
  const title = analysis.title || base || fileName;
  const fromFile = fileName.match(FILE_DATE);
  const date =
    analysis.date ||
    (fromFile ? `${Number(fromFile[3])}.${Number(fromFile[2])}.${fromFile[1]}` : "");
  return date ? `${title} · ${date}` : title;
}

const span = (from: number, to: number | null) =>
  to !== null && to > from ? `${from}–${to}` : `${from}`;

function prefixFits(candidate: string, wanted: string): boolean {
  if (!candidate || !wanted) return false;
  if (candidate === wanted) return true;
  const [shorter, longer] =
    candidate.length < wanted.length ? [candidate, wanted] : [wanted, candidate];
  if (!longer.startsWith(`${shorter} `)) return false;
  if (shorter === wanted) return shorter.length >= MIN_PREFIX_CHARS;
  return shorter.length >= MIN_TITLE_SHARE * longer.length;
}

const firstLine = (song: ApiItem) => song.sections[0]?.primary[0] ?? "";

function songByText(text: string, songs: ApiItem[]): ApiItem | null {
  const wanted = normalizeSearch(text);
  if (!wanted) return null;
  const titles = songs.map((song) => normalizeSearch(song.title));
  const lines = songs.map((song) => normalizeSearch(firstLine(song)));
  const index =
    [
      titles.indexOf(wanted),
      lines.indexOf(wanted),
      titles.findIndex((title) => prefixFits(title, wanted)),
      lines.findIndex((line) => prefixFits(line, wanted)),
    ].find((found) => found >= 0) ?? -1;
  return index >= 0 ? songs[index] : null;
}

function numbered(text: string): { number: number; rest: string } | null {
  const leading = text.match(LEADING_NUMBER);
  if (leading) return { number: Number(leading[1]), rest: leading[2].trim() };
  const trailing = text.match(TRAILING_NUMBER);
  if (trailing) return { number: Number(trailing[2]), rest: trailing[1].trim() };
  return null;
}

const bookWords = (text: string) =>
  normalizeSearch(text)
    .split(" ")
    .filter((word) => word.length >= MIN_BOOK_WORD && !BOOK_FILLERS.has(word));

const onlyFillers = (text: string) =>
  normalizeSearch(text)
    .split(" ")
    .every((word) => !word || BOOK_FILLERS.has(word));

function namesBook(text: string, bookName: string): boolean {
  const words = bookWords(text);
  if (words.length === 0) return false;
  const names = normalizeSearch(bookName).split(" ");
  return words.every((word) =>
    names.some(
      (bookWord) =>
        bookWord.startsWith(word) ||
        (bookWord.length >= MIN_BOOK_STEM && word.startsWith(bookWord)),
    ),
  );
}

export function findSong(text: string, songs: ApiItem[]): SongMatch | null {
  const wanted = text.trim();
  const parsed = numbered(wanted);
  if (parsed) {
    const withNumber = songs.filter((song) => song.number === parsed.number);
    if (onlyFillers(parsed.rest) && withNumber.length > 0) {
      const books = new Set(withNumber.map((song) => song.bookName));
      return { song: withNumber[0], certain: books.size === 1 };
    }
    if (!onlyFillers(parsed.rest)) {
      const inBook = withNumber.find((song) => namesBook(parsed.rest, song.bookName));
      const byTitle = inBook ?? songByText(parsed.rest, withNumber);
      if (byTitle) return { song: byTitle, certain: true };
    }
  }
  const song = songByText(wanted, songs);
  return song ? { song, certain: true } : null;
}

async function rowFor(
  item: AnalysedItem,
  index: number,
  sources: ImportSources,
): Promise<ImportRow> {
  const id = `${index}`;
  if (item.kind === "missing") {
    return {
      id,
      kind: "missing",
      main: item.preview,
      sub: item.source,
      range: "",
      detail: "",
      status: "missing",
      entry: null,
    };
  }
  if (item.kind === "song") {
    const match = findSong(item.title, sources.songs);
    const song = match?.song;
    const entry = song ? entryFor(song, -1) : null;
    return {
      id,
      kind: "song",
      main: song
        ? song.number !== null
          ? `${song.number}. ${song.title}`
          : song.title
        : item.title,
      sub: song?.bookName ?? "",
      range: "",
      detail: "",
      status: !entry ? "missing" : match?.certain ? "ready" : "unsure",
      entry,
    };
  }
  if (item.kind === "sermon") {
    const message = await sources.messageItem(item.date, item.title);
    const meta = message?.messageMeta;
    const found =
      message && meta ? entryFor(message, -1, sectionOfChunk(meta, item.chunk)) : null;
    const entry = found?.kind === "message" ? { ...found, quote: item.span } : found;
    return {
      id,
      kind: "sermon",
      main: meta?.title || item.title,
      sub: [item.date, item.location].filter(Boolean).join(" · "),
      range: span(item.pnum, item.pnumEnd),
      detail: item.preview,
      status: entry ? "ready" : "missing",
      entry,
    };
  }
  const ref = sources.bibleRef(item.bible, item.book, item.chapter - 1);
  const chapter = ref ? sources.bibleItem(ref) : null;
  const verseIdx =
    chapter?.sections.findIndex((section) => section.number === item.verse) ?? -1;
  const found = chapter && verseIdx >= 0 ? entryFor(chapter, -1, verseIdx) : null;
  const quote = item.span && ref?.bibleKey === item.bible ? item.span : undefined;
  const entry =
    found?.kind === "bible"
      ? {
          ...found,
          ...(item.verseEnd !== null ? { verseEnd: item.verseEnd } : {}),
          ...(quote ? { quote } : {}),
        }
      : found;
  const verses = `${item.chapter}:${span(item.verse, item.verseEnd)}`;
  return {
    id,
    kind: "bible",
    main: ref ? `${ref.bookName} ${verses}` : verses,
    sub: ref?.bibleName ?? "",
    range: "",
    detail: "",
    status: !entry ? "missing" : item.optional ? "optional" : "ready",
    entry,
  };
}

const before = (a: [number, number], b: [number, number]) =>
  a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);

function joinQuotes(a: QuoteSpan, b: QuoteSpan): QuoteSpan {
  const start = before(a.from, b.from) ? a : b;
  const end = before(a.to, b.to) ? b : a;
  return { from: start.from, head: start.head, to: end.to, tail: end.tail };
}

function joinRows(first: ImportRow, next: ImportRow, bounds: [number, number]): ImportRow | null {
  const a = first.entry;
  const b = next.entry;
  if (a?.kind !== "message" || b?.kind !== "message" || !a.quote || !b.quote) return null;
  return {
    ...first,
    range: span(bounds[0], bounds[1]),
    entry: { ...a, quote: joinQuotes(a.quote, b.quote) },
  };
}

export async function importRows(
  analysis: DocumentAnalysis,
  sources: ImportSources,
): Promise<ImportRow[]> {
  const rows = await Promise.all(
    analysis.items.map((item, index) => rowFor(item, index, sources)),
  );
  const out: ImportRow[] = [];
  const firstOf = new Map<string, number>();
  const bounds = new Map<number, [number, number]>();
  rows.forEach((row, index) => {
    const item = analysis.items[index];
    const key = row.status === "missing" ? undefined : row.entry?.key;
    if (key === undefined) {
      out.push(row);
      return;
    }
    const firstIndex = firstOf.get(key);
    if (firstIndex === undefined) {
      firstOf.set(key, index);
      if (item.kind === "sermon") bounds.set(index, [item.pnum, item.pnumEnd]);
      out.push(row);
      return;
    }
    const known = bounds.get(firstIndex);
    const joinedBounds: [number, number] | null =
      known && item.kind === "sermon"
        ? [Math.min(known[0], item.pnum), Math.max(known[1], item.pnumEnd)]
        : null;
    const joined = joinedBounds && joinRows(out[firstIndex], row, joinedBounds);
    if (!joinedBounds || !joined) {
      out.push({ ...row, status: "duplicate" });
      return;
    }
    bounds.set(firstIndex, joinedBounds);
    out[firstIndex] = joined;
    out.push({ ...row, status: "joined" });
  });
  return out;
}

async function readParagraphs(file: File): Promise<DocParagraph[]> {
  if (file.size > MAX_FILE_BYTES) throw new ImportError("tooLarge");
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch (err) {
    throw new ImportError("unreadable", { cause: err });
  }
  try {
    return await readDocx(buffer);
  } catch (err) {
    if (!(err instanceof DocxError)) throw err;
    throw new ImportError(DOCX_FAILURES[err.reason], { cause: err.cause });
  }
}

export async function importDocument(
  file: File,
  sources: ImportSources,
): Promise<ImportedDocument> {
  const analyse = typeof window === "undefined" ? undefined : window.api?.analyseDocument;
  if (!analyse) throw new ImportError("desktopOnly");
  const paragraphs = await readParagraphs(file);
  const outcome = await analyse(paragraphs);
  if (!outcome.ok) throw new ImportError(outcome.reason);
  return {
    analysis: outcome.analysis,
    rows: await importRows(outcome.analysis, sources),
  };
}
