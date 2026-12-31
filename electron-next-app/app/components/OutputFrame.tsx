"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OutputId } from "../lib/outputs";
import type { OverlayConfig } from "../lib/types";
import { IDLE_TRANSPORT, type VideoTransport } from "../lib/videoTransport";

const VIEW_WIDTH = 1920;
const VIEW_HEIGHT = 1080;

interface OutputFrameProps {
  html: string;
  blackout: boolean;
  media?: VideoTransport;
  bg?: string;
  overlay?: boolean;
  boxed?: boolean;
  overlayConfig?: OverlayConfig;
  dividerWidth?: number;
  fadeMs?: number;
  bibleScale?: number;
  messageScale?: number;
  tightLabels?: boolean;
  onFit?: (ratio: number) => void;
  inkOutput?: OutputId;
}

const CHECKER =
  "repeating-conic-gradient(#3a3a3a 0% 25%, #2a2a2a 0% 50%) 0 0 / 16px 16px";

export default function OutputFrame({
  html,
  blackout,
  media = IDLE_TRANSPORT,
  bg,
  overlay,
  boxed,
  overlayConfig,
  dividerWidth,
  fadeMs,
  bibleScale,
  messageScale,
  tightLabels,
  onFit,
  inkOutput,
}: OutputFrameProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0);
  const [ready, setReady] = useState(false);

  const config = useMemo(
    () => ({
      bg,
      dividerWidth,
      fadeMs,
      bibleScale,
      messageScale,
      tightLabels,
      ...overlayConfig,
      boxed: boxed ?? overlay ?? false,
    }),
    [
      bg,
      dividerWidth,
      fadeMs,
      bibleScale,
      messageScale,
      tightLabels,
      overlayConfig,
      boxed,
      overlay,
    ],
  );

  const latest = useRef({ html, blackout, media, config });

  useEffect(() => {
    latest.current = { html, blackout, media, config };
  }, [html, blackout, media, config]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setScale(box.clientWidth / VIEW_WIDTH);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  const push = useCallback((message: unknown) => {
    frameRef.current?.contentWindow?.postMessage(message, "*");
  }, []);

  const pushAll = useCallback(() => {
    const { html, blackout, media, config } = latest.current;
    push({ type: "view-config", config });
    push({ type: "view-media", media });
    push({ type: "view-update", html });
    push({ type: "view-blackout", active: blackout });
  }, [push]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const data = e.data as { type?: string; ratio?: unknown } | null;
      if (data?.type === "view-fit") {
        if (typeof data.ratio === "number") onFit?.(data.ratio);
        return;
      }
      if (data?.type !== "view-ready") return;
      setReady(true);
      pushAll();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pushAll, onFit]);

  useEffect(() => {
    if (ready) push({ type: "view-config", config });
  }, [config, ready, push]);

  useEffect(() => {
    if (ready) push({ type: "view-update", html });
  }, [html, ready, push]);

  useEffect(() => {
    if (ready) push({ type: "view-blackout", active: blackout });
  }, [blackout, ready, push]);

  useEffect(() => {
    if (ready) push({ type: "view-media", media });
  }, [media, ready, push]);

  useEffect(() => {
    const api = window.api;
    if (!ready || !inkOutput || !api?.inkPreview) return;
    let synced = false;
    let dropped = false;
    const off = api.onInk?.(({ output, message }) => {
      if (synced && output === inkOutput) push({ type: "view-ink", message });
    });
    void api.inkPreview(inkOutput).then((messages) => {
      if (dropped) return;
      for (const message of messages ?? []) push({ type: "view-ink", message });
      synced = true;
    });
    return () => {
      dropped = true;
      off?.();
    };
  }, [ready, inkOutput, push]);

  return (
    <div
      ref={boxRef}
      className={`relative w-full overflow-hidden rounded ${
        overlay ? "" : "bg-black"
      }`}
      style={{
        aspectRatio: `${VIEW_WIDTH} / ${VIEW_HEIGHT}`,
        background: overlay ? CHECKER : undefined,
      }}
    >
      <iframe
        ref={frameRef}
        src={overlay ? "hdmi-view.html?overlay=1" : "hdmi-view.html"}
        title="output"
        scrolling="no"
        onLoad={() => setReady(true)}
        style={{
          width: VIEW_WIDTH,
          height: VIEW_HEIGHT,
          border: 0,
          position: "absolute",
          top: 0,
          left: 0,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          pointerEvents: "none",
          visibility: scale > 0 ? "visible" : "hidden",
        }}
      />
    </div>
  );
}
