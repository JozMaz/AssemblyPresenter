import type {
  EditorSection,
  EditorSlide,
  LangBlock,
  SectionEntry,
  SongEntry,
} from "./types";
import { deriveSequence } from "./songSchema";
import {
  DEFAULT_MAX_LINES,
  TWO_LANGUAGE_MAX_LINES,
  evenSplit,
  splitLines,
} from "./slideSplit";
import { splitTextLines } from "./textUtils";

export interface BuildSongArgs {
  songName: string;
  key: string | null;
  number: number | null;
  sections: EditorSection[];
  translationLabel?: string;
  existingId?: string;
}

export const toLines = (text: string): string[] => splitTextLines(text);

export function generateSlides(
  section: Pick<EditorSection, "lines" | "altLines" | "showAlt">,
): EditorSlide[] {
  const lines = toLines(section.lines);
  if (lines.length === 0) return [];

  const alt = section.showAlt ? toLines(section.altLines) : [];
  const parts = splitLines(
    lines,
    alt.length ? TWO_LANGUAGE_MAX_LINES : DEFAULT_MAX_LINES,
  );
  const altParts = alt.length ? evenSplit(alt, parts.length) : [];

  return parts.map((part, i) => ({
    id: crypto.randomUUID(),
    lines: part.join("\n"),
    altLines: (altParts[i] ?? []).join("\n"),
  }));
}

export function buildSongFromEditor(args: BuildSongArgs): SongEntry {
  const { songName, key, number, sections, translationLabel, existingId } =
    args;

  const live = sections.filter((s) => toLines(s.lines).length > 0);

  const primarySections: SectionEntry[] = [];
  const secondarySections: SectionEntry[] = [];

  const withText = (slides: EditorSlide[]) =>
    slides.filter((sl) => toLines(sl.lines).length > 0);

  live.forEach((s, i) => {
    const order = i + 1;
    const locked = s.slidesLocked ? withText(s.slides) : [];
    const kept = locked.length > 0 ? locked : withText(generateSlides(s));

    const primarySlides = kept.map((sl) => toLines(sl.lines));
    const altSlides = kept.map((sl) => toLines(sl.altLines));

    const entry: SectionEntry = {
      order,
      type: s.type,
      number: s.number,
      lines: primarySlides.flat(),
      slides: primarySlides,
    };
    if (locked.length > 0) entry.slidesLocked = true;
    primarySections.push(entry);

    const altLines = altSlides.flat();
    if (s.showAlt && altLines.length > 0) {
      secondarySections.push({
        order,
        type: s.type,
        number: s.number,
        lines: altLines,
        slides: altSlides,
        isTranslation: s.isTranslation === true,
      });
    }
  });

  const text: LangBlock[] = [
    { isTranslation: false, sections: primarySections },
  ];
  if (secondarySections.length > 0) {
    const block: LangBlock = {
      isTranslation: secondarySections.some((e) => e.isTranslation === true),
      sections: secondarySections,
    };
    if (block.isTranslation && translationLabel?.trim())
      block.translationLabel = translationLabel.trim();
    text.push(block);
  }

  return {
    id: existingId ?? crypto.randomUUID(),
    number,
    key: key || null,
    title: songName.trim(),
    sequence: deriveSequence(primarySections),
    text,
  };
}

export function songToEditorSections(song: SongEntry): EditorSection[] {
  const secondary = song.text[1];
  const byOrder = secondary
    ? new Map(secondary.sections.map((s) => [s.order, s]))
    : undefined;

  return song.text[0].sections.map((sec) => {
    const alt = byOrder?.get(sec.order);
    return {
      id: crypto.randomUUID(),
      type: sec.type,
      number: sec.number,
      lines: sec.lines.join("\n"),
      altLines: alt?.lines.join("\n") ?? "",
      showAlt: (alt?.lines.length ?? 0) > 0,
      isTranslation: alt
        ? (alt.isTranslation ?? secondary?.isTranslation ?? false)
        : false,
      slidesLocked: sec.slidesLocked === true,
      slides: sec.slides.map((slide, i) => ({
        id: crypto.randomUUID(),
        lines: slide.join("\n"),
        altLines: (alt?.slides[i] ?? []).join("\n"),
      })),
    };
  });
}
