const SPEECH =
  /^(mowi|mowil|mowila|mowiac|powiedzial|powiedziala|powiada|powiadal|rzekl|rzecze|opowiada|opowiadal|naucza|nauczal|uczy|uczyl|pisze|pisal|napisal|cytuje|cytowal|wyjasnia|wyjasnial|wspomina|wspominal|stwierdza|stwierdzil|oznajmia|oznajmil|glosi|glosil|zapowiedzial|przepowiedzial|ostrzegal|ostrzega|tlumaczyl|tlumaczy)$/;
const BRANHAM = /^branham/;
const PROPHET = /^(prorok|proroka|prorokiem|poslaniec|poslanca|poslancem)$/;
const SERMON_PLACE = /^(kazaniu|poselstwie|tasmie|nagraniu)$/;
const BIBLE_VOICE =
  /^(jezus|chrystus|pawel|piotr|jan|jakub|dawid|mojzesz|izajasz|jeremiasz|ezechiel|daniel|salomon|psalmista|apostol|apostolowie|ewangelista|malachiasz|joel|ozeasz)$/;
const BIBLE_BOOK_PROPHET = /^(izajasz|jeremiasz|ezechiel|daniel|malachiasz|joel|ozeasz|amos|jonasz|micheasz|habakuk|zachariasz|eliasz|elizeusz|samuel|mojzesz|dawid)$/;
const SCRIPTURE = /^(slowo|biblia|pismo|ewangelia)$/;
const IN_SCRIPTURE = /^(slowie|biblii|pismie|ewangelii|psalmie)$/;
const READING = /^(czytamy|przeczytajmy|przeczytam|czytam|czytajmy|odczytam|przeczytamy)$/;
const WRITTEN = /^(napisane|napisano|powiedziane|powiedziano)$/;
const WRITTEN_PLACE = /^(w|we|na|u|przez)$/;
const SCRIPTURE_PLACE =
  /^(slowie|slowa|biblii|pismie|pismach|pisma|ewangelii|ewangeliach|psalmie|psalmach|ksiedze|ksiegach|ksiegi|liscie|listach|rozdziale|rozdzial|wersecie|wersie|testamencie|przymierzu|zakonie|prawie|proroctwie|proroctwach|bozym|swietym|starym|nowym)$|^(prorok|apostol|pawl|pawel|mojzesz|dawid|salomon|psalmist|izajasz|jeremiasz|ezechiel|daniel|mateusz|lukasz|marka|marku|jana|janie|rzymian|korynt|galacj|efez|filipi|kolosan|tesalonic|tymoteusz|hebrajcz|jakub|piotr|objawien|rodzaj|wyjsci|kaplansk|liczb|powtorzon|jozue|sedziow|samuel|krolewsk|kronik|hiob|przyslow|kaznodziei|ozeasz|joel|amos|jonasz|micheasz|habakuk|sofoniasz|zachariasz|malachiasz|dziej|\d)/;

const within = (words, from, span, test) => {
  for (let i = from; i < Math.min(words.length, from + span); i++) if (test(words[i])) return i;
  return -1;
};

