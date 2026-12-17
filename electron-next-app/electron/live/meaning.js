import { BOOK_LABELS } from "./books.js";
import { contentStems } from "./text.js";

const TRANSCRIPT_WORDS = 110;
const FREE_QUERY_WORDS = 30;
const FREE_MIN_WORDS = 12;
const FREE_STEP_WORDS = 12;
const FREE_INTERVAL_MS = 10000;
const CUE_QUERY_WORDS = 40;
const CUE_FIRST_WORDS = 6;
const CUE_STEP_WORDS = 10;
const CUE_CALLS = 3;
const CUE_EVIDENCE = { hits: 3, raw: 18 };
const CUE_NEW_EVIDENCE = { raw: 6, words: 3 };
const FREE_SERMON = { hits: 5, raw: 27 };
const FREE_CONTEXT = { hits: 5, raw: 22 };
const FREE_BIBLE = { hits: 5, share: 0.5 };
const REPEAT_MS = 20000;
const AFTER_OFFER_MS = 4000;
const CUED_CONFIDENCE = { sermon: 0.75, bible: 0.7 };
const FREE_CONFIDENCE = { sermon: 0.8, bible: 0.85 };
const CALLS_PER_MINUTE = 8;
const SERMON_CANDIDATES = 6;
const CONTEXT_CANDIDATES = 3;
const BIBLE_CANDIDATES = 4;
const SIDE_CANDIDATES = 2;
const HEARD_WORDS = 14;
const CANDIDATE_CHARS = 900;
const VERIFY_WORDS = 70;
const NOTE_QUOTE_CHARS = 260;
const ACCEPTED = new Set(["quotes", "retells", "names"]);

function pickMatches(raw, byId, minimum, single) {
  const taken = new Set();
  const out = [];
  for (const match of [...raw].sort((a, b) => b.confidence - a.confidence)) {
    const meta = byId.get(match.id);
    if (!meta || !ACCEPTED.has(match.relation)) continue;
    if (match.confidence < minimum[meta.kind]) continue;
    if (single && taken.has(meta.kind)) continue;
    taken.add(meta.kind);
    out.push({ ...meta, confidence: match.confidence, evidence: match.evidence });
  }
  return out;
}

const joinRaw = (words) =>
  words
    .map((w) => w.raw)
    .join(" ")
    .replace(/\s+([,:.;!?])/g, "$1");

const spoken = (words) => words.filter((w) => /[a-z]/.test(w.word));

function clip(text, chars) {
  return text.length <= chars ? text : `…${text.slice(-chars)}`;
}

function cueNote(cue, focus) {
  const source = cue.sermon && cue.bible ? "Branham's sermons or the Bible" : cue.sermon ? "William Branham's sermons" : "the Bible";
  const likely = cue.strong ? "probably" : "may";
  return `The preacher has just said „${cue.phrase}”, so the words after it ${likely} quote or retell ${source}: „${clip(joinRaw(focus), NOTE_QUOTE_CHARS)}”. Judge mainly those words.`;
}

export class MeaningMatcher {
  constructor({ library, confirm, onMatches, log = () => {} }) {
    this.library = library;
    this.confirm = confirm;
    this.onMatches = onMatches;
    this.log = log;
    this.busy = false;
    this.disabled = false;
    this.lastAt = 0;
    this.lastCount = 0;
    this.lastSignature = "";
    this.lastSignatureAt = 0;
    this.cueState = null;
    this.calls = [];
  }

  get available() {
    return !!this.confirm && !this.disabled;
  }

  canSend() {
    return this.available && !this.busy && this.withinBudget(Date.now());
  }

  send(payload, byId, label, minimum, single, onDone) {
    this.busy = true;
    this.calls.push(Date.now());
    const started = Date.now();
    this.confirm(payload)
      .then((result) => {
        if (result?.disabled) {
          this.disabled = true;
          this.log("meaning matching disabled: confirmation is not configured");
          onDone(null);
          return;
        }
        const matches = pickMatches(result?.matches ?? [], byId, minimum, single);
        this.log(`${label}: ${payload.candidates.length} candidates, ${matches.length} matches in ${Date.now() - started} ms`);
        onDone(matches);
      })
      .catch((err) => {
        this.log(`${label} failed: ${err.message}`);
        onDone(null);
      })
      .finally(() => {
        this.busy = false;
      });
  }

