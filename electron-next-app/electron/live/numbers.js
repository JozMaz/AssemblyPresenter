const CARDINALS = new Map();

const addCardinal = (value, ...words) => {
  for (const word of words) CARDINALS.set(word, value);
};

addCardinal(1, "jeden", "jedna", "jedno", "jednego", "jednym");
addCardinal(2, "dwa", "dwie", "dwoch", "dwom", "dwoma");
addCardinal(3, "trzy", "trzech", "trzem", "trzema");
addCardinal(4, "cztery", "czterech", "czterem");
addCardinal(5, "piec", "pieciu");
addCardinal(6, "szesc", "szesciu");
addCardinal(7, "siedem", "siedmiu");
addCardinal(8, "osiem", "osmiu");
addCardinal(9, "dziewiec", "dziewieciu");
addCardinal(10, "dziesiec", "dziesieciu");
addCardinal(11, "jedenascie", "jedenastu");
addCardinal(12, "dwanascie", "dwunastu");
addCardinal(13, "trzynascie", "trzynastu");
addCardinal(14, "czternascie", "czternastu");
addCardinal(15, "pietnascie", "pietnastu");
addCardinal(16, "szesnascie", "szesnastu");
addCardinal(17, "siedemnascie", "siedemnastu");
addCardinal(18, "osiemnascie", "osiemnastu");
addCardinal(19, "dziewietnascie", "dziewietnastu");
addCardinal(20, "dwadziescia", "dwudziestu");
addCardinal(30, "trzydziesci", "trzydziestu");
addCardinal(40, "czterdziesci", "czterdziestu");
addCardinal(50, "piecdziesiat", "piecdziesieciu");
addCardinal(60, "szescdziesiat", "szescdziesieciu");
addCardinal(70, "siedemdziesiat", "siedemdziesieciu");
addCardinal(80, "osiemdziesiat", "osiemdziesieciu");
addCardinal(90, "dziewiecdziesiat", "dziewiecdziesieciu");
addCardinal(100, "sto", "stu");
addCardinal(200, "dwiescie", "dwustu");

const ORDINAL_STEMS = [
  ["pierwsz", 1],
  ["drug", 2],
  ["trzec", 3],
  ["czwart", 4],
  ["piat", 5],
  ["szost", 6],
  ["siodm", 7],
  ["osm", 8],
  ["dziewiat", 9],
  ["dziesiat", 10],
  ["jedenast", 11],
  ["dwunast", 12],
  ["trzynast", 13],
  ["czternast", 14],
  ["pietnast", 15],
  ["szesnast", 16],
  ["siedemnast", 17],
  ["osiemnast", 18],
  ["dziewietnast", 19],
  ["dwudziest", 20],
  ["trzydziest", 30],
  ["czterdziest", 40],
  ["piecdziesiat", 50],
  ["szescdziesiat", 60],
  ["siedemdziesiat", 70],
  ["osiemdziesiat", 80],
  ["dziewiecdziesiat", 90],
  ["setn", 100],
];

const ORDINAL_ENDINGS = new Set([
  "y", "a", "e", "ego", "emu", "ym", "ej", "i", "ia", "ie", "iego", "iemu",
  "im", "iej",
]);

function ordinalValue(word) {
  for (const [stem, value] of ORDINAL_STEMS) {
    if (word.startsWith(stem) && ORDINAL_ENDINGS.has(word.slice(stem.length))) {
      return value;
    }
  }
  return null;
}

const ROMAN = new Map([
  ["i", 1],
  ["ii", 2],
  ["iii", 3],
]);

export function wordNumber(word) {
  if (/^\d+$/.test(word)) return { value: Number(word), ordinal: false, digits: true };
  const cardinal = CARDINALS.get(word);
  if (cardinal !== undefined) return { value: cardinal, ordinal: false };
  const ordinal = ordinalValue(word);
  if (ordinal !== null) return { value: ordinal, ordinal: true };
  return null;
}

export function romanNumber(word) {
  return ROMAN.get(word) ?? null;
}

const magnitude = (value) => (value >= 100 ? 3 : value >= 20 ? 2 : 1);

export function mergeNumbers(words) {
  const out = [];
  let i = 0;
  while (i < words.length) {
    const first = wordNumber(words[i]);
    if (!first) {
      out.push({ word: words[i], from: i, to: i });
      i++;
      continue;
    }
    if (first.digits) {
      out.push({ word: words[i], num: first.value, ordinal: false, from: i, to: i });
      i++;
      continue;
    }
    let value = first.value;
    let ordinal = first.ordinal;
    let last = magnitude(first.value);
    let j = i + 1;
    while (j < words.length) {
      const next = wordNumber(words[j]);
      if (!next || next.digits) break;
      const mag = magnitude(next.value);
      if (mag >= last) break;
      value += next.value;
      ordinal = next.ordinal;
      last = mag;
      j++;
    }
    out.push({ word: words.slice(i, j).join(" "), num: value, ordinal, from: i, to: j - 1 });
    i = j;
  }
  return out;
}
