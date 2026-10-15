"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import Icon from "./Icon";

interface ShortcutsHelpProps {
  onOpenGuide: () => void;
}

export default function ShortcutsHelp({ onOpenGuide }: ShortcutsHelpProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  const rows: { keys: string[]; label: string }[] = [
    { keys: ["↓", t.shortcuts.space], label: t.shortcuts.nextPart },
    { keys: ["↑"], label: t.shortcuts.prevPart },
    { keys: ["→"], label: t.shortcuts.nextSection },
    { keys: ["←"], label: t.shortcuts.prevSection },
    { keys: ["X"], label: t.shortcuts.blackout },
  ];

  return (
    <div ref={ref} data-no-drag className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
          open
            ? "bg-surface-hover text-text-primary"
            : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
        }`}
        title={t.shortcuts.title}
      >
        <Icon name="Keyboard" size={16} />
        <span className="text-xs font-semibold">{t.shortcuts.button}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-40 w-72 bg-surface border border-border-secondary rounded-md shadow-xl p-3">
          <div className="text-xs font-semibold text-text-primary mb-2">
            {t.shortcuts.title}
          </div>
          <div className="space-y-1.5">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center gap-2">
                <div className="flex gap-1 w-24 shrink-0">
                  {row.keys.map((key) => (
                    <kbd
                      key={key}
                      className="min-w-6 px-1.5 py-0.5 text-[11px] text-center font-semibold rounded border border-border-secondary bg-surface-secondary text-text-primary"
                    >
                      {key}
                    </kbd>
                  ))}
                </div>
                <span className="text-[11px] text-text-secondary leading-snug">
                  {row.label}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 pt-2 border-t border-border text-[10px] text-text-muted leading-snug">
            {t.shortcuts.note}
          </p>
          <button
            onClick={() => {
              setOpen(false);
              onOpenGuide();
            }}
            className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
          >
            <Icon name="Compass" size={12} />
            {t.shortcuts.openGuide}
          </button>
        </div>
      )}
    </div>
  );
}
