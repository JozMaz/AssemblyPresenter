import { scoreItemsAsync } from "./asyncSearch";
import type { Bible, BibleKey } from "./bibleData";
import { getBookByFlatIndex, getBookName, stripBookAlias } from "./bibleData";
import { getBibleVerseIndex, isBibleVerseIndexReady } from "./bibleIndex";
import {
  getCachedTitles,
  isMessageChunkIndexReady,
  getMessageChunkIndex,
  messageDateYear,
} from "./messageIndex";
import type { DisplayGroup } from "./outputProfiles";
import {
  SEARCH_LIMITS,
  type RemoteAnswer,
  type RemoteRow,
} from "./remoteTypes";
import { scoreMatch } from "./searchScore";
import { buildSearchIndex, normalizeSearch } from "./textUtils";
import type { ApiItem, SongBookKey } from "./types";

export interface LibrarySource {
  songBooks: { key: string; name: string; songs: ApiItem[] }[];
  bible: Bible | null;
  bibleKey: BibleKey | null;
  bibleName: string;
}

const EMPTY: RemoteAnswer = { title: "", rows: [] };

const snippet = (text: string, tokens: string[]): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  if (tokens.length === 0) return flat.slice(0, 90);
  const hay = normalizeSearch(flat);
  let at = -1;
  for (const token of tokens) {
    const found = hay.indexOf(token);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  if (at < 0) return flat.slice(0, 90);
  const from = Math.max(0, at - 30);
  return (from > 0 ? "…" : "") + flat.slice(from, from + 90);
};

const tokensOf = (query: string): string[] => {
  const norm = normalizeSearch(query);
  return norm ? norm.split(" ").filter(Boolean) : [];
};

// "Jan 3,16", "j 3 16" and "Jan 3" all mean the same jump. Anything that does
// not end in numbers is left to the full-text search.
export function parseReference(
  query: string,
): { book: string; chapter: number; verse?: number } | null {
  const match = normalizeSearch(query).match(
    /^([a-z0-9]+(?:\s+[a-z]+)*?)\s+(\d+)(?:\s+(\d+))?$/,
  );
  if (!match) return null;
  return {
    book: match[1],
    chapter: Number(match[2]),
    verse: match[3] ? Number(match[3]) : undefined,
  };
}

function bibleBooks(bible: Bible): { flatIdx: number; name: string }[] {
  const out: { flatIdx: number; name: string }[] = [];
  let flatIdx = 0;
  for (const testament of bible.Testaments || []) {
    const count = (testament.Books || []).length;
    for (let i = 0; i < count; i++) {
      out.push({ flatIdx, name: stripBookAlias(getBookName(flatIdx)) });
      flatIdx++;
    }
  }
  return out;
}

function browseSongs(src: LibrarySource, path: string): RemoteAnswer {
  if (!path) {
    return {
      title: "",
      rows: src.songBooks
        .filter((b) => b.songs.length > 0)
        .map((b) => ({
          ref: `book:${b.key}`,
          primary: b.name,
          badge: String(b.songs.length),
          openable: false,
        })),
    };
  }
  const key = path.slice("book:".length);
  const book = src.songBooks.find((b) => b.key === key);
  if (!book) return EMPTY;
  return {
    title: book.name,
    parent: "",
    rows: book.songs.map((song) => ({
      ref: `song:${song.id}`,
      primary: song.title,
      badge: song.number !== null ? String(song.number) : undefined,
      openable: true,
    })),
  };
}

function browseBible(src: LibrarySource, path: string): RemoteAnswer {
  const bible = src.bible;
  if (!bible) return EMPTY;

  if (!path) {
    return {
      title: src.bibleName,
      rows: bibleBooks(bible).map((b) => ({
        ref: `bbook:${b.flatIdx}`,
        primary: b.name,
        openable: false,
      })),
    };
  }

  const parts = path.split(":");
  const flatIdx = Number(parts[1]);
  const found = getBookByFlatIndex(bible, flatIdx);
  if (!found) return EMPTY;
  const bookName = stripBookAlias(getBookName(flatIdx));
  const chapters = found.book.Chapters ?? [];

  if (parts[0] === "bbook") {
    return {
      title: bookName,
      parent: "",
      rows: chapters.map((_, i) => ({
        ref: `bchap:${flatIdx}:${i}`,
        primary: String(i + 1),
        openable: false,
      })),
    };
  }

  const chapterIdx = Number(parts[2]);
  const verses = chapters[chapterIdx]?.Verses ?? [];
  return {
    title: `${bookName} ${chapterIdx + 1}`,
    parent: `bbook:${flatIdx}`,
    rows: verses.map((v, i) => ({
      ref: `bverse:${flatIdx}:${chapterIdx}:${i}`,
      primary: String(v.ID || i + 1),
      secondary: (v.Text || "").replace(/\s+/g, " ").slice(0, 90),
      openable: true,
    })),
  };
}

function browseMessages(path: string): RemoteAnswer {
  const titles = getCachedTitles() ?? [];
  if (!path) {
    const years = new Map<string, number>();
    for (const entry of titles) {
      const year = messageDateYear(entry.date);
      years.set(year, (years.get(year) ?? 0) + 1);
    }
    return {
      title: "",
      rows: [...years.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([year, count]) => ({
          ref: `myear:${year}`,
          primary: year,
          badge: String(count),
          openable: false,
        })),
    };
  }

  const year = path.slice("myear:".length);
  return {
    title: year,
    parent: "",
    rows: titles
      .filter((entry) => messageDateYear(entry.date) === year)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((entry) => ({
        ref: `msg:${entry.date}`,
        primary: entry.titles[0]?.title || entry.date,
        badge: entry.date,
        openable: true,
      })),
  };
}

