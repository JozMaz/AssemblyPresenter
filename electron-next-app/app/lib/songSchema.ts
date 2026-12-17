import type { SectionType, Section, SectionEntry, Slide } from "./types";

const TOKEN_PREFIX: Record<SectionType, string> = {
  verse: "V",
  chorus: "C",
  bridge: "B",
  ending: "E",
};

export const isSectionType = (value: unknown): value is SectionType =>
  typeof value === "string" && Object.hasOwn(TOKEN_PREFIX, value);

export type SectionTypeLabels = Record<SectionType, string>;

export function sequenceToken(type: SectionType, number: number): string {
  if (type === "verse") return `V${number}`;
  const prefix = TOKEN_PREFIX[type];
  return number === 1 ? prefix : `${prefix}${number}`;
}

export interface SequenceToken {
  label: string;
  sectionIndexes: number[];
}

export function sequenceTokens(
  sections: Pick<SectionEntry, "type" | "number">[],
): SequenceToken[] {
  const tokens: SequenceToken[] = [];
  let prevType: SectionType | null = null;
  let prevNumber: number | null = null;
  sections.forEach((s, index) => {
    if (s.type === prevType && s.number === prevNumber) {
      tokens[tokens.length - 1].sectionIndexes.push(index);
      return;
    }
    tokens.push({
      label: sequenceToken(s.type, s.number),
      sectionIndexes: [index],
    });
    prevType = s.type;
    prevNumber = s.number;
  });
  return tokens;
}

export function deriveSequence(
  sections: Pick<SectionEntry, "type" | "number">[],
): string {
  return sequenceTokens(sections)
    .map((token) => token.label)
    .join(" ");
}

export function sectionLabel(
  type: SectionType,
  number: number,
  labels: SectionTypeLabels,
): string {
  if (type === "verse") return `${labels.verse} ${number}`;
  return number === 1 ? labels[type] : `${labels[type]} ${number}`;
}

export function buildSectionsAndSlides(
  primary: SectionEntry[],
  secondary?: SectionEntry[],
  defaultSecondaryIsTranslation = false,
): { sections: Section[]; slides: Slide[] } {
  const secondaryByOrder = secondary
    ? new Map(secondary.map((s) => [s.order, s]))
    : undefined;

  const sections: Section[] = [];
  const slides: Slide[] = [];

  for (const sec of primary) {
    const alt = secondaryByOrder?.get(sec.order);

    sections.push({
      type: sec.type,
      number: sec.number,
      primary: sec.lines,
      secondary: alt?.lines.length ? alt.lines : undefined,
      html: sec.html,
      paragraphStarts: sec.paragraphStarts,
      slideStart: slides.length,
      slideCount: sec.slides.length,
      secondaryIsTranslation: alt
        ? (alt.isTranslation ?? defaultSecondaryIsTranslation)
        : false,
    });

    const sectionIndex = sections.length - 1;
    sec.slides.forEach((slide, i) => {
      const altSlide = alt?.slides[i];
      slides.push({
        sectionIndex,
        primary: slide,
        secondary: altSlide?.length ? altSlide : undefined,
      });
    });
  }

  return { sections, slides };
}
