"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export interface OutputFrame {
  html: string;
  blackout: boolean;
}

interface Pending {
  frame: OutputFrame;
  at: number;
}

export function useDelayedOutput(
  html: string,
  blackout: boolean,
  delayMs: number,
): OutputFrame {
  const live = useMemo<OutputFrame>(
    () => ({ html, blackout }),
    [html, blackout],
  );

  const [emitted, setEmitted] = useState<OutputFrame | null>(null);
  const queue = useRef<Pending[]>([]);
  const timer = useRef(0);
  const lastLive = useRef(live);
  const armedDelay = useRef(delayMs);

  const [lastDelay, setLastDelay] = useState(delayMs);
  if (lastDelay !== delayMs) {
    setLastDelay(delayMs);
    setEmitted(null);
  }

  useEffect(() => {
    const changed = lastLive.current !== live;
    lastLive.current = live;

    if (armedDelay.current !== delayMs) {
      armedDelay.current = delayMs;
      queue.current = [];
    }

    if (delayMs <= 0) {
      queue.current = [];
      window.clearTimeout(timer.current);
      timer.current = 0;
      return;
    }

    if (changed) queue.current.push({ frame: live, at: performance.now() });

    function arm() {
      window.clearTimeout(timer.current);
      timer.current = 0;
      const next = queue.current[0];
      if (!next) return;
      timer.current = window.setTimeout(
        () => {
          timer.current = 0;
          const now = performance.now();
          let due: OutputFrame | null = null;
          while (queue.current.length && queue.current[0].at + delayMs <= now) {
            due = queue.current.shift()!.frame;
          }
          if (due) setEmitted(due);
          arm();
        },
        Math.max(0, next.at + delayMs - performance.now()),
      );
    }

    arm();
  }, [live, delayMs]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return delayMs > 0 && emitted ? emitted : live;
}
