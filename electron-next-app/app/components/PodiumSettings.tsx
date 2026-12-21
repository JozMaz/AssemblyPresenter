"use client";

import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n/context";
import {
  PODIUM_PERMISSION_KEYS,
  type PodiumDevice,
  type PodiumPermissionKey,
  type PodiumSettings as Settings,
} from "../lib/podium";
import Checkbox from "./Checkbox";
import ConfirmDialog from "./ConfirmDialog";

const REFRESH_MS = 2000;

interface PodiumSettingsProps {
  open: boolean;
  card: string;
}

export default function PodiumSettings({ open, card }: PodiumSettingsProps) {
  const { t } = useI18n();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [removing, setRemoving] = useState<PodiumDevice | null>(null);
  const [confirmBecome, setConfirmBecome] = useState(false);

  useEffect(() => {
    if (!open) return;
    let dropped = false;
    const load = async () => {
      const next = await window.api?.podiumSettings?.();
      if (!dropped && next) setSettings(next);
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    const off = window.api?.onPodiumStatus?.(() => void load());
    return () => {
      dropped = true;
      clearInterval(timer);
      off?.();
    };
  }, [open]);

  if (!settings) return null;

  const apply = (next: Promise<Settings | null> | undefined) => {
    void next?.then((value) => {
      if (value) setSettings(value);
    });
  };

  const setPermission = (key: PodiumPermissionKey, value: boolean) => {
    setSettings({ ...settings, permissions: { ...settings.permissions, [key]: value } });
    apply(window.api?.podiumSetPermissions?.({ [key]: value }));
  };

  const confirmRemove = () => {
    if (removing) apply(window.api?.podiumRemoveDevice?.(removing.id));
    setRemoving(null);
  };

  return (
    <>
      <div className={`${card} mb-4`}>
        <label className="block text-xs font-semibold text-text-primary mb-1">
          {t.podium.title}
        </label>
        <p className="text-[11px] text-text-muted mb-2 leading-snug">
          {t.podium.hint}
        </p>
        <Checkbox
          checked={settings.enabled}
          onChange={(enabled) => {
            setSettings({ ...settings, enabled });
            apply(window.api?.podiumSetEnabled?.(enabled));
          }}
          label={t.podium.enable}
        />
        {settings.enabled && settings.server.error && (
          <p className="mt-2 text-[11px] text-danger">
            {t.podium.serverError(settings.server.error)}
          </p>
        )}
        {settings.enabled && (
          <>
            <div className="mt-2">
              <Checkbox
                checked={settings.locked}
                onChange={(locked) => {
                  setSettings({ ...settings, locked });
                  apply(window.api?.podiumSetLocked?.(locked));
                }}
                label={t.podium.lockSetting}
              />
              <p className="mt-1 text-[10px] text-text-muted leading-snug">
                {t.podium.lockHint}
              </p>
            </div>
            <div className="mt-3 text-[11px] font-semibold text-text-secondary">
              {t.podium.permissions}
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {PODIUM_PERMISSION_KEYS.map((key) => (
                <Checkbox
                  key={key}
                  checked={settings.permissions[key]}
                  onChange={(value) => setPermission(key, value)}
                  label={t.podium.permissionLabels[key]}
                />
              ))}
            </div>
            {!settings.powerpoint && (
              <p className="mt-1.5 text-[10px] text-text-muted">
                {t.podium.powerpointUnavailable}
              </p>
            )}
            <div className="mt-3 text-[11px] font-semibold text-text-secondary">
              {t.podium.devices}
            </div>
            {settings.devices.length === 0 ? (
              <p className="mt-1 text-[11px] text-text-muted leading-snug">
                {t.podium.noDevices}
              </p>
            ) : (
              <ul className="mt-1 space-y-1">
                {settings.devices.map((device) => (
                  <li key={device.id} className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        device.connected ? "bg-success" : "bg-border-secondary"
                      }`}
                    />
                    <span className="flex-1 min-w-0 truncate text-xs text-text-primary">
                      {device.name}
                    </span>
                    <span className="text-[10px] text-text-muted shrink-0">
                      {device.connected ? t.podium.connected : t.podium.notConnected}
                    </span>
                    <button
                      onClick={() => setRemoving(device)}
                      className="shrink-0 px-2 py-0.5 text-[11px] text-text-secondary border border-border rounded hover:bg-surface-hover hover:text-danger transition-colors"
                    >
                      {t.podium.remove}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div className={`${card} mb-4`}>
        <label className="block text-xs font-semibold text-text-primary mb-1">
          {t.podium.thisComputer}
        </label>
        <p className="text-[11px] text-text-muted mb-2 leading-snug">
          {t.podium.thisComputerHint}
        </p>
        <button
          onClick={() => setConfirmBecome(true)}
          className="px-3 py-1 text-xs font-semibold bg-surface-secondary border border-border text-text-primary rounded hover:bg-surface-hover transition-colors"
        >
          {t.podium.become}
        </button>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title={t.podium.removeTitle}
        message={removing ? t.podium.removeConfirm(removing.name) : ""}
        confirmLabel={t.podium.remove}
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={confirmBecome}
        title={t.podium.becomeTitle}
        message={t.podium.becomeConfirm}
        confirmLabel={t.podium.become}
        icon="Presentation"
        danger={false}
        onConfirm={() => {
          setConfirmBecome(false);
          void window.api?.podiumBecome?.();
        }}
        onCancel={() => setConfirmBecome(false)}
      />
    </>
  );
}
