import { TRANSLATION_LABEL_DEFAULT } from "./constants";
import {
  chunkRichText,
  paragraphsToRichText,
  prependRichText,
  richTextLines,
  sanitizeRichText,
} from "./richText";
import { buildSectionsAndSlides } from "./songSchema";
import { normalizeLineBreaks } from "./textUtils";
import type { ApiItem, MessageChunk, SectionEntry } from "./types";

export interface OwnParagraph {
  id: string;
  number: number | null;
  text: string;
  html?: string;
}

interface OwnBase {
  id: string;
  title: string;
  updatedAt: number;
}

export interface OwnExcerpt extends OwnBase {
  kind: "excerpt";
  date: string;
  location: string;
  paragraphs: OwnParagraph[];
}

export interface OwnSlide {
  id: string;
  html: string;
}

export interface OwnText extends OwnBase {
  kind: "text";
  fontSize: number;
  slides: OwnSlide[];
}

export type OwnItem = OwnExcerpt | OwnText;

export type OwnKind = OwnItem["kind"];

export const MIN_TEXT_SIZE = 24;
export const MAX_TEXT_SIZE = 200;
export const DEFAULT_TEXT_SIZE = 72;
export const TITLE_FROM_TEXT = 60;

export const clampTextSize = (size: number): number =>
  Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(size)));

export const newOwnId = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const newParagraph = (number: number | null): OwnParagraph => ({
  id: newOwnId(),
  number,
  text: "",
});

export const newSlide = (html = ""): OwnSlide => ({ id: newOwnId(), html });

export function newOwnItem(kind: OwnKind): OwnItem {
  const base = { id: newOwnId(), title: "", updatedAt: Date.now() };
  if (kind === "text") {
    return {
      ...base,
      kind,
      fontSize: DEFAULT_TEXT_SIZE,
      slides: [newSlide()],
    };
  }
  return {
    ...base,
    kind,
    date: "",
    location: "",
    paragraphs: [newParagraph(null)],
  };
}

export function ownPreview(item: OwnItem): {
  number: number | null;
  text: string;
} {
  if (item.kind === "text") {
    const first = item.slides
      .map((slide) => richTextLines(slide.html)[0])
      .find(Boolean);
    return { number: null, text: first ?? "" };
  }
  const first = item.paragraphs.find((p) => p.text.trim() !== "");
  return {
    number: first ? first.number : null,
    text: first ? first.text.replace(/\s+/g, " ").trim() : "",
  };
}

export const ownSearchText = (item: OwnItem): string =>
  item.kind === "text"
    ? [item.title, ...item.slides.flatMap((s) => richTextLines(s.html))].join(" ")
    : [
        item.title,
        item.date,
        item.location,
        ...item.paragraphs.map((p) => p.text),
      ].join(" ");

export const ownEntryKey = (id: string): string => `own:${id}`;

export function moveOwnItem(
  items: OwnItem[],
  fromId: string,
  toId: string,
): OwnItem[] {
  const from = items.findIndex((item) => item.id === fromId);
  const to = items.findIndex((item) => item.id === toId);
  if (from === -1 || to === -1 || from === to) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export const joinLines = (lines: string[]): string =>
  lines.reduce((text, line) => {
    if (!text) return line;
    if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line))
      return text.slice(0, -1) + line;
    return `${text} ${line}`;
  }, "");

