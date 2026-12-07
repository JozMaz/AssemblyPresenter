"use client";

import { useEffect, useEffectEvent } from "react";
import {
  isVideoImage,
  SLIDESHOW_REST_MS,
  slideshowDelayMs,
} from "../lib/graphics";
import type { ApiItem } from "../lib/types";

interface SlideshowArgs {
  live: ApiItem | null;
  stepAt: number;
  blackout: boolean;
  paused: boolean;
  videoEnded: boolean;
  onAdvance: (itemId: string) => void;
}

export function useSlideshow({
  live,
  stepAt,
  blackout,
  paused,
  videoEnded,
  onAdvance,
}: SlideshowArgs) {
  const meta = live?.isGraphic ? live.graphicMeta : undefined;
  const itemId = live?.id ?? null;
  const step = meta?.images[stepAt];
  const onVideo = !!step && isVideoImage(step);
  const running =
    !!meta && meta.autoplay && meta.images.length > 1 && !blackout && !paused;
  const delay = !running
    ? null
    : onVideo
      ? videoEnded
        ? SLIDESHOW_REST_MS
        : null
      : slideshowDelayMs(meta);

  const advance = useEffectEvent((id: string) => onAdvance(id));

  useEffect(() => {
    if (delay === null || itemId === null) return;
    const timer = setTimeout(() => advance(itemId), delay);
    return () => clearTimeout(timer);
  }, [delay, itemId, stepAt]);
}
