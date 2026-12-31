"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import { boundsOfAll, cameraShowing } from "../lib/ink/geometry";
import {
  INK_COLORS,
  INK_WIDTHS,
  type InkCommand,
  type InkRect,
  type InkToolState,
} from "../lib/ink/model";
import { InkStage } from "../lib/ink/stage";
import type { PodiumStatus } from "../lib/podium";
import DrawToolbar, { type InkTools } from "../podium/DrawToolbar";
import DrawingFrame from "./DrawingFrame";
import DrawingScrollbar from "./DrawingScrollbar";
import Icon from "./Icon";

const DRAWING_OUTPUT = "out3";
const MOVE_EVERY_MS = 30;
const LET_GO_MS = 450;
const WHEEL_ZOOM = 0.0015;

const IDLE_TOOLS: InkToolState = {
  tool: "pen",
  color: INK_COLORS[0].value,
  width: INK_WIDTHS[1],
  canUndo: false,
  empty: true,
  full: false,
};

const send = (command: InkCommand) => window.api?.podiumInkCommand?.(command);

const TOOLS: InkTools = {
  setTool: (tool) => send({ action: "tool", tool }),
  setColor: (color) => send({ action: "color", color }),
  setWidth: (width) => send({ action: "width", width }),
  undo: () => send({ action: "undo" }),
  clear: () => send({ action: "clear" }),
  zoomBy: (factor) => send({ action: "zoom", factor }),
  showAll: () => send({ action: "showAll" }),
};

function createMover(lead: (view: InkRect | null) => void) {
  let next: InkRect | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let letGo: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    if (!next) return;
    send({ action: "move", x: next.x + next.w / 2, y: next.y + next.h / 2 });
    next = null;
    timer = setTimeout(flush, MOVE_EVERY_MS);
  };
  const stop = () => {
    if (letGo) clearTimeout(letGo);
    letGo = null;
  };
  return {
    move(view: InkRect) {
      stop();
      lead(view);
      next = view;
      if (!timer) flush();
    },
    end() {
      stop();
      letGo = setTimeout(() => lead(null), LET_GO_MS);
    },
    dispose() {
      stop();
      if (timer) clearTimeout(timer);
    },
  };
}

interface DrawingPanelProps {
  status: PodiumStatus;
  onScreen: boolean;
  onToggleScreen: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export default function DrawingPanel({
  status,
  onScreen,
  onToggleScreen,
  onOpenSettings,
  onClose,
}: DrawingPanelProps) {
  const { t } = useI18n();
  const boardRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<InkStage | null>(null);
  const [drawn, setDrawn] = useState<InkRect | null>(null);
  const speaker = status.speaker;
  const active = status.enabled && !status.locked && speaker?.active === true;

  useEffect(() => {
    const root = boardRef.current;
    const api = window.api;
    if (!root) return;
    const next = new InkStage(root);
    let synced = false;
    let dropped = false;
    let measuring: ReturnType<typeof setTimeout> | null = null;
    const measure = () => {
      measuring ??= setTimeout(() => {
        measuring = null;
        setDrawn(boundsOfAll(next.follower.strokes.list()));
      }, 120);
    };
    const off = api?.onInk?.(({ output, message }) => {
      if (!synced || output !== DRAWING_OUTPUT) return;
      next.receive(message);
      measure();
    });
    void api?.inkPreview?.(DRAWING_OUTPUT).then((messages) => {
      if (dropped) return;
      for (const message of messages ?? []) next.receive(message);
      synced = true;
      next.start();
      setStage(next);
      measure();
    });
    return () => {
      dropped = true;
      off?.();
      if (measuring) clearTimeout(measuring);
      next.destroy();
    };
  }, []);

  const mover = useMemo(
    () => (stage ? createMover((view) => stage.lead(view)) : null),
    [stage],
  );
  useEffect(() => () => mover?.dispose(), [mover]);

  useEffect(() => {
    const root = boardRef.current;
    if (!root || !stage || !mover || !active) return;
    let grab: { id: number; x: number; y: number; view: InkRect } | null = null;
    const scaleOf = (view: InkRect) =>
      cameraShowing(view, root.clientWidth, root.clientHeight).scale;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      if (grab) return;
      root.setPointerCapture(e.pointerId);
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, view: stage.view() };
    };
    const move = (e: PointerEvent) => {
      if (!grab || grab.id !== e.pointerId) return;
      const scale = scaleOf(grab.view);
      mover.move({
        ...grab.view,
        x: grab.view.x - (e.clientX - grab.x) / scale,
        y: grab.view.y - (e.clientY - grab.y) / scale,
      });
    };
    const up = (e: PointerEvent) => {
      if (!grab || grab.id !== e.pointerId) return;
      grab = null;
      mover.end();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (grab) return;
      const box = root.getBoundingClientRect();
      const camera = cameraShowing(stage.view(), root.clientWidth, root.clientHeight);
      send({
        action: "zoom",
        factor: Math.exp(-e.deltaY * WHEEL_ZOOM),
        x: camera.x + (e.clientX - box.left) / camera.scale,
        y: camera.y + (e.clientY - box.top) / camera.scale,
      });
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("wheel", wheel, { passive: false });
    return () => {
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("wheel", wheel);
      if (grab) mover.end();
    };
  }, [stage, mover, active]);

