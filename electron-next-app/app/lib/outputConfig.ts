import { LS_KEYS } from "./constants";
import { returningUser } from "./firstRun";
import { OUTPUT_IDS, type OutputId } from "./outputs";
import { DEFAULT_MAX_LINES } from "./slideSplit";
import type { ApiItem, SongSource } from "./types";

export type OutputScope = SongSource | "bible" | "messages";

export type OutputKey = OutputId;

export type GroupMode =
  | { kind: "section" }
  | { kind: "stored" }
  | { kind: "max"; lines: number; twoLanguageLines: number };

export interface OutputChrome {
  header: boolean;
  sequence: boolean;
  footer: boolean;
  secondary: boolean;
  swapLabels: boolean;
}

export interface OutputSettings {
  group: GroupMode;
  chrome: OutputChrome;
}

export type OutputPair = Record<OutputKey, OutputSettings>;

export type OutputConfig = Record<OutputScope, OutputPair>;

export const OUTPUT_SCOPE_ORDER: OutputScope[] = [
  "newSong",
  "newSongPlGb",
  "pielgrzym",
  "roboczy",
  "children",
  "custom",
  "bible",
  "messages",
];

export const OUTPUT_KEYS: OutputKey[] = OUTPUT_IDS;

export const MIN_GROUP_LINES = 1;
export const MAX_GROUP_LINES = 8;

export const NEW_USER_LINES = 4;

const songPair = (out2Group: GroupMode): OutputPair => ({
  out1: {
    group: { kind: "section" },
    chrome: {
      header: true,
      sequence: true,
      footer: true,
      secondary: true,
      swapLabels: false,
    },
  },
  out2: {
    group: out2Group,
    chrome: {
      header: false,
      sequence: false,
      footer: false,
      secondary: false,
      swapLabels: false,
    },
  },
});

const readerPair = (header: boolean): OutputPair => ({
  out1: {
    group: { kind: "section" },
    chrome: {
      header,
      sequence: false,
      footer: true,
      secondary: false,
      swapLabels: false,
    },
  },
  out2: {
    group: { kind: "stored" },
    chrome: {
      header,
      sequence: false,
      footer: true,
      secondary: false,
      swapLabels: false,
    },
  },
});

const configWith = (out2Group: GroupMode): OutputConfig => ({
  newSong: songPair(out2Group),
  newSongPlGb: songPair(out2Group),
  pielgrzym: songPair(out2Group),
  roboczy: songPair(out2Group),
  children: songPair(out2Group),
  custom: songPair(out2Group),
  bible: readerPair(true),
  messages: readerPair(false),
});

const LEGACY_OUTPUT_CONFIG = configWith({ kind: "stored" });

export const DEFAULT_OUTPUT_CONFIG: OutputConfig = configWith({
  kind: "max",
  lines: NEW_USER_LINES,
  twoLanguageLines: NEW_USER_LINES,
});

export function outputScopeFor(item: ApiItem): OutputScope {
  if (item.isBible) return "bible";
  if (item.isMessage || item.isText) return "messages";
  return item.source;
}

export function outputSettingsFor(
  item: ApiItem,
  output: OutputKey,
  config: OutputConfig,
): OutputSettings {
  const scope = outputScopeFor(item);
  return (config[scope] ?? DEFAULT_OUTPUT_CONFIG[scope])[output];
}

export const isSongScope = (scope: OutputScope): boolean =>
  scope !== "bible" && scope !== "messages";

const WHOLE_SECTION: GroupMode = { kind: "section" };

export function withWholeSongSections(config: OutputConfig): OutputConfig {
  const out = { ...config };
  for (const scope of OUTPUT_SCOPE_ORDER.filter(isSongScope)) {
    const pair = config[scope] ?? DEFAULT_OUTPUT_CONFIG[scope];
    out[scope] = {
      out1: { ...pair.out1, group: WHOLE_SECTION },
      out2: { ...pair.out2, group: WHOLE_SECTION },
    };
  }
  return out;
}

