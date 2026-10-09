import { normalizeLineBreaks, normalizeSearch } from "./textUtils";
import type { SectionType } from "./types";

export interface ParsedSection {
  type: SectionType;
  number: number;
  lines: string[];
}

const TYPE_WORDS: [SectionType, string[]][] = [
  ["chorus", ["refren", "refrain", "refrén", "ref", "chorus", "ch", "c", "r"]],
  ["verse", ["zwrotka", "zwr", "zw", "strofa", "verse", "vers", "sloka", "v", "s"]],
  [
    "bridge",
    ["bridge", "mostek", "most", "pre-chorus", "prechorus", "przedrefren", "b"],
  ],
  [
    "ending",
    ["zakończenie", "zakonczenie", "koda", "coda", "outro", "ending", "tag", "e"],
  ],
];

const WORD_TYPE = new Map<string, SectionType>(
  TYPE_WORDS.flatMap(([type, words]) => words.map((w) => [w, type] as const)),
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const WORDS = [...WORD_TYPE.keys()]
  .sort((a, b) => b.length - a.length)
  .map(escape)
  .join("|");

const HEADER = new RegExp(
  `^(${WORDS})(?!\\p{L})(\\.)?\\s*(\\d{1,2})?\\s*([:.)\\-–—])?\\s*(.*)$`,
  "iu",
);

const NUMBERED = /^(\d{1,2})\s*[.)]\s*(.*)$/u;

const REPEAT_MARK = /^[[({]?\s*(?:[x×]\s*\d{1,2}|\d{1,2}\s*[x×])\s*[\])}]?$/iu;

const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/gu;

const BRACKETED = /^[[({<]\s*([^\])}>]+?)\s*[\])}>]\s*(.*)$/u;

interface Header {
  type: SectionType;
  number: number | null;
  rest: string;
}

function readHeader(
  line: string,
  blockStart: boolean,
  nextVerse: number,
): Header | null {
  const bracketed = BRACKETED.exec(line);
  if (bracketed) {
    const [, label, rest] = bracketed;
    const inner = /^\d{1,2}$/.test(label)
      ? { type: "verse" as const, number: Number(label), rest: "" }
      : readHeader(label, false, nextVerse);
    if (inner && !inner.rest) return { ...inner, rest };
  }
  const match = HEADER.exec(line);
  if (match) {
    const [, word, dot, digits, sep, rest] = match;
    const key = word.toLocaleLowerCase();
    const type = WORD_TYPE.get(key)!;
    const marked = Boolean(digits || sep || dot);
    const textSep = sep !== undefined && sep !== "." && sep !== ")";
    const accepted = rest
      ? textSep || (Boolean(dot) && key.length >= 3)
      : key.length > 1 || marked;
    if (accepted) {
      return { type, number: digits ? Number(digits) : null, rest };
    }
  }
  const numbered = NUMBERED.exec(line);
  if (numbered && (blockStart || Number(numbered[1]) === nextVerse)) {
    return { type: "verse", number: Number(numbered[1]), rest: numbered[2] };
  }
  return null;
}

interface Draft {
  type: SectionType;
  number: number | null;
  lines: string[];
}

const SAME_SECTION = 0.6;
const REPEATED_BLOCK = 0.75;

const words = (lines: string[]): string[] =>
  normalizeSearch(lines.join(" ")).split(" ").filter(Boolean);

function similarity(a: string[], b: string[]): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.length === 0 || wb.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const w of wb) counts.set(w, (counts.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of wa) {
    const left = counts.get(w) ?? 0;
    if (left > 0) {
      common++;
      counts.set(w, left - 1);
    }
  }
  return common / Math.max(wa.length, wb.length);
}

function numberSections(drafts: Draft[]): ParsedSection[] {
  const out: ParsedSection[] = [];
  const nextFree = (type: SectionType) => {
    const taken = new Set(
      out.filter((s) => s.type === type).map((s) => s.number),
    );
    let number = 1;
    while (taken.has(number)) number++;
    return number;
  };
  for (const draft of drafts) {
    let number = draft.number;
    if (draft.type !== "verse") {
      const match = out.find(
        (s) =>
          s.type === draft.type &&
          similarity(s.lines, draft.lines) >= SAME_SECTION,
      );
      number = match?.number ?? number;
    }
    out.push({
      type: draft.type,
      number: number ?? nextFree(draft.type),
      lines: draft.lines,
    });
  }
  return out;
}

function fillRepeats(drafts: Draft[]): Draft[] {
  const out: Draft[] = [];
  for (const draft of drafts) {
    if (draft.lines.length > 0) {
      out.push(draft);
      continue;
    }
    const source = [...out]
      .reverse()
      .find(
        (d) =>
          d.type === draft.type &&
          (draft.number === null || d.number === draft.number),
      );
    if (source) out.push({ ...source });
  }
  return out;
}

function byHeaders(lines: string[]): Draft[] | null {
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  let headers = 0;
  let blockStart = true;
  let nextVerse = 1;
  for (const line of lines) {
    if (line === "") {
      blockStart = true;
      continue;
    }
    const header = readHeader(line, blockStart, nextVerse);
    blockStart = false;
    if (header) {
      headers++;
      if (header.type === "verse" && header.number !== null) {
        nextVerse = Math.max(nextVerse, header.number + 1);
      }
      current = {
        type: header.type,
        number: header.number,
        lines: header.rest ? [header.rest] : [],
      };
      drafts.push(current);
      continue;
    }
    if (!current) {
      current = { type: "verse", number: null, lines: [] };
      drafts.push(current);
    }
    current.lines.push(line);
  }
  if (headers === 0) return null;
  return fillRepeats(drafts);
}

function byBlankLines(lines: string[]): Draft[] {
  const blocks: string[][] = [];
  let block: string[] = [];
  for (const line of lines) {
    if (line === "") {
      if (block.length) blocks.push(block);
      block = [];
    } else {
      block.push(line);
    }
  }
  if (block.length) blocks.push(block);

  return blocks.map((block, i) => ({
    type: blocks.some(
      (other, j) => j !== i && similarity(block, other) >= REPEATED_BLOCK,
    )
      ? "chorus"
      : "verse",
    number: null,
    lines: block,
  }));
}

export function parseSections(text: string): ParsedSection[] {
  const lines = normalizeLineBreaks(text)
    .split("\n")
    .map((line) => line.replace(INVISIBLE, "").trim())
    .filter((line) => !REPEAT_MARK.test(line));
  const drafts = byHeaders(lines) ?? byBlankLines(lines);
  return numberSections(drafts);
}
