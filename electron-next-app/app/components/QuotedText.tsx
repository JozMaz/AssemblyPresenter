"use client";

import { Fragment } from "react";
import { PARAGRAPH_GAP } from "../lib/messageSlides";

interface QuotedTextProps {
  text: string;
  range: [number, number];
  live: boolean;
  paragraphStarts?: number[];
}

interface Paragraph {
  start: number;
  text: string;
}

function splitParagraphs(text: string, starts: number[] | undefined): Paragraph[] {
  if (!starts || starts.length < 2) return [{ start: 0, text }];
  return starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] - 1 : text.length;
    return { start, text: text.slice(start, end) };
  });
}

export default function QuotedText({
  text,
  range,
  live,
  paragraphStarts,
}: QuotedTextProps) {
  const paragraphs = splitParagraphs(text, paragraphStarts);
  const separate = paragraphs.length > 1;
  const dim = live ? "opacity-70" : "opacity-55";
  const markClass = live
    ? "bg-white/25 text-white"
    : "bg-tone-match/25 text-text-primary";
  return (
    <>
      {paragraphs.map((paragraph, i) => {
        const clamp = (at: number) =>
          Math.max(0, Math.min(paragraph.text.length, at - paragraph.start));
        const start = clamp(range[0]);
        const end = clamp(range[1]);
        const body =
          end > start ? (
            <>
              <span className={dim}>{paragraph.text.slice(0, start)}</span>
              <mark
                data-quote
                className={`rounded-sm box-decoration-clone ${markClass}`}
              >
                {paragraph.text.slice(start, end)}
              </mark>
              <span className={dim}>{paragraph.text.slice(end)}</span>
            </>
          ) : (
            <span className={dim}>{paragraph.text}</span>
          );
        return separate ? (
          <div key={paragraph.start} style={i > 0 ? { marginTop: `${PARAGRAPH_GAP}em` } : undefined}>
            {body}
          </div>
        ) : (
          <Fragment key={paragraph.start}>{body}</Fragment>
        );
      })}
    </>
  );
}
