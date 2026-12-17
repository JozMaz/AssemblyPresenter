import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { messageChunkText } from "../app/lib/messageSlides.ts";
import { bibleQuoteMark, locateQuote, messageQuoteMark, quoteRange } from "../app/lib/quoteMark.ts";

const PROBE = 24;

function quoteOf(texts, from, to) {
  return {
    from,
    to,
    head: texts[from[0]].slice(from[1], from[1] + PROBE),
    tail: texts[to[0]].slice(Math.max(0, to[1] - PROBE), to[1]),
  };
}

const CHUNKS = [
  { pnum: 1, text: "Na początku było Słowo, a Słowo było u Boga." },
  { pnum: 2, text: "Wszystko przez nie się stało, a bez niego nic się nie stało." },
  { pnum: 2, text: "W nim było życie, a życie było światłością ludzi." },
  { pnum: 3, text: "A światłość w ciemności świeci, a ciemność jej nie ogarnęła." },
  { pnum: 4, text: "Był człowiek posłany od Boga, któremu było na imię Jan." },
];
const TEXTS = CHUNKS.map((chunk) => chunk.text);

describe("locateQuote", () => {
  it("keeps a quote whose probes still fit", () => {
    const quote = quoteOf(TEXTS, [1, 10], [3, 20]);
    assert.deepEqual(locateQuote(TEXTS, quote), { from: [1, 10], to: [3, 20] });
  });

  it("finds a quote again after chunks moved", () => {
    const quote = quoteOf(TEXTS, [2, 0], [3, 30]);
    const moved = ["Nowy wstęp do kazania.", ...TEXTS];
    assert.deepEqual(locateQuote(moved, quote), { from: [3, 0], to: [4, 30] });
  });

  it("finds a short quote whose tail starts before its head", () => {
    const quote = quoteOf(TEXTS, [4, 4], [4, 13]);
    assert.ok(quote.tail.length > 13 - 4);
    const moved = ["Inny tekst.", ...TEXTS];
    assert.deepEqual(locateQuote(moved, quote), { from: [5, 4], to: [5, 13] });
  });

  it("picks the occurrence nearest to where the quote was", () => {
    const texts = ["Amen. Amen. Pierwszy.", "Środek kazania.", "Amen. Amen. Drugi."];
    const quote = { from: [2, 0], to: [2, 11], head: "Amen. Amen.", tail: "Amen. Amen." };
    const shifted = { ...quote, from: [2, 3], to: [2, 14] };
    assert.deepEqual(locateQuote(texts, shifted), { from: [2, 0], to: [2, 11] });
  });

  it("gives nothing when the text is gone", () => {
    const quote = quoteOf(TEXTS, [1, 0], [2, 10]);
    const changed = TEXTS.map((text) => text.toUpperCase());
    assert.equal(locateQuote(changed, quote), null);
  });

  it("gives nothing for a quote without probes", () => {
    assert.equal(locateQuote(TEXTS, { from: [0, 0], to: [0, 5], head: "", tail: "" }), null);
  });

  it("does not look for the tail too far from the head", () => {
    const quote = quoteOf(TEXTS, [0, 0], [1, 20]);
    const near = [TEXTS[0], "a", "b", TEXTS[1]];
    assert.deepEqual(locateQuote(near, quote), { from: [0, 0], to: [3, 20] });
    const far = [TEXTS[0], "a", "b", "c", "d", "e", TEXTS[1]];
    assert.equal(locateQuote(far, quote), null);
  });

  it("relocates a quote stored for units that no longer exist", () => {
    const quote = quoteOf(TEXTS, [0, 0], [0, 20]);
    const texts = [TEXTS[0].slice(0, 15), "a", "b", TEXTS[0]];
    assert.deepEqual(locateQuote(texts, { ...quote, from: [9, 0], to: [9, 20] }), { from: [3, 0], to: [3, 20] });
  });
});

function messageItem(groups) {
  return {
    sections: groups.map(() => ({ primary: [""] })),
    messageMeta: {
      dateKey: "60-0101M",
      title: "Test",
      location: "",
      pnums: groups.map((group) => CHUNKS[group[0]].pnum),
      chunkStarts: groups.map((group) => group[0]),
    },
  };
}

