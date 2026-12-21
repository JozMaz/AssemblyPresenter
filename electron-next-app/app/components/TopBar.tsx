"use client";

import { useEffect } from "react";
import { useAppUpdate } from "../hooks/useAppUpdate";
import { useI18n } from "../lib/i18n/context";
import AppLogo from "./AppLogo";
import Icon from "./Icon";
import ShortcutsHelp from "./ShortcutsHelp";

interface TopBarProps {
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  podiumConnected?: number;
  onOpenPodium?: () => void;
  podiumEnabled?: boolean;
  podiumLocked?: boolean;
  onTogglePodiumLock?: () => void;
}

export default function TopBar({
  onOpenSettings,
  onOpenGuide,
  podiumConnected = 0,
  onOpenPodium,
  podiumEnabled = false,
  podiumLocked = false,
  onTogglePodiumLock,
}: TopBarProps) {
  const { t } = useI18n();
  const update = useAppUpdate();

  useEffect(
    () =>
      window.api?.onFullscreen?.((fullscreen) => {
        document.documentElement.dataset.fullscreen = String(fullscreen);
      }),
    [],
  );

  return (
    <header className="title-bar shrink-0 h-11 flex items-end px-2 bg-workspace">
      <div className="workspace-card flex-1 h-9 flex items-center justify-between pl-2 pr-1 bg-surface">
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
        {podiumConnected > 0 && (
          <button
            onClick={onOpenPodium}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
            title={t.podium.speakerConnected(podiumConnected)}
            aria-label={t.podium.speakerConnected(podiumConnected)}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-success" />
            <Icon name="Presentation" size={16} />
          </button>
        )}
        {podiumEnabled && (
          <button
            onClick={onTogglePodiumLock}
            aria-pressed={podiumLocked}
            data-podium-lock={podiumLocked ? "on" : "off"}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
              podiumLocked
                ? "bg-danger text-white hover:opacity-90"
                : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            }`}
            title={podiumLocked ? t.podium.unlockFront : t.podium.lockHint}
          >
            <Icon name={podiumLocked ? "Lock" : "LockOpen"} size={16} />
            <span className="text-xs font-semibold">
              {podiumLocked ? t.podium.frontLocked : t.podium.lockFront}
            </span>
          </button>
        )}
        <ShortcutsHelp onOpenGuide={onOpenGuide} />
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-colors"
          title={t.common.settings}
        >
          <Icon name="Settings" size={16} />
          <span className="text-xs font-semibold">{t.common.settings}</span>
        </button>
      </div>
      </div>
    </header>
  );
}
