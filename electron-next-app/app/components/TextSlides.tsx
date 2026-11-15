"use client";

import { useEffect, useRef } from "react";
import type { SongPlan } from "../lib/outputPlan";
import type { ApiItem } from "../lib/types";
import { revealInList } from "../lib/listReveal";
import { richTextLines } from "../lib/richText";

interface TextSlidesProps {
  currentSong: ApiItem;
  plan: SongPlan;
  activeStepIndex: number;
  liveStepIndex: number;
  onGoToStep: (idx: number) => void;
}

export default function TextSlides({
  currentSong,
  plan,
  activeStepIndex,
  liveStepIndex,
  onGoToStep,
}: TextSlidesProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSongIdRef = useRef<string | null>(null);

  const focusIndex = activeStepIndex >= 0 ? activeStepIndex : liveStepIndex;

  useEffect(() => {
    const songChanged = lastSongIdRef.current !== currentSong.id;
    lastSongIdRef.current = currentSong.id;

    if (focusIndex < 0) {
      if (songChanged) listRef.current?.scrollTo({ top: 0 });
      return;
    }
    revealInList(
      activeRef.current,
      listRef.current,
      songChanged ? "auto" : "smooth",
    );
  }, [focusIndex, currentSong.id]);

  return (
    <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
      <div className="space-y-1.5">
        {plan.steps.map((step, idx) => {
          const isLive = idx === liveStepIndex;
          const isPreselected = idx === activeStepIndex && !isLive;
          return (
            <button
              key={idx}
              ref={isLive || isPreselected ? activeRef : null}
              data-copy-text={
                isLive || isPreselected
                  ? richTextLines(step.preview.primary.join("")).join("\n")
                  : undefined
              }
              onClick={() => onGoToStep(idx)}
              className={`w-full flex items-start gap-2 text-left rounded-md border px-2 py-1.5 transition-colors ${
                isLive
                  ? "bg-primary border-primary text-white"
                  : isPreselected
                    ? "bg-amber-500/20 border-amber-500 text-text-primary"
                    : "bg-surface-secondary/50 border-border text-text-secondary hover:bg-surface-hover"
              }`}
            >
              <span
                className={`mt-px min-w-6 px-1 py-px shrink-0 rounded text-[10px] font-semibold text-center tabular-nums leading-tight ${
                  isLive ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                }`}
              >
                {idx + 1}
              </span>
              <div
                className="rich-text flex-1 min-w-0 text-xs leading-snug"
                dangerouslySetInnerHTML={{ __html: step.preview.primary.join("") }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
