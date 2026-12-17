"use client";

import { useEffect, useState } from "react";
import { LS_KEYS } from "../lib/constants";
import { chooseDisplay, otherDisplays } from "../lib/displays";
import type { OutputId } from "../lib/outputs";
import type { DisplayInfo, ProjectorStatus, Screens } from "../lib/types";
import { usePersistedState } from "./usePersistedState";

export interface ProjectorControl {
  status: ProjectorStatus;
  active: boolean;
  available: DisplayInfo[];
  selected: DisplayInfo | null;
  onSelect: (displayId: number) => void;
  onToggle: () => void;
  onRefresh: () => void;
}

const OFF: ProjectorStatus = {
  state: "off",
  displayId: null,
  name: "",
  lostAt: 0,
};

const NO_SCREENS: Screens = {
  displays: [],
  projectors: { out1: OFF, out2: OFF },
};

const readDisplayId = (raw: string | null): number | null => {
  const parsed = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

function openProjector(id: OutputId, displayId: number): void {
  const opening =
    id === "out1"
      ? window.api?.openHdmi(displayId)
      : window.api?.openHdmi2(displayId);
  opening?.catch((err) => console.error(`Could not open ${id}`, err));
}

export function closeProjector(id: OutputId): void {
  if (id === "out1") window.api?.closeHdmi();
  else window.api?.closeHdmi2();
}

export function useProjectors(): Record<OutputId, ProjectorControl> {
  const [screens, setScreens] = useState<Screens>(NO_SCREENS);
  const [preferred1, setPreferred1] = usePersistedState<number | null>(
    `${LS_KEYS.outputDisplay}:out1`,
    null,
    readDisplayId,
  );
  const [preferred2, setPreferred2] = usePersistedState<number | null>(
    `${LS_KEYS.outputDisplay}:out2`,
    null,
    readDisplayId,
  );

  const refresh = () => {
    window.api
      ?.getScreens()
      .then(setScreens)
      .catch((err) => console.error("Could not read the screens", err));
  };

  useEffect(() => {
    const stop = window.api?.onScreens(setScreens);
    refresh();
    return stop;
  }, []);

  const available = otherDisplays(screens.displays);

  const control = (
    id: OutputId,
    preferredId: number | null,
    onSelect: (displayId: number) => void,
  ): ProjectorControl => {
    const status = screens.projectors[id];
    const active = status.state !== "off";
    const selected = chooseDisplay(id, available, preferredId);
    return {
      status,
      active,
      available,
      selected,
      onSelect,
      onToggle: () => {
        if (active) closeProjector(id);
        else if (selected) openProjector(id, selected.id);
      },
      onRefresh: refresh,
    };
  };

  return {
    out1: control("out1", preferred1, setPreferred1),
    out2: control("out2", preferred2, setPreferred2),
  };
}
