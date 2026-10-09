import { TRANSLATION_LABEL_DEFAULT } from "./constants";
import { buildSectionsAndSlides } from "./songSchema";
import { normalizeLineBreaks } from "./textUtils";
import type { ApiItem } from "./types";

export interface OwnParagraph {
  id: string;
  number: number | null;
  text: string;
}

export interface OwnItem {
  id: string;
  title: string;
  date: string;
  location: string;
  paragraphs: OwnParagraph[];
  updatedAt: number;
}

export const newOwnId = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const newParagraph = (number: number | null): OwnParagraph => ({
  id: newOwnId(),
  number,
  text: "",
});

export function newOwnItem(): OwnItem {
  return {
    id: newOwnId(),
    title: "",
    date: "",
    location: "",
    paragraphs: [newParagraph(1)],
    updatedAt: Date.now(),
  };
}

export function ownPreview(item: OwnItem): {
  number: number | null;
  text: string;
} {
  const first = item.paragraphs.find((p) => p.text.trim() !== "");
  return {
    number: first ? first.number : null,
    text: first ? first.text.replace(/\s+/g, " ").trim() : "",
  };
}

export const ownEntryKey = (id: string): string => `own:${id}`;

export function ownItemToApiItem(item: OwnItem): ApiItem {
  const chunks: { pnum: number; lines: string[] }[] = [];
  item.paragraphs.forEach((paragraph, index) => {
    const parts = normalizeLineBreaks(paragraph.text)
      .split(/\n\s*\n/)
      .map((part) =>
        part
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      )
      .filter((lines) => lines.length > 0);
    const pnum = paragraph.number ?? index + 1;
    parts.forEach((lines, partIndex) => {
      if (paragraph.number !== null) {
        const prefix = partIndex === 0 ? `${pnum}. ` : `${pnum}. ... `;
        lines = [prefix + lines[0], ...lines.slice(1)];
      }
      chunks.push({ pnum, lines });
    });
  });

  const entries = chunks.map((chunk, i) => ({
    order: i + 1,
    type: "verse" as const,
    number: i + 1,
    lines: chunk.lines,
    slides: [chunk.lines],
  }));
  const { sections, slides } = buildSectionsAndSlides(entries);
  const title = item.title.trim();

  return {
    id: ownEntryKey(item.id),
    number: null,
    title,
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
      .map((value) => ({
        id: value.id,
        title: text(value.title),
        date: text(value.date),
        location: text(value.location),
        paragraphs: Array.isArray(value.paragraphs)
          ? value.paragraphs.map((p: Partial<OwnParagraph>) => ({
              id: typeof p?.id === "string" ? p.id : newOwnId(),
              number: typeof p?.number === "number" ? p.number : null,
              text: text(p?.text),
            }))
          : [],
        updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
      }));
  } catch (err) {
    console.error("Failed to read own items", err);
    return [];
  }
}
