import { deriveSequence, isSectionType } from "./songSchema";
import type { ApiItem, LangBlock, SectionEntry, SongEntry } from "./types";

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";

const isLabel = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  isString(value) ||
  typeof value === "number";

const isLines = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

const isOptionalLines = (value: unknown): boolean =>
  value === undefined || value === null || isLines(value);

const toText = (value: unknown): string =>
  isString(value) || typeof value === "number" ? String(value) : "";

const toLines = (value: unknown): string[] => {
  if (isString(value)) return [value];
  if (!Array.isArray(value)) return [];
  return value
    .filter((line) => isString(line) || typeof line === "number")
    .map(String);
};

const toPositiveInteger = (value: unknown, fallback: number): number =>
  Number.isInteger(value) && (value as number) > 0
    ? (value as number)
    : fallback;

function toSongNumber(value: unknown): number | null {
  const parsed = isString(value) && value.trim() ? Number(value) : value;
  return Number.isFinite(parsed) ? (parsed as number) : null;
}

function readSection(value: Fields, index: number): SectionEntry {
  const stored = Array.isArray(value.slides) ? value.slides.map(toLines) : [];
  const ownLines = toLines(value.lines);
  const lines = ownLines.length > 0 ? ownLines : stored.flat();
  const section = {
    ...value,
    order: toPositiveInteger(value.order, index + 1),
    type: isSectionType(value.type) ? value.type : "verse",
    number: toPositiveInteger(value.number, index + 1),
    lines,
    slides: stored.length > 0 ? stored : [lines],
  } as SectionEntry;
  if (!isString(section.html)) delete section.html;
  if (typeof section.isTranslation !== "boolean") delete section.isTranslation;
  return section;
}

function readBlock(value: unknown): LangBlock | null {
  if (!isRecord(value) || !Array.isArray(value.sections)) return null;
  const sections = value.sections.filter(isRecord).map(readSection);
  if (sections.length === 0 && value.sections.length > 0) return null;
  const block: LangBlock = {
    ...value,
    isTranslation: value.isTranslation === true,
    sections,
  };
  if (!isString(block.translationLabel)) delete block.translationLabel;
  return block;
}

export function readSong(value: unknown): SongEntry | null {
  if (!isRecord(value) || !isString(value.id) || !value.id) return null;
  if (!Array.isArray(value.text)) return null;
  const [first, ...others] = value.text.map(readBlock);
  if (!first) return null;
  return {
    ...value,
    id: value.id,
    number: toSongNumber(value.number),
    key: isString(value.key) ? value.key : null,
    title: isLabel(value.title)
      ? toText(value.title)
      : (first.sections[0]?.lines[0] ?? ""),
    sequence: isString(value.sequence)
      ? value.sequence
      : deriveSequence(first.sections),
    text: [first, ...others.filter((block) => block !== null)],
  };
}

export interface ReadSongs {
  songs: SongEntry[];
  unreadable: string[];
}

export function readSongs(values: readonly unknown[]): ReadSongs {
  const songs: SongEntry[] = [];
  const unreadable: string[] = [];
  values.forEach((value, index) => {
    const song = readSong(value);
    if (song) songs.push(song);
    else {
      const title = isRecord(value) ? toText(value.title).trim() : "";
      unreadable.push(title || `#${index + 1}`);
    }
  });
  return { songs, unreadable };
}

export const storedSongs = (value: unknown): SongEntry[] =>
  Array.isArray(value) ? (value.filter(isRecord) as unknown[] as SongEntry[]) : [];

export function readStoredSongs(raw: string | null): SongEntry[] {
  if (!raw) return [];
  try {
    return storedSongs(JSON.parse(raw));
  } catch (err) {
    console.error("Failed to read the saved songs", err);
    return [];
  }
}

const isItemSection = (value: unknown): boolean =>
  isRecord(value) &&
  isSectionType(value.type) &&
  Number.isFinite(value.number) &&
  Number.isFinite(value.slideStart) &&
  Number.isFinite(value.slideCount) &&
  isLines(value.primary) &&
  isOptionalLines(value.secondary);

const isItemSlide = (value: unknown): boolean =>
  isRecord(value) &&
  isLines(value.primary) &&
  isOptionalLines(value.secondary);

export const isSongItem = (value: unknown): value is ApiItem =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.source) &&
  [
    value.title,
    value.number,
    value.key,
    value.bookName,
    value.translationLabel,
    value.customTranslationLabel,
  ].every(isLabel) &&
  Array.isArray(value.sections) &&
  value.sections.every(isItemSection) &&
  Array.isArray(value.slides) &&
  value.slides.every(isItemSlide);
