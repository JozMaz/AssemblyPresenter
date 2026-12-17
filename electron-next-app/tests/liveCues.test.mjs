import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { CueTracker, findCues } from "../electron/live/cues.js";
import { MeaningMatcher } from "../electron/live/meaning.js";
import { LiveSession } from "../electron/live/session.js";
import { Suggester } from "../electron/live/suggest.js";
import { tokenize, tokenizeWithOffsets } from "../electron/live/text.js";
import { buildLibrary, sentence, words } from "./helpers/library.mjs";

const STORY = { pnum: 12, text: sentence(900, 40) };
const QUOTE = { pnum: 30, text: sentence(901, 40) };
const NOISE = Array.from({ length: 3000 }, (_, i) => ({ pnum: i + 1, text: sentence(1000 + i, 30) }));
const CHAPTERS = Array.from({ length: 12 }, (_, c) => Array.from({ length: 9 }, (_, v) => sentence(9000 + c * 20 + v, 12)));
const ORDINARY =
  "Bracia i siostry, cieszę się, że dzisiaj znowu możemy być razem w domu Bożym. Wiem, że wielu z was przyjechało z daleka, i to jest piękne, że Pan daje nam takie pragnienie, żeby słuchać. W sobotę jest spotkanie młodzieży, a w niedzielę po nabożeństwie będzie wspólny obiad.";

const quoteWords = (count, from = 0) => QUOTE.text.split(" ").slice(from, from + count).join(" ");
const storyWords = (count) => STORY.text.replace(".", "").split(" ").slice(5, 5 + count).reverse().join(" ");
const said = (list) => list.filter((w) => /[a-z]/.test(w.word)).map((w) => w.raw);
const first = (text) => findCues(tokenize(text)).find((cue) => !cue.chainOnly) ?? null;

function speech(text, startMs = 0) {
  return tokenizeWithOffsets(text).map((token, i) => ({
    word: token.word,
    raw: token.raw,
    start: startMs + i * 400,
    end: startMs + i * 400 + 350,
  }));
}

function listen(text, onStep) {
  const heard = speech(text);
  const tracker = new CueTracker();
  let cue = null;
  for (let i = 1; i <= heard.length; i++) {
    cue = tracker.update(heard.slice(0, i));
    onStep?.(heard.slice(0, i), cue, i);
  }
  return cue;
}

let library;

before(async () => {
  library = await buildLibrary({
    bibles: { gdanska: (book) => (book === 42 || book === 65 ? CHAPTERS : []) },
    sermons: {
      "62-0101": { title: "Kazanie próbne", location: "Tucson", chunks: [STORY, QUOTE] },
      "50-0101": { title: "Szum", location: "", chunks: NOISE },
    },
  });
});

describe("findCues", () => {
  it("recognises phrases that introduce a sermon quote", () => {
    for (const text of ["Brat Branham mówi:", "brat Branham powiedział, że", "Prorok powiedział:", "Posłuchajcie, co mówi brat Branham:"]) {
      const cue = first(text);
      assert.ok(cue, text);
      assert.equal(cue.sermon, true, text);
      assert.equal(cue.bible, false, text);
      assert.equal(cue.strong, true, text);
    }
  });

  it("recognises phrases that introduce the Bible", () => {
    for (const text of ["Jest napisane:", "Słowo mówi:", "W Słowie jest napisane:", "Biblia mówi", "Jak czytamy:", "Jezus powiedział:", "Paweł pisze", "prorok Izajasz mówi"]) {
      const cue = first(text);
      assert.ok(cue, text);
      assert.equal(cue.bible, true, text);
      assert.equal(cue.sermon, false, text);
    }
  });

  it("treats a bare mention of Branham and a sermon name as weaker hints", () => {
    const story = first("I wiecie, jak brat Branham był w górach");
    assert.equal(story.sermon, true);
    assert.equal(story.strong, false);
    const named = first("W kazaniu Siódma Pieczęć");
    assert.equal(named.sermon, true);
    assert.equal(named.strong, false);
  });

  it("finds nothing in ordinary talk", () => {
    assert.equal(first("Moja żona zawsze mi mówi, że za długo mówię"), null);
    assert.equal(first("Słowo, które dzisiaj słyszymy"), null);
    assert.equal(first("W kazaniach, które słuchamy, jest wiele bogactwa"), null);
  });

  it("takes 'jest napisane w' as a quote only when Scripture follows", () => {
    for (const text of ["Jest napisane w naszych sercach to pragnienie", "To jest napisane na jego twarzy", "napisane jest w gazecie, że"]) {
      assert.equal(first(text), null, text);
    }
    for (const text of ["Jest napisane w Liście do Hebrajczyków", "jak jest napisane w Biblii", "jest napisane u proroka Izajasza", "napisane jest w trzecim rozdziale"]) {
      assert.equal(first(text)?.bible, true, text);
    }
  });
});

