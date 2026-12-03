export const MAX_SIZE = 650;
const NEWLINE_SIZE = 25;
const LENGTH_WEIGHT = 1000;

const COST = {
  sentence: 10,
  clause: 50,
  word: 150,
  awkward: 400,
  forbidden: 1_000_000,
};

const LINE_COST = {
  sentence: 0,
  clause: 30,
  open: 60,
  dangling: 200,
};

const NO_END = new Set([
  "a", "i", "o", "u", "w", "we", "z", "ze", "na", "do", "od", "ode", "po",
  "za", "przez", "przed", "pod", "nad", "dla", "bez", "przy", "ku", "między",
  "spod", "znad", "około", "według", "wobec", "oraz", "lub", "albo", "ani",
  "ale", "lecz", "bo", "że", "iż", "by", "aby", "żeby", "gdy", "gdyż",
  "jeśli", "jeżeli", "czy", "niż", "jak", "jako", "nie", "to", "ten", "ta",
  "tę", "te", "tej", "tych", "tym", "tak", "też", "także", "już", "jeszcze",
  "tylko", "nawet", "zaś", "więc", "czyli", "co", "kto", "gdzie", "kiedy",
  "który", "która", "które", "którzy", "którego", "której", "których",
  "mój", "moja", "moje", "swój", "swoja", "swoje", "jego", "jej", "ich",
  "nasz", "nasza", "nasze", "wasz", "wasza", "wasze", "bardzo", "pan",
  "brat", "siostra", "święty", "św", "ew", "dr", "ks",
]);

const NO_START = new Set(["się", "by", "bym", "byś", "byśmy", "li"]);

const ABBREVIATIONS = new Set([
  "św", "ew", "np", "tzn", "tj", "r", "w", "ks", "dr", "p", "pp", "rozdz",
  "zob", "por", "ok", "ul", "nr", "str", "s", "wg", "godz", "ap", "bp",
]);

