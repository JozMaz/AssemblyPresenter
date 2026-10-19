const MONO_MAX_LINES = 4;
const BILINGUAL_MAX_LINES = 2;

export function evenSplit(lines, partCount) {
  if (partCount <= 1) return [lines];
  const base = Math.floor(lines.length / partCount);
  const remainder = lines.length % partCount;
  const out = [];
  let start = 0;
  for (let i = 0; i < partCount; i++) {
    const size = base + (i < remainder ? 1 : 0);
    out.push(lines.slice(start, start + size));
    start += size;
  }
  return out;
}

const splitByMax = (lines, maxLines) =>
  evenSplit(lines, Math.max(1, Math.ceil(lines.length / maxLines)));

export function splitLinesMono(lines) {
  return splitByMax(lines, MONO_MAX_LINES);
}

export function splitLinesBilingual(lines) {
  return splitByMax(lines, BILINGUAL_MAX_LINES);
}

export function alignSecondary(lines, partCount) {
  return evenSplit(lines, partCount);
}
