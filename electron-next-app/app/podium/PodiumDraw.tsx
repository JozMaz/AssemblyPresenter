"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Icon from "../components/Icon";
import { useI18n } from "../lib/i18n/context";
import type { InkEditor, InkPointerKind } from "../lib/ink/editor";
import type { InkLink } from "../lib/ink/link";
import { InkPainter } from "../lib/ink/painter";
import DrawToolbar from "./DrawToolbar";

const IDLE_FLUSH_MS = 50;
const MIDDLE_BUTTON = 1;
const RIGHT_BUTTON = 2;

interface PodiumDrawProps {
  editor: InkEditor;
  link: InkLink;
}

export default function PodiumDraw({ editor, link }: PodiumDrawProps) {
  const { t } = useI18n();
  const areaRef = useRef<HTMLDivElement>(null);
  const dryRef = useRef<HTMLCanvasElement>(null);
  const wetRef = useRef<HTMLCanvasElement>(null);
  const linkState = useSyncExternalStore(link.subscribe, link.getSnapshot, link.getSnapshot);
  const view = useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const ready = linkState === "ready";

  useEffect(() => {
    const area = areaRef.current;
    const dry = dryRef.current;
    const wet = wetRef.current;
    if (!area || !dry || !wet) return;
    const painter = new InkPainter(dry, wet);
    let frame = 0;

    const paint = () => {
      frame = 0;
      const gliding = editor.advance();
      const fading = painter.paint(
        editor.strokes.list(),
        editor.wetIds(),
        editor.camera,
        performance.now(),
      );
      link.flush();
      if (gliding || fading) wake();
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };

    editor.attach({
      changed: wake,
      finished: () => {
        painter.invalidate();
        wake();
      },
      removed: (strokes) => {
        for (const stroke of strokes) painter.fadeOut(stroke, performance.now());
        wake();
      },
      restored: (strokes) => {
        for (const stroke of strokes) painter.fadeIn(stroke, performance.now());
        wake();
      },
      reset: () => {
        painter.settle();
        wake();
      },
    });

    const resize = () => {
      editor.resize(area.clientWidth, area.clientHeight);
      painter.resize(area.clientWidth, area.clientHeight, window.devicePixelRatio);
      cancelAnimationFrame(frame);
      paint();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    resize();

    const place = (e: MouseEvent) => {
      const box = area.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    const kindOf = (e: PointerEvent): InkPointerKind =>
      e.pointerType === "touch" || e.pointerType === "pen" ? e.pointerType : "mouse";
    const down = (e: PointerEvent) => {
      e.preventDefault();
      if (link.getSnapshot() !== "ready" || e.button === RIGHT_BUTTON) return;
      area.setPointerCapture(e.pointerId);
      editor.down(e.pointerId, kindOf(e), place(e), e.button === MIDDLE_BUTTON);
    };
    const move = (e: PointerEvent) => {
      const all = e.getCoalescedEvents();
      editor.move(e.pointerId, (all.length > 0 ? all : [e]).map(place));
    };
    const up = (e: PointerEvent) => editor.up(e.pointerId);
    const cancel = (e: PointerEvent) => editor.up(e.pointerId, true);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const mouseWheel = e.deltaX === 0 && Math.abs(e.deltaY) >= 40;
      editor.wheel(place(e), e.deltaX, e.deltaY * (e.ctrlKey && !mouseWheel ? 5 : 1), e.ctrlKey || mouseWheel);
    };
    const quiet = (e: Event) => e.preventDefault();

    area.addEventListener("pointerdown", down);
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerup", up);
    area.addEventListener("pointercancel", cancel);
    area.addEventListener("wheel", wheel, { passive: false });
    area.addEventListener("contextmenu", quiet);
    area.addEventListener("touchstart", quiet, { passive: false });
    const letGo = () => editor.release();
    window.addEventListener("blur", letGo);
    const timer = setInterval(() => link.flush(), IDLE_FLUSH_MS);

    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      observer.disconnect();
      editor.attach(null);
      area.removeEventListener("pointerdown", down);
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerup", up);
      area.removeEventListener("pointercancel", cancel);
      area.removeEventListener("wheel", wheel);
      area.removeEventListener("contextmenu", quiet);
      area.removeEventListener("touchstart", quiet);
      window.removeEventListener("blur", letGo);
    };
  }, [editor, link]);

  return (
    <>
      <div
        ref={areaRef}
        data-draw-area
        className="relative flex-1 min-h-0 overflow-hidden bg-white touch-none cursor-crosshair"
      >
        <canvas ref={dryRef} className="absolute inset-0 w-full h-full pointer-events-none" />
        <canvas ref={wetRef} className="absolute inset-0 w-full h-full pointer-events-none" />
        <p
          className={`absolute inset-0 flex items-center justify-center px-8 text-center text-3xl font-medium text-gray-400 pointer-events-none transition-opacity duration-200 ${
            ready && view.empty ? "opacity-100" : "opacity-0"
          }`}
        >
          {t.podium.draw.hint}
        </p>
        <div
          className={`absolute inset-0 flex items-center justify-center text-gray-400 pointer-events-none transition-opacity duration-200 ${
            ready ? "opacity-0" : "opacity-100"
          }`}
        >
          <Icon name="Loader" size={48} className="animate-spin" />
        </div>
        {view.full && (
          <p className="absolute left-1/2 top-4 -translate-x-1/2 px-5 py-2 rounded-xl bg-danger text-white text-lg font-semibold">
            {t.podium.draw.full}
          </p>
        )}
      </div>
      <DrawToolbar view={view} tools={editor} />
    </>
  );
}
