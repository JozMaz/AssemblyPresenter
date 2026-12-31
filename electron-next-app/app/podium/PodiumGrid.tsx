"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { formatClock } from "../lib/graphics";
import { tileUrl, type PodiumState } from "../lib/podium";

const IMAGE_RETRY_MS = 1500;
const IMAGE_TRIES = 40;

interface PodiumGridProps {
  state: PodiumState;
  onJump: (index: number) => void;
}

function TileImage({ image }: { image: string }) {
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <Image
      src={tileUrl(image, attempt)}
      alt=""
      fill
      unoptimized
      sizes="25vw"
      loading="lazy"
      draggable={false}
      onError={() => {
        if (attempt >= IMAGE_TRIES || timer.current) return;
        timer.current = setTimeout(() => {
          timer.current = null;
          setAttempt((n) => n + 1);
        }, IMAGE_RETRY_MS);
      }}
      className="object-contain select-none"
    />
  );
}

export default function PodiumGrid({ state, onJump }: PodiumGridProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const pictures = state.source === "gallery" || state.source === "powerpoint";

  useEffect(() => {
    const el = activeRef.current;
    if (!el) return;
    const view = el.closest("[data-podium-scroll]");
    const taller = view !== null && el.offsetHeight > view.clientHeight - 32;
    el.scrollIntoView({
      block: pictures ? "nearest" : taller ? "start" : "center",
      behavior: "smooth",
    });
  }, [state.index, state.deck, pictures]);

  if (!pictures) {
    return (
      <div className="max-w-6xl mx-auto flex flex-col gap-3">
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
              className={`w-full scroll-my-4 flex items-start gap-5 rounded-2xl border-[3px] px-5 py-4 text-left transition-[border-color,background-color,transform] active:scale-[0.99] disabled:active:scale-100 ${
                active ? "border-primary bg-primary/15" : "border-border bg-surface"
              }`}
            >
              <span
                className={`shrink-0 w-40 pt-1 text-lg font-bold uppercase tracking-wide leading-tight break-words ${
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
                      className={`text-[28px] leading-snug line-clamp-2 break-words ${
                        active ? "text-text-primary font-medium" : "text-text-secondary"
                      }`}
                    >
                      {line}
                    </span>
                  ))
                ) : (
                  <span className="block text-[28px] leading-snug text-text-muted">…</span>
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
                <TileImage key={tile.image} image={tile.image} />
                <span
                  className={`absolute left-2 bottom-2 max-w-[85%] truncate px-2.5 py-0.5 rounded-md text-lg font-bold ${
                    active ? "bg-primary text-white" : "bg-black/60 text-white"
                  }`}
                >
                  {tile.label}
                </span>
                {tile.video !== undefined && (
                  <span className="absolute right-2 bottom-2 flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-black/60 text-white text-lg font-bold tabular-nums">
                    <Icon name="Film" size={18} />
                    {tile.video > 0 && formatClock(tile.video)}
                  </span>
                )}
              </>
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-5xl font-semibold text-text-muted">
                {tile.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
