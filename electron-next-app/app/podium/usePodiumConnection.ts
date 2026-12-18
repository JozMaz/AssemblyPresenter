"use client";

import { useCallback, useEffect, useState } from "react";
import {
  applyFrontMessage,
  INITIAL_FRONT_VIEW,
  type PodiumCommand,
  type PodiumPairError,
} from "../lib/podium";

export type PodiumPhase = "loading" | "setup" | "pairing" | "connected";

export function usePodiumConnection() {
  const [view, setView] = useState(INITIAL_FRONT_VIEW);
  const [pairError, setPairError] = useState<PodiumPairError | null>(null);
  const [pairingWith, setPairingWith] = useState<string | null>(null);

  useEffect(() => {
    let dropped = false;
    const off = window.api?.onPodiumFront?.((message) => {
      if (!dropped) setView((current) => applyFrontMessage(current, message));
    });
    void window.api
      ?.podiumFrontCurrent?.()
      .then((snapshot) => {
        if (!dropped && snapshot) {
          setView((current) => applyFrontMessage(current, snapshot, true));
        }
      })
      .catch(() => {});
    return () => {
      dropped = true;
      off?.();
    };
  }, []);

  const send = useCallback(async (cmd: PodiumCommand): Promise<boolean> => {
    try {
      return (await window.api?.podiumFrontSend?.(cmd)) === true;
    } catch {
      return false;
    }
  }, []);

  const pair = useCallback(
    async (where: string | { address: string; port: number }, name: string) => {
      setPairError(null);
      setPairingWith(name);
      try {
        const result = await window.api?.podiumLinkPair?.(where);
        if (!result?.ok) setPairError(result?.ok === false ? result.error : "unreachable");
      } catch {
        setPairError("unreachable");
      } finally {
        setPairingWith(null);
      }
    },
    [],
  );

  const cancelPairing = useCallback(() => {
    void window.api?.podiumLinkCancel?.().catch(() => {});
  }, []);

  const forget = useCallback(async () => {
    setPairError(null);
    await window.api?.podiumLinkForget?.().catch(() => false);
  }, []);

  const { link, state } = view;
  const phase: PodiumPhase =
    pairingWith !== null
      ? "pairing"
      : link.state === "loading"
        ? "loading"
        : link.state === "unpaired"
          ? "setup"
          : "connected";

  return {
    phase,
    link,
    state,
    pairError,
    pairingWith: pairingWith ?? "",
    send,
    pair,
    cancelPairing,
    forget,
  };
}
