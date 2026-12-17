import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changeSong,
  guessBase,
  mergeBooks,
  parseBook,
  readChange,
  replaceSongs,
} from "../electron/songMerge.js";

const song = (id, words = id) => ({ id, title: `Pieśń ${id}`, words });
const book = (...songs) => ({ name: "Pielgrzym", songs });
const words = (merged) => merged.book.songs.map((s) => s.words);

test("each side's own change survives the merge", () => {
  const base = book(song("a"), song("b"), song("c"));
  const local = book(song("a", "ours"), song("b"), song("c"));
  const cloud = book(song("a"), song("b", "theirs"), song("c"));
  const merged = mergeBooks(base, local, cloud);
  assert.deepEqual(words(merged), ["ours", "theirs", "c"]);
  assert.deepEqual(merged.conflicts, []);
});

test("a song changed on both sides keeps the cloud version and is reported", () => {
  const merged = mergeBooks(
    book(song("a")),
    book(song("a", "ours")),
    book(song("a", "theirs")),
  );
  assert.deepEqual(words(merged), ["theirs"]);
  assert.deepEqual(merged.conflicts, ["Pieśń a"]);
});

test("the same change on both sides is not a conflict", () => {
  const merged = mergeBooks(
    book(song("a")),
    book(song("a", "same")),
    book(song("a", "same")),
  );
  assert.deepEqual(words(merged), ["same"]);
  assert.deepEqual(merged.conflicts, []);
});

test("songs added on either side are both kept", () => {
  const merged = mergeBooks(
    book(song("a")),
    book(song("a"), song("ours")),
    book(song("a"), song("theirs")),
  );
  assert.deepEqual(words(merged), ["a", "theirs", "ours"]);
});

test("a deletion applies only to a song the other side left alone", () => {
  const base = book(song("a"), song("b"), song("c"), song("d"));
  const local = book(song("b"), song("c", "ours"), song("d"));
  const cloud = book(song("a"), song("b"), song("d"));
  assert.deepEqual(words(mergeBooks(base, local, cloud)), ["b", "d", "ours"]);

  const revived = mergeBooks(
    book(song("a")),
    book(),
    book(song("a", "theirs")),
  );
  assert.deepEqual(words(revived), ["theirs"]);
  assert.deepEqual(revived.conflicts, ["Pieśń a"]);
});

test("damaged and duplicate records are never dropped", () => {
  const records = [null, "text", { title: "no id" }, song("a"), song("a", "2")];
  const merged = mergeBooks(book(...records), book(...records), {
    ...book(...records),
    extra: 1,
  });
  assert.deepEqual(merged.book, { ...book(...records), extra: 1 });
});

test("a renamed book keeps the new name, otherwise the cloud decides", () => {
  const named = (name) => ({ name, songs: [] });
  const merge = (...names) => mergeBooks(...names.map(named)).book.name;
  assert.equal(merge("old", "ours", "old"), "ours");
  assert.equal(merge("old", "old", "theirs"), "theirs");
  const nameless = { songs: [] };
  assert.deepEqual(mergeBooks(nameless, nameless, nameless).book, nameless);
});

test("without a known base the cloud wins and local-only songs are kept", () => {
  const local = book(song("a", "ours"), song("new"));
  const cloud = book(song("a", "theirs"), song("b"));
  const merged = mergeBooks(guessBase(local, cloud), local, cloud);
  assert.deepEqual(words(merged), ["theirs", "b", "new"]);
});

test("changeSong replaces, adds and deletes exactly one song", () => {
  const current = { ...book(song("a"), null, song("b")), extra: 1 };
  const run = (change) => changeSong(change)(current).book;
  assert.deepEqual(
    run({ id: "b", song: song("b", "new"), expected: song("b") }),
    { ...current, songs: [song("a"), null, song("b", "new")] },
  );
  assert.deepEqual(run({ id: "c", song: song("c"), expected: null }).songs, [
    ...current.songs,
    song("c"),
  ]);
  assert.deepEqual(run({ id: "a", song: null, expected: song("a") }).songs, [
    null,
    song("b"),
  ]);
  assert.equal(current.songs.length, 3);
});

test("changeSong reports a song that is not the one the editor had", () => {
  const current = book(song("a", "theirs"));
  const run = (change) => changeSong({ id: "a", ...change })(current);
  const expected = song("a");
  assert.equal(run({ song: song("a", "ours"), expected }).conflict, true);
  assert.equal(run({ song: null, expected }).conflict, true);
  assert.equal(run({ song: song("a", "ours"), expected: null }).conflict, true);
  const gone = changeSong({ id: "x", song: song("x", "new"), expected });
  assert.equal(gone(current).conflict, true);
});

test("a change that already happened is not a conflict", () => {
  const current = book(song("a", "new"));
  const same = changeSong({
    id: "a",
    song: song("a", "new"),
    expected: song("a"),
  });
  assert.deepEqual(same(current).book, current);
  const deleted = changeSong({ id: "x", song: null, expected: song("x") });
  assert.deepEqual(deleted(current).book, current);
});

test("replaceSongs refuses to shrink a real book to almost nothing", () => {
  const full = book(...Array.from({ length: 20 }, (_, i) => song(`s${i}`)));
  assert.equal(replaceSongs(book(song("a")))(full).refused, true);
  assert.equal(replaceSongs(book())(full).refused, true);
  const next = book(song("a"), song("b"), song("c"));
  assert.deepEqual(replaceSongs(next)(full).book, next);
  assert.deepEqual(replaceSongs(book())(book(song("a"))).book, book());
});

test("readChange accepts only a whole change of one song", () => {
  const full = { id: "a", song: song("a"), expected: null };
  assert.deepEqual(readChange(full), full);
  assert.deepEqual(readChange({ id: "a" }), {
    id: "a",
    song: null,
    expected: null,
  });
  for (const bad of [
    null,
    [],
    {},
    { id: "" },
    { id: 1 },
    { id: "a", song: "text" },
    { id: "a", song: song("b") },
  ]) {
    assert.equal(readChange(bad), null);
  }
});

test("parseBook accepts only an object with a list of songs", () => {
  assert.deepEqual(parseBook('{"songs":[]}'), { songs: [] });
  for (const bad of [null, "", "{", "null", "[]", "{}", '{"songs":{}}']) {
    assert.equal(parseBook(bad), null);
  }
});