function matchAt(words, i) {
  const word = words[i];
  if (BRANHAM.test(word)) {
    const verb = within(words, i + 1, 3, (w) => SPEECH.test(w));
    const before = i >= 2 && SPEECH.test(words[i - 2]) && /^bra/.test(words[i - 1]);
    return { sermon: true, bible: false, strong: verb >= 0 || before, end: verb >= 0 ? verb + 1 : i + 1 };
  }
  if (PROPHET.test(word)) {
    const name = within(words, i + 1, 2, (w) => BIBLE_BOOK_PROPHET.test(w));
    const verb = within(words, i + 1, 3, (w) => SPEECH.test(w));
    if (verb < 0) return null;
    return name >= 0
      ? { sermon: false, bible: true, strong: true, end: verb + 1 }
      : { sermon: true, bible: false, strong: true, end: verb + 1 };
  }
  if (word === "w" && SERMON_PLACE.test(words[i + 1] ?? "")) {
    return { sermon: true, bible: false, strong: false, naming: true, end: i + 2 };
  }
  if (word === "kazanie") {
    const verb = within(words, i + 1, 4, (w) => SPEECH.test(w));
    if (verb >= 0) return { sermon: true, bible: false, strong: true, end: verb + 1 };
  }
  if (WRITTEN.test(word)) {
    const after = words[i + 1] === "jest" ? i + 2 : i + 1;
    const next = words[after];
    if (next === undefined) return null;
    if (WRITTEN_PLACE.test(next)) {
      const place = [words[after + 1], words[after + 2]];
      if (place.some((w) => w !== undefined && SCRIPTURE_PLACE.test(w))) {
        return { sermon: false, bible: true, strong: true, generic: true, end: after };
      }
      return null;
    }
    return { sermon: false, bible: true, strong: true, generic: true, end: after };
  }
  if (READING.test(word)) return { sermon: false, bible: true, strong: true, end: i + 1 };
  if (SCRIPTURE.test(word)) {
    const verb = within(words, i + 1, 2, (w) => SPEECH.test(w));
    if (verb >= 0) return { sermon: false, bible: true, strong: true, end: verb + 1 };
    return null;
  }
  if (word === "w" && IN_SCRIPTURE.test(words[i + 1] ?? "")) {
    return { sermon: false, bible: true, strong: true, end: i + 2 };
  }
  if (BIBLE_VOICE.test(word)) {
    const verb = within(words, i + 1, 2, (w) => SPEECH.test(w));
    if (verb >= 0) return { sermon: false, bible: true, strong: true, end: verb + 1 };
  }
  if (SPEECH.test(word)) return { sermon: false, bible: false, strong: true, generic: true, chainOnly: true, end: i + 1 };
  return null;
}

export function findCues(words) {
  const found = [];
  for (let i = 0; i < words.length; i++) {
    const hit = matchAt(words, i);
    if (hit) found.push({ ...hit, from: i });
  }
  return found;
}

const SCAN_WORDS = 12;
const CHAIN_WORDS = 24;
const FOCUS_WORDS = 50;
const FOCUS_MS = 30000;
const CONTEXT_WORDS = 12;

export class CueTracker {
  constructor() {
    this.cue = null;
  }

  update(words) {
    const offset = Math.max(0, words.length - SCAN_WORDS);
    const plain = words.slice(offset).map((w) => w.word);
    for (const hit of findCues(plain)) {
      const first = words[offset + hit.from];
      const last = words[offset + hit.end - 1];
      if (!first || !last || first.start == null || last.end == null) continue;
      if (this.cue && first.start < this.cue.startMs) continue;
      if (this.cue && first.start === this.cue.startMs) {
        if (last.end > this.cue.endMs) this.extend(words, offset, hit, last);
        continue;
      }
      const chained =
        hit.generic &&
        (this.cue?.strong || this.cue?.naming) &&
        first.start >= this.cue.endMs &&
        this.wordsSince(words, this.cue.endMs) <= CHAIN_WORDS;
      if (hit.chainOnly && !(chained && this.cue.naming)) continue;
      this.cue = {
        sermon: chained ? this.cue.sermon : hit.sermon,
        bible: chained ? this.cue.bible : hit.bible,
        strong: hit.strong,
        naming: !!hit.naming,
        startMs: first.start,
        endMs: last.end,
        phrase: words
          .slice(offset + hit.from, offset + hit.end)
          .map((w) => w.raw)
          .join(" "),
      };
    }
    return this.current(words);
  }

  extend(words, offset, hit, last) {
    this.cue = {
      ...this.cue,
      strong: this.cue.strong || hit.strong,
      endMs: last.end,
      phrase: words
        .slice(offset + hit.from, offset + hit.end)
        .map((w) => w.raw)
        .join(" "),
    };
  }

  wordsSince(words, ms) {
    let count = 0;
    for (let i = words.length - 1; i >= 0 && words[i].start != null && words[i].start > ms; i--) count++;
    return count;
  }

  current(words) {
    const cue = this.cue;
    if (!cue) return null;
    let split = words.length;
    while (split > 0 && words[split - 1].start != null && words[split - 1].start > cue.endMs) split--;
    const after = words.slice(split);
    const lastEnd = words[words.length - 1]?.end ?? cue.endMs;
    if (after.length > FOCUS_WORDS || lastEnd - cue.endMs > FOCUS_MS) return null;
    let start = split;
    while (start > 0 && (words[start - 1].start == null || words[start - 1].start >= cue.startMs)) start--;
    let from = start;
    for (let count = 0; from > 0 && count < CONTEXT_WORDS; from--) if (/[a-z0-9]/.test(words[from - 1].word)) count++;
    return { ...cue, after, before: words.slice(from, start) };
  }

  clear() {
    this.cue = null;
  }
}
