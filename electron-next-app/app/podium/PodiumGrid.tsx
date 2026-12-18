"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { tileUrl, type PodiumState, type PodiumTarget } from "../lib/podium";

interface PodiumGridProps {
  state: PodiumState;
  target: PodiumTarget;
  onJump: (index: number) => void;
}

export default function PodiumGrid({ state, target, onJump }: PodiumGridProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const pictures = state.source === "gallery" || state.source === "powerpoint";

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: pictures ? "nearest" : "center",
      behavior: "smooth",
    });
  }, [state.index, state.deck, pictures]);

  if (!pictures) {
    return (
      <div className="max-w-5xl mx-auto flex flex-col gap-2">
        {state.tiles.map((tile, index) => {
          const active = index === state.index;
          const lines = tile.lines ?? [];
          return (
            <button
              key={`${state.deck}:${index}`}
              ref={active ? activeRef : undefined}
              data-podium-tile={index}
              aria-current={active ? "true" : undefined}
              disabled={!state.canJump || active}
              onClick={() => onJump(index)}
              className={`w-full flex items-start gap-4 rounded-xl border-2 px-4 py-3 text-left transition-[border-color,background-color,transform] active:scale-[0.99] disabled:active:scale-100 ${
                active ? "border-primary bg-primary/10" : "border-border bg-surface"
              }`}
            >
              <span
                className={`shrink-0 w-32 pt-0.5 text-xs font-semibold uppercase tracking-wide break-words ${
                  active ? "text-primary" : "text-text-muted"
                }`}
              >
                {tile.label}
              </span>
              <span className="flex-1 min-w-0">
                {lines.length > 0 ? (
                  lines.map((line, n) => (
                    <span
                      key={n}
                      className={`text-[17px] leading-snug line-clamp-2 break-words ${
                        active ? "text-text-primary" : "text-text-secondary"
                      }`}
                    >
                      {line}
                    </span>
                  ))
                ) : (
                  <span className="block text-[17px] leading-snug text-text-muted">…</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-3">
      {state.tiles.map((tile, index) => {
        const active = index === state.index;
        return (
          <button
            key={`${state.deck}:${index}`}
            ref={active ? activeRef : undefined}
            data-podium-tile={index}
            aria-current={active ? "true" : undefined}
            disabled={!state.canJump || active}
            onClick={() => onJump(index)}
            className={`relative aspect-video rounded-xl overflow-hidden border-4 text-left transition-[border-color,transform] active:scale-[0.98] disabled:active:scale-100 ${
              active
                ? "border-primary shadow-[0_0_0_3px_rgba(0,0,0,0.25)]"
                : "border-transparent"
            } ${tile.image ? "bg-black" : "bg-surface-secondary"}`}
          >
            {tile.image ? (
              <>
                <Image
                  src={tileUrl(target, tile.image)}
                  alt=""
                  fill
                  unoptimized
                  sizes="25vw"
                  loading="lazy"
                  draggable={false}
                  className="object-contain select-none"
                />
                <span
                  className={`absolute left-1.5 bottom-1.5 max-w-[85%] truncate px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                    active ? "bg-primary text-white" : "bg-black/60 text-white"
                  }`}
                >
                  {tile.label}
                </span>
              </>
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold text-text-muted">
                {tile.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
