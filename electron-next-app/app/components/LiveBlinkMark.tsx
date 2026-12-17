"use client";

import { type CSSProperties, useState } from "react";
import { TONE_COLORS } from "../lib/live";
import type { LiveBlink } from "../lib/liveBlink";

const FRESH_MS = 3000;

function Flash({ blink, className }: { blink: LiveBlink; className: string }) {
  const [fresh] = useState(() => Date.now() - blink.at < FRESH_MS);
  if (!fresh) return null;
  return (
    <span
      aria-hidden
      className={`live-blink ${className}`}
      style={{ "--pulse": TONE_COLORS[blink.tone] } as CSSProperties}
    />
  );
}

export default function LiveBlinkMark({
  blink,
  className = "",
}: {
  blink: LiveBlink | null | undefined;
  className?: string;
}) {
  if (!blink) return null;
  return <Flash key={blink.at} blink={blink} className={className} />;
}
