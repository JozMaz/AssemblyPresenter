"use client";

import { useEffect, useState } from "react";
import { LS_KEYS } from "../lib/constants";
import type { NetStatus } from "../lib/types";
import { usePersistedState } from "./usePersistedState";

const DRAWING_OUTPUT = "out3";

export interface DrawingOutput {
  enabled: boolean;
  status: NetStatus | null;
  setEnabled: (enabled: boolean) => void;
}

export function useDrawingOutput(): DrawingOutput {
  const [enabled, setEnabled, hydrated] = usePersistedState<boolean>(
    LS_KEYS.drawingOutput,
    false,
    (raw) => raw === "true",
  );
  const [status, setStatus] = useState<NetStatus | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    let dropped = false;
    const change = enabled ? window.api?.netStart : window.api?.netStop;
    void change?.(DRAWING_OUTPUT)
      .then((next) => {
        if (!dropped) setStatus(next);
      })
      .catch((err) => console.error("Drawing output could not be changed", err));
    return () => {
      dropped = true;
    };
  }, [enabled, hydrated]);

  return { enabled, status, setEnabled };
}
