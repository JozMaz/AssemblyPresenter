import assert from "node:assert/strict";
import { test } from "node:test";
import { heardIn, latestBlink, liveBlinks, shownBlinks, trackBlinks } from "../app/lib/liveBlink.ts";

const chapter = (book, chapterIdx, extra = {}) => ({
  kind: "bible",
  key: `bible:gdanska:${book}:${chapterIdx}`,
  stepIndex: -1,
  bibleKey: "gdanska",
  bookFlatIdx: book,
  chapterIdx,
  bookName: "Jana",
  bibleName: "BG",
  ...extra,
});
const verse = (book, chapterIdx, verseNumber, verseEnd) =>
  chapter(book, chapterIdx, {
    key: `bible:gdanska:${book}:${chapterIdx}:v${verseNumber - 1}`,
    verseIdx: verseNumber - 1,
    verseNumber,
    ...(verseEnd ? { verseEnd } : {}),
  });
const sermon = (dateKey, pnum, lastPnum) => ({
  kind: "message",
  key: pnum ? `msg:${dateKey}:p${pnum}` : `msg:${dateKey}`,
  stepIndex: -1,
  dateKey,
  title: "Kazanie",
  location: "",
  ...(pnum ? { pnum, chunkIdx: 0 } : {}),
  ...(lastPnum ? { lastPnum } : {}),
});
const heardVerse = (book, chapterIdx, verseNumber, extra = {}) => ({
  kind: "bible",
  id: `${book}:${chapterIdx}:${verseNumber}`,
  via: "reference",
  book,
  chapter: chapterIdx,
  verse: verseNumber,
  verseEnd: null,
  verseIdx: (verseNumber ?? 1) - 1,
  hit: 1000,
  ...extra,
});
const heardSermon = (date, pnum, extra = {}) => ({
  kind: "sermon",
  id: `sermon:${date}:${pnum}`,
  via: "quote",
  date,
  pnum,
  chunkIdx: pnum,
  hit: 1000,
  ...extra,
});

test("a verse is found in the same verse, a range or the whole chapter", () => {
  const heard = heardVerse(42, 2, 16);
  assert.equal(heardIn(verse(42, 2, 16), heard), true);
  assert.equal(heardIn(verse(42, 2, 14, 18), heard), true);
  assert.equal(heardIn(chapter(42, 2), heard), true);
  assert.equal(heardIn(verse(42, 2, 17), heard), false);
  assert.equal(heardIn(verse(42, 3, 16), heard), false);
  assert.equal(heardIn(verse(43, 2, 16), heard), false);
});

test("a range or a whole chapter that was heard reaches the verses in it", () => {
  assert.equal(heardIn(verse(42, 2, 17), heardVerse(42, 2, 16, { verseEnd: 18 })), true);
  assert.equal(heardIn(verse(42, 2, 20), heardVerse(42, 2, 16, { verseEnd: 18 })), false);
  assert.equal(heardIn(verse(42, 2, 30), heardVerse(42, 2, null)), true);
});

test("a sermon paragraph is found in its paragraph, a span or the whole sermon", () => {
  const heard = heardSermon("65-1127M", 42);
  assert.equal(heardIn(sermon("65-1127M", 42), heard), true);
  assert.equal(heardIn(sermon("65-1127M", 40, 44), heard), true);
  assert.equal(heardIn(sermon("65-1127M"), heard), true);
  assert.equal(heardIn(sermon("65-1127M", 43), heard), false);
  assert.equal(heardIn(sermon("65-1127E", 42), heard), false);
});

test("songs, own texts and graphics never blink, and kinds do not mix", () => {
  const song = { kind: "song", key: "song:x", stepIndex: -1, item: {} };
  const own = { kind: "own", key: "own:x", stepIndex: -1, ownId: "x", title: "", sub: "" };
  assert.equal(heardIn(song, heardVerse(42, 2, 16)), false);
  assert.equal(heardIn(own, heardSermon("65-1127M", 1)), false);
  assert.equal(heardIn(sermon("65-1127M"), heardVerse(42, 2, 16)), false);
  assert.equal(heardIn(chapter(42, 2), heardSermon("65-1127M", 1)), false);
});

test("each row takes the colour of its latest hit", () => {
  const inFolder = { ...verse(42, 2, 16), folderId: "f1" };
  const blinks = liveBlinks(
    [verse(42, 2, 16), inFolder, sermon("65-1127M", 3)],
    [
      heardVerse(42, 2, 16, { hit: 1000 }),
      heardVerse(42, 2, null, { via: "meaning", hit: 2000 }),
      heardSermon("65-1127E", 3),
    ],
  );
  assert.deepEqual([...blinks], [
    ["bible:gdanska:42:2:v15", { tone: "ai", at: 2000 }],
    ["f1/bible:gdanska:42:2:v15", { tone: "ai", at: 2000 }],
  ]);
});

test("a folder blinks with the latest of its rows", () => {
  const blinks = new Map([
    ["a", { tone: "match", at: 1 }],
    ["b", { tone: "ai", at: 5 }],
  ]);
  assert.deepEqual(latestBlink(blinks, ["a", "b", "c"]), { tone: "ai", at: 5 });
  assert.equal(latestBlink(blinks, ["c"]), null);
});

test("a row blinks once while it is read on, and again after a minute without it", () => {
  const entries = [chapter(42, 2)];
  let rows = new Map();
  const hear = (verseNumber, hit, via = "quote") => {
    rows = trackBlinks(rows, liveBlinks(entries, [heardVerse(42, 2, verseNumber, { hit, via })]));
    return shownBlinks(rows).get("bible:gdanska:42:2");
  };
  assert.deepEqual(hear(null, 1000, "reference"), { tone: "match", at: 1000 });
  assert.deepEqual(hear(1, 20000), { tone: "match", at: 1000 });
  assert.deepEqual(hear(2, 70000, "meaning"), { tone: "match", at: 1000 });
  assert.deepEqual(hear(3, 125000), { tone: "match", at: 1000 });
  assert.deepEqual(hear(9, 190000), { tone: "match", at: 190000 });
  assert.deepEqual(hear(9, 190000), { tone: "match", at: 190000 });
});

test("rows are tracked apart, so a new row still blinks at once", () => {
  const entries = [verse(42, 2, 16), verse(42, 2, 17)];
  let rows = trackBlinks(new Map(), liveBlinks(entries, [heardVerse(42, 2, 16, { hit: 1000 })]));
  rows = trackBlinks(rows, liveBlinks(entries, [heardVerse(42, 2, 16, { hit: 5000 }), heardVerse(42, 2, 17, { hit: 6000 })]));
  assert.deepEqual([...shownBlinks(rows)], [
    ["bible:gdanska:42:2:v15", { tone: "match", at: 1000 }],
    ["bible:gdanska:42:2:v16", { tone: "match", at: 6000 }],
  ]);
});
