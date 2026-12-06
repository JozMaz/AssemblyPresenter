import type { BibleKey } from "./bibleData";
import { graphicEntryKey } from "./graphics";
import { formatKey } from "./musicKeys";
import { sectionOfParagraph } from "./messageSlides";
import { newOwnId, ownEntryKey } from "./ownItems";
import type { ApiItem, SongSource } from "./types";

export interface BibleChapterRef {
  bibleKey: BibleKey;
  bookFlatIdx: number;
  chapterIdx: number;
  bookName: string;
  bibleName: string;
}

interface SelectedBase {
  key: string;
  stepIndex: number;
  folderId?: string;
}

export interface SelectedSong extends SelectedBase {
  kind: "song";
  item: ApiItem;
}

export interface SelectedBible extends SelectedBase, BibleChapterRef {
  kind: "bible";
  verseIdx?: number;
  verseNumber?: number;
}

export interface SelectedMessage extends SelectedBase {
  kind: "message";
  dateKey: string;
  title: string;
  location: string;
  chunkIdx?: number;
  pnum?: number;
  lastPnum?: number;
  part?: number;
  parts?: number;
}

export interface SelectedOwn extends SelectedBase {
  kind: "own";
  ownId: string;
  title: string;
  sub: string;
  text?: boolean;
}

export interface SelectedGraphic extends SelectedBase {
  kind: "graphic";
  graphicFolderId: string;
  title: string;
  count: number;
}

export type SelectedEntry =
  | SelectedSong
  | SelectedBible
  | SelectedMessage
  | SelectedOwn
  | SelectedGraphic;

export const songEntryKey = (source: SongSource, id: string): string =>
  `song:${source}:${id}`;

export const bibleEntryKey = (ref: BibleChapterRef): string =>
  `bible:${ref.bibleKey}:${ref.bookFlatIdx}:${ref.chapterIdx}`;

export const messageEntryKey = (dateKey: string): string => `msg:${dateKey}`;

const messageChunkKey = (
  dateKey: string,
  pnum: number,
  part?: number,
  parts?: number,
): string => {
  const suffix = part && parts && parts > 1 ? `.${part}` : "";
  return `${messageEntryKey(dateKey)}:p${pnum}${suffix}`;
};

export function entryFor(
  item: ApiItem,
  stepIndex: number,
  sectionIndex = -1,
): SelectedEntry | null {
  if (item.isBible) {
    const meta = item.bibleMeta;
    if (!meta || meta.bibleKey === undefined) return null;
    const ref: BibleChapterRef = {
      bibleKey: meta.bibleKey,
      bookFlatIdx: meta.bookFlatIdx,
      chapterIdx: meta.chapter - 1,
      bookName: meta.bookName,
      bibleName: meta.bibleName,
    };
    const chapter: SelectedBible = {
      kind: "bible",
      key: bibleEntryKey(ref),
      stepIndex,
      ...ref,
    };
    const verse = sectionIndex >= 0 ? item.sections[sectionIndex] : undefined;
    if (!verse) return chapter;
    return {
      ...chapter,
      key: `${chapter.key}:v${sectionIndex}`,
      verseIdx: sectionIndex,
      verseNumber: verse.number,
    };
  }
  if (item.isGraphic && item.graphicMeta) {
    return {
      kind: "graphic",
      key: graphicEntryKey(item.graphicMeta.folderId),
      stepIndex,
      graphicFolderId: item.graphicMeta.folderId,
      title: item.title,
      count: item.graphicMeta.images.length,
    };
  }
  if (item.ownMeta) {
    return {
      kind: "own",
      key: ownEntryKey(item.ownMeta.id),
      stepIndex,
      ownId: item.ownMeta.id,
      title: item.title,
      sub: [item.messageMeta?.dateKey, item.messageMeta?.location]
        .filter(Boolean)
        .join(" · "),
      ...(item.isText ? { text: true } : {}),
    };
  }
  if (item.isMessage) {
    const meta = item.messageMeta;
    if (!meta) return null;
    const whole: SelectedMessage = {
      kind: "message",
      key: messageEntryKey(meta.dateKey),
      stepIndex,
      dateKey: meta.dateKey,
      title: meta.title,
      location: meta.location,
    };
    const pnums = meta.pnums;
    const pnum = sectionIndex >= 0 ? pnums[sectionIndex] : undefined;
    if (pnum === undefined) return whole;
    const parts = pnums.filter((p) => p === pnum).length;
    const part = sectionIndex - pnums.indexOf(pnum) + 1;
    const lastPnum = meta.lastPnums?.[sectionIndex] ?? pnum;
    return {
      ...whole,
      key: messageChunkKey(meta.dateKey, pnum, part, parts),
      chunkIdx: sectionIndex,
      pnum,
      ...(lastPnum !== pnum ? { lastPnum } : {}),
      ...(parts > 1 ? { part, parts } : {}),
    };
  }
  return {
    kind: "song",
    key: songEntryKey(item.source, item.id),
    stepIndex,
    item,
  };
}

export const entryKeyFor = (item: ApiItem | null): string | null =>
  item ? (entryFor(item, -1)?.key ?? null) : null;

export const pickKeyFor = (
  item: ApiItem | null,
  sectionIndex: number,
): string | null =>
  item ? (entryFor(item, -1, sectionIndex)?.key ?? null) : null;

export const keyMatches = (entryKey: string, key: string | null): boolean =>
  !!key && (key === entryKey || key.startsWith(`${entryKey}:`));

