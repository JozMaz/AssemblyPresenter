"use client";

import { useSyncExternalStore } from "react";
import type { InkStage } from "../lib/ink/stage";

export default function DrawingFrame({ stage }: { stage: InkStage }) {
  const ratio = useSyncExternalStore(
    stage.subscribe,
    () => {
      const { w, h } = stage.view();
      return Number((w / h).toFixed(3));
    },
    () => 16 / 9,
  );

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden pointer-events-none [container-type:size]">
      <div
        data-drawing-frame
        className="shrink-0 shadow-[0_0_0_9999px_rgba(71,85,105,0.28)]"
        style={{ aspectRatio: ratio, width: `min(100cqw, ${ratio * 100}cqh)` }}
      />
    </div>
  );
}