describe("CueTracker", () => {
  it("keeps the words said after the cue", () => {
    const cue = listen("Bracia, brat Branham mówi: alfa beta gamma");
    assert.equal(cue.phrase, "Branham mówi");
    assert.equal(cue.strong, true);
    assert.deepEqual(said(cue.after), ["alfa", "beta", "gamma"]);
  });

  it("forgets the cue after fifty more words", () => {
    const cue = listen(`Brat Branham mówi: ${words(5, 51).join(" ")}`);
    assert.equal(cue, null);
  });

  it("keeps a sermon cue when the title is followed by 'jest napisane'", () => {
    const cue = listen("W kazaniu Siódma Pieczęć jest napisane: alfa beta");
    assert.equal(cue.sermon, true);
    assert.equal(cue.bible, false);
    assert.equal(cue.strong, true);
    assert.deepEqual(said(cue.after), ["alfa", "beta"]);
  });

  it("ignores a speech verb that follows no sermon name", () => {
    assert.equal(listen("Moja żona zawsze mi mówi, że alfa beta"), null);
  });

  it("does not jump on 'jest napisane' before hearing what follows it", () => {
    assert.equal(listen("Jest napisane w naszych sercach alfa beta"), null);
    assert.equal(listen("Jest napisane: alfa beta").phrase, "napisane");
  });

  it("remembers the words before a bare mention of Branham", () => {
    const cue = listen("siostra Hattie poprosiła wtedy brata Branhama, alfa");
    assert.equal(cue.strong, false);
    assert.ok(cue.before.some((w) => w.raw === "Hattie"));
    assert.deepEqual(said(cue.after), ["alfa"]);
  });
});

describe("Suggester with cues", () => {
  const offered = (text) => {
    const suggester = new Suggester(library);
    listen(text, (heard, cue) => suggester.update(heard, cue));
    return suggester.list().map((item) => item.id);
  };

  it("offers a sermon quote five words after 'brat Branham mówi'", () => {
    assert.deepEqual(offered(`${ORDINARY} Brat Branham mówi: ${quoteWords(5)}`), ["sermon:62-0101:1"]);
  });

  it("needs a longer quote when nothing introduced it", () => {
    assert.deepEqual(offered(`${ORDINARY} ${quoteWords(7)}`), []);
    assert.deepEqual(offered(`${ORDINARY} ${quoteWords(9)}`), ["sermon:62-0101:1"]);
  });

  it("keeps the book of a reference when its first word leaves the window", () => {
    const ids = offered(`Otwórzmy Objawienie Jana dziesiąty rozdział, werset siódmy. ${ORDINARY}`);
    assert.ok(ids.includes("bible:65:9:7"));
    assert.ok(!ids.some((id) => id.startsWith("bible:42:")));
  });
});

