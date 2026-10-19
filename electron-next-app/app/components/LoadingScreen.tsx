"use client";

import { useI18n } from "../lib/i18n/context";
import AppLogo from "./AppLogo";

interface LoadingScreenProps {
  progress: number;
  message?: string;
  leaving?: boolean;
}

export default function LoadingScreen({
  progress,
  message,
  leaving = false,
}: LoadingScreenProps) {
  const { t } = useI18n();
  const barWidth = Math.max(0, Math.min(100, progress * 100));
  const pct = Math.round(barWidth);
  const indeterminate = barWidth === 0;

  return (
    <div
      className={`splash fixed inset-0 z-50 flex items-center justify-center overflow-hidden transition-opacity duration-500 ${
        leaving ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="window-drag absolute inset-x-0 top-0 h-10" aria-hidden />
      <div className="splash-halo" aria-hidden />

      <div className="relative flex flex-col items-center px-8">
        <AppLogo animated className="splash-logo w-32 h-32" />

        <h1 className="mt-8 text-[28px] font-semibold tracking-tight text-white">
          Assembly Presenter
        </h1>
        <p className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.22em] text-indigo-200/60">
          {t.boot.tagline}
        </p>

        <div className="mt-12 w-72">
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            {indeterminate ? (
              <div className="splash-indeterminate h-full w-1/3 rounded-full" />
            ) : (
              <div
                className="splash-bar h-full rounded-full transition-[width] duration-300 ease-out"
                style={{ width: `${barWidth}%` }}
              />
            )}
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-4 text-[11px] text-indigo-100/50">
            <span className="min-w-0 truncate">{message ?? t.boot.starting}</span>
            {!indeterminate && (
              <span className="shrink-0 whitespace-nowrap tabular-nums">
                {`${pct}\u00A0%`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
