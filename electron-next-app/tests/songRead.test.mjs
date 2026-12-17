import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSongItem, readSong, readSongs, readStoredSongs, storedSongs } from "../app/lib/songRead.ts";
import { toApiItem } from "../app/lib/songAdapter.ts";
import { songToEditorSections } from "../app/lib/songSerialize.ts";

const section = (overrides = {}) => ({
  order: 1,
  type: "verse",
  number: 1,
  lines: ["Pierwsza linia", "druga linia"],
  slides: [["Pierwsza linia", "druga linia"]],
  ...overrides,
});

const song = (overrides = {}) => ({
  id: "a1",
  number: 12,
  key: "D",
  title: "Pieśń",
  sequence: "V1",
  text: [{ isTranslation: false, sections: [section()] }],
  ...overrides,
});

const withSection = (overrides) => song({ text: [{ isTranslation: false, sections: [section(overrides)] }] });

const firstSection = (value) => readSong(value).text[0].sections[0];

describe("readSong", () => {
  it("leaves a healthy song as it is", () => {
    const healthy = song({
      text: [
        { isTranslation: false, sections: [section({ slidesLocked: true })] },
        { isTranslation: true, translationLabel: "EN", sections: [section({ isTranslation: true })] },
      ],
    });
    assert.deepEqual(readSong(healthy), healthy);
  });

  it("does not change the song it was given", () => {
    const damaged = withSection({ type: "interlude", slides: "x" });
    const before = structuredClone(damaged);
    readSong(damaged);
    assert.deepEqual(damaged, before);
  });

  for (const type of ["interlude", "", null, 5, "toString"]) {
    it(`shows a section of type ${JSON.stringify(type)} as a verse`, () => {
      assert.equal(firstSection(withSection({ type })).type, "verse");
    });
  }

  it("numbers sections that lost their number or order", () => {
    const damaged = song({
      text: [{ sections: [section(), section({ number: "x", order: null })] }],
    });
    const second = readSong(damaged).text[0].sections[1];
    assert.deepEqual([second.number, second.order], [2, 2]);
  });

  it("rebuilds slides from the lines and lines from the slides", () => {
    assert.deepEqual(firstSection(withSection({ slides: undefined })).slides, [["Pierwsza linia", "druga linia"]]);
    assert.deepEqual(firstSection(withSection({ lines: null })).lines, ["Pierwsza linia", "druga linia"]);
  });

  it("drops lines that are not text", () => {
    assert.deepEqual(firstSection(withSection({ lines: ["a", null, { b: 1 }, 7] })).lines, ["a", "7"]);
  });

  it("replaces a title, key, number and sequence of the wrong kind", () => {
    const read = readSong(song({ title: { pl: "x" }, key: 3, number: "45", sequence: null }));
    assert.deepEqual([read.title, read.key, read.number, read.sequence], ["Pierwsza linia", null, 45, "V1"]);
  });

  it("drops a damaged translation and keeps the song", () => {
    const read = readSong(song({ text: [song().text[0], { sections: "x" }] }));
    assert.equal(read.text.length, 1);
  });

  for (const [name, value] of [
    ["nothing", null],
    ["a list", []],
    ["a song without an id", song({ id: undefined })],
    ["a song without text", song({ text: undefined })],
    ["a song with an empty text", song({ text: [] })],
    ["a song whose sections are not a list", song({ text: [{ sections: {} }] })],
    ["a song with no usable section", song({ text: [{ sections: [null, "x"] }] })],
  ]) {
    it(`refuses ${name}`, () => {
      assert.equal(readSong(value), null);
    });
  }
});

describe("everything readSong accepts", () => {
  const JUNK = [undefined, null, "x", "", 0, -1, NaN, true, [], {}, [null], [["a", null]], { a: 1 }];
  const inSection = ["order", "type", "number", "lines", "slides", "html", "slidesLocked", "isTranslation"];
  const inSong = ["number", "key", "title", "sequence", "text"];

  const opens = (value) => {
    const read = readSong(value);
    if (!read) return;
    const item = toApiItem(read, "children", "Śpiewnik");
    assert.equal(isSongItem(JSON.parse(JSON.stringify(item))), true);
    songToEditorSections(read);
  };

  it("can be shown and edited, whichever field is damaged", () => {
    for (const junk of JUNK) {
      for (const field of inSong) opens(song({ [field]: junk }));
      for (const field of inSection) {
        opens(withSection({ [field]: junk }));
        opens(song({ text: [song().text[0], { sections: [section({ [field]: junk })] }] }));
      }
      opens(song({ text: [song().text[0], junk] }));
      opens(song({ text: [{ ...song().text[0], translationLabel: junk }, { ...song().text[0], translationLabel: junk }] }));
    }
  });
});

describe("readSongs", () => {
  it("keeps the good songs and names the bad ones", () => {
    const { songs, unreadable } = readSongs([song(), song({ id: "b", title: "Zepsuta", text: null }), { id: "c" }]);
    assert.deepEqual(songs.map((s) => s.id), ["a1"]);
    assert.deepEqual(unreadable, ["Zepsuta", "#3"]);
  });
});

describe("stored songs", () => {
  it("keeps damaged songs untouched, so saving does not delete them", () => {
    const damaged = { id: "b", title: "Zepsuta", text: null };
    assert.deepEqual(storedSongs([song(), damaged]), [song(), damaged]);
  });

  for (const raw of [null, "", "null", "{", "{}", "5"]) {
    it(`reads ${JSON.stringify(raw)} as an empty list`, (t) => {
      t.mock.method(console, "error", () => {});
      assert.deepEqual(readStoredSongs(raw), []);
    });
  }
});
