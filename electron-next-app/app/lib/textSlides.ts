import { joinLines, sentences } from "./ownItems";
import { paragraphsToRichText } from "./richText";
import { normalizeLineBreaks } from "./textUtils";

const VIEW_WIDTH = 1920;
const VIEW_HEIGHT = 1080;
const TEXT_WIDTH = VIEW_WIDTH * (1 - 2 * 0.02 - 2 * 0.04);
const TEXT_HEIGHT = VIEW_HEIGHT * (1 - 2 * 0.03 - 2 * 0.01);
const FILL = 0.85;

const WRAP_MIN = 50;
const WRAP_MAX = 160;
const NEAR_FULL = 0.8;
const FULL_SHARE = 0.4;
const SHORT_LINE = 0.7;

let measurer: HTMLDivElement | null = null;

function measureBox(fontSize: number): HTMLDivElement {
  if (!measurer) {
    measurer = document.createElement("div");
    measurer.setAttribute("aria-hidden", "true");
    Object.assign(measurer.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      visibility: "hidden",
      width: `${TEXT_WIDTH}px`,
      fontFamily: "var(--font-myriad-text), Arial, Helvetica, sans-serif",
      fontWeight: "400",
      lineHeight: "1.3",
      whiteSpace: "normal",
      overflowWrap: "break-word",
      textAlign: "left",
    });
    document.body.appendChild(measurer);
  }
  measurer.style.fontSize = `${fontSize}px`;
  return measurer;
}

export function fitsOnSlide(html: string, fontSize: number): boolean {
  const box = measureBox(fontSize);
  box.innerHTML = html;
  return box.scrollHeight <= TEXT_HEIGHT * FILL;
}

export function pastedParagraphs(text: string): string[] {
  const blocks = normalizeLineBreaks(text)
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    )
    .filter((lines) => lines.length > 0);
  const lengths = blocks.flat().map((line) => line.length);
  if (lengths.length === 0) return [];
  const longest = Math.max(...lengths);
  const hardWrapped =
    lengths.length >= 3 &&
    longest >= WRAP_MIN &&
    longest <= WRAP_MAX &&
    lengths.filter((n) => n >= longest * NEAR_FULL).length >=
      lengths.length * FULL_SHARE;

  const paragraphsOf = (lines: string[]): string[] => {
    if (!hardWrapped) return lines;
    const paragraphs: string[] = [];
    let current: string[] = [];
    for (const line of lines) {
      current.push(line);
      if (line.length < longest * SHORT_LINE) {
        paragraphs.push(joinLines(current));
        current = [];
      }
    }
    if (current.length) paragraphs.push(joinLines(current));
    return paragraphs;
  };

  return blocks.flatMap((lines, i) => [
    ...(i > 0 ? [""] : []),
    ...paragraphsOf(lines),
  ]);
}

type Fits = (paragraphs: string[]) => boolean;

function pack(pieces: string[], fits: Fits): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const next = current ? `${current} ${piece}` : piece;
    if (current && !fits([next])) {
      chunks.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function balance(pieces: string[], count: number, fits: Fits): string[] | null {
  const target = pieces.join(" ").length / count;
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const next = current ? `${current} ${piece}` : piece;
    const overTarget =
      chunks.length < count - 1 &&
      next.length > target &&
      Math.abs(next.length - target) > Math.abs(current.length - target);
    if (current && (overTarget || !fits([next]))) {
      chunks.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks.length === count && chunks.every((chunk) => fits([chunk]))
    ? chunks
    : null;
}

function splitParagraph(paragraph: string, fits: Fits): string[] {
  const pieces = sentences(paragraph).flatMap((sentence) =>
    fits([sentence]) ? [sentence] : pack(sentence.split(/\s+/), fits),
  );
  const greedy = pack(pieces, fits);
  if (greedy.length < 2) return greedy;
  return balance(pieces, greedy.length, fits) ?? greedy;
}

const withoutEdgeGaps = (paragraphs: string[]): string[] => {
  const start = paragraphs.findIndex(Boolean);
  if (start === -1) return [];
  const end = paragraphs.length - [...paragraphs].reverse().findIndex(Boolean);
  return paragraphs.slice(start, end);
};

export function autoSplitSlides(
  paragraphs: string[],
  fontSize: number,
): string[] {
  const fits: Fits = (parts) =>
    fitsOnSlide(paragraphsToRichText(parts), fontSize);
  const units = paragraphs.flatMap((p) =>
    p === "" || fits([p]) ? [p] : splitParagraph(p, fits),
  );

  const slides: string[][] = [];
  let current: string[] = [];
  for (const unit of units) {
    if (unit === "") {
      if (current.length && current[current.length - 1] !== "")
        current.push("");
      continue;
    }
    const next = [...current, unit];
    if (withoutEdgeGaps(current).length && !fits(withoutEdgeGaps(next))) {
      slides.push(withoutEdgeGaps(current));
      current = [unit];
    } else {
      current = next;
    }
  }
  slides.push(withoutEdgeGaps(current));
  return slides.filter((slide) => slide.length > 0).map(paragraphsToRichText);
}
