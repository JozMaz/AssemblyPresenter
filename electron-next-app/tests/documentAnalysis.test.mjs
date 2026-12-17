import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { analyseDocument } from "../electron/live/document.js";
import { buildLibrary, sentence, words } from "./helpers/library.mjs";

const GDANSKA = Array.from({ length: 10 }, (_, i) => sentence(100 + i, 14));
GDANSKA[3] = `${sentence(150, 8).slice(0, -1)} ${GDANSKA[2].charAt(0).toLowerCase()}${GDANSKA[2].slice(1)}`;
const WARSZAWSKA = Array.from({ length: 10 }, (_, i) => sentence(200 + i, 14));
const ADOPTION = Array.from({ length: 8 }, (_, i) => ({ pnum: 80 + Math.floor(i / 2), text: sentence(300 + i, 30) }));
const OTHER = Array.from({ length: 6 }, (_, i) => ({ pnum: i + 1, text: sentence(400 + i, 30) }));

const matthew = (verses) => (book) => (book === 39 ? [[], [], [], [], verses] : []);
const half = (text, first) => {
  const list = text.split(" ");
  const middle = Math.floor(list.length / 2);
  return (first ? list.slice(0, middle) : list.slice(middle)).join(" ");
};
const paragraphs = (lines) => lines.map((text) => ({ text, style: "" }));
const textOf = (chunks, [unit, at], [toUnit, toAt]) =>
  unit === toUnit ? chunks[unit].text.slice(at, toAt) : `${chunks[unit].text.slice(at)} … ${chunks[toUnit].text.slice(0, toAt)}`;

let library;

before(async () => {
  library = await buildLibrary({
    bibles: { gdanska: matthew(GDANSKA), warszawska: matthew(WARSZAWSKA) },
    sermons: {
      "60-0522M": { title: "Adopcja", location: "Jeffersonville", chunks: ADOPTION },
      "62-0101E": { title: "Inne kazanie", location: "Tucson", chunks: OTHER },
    },
  });
});

