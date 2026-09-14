import type { DisplayGroup } from "./outputProfiles";

export interface RemoteStep {
  label: string;
  lines: string[];
  sectionIndex: number;
  sectionStart: boolean;
}

export interface RemoteState {
  lang: string;
  itemKey: string | null;
  title: string;
  group: DisplayGroup;
  coarseLabel: string;
  stepIndex: number;
  position: string;
  live: boolean;
  blackout: boolean;
  prevSection: string;
  nextSection: string;
  steps?: RemoteStep[] | null;
}

export type RemoteCommand =
  | { type: "part"; dir: "next" | "prev" }
  | { type: "section"; dir: "next" | "prev" }
  | { type: "goto"; index: number }
  | { type: "open"; ref: string; live: boolean }
  | { type: "blackout" };

export interface RemoteRow {
  ref: string;
  primary: string;
  secondary?: string;
  badge?: string;
  openable: boolean;
}

export interface RemoteAsk {
  id: number;
  kind: "browse" | "search";
  group: DisplayGroup;
  path?: string;
  query?: string;
  exact?: boolean;
}

export interface RemoteAnswer {
  title: string;
  parent?: string;
  rows: RemoteRow[];
  truncated?: boolean;
  building?: boolean;
}

export const SEARCH_LIMITS = { songs: 100, bible: 200, messages: 200 } as const;

export const EMPTY_REMOTE_STATE: RemoteState = {
  lang: "",
  itemKey: null,
  title: "",
  group: "songs",
  coarseLabel: "",
  stepIndex: -1,
  position: "",
  live: false,
  blackout: true,
  prevSection: "",
  nextSection: "",
  steps: [],
};
