"use client";

import { useEffect, useState } from "react";

const ONLINE_EVERY_MS = 60000;
const OFFLINE_EVERY_MS = 8000;
const RETRY_MS = 3000;

export function useInternet(enabled: boolean, recheck: unknown): boolean {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(check, ms);
    };

    async function check() {
      const reachable =
        navigator.onLine === false
          ? false
          : ((await window.api?.checkInternet?.().catch(() => false)) ?? true);
      if (stopped) return;
      failures = reachable ? 0 : failures + 1;
      setOffline(navigator.onLine === false || failures >= 2);
      schedule(reachable ? ONLINE_EVERY_MS : failures === 1 ? RETRY_MS : OFFLINE_EVERY_MS);
    }

    const lost = () => {
      failures = 2;
      setOffline(true);
      schedule(OFFLINE_EVERY_MS);
    };
    const back = () => schedule(0);

    window.addEventListener("offline", lost);
    window.addEventListener("online", back);
    schedule(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", back);
    };
  }, [enabled, recheck]);

  return enabled && offline;
}
