"use client";

import { useEffect, useState } from "react";
import type { PodiumStatus } from "../lib/podium";

export function usePodiumStatus(): PodiumStatus {
  const [status, setStatus] = useState<PodiumStatus>({
    enabled: false,
    locked: false,
    connected: 0,
    speaker: null,
    drawAllowed: true,
  });

  useEffect(() => {
    let pushed = false;
    let dropped = false;
    void window.api?.podiumSettings?.().then((settings) => {
      if (dropped || pushed || !settings) return;
      setStatus({
        enabled: settings.enabled,
        locked: settings.locked,
        connected: settings.devices.filter((device) => device.connected).length,
        speaker: settings.speaker ?? null,
        drawAllowed: settings.drawAllowed !== false,
      });
    });
    const off = window.api?.onPodiumStatus?.((next) => {
      pushed = true;
      setStatus(next);
    });
    return () => {
      dropped = true;
      off?.();
    };
  }, []);

  return status;
}