const proseParts = (text: string): string[] =>
  normalizeLineBreaks(text)
    .split(/\n\s*\n/)
    .map((part) =>
      joinLines(
        part
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    )
    .filter(Boolean);

export const toProse = (text: string): string => proseParts(text).join("\n\n");

export const chunksToExcerptText = (chunks: MessageChunk[]): string =>
  chunks
    .map((chunk, i) =>
      i === 0 ? chunk.text : `${chunk.continues ? " " : "\n"}${chunk.text}`,
    )
    .join("")
    .replace(/\n/g, "\n\n");

export const paragraphHtml = (paragraph: OwnParagraph): string =>
  paragraph.html ?? paragraphsToRichText(proseParts(paragraph.text));

const CHUNK_TARGET = 450;

const ABBREVIATIONS = new Set([
  "np", "tzn", "tj", "św", "ks", "prof", "dr", "wg", "zob", "por", "ok", "r", "w",
  "itp", "m.in", "tzw", "pt", "ul", "nr", "str", "rozdz", "wers", "mr", "mrs",
  "st", "vs", "etc", "e.g", "i.e",
]);

export function sentences(text: string): string[] {
  const out: string[] = [];
  const boundary = /[.!?…]+["”»)\]]*\s+(?=["„«(\[]?[\p{Lu}\d])/gu;
  let start = 0;
  for (const match of text.matchAll(boundary)) {
    const end = match.index + match[0].length;
    const before = text.slice(start, match.index);
    const lastWord = before.split(/\s+/).pop() ?? "";
    const word = lastWord.replace(/^["„«(\[]+/, "").toLocaleLowerCase();
    if (/^\d+$/.test(word) || ABBREVIATIONS.has(word)) continue;
    out.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export function chunkProse(text: string): string[] {
  if (text.length <= CHUNK_TARGET * 1.3) return [text];
  const parts = sentences(text);
  const count = Math.ceil(text.length / CHUNK_TARGET);
  const target = text.length / count;
  const chunks: string[] = [];
  let current = "";
  for (const sentence of parts) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (
      current &&
      next.length > target &&
      Math.abs(next.length - target) > Math.abs(current.length - target)
    ) {
      chunks.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const PARAGRAPH_START = /^(\d{1,4})\.?\s+(\.\.\.\s*)?(\S.*)$/u;

export function parseNumberedParagraphs(
  text: string,
): { number: number; text: string }[] | null {
  const lines = normalizeLineBreaks(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const first = lines.length ? PARAGRAPH_START.exec(lines[0]) : null;
  if (!first) return null;
  const paragraphs: { number: number; lines: string[] }[] = [];
  for (const line of lines) {
    const match = PARAGRAPH_START.exec(line);
    const last = paragraphs.at(-1);
    const number = match ? Number(match[1]) : NaN;
    if (match && (!last || number === last.number + 1)) {
      paragraphs.push({ number, lines: [match[3]] });
    } else if (match?.[2] && last && number === last.number) {
      last.lines.push(match[3]);
    } else {
      last?.lines.push(line);
    }
  }
  return paragraphs.map((p) => ({ number: p.number, text: joinLines(p.lines) }));
}

function ownTextToApiItem(item: OwnText): ApiItem {
  const slides = item.slides
    .map((slide) => sanitizeRichText(slide.html))
    .filter((html) => richTextLines(html).length > 0);
  const entries: SectionEntry[] = slides.map((html, i) => ({
    order: i + 1,
    type: "verse",
    number: i + 1,
    lines: [html],
    slides: [[html]],
  }));
  const { sections, slides: built } = buildSectionsAndSlides(entries);

  return {
    id: ownEntryKey(item.id),
    number: null,
    title: item.title.trim(),
    key: null,
    sequence: "",
    source: "custom",
    bookName: "",
    secondaryIsTranslation: false,
    translationLabel: TRANSLATION_LABEL_DEFAULT,
    sections,
    slides: built,
    fullText: slides.map((html) => richTextLines(html).join("\n")).join("\n\n"),
    searchIndex: "",
    isText: true,
    textMeta: { fontSize: item.fontSize },
    ownMeta: { id: item.id },
  };
}

export function ownItemToApiItem(item: OwnItem): ApiItem {
  if (item.kind === "text") return ownTextToApiItem(item);
  const chunks: { pnum: number; lines: string[]; html: string }[] = [];
  item.paragraphs.forEach((paragraph, index) => {
    const pnum = paragraph.number ?? -(index + 1);
    chunkRichText(paragraphHtml(paragraph), chunkProse).forEach(
      (part, partIndex) => {
        const prefix =
          paragraph.number === null
            ? ""
            : partIndex === 0
              ? `${pnum}. `
              : `${pnum}. ... `;
        chunks.push({
          pnum,
          lines: [prefix + part.text],
          html: prependRichText(part.html, prefix),
        });
      },
    );
  });

  const entries = chunks.map((chunk, i) => ({
    order: i + 1,
    type: "verse" as const,
    number: i + 1,
    lines: chunk.lines,
    slides: [chunk.lines],
    html: chunk.html,
  }));
  const { sections, slides } = buildSectionsAndSlides(entries);
  const title = item.title.trim();
  const fallbackTitle = ownPreview(item).text.slice(0, TITLE_FROM_TEXT).trim();

  return {
    id: ownEntryKey(item.id),
    number: null,
    title: title || fallbackTitle,
    key: null,
    sequence: "",
    source: "custom",
    bookName: "",
    secondaryIsTranslation: false,
    translationLabel: TRANSLATION_LABEL_DEFAULT,
    sections,
    slides,
    fullText: chunks.map((c) => c.lines.join("\n")).join("\n\n"),
    searchIndex: "",
    isMessage: true,
    messageMeta: {
      dateKey: item.date.trim(),
      title,
      location: item.location.trim(),
      pnums: chunks.map((c) => c.pnum),
    },
    ownMeta: { id: item.id },
  };
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export function readOwnItems(raw: string | null): OwnItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value) => value && typeof value.id === "string")
      .map((value): OwnItem => {
        const base = {
          id: value.id,
          title: text(value.title),
          updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
        };
        if (value.kind === "text") {
          return {
            ...base,
            kind: "text",
            fontSize:
              typeof value.fontSize === "number"
                ? clampTextSize(value.fontSize)
                : DEFAULT_TEXT_SIZE,
            slides: Array.isArray(value.slides)
              ? value.slides.map((s: Partial<OwnSlide>) => ({
                  id: typeof s?.id === "string" ? s.id : newOwnId(),
                  html: text(s?.html),
                }))
              : [],
          };
        }
        return {
          ...base,
          kind: "excerpt",
          date: text(value.date),
          location: text(value.location),
          paragraphs: Array.isArray(value.paragraphs)
            ? value.paragraphs.map((p: Partial<OwnParagraph>) => ({
                id: typeof p?.id === "string" ? p.id : newOwnId(),
                number: typeof p?.number === "number" ? p.number : null,
                text: text(p?.text),
                ...(typeof p?.html === "string" ? { html: p.html } : {}),
              }))
            : [],
        };
      });
  } catch (err) {
    console.error("Failed to read own items", err);
    return [];
  }
}
