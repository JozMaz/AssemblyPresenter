import type { InkSpeaker } from "./ink/model";

export type PodiumFeedKind = "gallery" | "song" | "bible" | "message" | "text";

export type PodiumSource = "none" | "powerpoint" | PodiumFeedKind;

export interface PodiumTile {
  label: string;
  lines?: string[];
  image?: string;
  video?: number;
}

export interface PodiumVideo {
  id: string;
  playing: boolean;
  position: number;
  duration: number;
  at: number;
}

export interface PodiumDrawState {
  allowed: boolean;
  live: boolean;
  owner: string | null;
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
  locked: boolean;
  video: PodiumVideo | null;
  draw: PodiumDrawState;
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
  locked: false,
  video: null,
  draw: { allowed: false, live: false, owner: null },
  lang: "",
};

export interface PodiumFeed {
  kind: PodiumFeedKind | null;
  title: string;
  deck: string;
  tiles: PodiumTile[];
  index: number;
  blackout: boolean;
  video: PodiumVideo | null;
  lang: string;
}

export type PodiumCommand =
  | { type: "step"; dir: "next" | "prev" }
  | { type: "goto"; index: number; deck: string }
  | { type: "video"; action: "play" | "pause"; video: string; deck: string };

export interface PodiumInkCommand {
  target: "ink";
  action: "on" | "off";
}

export interface PodiumAppCommand {
  target: "ap";
  action: "next" | "prev" | "goto" | "play" | "pause";
  index?: number;
  video?: string;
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
  "draw",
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
  locked: boolean;
  permissions: PodiumPermissions;
  devices: PodiumDevice[];
  server: { running: boolean; port: number | null; error: string | null };
  powerpoint: boolean;
  speaker: InkSpeaker | null;
  drawAllowed: boolean;
}

export interface PodiumStatus {
  enabled: boolean;
  locked: boolean;
  connected: number;
  speaker: InkSpeaker | null;
  drawAllowed: boolean;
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

export type PodiumLinkState =
  | "loading"
  | "unpaired"
  | "connecting"
  | "open"
  | "lost"
  | "revoked";

export type PodiumLinkReason =
  | "offline"
  | "notRunning"
  | "disabled"
  | "unreachable"
  | "blocked"
  | "notFound"
  | "server";

export interface PodiumLinkInfo {
  state: PodiumLinkState;
  serverName: string;
  address: string;
  reason: PodiumLinkReason | null;
}

export interface PodiumFrontSnapshot {
  seq: number;
  link: PodiumLinkInfo;
  state: PodiumState | null;
}

export interface PodiumFrontMessage {
  seq: number;
  link?: PodiumLinkInfo;
  state?: PodiumState | null;
}

export const LOADING_LINK: PodiumLinkInfo = {
  state: "loading",
  serverName: "",
  address: "",
  reason: null,
};

export type PodiumPairError =
  | "unreachable"
  | "refused"
  | "busy"
  | "timeout"
  | "cancelled"
  | "address"
  | "offline"
  | "notRunning"
  | "disabled"
  | "blocked"
  | "server";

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

const VIDEO_END_SLACK_S = 0.1;

export function videoPosition(video: PodiumVideo, now: number): number {
  const raw = video.playing
    ? video.position + Math.max(0, now - video.at) / 1000
    : video.position;
  return video.duration > 0 ? Math.min(raw, video.duration) : raw;
}

export const videoEnded = (video: PodiumVideo): boolean =>
  !video.playing &&
  video.duration > 0 &&
  video.position >= video.duration - VIDEO_END_SLACK_S;

export function frontState(raw: Partial<PodiumState> | null | undefined): PodiumState {
  return raw ? { ...EMPTY_PODIUM_STATE, ...raw, tiles: raw.tiles ?? [] } : EMPTY_PODIUM_STATE;
}

export interface PodiumFrontView {
  seq: number;
  link: PodiumLinkInfo;
  state: PodiumState;
}

export const INITIAL_FRONT_VIEW: PodiumFrontView = {
  seq: -1,
  link: LOADING_LINK,
  state: EMPTY_PODIUM_STATE,
};

export function applyFrontMessage(
  view: PodiumFrontView,
  message: PodiumFrontMessage,
  snapshot = false,
): PodiumFrontView {
  if (snapshot ? message.seq < view.seq : message.seq <= view.seq) return view;
  return {
    seq: message.seq,
    link: message.link ?? view.link,
    state: message.state !== undefined ? frontState(message.state) : view.state,
  };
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

export const tileUrl = (image: string, attempt = 0): string =>
  `apmedia://podium/${image}${attempt > 0 ? `?try=${attempt}` : ""}`;
