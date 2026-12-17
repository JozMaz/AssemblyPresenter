import type { MessageChunk, MessageMeta } from "./types";

const VIEW_WIDTH = 1920;
const TEXT_WIDTH = VIEW_WIDTH * (1 - 2 * 0.02 - 2 * 0.04);
const TEXT_HEIGHT = 860;
const FULL_FONT = VIEW_WIDTH * 0.04 * 1.2;
const LINE_HEIGHT = 1.3;
export const PARAGRAPH_GAP = 0.5;
const TINY_LINES = 2;
const TINY_CHARS = 120;
const GROUP_CHARS = 400;
const FORWARD_PENALTY = 0.01;

const GLUED_WORDS = /(?<=^|[\s\u00a0(\[„"«])(a|i|o|u|w|z|że|ze|we)[ \t]+/giu;
const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

let measurer: HTMLDivElement | null = null;
let fontReady: Promise<unknown> | null = null;
const slideCache = new WeakMap<MessageChunk[], number[][]>();

function measureBox(): HTMLDivElement {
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
      fontSize: `${FULL_FONT}px`,
      lineHeight: String(LINE_HEIGHT),
      whiteSpace: "pre-wrap",
      textAlign: "justify",
    });
    document.body.appendChild(measurer);
  }
  return measurer;
}

function heightOf(parts: string[]): number {
  const box = measureBox();
  box.replaceChildren(
    ...parts.map((part, i) => {
      const paragraph = document.createElement("div");
      paragraph.textContent = part.replace(GLUED_WORDS, "$1\u00a0");
      if (i > 0) paragraph.style.marginTop = `${PARAGRAPH_GAP}em`;
      return paragraph;
    }),
  );
  return box.scrollHeight;
}

function fontLoaded(): Promise<unknown> {
  fontReady ??= document.fonts
    .load(`400 ${FULL_FONT}px ${getComputedStyle(measureBox()).fontFamily}`)
    .catch(() => undefined);
  return fontReady;
}

export function messageChunkText(
  chunks: MessageChunk[],
  index: number,
): string {
  const chunk = chunks[index];
  const opens = index === 0 || chunks[index - 1].pnum !== chunk.pnum;
  return `${chunk.pnum}. ${opens ? "" : "... "}${chunk.text}`;
}

export async function messageSlides(
  chunks: MessageChunk[],
): Promise<number[][]> {
  const cached = slideCache.get(chunks);
  if (cached) return cached;
  await fontLoaded();

  const n = chunks.length;
  const texts = chunks.map((_, i) => messageChunkText(chunks, i));
  const whole = chunks.map(
    (chunk, i) =>
      chunks[i - 1]?.pnum !== chunk.pnum && chunks[i + 1]?.pnum !== chunk.pnum,
  );
  const tinyHeight = FULL_FONT * LINE_HEIGHT * TINY_LINES + 1;
  const tiny = texts.map(
    (text, i) =>
      whole[i] && text.length <= TINY_CHARS && heightOf([text]) <= tinyHeight,
  );
  const fits = (from: number, to: number) =>
    heightOf(texts.slice(from, to + 1)) <= TEXT_HEIGHT;

  const best = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let j = 0; j < n; j++) {
    best[j + 1] = best[j] + 1;
    from[j + 1] = j;
    if (!whole[j]) continue;
    let host = tiny[j] ? -1 : j;
    let chars = texts[j].length;
    for (let i = j - 1; i >= 0; i--) {
      if (!whole[i]) break;
      if (!tiny[i]) {
        if (host !== -1) break;
        host = i;
      }
      chars += texts[i].length + 1;
      if (chars > GROUP_CHARS || !fits(i, j)) break;
      const cost =
        best[i] + 1 + (host === -1 ? 0 : (host - i) * FORWARD_PENALTY);
      if (cost < best[j + 1]) {
        best[j + 1] = cost;
        from[j + 1] = i;
      }
    }
  }

  const slides: number[][] = [];
  for (let end = n; end > 0; end = from[end]) {
    const slide: number[] = [];
    for (let k = from[end]; k < end; k++) slide.push(k);
    slides.unshift(slide);
  }
  slideCache.set(chunks, slides);
  return slides;
}

export function messageSlideHtml(parts: string[]): string | undefined {
  if (parts.length < 2) return undefined;
  return parts
    .map((part, i) => {
      const style = i > 0 ? ` style="margin-top: ${PARAGRAPH_GAP}em"` : "";
      const text = part.replace(/[&<>"']/g, (c) => ESCAPES[c]);
      return `<div${style}>${text}</div>`;
    })
    .join("");
}

export function messageParagraphStarts(parts: string[]): number[] | undefined {
  if (parts.length < 2) return undefined;
  const starts = [0];
  for (const part of parts.slice(0, -1)) starts.push(starts[starts.length - 1] + part.length + 1);
  return starts;
}

export function sectionOfChunk(meta: MessageMeta, chunkIdx: number): number {
  return meta.chunkStarts
    ? meta.chunkStarts.findLastIndex((start) => start <= chunkIdx)
    : chunkIdx;
}

export function sectionOfParagraph(meta: MessageMeta, pnum: number): number {
  return (meta.lastPnums ?? meta.pnums).findIndex((last) => last >= pnum);
}
