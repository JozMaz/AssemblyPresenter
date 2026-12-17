"use client";

import { buildSearchIndex, normalizeSearch } from "./textUtils";
import type { MessageTextEntry, MessageTitlesEntry } from "./types";

export interface ChunkRow {
  date: string;
  title: string;
  chunkIdx: number;
  pnum: number;
  text: string;
  idx: string;
}

export interface MessageCatalogRow {
  date: string;
  title: string;
  location: string;
  idx: string;
}

export function messageDateYear(date: string): string {
  const yy = Number(date.slice(0, 2));
  if (!Number.isFinite(yy)) return "";
  return String(yy >= 30 ? 1900 + yy : 2000 + yy);
}

let cachedTitles: MessageTitlesEntry[] | null = null;
let cachedChunks: ChunkRow[] | null = null;
let cachedCatalog: MessageCatalogRow[] | null = null;
const textHeaders = new Map<string, { title: string; location: string }>();
let scheduled = false;
let buildPromise: Promise<ChunkRow[]> | null = null;
let listeners: Array<() => void> = [];

export function getCachedTitles(): MessageTitlesEntry[] | null {
  return cachedTitles;
}

export function isMessageChunkIndexReady(): boolean {
  return cachedChunks !== null;
}

async function build(): Promise<ChunkRow[]> {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api) {
    cachedTitles = [];
    cachedChunks = [];
    return [];
  }

  const titles = (await api.readMessageTitles()) ?? [];
  cachedTitles = titles;

  const list: ChunkRow[] = [];
  const CONCURRENCY = 16;
  let i = 0;
  const work: Promise<void>[] = [];

  const runOne = async (entry: MessageTitlesEntry) => {
    const data = await api.readMessageText(entry.date);
    if (!data) return;
    const fallbackTitle = data.title || entry.titles[0]?.title || entry.date;
    textHeaders.set(entry.date, {
      title: fallbackTitle,
      location: data.location || "",
    });
    for (let cIdx = 0; cIdx < data.chunks.length; cIdx++) {
      const c = data.chunks[cIdx];
      list.push({
        date: entry.date,
        title: fallbackTitle,
        chunkIdx: cIdx,
        pnum: c.pnum,
        text: c.text,
        idx: buildSearchIndex(c.text),
      });
    }
  };

  while (i < titles.length) {
    const batch = titles.slice(i, i + CONCURRENCY).map(runOne);
    work.length = 0;
    work.push(...batch);
    await Promise.all(work);
    i += CONCURRENCY;
  }

  cachedChunks = list;
  return list;
}

export async function getMessageChunkIndex(): Promise<ChunkRow[]> {
  if (cachedChunks) return cachedChunks;
  if (buildPromise) return buildPromise;
  buildPromise = build();
  const result = await buildPromise;
  const ls = listeners;
  listeners = [];
  for (const l of ls) l();
  return result;
}

export async function getMessageCatalog(): Promise<MessageCatalogRow[]> {
  if (cachedCatalog) return cachedCatalog;
  await getMessageChunkIndex();
  cachedCatalog = (cachedTitles ?? []).map((entry) => {
    const header = textHeaders.get(entry.date);
    const title = header?.title || entry.titles[0]?.title || entry.date;
    const location = header?.location ?? "";
    return {
      date: entry.date,
      title,
      location,
      idx: buildSearchIndex(
        [
          entry.date,
          messageDateYear(entry.date),
          title,
          ...entry.titles.map((t) => t.title),
          location,
        ].join(" "),
      ),
    };
  });
  return cachedCatalog;
}

export function prebuildMessageChunkIndex(onDone?: () => void): void {
  if (cachedChunks) {
    onDone?.();
    return;
  }
  if (onDone) listeners.push(onDone);
  if (scheduled || typeof window === "undefined") return;
  scheduled = true;
  const run = () => {
    void getMessageChunkIndex();
  };
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void) => number;
  };
  if (typeof w.requestIdleCallback === "function") {
    w.requestIdleCallback(run);
  } else {
    setTimeout(run, 0);
  }
}

const MIN_RECOGNIZED = 12;
const MIN_PARTIAL = 40;

const spacedPart = (idx: string): string => {
  const cut = idx.indexOf("\n");
  return cut === -1 ? idx : idx.slice(0, cut);
};

export async function findSermonParagraph(
  text: string,
  pnum: number | null,
  preferDate: string,
): Promise<{ date: string; pnum: number } | null> {
  const target = normalizeSearch(text);
  if (target.length < MIN_RECOGNIZED) return null;
  const rows = await getMessageChunkIndex();
  const hits: { date: string; pnum: number }[] = [];
  let i = 0;
  while (i < rows.length) {
    const { date, pnum: rowPnum } = rows[i];
    let j = i + 1;
    while (
      j < rows.length &&
      rows[j].date === date &&
      rows[j].pnum === rowPnum
    ) {
      j++;
    }
    if (pnum === null || rowPnum === pnum) {
      const parts = rows.slice(i, j).map((row) => spacedPart(row.idx));
      const whole = parts.join(" ");
      if (
        whole === target ||
        parts.includes(target) ||
        (target.length >= MIN_PARTIAL && whole.includes(target))
      ) {
        hits.push({ date, pnum: rowPnum });
      }
    }
    i = j;
  }
  const preferred = hits.find((hit) => hit.date === preferDate);
  if (preferred) return preferred;
  return new Set(hits.map((hit) => hit.date)).size === 1 ? hits[0] : null;
}

const TEXT_CACHE_SIZE = 8;
const textCache = new Map<string, Promise<MessageTextEntry | null>>();

export function getMessageText(dateKey: string): Promise<MessageTextEntry | null> {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api) return Promise.resolve(null);
  const cached = textCache.get(dateKey);
  if (cached) {
    textCache.delete(dateKey);
    textCache.set(dateKey, cached);
    return cached;
  }
  const forget = () => {
    if (textCache.get(dateKey) === loading) textCache.delete(dateKey);
  };
  const loading = api.readMessageText(dateKey).then(
    (entry) => {
      if (!entry) forget();
      return entry;
    },
    (err: unknown) => {
      forget();
      throw err;
    },
  );
  textCache.set(dateKey, loading);
  for (const oldest of textCache.keys()) {
    if (textCache.size <= TEXT_CACHE_SIZE) break;
    textCache.delete(oldest);
  }
  return loading;
}
