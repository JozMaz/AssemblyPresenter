import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  findSong,
  folderNameFor,
  importDocument,
  importFailure,
  importRows,
  ImportError,
} from "../app/lib/documentImport.ts";

const song = (id, number, title, firstLine, bookName = "Śpiewnik") => ({
  id,
  number,
  title,
  key: null,
  sequence: "",
  source: "songbook",
  bookName,
  secondaryIsTranslation: false,
  translationLabel: "",
  sections: [{ type: "verse", number: 1, primary: [firstLine], slideStart: 0, slideCount: 1 }],
  slides: [],
  searchIndex: "",
  fullText: firstLine,
});

const songId = (text, songs) => findSong(text, songs)?.song.id ?? null;

const SONGS = [
  song("a1", 12, "Wielki Bóg", "Wielki Bóg, wielki Bóg nasz", "Pierwszy"),
  song("b1", 12, "Inna pieśń", "Zupełnie inne słowa", "Drugi"),
  song("b2", 7, "Jezus jest Panem moim", "Gdy w ciemności idę sam"),
  song("b3", 8, "Panie mój", "Panie, przychodzę do Ciebie"),
  song("b4", 9, "1000 lat", "Tysiąc lat jak jeden dzień"),
  song("b5", 10, "Łaska", "Cudowna łaska Pana mego"),
];

describe("findSong", () => {
  it("matches a title without minding case and accents", () => {
    assert.equal(songId("wielki bog", SONGS), "a1");
    assert.equal(songId("ŁASKA", SONGS), "b5");
  });

  it("matches the first line", () => {
    assert.equal(songId("Gdy w ciemności idę sam", SONGS), "b2");
  });

  it("matches the start of a long title", () => {
    assert.equal(songId("Jezus jest Panem", SONGS), "b2");
  });

  it("matches the start of the first line", () => {
    assert.equal(songId("Cudowna łaska", SONGS), "b5");
  });

  it("does not match a short word inside a longer one", () => {
    assert.equal(songId("Pan", SONGS), null);
    assert.equal(songId("Jezus", SONGS), null);
  });

  it("does not take a song whose title is only a small part of the text", () => {
    assert.equal(songId("Łaska i pokój niech będą z wami wszystkimi", SONGS), null);
  });

  it("uses the number to choose between songbooks", () => {
    assert.equal(songId("12 Inna pieśń", SONGS), "b1");
    assert.equal(songId("12. Wielki Bóg", SONGS), "a1");
  });

  it("is sure of a bare number only when one songbook has it", () => {
    assert.deepEqual(findSong("12", SONGS), { song: SONGS[0], certain: false });
    assert.deepEqual(findSong("7", SONGS), { song: SONGS[2], certain: true });
    assert.equal(findSong("404", SONGS), null);
  });

  it("reads nr before the number", () => {
    assert.equal(songId("nr 7", SONGS), "b2");
    assert.equal(songId("Nr. 8", SONGS), "b3");
  });

  it("uses a songbook named next to the number", () => {
    assert.deepEqual(findSong("Drugi 12", SONGS), { song: SONGS[1], certain: true });
    assert.deepEqual(findSong("Pierwszy nr 12", SONGS), { song: SONGS[0], certain: true });
    assert.deepEqual(findSong("12 Drugi", SONGS), { song: SONGS[1], certain: true });
  });

  it("treats a bare songbook word like a bare number", () => {
    assert.deepEqual(findSong("Śpiewnik 12", SONGS), { song: SONGS[0], certain: false });
    assert.deepEqual(findSong("Śpiewnik nr 7", SONGS), { song: SONGS[2], certain: true });
  });

  it("falls back to the whole text when the number is part of the title", () => {
    assert.equal(songId("1000 lat", SONGS), "b4");
  });

  it("gives nothing for empty text", () => {
    assert.equal(songId("", SONGS), null);
    assert.equal(songId(" .,", SONGS), null);
  });
});

describe("folderNameFor", () => {
  const analysis = (title, date) => ({ title, date, notes: 0, items: [] });

  it("uses the title and date from the document", () => {
    assert.equal(folderNameFor(analysis("Pieczęcie", "14.12.2026"), "x.docx"), "Pieczęcie · 14.12.2026");
  });

  it("falls back to the file name and the date in it", () => {
    assert.equal(
      folderNameFor(analysis("", ""), "2026.12.3 Tajemnicza mowa.docx"),
      "Tajemnicza mowa · 3.12.2026",
    );
  });

  it("uses the whole file name when nothing else is left", () => {
    assert.equal(folderNameFor(analysis("", ""), "2026-12-03.docx"), "2026-12-03.docx · 3.12.2026");
  });
});

const BIBLE_REF = {
  bibleKey: "gdanska",
  bookFlatIdx: 39,
  chapterIdx: 4,
  bookName: "Mateusza",
  bibleName: "Gdańska",
};

