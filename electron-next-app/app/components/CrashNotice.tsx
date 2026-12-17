"use client";

import type { ReactNode } from "react";
import ErrorBoundary from "./ErrorBoundary";
import Icon from "./Icon";
import { useI18n } from "../lib/i18n/context";

function CrashNotice({
  title,
  detail,
  action,
  onAction,
}: {
  title: string;
  detail: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex-1 w-full h-full min-h-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-surface"
    >
      <Icon name="TriangleAlert" size={22} className="text-amber-500" />
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-semibold text-text-primary">{title}</p>
        <p className="text-xs leading-snug text-text-muted">{detail}</p>
      </div>
      <button
        onClick={onAction}
        className="px-3 py-1.5 text-xs font-semibold rounded bg-primary text-white transition-colors hover:bg-primary-hover"
      >
        {action}
      </button>
    </div>
  );
}

export function AppCrash({ onContinue }: { onContinue: () => void }) {
  const { t } = useI18n();
  return (
    <main className="h-screen w-screen flex bg-background">
      <CrashNotice
        title={t.crash.appTitle}
        detail={t.crash.appDetail}
        action={t.crash.appAction}
        onAction={onContinue}
      />
    </main>
  );
}

export function PanelBoundary({
  name,
  resetKey,
  onRetry,
  children,
}: {
  name: string;
  resetKey?: unknown;
  onRetry?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <ErrorBoundary
      name={name}
      resetKey={resetKey}
      onRetry={onRetry}
      fallback={(retry) => (
        <CrashNotice
          title={t.crash.panelTitle}
          detail={t.crash.panelDetail}
          action={t.crash.panelAction}
          onAction={retry}
        />
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
