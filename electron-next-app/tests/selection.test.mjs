import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isQuoteSpan, readSelectedEntries } from "../app/lib/selection.ts";

const QUOTE = { from: [3, 10], to: [4, 22], head: "Było tam milczenie;", tail: "zatrzymali." };

const message = (quote) => ({
  kind: "message",
  key: "msg:60-0522M:p82",
  stepIndex: -1,
  dateKey: "60-0522M",
  title: "Adopcja",
  location: "",
  chunkIdx: 40,
  pnum: 82,
  quote,
});

describe("isQuoteSpan", () => {
  it("accepts a complete quote", () => {
    assert.equal(isQuoteSpan(QUOTE), true);
  });

  for (const [name, value] of [
    ["null", null],
    ["a string", "quote"],
    ["missing probes", { from: [1, 2], to: [1, 5] }],
    ["empty probes", { ...QUOTE, head: "", tail: "" }],
    ["a negative offset", { ...QUOTE, from: [1, -2] }],
    ["a fractional unit", { ...QUOTE, to: [1.5, 2] }],
    ["a point with three parts", { ...QUOTE, from: [1, 2, 3] }],
    ["a text offset", { ...QUOTE, to: ["4", 22] }],
    ["an infinite offset", { ...QUOTE, to: [4, Infinity] }],
  ]) {
    it(`rejects ${name}`, () => {
      assert.equal(isQuoteSpan(value), false);
    });
  }
});

describe("readSelectedEntries", () => {
  it("keeps a valid quote", () => {
    const [entry] = readSelectedEntries(JSON.stringify([message(QUOTE)]));
    assert.deepEqual(entry.quote, QUOTE);
  });

  it("drops a damaged quote but keeps the entry", () => {
    const [entry] = readSelectedEntries(JSON.stringify([message({ from: [1, 2], to: "x" })]));
    assert.equal(entry.kind, "message");
    assert.equal(entry.pnum, 82);
    assert.equal("quote" in entry, false);
  });

  it("drops a damaged quote on a Bible entry", () => {
    const bible = {
      kind: "bible",
      key: "bible:gdanska:39:4:v7",
      stepIndex: -1,
      bibleKey: "gdanska",
      bookFlatIdx: 39,
      chapterIdx: 4,
      bookName: "Mateusza",
      bibleName: "Gdańska",
      verseIdx: 7,
      quote: { from: [7, 0] },
    };
    const [entry] = readSelectedEntries(JSON.stringify([bible]));
    assert.equal("quote" in entry, false);
    assert.equal(entry.verseIdx, 7);
  });

  it("survives broken storage", (t) => {
    const logged = t.mock.method(console, "error", () => {});
    assert.deepEqual(readSelectedEntries("{not json"), []);
    assert.deepEqual(readSelectedEntries(JSON.stringify({ kind: "message" })), []);
    assert.deepEqual(readSelectedEntries(null), []);
    assert.equal(logged.mock.callCount(), 1);
  });
});

describe("songs in the selected list", () => {
  const item = {
    id: "a1",
    number: 1,
    title: "Pieśń",
    key: null,
    source: "children",
    bookName: "Śpiewnik",
    sections: [{ type: "verse", number: 1, primary: ["a"], slideStart: 0, slideCount: 1 }],
    slides: [{ sectionIndex: 0, primary: ["a"] }],
  };
  const entry = (overrides = {}) => ({
    kind: "song",
    key: "song:children:a1",
    stepIndex: -1,
    item: { ...item, ...overrides },
  });
  const read = (...values) => readSelectedEntries(JSON.stringify(values));

  it("keeps a healthy song", () => {
    assert.deepEqual(read(entry()), [entry()]);
  });

  it("keeps a song saved by an old version without a kind", () => {
    assert.equal(read(item).length, 1);
  });

  it("skips damaged songs and keeps the rest", (t) => {
    t.mock.method(console, "warn", () => {});
    const badType = entry({ sections: [{ ...item.sections[0], type: "interlude" }] });
    const noItem = { ...entry(), item: null };
    const badTitle = entry({ title: { pl: "x" } });
    const legacy = { ...item, sections: null };
    assert.deepEqual(read(badType, entry(), noItem, badTitle, legacy), [entry()]);
  });
});