const chapterItem = (ref) => ({
  ...song(`bible:${ref.bibleKey}`, null, "Mateusza 5", ""),
  isBible: true,
  bibleMeta: {
    bibleKey: ref.bibleKey,
    bookFlatIdx: ref.bookFlatIdx,
    chapter: ref.chapterIdx + 1,
    bookName: ref.bookName,
    bibleName: ref.bibleName,
  },
  sections: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => ({ type: "verse", number, primary: [`werset ${number}`] })),
});

const messageItem = (dateKey) => ({
  ...song(`msg:${dateKey}`, null, "Adopcja", ""),
  isMessage: true,
  messageMeta: {
    dateKey,
    title: "Adopcja",
    location: "Jeffersonville",
    pnums: [1, 2, 3, 3, 4],
    lastPnums: [1, 2, 3, 3, 4],
    chunkStarts: [0, 1, 2, 4, 5],
  },
});

const SPAN = { from: [4, 2], to: [5, 10], head: "abc", tail: "xyz" };

function sources(overrides = {}) {
  return {
    bibleRef: (bible, book, chapterIdx) => ({ ...BIBLE_REF, bibleKey: bible, bookFlatIdx: book, chapterIdx }),
    bibleItem: (ref) => chapterItem(ref),
    messageItem: async (dateKey) => (dateKey === "60-0522M" ? messageItem(dateKey) : null),
    songs: SONGS,
    ...overrides,
  };
}

const bible = (extra = {}) => ({
  kind: "bible",
  at: 1,
  bible: "gdanska",
  book: 39,
  chapter: 5,
  verse: 3,
  verseEnd: 5,
  optional: false,
  span: { from: [2, 0], to: [4, 8], head: "werset 3", tail: "werset 5" },
  ...extra,
});

const sermon = (extra = {}) => ({
  kind: "sermon",
  at: 2,
  date: "60-0522M",
  title: "Adopcja",
  location: "Jeffersonville",
  chunk: 4,
  chunkEnd: 5,
  pnum: 3,
  pnumEnd: 4,
  preview: "Było tam milczenie…",
  span: SPAN,
  ...extra,
});

const analysis = (items) => ({ title: "", date: "", notes: 0, items });

