"use client";

import { useEffect, useMemo, useState } from "react";
import { toApiItem, SONGBOOK_NAMES } from "../lib/songAdapter";
import { readSongs, storedSongs, type ReadSongs } from "../lib/songRead";
import type {
  ApiItem,
  SongBookKey,
  SongEntry,
  Songbook,
  WriteResult,
} from "../lib/types";

export const SONGBOOK_KEYS: SongBookKey[] = [
  "newSong",
  "newSongPlGb",
  "pielgrzym",
  "roboczy",
  "children",
];

type SongbooksState = Record<SongBookKey, Songbook>;

const emptyState = (): SongbooksState =>
  SONGBOOK_KEYS.reduce(
    (acc, key) => ({ ...acc, [key]: { name: SONGBOOK_NAMES[key], songs: [] } }),
    {} as SongbooksState,
  );

const toSongbook = (key: SongBookKey, book: Songbook): Songbook => ({
  name:
    typeof book.name === "string" && book.name ? book.name : SONGBOOK_NAMES[key],
  songs: storedSongs(book.songs),
});

const NOT_WRITTEN: WriteResult = { localOk: false, cloudOk: null };

export function useSongbooks() {
  const [raw, setRaw] = useState<SongbooksState>(emptyState());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const api = window.api;
      const next: SongbooksState = emptyState();

      for (const key of SONGBOOK_KEYS) {
        if (!api?.readSongBook) continue;
        try {
          const book = await api.readSongBook(key);
          if (book?.songs) next[key] = toSongbook(key, book);
        } catch (err) {
          console.error(`Failed to read songbook ${key}`, err);
        }
      }

      if (!cancelled) {
        setRaw(next);
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const readable = useMemo(() => {
    const out = {} as Record<SongBookKey, ReadSongs>;
    for (const key of SONGBOOK_KEYS) out[key] = readSongs(raw[key].songs);
    return out;
  }, [raw]);

  const dataByBook = useMemo(() => {
    const out = {} as Record<SongBookKey, ApiItem[]>;
    for (const key of SONGBOOK_KEYS) {
      out[key] = readable[key].songs.map((s) =>
        toApiItem(s, key, raw[key].name),
      );
    }
    return out;
  }, [raw, readable]);

  const unreadableSongs = useMemo(
    () =>
      SONGBOOK_KEYS.flatMap((key) =>
        readable[key].unreadable.map((title) => `${title} (${raw[key].name})`),
      ),
    [raw, readable],
  );

  const bookNames = useMemo(() => {
    const out = {} as Record<SongBookKey, string>;
    for (const key of SONGBOOK_KEYS) out[key] = raw[key].name;
    return out;
  }, [raw]);

  const findSongById = (book: SongBookKey, id: string): SongEntry | undefined =>
    readable[book].songs.find((s) => s.id === id);

  const changeSong = async (
    book: SongBookKey,
    id: string,
    song: SongEntry | null,
  ): Promise<WriteResult> => {
    if (!window.api?.changeSong) return NOT_WRITTEN;
    const { name, songs } = raw[book];
    const expected = songs.find((s) => s.id === id) ?? null;
    const result = await window.api.changeSong(book, name, {
      id,
      song,
      expected,
    });
    const stored = result.book;
    if (stored) {
      setRaw((prev) => ({ ...prev, [book]: toSongbook(book, stored) }));
    }
    return result;
  };

  const upsertSong = (book: SongBookKey, song: SongEntry) =>
    changeSong(book, song.id, song);

  const deleteSongById = (book: SongBookKey, id: string) =>
    changeSong(book, id, null);

  return {
    loaded,
    dataByBook,
    bookNames,
    unreadableSongs,
    findSongById,
    upsertSong,
    deleteSongById,
  };
}
