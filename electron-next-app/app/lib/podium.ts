export type PodiumFeedKind = "gallery" | "song" | "bible" | "message" | "text";

export type PodiumSource = "none" | "powerpoint" | PodiumFeedKind;

export interface PodiumTile {
  label: string;
  lines?: string[];
  image?: string;
}

export interface PodiumState {
  source: PodiumSource;
  title: string;
  deck: string;
  tiles: PodiumTile[];
  index: number;
  clickIndex: number;
  clickCount: number;
  blackout: boolean;
  ended: boolean;
  allowed: boolean;
  canJump: boolean;
  preparing: boolean;
  lang: string;
}

export const EMPTY_PODIUM_STATE: PodiumState = {
  source: "none",
  title: "",
  deck: "",
  tiles: [],
  index: -1,
  clickIndex: 0,
  clickCount: 0,
  blackout: false,
  ended: false,
  allowed: false,
  canJump: false,
  preparing: false,
  lang: "",
};

export interface PodiumFeed {
  kind: PodiumFeedKind | null;
  title: string;
  deck: string;
  tiles: PodiumTile[];
  index: number;
  blackout: boolean;
  lang: string;
}

export type PodiumCommand =
  | { type: "step"; dir: "next" | "prev" }
  | { type: "goto"; index: number; deck: string };

export interface PodiumAppCommand {
  target: "ap";
  action: "next" | "prev" | "goto";
  index?: number;
  deck: string;
}

export const PODIUM_PERMISSION_KEYS = [
  "gallery",
  "powerpoint",
  "song",
  "bible",
  "message",
  "text",
  "jump",
] as const;

export type PodiumPermissionKey = (typeof PODIUM_PERMISSION_KEYS)[number];

export type PodiumPermissions = Record<PodiumPermissionKey, boolean>;

export interface PodiumDevice {
  id: string;
  name: string;
  pairedAt: number;
  connected: boolean;
}

export interface PodiumSettings {
  enabled: boolean;
  permissions: PodiumPermissions;
  devices: PodiumDevice[];
  server: { running: boolean; port: number | null; error: string | null };
  powerpoint: boolean;
}

export interface PodiumStatus {
  enabled: boolean;
  connected: number;
}

export interface PodiumPairRequest {
  id: number;
  name: string;
}

export interface PodiumFound {
  id: string;
  name: string;
  address: string;
  port: number;
}

export interface PodiumTarget {
  base: string;
  token: string;
  serverName: string;
}

export interface PodiumLinkStatus {
  paired: boolean;
  serverName: string;
}

export type PodiumPairError =
  | "unreachable"
  | "refused"
  | "busy"
  | "timeout"
  | "cancelled"
  | "address";

export type PodiumPairResult =
  | { ok: true; serverName: string }
  | { ok: false; error: PodiumPairError };

export function feedKindOf(item: {
  isGraphic?: boolean;
  isBible?: boolean;
  isMessage?: boolean;
  isText?: boolean;
}): PodiumFeedKind {
  if (item.isGraphic) return "gallery";
  if (item.isBible) return "bible";
  if (item.isMessage) return "message";
  if (item.isText) return "text";
  return "song";
}

export function nextLiveStep(
  current: number,
  count: number,
  move: "next" | "prev" | number,
): number | null {
  if (count <= 0) return null;
  const at = Math.min(current, count - 1);
  const target =
    typeof move === "number"
      ? move
      : current < 0
        ? 0
        : move === "next"
          ? at + 1
          : at - 1;
  if (!Number.isInteger(target) || target < 0 || target >= count) return null;
  return target === current ? null : target;
}

export function mergePodiumState(
  prev: PodiumState,
  patch: Partial<PodiumState>,
): PodiumState {
  return { ...prev, ...patch, tiles: patch.tiles ?? prev.tiles };
}

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"]);
const PREV_KEYS = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]);

export function keyToStep(key: string): "next" | "prev" | null {
  if (NEXT_KEYS.has(key)) return "next";
  if (PREV_KEYS.has(key)) return "prev";
  return null;
}

export const SWIPE_MIN_PX = 80;

export function swipeToStep(dx: number, dy: number): "next" | "prev" | null {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) {
    return null;
  }
  return dx < 0 ? "next" : "prev";
}

export const tileUrl = (target: PodiumTarget, image: string): string =>
  `${target.base}/podium/${image}?k=${encodeURIComponent(target.token)}`;
