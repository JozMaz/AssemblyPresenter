"use client";

import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import type { PodiumPairRequest } from "../lib/podium";
import Icon from "./Icon";

export default function PodiumPairPrompt() {
  const { t } = useI18n();
  const [request, setRequest] = useState<PodiumPairRequest | null>(null);

  useEffect(() => {
    const offRequest = window.api?.onPodiumPairRequest?.((next) => {
      setRequest(next);
    });
    const offClose = window.api?.onPodiumPairClose?.(({ id }) => {
      setRequest((current) => (current?.id === id ? null : current));
    });
    return () => {
      offRequest?.();
      offClose?.();
    };
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      window.api?.podiumPairAnswer?.(request.id, false);
      setRequest(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [request]);

  if (!request) return null;

  const answer = (ok: boolean) => {
    window.api?.podiumPairAnswer?.(request.id, ok);
    setRequest(null);
  };

  return (
    <div
      data-modal
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-6"
    >
      <div className="w-full max-w-sm bg-surface rounded-lg border border-border shadow-xl p-5">
        <div className="flex items-start gap-3">
          <span className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-primary/15 text-primary">
            <Icon name="Presentation" size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-text-primary leading-tight">
              {t.podium.pairTitle}
            </h3>
            <p className="text-xs text-text-secondary mt-1 leading-relaxed break-words">
              {t.podium.pairMessage(request.name)}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={() => answer(false)}
            className="px-3 py-1.5 text-xs font-semibold text-text-secondary border border-border rounded hover:bg-surface-hover transition-colors"
          >
            {t.podium.deny}
          </button>
          <button
            onClick={() => answer(true)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-primary rounded hover:opacity-90 transition-opacity"
          >
            {t.podium.allow}
          </button>
        </div>
      </div>
    </div>
  );
}
