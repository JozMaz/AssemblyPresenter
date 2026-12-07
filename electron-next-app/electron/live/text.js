const FOLD = { ł: "l", Ł: "l" };

export function fold(text) {
  return text
    .replace(/[łŁ]/g, (c) => FOLD[c])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const TOKEN = /\d+|[\p{L}]+|[:,–-]/gu;

export function tokenize(text) {
  const out = [];
  for (const match of fold(text).matchAll(TOKEN)) out.push(match[0]);
  return out;
}

export function tokenizeWithOffsets(text) {
  const out = [];
  for (const match of text.matchAll(TOKEN)) {
    out.push({ word: fold(match[0]), raw: match[0], at: match.index });
  }
  return out;
}

const STOPWORDS = new Set(
  `a aby albo ale ani az bo by byc byl byla bylo byly bede bedzie ci co czy
   dla do gdy gdzie go i ich im ja jak jako je jego jej jest jestem jestesmy
   jeszcze juz ktora ktore ktorego ktorej ktory ktorych ktorzy ku mi mnie mu my
   na nad nam nas nawet nia nic nie niech niego niej nim o od on ona one oni ono
   oraz po pod przed przez przy sa sie skad so ta tak takze tam te tego tej ten
   to toby tu tutaj ty tym u w we wiec wszystko z za ze zeby oto otoz tez
   no tylko teraz kiedy wtedy bardzo moze mozna tego ktos cos taki takie tak
   mowi mowil powiedzial powiedzialem wiecie widzicie prosze amen`.split(/\s+/),
);

export function isStopword(word) {
  return STOPWORDS.has(word);
}

export function stem(word) {
  return word.length <= 6 ? word : word.slice(0, 6);
}

const SUFFIXES = [
  "owie", "ami", "ach", "ego", "emu", "ych", "ymi", "ich", "imi", "iej", "owi",
  "ow", "om", "em", "ie", "ia", "iu", "ej", "ym", "im",
  "a", "e", "i", "o", "u", "y",
];

export function lightStem(word) {
  if (word.length <= 3) return word;
  for (const suffix of SUFFIXES) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      return word.slice(0, word.length - suffix.length).slice(0, 6);
    }
  }
  return word.slice(0, 6);
}

export function contentStems(text) {
  const out = [];
  for (const word of tokenize(text)) {
    if (word.length < 3 || /^\d/.test(word) || isStopword(word)) continue;
    out.push(lightStem(word));
  }
  return out;
}
