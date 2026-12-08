"use client";

import { Fragment, useLayoutEffect, useMemo, useRef } from "react";
import type { LiveTranscript as Transcript } from "../lib/live";

interface Word {
  key: number;
  text: string;
  pending: boolean;
}

interface Sentence {
  key: number;
  words: Word[];
}

const SENTENCE_END = /[.!?…]["”»)]*$/;
const MAX_SENTENCES = 6;

function sentences(transcript: Transcript): Sentence[] {
  const text = transcript.final + transcript.partial;
  const out: Sentence[] = [];
  let current: Sentence | null = null;
  for (const match of text.matchAll(/\S+/g)) {
    const index = match.index ?? 0;
    const word = {
      key: transcript.offset + index,
      text: match[0],
      pending: index >= transcript.final.length,
    };
    if (!current) {
      current = { key: word.key, words: [] };
      out.push(current);
    }
    current.words.push(word);
    if (SENTENCE_END.test(word.text)) current = null;
  }
  const complete = transcript.offset > 0 && out.length > 1 ? out.slice(1) : out;
  return complete.slice(-MAX_SENTENCES);
}

export default function LiveTranscript({
  transcript,
  placeholder,
}: {
  transcript: Transcript;
  placeholder: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => sentences(transcript), [transcript]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [blocks]);

  return (
    <div
      ref={box}
      className="live-transcript h-[4.25rem] overflow-hidden text-[13px] leading-5"
    >
      <div className="min-h-full flex flex-col justify-end pt-4">
        {blocks.length === 0 ? (
          <p className="text-text-muted italic">{placeholder}</p>
        ) : (
          blocks.map((block, index) => (
            <p
              key={block.key}
              className={`transition-colors duration-500 ${
                index === blocks.length - 1 ? "text-text-primary" : "text-text-muted"
              }`}
            >
              {block.words.map((word) => (
                <Fragment key={word.key}>
                  <span className={word.pending ? "live-word live-word-pending" : "live-word"}>
                    {word.text}
                  </span>{" "}
                </Fragment>
              ))}
            </p>
          ))
        )}
      </div>
    </div>
  );
}
