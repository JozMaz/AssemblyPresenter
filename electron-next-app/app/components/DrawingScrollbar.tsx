"use client";

import { useState, useSyncExternalStore } from "react";
import type { InkRect } from "../lib/ink/model";
import {
  scrolledTo,
  scrollRange,
  scrollThumb,
  type ScrollAxis,
  type ScrollRange,
} from "../lib/ink/scroll";
import type { InkStage } from "../lib/ink/stage";

const NO_VIEW: InkRect = { x: 0, y: 0, w: 1280, h: 720 };
const noSubscribe = () => () => {};
const noView = () => NO_VIEW;

interface DrawingScrollbarProps {
  axis: ScrollAxis;
  stage: InkStage | null;
  drawn: InkRect | null;
  disabled: boolean;
  label: string;
  onMove: (view: InkRect) => void;
  onEnd: () => void;
}

export default function DrawingScrollbar({
  axis,
  stage,
  drawn,
  disabled,
  label,
  onMove,
  onEnd,
}: DrawingScrollbarProps) {
  const view = useSyncExternalStore(
    stage?.subscribe ?? noSubscribe,
    stage?.view ?? noView,
    noView,
  );
  const [grab, setGrab] = useState<{ range: ScrollRange; hold: number } | null>(null);
  const range = grab?.range ?? scrollRange(view, drawn, axis);
  const { offset, size } = scrollThumb(view, range, axis);
  const across = axis === "x";
  const percent = (value: number) => `${value * 100}%`;

  const shareAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return across
      ? (e.clientX - box.left) / box.width
      : (e.clientY - box.top) / box.height;
  };
  const drag = (at: number, held: { range: ScrollRange; hold: number }) =>
    onMove(scrolledTo(view, held.range, axis, at - held.hold));
  const release = () => {
    if (!grab) return;
    setGrab(null);
    onEnd();
  };

  return (
    <div
      aria-label={label}
      title={label}
      data-drawing-scroll={axis}
      onPointerDown={(e) => {
        e.preventDefault();
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const at = shareAt(e);
        const onThumb = at >= offset && at <= offset + size;
        const held = { range, hold: onThumb ? at - offset : size / 2 };
        setGrab(held);
        if (!onThumb) drag(at, held);
      }}
      onPointerMove={(e) => {
        if (grab) drag(shareAt(e), grab);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      className={`relative bg-surface-secondary touch-none transition-opacity ${
        across ? "h-5" : "w-5"
      } ${disabled ? "opacity-40" : "cursor-pointer"}`}
    >
      <div
        className={`absolute rounded-full transition-colors ${across ? "inset-y-1" : "inset-x-1"} ${
          grab ? "bg-primary" : "bg-text-muted hover:bg-primary"
        }`}
        style={
          across
            ? { left: percent(offset), width: percent(size) }
            : { top: percent(offset), height: percent(size) }
        }
      />
    </div>
  );
}
