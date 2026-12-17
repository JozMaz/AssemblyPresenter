import type { LiveSuggestion, LiveTone } from "./live";
import { liveTone } from "./live";
import { entryRowId, type SelectedEntry } from "./selection";

export interface LiveBlink {
  tone: LiveTone;
  at: number;
}

export interface HeardRow {
  heard: number;
  blink: LiveBlink;
}

export const BLINK_QUIET_MS = 60000;

const overlaps = (from: number, to: number, start: number, end: number) =>
  from <= end && start <= to;

export function heardIn(entry: SelectedEntry, item: LiveSuggestion): boolean {
  if (entry.kind === "bible" && item.kind === "bible") {
    if (entry.bookFlatIdx !== item.book) return false;
    if (entry.chapterIdx !== item.chapter) return false;
    if (entry.verseNumber === undefined || item.verse === null) return true;
    return overlaps(
      entry.verseNumber,
      entry.verseEnd ?? entry.verseNumber,
      item.verse,
      item.verseEnd ?? item.verse,
    );
  }
  if (entry.kind === "message" && item.kind === "sermon") {
    if (entry.dateKey !== item.date) return false;
    if (entry.pnum === undefined) return true;
    return overlaps(entry.pnum, entry.lastPnum ?? entry.pnum, item.pnum, item.pnum);
  }
  return false;
}

export function liveBlinks(
  entries: SelectedEntry[],
  suggestions: LiveSuggestion[],
): Map<string, LiveBlink> {
  const blinks = new Map<string, LiveBlink>();
  for (const entry of entries) {
    for (const item of suggestions) {
      if (!heardIn(entry, item)) continue;
      const rowId = entryRowId(entry);
      if ((blinks.get(rowId)?.at ?? -Infinity) >= item.hit) continue;
      blinks.set(rowId, { tone: liveTone(item.via), at: item.hit });
    }
  }
  return blinks;
}

export function latestBlink(
  blinks: Map<string, LiveBlink>,
  rowIds: string[],
): LiveBlink | null {
  let latest: LiveBlink | null = null;
  for (const rowId of rowIds) {
    const blink = blinks.get(rowId);
    if (blink && (!latest || blink.at > latest.at)) latest = blink;
  }
  return latest;
}

export function trackBlinks(
  previous: Map<string, HeardRow>,
  latest: Map<string, LiveBlink>,
  quietMs = BLINK_QUIET_MS,
): Map<string, HeardRow> {
  const next = new Map(previous);
  for (const [rowId, blink] of latest) {
    const row = previous.get(rowId);
    if (row && blink.at <= row.heard) continue;
    const fresh = !row || blink.at - row.heard > quietMs;
    next.set(rowId, { heard: blink.at, blink: fresh ? blink : row.blink });
  }
  return next;
}

export function shownBlinks(rows: Map<string, HeardRow>): Map<string, LiveBlink> {
  return new Map([...rows].map(([rowId, row]) => [rowId, row.blink]));
}
