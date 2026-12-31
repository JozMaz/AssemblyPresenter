"use client";

import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { formatClock } from "../lib/graphics";
import { useI18n } from "../lib/i18n/context";
import { videoEnded, videoPosition, type PodiumVideo } from "../lib/podium";

const TICK_MS = 200;

interface PodiumVideoBarProps {
  video: PodiumVideo;
  disabled: boolean;
  onPlay: (playing: boolean) => void;
}

export default function PodiumVideoBar({ video, disabled, onPlay }: PodiumVideoBarProps) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!video.playing) return;
    const tick = () => setNow(Date.now());
    const frame = requestAnimationFrame(tick);
    const timer = setInterval(tick, TICK_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, [video]);

  const { playing, duration } = video;
  const position = videoPosition(video, now);
  const ended = videoEnded(video);
  const fill = duration > 0 ? (position / duration) * 100 : 0;
  const action = playing ? t.podium.video.pause : ended ? t.podium.video.again : t.podium.video.play;
  const status = playing
    ? t.podium.video.playing
    : ended
      ? t.podium.video.ended
      : t.podium.video.paused;

  return (
    <section
      data-podium-video={playing ? "playing" : ended ? "ended" : "paused"}
      className="shrink-0 flex items-center gap-6 p-3 border-t border-border bg-surface"
    >
      <button
        onPointerDown={(e) => {
          e.preventDefault();
          onPlay(!playing);
        }}
        disabled={disabled}
        className={`w-80 h-24 shrink-0 rounded-2xl border-2 flex items-center justify-center gap-4 text-3xl font-semibold active:scale-[0.97] transition-[transform,background-color,border-color] disabled:opacity-30 ${
          playing
            ? "border-text-primary bg-text-primary text-surface"
            : "border-success-dark bg-success-dark text-white"
        }`}
      >
        <Icon
          name={playing ? "Pause" : ended ? "RotateCcw" : "Play"}
          size={44}
          fill={ended && !playing ? "none" : "currentColor"}
          strokeWidth={ended && !playing ? 2.5 : 1}
        />
        {action}
      </button>
      <div className="flex-1 min-w-0 pr-3">
        <div className="flex items-baseline justify-between gap-4">
          <span className="flex items-center gap-2.5 min-w-0 text-xl font-semibold text-text-secondary">
            <Icon name="Film" size={24} className="shrink-0 self-center" />
            <span className="truncate">{status}</span>
          </span>
          <span className="shrink-0 text-3xl font-semibold tabular-nums">
            {formatClock(position)}
            {duration > 0 && (
              <span className="text-text-muted"> / {formatClock(duration)}</span>
            )}
          </span>
        </div>
        {duration > 0 && (
          <div className="mt-3 h-3 rounded-full overflow-hidden bg-surface-secondary">
            <div
              className={`h-full rounded-full ${playing ? "bg-success" : "bg-text-muted"}`}
              style={{ width: `${fill}%` }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