describe("importRows", () => {
  it("builds a Bible entry with its verse range and quote", async () => {
    const [row] = await importRows(analysis([bible()]), sources());
    assert.equal(row.status, "ready");
    assert.equal(row.main, "Mateusza 5:3–5");
    assert.equal(row.entry.kind, "bible");
    assert.equal(row.entry.verseIdx, 2);
    assert.equal(row.entry.verseNumber, 3);
    assert.equal(row.entry.verseEnd, 5);
    assert.deepEqual(row.entry.quote, bible().span);
  });

  it("drops the quote when another translation is shown", async () => {
    const other = sources({ bibleRef: (_, book, chapterIdx) => ({ ...BIBLE_REF, bibleKey: "warszawska", bookFlatIdx: book, chapterIdx }) });
    const [row] = await importRows(analysis([bible()]), other);
    assert.equal(row.entry.bibleKey, "warszawska");
    assert.equal("quote" in row.entry, false);
    assert.equal(row.entry.verseEnd, 5);
  });

  it("marks a Bible reference from the notes as optional", async () => {
    const [row] = await importRows(analysis([bible({ optional: true, span: null, verseEnd: null })]), sources());
    assert.equal(row.status, "optional");
    assert.equal("quote" in row.entry, false);
    assert.equal("verseEnd" in row.entry, false);
  });

  it("reports a missing Bible", async () => {
    const [row] = await importRows(analysis([bible()]), sources({ bibleRef: () => null }));
    assert.equal(row.status, "missing");
    assert.equal(row.entry, null);
  });

  it("reports a verse the chapter does not have", async () => {
    const [row] = await importRows(analysis([bible({ verse: 40, verseEnd: null })]), sources());
    assert.equal(row.status, "missing");
  });

  it("builds a sermon entry at the section of the first quoted chunk", async () => {
    const [row] = await importRows(analysis([sermon()]), sources());
    assert.equal(row.status, "ready");
    assert.equal(row.entry.kind, "message");
    assert.equal(row.entry.chunkIdx, 3);
    assert.equal(row.entry.pnum, 3);
    assert.equal(row.range, "3–4");
    assert.equal(row.sub, "60-0522M · Jeffersonville");
    assert.deepEqual(row.entry.quote, SPAN);
  });

  it("reports a sermon that is not in the library", async () => {
    const [row] = await importRows(analysis([sermon({ date: "99-0101M" })]), sources());
    assert.equal(row.status, "missing");
    assert.equal(row.entry, null);
  });

  it("finds songs and reports unknown ones", async () => {
    const rows = await importRows(
      analysis([
        { kind: "song", at: 3, title: "12 Inna pieśń" },
        { kind: "song", at: 4, title: "Nieznana pieśń" },
      ]),
      sources(),
    );
    assert.equal(rows[0].status, "ready");
    assert.equal(rows[0].main, "12. Inna pieśń");
    assert.equal(rows[0].sub, "Drugi");
    assert.equal(rows[1].status, "missing");
    assert.equal(rows[1].main, "Nieznana pieśń");
  });

  it("marks the second copy of the same Bible entry as a duplicate", async () => {
    const rows = await importRows(analysis([bible(), bible({ at: 10 })]), sources());
    assert.deepEqual(
      rows.map((row) => row.status),
      ["ready", "duplicate"],
    );
  });

  it("joins two quotes that fall on the same slide", async () => {
    const later = { from: [5, 30], to: [5, 60], head: "def", tail: "uvw" };
    const earlier = { from: [4, 0], to: [4, 9], head: "start", tail: "first" };
    const rows = await importRows(
      analysis([sermon(), sermon({ at: 9, pnum: 3, pnumEnd: 5, span: later }), sermon({ at: 11, span: earlier })]),
      sources(),
    );
    assert.deepEqual(
      rows.map((row) => row.status),
      ["ready", "joined", "joined"],
    );
    assert.deepEqual(rows[0].entry.quote, { from: [4, 0], head: "start", to: [5, 60], tail: "uvw" });
    assert.equal(rows[0].range, "3–5");
  });

  it("marks a repeated song as a duplicate", async () => {
    const rows = await importRows(
      analysis([
        { kind: "song", at: 1, title: "Łaska" },
        { kind: "song", at: 2, title: "10" },
      ]),
      sources(),
    );
    assert.deepEqual(rows.map((row) => row.status), ["ready", "duplicate"]);
  });

  it("leaves an ambiguous song number for the operator to check", async () => {
    const [row] = await importRows(analysis([{ kind: "song", at: 1, title: "12" }]), sources());
    assert.equal(row.status, "unsure");
    assert.equal(row.sub, "Pierwszy");
  });

  it("keeps missing quotes as information only", async () => {
    const [row] = await importRows(
      analysis([{ kind: "missing", at: 5, preview: "Nieznany cytat", source: "62-0101" }]),
      sources(),
    );
    assert.equal(row.status, "missing");
    assert.equal(row.main, "Nieznany cytat");
    assert.equal(row.sub, "62-0101");
  });
});

describe("importDocument", () => {
  const MB = 1024 * 1024;
  const file = (bytes, name = "a.docx") => new File([bytes], name);
  const reasonOf = async (promise) => {
    try {
      await promise;
    } catch (err) {
      assert.ok(err instanceof ImportError, String(err));
      return err.reason;
    }
    assert.fail("expected a failure");
  };

  afterEach(() => {
    delete globalThis.window;
  });

  it("works only in the desktop app", async () => {
    assert.equal(await reasonOf(importDocument(file([1, 2, 3]), sources())), "desktopOnly");
    globalThis.window = {};
    assert.equal(await reasonOf(importDocument(file([1, 2, 3]), sources())), "desktopOnly");
  });

  it("refuses files that are not Word documents", async () => {
    globalThis.window = { api: { analyseDocument: async () => assert.fail("must not analyse") } };
    assert.equal(await reasonOf(importDocument(file(new TextEncoder().encode("hello")), sources())), "notDocx");
    assert.equal(await reasonOf(importDocument(file(new Uint8Array(0)), sources())), "notDocx");
  });

  it("recognises the old Word format", async () => {
    globalThis.window = { api: { analyseDocument: async () => assert.fail("must not analyse") } };
    const legacy = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    assert.equal(await reasonOf(importDocument(file(legacy, "a.doc"), sources())), "legacy");
  });

  it("refuses a huge file before reading it", async () => {
    globalThis.window = { api: { analyseDocument: async () => assert.fail("must not analyse") } };
    const huge = { name: "a.docx", size: 200 * MB, arrayBuffer: () => assert.fail("must not read") };
    assert.equal(await reasonOf(importDocument(huge, sources())), "tooLarge");
  });

  it("reports a file that cannot be read from disk", async () => {
    globalThis.window = { api: { analyseDocument: async () => assert.fail("must not analyse") } };
    const gone = { name: "a.docx", size: 10, arrayBuffer: async () => { throw new Error("gone"); } };
    assert.equal(await reasonOf(importDocument(gone, sources())), "unreadable");
  });

  it("maps unknown errors to a general failure", () => {
    assert.equal(importFailure(new Error("boom")), "failed");
    assert.equal(importFailure(new ImportError("noLibrary")), "noLibrary");
  });
});
