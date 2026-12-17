"use client";

import { useEffect, useRef, useState } from "react";
import type { ProjectorControl } from "../hooks/useProjectors";
import type { DisplayInfo } from "../lib/types";
import { useI18n } from "../lib/i18n/context";
import Icon from "./Icon";

const resolution = (d: DisplayInfo) => `${d.bounds.width}×${d.bounds.height}`;

const MENU_WIDTH = 224;
const VIEWPORT_MARGIN = 8;

export default function MonitorPicker({
  projector,
}: {
  projector: ProjectorControl;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { status, active, available, selected } = projector;
  const waiting = status.state === "waiting";

  const name = active ? status.name : selected?.label;
  const hint = waiting
    ? t.monitorPicker.waitingHint(status.name)
    : active
      ? t.monitorPicker.stopToChange
      : t.monitorPicker.choose;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      projector.onRefresh();
      const rect = rootRef.current?.getBoundingClientRect();
      setAlignRight(
        rect !== undefined &&
          rect.left + MENU_WIDTH > window.innerWidth - VIEWPORT_MARGIN,
      );
    }
    setOpen((v) => !v);
  };

  return (
    <div ref={rootRef} className="ml-auto relative flex items-center gap-2">
      <button
        onClick={toggleOpen}
        disabled={active}
        title={hint}
        className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded border transition-colors ${
          waiting
            ? "border-amber-500/60 bg-amber-500/15 text-amber-600 font-semibold"
            : "border-border-secondary bg-surface text-text-primary hover:bg-surface-hover disabled:opacity-50"
        }`}
      >
        <Icon name={waiting ? "TriangleAlert" : "Monitor"} size={13} />
        <span className="truncate max-w-32">
          {waiting
            ? t.monitorPicker.waiting
            : (name ?? t.monitorPicker.choose)}
        </span>
        <Icon name={open ? "ChevronUp" : "ChevronDown"} size={13} />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1 z-30 w-56 bg-surface border border-border-secondary rounded-md shadow-xl overflow-hidden ${
            alignRight ? "right-0" : "left-0"
          }`}
        >
          {available.length === 0 ? (
            <p className="px-3 py-2 text-[11px] text-text-muted leading-relaxed">
              {t.monitorPicker.noOtherMonitor}
              <span className="block text-text-secondary mt-0.5">
                {t.monitorPicker.connectProjector}
              </span>
            </p>
          ) : (
            available.map((d) => {
              const isSel = d.id === selected?.id;
              return (
                <button
                  key={d.id}
                  onClick={() => {
                    projector.onSelect(d.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-colors ${
                    isSel
                      ? "bg-primary text-white"
                      : "text-text-secondary hover:bg-surface-hover"
                  }`}
                >
                  <Icon name="Monitor" size={14} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-semibold truncate">
                      {d.label}
                    </span>
                    <span
                      className={`block text-[10px] ${
                        isSel ? "text-white/70" : "text-text-muted"
                      }`}
                    >
                      {resolution(d)}
                    </span>
                  </span>
                  {isSel && <Icon name="Check" size={14} />}
                </button>
              );
            })
          )}
        </div>
      )}

      <button
        disabled={!active && !selected}
        onClick={projector.onToggle}
        className={`text-xs px-2 py-1 rounded font-semibold transition-colors ${
          active
            ? "bg-danger hover:bg-danger-hover text-white"
            : "bg-primary hover:bg-primary-hover text-white disabled:opacity-40"
        }`}
      >
        {active ? t.monitorPicker.stop : t.monitorPicker.start}
      </button>
    </div>
  );
}
