"use client";

import { useCallback, useEffect, useState } from "react";
import {
  EMPTY_PODIUM_STATE,
  mergePodiumState,
  type PodiumCommand,
  type PodiumPairError,
  type PodiumState,
  type PodiumTarget,
} from "../lib/podium";

const RESOLVE_RETRY_MS = 3000;
const RETARGET_AFTER_MS = 6000;

export type PodiumPhase = "loading" | "setup" | "pairing" | "connected";
export type PodiumLink = "connecting" | "open" | "lost" | "revoked";

async function checkAccess(target: PodiumTarget): Promise<boolean | null> {
  try {
    const res = await fetch(
      `${target.base}/podium/check?k=${encodeURIComponent(target.token)}`,
      { cache: "no-store" },
    );
    if (res.status === 401) return false;
    return res.ok ? true : null;
  } catch {
    return null;
  }
}

export function usePodiumConnection() {
  const [phase, setPhase] = useState<PodiumPhase>("loading");
  const [serverName, setServerName] = useState("");
  const [target, setTarget] = useState<PodiumTarget | null>(null);
  const [link, setLink] = useState<PodiumLink>("connecting");
  const [state, setState] = useState<PodiumState>(EMPTY_PODIUM_STATE);
  const [pairError, setPairError] = useState<PodiumPairError | null>(null);
  const [pairingWith, setPairingWith] = useState("");

  useEffect(() => {
    let dropped = false;
    void window.api?.podiumLinkStatus?.().then((status) => {
      if (dropped) return;
      setServerName(status?.serverName ?? "");
      setPhase(status?.paired ? "connected" : "setup");
    });
    return () => {
      dropped = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "connected" || target) return;
    let dropped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      const next = await window.api?.podiumLinkResolve?.();
      if (dropped) return;
      if (next) {
        setServerName(next.serverName);
        setTarget(next);
        return;
      }
      setLink((current) => (current === "revoked" ? current : "lost"));
      timer = setTimeout(attempt, RESOLVE_RETRY_MS);
    };
    void attempt();
    return () => {
      dropped = true;
      if (timer) clearTimeout(timer);
    };
  }, [phase, target]);

  useEffect(() => {
    if (!target) return;
    const source = new EventSource(
      `${target.base}/podium/events?k=${encodeURIComponent(target.token)}`,
    );
    let dropped = false;
    let lostTimer: ReturnType<typeof setTimeout> | null = null;

    const clearLost = () => {
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = null;
    };
    const retarget = () => {
      if (dropped) return;
      dropped = true;
      clearLost();
      source.close();
      setTarget(null);
    };

    source.onopen = () => {
      clearLost();
      setLink("open");
    };
    source.addEventListener("state", (event) => {
      clearLost();
      setLink("open");
      const patch = JSON.parse((event as MessageEvent<string>).data) as Partial<PodiumState>;
      setState((prev) => mergePodiumState(prev, patch));
    });
    source.onerror = () => {
      if (dropped) return;
      setLink("lost");
      if (source.readyState === EventSource.CLOSED) {
        void checkAccess(target).then((ok) => {
          if (dropped) return;
          if (ok === false) {
            dropped = true;
            source.close();
            setLink("revoked");
            return;
          }
          lostTimer ??= setTimeout(retarget, RESOLVE_RETRY_MS);
        });
        return;
      }
      lostTimer ??= setTimeout(retarget, RETARGET_AFTER_MS);
    };

    return () => {
      dropped = true;
      clearLost();
      source.close();
    };
  }, [target]);

  const send = useCallback(
    async (cmd: PodiumCommand): Promise<boolean> => {
      if (!target) return false;
      try {
        const res = await fetch(
          `${target.base}/podium/cmd?k=${encodeURIComponent(target.token)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cmd),
          },
        );
        if (res.status === 401) {
          setLink("revoked");
          return false;
        }
        if (!res.ok) return false;
        const body = (await res.json()) as { ok?: boolean };
        return body.ok === true;
      } catch {
        setLink("lost");
        return false;
      }
    },
    [target],
  );

  const pair = useCallback(
    async (where: string | { address: string; port: number }, name: string) => {
      setPairError(null);
      setPairingWith(name);
      setPhase("pairing");
      const result = await window.api?.podiumLinkPair?.(where);
      if (result?.ok) {
        setServerName(result.serverName);
        setState(EMPTY_PODIUM_STATE);
        setTarget(null);
        setLink("connecting");
        setPhase("connected");
        return;
      }
      setPairError(result?.ok === false ? result.error : "unreachable");
      setPhase("setup");
    },
    [],
  );

  const cancelPairing = useCallback(() => {
    void window.api?.podiumLinkCancel?.();
  }, []);

  const forget = useCallback(async () => {
    await window.api?.podiumLinkForget?.();
    setTarget(null);
    setState(EMPTY_PODIUM_STATE);
    setServerName("");
    setLink("connecting");
    setPairError(null);
    setPhase("setup");
  }, []);

  return {
    phase,
    serverName,
    target,
    link,
    state,
    pairError,
    pairingWith,
    send,
    pair,
    cancelPairing,
    forget,
  };
}