const OPENERS = /^[„"«(\[‚'“]+/u;
const CLOSERS = /[”"»)\]’'“]+$/u;

const bare = (token) =>
  token.replace(OPENERS, "").replace(CLOSERS, "").toLocaleLowerCase("pl");

const isPunctuation = (token) => !/[\p{L}\p{N}]/u.test(token);

function boundaryCost(token, next) {
  if (isPunctuation(next)) return COST.forbidden;
  if (NO_START.has(bare(next))) return COST.forbidden;
  if (/[„«(\[‚]$/u.test(token)) return COST.forbidden;
  const core = token.replace(CLOSERS, "");
  if (isPunctuation(token)) return COST.clause;
  if (/[.!?…]$/u.test(core)) {
    const word = core.replace(/[.!?…]+$/u, "").replace(OPENERS, "");
    const lower = word.toLocaleLowerCase("pl");
    if (/^\d+$/.test(word) || ABBREVIATIONS.has(lower)) return COST.awkward;
    const startsSentence = /^[„"«(\[‚“]*[\p{Lu}\d]/u.test(next);
    return startsSentence ? COST.sentence : COST.clause;
  }
  if (/[,;:]$/u.test(core)) return COST.clause;
  if (NO_END.has(bare(token))) return COST.forbidden;
  return COST.word;
}

function lineEndCost(token) {
  const core = token.replace(CLOSERS, "");
  if (/[.!?…]$/u.test(core)) return LINE_COST.sentence;
  if (/[,;:\-—–]$/u.test(core)) return LINE_COST.clause;
  if (NO_END.has(bare(token))) return LINE_COST.dangling;
  return LINE_COST.open;
}

const SHORT_LINE = 120;
const DIALOGUE = /^[„"«—–-]|^[^„"«.!?]{0,60}:\s*[„"«]/u;
const SENTENCE_END = /[.!?…]["”»’')\]]*$/u;
const RESUMED = /^(\.\.\.|…)/u;

const isShort = (block) => !!block && block.text.length <= SHORT_LINE;

const inShortRun = (blocks, i) =>
  isShort(blocks[i]) && (isShort(blocks[i - 1]) || isShort(blocks[i + 1]));

const continuesSentence = (block, next) =>
  /[\p{L}\p{N}]$/u.test(block.text) && /^[\p{Ll}„"«—–-]/u.test(next.text);

function breaksBetween(blocks, i) {
  const block = blocks[i];
  const next = blocks[i + 1];
  if (block.kind === "line" || next.kind === "line") return true;
  if (inShortRun(blocks, i) || inShortRun(blocks, i + 1)) return true;
  if (DIALOGUE.test(block.text) || DIALOGUE.test(next.text))
    return !continuesSentence(block, next);
  if (isShort(block) || isShort(next))
    return (
      RESUMED.test(next.text) ||
      (!SENTENCE_END.test(block.text) && !continuesSentence(block, next))
    );
  return false;
}

function splitParagraph(blocks) {
  const tokens = [];
  blocks.forEach((block, b) => {
    const words = block.text.split(/\s+/).filter(Boolean);
    const next = blocks[b + 1];
    const breaksLine = !!next && breaksBetween(blocks, b);
    words.forEach((word, w) => {
      const blockEnd = w === words.length - 1;
      tokens.push({ word, blockEnd, sep: blockEnd && breaksLine ? "\n" : " " });
    });
  });
  const n = tokens.length;
  const gap = (k) => (tokens[k].sep === "\n" ? NEWLINE_SIZE : 1);
  const prefix = [0];
  for (let k = 0; k < n; k++) prefix.push(prefix[k] + tokens[k].word.length + gap(k));
  const size = (i, j) => prefix[j + 1] - prefix[i] - gap(j);
  const total = size(0, n - 1);
  if (total <= MAX_SIZE) return { tokens, ranges: [[0, n - 1]] };

  const count = Math.ceil(total / MAX_SIZE);
  const target = total / count;
  const endCost = tokens.map((t, k) =>
    k === n - 1
      ? 0
      : t.blockEnd
        ? lineEndCost(t.word)
        : boundaryCost(t.word, tokens[k + 1].word),
  );

  const best = new Array(n).fill(Infinity);
  const from = new Array(n).fill(-1);
  for (let j = 0; j < n; j++) {
    for (let i = j; i >= 0; i--) {
      const s = size(i, j);
      if (s > MAX_SIZE && i < j) break;
      const before = i === 0 ? 0 : best[i - 1];
      if (before === Infinity) continue;
      const deviation = (s - target) / target;
      const cost =
        before + LENGTH_WEIGHT * deviation * deviation + endCost[j];
      if (cost < best[j]) {
        best[j] = cost;
        from[j] = i;
      }
    }
  }

  const ranges = [];
  for (let j = n - 1; j >= 0; j = from[j] - 1) ranges.unshift([from[j], j]);
  return { tokens, ranges };
}

function rangeText(tokens, i, j) {
  let text = "";
  for (let k = i; k <= j; k++) {
    text += tokens[k].word;
    if (k < j) text += tokens[k].sep;
  }
  return text;
}

const LABEL_ONLY = /^\d+[a-z]?$/i;

const missingText = (first, last) =>
  first === last
    ? "[Brak tekstu w tym akapicie]"
    : `[Brak tekstu w akapitach ${first}–${last}]`;

function markMissing(paragraphs) {
  const out = [];
  for (const paragraph of paragraphs) {
    if (!paragraph.blocks.every((block) => LABEL_ONLY.test(block.text.trim()))) {
      out.push(paragraph);
      continue;
    }
    const last = out[out.length - 1];
    if (last?.missing) last.last = paragraph.pnum;
    else out.push({ pnum: paragraph.pnum, last: paragraph.pnum, missing: true });
  }
  return out.map((p) =>
    p.missing
      ? { pnum: p.pnum, blocks: [{ text: missingText(p.pnum, p.last), kind: "text" }] }
      : p,
  );
}

export function rechunk(blocks) {
  const grouped = [];
  for (const block of blocks) {
    const last = grouped[grouped.length - 1];
    const entry = { text: block.text, kind: block.kind };
    if (last && last.pnum === block.pnum) last.blocks.push(entry);
    else grouped.push({ pnum: block.pnum, blocks: [entry] });
  }
  const paragraphs = markMissing(grouped);

  const chunks = [];
  for (const { pnum, blocks: paragraphBlocks } of paragraphs) {
    const { tokens, ranges } = splitParagraph(paragraphBlocks);
    ranges.forEach(([i, j]) => {
      const chunk = { pnum, text: rangeText(tokens, i, j) };
      if (i > 0 && tokens[i - 1].sep === " ") chunk.continues = true;
      chunks.push(chunk);
    });
  }
  return chunks;
}
