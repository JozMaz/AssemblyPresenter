import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Library } from "../../electron/live/library.js";

const SYLLABLES = ["ka", "lo", "mi", "re", "su", "ta", "ne", "po", "wi", "dra", "ście", "żó", "gło", "bry", "fen", "chu", "szy", "ląd", "mór", "zie"];

export function words(seed, count) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor(state / 65536);
  };
  const out = [];
  for (let i = 0; i < count; i++) {
    let word = "";
    const length = 3 + (next() % 3);
    for (let s = 0; s < length; s++) word += SYLLABLES[next() % SYLLABLES.length];
    out.push(word);
  }
  return out;
}

export const sentence = (seed, count) => {
  const list = words(seed, count);
  return `${list[0][0].toUpperCase()}${list.join(" ").slice(1)}.`;
};

function bibleFile(chapterOf) {
  const books = [];
  for (let book = 0; book < 66; book++) {
    const chapters = chapterOf(book);
    books.push({ Chapters: chapters.map((verses) => ({ Verses: verses.map((Text, i) => ({ ID: i + 1, Text })) })) });
  }
  return JSON.stringify({ Testaments: [{ Books: books.slice(0, 39) }, { Books: books.slice(39) }] });
}

export async function buildLibrary({ bibles = {}, sermons = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doc-analysis-"));
  try {
    const sources = {};
    for (const [key, chapterOf] of Object.entries(bibles)) {
      sources[key] = path.join(dir, `${key}.json`);
      fs.writeFileSync(sources[key], bibleFile(chapterOf));
    }
    const texts = path.join(dir, "texts");
    fs.mkdirSync(texts);
    for (const [date, sermon] of Object.entries(sermons)) {
      fs.writeFileSync(path.join(texts, `${date}.json`), JSON.stringify(sermon));
    }
    const library = new Library();
    await library.loadBibles(sources);
    await library.loadSermons(texts);
    return library;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
