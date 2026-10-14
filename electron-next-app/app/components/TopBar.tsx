"use client";

import { useAppUpdate } from "../hooks/useAppUpdate";
import { useI18n } from "../lib/i18n/context";
import AppLogo from "./AppLogo";
import Icon from "./Icon";

interface TopBarProps {
  onOpenSettings: () => void;
}

export default function TopBar({ onOpenSettings }: TopBarProps) {
  const { t } = useI18n();
  const update = useAppUpdate();
  return (
    <header className="shrink-0 h-10 flex items-center justify-between px-3 border-b border-border bg-surface">
      <div className="flex items-center gap-2">
        <AppLogo className="w-6 h-6" />
        <span className="text-sm font-semibold text-text-primary">
          Assembly Presenter
        </span>
      </div>
      <div className="flex items-center gap-2">
        {update.state?.status === "ready" && (
          <button
            onClick={update.install}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary text-white hover:opacity-90 transition-opacity"
            title={t.appUpdate.installHint}
          >
            <Icon name="Download" size={14} />
            <span className="text-xs font-semibold">
              {t.appUpdate.install(update.state.version ?? "")}
            </span>
          </button>
        )}
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
          title={t.common.settings}
        >
          <Icon name="Settings" size={16} />
          <span className="text-xs font-semibold">{t.common.settings}</span>
        </button>
      </div>
    </header>
  );
}