export function browse(
  group: DisplayGroup,
  src: LibrarySource,
  path: string,
): RemoteAnswer {
  if (group === "songs") return browseSongs(src, path);
  if (group === "bible") return browseBible(src, path);
  return browseMessages(path);
}

async function searchSongs(
  src: LibrarySource,
  tokens: string[],
  exact: boolean,
): Promise<RemoteRow[]> {
  const all = src.songBooks.flatMap((b) =>
    b.songs.map((song) => ({ song, book: b.name })),
  );
  const scored = await scoreItemsAsync(
    all,
    (row) => row.song.searchIndex,
    tokens,
    () => false,
    exact,
  );
  if (!scored) return [];
  return scored.slice(0, SEARCH_LIMITS.songs).map(({ item }) => ({
    ref: `song:${item.song.id}`,
    primary: item.song.title,
    secondary: snippet(item.song.fullText, tokens),
    badge: item.song.number !== null ? String(item.song.number) : item.book,
    openable: true,
  }));
}

async function searchBible(
  src: LibrarySource,
  tokens: string[],
  exact: boolean,
): Promise<RemoteRow[]> {
  if (!src.bible || !src.bibleKey) return [];
  const verses = getBibleVerseIndex(src.bible, src.bibleKey);
  const scored = await scoreItemsAsync(
    verses,
    (v) => v.searchIndex,
    tokens,
    () => false,
    exact,
  );
  if (!scored) return [];
  return scored.slice(0, SEARCH_LIMITS.bible).map(({ item }) => ({
    ref: `bverse:${item.bookFlatIdx}:${item.chapterIdx}:${item.verseIdx}`,
    primary: item.reference,
    secondary: snippet(item.text, tokens),
    openable: true,
  }));
}

// Sermons are searched on both fronts the panel searches: the title of the
// sermon and every paragraph in it, ranked against each other in one list.
async function searchMessages(
  tokens: string[],
  exact: boolean,
): Promise<RemoteRow[]> {
  const titles = getCachedTitles() ?? [];
  const rows: { row: RemoteRow; score: number }[] = [];

  for (const entry of titles) {
    const title = entry.titles[0]?.title ?? entry.date;
    const alt = entry.titles.map((t) => t.title).join(" ");
    const index = buildSearchIndex(
      `${entry.date} ${messageDateYear(entry.date)} ${alt}`,
    );
    const score = scoreMatch(index, tokens, exact);
    if (score > 0) {
      rows.push({
        row: {
          ref: `msg:${entry.date}`,
          primary: title,
          badge: entry.date,
          openable: true,
        },
        score,
      });
    }
  }

  const chunks = await getMessageChunkIndex();
  const scored = await scoreItemsAsync(
    chunks,
    (c) => c.idx,
    tokens,
    () => false,
    exact,
  );
  for (const { item, score } of scored ?? []) {
    rows.push({
      row: {
        ref: `mchunk:${item.date}:${item.chunkIdx}`,
        primary: item.title,
        secondary: snippet(item.text, tokens),
        badge: item.date,
        openable: true,
      },
      score,
    });
  }

  rows.sort((a, b) => b.score - a.score);
  return rows.slice(0, SEARCH_LIMITS.messages).map((r) => r.row);
}

// The reference match is offered above the full-text hits rather than instead
// of them: "Jan 3" is a jump for one person and a search term for another.
function referenceRow(src: LibrarySource, query: string): RemoteRow | null {
  const ref = parseReference(query);
  if (!ref || !src.bible) return null;
  const book = bibleBooks(src.bible).find((b) => {
    const name = normalizeSearch(b.name);
    return name === ref.book || name.startsWith(ref.book);
  });
  if (!book) return null;
  const found = getBookByFlatIndex(src.bible, book.flatIdx);
  const chapters = found?.book.Chapters ?? [];
  const chapterIdx = ref.chapter - 1;
  const verses = chapters[chapterIdx]?.Verses;
  if (!verses) return null;
  const verseIdx = ref.verse
    ? verses.findIndex((v, i) => (v.ID || i + 1) === ref.verse)
    : 0;
  if (verseIdx < 0) return null;
  return {
    ref: `bverse:${book.flatIdx}:${chapterIdx}:${verseIdx}`,
    primary: `${book.name} ${ref.chapter}${ref.verse ? `:${ref.verse}` : ""}`,
    secondary: (verses[verseIdx].Text || "").replace(/\s+/g, " ").slice(0, 90),
    openable: true,
  };
}

export async function search(
  group: DisplayGroup,
  src: LibrarySource,
  query: string,
  exact: boolean,
): Promise<RemoteAnswer> {
  const tokens = tokensOf(query);
  if (tokens.length === 0) return EMPTY;

  // An index that is still being built would answer "nothing found", which
  // reads as a broken search rather than one that is not ready yet.
  if (group === "bible" && src.bibleKey && !isBibleVerseIndexReady(src.bibleKey))
    return { title: "", rows: [], building: true };
  if (group === "messages" && !isMessageChunkIndexReady())
    return { title: "", rows: [], building: true };

  const rows =
    group === "songs"
      ? await searchSongs(src, tokens, exact)
      : group === "bible"
        ? await searchBible(src, tokens, exact)
        : await searchMessages(tokens, exact);

  if (group === "bible") {
    const jump = referenceRow(src, query);
    if (jump && !rows.some((r) => r.ref === jump.ref)) rows.unshift(jump);
  }

  return { title: "", rows, truncated: rows.length >= SEARCH_LIMITS[group] };
}

export const songBookKeyOf = (ref: string): SongBookKey =>
  ref.slice("book:".length) as SongBookKey;