  const problem = !status.enabled
    ? t.drawing.turnedOff
    : status.connected === 0
      ? t.drawing.notConnected
      : status.locked
        ? t.drawing.locked
        : !status.drawAllowed
          ? t.drawing.notAllowed
          : !speaker
            ? t.drawing.oldVersion
            : null;
  const fixable = !status.enabled || (problem !== null && !status.drawAllowed);
  const tools = { ...(speaker ?? IDLE_TOOLS), empty: drawn === null };

  return (
    <section data-drawing-panel className="absolute inset-0 z-20 flex flex-col bg-surface">
      <header className="shrink-0 px-4 pt-3 pb-2.5 border-b border-border">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 truncate text-base font-semibold text-text-primary">
            {t.drawing.title}
          </h2>
          <button
            onClick={onClose}
            className="px-3 py-1 text-xs font-semibold rounded border border-border text-text-primary hover:bg-surface-hover transition-colors"
          >
            {t.podium.close}
          </button>
        </div>
        <p
          data-drawing-status={problem ? "problem" : active ? "drawing" : "slides"}
          className={`mt-1 text-[11px] leading-snug ${
            problem ? "text-amber-500" : active ? "text-success" : "text-text-muted"
          }`}
        >
          {problem ?? (active ? t.drawing.speakerDraws : t.drawing.speakerOnSlides)}
          {fixable && (
            <button onClick={onOpenSettings} className="ml-2 font-semibold text-primary underline">
              {t.drawing.openSettings}
            </button>
          )}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            onClick={() => send({ action: active ? "leave" : "enter" })}
            disabled={problem !== null}
            data-drawing-speaker={active ? "on" : "off"}
            className={`h-8 px-3 flex items-center gap-1.5 rounded border text-xs font-semibold transition-colors disabled:opacity-40 disabled:pointer-events-none ${
              active
                ? "border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                : "border-primary bg-primary text-white hover:bg-primary-hover"
            }`}
          >
            <Icon name={active ? "Presentation" : "PenLine"} size={14} />
            {active ? t.drawing.backToSlides : t.drawing.prepare}
          </button>
          <button
            onClick={onToggleScreen}
            aria-pressed={onScreen}
            data-drawing-screen={onScreen ? "on" : "off"}
            className={`h-8 px-3 flex items-center gap-1.5 rounded border text-xs font-semibold transition-colors ${
              onScreen
                ? "border-success bg-success/15 text-success hover:bg-success/25"
                : "border-border text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            }`}
          >
            <Icon name={onScreen ? "Eye" : "EyeOff"} size={14} />
            {onScreen ? t.drawing.hide : t.drawing.show}
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-[1fr_auto] grid-rows-[1fr_auto]">
        <div className="relative min-w-0 min-h-0">
        <div
          ref={boardRef}
          data-drawing-board
          className={`absolute inset-0 overflow-hidden bg-white touch-none [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:w-full [&>canvas]:h-full ${
            active ? "cursor-grab active:cursor-grabbing" : ""
          }`}
        />
        {stage && <DrawingFrame stage={stage} />}
        </div>
        {(["y", "x"] as const).map((axis) => (
          <DrawingScrollbar
            key={axis}
            axis={axis}
            stage={stage}
            drawn={drawn}
            disabled={!active}
            label={axis === "x" ? t.drawing.scrollX : t.drawing.scrollY}
            onMove={(view) => mover?.move(view)}
            onEnd={() => mover?.end()}
          />
        ))}
      </div>

      <DrawToolbar view={tools} tools={TOOLS} compact clearOnly={!active} />
    </section>
  );
}
