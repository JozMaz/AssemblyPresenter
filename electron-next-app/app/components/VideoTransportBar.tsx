"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useI18n } from "../lib/i18n/context";
import { formatClock } from "../lib/graphics";
import {
  SYNC_INTERVAL_MS,
  transportPosition,
  type VideoTransportView,
} from "../lib/videoTransport";
import Icon from "./Icon";

const SEEK_CLASS = `flex-1 min-w-0 h-3 appearance-none bg-transparent cursor-pointer outline-none disabled:cursor-default
  [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full
  [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--primary)_var(--fill),var(--border-secondary)_var(--fill))]
  [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-125`;

interface VideoTransportBarProps {
  view: VideoTransportView;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
}

export default function VideoTransportBar({
  view,
  onToggle,
  onSeek,
}: VideoTransportBarProps) {
  const { t } = useI18n();
  const [ticked, setTicked] = useState<{
    view: VideoTransportView;
    position: number;
  } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  useEffect(() => {
    if (!view.transport.playing) return;
    const tick = () =>
      setTicked({
        view,
        position: transportPosition(view.transport, Date.now(), view.duration),
      });
    const frame = requestAnimationFrame(tick);
    const timer = setInterval(tick, SYNC_INTERVAL_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, [view]);

  const live =
    view.transport.playing && ticked?.view === view
      ? ticked.position
      : view.transport.position;
  const position = dragging ?? live;
  const known = view.duration > 0;
  const fill = known ? Math.min(100, (position / view.duration) * 100) : 0;

  const commit = (target: HTMLInputElement) => {
    if (dragging !== null) onSeek(dragging);
    setDragging(null);
    target.blur();
  };

  return (
    <div className="flex items-center gap-2 min-w-0">
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggle}
        title={`${view.intent ? t.videoTransport.pause : t.videoTransport.play} (${t.videoTransport.space})`}
        className="shrink-0 w-7 h-7 flex items-center justify-center rounded-full bg-primary text-white hover:bg-primary-hover transition-colors"
      >
        <Icon
          name={view.intent ? "Pause" : "Play"}
          size={13}
          className={view.intent ? "" : "translate-x-px"}
        />
      </button>
      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-text-primary">
        {formatClock(position)}
      </span>
      <input
        type="range"
        min={0}
        max={known ? view.duration : 1}
        step={0.1}
        value={known ? Math.min(position, view.duration) : 0}
        disabled={!known}
        aria-label={t.videoTransport.seek}
        onChange={(e) => setDragging(Number(e.target.value))}
        onPointerUp={(e) => commit(e.currentTarget)}
        onKeyUp={(e) => commit(e.currentTarget)}
        onBlur={() => setDragging(null)}
        className={SEEK_CLASS}
        style={{ "--fill": `${fill}%` } as CSSProperties}
      />
      <span className="shrink-0 text-[11px] tabular-nums text-text-muted">
        {known ? formatClock(view.duration) : "–:––"}
      </span>
    </div>
  );
}
