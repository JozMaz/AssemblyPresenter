#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { normalizeBible, parseBible } from "../electron/bibleFormat.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIBLES_DIR = path.join(ROOT, "api", "Bibles");

const args = process.argv.slice(2);
const argValue = (flag) => {
  const index = args.indexOf(flag);
  return index === -1 ? null : args[index + 1];
};
const kjvSource = argValue("--kjv");
const rohacekSource = argValue("--rohacek");

const KJV_NAME = "King James Version";
const ROHACEK_NAME = "Rohackov preklad";
const KJV_BOOKS = [
  "GEN", "EXO", "LEV", "NUM", "DEU", "JOS", "JDG", "RUT", "1SA", "2SA",
  "1KI", "2KI", "1CH", "2CH", "EZR", "NEH", "EST", "JOB", "PSA", "PRO",
  "ECC", "SOL", "ISA", "JER", "LAM", "EZE", "DAN", "HOS", "JOE", "AMO",
  "OBA", "JON", "MIC", "NAH", "HAB", "ZEP", "HAG", "ZEC", "MAL",
  "MAT", "MAR", "LUK", "JOH", "ACT", "ROM", "1CO", "2CO", "GAL", "EPH",
  "PHI", "COL", "1TH", "2TH", "1TI", "2TI", "TIT", "PHM", "HEB", "JAM",
  "1PE", "2PE", "1JO", "2JO", "3JO", "JUD", "REV",
];
const OLD_TESTAMENT_BOOKS = 39;

const write = (file, bible) =>
  fs.writeFileSync(file, JSON.stringify(bible), "utf8");

function convertExisting() {
  for (const name of fs.readdirSync(BIBLES_DIR)) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(BIBLES_DIR, name);
    const bible = normalizeBible(
      parseBible(fs.readFileSync(file, "utf8")),
      path.basename(name, ".json"),
    );
    write(file, bible);
    console.log(`converted ${name}`);
  }
}

function cleanKjvText(text) {
  let out = text.replace(/¶\s*/g, "");
  let previous;
  do {
    previous = out;
    out = out.replace(/\[([^[\]]*)\]/g, "$1");
  } while (out !== previous);
  return out.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
}

function convertKjv(source) {
  const books = KJV_BOOKS.map(() => []);
  for (const line of fs.readFileSync(source, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const match = /^(\S+) (\d+):(\d+) (.*)$/.exec(line);
    if (!match) throw new Error(`Unexpected line: ${line.slice(0, 80)}`);
    const [, code, chapter, verse, text] = match;
    const book = KJV_BOOKS.indexOf(code);
    if (book === -1) throw new Error(`Unknown book code: ${code}`);
    const chapters = books[book];
    const index = Number(chapter) - 1;
    while (chapters.length <= index) chapters.push({ Verses: [] });
    chapters[index].Verses.push({ ID: Number(verse), Text: cleanKjvText(text) });
  }
  const toBook = (chapters) => ({ Chapters: chapters });
  const bible = {
    Name: KJV_NAME,
    Testaments: [
      { Books: books.slice(0, OLD_TESTAMENT_BOOKS).map(toBook) },
      { Books: books.slice(OLD_TESTAMENT_BOOKS).map(toBook) },
    ],
  };
  write(path.join(BIBLES_DIR, `${KJV_NAME}.json`), bible);
  console.log(`converted ${KJV_NAME}.json from ${path.basename(source)}`);
}

function convertRohacek(source) {
  const $ = cheerio.load(fs.readFileSync(source, "utf8"), { xml: true });
  const children = (parent, tag) => $(parent).children(tag).toArray();
  const bible = {
    Name: ROHACEK_NAME,
    Testaments: $("bible > testament").toArray().map((testament) => ({
      Books: children(testament, "book").map((book) => ({
        Chapters: children(book, "chapter").map((chapter) => ({
          Verses: children(chapter, "verse").map((verse) => ({
            ID: Number($(verse).attr("number")),
            Text: $(verse).text().replace(/\s+/g, " ").trim(),
          })),
        })),
      })),
    })),
  };
  write(path.join(BIBLES_DIR, `${ROHACEK_NAME}.json`), bible);
  console.log(`converted ${ROHACEK_NAME}.json from ${path.basename(source)}`);
}

convertExisting();
if (kjvSource) convertKjv(kjvSource);
if (rohacekSource) convertRohacek(rohacekSource);