  verify(checks, words, onResult) {
    const entries = checks
      .map((check) => ({ check, candidate: this.verseCandidate(check.quote) }))
      .filter((entry) => entry.candidate);
    if (entries.length === 0) return;
    const payload = {
      transcript: joinRaw(words.slice(-VERIFY_WORDS)),
      candidates: entries.map(({ candidate: { id, kind, label, text } }) => ({ id, kind, label, text })),
      note: "These verses share a few words with the end of the transcript. Return one only if the preacher actually quotes it or retells it.",
    };
    const byId = new Map(entries.map(({ check, candidate }) => [candidate.id, { ...candidate.meta, check }]));
    this.send(payload, byId, "verify", CUED_CONFIDENCE, false, (matches) =>
      onResult(matches === null ? checks : matches.map((match) => match.check)),
    );
  }

  withinBudget(now) {
    this.calls = this.calls.filter((time) => now - time < 60000);
    return this.calls.length < CALLS_PER_MINUTE;
  }

  sermonHits(stems, sermon) {
    const terms = this.library.sermonTerms;
    if (!terms) return { focused: [], general: [] };
    const prefix = sermon ? `${sermon.date}:` : null;
    const focused = prefix
      ? terms.query(stems, {
          limit: CONTEXT_CANDIDATES,
          minHits: 3,
          maxShare: 0.08,
          filter: (key) => key.startsWith(prefix),
        })
      : [];
    const taken = new Set(focused.map((hit) => hit.key));
    const general = terms
      .query(stems, { limit: SERMON_CANDIDATES, minHits: 3 })
      .filter((hit) => !taken.has(hit.key))
      .slice(0, SERMON_CANDIDATES - (focused.length ? 1 : 0));
    return { focused, general };
  }

  verseHits(stems) {
    const terms = this.library.bibleTerms;
    return terms ? this.dedupeVerses(terms.query(stems, { limit: BIBLE_CANDIDATES * 2, minHits: 3 })) : [];
  }

  consider(words, totalWords, { sermon = null, offered = [], cue = null, quoted = false, offeredUntil = null } = {}) {
    if (!this.canSend()) return;
    const lastEnd = words[words.length - 1]?.end ?? null;
    if (offeredUntil != null && lastEnd != null && lastEnd - offeredUntil <= AFTER_OFFER_MS) return;
    const plan = (cue && this.cuePlan(cue, quoted, sermon)) || this.freePlan(words, totalWords, sermon, offeredUntil);
    if (!plan || plan.candidates.length === 0) return;
    const signature = plan.candidates.map((c) => c.id).sort().join("|");
    if (plan.label !== "cue" && signature === this.lastSignature && Date.now() - this.lastSignatureAt < REPEAT_MS) return;
    this.lastSignature = signature;
    this.lastSignatureAt = Date.now();
    this.lastCount = totalWords;
    this.lastAt = Date.now();
    plan.commit?.();
    const payload = {
      transcript: joinRaw(words.slice(-TRANSCRIPT_WORDS)),
      candidates: plan.candidates.map(({ id, kind, label, text }) => ({ id, kind, label, text })),
    };
    const notes = [];
    if (plan.note) notes.push(plan.note);
    if (sermon) notes.push(`Earlier the preacher named the sermon „${sermon.title}” (${sermon.date}).`);
    if (offered.length) notes.push(`Already offered to the operator: ${offered.join("; ")}.`);
    if (notes.length) payload.note = notes.join("\n");
    const byId = new Map(plan.candidates.map((c) => [c.id, c.meta]));
    const timing = {
      at: plan.focus[0]?.start ?? null,
      audioEnd: plan.focus[plan.focus.length - 1]?.end ?? null,
      heard: joinRaw(plan.focus.slice(-HEARD_WORDS)),
    };
    this.send(payload, byId, plan.label, plan.minimum, true, (matches) => {
      if (matches?.length) this.onMatches(matches, timing);
    });
  }