const sectionText = (groups, section) =>
  groups[section].map((index) => messageChunkText(CHUNKS, index)).join("\n");

describe("messageQuoteMark", () => {
  it("maps chunk offsets onto section text with paragraph numbers", () => {
    const groups = [[0], [1, 2], [3], [4]];
    const quote = quoteOf(TEXTS, [2, 3], [3, 25]);
    const mark = messageQuoteMark(messageItem(groups), CHUNKS, quote);
    assert.deepEqual(mark.from.section, 1);
    assert.deepEqual(mark.to.section, 2);
    const first = sectionText(groups, 1);
    const last = sectionText(groups, 2);
    assert.equal(first.slice(mark.from.at), TEXTS[2].slice(3));
    assert.equal(last.slice(0, mark.to.at), `3. ${TEXTS[3].slice(0, 25)}`);
  });

  it("returns null when the text no longer matches", () => {
    const quote = { from: [1, 0], to: [1, 10], head: "To zdanie nie istnieje", tail: "nigdzie w kazaniu" };
    assert.equal(messageQuoteMark(messageItem([[0], [1], [2], [3], [4]]), CHUNKS, quote), null);
  });
});

function bibleItem(texts) {
  return { sections: texts.map((text, i) => ({ number: i + 1, primary: [text] })) };
}

describe("bibleQuoteMark", () => {
  const verses = ["Błogosławieni ubodzy w duchu.", "Błogosławieni, którzy się smucą.", "Błogosławieni cisi."];

  it("marks the quoted words", () => {
    const quote = quoteOf(verses, [0, 15], [1, 23]);
    const mark = bibleQuoteMark(bibleItem(verses), { kind: "bible", verseIdx: 0, quote });
    assert.deepEqual(mark, { from: { section: 0, at: 15 }, to: { section: 1, at: 23 } });
  });

  it("marks whole verses when only the range is known", () => {
    const mark = bibleQuoteMark(bibleItem(verses), { kind: "bible", verseIdx: 0, verseEnd: 3 });
    assert.deepEqual(mark, { from: { section: 0, at: 0 }, to: { section: 2, at: Infinity } });
  });

  it("marks nothing for a single verse without a quote", () => {
    assert.equal(bibleQuoteMark(bibleItem(verses), { kind: "bible", verseIdx: 1 }), null);
  });

  it("falls back to whole verses when the quoted words are gone", () => {
    const quote = quoteOf(verses, [0, 0], [1, 10]);
    const other = ["Szczęśliwi ubodzy w duchu.", "Szczęśliwi smutni.", "Szczęśliwi cisi."];
    const mark = bibleQuoteMark(bibleItem(other), { kind: "bible", verseIdx: 0, verseEnd: 2, quote });
    assert.deepEqual(mark, { from: { section: 0, at: 0 }, to: { section: 1, at: Infinity } });
  });

  it("marks nothing when the shown translation has other words", () => {
    const quote = quoteOf(verses, [0, 0], [0, 10]);
    const other = ["Szczęśliwi ubodzy w duchu.", "Szczęśliwi smutni.", "Szczęśliwi cisi."];
    assert.equal(bibleQuoteMark(bibleItem(other), { kind: "bible", verseIdx: 0, quote }), null);
  });
});

describe("quoteRange", () => {
  const mark = { from: { section: 1, at: 5 }, to: { section: 3, at: 7 } };

  it("covers the right part of each section", () => {
    assert.equal(quoteRange(mark, 0, 20), null);
    assert.deepEqual(quoteRange(mark, 1, 20), [5, 20]);
    assert.deepEqual(quoteRange(mark, 2, 20), [0, 20]);
    assert.deepEqual(quoteRange(mark, 3, 20), [0, 7]);
    assert.equal(quoteRange(mark, 4, 20), null);
  });

  it("clamps to the section length", () => {
    assert.deepEqual(quoteRange({ from: { section: 0, at: 0 }, to: { section: 0, at: Infinity } }, 0, 9), [0, 9]);
    assert.equal(quoteRange({ from: { section: 0, at: 30 }, to: { section: 0, at: 40 } }, 0, 9), null);
    assert.equal(quoteRange(null, 0, 9), null);
  });
});
