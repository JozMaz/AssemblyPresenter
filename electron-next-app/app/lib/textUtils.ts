export const normalizeSearch = (text: string): string => {
  if (!text) return "";
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

export const buildSearchIndex = (text: string): string => {
  const spaced = normalizeSearch(text);
  if (!spaced) return "";
  const nospace = spaced.replace(/\s+/g, "");
  return `${spaced}\n${nospace}`;
};

const LINE_BREAKS = /\r\n?|[\u000B\u000C\u0085\u2028\u2029]/g;

export const normalizeLineBreaks = (text: string): string =>
  text.replace(LINE_BREAKS, "\n");

export const splitTextLines = (text: string): string[] =>
  normalizeLineBreaks(text)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
