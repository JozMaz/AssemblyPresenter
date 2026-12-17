import type { OutputId } from "./outputs";
import type { DisplayInfo, ProjectorStatus } from "./types";

export const otherDisplays = (displays: DisplayInfo[]): DisplayInfo[] =>
  displays.filter((display) => !display.isCurrent);

export function chooseDisplay(
  id: OutputId,
  available: DisplayInfo[],
  preferredId: number | null,
): DisplayInfo | null {
  const preferred = available.find((display) => display.id === preferredId);
  return preferred ?? available.at(id === "out1" ? 0 : -1) ?? null;
}

export interface LostScreens {
  names: string[];
  lastLossAt: number;
}

export function findLostScreens(statuses: ProjectorStatus[]): LostScreens {
  const lost = statuses.filter((status) => status.state === "waiting");
  return {
    names: [...new Set(lost.map((status) => status.name))],
    lastLossAt: Math.max(0, ...lost.map((status) => status.lostAt)),
  };
}