export function sectionInItem(
  entry: SelectedEntry,
  item: ApiItem,
): number | undefined {
  if (entry.kind === "bible") return entry.verseIdx;
  if (entry.kind !== "message" || entry.pnum === undefined) return undefined;
  const meta = item.messageMeta;
  const pnums = meta?.pnums ?? [];
  const first = pnums.indexOf(entry.pnum);
  if (first === -1) {
    const merged = meta ? sectionOfParagraph(meta, entry.pnum) : -1;
    return merged >= 0 && pnums[merged] < entry.pnum ? merged : entry.chunkIdx;
  }
  const index = first + (entry.part ?? 1) - 1;
  return pnums[index] === entry.pnum ? index : first;
}

export function entryTitle(entry: SelectedEntry): {
  main: string;
  sub: string;
  musicKey: string;
} {
  if (entry.kind === "bible") {
    const chapter = `${entry.bookName} ${entry.chapterIdx + 1}`;
    return {
      main:
        entry.verseNumber !== undefined
          ? `${chapter}:${entry.verseNumber}`
          : chapter,
      sub: entry.bibleName,
      musicKey: "",
    };
  }
  if (entry.kind === "own") {
    return { main: entry.title, sub: entry.sub, musicKey: "" };
  }
  if (entry.kind === "graphic") {
    return { main: entry.title, sub: "", musicKey: "" };
  }
  if (entry.kind === "message") {
    return {
      main: entry.title,
      sub: entry.location
        ? `${entry.dateKey} · ${entry.location}`
        : entry.dateKey,
      musicKey: "",
    };
  }
  const { item } = entry;
  return {
    main: item.number !== null ? `${item.number}. ${item.title}` : item.title,
    sub: item.source === "custom" ? "" : item.bookName,
    musicKey: formatKey(item.key),
  };
}

export interface SelectedFolder {
  id: string;
  name: string;
  open: boolean;
}

export const newFolder = (name: string): SelectedFolder => ({
  id: newOwnId(),
  name,
  open: true,
});

export const isInFolder = (
  entry: SelectedEntry,
  folderId: string | undefined,
): boolean => (entry.folderId || undefined) === folderId;

export const entryRowId = (entry: SelectedEntry): string =>
  entry.folderId ? `${entry.folderId}/${entry.key}` : entry.key;

export function placeEntry(
  entries: SelectedEntry[],
  rowId: string,
  folderId: string | undefined,
  beforeRowId?: string,
): SelectedEntry[] {
  const from = entries.findIndex((e) => entryRowId(e) === rowId);
  if (from === -1 || rowId === beforeRowId) return entries;
  const source = entries[from];
  const sameFolder = isInFolder(source, folderId);
  if (sameFolder && !beforeRowId) return entries;
  const next = [...entries];
  next.splice(from, 1);
  if (
    !sameFolder &&
    entries.some((e) => e.key === source.key && isInFolder(e, folderId))
  ) {
    return next;
  }
  const moved = { ...source } as SelectedEntry;
  if (folderId) moved.folderId = folderId;
  else delete moved.folderId;
  const to = beforeRowId
    ? entries.findIndex((e) => entryRowId(e) === beforeRowId)
    : -1;
  if (to === -1) next.push(moved);
  else next.splice(sameFolder || to < from ? to : to - 1, 0, moved);
  return next;
}

export function moveFolder(
  folders: SelectedFolder[],
  fromId: string,
  toId: string,
): SelectedFolder[] {
  const from = folders.findIndex((f) => f.id === fromId);
  const to = folders.findIndex((f) => f.id === toId);
  if (from === -1 || to === -1 || from === to) return folders;
  const next = [...folders];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function insertFolderAfter(
  folders: SelectedFolder[],
  afterId: string,
  folder: SelectedFolder,
): SelectedFolder[] {
  const index = folders.findIndex((f) => f.id === afterId);
  if (index === -1) return folders;
  const next = [...folders];
  next.splice(index + 1, 0, folder);
  return next;
}

export const copyFolderEntries = (
  entries: SelectedEntry[],
  fromId: string,
  toId: string,
): SelectedEntry[] => [
  ...entries,
  ...entries
    .filter((entry) => entry.folderId === fromId)
    .map((entry) => ({ ...entry, folderId: toId })),
];

export function readSelectedFolders(raw: string | null): SelectedFolder[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (value) =>
          value &&
          typeof value.id === "string" &&
          typeof value.name === "string",
      )
      .map((value) => ({
        id: value.id,
        name: value.name,
        open: value.open === true,
      }));
  } catch (err) {
    console.error("Failed to read the selected folders", err);
    return [];
  }
}

export function readSelectedEntries(raw: string | null): SelectedEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries: SelectedEntry[] = [];
    for (const value of parsed) {
      if (!value || typeof value !== "object") continue;
      if (typeof value.kind === "string" && typeof value.key === "string") {
        const entry = {
          ...value,
          stepIndex: typeof value.stepIndex === "number" ? value.stepIndex : -1,
        } as SelectedEntry;
        if (entry.kind === "message" && typeof entry.pnum === "number") {
          entry.key = messageChunkKey(
            entry.dateKey,
            entry.pnum,
            entry.part,
            entry.parts,
          );
        }
        entries.push(entry);
        continue;
      }
      const legacy = entryFor(value as ApiItem, -1);
      if (legacy) entries.push(legacy);
    }
    return entries;
  } catch (err) {
    console.error("Failed to read the selected list", err);
    return [];
  }
}
