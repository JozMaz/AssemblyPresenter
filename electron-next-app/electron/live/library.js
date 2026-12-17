import fs from "fs";
import path from "path";
import { parseBible } from "../bibleFormat.js";
import { PhraseIndex, phraseWords } from "./phrases.js";
import { TermIndex } from "./terms.js";
import { contentStems } from "./text.js";

const BIBLE_KEYS = ["gdanska", "warszawska"];

function flattenBible(bible) {
  const books = [];
  for (const testament of bible.Testaments || []) {
    for (const book of testament.Books || []) {
      books.push((book.Chapters || []).map((chapter) => chapter.Verses || []));
    }
  }
  return books;
}

export class Library {
  constructor() {
    this.bibles = new Map();
    this.bibleIndex = null;
    this.sermonIndex = null;
    this.bibleTerms = null;
    this.sermonTerms = null;
    this.titleIndex = null;
    this.sermons = new Map();
  }

  async loadBibles(sources) {
    const index = new PhraseIndex();
    const terms = new TermIndex();
    for (const key of BIBLE_KEYS) {
      const file = sources[key];
      if (!file || !fs.existsSync(file)) continue;
      const books = flattenBible(parseBible(await fs.promises.readFile(file, "utf8")));
      this.bibles.set(key, books);
      books.forEach((chapters, book) =>
        chapters.forEach((verses, chapter) =>
          verses.forEach((verse, verseIdx) => {
            const id = `${key}:${book}:${chapter}:${verseIdx}`;
            index.add(id, phraseWords(verse.Text || ""));
            terms.add(id, contentStems(verse.Text || ""));
          }),
        ),
      );
    }
    index.build();
    terms.build();
    this.bibleIndex = index;
    this.bibleTerms = terms;
    return index.size;
  }

  async loadSermons(textsDir, onProgress) {
    if (!textsDir || !fs.existsSync(textsDir)) return 0;
    const index = new PhraseIndex();
    const terms = new TermIndex();
    const titles = new PhraseIndex();
    const names = (await fs.promises.readdir(textsDir)).filter((n) => n.endsWith(".json")).sort();
    let done = 0;
    for (const name of names) {
      const date = name.slice(0, -5);
      try {
        const data = JSON.parse(await fs.promises.readFile(path.join(textsDir, name), "utf8"));
        const chunks = (data.chunks || []).map((chunk) => ({ pnum: chunk.pnum, text: chunk.text || "" }));
        this.sermons.set(date, { title: data.title || date, location: data.location || "", chunks });
        if (data.title) titles.add(date, phraseWords(data.title));
        chunks.forEach((chunk, chunkIdx) => {
          index.add(`${date}:${chunkIdx}`, phraseWords(chunk.text));
          terms.add(`${date}:${chunkIdx}`, contentStems(chunk.text));
        });
      } catch {}
      done++;
      if (onProgress && done % 50 === 0) onProgress(done / names.length);
    }
    index.build();
    terms.build();
    titles.build();
    this.sermonIndex = index;
    this.sermonTerms = terms;
    this.titleIndex = titles;
    return index.size;
  }

  primaryBible(preferred) {
    return this.bibles.get(preferred) ?? this.bibles.get("gdanska") ?? this.bibles.get("warszawska") ?? null;
  }

  chapterVerses(book, chapter, preferred) {
    const bible = this.primaryBible(preferred);
    return bible?.[book]?.[chapter] ?? null;
  }

  verseIndex(book, chapter, verseNumber, preferred) {
    const verses = this.chapterVerses(book, chapter, preferred);
    if (!verses) return -1;
    if (verseNumber === null) return 0;
    const byId = verses.findIndex((verse, idx) => (verse.ID ?? idx + 1) === verseNumber);
    return byId;
  }

  verseText(key, book, chapter, verseIdx) {
    const bible = this.bibles.get(key) ?? this.primaryBible(key);
    return bible?.[book]?.[chapter]?.[verseIdx]?.Text ?? "";
  }

  sermonChunk(date, chunkIdx) {
    const sermon = this.sermons.get(date);
    if (!sermon) return null;
    const chunk = sermon.chunks[chunkIdx];
    return chunk ? { title: sermon.title, pnum: chunk.pnum, text: chunk.text } : null;
  }
}