describe("analyseDocument", () => {
  it("reads the title and the service date", async () => {
    const result = await analyseDocument(library, paragraphs(["Nabożeństwo 14.12.2026", "Temat: Pieczęcie testowe."]));
    assert.equal(result.title, "Pieczęcie testowe");
    assert.equal(result.date, "14.12.2026");
  });

  it("finds a passage with its text and picks the translation it was copied from", async () => {
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:3-4", WARSZAWSKA[2], WARSZAWSKA[3]]));
    assert.equal(result.items.length, 1);
    const [item] = result.items;
    assert.equal(item.kind, "bible");
    assert.equal(item.bible, "warszawska");
    assert.deepEqual([item.book, item.chapter, item.verse, item.verseEnd], [39, 5, 3, 4]);
    assert.deepEqual(item.span.from, [2, 0]);
    assert.deepEqual(item.span.to, [3, WARSZAWSKA[3].length]);
    assert.equal(item.span.head, WARSZAWSKA[2].slice(0, 24));
    assert.equal(item.span.tail, WARSZAWSKA[3].slice(-24));
    assert.equal(result.notes, 0);
  });

  it("marks only the quoted words of a verse", async () => {
    const part = GDANSKA[6].split(" ").slice(4).join(" ");
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:7", `„${part}”`]));
    const [item] = result.items;
    assert.equal(item.verse, 7);
    assert.equal(GDANSKA[6].slice(item.span.from[1], item.span.to[1]), part);
  });

  it("keeps a passage header without text as a whole-verse entry", async () => {
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:3-5"]));
    const [item] = result.items;
    assert.deepEqual([item.verse, item.verseEnd, item.span], [3, 5, null]);
  });

  it("recognises Bible text that has no header", async () => {
    const result = await analyseDocument(library, paragraphs([GDANSKA[5]]));
    const [item] = result.items;
    assert.equal(item.kind, "bible");
    assert.equal(item.bible, "gdanska");
    assert.equal(item.verse, 6);
    assert.equal(item.optional, false);
  });

  it("finds a sermon quote over two chunks even when the paragraph number differs", async () => {
    const quoted = `150 ${half(ADOPTION[3].text, false)} ${half(ADOPTION[4].text, true)}`;
    const result = await analyseDocument(library, paragraphs([quoted, "60-0522M Adopcja"]));
    assert.equal(result.items.length, 1);
    const [item] = result.items;
    assert.equal(item.kind, "sermon");
    assert.equal(item.date, "60-0522M");
    assert.deepEqual([item.chunk, item.chunkEnd], [3, 4]);
    assert.deepEqual([item.pnum, item.pnumEnd], [81, 82]);
    assert.equal(item.location, "Jeffersonville");
    assert.equal(
      textOf(ADOPTION, item.span.from, item.span.to),
      `${half(ADOPTION[3].text, false)} … ${half(ADOPTION[4].text, true)}`,
    );
    assert.equal(item.span.head, ADOPTION[3].text.slice(item.span.from[1], item.span.from[1] + 24));
    assert.equal(item.span.tail, ADOPTION[4].text.slice(item.span.to[1] - 24, item.span.to[1]));
    assert.equal(result.notes, 0);
  });

  it("joins quote paragraphs that follow each other into one entry", async () => {
    const result = await analyseDocument(library, paragraphs([ADOPTION[1].text, ADOPTION[2].text, ADOPTION[3].text]));
    assert.equal(result.items.length, 1);
    assert.deepEqual([result.items[0].chunk, result.items[0].chunkEnd], [1, 3]);
  });

  it("tolerates a changed word inside a quote", async () => {
    const list = ADOPTION[6].text.split(" ");
    list[10] = "zmienione";
    const result = await analyseDocument(library, paragraphs([list.join(" ")]));
    const [item] = result.items;
    assert.equal(item.kind, "sermon");
    assert.deepEqual(item.span.from, [6, 0]);
    assert.deepEqual(item.span.to, [6, ADOPTION[6].text.length]);
  });

  it("lists a numbered quote that is not in the library together with its source", async () => {
    const unknown = `77 ${words(999, 30).join(" ")}`;
    const result = await analyseDocument(library, paragraphs([unknown, "65-0101 Nieznane kazanie"]));
    assert.deepEqual(result.items.map((item) => [item.kind, item.source]), [["missing", "65-0101 Nieznane kazanie"]]);
  });

  it("reads songs and does not take a following header as a song title", async () => {
    const result = await analyseDocument(
      library,
      paragraphs(["Pieśń: 12 Wielki Bóg.", "Pieśń:", "Mateusza 5:8", GDANSKA[7], "Pieśń:", "Gdy w ciemności idę sam"]),
    );
    assert.deepEqual(
      result.items.map((item) => [item.kind, item.title ?? item.verse]),
      [["song", "12 Wielki Bóg"], ["bible", 8], ["song", "Gdy w ciemności idę sam"]],
    );
  });

  it("offers Bible references from the notes as optional", async () => {
    const result = await analyseDocument(library, paragraphs(["Jak czytamy w Mateusza 5:9 o pokoju.", "Mateusza 5:9"]));
    assert.deepEqual(
      result.items.map((item) => [item.kind, item.verse, item.optional]),
      [["bible", 9, false]],
    );
    const notesOnly = await analyseDocument(library, paragraphs(["Jak czytamy w Mateusza 5:9 o pokoju."]));
    assert.deepEqual(notesOnly.items.map((item) => [item.verse, item.optional, item.span]), [[9, true, null]]);
    assert.equal(notesOnly.notes, 1);
  });

  it("reports a passage from a book the Bibles do not have", async () => {
    const result = await analyseDocument(library, paragraphs(["Księga Rodzaju 1:1", "Na początku stworzył Bóg niebo i ziemię."]));
    assert.equal(result.items[0].kind, "missing");
  });

  it("gives positions in the original list of paragraphs", async () => {
    const result = await analyseDocument(library, paragraphs(["", "   ", "Mateusza 5:3", GDANSKA[2]]));
    assert.equal(result.items[0].at, 2);
  });

  it("copes with an empty library and empty input", async () => {
    const empty = await buildLibrary({});
    assert.deepEqual(await analyseDocument(empty, []), { title: "", date: "", notes: 0, items: [] });
    const result = await analyseDocument(empty, paragraphs(["Mateusza 5:3", GDANSKA[2], ADOPTION[1].text, "Pieśń: Łaska"]));
    assert.deepEqual(result.items.map((item) => item.kind), ["missing", "song"]);
  });

  it("does not add a neighbouring verse whose words the quoted verse repeats", async () => {
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:4", GDANSKA[3]]));
    const [item] = result.items;
    assert.deepEqual([item.verse, item.verseEnd], [4, null]);
    assert.deepEqual(item.span.from, [3, 0]);
  });

  it("keeps both verses when the header names both", async () => {
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:3-4", GDANSKA[2], GDANSKA[3]]));
    assert.deepEqual([result.items[0].verse, result.items[0].verseEnd], [3, 4]);
  });

  it("keeps a passage printed with a gap as one entry", async () => {
    const printed = [0, 1, 2, 6, 7, 8].map((i) => GDANSKA[i]);
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:1-", ...printed]));
    assert.equal(result.items.length, 1);
    assert.deepEqual([result.items[0].verse, result.items[0].verseEnd], [1, 9]);
  });

  it("trusts the printed verse over a mistyped header", async () => {
    const result = await analyseDocument(library, paragraphs(["Mateusza 5:6", GDANSKA[7]]));
    assert.deepEqual([result.items[0].verse, result.items[0].verseEnd], [8, null]);
  });

  it("reads headers written with Ew. or Ewangelia według", async () => {
    for (const header of ["Ew. Mateusza 5:8", "Ewangelia według św. Mateusza 5:8", "EWANGELIA MATEUSZA 5:8, UBG"]) {
      const result = await analyseDocument(library, paragraphs([header]));
      assert.deepEqual(
        result.items.map((item) => [item.kind, item.verse, item.optional]),
        [["bible", 8, false]],
        header,
      );
    }
  });

  it("treats Pieśń nad Pieśniami as a Bible book, not a song", async () => {
    const result = await analyseDocument(library, paragraphs(["Pieśń nad Pieśniami 2:4", "Pieśnią uwielbienia zakończymy dzisiaj."]));
    assert.deepEqual(result.items.map((item) => item.kind), ["missing"]);
  });

  it("splits a numbered song list", async () => {
    const result = await analyseDocument(library, paragraphs(["Pieśni: 12, nr 45; 101."]));
    assert.deepEqual(result.items.map((item) => item.title), ["12", "nr 45", "101"]);
  });

  it("separates a song and a header kept on one line with a soft break", async () => {
    const result = await analyseDocument(library, paragraphs([`Pieśń: 123\nMateusza 5:8\n${GDANSKA[7]}`]));
    assert.deepEqual(
      result.items.map((item) => [item.kind, item.title ?? item.verse]),
      [["song", "123"], ["bible", 8]],
    );
    assert.equal(result.items[1].at, 0);
  });

  it("keeps a quote with soft breaks in one piece", async () => {
    const list = ADOPTION[5].text.split(" ");
    const broken = `${list.slice(0, 10).join(" ")}\n${list.slice(10).join(" ")}`;
    const result = await analyseDocument(library, paragraphs([broken]));
    assert.deepEqual(result.items.map((item) => [item.kind, item.chunk]), [["sermon", 5]]);
  });
});
