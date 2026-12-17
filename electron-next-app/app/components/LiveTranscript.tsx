"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LiveTranscript as Transcript } from "../lib/live";
import Icon from "./Icon";

interface Word {
  key: number;
  text: string;
  pending: boolean;
}

interface Sentence {
  key: number;
  words: Word[];
  signature: string;
}

const SENTENCE_END = /[.!?…]["”»)]*$/;
const MAX_SENTENCES = 400;
const BOTTOM_SLACK = 8;
const HOLD_PX = 40;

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
      current = { key: word.key, words: [], signature: "" };
      out.push(current);
    }
    current.words.push(word);
    if (SENTENCE_END.test(word.text)) current = null;
  }
  const complete = transcript.offset > 0 && out.length > 1 ? out.slice(1) : out;
  const shown = complete.slice(-MAX_SENTENCES);
  for (const sentence of shown) {
    sentence.signature = sentence.words.map((word) => (word.pending ? `~${word.text}` : word.text)).join(" ");
  }
  return shown;
}

const Line = memo(
  function Line({ sentence, tone }: { sentence: Sentence; tone: string }) {
    return (
      <p className={`transition-colors duration-500 ${tone}`}>
        {sentence.words.map((word, index) => (
          <Fragment key={index}>
            <span className={word.pending ? "live-word live-word-pending" : "live-word"}>
              {word.text}
            </span>{" "}
          </Fragment>
        ))}
      </p>
    );
  },
  (before, after) => before.tone === after.tone && before.sentence.signature === after.sentence.signature,
);

const atBottom = (el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop <= BOTTOM_SLACK;

export default function LiveTranscript({
  transcript,
  placeholder,
  toLatest,
}: {
  transcript: Transcript;
  placeholder: string;
  toLatest: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const tallest = useRef(0);
  const follow = useRef(true);
  const gliding = useRef(false);
  const lastTop = useRef(0);
  const [following, setFollowing] = useState(true);
  const blocks = useMemo(() => sentences(transcript), [transcript]);

  const setFollow = useCallback((value: boolean) => {
    follow.current = value;
    setFollowing(value);
  }, []);

  const glide = useCallback((smooth: boolean) => {
    const el = box.current;
    if (!el) return;
    const top = el.scrollHeight - el.clientHeight;
    if (top - el.scrollTop < 1) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!smooth || reduce) {
      el.scrollTop = top;
      return;
    }
    gliding.current = true;
    el.scrollTo({ top, behavior: "smooth" });
  }, []);

  useLayoutEffect(() => {
    const inner = content.current;
    if (inner) {
      inner.style.paddingBottom = "";
      const natural = inner.offsetHeight;
      const gap = tallest.current - natural;
      if (gap > 0 && gap <= HOLD_PX) inner.style.paddingBottom = `${gap}px`;
      else tallest.current = natural;
    }
    if (follow.current) glide(true);
  }, [blocks, glide]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const settle = () => {
      gliding.current = false;
      if (follow.current && !atBottom(el)) glide(false);
    };
    const resized = new ResizeObserver(() => {
      tallest.current = 0;
      if (!follow.current) return;
      gliding.current = false;
      el.scrollTop = el.scrollHeight;
    });
    el.addEventListener("scrollend", settle);
    resized.observe(el);
    return () => {
      el.removeEventListener("scrollend", settle);
      resized.disconnect();
    };
  }, [glide]);

  const last = blocks.length - 1;
  const older = following ? "text-text-muted" : "text-text-secondary";

  return (
    <div className="relative">
      <div
        ref={box}
        onScroll={() => {
          const el = box.current;
          if (!el) return;
          const movedUp = el.scrollTop < lastTop.current - 1;
          lastTop.current = el.scrollTop;
          if (gliding.current) return;
          const bottom = atBottom(el);
          if (bottom && !follow.current) setFollow(true);
          else if (!bottom && movedUp && follow.current) setFollow(false);
        }}
        onWheel={(event) => {
          if (event.deltaY >= 0) return;
          gliding.current = false;
          if (follow.current) setFollow(false);
        }}
        className={`live-transcript overflow-y-auto overscroll-contain text-[13px] leading-5 ${
          following ? "[overflow-anchor:none]" : ""
        }`}
      >
        <div ref={content} className="min-h-full flex flex-col justify-end pt-4 overflow-clip">
          {blocks.length === 0 ? (
            <p className="text-text-muted italic">{placeholder}</p>
          ) : (
            blocks.map((block, index) => (
              <Line key={block.key} sentence={block} tone={index === last ? "text-text-primary" : older} />
            ))
          )}
        </div>
      </div>
      {!following && (
        <button
          onClick={() => {
            setFollow(true);
            glide(true);
          }}
          title={toLatest}
          aria-label={toLatest}
          className="live-card-in absolute right-0 bottom-0 flex items-center justify-center w-6 h-6 rounded-full bg-primary text-white shadow-md hover:opacity-90"
        >
          <Icon name="ArrowDown" size={14} />
        </button>
      )}
    </div>
  );
}