describe("MeaningMatcher", () => {
  const storyId = "s:62-0101:0";

  function run(text, { answer = 0.9, relation = "retells", offeredUntil = null } = {}) {
    const payloads = [];
    const found = [];
    const matcher = new MeaningMatcher({
      library,
      confirm: async (payload) => {
        payloads.push(payload);
        const hit = payload.candidates.find((candidate) => candidate.id === storyId);
        return { matches: hit ? [{ id: storyId, relation, confidence: answer, evidence: "" }] : [] };
      },
      onMatches: (matches) => found.push(...matches),
    });
    listen(text, (heard, cue, count) =>
      matcher.consider(heard, count, {
        cue,
        offeredUntil: offeredUntil == null ? null : heard[heard.length - 1].end - offeredUntil,
      }),
    );
    return { payloads, found };
  }

  it("asks about a retold story right after a cue and names the cue", async () => {
    const { payloads, found } = run(`${ORDINARY} Pamiętacie, jak brat Branham był tam, ${storyWords(10)}`);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(payloads.length, 1);
    assert.match(payloads[0].note, /„Branham”/);
    assert.ok(payloads[0].candidates.some((candidate) => candidate.id === storyId));
    assert.deepEqual(found.map((match) => [match.date, match.pnum]), [["62-0101", 12]]);
  });

  it("drops an unsure answer after a cue", async () => {
    const { payloads, found } = run(`Brat Branham mówi: ${storyWords(10)}`, { answer: 0.72 });
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(payloads.length >= 1);
    assert.deepEqual(found, []);
  });

  it("does not ask about ordinary talk", () => {
    assert.equal(run(`${ORDINARY} ${ORDINARY}`).payloads.length, 0);
  });

  it("without a cue asks only about distinctive story words and wants a sure answer", async () => {
    const unsure = run(`${ORDINARY} ${storyWords(14)}`, { answer: 0.75 });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unsure.payloads.length, 1);
    assert.equal(unsure.payloads[0].note, undefined);
    assert.deepEqual(unsure.found, []);
    const sure = run(`${ORDINARY} ${storyWords(14)}`, { answer: 0.8 });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(sure.found.length, 1);
  });

  it("ignores an answer that only shares the topic", async () => {
    const { found } = run(`Brat Branham mówi: ${storyWords(10)}`, { relation: "same_topic" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(found, []);
  });

  it("after 'brat Branham mówi' looks only at what follows", () => {
    const asked = [];
    const matcher = new MeaningMatcher({
      library,
      confirm: async (payload) => {
        asked.push(payload);
        return { matches: [] };
      },
      onMatches: () => {},
    });
    const before = speech(storyWords(10));
    const after = speech("Bracia i siostry, cieszę się, że dzisiaj znowu", 10000);
    const cue = { sermon: true, bible: false, strong: true, startMs: 9000, endMs: 9500, phrase: "Branham mówi", before, after };
    matcher.consider(after, after.length, { cue });
    assert.equal(asked.length, 0);
    matcher.consider(after, after.length, { cue: { ...cue, strong: false, startMs: 9001 } });
    assert.equal(asked.length, 1);
  });

  it("waits while a quote that was already offered is being read", () => {
    assert.equal(run(`Brat Branham mówi: ${storyWords(14)}`, { offeredUntil: 1000 }).payloads.length, 0);
  });
});

describe("LiveSession", () => {
  function hear(text) {
    const events = [];
    const asked = [];
    const session = new LiveSession({
      library,
      getKey: async () => "key",
      confirm: async (payload) => {
        asked.push(payload);
        return { matches: [] };
      },
      emit: (event) => events.push(event),
    });
    speech(text).forEach((word, i) => {
      session.onTokens([{ text: `${i ? " " : ""}${word.raw}`, start_ms: word.start, end_ms: word.end, is_final: true }], 0);
    });
    clearTimeout(session.timer);
    session.timer = null;
    session.flush();
    const suggestions = events.filter((event) => event.type === "suggestions").at(-1);
    return { asked, offered: suggestions?.items.map((item) => item.id) ?? [] };
  }

  it("offers a quoted paragraph without asking the AI about it", () => {
    const { asked, offered } = hear(`${ORDINARY} Brat Branham mówi: ${quoteWords(20)}`);
    assert.deepEqual(offered, ["sermon:62-0101:1"]);
    assert.equal(asked.length, 0);
  });

  it("tells the AI which phrase introduced a retold story", () => {
    const { asked } = hear(`${ORDINARY} Brat Branham mówi, że ${storyWords(10)}`);
    assert.equal(asked.length, 1);
    assert.match(asked[0].note, /^The preacher has just said „Branham mówi”/);
  });
});
