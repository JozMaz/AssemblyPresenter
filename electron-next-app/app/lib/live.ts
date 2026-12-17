export type LiveState =
  | "idle"
  | "starting"
  | "connecting"
  | "listening"
  | "reconnecting"
  | "stopped"
  | "error";

interface LiveSuggestionBase {
  id: string;
  via: "reference" | "context" | "quote" | "meaning";
  heard: string;
  at: number | null;
  audioEnd: number | null;
  seen: number;
  first: number;
  hit: number;
  hits: number;
  score?: number;
}

export interface LiveBibleSuggestion extends LiveSuggestionBase {
  kind: "bible";
  book: number;
  chapter: number;
  verse: number | null;
  verseEnd: number | null;
  verseIdx: number;
  text: string;
}

export interface LiveSermonSuggestion extends LiveSuggestionBase {
  kind: "sermon";
  date: string;
  chunkIdx: number;
  pnum: number;
  title: string;
  text: string;
}

export type LiveSuggestion = LiveBibleSuggestion | LiveSermonSuggestion;

export type LiveEvent =
  | { type: "status"; state: LiveState; reason?: string; attempt?: number }
  | { type: "transcript"; final: string; partial: string; offset: number }
  | { type: "suggestions"; items: LiveSuggestion[] }
  | { type: "loaded"; part: "bibles" | "sermons"; count: number; ms: number }
  | { type: "loading"; part: "sermons"; share: number };

export interface LiveTranscript {
  final: string;
  partial: string;
  offset: number;
}

export type LiveTone = "match" | "ai";

export function liveTone(via: LiveSuggestion["via"]): LiveTone {
  return via === "meaning" ? "ai" : "match";
}

export const TONE_COLORS: Record<LiveTone, string> = {
  match: "var(--tone-match)",
  ai: "var(--tone-ai)",
};

export interface SuggestionMark {
  index: number;
  tone: LiveTone;
}

export const MARK_CLASSES: Record<LiveTone, { selected: string; outline: string }> = {
  match: {
    selected: "bg-tone-match/20 border-tone-match text-text-primary",
    outline: "border-tone-match/50 text-text-primary",
  },
  ai: {
    selected: "bg-tone-ai/20 border-tone-ai text-text-primary",
    outline: "border-tone-ai/50 text-text-primary",
  },
};

export interface LiveStartSettings {
  preferredBible: string;
}
