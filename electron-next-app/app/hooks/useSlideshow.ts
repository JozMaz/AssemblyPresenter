"use client";

import { useEffect, useEffectEvent } from "react";
import { slideshowDelayMs } from "../lib/graphics";
import type { ApiItem } from "../lib/types";

interface SlideshowArgs {
  live: ApiItem | null;
  stepAt: number;
  blackout: boolean;
  paused: boolean;
  onAdvance: (itemId: string) => void;
}

export function useSlideshow({
  live,
  stepAt,
  blackout,
  paused,
  onAdvance,
}: SlideshowArgs) {
  const meta = live?.isGraphic ? live.graphicMeta : undefined;
  const itemId = live?.id ?? null;
  const delay =
    meta && meta.autoplay && meta.images.length > 1 && !blackout && !paused
      ? slideshowDelayMs(meta)
      : null;

  const advance = useEffectEvent((id: string) => onAdvance(id));

  useEffect(() => {
    if (delay === null || itemId === null) return;
    const timer = setTimeout(() => advance(itemId), delay);
    return () => clearTimeout(timer);
  }, [delay, itemId, stepAt]);
}
