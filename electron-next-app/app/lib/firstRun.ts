import { LS_KEYS } from "./constants";

export const returningUser = (() => {
  try {
    return (
      typeof window !== "undefined" &&
      localStorage.getItem(LS_KEYS.identity) !== null
    );
  } catch {
    return false;
  }
})();

export function readSongParts(raw: string | null): boolean {
  if (raw !== null) return raw !== "false";
  try {
    localStorage.setItem(LS_KEYS.songParts, String(returningUser));
  } catch {
    /* localStorage unavailable */
  }
  return returningUser;
}

export function needsGuide(): boolean {
  if (returningUser) return false;
  try {
    return localStorage.getItem(LS_KEYS.guideDone) === null;
  } catch {
    return false;
  }
}

export function markGuideDone() {
  try {
    localStorage.setItem(LS_KEYS.guideDone, "1");
  } catch {
    /* localStorage unavailable */
  }
}
