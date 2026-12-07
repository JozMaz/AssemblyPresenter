"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "../lib/i18n/context";
import { formatClock, formatSeconds, isVideoImage } from "../lib/graphics";
import { revealInList } from "../lib/listReveal";
import type { ApiItem } from "../lib/types";
import type { VideoTransportView } from "../lib/videoTransport";
import GraphicFrame from "./GraphicFrame";
import Icon from "./Icon";
import VideoTransportBar from "./VideoTransportBar";

export interface SlidesVideo {
  imageId: string;
  view: VideoTransportView;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
}

interface GraphicSlidesProps {
  currentSong: ApiItem;
  activeStepIndex: number;
  liveStepIndex: number;
  isLive: boolean;
  blackout: boolean;
  paused: boolean;
  video?: SlidesVideo;
  onTogglePause: () => void;
  onGoToStep: (idx: number) => void;
  onEdit?: () => void;
}

export default function GraphicSlides({
  currentSong,
  activeStepIndex,
  liveStepIndex,
  isLive,
  blackout,
  paused,
  video,
  onTogglePause,
  onGoToStep,
  onEdit,
}: GraphicSlidesProps) {
  const { t, lang } = useI18n();
  const activeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSongIdRef = useRef<string | null>(null);
  const meta = currentSong.graphicMeta;
  const images = meta?.images ?? [];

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

  if (!meta) return null;

  const transitionName =
    meta.transition === "dip"
      ? t.graphicsEditor.dip
      : meta.transition === "blur"
        ? t.graphicsEditor.blur
        : t.graphicsEditor.dissolve;
  const slideshow = meta.autoplay && images.length > 1;
  const running = slideshow && isLive && !paused && !blackout;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {images.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 border-b border-border text-[11px] text-text-secondary">
          <span className="flex items-center gap-1">
            <Icon name="Blend" size={12} className="text-text-muted" />
            {meta.transitionMs > 0
              ? t.graphicSlides.transition(
                  transitionName,
                  formatSeconds(meta.transitionMs / 1000, lang),
                )
              : t.graphicSlides.noTransition}
          </span>
          {slideshow && (
            <span className="flex items-center gap-1.5 min-w-0">
              <Icon
                name="Repeat"
                size={12}
                className={running ? "text-primary" : "text-text-muted"}
              />
              <span className={running ? "font-semibold text-primary" : ""}>
                {t.graphicSlides.slideshow(
                  formatSeconds(meta.intervalSec, lang),
                )}
              </span>
              {!isLive ? (
                <span className="text-text-muted truncate">
                  · {t.graphicSlides.startsWhenLive}
                </span>
              ) : (
                <>
                  {paused && (
                    <span className="text-amber-500 font-semibold">
                      · {t.graphicSlides.paused}
                    </span>
                  )}
                  <button
                    onClick={onTogglePause}
                    className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border border-border text-text-secondary hover:bg-primary hover:border-primary hover:text-white transition-colors"
                  >
                    <Icon name={paused ? "Play" : "Pause"} size={10} />
                    {paused ? t.graphicSlides.resume : t.graphicSlides.pause}
                  </button>
                </>
              )}
            </span>
          )}
        </div>
      )}

      {video && (
        <div className="shrink-0 px-3 py-2 border-b border-border">
          <VideoTransportBar
            view={video.view}
            onToggle={video.onToggle}
            onSeek={video.onSeek}
          />
        </div>
      )}

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
        {images.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Icon name="ImageOff" size={24} className="text-text-muted" />
            <p className="text-xs text-text-muted">{t.graphicSlides.empty}</p>
            {onEdit && (
              <button
                onClick={onEdit}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-primary text-white hover:bg-primary-hover transition-colors"
              >
                <Icon name="ImagePlus" size={12} />
                {t.graphicSlides.addPhotos}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
            {images.map((image, idx) => {
              const isLiveStep = idx === liveStepIndex;
              const isPreselected = idx === activeStepIndex && !isLiveStep;
              const isVideo = isVideoImage(image);
              return (
                <button
                  key={image.id}
                  ref={isLiveStep || isPreselected ? activeRef : null}
                  onClick={() => onGoToStep(idx)}
                  title={`${image.name || t.graphicSlides.photo(idx + 1)}\n${t.graphicSlides.clickHint}${isVideo ? `\n${t.graphicSlides.videoHint}` : ""}`}
                  className={`relative text-left rounded-md border p-1 transition-colors ${
                    isLiveStep
                      ? "bg-primary border-primary"
                      : isPreselected
                        ? "bg-amber-500/20 border-amber-500"
                        : "bg-surface-secondary/50 border-border hover:bg-surface-hover"
                  }`}
                >
                  <GraphicFrame
                    file={image.thumb}
                    zoom={image.zoom}
                    sizes="240px"
                    className="rounded"
                  >
                    <span
                      className={`absolute left-1 top-1 min-w-5 px-1 rounded text-[10px] font-semibold text-center tabular-nums ${
                        isLiveStep
                          ? "bg-primary text-white"
                          : "bg-black/60 text-white"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    {isVideo && (
                      <span className="absolute left-1 bottom-1 flex items-center gap-0.5 px-1 rounded bg-black/60 text-white text-[10px] font-semibold tabular-nums">
                        <Icon name="Film" size={10} />
                        {image.duration
                          ? formatClock(image.duration)
                          : t.graphicSlides.video}
                      </span>
                    )}
                  </GraphicFrame>
                  <div
                    className={`px-0.5 pt-1 text-[10px] truncate ${
                      isLiveStep ? "text-white" : "text-text-secondary"
                    }`}
                  >
                    {image.name || t.graphicSlides.photo(idx + 1)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