  cuePlan(cue, quoted, sermon) {
    if (quoted) return null;
    if (this.cueState?.startMs !== cue.startMs) {
      this.cueState = { startMs: cue.startMs, calls: 0, count: 0, signature: "", raw: 0 };
    }
    const state = this.cueState;
    if (state.calls >= CUE_CALLS) return null;
    const focus = spoken(cue.after);
    if (focus.length < CUE_FIRST_WORDS) return null;
    const grown = focus.length - state.count;
    if (state.calls > 0 && grown < CUE_NEW_EVIDENCE.words) return null;
    const heard = cue.strong ? focus : [...spoken(cue.before), ...focus];
    const stems = contentStems(joinRaw(heard.slice(-CUE_QUERY_WORDS)));
    const sermonSide = cue.sermon || !cue.bible;
    const { focused, general } = sermonSide ? this.sermonHits(stems, sermon) : { focused: [], general: [] };
    const verses = this.verseHits(stems).slice(0, cue.bible ? BIBLE_CANDIDATES + 1 : SIDE_CANDIDATES);
    const best = [...focused, ...general, ...verses].sort((a, b) => b.raw - a.raw)[0];
    const evidence = best && best.hits >= CUE_EVIDENCE.hits && best.raw >= CUE_EVIDENCE.raw;
    if (!evidence) return null;
    const fresh = best.raw >= state.raw + CUE_NEW_EVIDENCE.raw;
    if (state.calls > 0 && grown < CUE_STEP_WORDS && !fresh) return null;
    const candidates = [
      ...focused.map((hit) => this.sermonCandidate(hit)),
      ...general.map((hit) => this.sermonCandidate(hit)),
      ...verses.map((hit) => this.verseCandidate(hit)),
    ].filter(Boolean);
    const signature = candidates.map((c) => c.id).sort().join("|");
    if (signature === state.signature) return null;
    return {
      label: "cue",
      focus,
      minimum: CUED_CONFIDENCE,
      note: cueNote(cue, focus),
      candidates,
      commit: () => {
        state.calls++;
        state.count = focus.length;
        state.signature = signature;
        state.raw = best.raw;
      },
    };
  }

  freePlan(words, totalWords, sermon, offeredUntil) {
    if (totalWords - this.lastCount < FREE_STEP_WORDS) return null;
    if (Date.now() - this.lastAt < FREE_INTERVAL_MS) return null;
    const fresh = (w) => offeredUntil == null || w.start == null || w.start > offeredUntil;
    const focus = spoken(words.slice(-FREE_QUERY_WORDS)).filter(fresh);
    if (focus.length < FREE_MIN_WORDS) return null;
    const stems = contentStems(joinRaw(focus));
    const { focused, general } = this.sermonHits(stems, sermon);
    const verses = this.verseHits(stems);
    const strong = (hit, rule) => !!hit && hit.hits >= rule.hits && (rule.raw == null || hit.raw >= rule.raw) && (rule.share == null || hit.share >= rule.share);
    const sermonStrong = strong(general[0], FREE_SERMON) || strong(focused[0], FREE_CONTEXT);
    const bibleStrong = strong(verses[0], FREE_BIBLE);
    if (!sermonStrong && !bibleStrong) return null;
    return {
      label: "meaning",
      focus,
      minimum: FREE_CONFIDENCE,
      candidates: [
        ...(sermonStrong ? [...focused, ...general].map((hit) => this.sermonCandidate(hit)) : []),
        ...(bibleStrong ? verses.slice(0, BIBLE_CANDIDATES).map((hit) => this.verseCandidate(hit)) : []),
      ].filter(Boolean),
    };
  }

  dedupeVerses(hits) {
    const seen = new Map();
    for (const hit of hits) {
      const [, book, chapter, verseIdx] = hit.key.split(":").map(Number);
      const id = `${book}:${chapter}:${verseIdx}`;
      const current = seen.get(id);
      if (!current || hit.score > current.score) seen.set(id, { ...hit, book, chapter, verseIdx });
    }
    return [...seen.values()].sort((a, b) => b.score - a.score);
  }

  sermonCandidate(hit) {
    const split = hit.key.lastIndexOf(":");
    const date = hit.key.slice(0, split);
    const chunkIdx = Number(hit.key.slice(split + 1));
    const chunk = this.library.sermonChunk(date, chunkIdx);
    if (!chunk) return null;
    return {
      id: `s:${date}:${chunkIdx}`,
      kind: "sermon",
      label: `${date} „${chunk.title}” ¶${chunk.pnum}`,
      text: chunk.text.slice(0, CANDIDATE_CHARS),
      meta: { kind: "sermon", date, chunkIdx, pnum: chunk.pnum, title: chunk.title, text: chunk.text },
    };
  }

  verseCandidate(hit) {
    const verses = this.library.chapterVerses(hit.book, hit.chapter, "gdanska");
    const verse = verses?.[hit.verseIdx];
    if (!verse) return null;
    const number = verse.ID ?? hit.verseIdx + 1;
    return {
      id: `b:${hit.book}:${hit.chapter}:${hit.verseIdx}`,
      kind: "bible",
      label: `${BOOK_LABELS[hit.book]} ${hit.chapter + 1}:${number}`,
      text: (verse.Text || "").slice(0, CANDIDATE_CHARS),
      meta: { kind: "bible", book: hit.book, chapter: hit.chapter, verseIdx: hit.verseIdx, verse: number },
    };
  }
}
