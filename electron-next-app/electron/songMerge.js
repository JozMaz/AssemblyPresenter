import { isDeepStrictEqual } from "util";

export const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseBook(raw) {
  if (typeof raw !== "string") return null;
  try {
    const book = JSON.parse(raw);
    return isRecord(book) && Array.isArray(book.songs) ? book : null;
  } catch {
    return null;
  }
}

const songId = (song) =>
  isRecord(song) && typeof song.id === "string" && song.id
    ? song.id
    : JSON.stringify(song);

const songTitle = (song) =>
  isRecord(song) && typeof song.title === "string" ? song.title : songId(song);

function indexSongs(songs) {
  const seen = new Map();
  const index = new Map();
  for (const song of songs) {
    const id = songId(song);
    const nth = (seen.get(id) ?? 0) + 1;
    seen.set(id, nth);
    index.set(`${nth}:${id}`, song);
  }
  return index;
}

export function mergeBooks(base, local, cloud) {
  const before = indexSongs(base.songs);
  const ours = indexSongs(local.songs);
  const theirs = indexSongs(cloud.songs);
  const songs = [];
  const conflicts = [];

  for (const [key, their] of theirs) {
    const was = before.get(key);
    const our = ours.get(key);
    const weChanged = !isDeepStrictEqual(our, was);
    const theyChanged = !isDeepStrictEqual(their, was);
    if (!weChanged || isDeepStrictEqual(our, their)) {
      songs.push(their);
    } else if (theyChanged) {
      songs.push(their);
      conflicts.push(songTitle(their));
    } else if (our !== undefined) {
      songs.push(our);
    }
  }

  for (const [key, our] of ours) {
    if (!theirs.has(key) && !isDeepStrictEqual(our, before.get(key))) {
      songs.push(our);
    }
  }

  const renamed = local.name === base.name ? {} : { name: local.name };
  return { book: { ...cloud, ...renamed, songs }, conflicts };
}

export function guessBase(local, cloud) {
  const theirs = indexSongs(cloud.songs);
  const shared = [...indexSongs(local.songs)]
    .filter(([key]) => theirs.has(key))
    .map(([, song]) => song);
  return { ...local, songs: shared };
}

const MIN_GUARDED_SONGS = 10;
const MAX_SHRINK = 10;

export function replaceSongs(next) {
  return (current) => {
    const had = current.songs.length;
    const shrinks =
      had >= MIN_GUARDED_SONGS && next.songs.length * MAX_SHRINK <= had;
    return shrinks ? { refused: true } : { book: next, replaced: true };
  };
}

export function changeSong({ id, song, expected }) {
  return (current) => {
    const index = current.songs.findIndex((s) => isRecord(s) && s.id === id);
    const found = index === -1 ? null : current.songs[index];
    const alreadyDone = isDeepStrictEqual(found, song ?? null);
    if (!alreadyDone && !isDeepStrictEqual(found, expected ?? null)) {
      return { conflict: true };
    }
    const songs = [...current.songs];
    if (!song) {
      if (found) songs.splice(index, 1);
    } else if (found) songs[index] = song;
    else songs.push(song);
    return { book: { ...current, songs } };
  };
}

export function readChange(value) {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id) return null;
  const song = value.song ?? null;
  if (song !== null && (!isRecord(song) || song.id !== value.id)) return null;
  return { id: value.id, song, expected: value.expected ?? null };
}
