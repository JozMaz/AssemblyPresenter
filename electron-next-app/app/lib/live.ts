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
  | { type: "transcript"; final: string; partial: string }
  | { type: "suggestions"; items: LiveSuggestion[] }
  | { type: "loaded"; part: "bibles" | "sermons"; count: number; ms: number }
  | { type: "loading"; part: "sermons"; share: number };

export interface LiveStartSettings {
  preferredBible: string;
}