export const clampGroupLines = (lines: number): number =>
  Math.min(MAX_GROUP_LINES, Math.max(MIN_GROUP_LINES, Math.round(lines)));

const readLines = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? clampGroupLines(value)
    : fallback;

function normalizeGroup(value: unknown, fallback: GroupMode): GroupMode {
  const raw = value as
    | { kind?: string; lines?: unknown; twoLanguageLines?: unknown }
    | null;
  if (!raw || typeof raw.kind !== "string") return fallback;
  if (raw.kind === "section" || raw.kind === "stored")
    return { kind: raw.kind };
  if (raw.kind !== "max") return fallback;
  const lines = readLines(raw.lines, DEFAULT_MAX_LINES);
  return {
    kind: "max",
    lines,
    twoLanguageLines: readLines(raw.twoLanguageLines, lines),
  };
}

export function groupForSection(
  settings: OutputSettings,
  hasSecondary: boolean,
): GroupMode {
  const { group } = settings;
  if (group.kind !== "max" || !hasSecondary || !settings.chrome.secondary)
    return group;
  return { ...group, lines: group.twoLanguageLines };
}

function normalizeChrome(value: unknown, fallback: OutputChrome): OutputChrome {
  const raw = (value ?? {}) as Partial<Record<keyof OutputChrome, unknown>>;
  const pick = (field: keyof OutputChrome) =>
    typeof raw[field] === "boolean" ? (raw[field] as boolean) : fallback[field];
  return {
    header: pick("header"),
    sequence: pick("sequence"),
    footer: pick("footer"),
    secondary: pick("secondary"),
    swapLabels: pick("swapLabels"),
  };
}

const LEGACY_OUTPUT_KEYS: Record<OutputKey, string> = {
  out1: "local",
  out2: "stream",
};

function normalizeConfig(
  value: unknown,
  defaults: OutputConfig,
): OutputConfig {
  const raw = (value ?? {}) as Partial<
    Record<OutputScope, Record<string, unknown>>
  >;
  const out = {} as OutputConfig;
  for (const scope of OUTPUT_SCOPE_ORDER) {
    const fallbackPair = defaults[scope];
    const rawPair = raw[scope] ?? {};
    out[scope] = {} as OutputPair;
    for (const key of OUTPUT_KEYS) {
      out[scope][key] = normalizeSettings(
        rawPair[key] ?? rawPair[LEGACY_OUTPUT_KEYS[key]],
        fallbackPair[key],
      );
    }
  }
  return out;
}

function normalizeSettings(
  value: unknown,
  fallback: OutputSettings,
): OutputSettings {
  const raw = (value ?? {}) as { group?: unknown; chrome?: unknown };
  return {
    group: normalizeGroup(raw.group, fallback.group),
    chrome: normalizeChrome(raw.chrome, fallback.chrome),
  };
}

function withStreamSecondary(enabled: boolean): OutputConfig {
  const config = normalizeConfig(null, LEGACY_OUTPUT_CONFIG);
  for (const scope of OUTPUT_SCOPE_ORDER) {
    config[scope].out2.chrome.secondary = enabled;
  }
  return config;
}

export function readOutputConfig(raw: string | null): OutputConfig {
  if (raw !== null) {
    try {
      return normalizeConfig(JSON.parse(raw), LEGACY_OUTPUT_CONFIG);
    } catch {
      return normalizeConfig(null, LEGACY_OUTPUT_CONFIG);
    }
  }
  try {
    const legacy = localStorage.getItem(LS_KEYS.legacyOut2SecondLang);
    if (legacy !== null) return withStreamSecondary(legacy === "true");
  } catch {
    /* localStorage unavailable */
  }
  return normalizeConfig(
    null,
    returningUser ? LEGACY_OUTPUT_CONFIG : DEFAULT_OUTPUT_CONFIG,
  );
}
